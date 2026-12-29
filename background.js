"use strict";

async function configureSidePanel() {
  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } catch (error) {
    console.error("Could not enable the side panel.", error);
  }
}

configureSidePanel();
chrome.runtime.onStartup.addListener(configureSidePanel);
chrome.runtime.onInstalled.addListener(configureSidePanel);

function toDataUrl(buffer, mediaType) {
  const bytes = new Uint8Array(buffer);
  const parts = [];
  for (let start = 0; start < bytes.length; start += 0x8000) {
    parts.push(String.fromCharCode(...bytes.subarray(start, start + 0x8000)));
  }
  // Encode once so padding never falls in the middle of the base64 string.
  return `data:${mediaType};base64,${btoa(parts.join(""))}`;
}

const REFERER_RULE = 9001;
const activeRequests = new Map();

function webUrl(raw) {
  const url = new URL(raw);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("Expected an HTTP or HTTPS URL without embedded credentials.");
  }
  return url;
}

function removeReferer() {
  return chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [REFERER_RULE] });
}

function setImageReferer(sourcePageUrl, target) {
  const value = webUrl(sourcePageUrl).origin + "/";
  return chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [REFERER_RULE],
    addRules: [{
      id: REFERER_RULE,
      priority: 1,
      action: {
        type: "modifyHeaders",
        requestHeaders: [{ header: "Referer", operation: "set", value }]
      },
      condition: {
        initiatorDomains: [chrome.runtime.id],
        resourceTypes: ["xmlhttprequest", "image"],
        urlFilter: "|" + target.origin + "/"
      }
    }]
  });
}

// A session rule survives a worker restart. Clear stale state first, then
// serialize requests from different windows so the fixed ID cannot collide.
let network = removeReferer().catch(error => console.error("Rule cleanup failed", error));

async function fetchAsset(message, signal) {
  signal.throwIfAborted();
  const target = webUrl(message.url);
  if (message.type === "FETCH_HTML") return readResponse(message, target, signal);
  try {
    await setImageReferer(message.sourcePageUrl, target);
    signal.throwIfAborted();
    return await readResponse(message, target, signal);
  } finally {
    await removeReferer();
  }
}

// Mark transport failures at the fetch boundary only. An invalid URL, failed
// rule update or other extension error must never be treated as a missing page.
function transportFailure(error, signal) {
  signal.throwIfAborted();
  return { ok: false, networkError: true, error: error.message || "Network error." };
}

async function readResponse({ type, refresh }, target, signal) {
  const html = type === "FETCH_HTML";
  let response;
  try {
    response = await fetch(target.href, {
      credentials: "include",
      cache: html ? "no-cache" : refresh ? "reload" : "default",
      signal: AbortSignal.any([signal, AbortSignal.timeout(refresh ? 8000 : 25000)])
    });
  } catch (error) {
    return transportFailure(error, signal);
  }
  if (!response.ok) {
    return {
      ok: false, status: response.status,
      error: `HTTP ${response.status} from ${target.hostname}.`
    };
  }

  const mime = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (html) {
    if (mime && !["text/html", "application/xhtml+xml", "text/plain"].includes(mime)) {
      throw new Error("The URL did not return a webpage.");
    }
    return { ok: true, html: await response.text(), url: response.url || target.href };
  }

  if (mime && !/^image\/[a-z0-9.+-]+$/.test(mime) && mime !== "application/octet-stream") {
    throw new Error("The server returned something other than an image.");
  }
  let data;
  try {
    data = await response.arrayBuffer();
  } catch (error) {
    return transportFailure(error, signal);
  }
  if (!data.byteLength) throw new Error("The image was empty.");
  return { ok: true, dataUrl: toDataUrl(data, mime || "application/octet-stream") };
}

function isPanel(sender) {
  return sender?.id === chrome.runtime.id && sender.url === chrome.runtime.getURL("sidepanel.html");
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!["FETCH_IMAGE", "FETCH_HTML", "CANCEL_FETCH"].includes(message?.type)) return false;
  if (!isPanel(sender)) {
    respond({ ok: false, error: "This request must come from the side panel." });
    return false;
  }
  const key = sender.documentId + ":" + message.requestId;
  if (message.type === "CANCEL_FETCH") {
    activeRequests.get(key)?.abort();
    respond({ ok: true });
    return false;
  }
  const controller = new AbortController();
  activeRequests.set(key, controller);
  const work = network.then(() => fetchAsset(message, controller.signal));
  network = work.catch(() => {}).finally(() => activeRequests.delete(key));
  work.then(respond, error => {
    respond({ ok: false, error: error.message || "Network request failed." });
  });
  return true;
});

// A port lasts for just one network operation or one temporary tab.
chrome.runtime.onConnect.addListener(port => {
  if (!isPanel(port.sender)) return;
  if (/^fetch:\d+$/.test(port.name)) {
    // The browser disconnects the port even when a panel is destroyed
    // before it can send its Cancel message.
    const key = port.sender.documentId + ":" + port.name.slice(6);
    port.onDisconnect.addListener(() => activeRequests.get(key)?.abort());
    return;
  }
  if (port.name !== "render-page") return;
  let started = false, disconnected = false, finish, resetTimeout;
  const finished = new Promise(resolve => { finish = resolve; });
  port.onDisconnect.addListener(() => {
    disconnected = true;
    finish();
  });
  port.onMessage.addListener(message => {
    if (message.type === "CLOSE") return finish();
    if (message.type === "USE_TAB") return resetTimeout?.();
    if (message.type !== "OPEN" || started) return;
    started = true;
    openTab(message).then(() => {
      if (!disconnected) port.postMessage({ closed: true });
    }, error => {
      if (!disconnected) port.postMessage({ error: error.message });
    });
  });

  async function openTab({ url, windowId }) {
    const target = webUrl(url);
    const tab = await chrome.tabs.create({ url: target.href, active: false, windowId });
    // Several sequential image retries can use one tab. Bound idle time
    // even if the document stops responding, without interrupting active work.
    let timeout;
    resetTimeout = () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => finish("Background tab timed out."), 22000);
    };
    resetTimeout();
    try {
      if (!disconnected) port.postMessage({ tabId: tab.id });
      const reason = await finished;
      if (reason) throw new Error(reason);
    } finally {
      resetTimeout = null;
      clearTimeout(timeout);
      try {
        await chrome.tabs.remove(tab.id);
      } catch (error) {
        // Closing the temporary tab by hand is also a successful cleanup.
        if (await chrome.tabs.get(tab.id).catch(() => null)) throw error;
      }
    }
  }
});
