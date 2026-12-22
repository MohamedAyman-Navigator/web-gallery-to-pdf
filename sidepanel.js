"use strict";

/**
 * Runs unchanged in the tab's MAIN world or against an inert copy of a queued
 * page. Keep all DOM helpers local so injection needs no page-side libraries.
 */
function scanPage(pageUrl, linkFilter = null, html = null, ignoreUi = true) {
  const live = html === null;
  if (live && location.href !== pageUrl) return null;
  const doc = live ? document : new DOMParser().parseFromString(html, "text/html");
  let base = live ? doc.baseURI : pageUrl;
  if (!live) {
    const href = doc.querySelector("base[href]")?.getAttribute("href");
    if (href) {
      try { base = new URL(href, pageUrl).href; } catch { /* Keep the response URL. */ }
    }
  }

  function resolve(value, image = false) {
    const raw = value?.trim();
    if (!raw || raw.startsWith("#")) return "";
    if (image && /^data:image\/(?:png|jpe?g|webp|avif|gif|bmp)[;,]/i.test(raw)) return raw;
    try {
      const url = new URL(raw, base);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
      url.hash = "";
      return url.href;
    } catch {
      return "";
    }
  }

  const clean = value => (value || "").replace(/\s+/g, " ").trim();
  const title = clean(doc.title) || clean(doc.querySelector("h1")?.textContent) ||
    new URL(pageUrl).hostname;
  const found = new Map();

  if (linkFilter !== null) {
    const needle = linkFilter.trim().toLowerCase();
    const current = resolve(pageUrl);
    for (const anchor of doc.querySelectorAll("a[href]")) {
      const url = resolve(anchor.getAttribute("href"));
      if (!url || url === current || found.has(url) || !url.toLowerCase().includes(needle)) continue;
      const label = clean(anchor.innerText || anchor.textContent) || clean(anchor.title);
      found.set(url, { url, label });
    }
    return { title, links: [...found.values()] };
  }

  // URL tokens can contain commas, including those in CDN transforms and
  // data URLs. Only a trailing comma or a descriptor terminates a candidate.
  function parseSrcset(value) {
    const result = [];
    const pattern = /[^\s,]\S*/g;
    let match;
    while ((match = pattern.exec(value))) {
      const token = match[0];
      let descriptor = "";
      if (!token.endsWith(",")) {
        const end = value.indexOf(",", pattern.lastIndex);
        descriptor = value.slice(pattern.lastIndex, end < 0 ? value.length : end).trim();
        pattern.lastIndex = end < 0 ? value.length : end + 1;
      }
      const url = resolve(token.replace(/,+$/, ""), true);
      if (!url) continue;
      if (/^\d+w$/.test(descriptor)) {
        const width = parseInt(descriptor, 10);
        if (width > 0) result.push({ url, width });
      } else if (!descriptor || /^(?:\d+(?:\.\d+)?|\.\d+)x$/.test(descriptor)) {
        const density = descriptor ? parseFloat(descriptor) : 1;
        if (density > 0) result.push({ url, density });
      }
    }
    return result;
  }

  function dimension(el, name) {
    const raw = el.getAttribute(name) || "";
    return /^\d+$/.test(raw) && Number(raw) <= 1000000 ? Number(raw) : 0;
  }

  // Only the live tab has layout. Filter each occurrence before deduplication
  // so a thumbnail in the header cannot hide the same URL in the gallery.
  const uiContainers = '[class*="avatar" i], [class*="comment" i], [id*="comment" i], header, footer, nav';
  const hidden = new Set();
  for (const node of doc.querySelectorAll("picture, img")) {
    const picture = node.localName === "picture";
    if (!picture && node.closest("picture")) continue;
    const img = picture ? node.querySelector("img") || node : node;
    const sources = picture ? [...node.querySelectorAll("source"), img] : [img];
    const candidates = [];
    for (const source of sources) {
      for (const attr of ["data-srcset", "srcset"]) {
        const srcset = source.getAttribute(attr);
        if (srcset) candidates.push(...parseSrcset(srcset));
      }
    }
    const current = resolve(img.currentSrc, true);
    const original = resolve(img.getAttribute("data-original"), true);
    const lazy = resolve(img.getAttribute("data-src"), true);
    const src = resolve(img.getAttribute("src"), true);
    const layoutWidth = dimension(img, "width");
    const layoutHeight = dimension(img, "height");
    const naturalWidth = img.naturalWidth || 0;
    const activeCandidate = candidates.some(candidate => candidate.url === current);
    const intrinsic = activeCandidate ? naturalWidth : 0;
    // A low-resolution fallback may be smaller than its layout box. Avoid
    // discarding a larger, still-unloaded density candidate on that basis.
    const densityBase = Math.max(intrinsic, layoutWidth);
    const score = candidate => candidate.width || candidate.density * (densityBase || 1);
    const best = candidates.reduce((a, b) => !a || score(b) > score(a) ? b : a, null);
    const url = best?.url || original || lazy || current || src;
    if (!url) continue;

    if (live && ignoreUi) {
      const renderedWidth = img.getBoundingClientRect().width;
      const uiUrl = !url.startsWith("data:") && /avatar|profile|emoji|icon/i.test(url);
      if (renderedWidth < 120 || img.closest(uiContainers) || uiUrl) {
        if (!found.has(url)) hidden.add(url);
        continue;
      }
      hidden.delete(url);
    }

    // naturalWidth on responsive images is density-corrected. A lazy image
    // may still show a one-pixel placeholder, unrelated to the chosen URL.
    const loaded = current === url && naturalWidth && img.naturalHeight;
    const exact = !!loaded && !best;
    const scale = best?.density || 1;
    const lazySource = (url === lazy || url === original) && url !== src;
    let width = best?.width || dimension(img, "data-width");
    let height = dimension(img, "data-height");
    if (exact) {
      width = naturalWidth;
      height = img.naturalHeight;
    } else if (!width && !lazySource) {
      width = Math.round((loaded ? naturalWidth : densityBase) * scale);
    }
    if (!height && width) {
      const ratio = loaded ? img.naturalHeight / naturalWidth : layoutHeight / layoutWidth;
      if (Number.isFinite(ratio) && ratio > 0) height = Math.round(width * ratio);
    }

    const prior = found.get(url);
    const alt = clean(img.getAttribute("alt") || img.getAttribute("aria-label"));
    if (!prior) {
      let filename = url.startsWith("data:") ? "Inline image" : new URL(url).pathname.split("/").pop();
      try { filename = decodeURIComponent(filename); } catch { /* Preserve non-UTF-8 paths. */ }
      found.set(url, { url, alt, filename: filename || "Image", width, height, exact });
    } else {
      if (!prior.alt) prior.alt = alt;
      if (exact || !prior.width) Object.assign(prior, { width, height, exact });
    }
  }
  return { title, images: [...found.values()], hiddenCount: hidden.size };
}

function meetsWidth(image, minimum) {
  // Keep unknown dimensions eligible until decoding reveals the actual size.
  return !image.width || image.width >= minimum;
}

function parseRange(text, count) {
  const result = new Set();
  for (const part of text.split(",")) {
    const match = part.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/);
    if (!match) throw new Error("Enter positions such as 1-10, 15.");
    const start = Number(match[1]);
    const end = Number(match[2] ?? match[1]);
    if (start < 1 || start > end || end > count) {
      throw new Error(`Use increasing ranges between 1 and ${count}.`);
    }
    for (let n = start; n <= end; n++) result.add(n);
  }
  return result;
}

function queueUrl(input) {
  try {
    const url = new URL(input.trim());
    if (url.username || url.password || !["http:", "https:"].includes(url.protocol)) return "";
    url.hash = "";
    return url.href;
  } catch {
    return "";
  }
}

function safeName(raw, fallback, maxBytes) {
  const clean = String(raw || "").normalize("NFC")
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/\.{2,}/g, " ").replace(/\s+/g, " ")
    .replace(/^[. ]+|[. ]+$/g, "").replace(/\.pdf$/i, "");
  const encoder = new TextEncoder();
  let name = "", bytes = 0;
  for (const character of clean) {
    bytes += encoder.encode(character).length;
    if (bytes > maxBytes) break;
    name += character;
  }
  name = name.replace(/[. ]+$/g, "") || fallback;
  const device = /^(?:con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])\s*(?:\.|$)/i;
  return device.test(name) ? "_" + name : name;
}

function pdfPath(job, page, title) {
  if (!job.batch) return safeName(title, "Gallery", 176) + ".pdf";
  const folder = safeName(job.collection, "Collection", 70);
  const name = safeName(title, "Gallery", 96);
  const index = String(page.index).padStart(Math.max(3, String(job.size).length), "0");
  return `WebGalleryPDF/${folder}/${index} - ${name}.pdf`;
}

function wait(ms, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    function stop() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}

function missingImage(status) {
  return status === 404 || status === 410;
}

async function request(type, url, signal) {
  signal.throwIfAborted();
  let result = await chrome.runtime.sendMessage({ type, url });
  signal.throwIfAborted();
  // Retry the image once, bypassing any cached "not found" response. Never
  // treat a missing webpage or a rate limit on the retry as a missing image.
  if (type === "FETCH_IMAGE" && missingImage(result?.status)) {
    await wait(400, signal);
    result = await chrome.runtime.sendMessage({ type, url, refresh: true });
    signal.throwIfAborted();
  }
  if (!result?.ok) {
    const error = new Error(result?.error || "The browser did not return a response.");
    error.status = result?.status;
    throw error;
  }
  return result;
}

async function loadImage(item, signal) {
  const image = new Image();
  image.src = item.url.startsWith("data:") ? item.url :
    (await request("FETCH_IMAGE", item.url, signal)).dataUrl;
  await image.decode();
  signal.throwIfAborted();
  item.width = image.naturalWidth;
  item.height = image.naturalHeight;
  item.exact = true;
  if (!item.width || !item.height) throw new Error("Image dimensions unavailable.");
  return image;
}

async function makeJpeg(item, job, signal) {
  const image = await loadImage(item, signal);
  let canvas;
  try {
    // HTML dimensions may describe the layout or a placeholder. Use the
    // decoded image in both modes, before allocating a canvas or JPEG bytes.
    const { naturalWidth: width, naturalHeight: height } = image;
    if (width < job.minimum) return null;
    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("The browser could not allocate an image canvas.");
    context.fillStyle = "#FFFFFF";
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", job.quality));
    if (blob?.type !== "image/jpeg") throw new Error("JPEG conversion failed.");
    return { width, height, bytes: new Uint8Array(await blob.arrayBuffer()) };
  } finally {
    if (canvas) canvas.width = canvas.height = 0;
    image.removeAttribute("src");
  }
}

// A download ID can be assigned before Save As closes. Listen first, then
// check the current state so even tiny files and canceled dialogs are handled.
function downloadResult(id) {
  return new Promise((resolve, reject) => {
    function onChanged(change) {
      if (change.id === id && change.state) check();
    }
    async function check() {
      try {
        const [file] = await chrome.downloads.search({ id });
        if (file?.state === "in_progress") return;
        if (file?.state === "complete") resolve(true);
        else if (file?.error === "USER_CANCELED") resolve(false);
        else reject(new Error("Download interrupted. Check your browser’s downloads."));
      } catch (error) {
        reject(error);
      }
      chrome.downloads.onChanged.removeListener(onChanged);
    }
    chrome.downloads.onChanged.addListener(onChanged);
    check();
  });
}

async function savePdf(pages, filename, saveAs) {
  const url = URL.createObjectURL(buildPdfFromJpegs(pages));
  pages.length = 0;
  let id;
  try {
    id = await chrome.downloads.download({ url, filename, saveAs });
  } finally {
    // The browser now holds its own reference, or the request failed.
    URL.revokeObjectURL(url);
  }
  return downloadResult(id);
}

const $ = id => document.getElementById(id);
const newList = () => ({ items: [], selected: new Set(), reverse: false });
const state = {
  mode: "gallery", gallery: newList(), batch: newList(),
  source: null, job: null, controller: null, measuring: false,
  scanning: false, linking: false
};

function minimumWidth() {
  const value = $("minimum").valueAsNumber;
  return Number.isFinite(value) ? Math.max(0, Math.min(65535, Math.round(value))) : 300;
}

function listing() {
  const list = state[state.mode];
  const entries = state.mode === "batch" ? list.items :
    list.items.filter(item => meetsWidth(item, minimumWidth()));
  const numbered = entries.map((item, i) => ({ item, index: i + 1 }));
  return list.reverse ? numbered.reverse() : numbered;
}

function captureJob() {
  const batch = state.mode === "batch";
  const list = state[state.mode];
  const selected = listing().filter(({ item }) => list.selected.has(item.url));
  const pages = batch ? selected.map(({ item, index }) => ({ ...item, index })) :
    [{ index: 1, label: state.source.title, images: selected.map(entry => entry.item) }];
  return {
    pages, batch, size: list.items.length,
    title: batch ? safeName($("collection").value, "Collection", 70) : state.source.title,
    collection: $("collection").value, minimum: minimumWidth(), quality: Number($("quality").value),
    saveAs: !batch && $("saveAs").checked, delay: Number($("delay").value) * 1000,
    saved: new Set(), failed: new Set()
  };
}

function failedPages(job) {
  return job.pages.filter(page => job.failed.has(page.index));
}

async function fetchGallery(url, signal) {
  const response = await request("FETCH_HTML", url, signal);
  return scanPage(response.url || url, null, response.html);
}

async function exportPage(job, page, row, signal) {
  const gallery = job.batch ? await fetchGallery(page.url, signal) :
    { title: page.label, images: page.images };
  row.name.textContent = gallery.title;
  const items = gallery.images;
  const pages = [];
  try {
    for (const [i, image] of items.entries()) {
      signal.throwIfAborted();
      imageProgress(i, items.length);
      setPhase(`Processing image ${i + 1} of ${items.length}…`);
      try {
        const jpeg = await makeJpeg(image, job, signal);
        signal.throwIfAborted();
        if (jpeg) pages.push(jpeg);
      } catch (error) {
        signal.throwIfAborted();
        if (!missingImage(error.status)) {
          throw new Error(`Image ${i + 1} (${image.filename}) — ${error.message}`);
        }
        logSkipped(row, image.url, error.status);
      }
      imageProgress(i + 1, items.length);
    }

    if (!pages.length) {
      if (row.skipped.length) throw new Error(`No valid images remain. ${skipSummary(row)}.`);
      throw new Error(items.length ? "No images meet the minimum width." :
        "No image sources found in the page HTML.");
    }
    const count = pages.length;
    const filename = pdfPath(job, page, gallery.title);
    setPhase(job.saveAs ? "Choose where to save the PDF…" : "Saving PDF…");
    const saved = await savePdf(pages, filename, job.saveAs);
    return saved ? count : 0;
  } finally {
    // Discard partial output on errors and cancellation as well.
    pages.length = 0;
  }
}

async function runQueue(job, queue, signal) {
  for (const [i, page] of queue.entries()) {
    signal.throwIfAborted();
    const row = beginRow(job, page, i, queue.length);
    try {
      const count = await exportPage(job, page, row, signal);
      if (!count) {
        finishRow(row, job.batch ? "failed" : "stopped", "Save canceled.");
        if (!job.batch) return "Save canceled.";
        job.failed.add(page.index);
      } else {
        job.saved.add(page.index);
        job.failed.delete(page.index);
        const images = `${count} ${count === 1 ? "image" : "images"}`;
        finishRow(row, "saved", row.skipped.length ? `Saved (${images}, ${skipSummary(row)})` : images);
      }
    } catch (error) {
      if (signal.aborted) {
        finishRow(row, "stopped", "Stopped before saving.");
        throw signal.reason;
      }
      job.failed.add(page.index);
      finishRow(row, "failed", error.message || "Could not save this page.");
    }
    $("overall").value = i + 1;
    updateJobStats(job);
    if (i + 1 < queue.length) {
      setPhase(`Next page in ${job.delay / 1000}s…`);
      await wait(job.delay, signal);
    }
  }
  if (job.failed.size) return "Finished with errors.";
  return job.batch ? "Queue complete." : "PDF saved.";
}

async function startExport(retry = false) {
  if (state.controller || state.linking) return;
  if (retry) {
    if (!state.job?.failed.size) return;
  } else {
    if (state.mode === "activity" || $("export").disabled) return;
    state.job = captureJob();
    $("log").replaceChildren();
  }
  const job = state.job;
  const queue = retry ? failedPages(job) : job.pages;
  const signal = startOperation();
  $("jobTitle").textContent = $("jobTitle").title = job.title;
  $("jobType").textContent = retry ? "Retry" : job.batch ? "Batch queue" : "Gallery";
  $("overallGroup").hidden = !job.batch;
  $("overall").max = queue.length;
  $("overall").value = 0;
  updateJobStats(job);
  state.mode = "activity";
  render();
  try {
    const result = await runQueue(job, queue, signal);
    setPhase(result, job.failed.size ? "failed" : job.saved.size ? "saved" : "");
  } catch (error) {
    setPhase(signal.aborted ? "Stopped. Saved files are unchanged." : error.message);
  } finally {
    finishOperation();
  }
}

function element(tag, className, value) {
  const el = document.createElement(tag);
  el.className = className;
  if (value != null) el.textContent = value;
  return el;
}

function message(text = "", error = false) {
  $("message").hidden = !text;
  $("message").dataset.error = String(error);
  $("message").textContent = text;
}

function resolution(item) {
  if (!item.width) return "Unknown";
  const size = item.height ? `${item.width} × ${item.height}` : `${item.width}px wide`;
  return item.exact ? size : "≈ " + size;
}

function renderList() {
  const batch = state.mode === "batch";
  const list = state[state.mode];
  const rows = listing();
  const container = $("list");
  const scroll = container.scrollTop;
  const fragment = document.createDocumentFragment();
  $("picker").hidden = !rows.length;
  $("empty").hidden = !!rows.length;
  $("reverse").setAttribute("aria-pressed", String(list.reverse));

  if (!rows.length) {
    let title = "Open a webpage";
    let hint = "Visit a gallery, portfolio or document to see the images on that page.";
    if (batch) {
      title = "Queue your first page";
      hint = "Add URLs above or scan links from the current page. Each selected page becomes a separate PDF.";
    } else if (state.scanning) {
      title = "Scanning your page…";
      hint = "";
    } else if (state.source?.hiddenCount) {
      title = "No images match these filters";
      hint = "Uncheck “Ignore avatars & small UI images” or lower the minimum width.";
    } else if (state.source) {
      title = list.items.length ? "No images match this width" : "No images detected";
      hint = list.items.length ? "Lower the minimum width or check image sizes." :
        "Scroll to load more images, then choose Rescan Page.";
    } else if (state.scanError) {
      title = "Couldn’t scan this page";
      hint = state.scanError;
    }
    $("emptyTitle").textContent = title;
    $("emptyHint").textContent = hint;
  }

  for (const { item, index } of rows) {
    const entry = element("div", "entry");
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = String(index);
    box.checked = list.selected.has(item.url);
    box.disabled = state.measuring;
    box.addEventListener("change", () => {
      if (box.checked) list.selected.add(item.url);
      else list.selected.delete(item.url);
      updateSelection();
    });
    const id = element("span", "index", String(index).padStart(2, "0"));
    const details = element("span", "details");
    const name = batch ? item.label || new URL(item.url).hostname : item.alt || item.filename;
    const secondary = batch ? item.url : item.alt && item.alt !== item.filename ? item.filename : "";
    const heading = element("span", "label", name);
    heading.dir = "auto";
    details.append(heading);
    if (secondary) details.append(element("span", "filename", secondary));
    label.title = [name, secondary].filter(Boolean).join("\n");
    label.append(box, id, details);
    entry.append(label);
    if (batch) {
      const remove = element("button", "remove", "×");
      remove.setAttribute("aria-label", `Remove page ${index} from queue`);
      remove.title = "Remove page";
      remove.addEventListener("click", () => {
        list.items = list.items.filter(other => other.url !== item.url);
        list.selected.delete(item.url);
        message();
        render();
      });
      entry.append(remove);
    } else {
      label.append(element("span", "size", resolution(item)));
    }
    fragment.append(entry);
  }
  container.replaceChildren(fragment);
  container.scrollTop = scroll;
  updateSelection(rows);
}

function updateSelection(rows = listing()) {
  const selected = state[state.mode].selected;
  const count = rows.filter(({ item }) => selected.has(item.url)).length;
  $("selected").textContent = `${count} of ${rows.length} selected`;
  $("export").disabled = !count || !!state.controller || state.linking ||
    (state.mode === "gallery" && state.scanning);
}

function nearEnd(log) {
  return log.scrollHeight - log.scrollTop - log.clientHeight < 40;
}

function render() {
  const { mode, controller, measuring, job, source } = state;
  const activity = mode === "activity";
  const batch = mode === "batch";
  const busy = !!controller;
  const follow = !$("activity").hidden && nearEnd($("log"));

  for (const key of ["gallery", "batch", "activity"]) {
    const tab = $(key + "Tab");
    tab.setAttribute("aria-pressed", String(mode === key));
    tab.disabled = (busy || state.linking) && mode !== key;
  }
  $("rescan").disabled = busy || state.scanning || state.linking;
  $("activityTab").hidden = !job;
  $("work").hidden = activity;
  $("activity").hidden = !activity;
  $("measuring").hidden = !measuring;
  $("cancel").hidden = !busy;
  $("back").hidden = !activity || busy;
  $("retry").hidden = !activity || busy || !job?.failed.size;
  $("settings").hidden = activity || busy || (!batch && !source);

  if (activity) {
    $("back").textContent = job.batch ? "Back to Batch Queue" : "Back to Gallery";
    $("tip").textContent = busy ? "Keep the panel open. You can switch tabs." :
      job.failed.size ? "Check the failed pages before retrying." :
      job.batch && job.saved.size ? "Find your files in WebGalleryPDF under Downloads." :
      "Choose a tab above to start another export.";
    if (follow) $("log").scrollTop = $("log").scrollHeight;
    return;
  }

  $("pageInfo").hidden = batch || !source;
  $("queueTools").hidden = !batch;
  $("outputOptions").hidden = !batch;
  $("galleryOptions").hidden = batch;
  $("scanLinks").disabled = $("addUrls").disabled = state.linking;
  $("exportText").textContent = batch ? "Export Selected Pages" : "Export Gallery to PDF";
  $("tip").textContent = batch ? "One PDF per page in WebGalleryPDF under Downloads." :
    "Keep the panel open. You can switch tabs.";
  if (!batch && source) {
    $("host").textContent = new URL(source.url).hostname;
    $("pageTitle").textContent = $("pageTitle").title = source.title;
    $("hiddenCount").hidden = !source.hiddenCount;
    $("hiddenCount").textContent = `${source.hiddenCount} hidden`;
    const pending = state.gallery.items.some(image => !image.exact);
    $("check").hidden = $("sizeNote").hidden = !pending;
    $("check").disabled = measuring || state.scanning;
  }
  for (const name of ["selectAll", "clear", "applyRange", "range", "reverse"]) {
    $(name).disabled = measuring;
  }
  renderList();
}

function updateJobStats(job) {
  $("stats").textContent = `${job.saved.size} saved · ${job.failed.size} failed`;
  $("errors").hidden = job.failed.size === 0;
  $("errors").textContent = String(job.failed.size);
}

function setPhase(text, outcome = "") {
  $("phase").textContent = text;
  $("phase").dataset.state = outcome;
}

function imageProgress(done, total) {
  $("imagesDone").max = total || 1;
  $("imagesDone").value = done;
  $("imagesLabel").textContent = total ? `${done} of ${total} ${total === 1 ? "image" : "images"}` : "—";
}

function beginRow(job, page, i, count) {
  $("overallLabel").textContent = `Page ${i + 1} of ${count}`;
  imageProgress(0, 0);
  setPhase(job.batch ? "Reading webpage…" : "Preparing images…");
  const log = $("log");
  const follow = nearEnd(log);
  const row = document.createElement("li");
  const name = element("span", "", page.label || page.url);
  name.dir = "auto";
  const details = element("div", "details");
  details.append(name);
  const badge = element("span", "badge", "Active");
  if (job.batch) row.append(element("span", "index", String(page.index).padStart(2, "0")));
  row.append(details, badge);
  log.append(row);
  if (follow) log.scrollTop = log.scrollHeight;
  return { row, details, name, badge, skipped: [] };
}

function logSkipped(entry, url, status) {
  const log = $("log");
  const follow = nearEnd(log);
  entry.skipped.push(status);
  if (!entry.urls) {
    entry.urls = element("details", "skipped");
    entry.urls.append(element("summary", "", "Skipped URLs"));
    entry.urls.open = true;
    entry.details.append(entry.urls);
  }
  entry.urls.append(element("p", "", `HTTP ${status} · ${url}`));
  if (follow) log.scrollTop = log.scrollHeight;
}

function skipSummary(entry) {
  const reasons = [...new Set(entry.skipped)].map(code => `HTTP ${code}`);
  return `${entry.skipped.length} skipped: ${reasons.join(", ")}`;
}

function finishRow(entry, state, text) {
  const log = $("log");
  const follow = nearEnd(log);
  entry.row.dataset.state = state;
  entry.badge.textContent = { saved: "Saved", stopped: "Stopped", failed: "Failed" }[state];
  if (state === "saved" && entry.skipped.length) entry.badge.textContent = "✓";
  entry.name.after(element("p", "", text));
  if (follow) log.scrollTop = log.scrollHeight;
}

// Only inspect tabs belonging to this panel's window. Ignore stale script
// results and coalesce navigation events during a job into a single rescan.
let windowId;
let scanTimer;
let revision = 0;
let pendingScan = false;

async function readTab(linkFilter = null) {
  const [tab] = await chrome.tabs.query({ active: true, windowId });
  if (!Number.isInteger(tab?.id) || !/^https?:\/\//i.test(tab.url || "")) return null;
  const [frame] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    world: "MAIN",
    func: scanPage,
    args: [tab.url, linkFilter, null, $("ignoreUi").checked]
  });
  return frame?.result ? { ...frame.result, url: tab.url, id: tab.id } : null;
}

function scheduleScan(delay = 0) {
  if (state.controller) {
    pendingScan = true;
    return;
  }
  clearTimeout(scanTimer);
  const ticket = ++revision;
  state.scanning = true;
  $("rescan").disabled = true;
  if (state.mode === "gallery") $("export").disabled = $("check").disabled = true;
  scanTimer = setTimeout(async () => {
    let page = null, error = "";
    try {
      page = await readTab();
    } catch {
      error = "Check website access for this extension, then rescan a regular webpage.";
    }
    if (ticket !== revision || state.controller) return;
    state.scanning = false;
    state.scanError = error;
    const same = page && state.source?.url === page.url && state.source.id === page.id;
    const prior = state.gallery;
    const list = newList();
    list.items = page?.images || [];
    list.reverse = !!same && prior.reverse;
    const previous = new Map(prior.items.map(image => [image.url, image]));
    for (const item of list.items) {
      const old = previous.get(item.url);
      if (!same || !old || prior.selected.has(item.url)) list.selected.add(item.url);
      if (same && old?.exact && !item.exact) {
        Object.assign(item, { width: old.width, height: old.height, exact: true });
      }
    }
    state.gallery = list;
    state.source = page ? {
      url: page.url, id: page.id, title: page.title, hiddenCount: page.hiddenCount
    } : null;
    if (state.mode === "gallery") {
      message();
      if (!same) {
        $("range").value = "";
        $("list").scrollTop = 0;
      }
    }
    render();
  }, delay);
}

function startOperation() {
  if (state.scanning) pendingScan = true;
  clearTimeout(scanTimer);
  revision++;
  state.scanning = false;
  state.controller = new AbortController();
  $("cancel").disabled = false;
  $("stopText").textContent = "Cancel";
  return state.controller.signal;
}

function finishOperation() {
  state.controller = null;
  state.measuring = false;
  render();
  if (pendingScan) {
    pendingScan = false;
    scheduleScan();
  }
}

async function checkSizes() {
  if (state.controller || state.scanning) return;
  const unknown = state.gallery.items.filter(image => !image.exact);
  if (!unknown.length) return;
  const signal = startOperation();
  state.measuring = true;
  $("measured").max = unknown.length;
  $("measured").value = 0;
  message();
  render();
  let failures = 0;
  try {
    for (const [i, item] of unknown.entries()) {
      signal.throwIfAborted();
      $("measureLabel").textContent = `Checking image ${i + 1} of ${unknown.length}…`;
      try {
        const image = await loadImage(item, signal);
        image.removeAttribute("src");
      } catch {
        signal.throwIfAborted();
        failures++;
      }
      $("measured").value = i + 1;
    }
    if (failures) message(`Could not check ${failures} image(s). Those sizes are still estimates.`, true);
    else message("Image sizes verified.");
  } catch {
    message("Size check stopped.");
  } finally {
    finishOperation();
  }
}

function addPages(entries) {
  const list = state.batch;
  const known = new Set(list.items.map(item => item.url));
  let added = 0, invalid = 0, duplicate = 0;
  for (const entry of entries) {
    const url = queueUrl(entry.url);
    if (!url) {
      invalid++;
    } else if (known.has(url)) {
      duplicate++;
    } else {
      known.add(url);
      list.items.push({ url, label: entry.label });
      list.selected.add(url);
      added++;
    }
  }
  const summary = [`${added} ${added === 1 ? "page" : "pages"} added`];
  if (duplicate) summary.push(`${duplicate} duplicate` + (duplicate === 1 ? "" : "s"));
  if (invalid) summary.push(`${invalid} invalid`);
  message(summary.join(" · "), !!invalid);
  render();
  return invalid;
}

async function scanLinks() {
  if (state.linking || state.controller) return;
  state.linking = true;
  message("Scanning links…");
  render();
  try {
    const result = await readTab($("contains").value);
    if (!result) message("Open a regular webpage in this window first.", true);
    else if (!result.links.length) message("No matching links found.");
    else addPages(result.links);
  } catch {
    message("Could not scan links. Check website access and try again.", true);
  } finally {
    state.linking = false;
    render();
  }
}

function switchMode(mode) {
  if (state.controller || state.linking) return;
  state.mode = mode;
  $("range").value = "";
  message();
  render();
}

function selectRows(positions) {
  const list = state[state.mode];
  list.selected = new Set(listing().filter(row => positions.has(row.index)).map(row => row.item.url));
  message();
  renderList();
}

$("galleryTab").addEventListener("click", () => switchMode("gallery"));
$("batchTab").addEventListener("click", () => switchMode("batch"));
$("activityTab").addEventListener("click", () => switchMode("activity"));
$("back").addEventListener("click", () => switchMode(state.job.batch ? "batch" : "gallery"));
$("rescan").addEventListener("click", () => {
  if (state.mode === "activity") switchMode("gallery");
  if (state.mode === "batch") message("Use Scan Links from Page to add links to the existing queue.");
  scheduleScan();
});
$("check").addEventListener("click", checkSizes);
$("ignoreUi").addEventListener("change", () => {
  $("range").value = "";
  $("list").scrollTop = 0;
  message();
  scheduleScan();
});
$("minimum").addEventListener("input", () => {
  $("range").value = "";
  message();
  if (state.mode === "gallery") renderList();
});
$("minimum").addEventListener("change", () => {
  $("minimum").value = String(minimumWidth());
  if (state.mode === "gallery") renderList();
});
$("selectAll").addEventListener("click", () => selectRows(new Set(listing().map(row => row.index))));
$("clear").addEventListener("click", () => selectRows(new Set()));
$("applyRange").addEventListener("click", () => {
  try {
    selectRows(parseRange($("range").value, listing().length));
  } catch (error) {
    message(error.message, true);
  }
});
$("range").addEventListener("keydown", event => {
  if (event.key === "Enter") $("applyRange").click();
});
$("reverse").addEventListener("click", () => {
  const list = state[state.mode];
  list.reverse = !list.reverse;
  renderList();
  $("list").scrollTop = 0;
});
$("addUrls").addEventListener("click", () => {
  const entries = $("urls").value.split(/\r?\n/).filter(line => line.trim()).map(url => ({ url }));
  if (!entries.length) return message("Paste one HTTP or HTTPS URL per line.", true);
  if (!addPages(entries)) $("urls").value = "";
});
$("scanLinks").addEventListener("click", scanLinks);
$("export").addEventListener("click", () => startExport());
$("retry").addEventListener("click", () => startExport(true));
$("cancel").addEventListener("click", () => {
  if (!state.controller) return;
  $("cancel").disabled = true;
  $("stopText").textContent = "Stopping…";
  setPhase("Stopping after the current step…");
  state.controller.abort();
});

chrome.tabs.onActivated.addListener(({ windowId: activeWindow }) => {
  if (activeWindow === windowId) scheduleScan(100);
});
chrome.tabs.onUpdated.addListener((_id, changes, tab) => {
  if (tab.windowId === windowId && tab.active && (changes.url || changes.status === "complete")) {
    scheduleScan(150);
  }
});
chrome.windows.getCurrent().then(win => {
  windowId = win.id;
  scheduleScan();
});
