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

async function fetchAsset({ type, url, refresh = false }) {
  const target = new URL(url);
  if (!["http:", "https:"].includes(target.protocol) || target.username || target.password) {
    throw new Error("Expected an HTTP or HTTPS URL without embedded credentials.");
  }
  const html = type === "FETCH_HTML";
  const response = await fetch(target.href, {
    credentials: "include",
    cache: html ? "no-cache" : refresh ? "reload" : "default",
    signal: AbortSignal.timeout(30000)
  });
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
  const data = await response.arrayBuffer();
  if (!data.byteLength) throw new Error("The image was empty.");
  return { ok: true, dataUrl: toDataUrl(data, mime || "application/octet-stream") };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (!["FETCH_IMAGE", "FETCH_HTML"].includes(message?.type)) return false;
  // No page scripts or external extensions can use this as a general fetch service.
  if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL("sidepanel.html")) {
    respond({ ok: false, error: "This request must come from the side panel." });
    return false;
  }
  fetchAsset(message).then(respond, error => {
    respond({ ok: false, error: error.message || "Network request failed." });
  });
  return true;
});
