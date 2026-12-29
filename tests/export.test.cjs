"use strict";

// Run from the repository root with node --test. No browser or packages needed.
const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveObjectURL } = require("node:buffer");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const { randomUUID } = require("node:crypto");

// Synthetic origins keep the test independent of any real host.
const base = new URL("https://" + randomUUID() + ":8443/").href;
const source = base + "collections/one?view=large#top";

// 300 × 8 black RGB JPEG, exactly on the default width boundary.
const jpeg = Buffer.from(
  "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDg" +
  "sLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQU" +
  "FBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAAIASwDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAw" +
  "QFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkK" +
  "FhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmq" +
  "KjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEB" +
  "AQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRob" +
  "HBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOE" +
  "hYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+P" +
  "n6/9oADAMBAAIRAxEAPwD8qqKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKK" +
  "KACiiigAooooAKKKKACiiigAooooAKKKKAP/2Q==", "base64"
);

class Element {
  children = [];
  dataset = {};
  textContent = "";
  append(...children) {
    for (const child of children) child.parent = this;
    this.children.push(...children);
  }
  after(child) {
    const siblings = this.parent.children;
    siblings.splice(siblings.indexOf(this) + 1, 0, child);
  }
  get text() {
    return [this.textContent, ...this.children.map(child => child.text)].join("\n");
  }
  addEventListener() {}
}

function setup(responses) {
  const calls = [], downloads = [], elements = new Map();
  const rules = new Map(), updates = [], activeRules = [];
  let connect;
  const event = { addListener() {}, removeListener() {} };
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, new Element());
      return elements.get(id);
    },
    createElement(tag) {
      if (tag !== "canvas") return new Element();
      return {
        getContext: () => ({ fillRect() {}, drawImage() {} }),
        toBlob: done => done(new Blob([jpeg], { type: "image/jpeg" }))
      };
    }
  };
  // The production service worker, queue, PDF writer and activity rendering
  // all run here. Only the network and browser APIs are replaced.
  let handleMessage;
  const runtime = {
    id: "local", getURL: path => "chrome-extension://" + runtime.id + "/" + path,
    onStartup: event, onInstalled: event,
    onConnect: { addListener(fn) { connect = fn; } },
    connect({ name }) {
      const port = {
        name, sender: { id: runtime.id, url: runtime.getURL("sidepanel.html") },
        onDisconnect: { addListener(fn) { port.disconnect = fn; } }
      };
      connect(port);
      return port;
    },
    onMessage: { addListener(fn) { handleMessage = fn; } },
    sendMessage: message => new Promise(resolve => {
      handleMessage(message, { id: runtime.id, url: runtime.getURL("sidepanel.html") }, resolve);
    })
  };
  const chrome = {
    runtime,
    declarativeNetRequest: {
      async updateSessionRules(update) {
        updates.push(update);
        for (const id of update.removeRuleIds || []) rules.delete(id);
        for (const rule of update.addRules || []) rules.set(rule.id, rule);
      }
    },
    sidePanel: { async setPanelBehavior() {} },
    tabs: { onActivated: event, onUpdated: event },
    windows: { getCurrent: () => new Promise(() => {}) },
    downloads: {
      onChanged: event, search: async () => [{ state: "complete" }],
      async download({ url, filename }) {
        downloads.push({ url, filename, pdf: resolveObjectURL(url) });
        return downloads.length;
      }
    }
  };
  const context = vm.createContext({
    chrome, document, URL, TextEncoder, Uint8Array, Blob, AbortSignal, AbortController, btoa,
    clearTimeout, setTimeout: fn => setTimeout(fn, 0),
    async fetch(url, options) {
      calls.push([url, options.cache]);
      activeRules.push(rules.get(9001));
      const status = responses.shift();
      if (status instanceof Error) throw status;
      const data = url.endsWith("tiny") ? Uint8Array.of(0) : jpeg;
      return new Response(data, { status, headers: { "Content-Type": "image/jpeg" } });
    },
    Image: class {
      async decode() {
        this.naturalWidth = this.src.endsWith(",AA==") ? 1 : 300;
        this.naturalHeight = 8;
      }
      removeAttribute() {}
    }
  });
  for (const filename of ["background.js", "pdf-builder.js", "zip-builder.js", "sidepanel.js"]) {
    vm.runInContext(readFileSync(join(__dirname, "..", filename), "utf8"), context, { filename });
  }
  const job = { saved: new Set(), failed: new Set(), minimum: 300, quality: 0.92 };
  async function run(names, batch = false) {
    const images = names.map(filename => ({ url: base + filename, filename }));
    const page = { index: 1, label: "Album", images, url: source };
    Object.assign(job, { batch, pages: [page], size: 1, collection: "Folder" });
    if (batch) {
      images[0].width = 12;
      if (images[1]) images[1].width = 1024;
      context.fetchGallery = async () => ({ title: "Album", images });
    }
    await context.runQueue(job, job.pages, new AbortController().signal);
    return document.getElementById("log").text;
  }
  return { context, run, job, calls, downloads, rules, updates, activeRules, connect };
}

async function checkPdf({ url, pdf }, count) {
  assert.equal(resolveObjectURL(url), undefined, "object URL should have been revoked");
  assert.equal(pdf.type, "application/pdf");
  const raw = Buffer.from(await pdf.arrayBuffer()).toString("latin1");
  assert.ok(raw.startsWith("%PDF-1.4\n"));
  assert.ok(raw.includes("/Type /Pages /Count " + count + " /Kids"));
  assert.equal(raw.split(jpeg.toString("latin1")).length - 1, count);
  const offset = Number(raw.match(/startxref\n(\d+)\n%%EOF\n$/)[1]);
  const table = raw.slice(offset).split("\n");
  assert.equal(table[0], "xref");
  assert.equal(table[1], "0 " + (3 + count * 3));
  for (let i = 1; i < 3 + count * 3; i++) {
    const at = Number(table[i + 2].slice(0, 10));
    assert.ok(raw.startsWith(i + " 0 obj\n", at), "incorrect object offset " + i);
  }
}

test("a persistent 404 is retried once and logged while both good images form a valid PDF", async () => {
  const { run, job, calls, downloads } = setup([200, 404, 404, 200]);
  const log = await run(["first", "missing", "last"]);
  const missing = base + "missing";
  assert.deepEqual(calls, [
    [base + "first", "default"], [missing, "default"],
    [missing, "reload"], [base + "last", "default"]
  ]);
  assert.ok(log.includes("Saved · 2/3 images (1 skipped: #2 HTTP 404)"));
  assert.ok(log.includes(missing));
  assert.equal(job.failed.size, 0);
  assert.equal(job.saved.size, 1);
  assert.equal(downloads.length, 1);
  await checkPdf(downloads[0], 2);
});

test("batch uses decoded width, silently filters a pixel and records a missing 410", async () => {
  const { run, downloads } = setup([200, 200, 410, 410]);
  const log = await run(["large", "tiny", "gone"], true);
  assert.ok(log.includes("Saved · 1/2 images (1 skipped: #3 HTTP 410)"));
  assert.ok(!log.includes("tiny"));
  assert.equal(downloads[0].filename, "WebGalleryPDF/Folder/001 - Album.pdf");
  await checkPdf(downloads[0], 1);
});

test("a successful retry is included without any skip warning", async () => {
  const { run, downloads } = setup([404, 200]);
  assert.doesNotMatch(await run(["recovered"]), /skipped/i);
  await checkPdf(downloads[0], 1);
});

test("no usable images leaves the page available for retry without creating a PDF", async () => {
  const { run, job, downloads } = setup([410, 410, 200]);
  assert.match(await run(["gone", "tiny"]), /No valid images remain/);
  assert.ok(job.failed.has(1));
  assert.equal(downloads.length, 0);
});

for (const code of [429, 503]) {
  test("HTTP " + code + " prevents partial output even on a missing image's retry", async () => {
    const { run, context, job, downloads } = setup([200, 404, code, 200, 200]);
    const log = await run(["first", "limited"]);
    assert.ok(log.includes("HTTP " + code));
    assert.equal(downloads.length, 0);
    assert.ok(job.failed.has(1));
    await context.runQueue(job, context.failedPages(job), new AbortController().signal);
    assert.equal(job.failed.size, 0);
    await checkPdf(downloads[0], 2);
  });
}

test("a trailing HTTP 403 saves all 142 successful inputs of a 143-image batch PDF", async () => {
  const { context, run, job, downloads, calls, rules } = setup([...Array(142).fill(200), 403, 403]);
  assert.equal(context.cleanSettings({}).skipFailedImages, true);
  const names = Array.from({ length: 143 }, (_, i) => "page-" + (i + 1) + ".jpg");
  const log = await run(names, true);
  const last = base + "page-143.jpg";
  assert.deepEqual(calls.slice(-2), [[last, "default"], [last, "reload"]]);
  assert.equal(calls.length, 144);
  assert.ok(log.includes("Saved · 142/143 images (1 skipped: #143 HTTP 403)"));
  assert.ok(log.includes("#143 HTTP 403 · " + last));
  assert.match(log, /Warning/);
  assert.equal(rules.size, 0);
  assert.equal(job.failed.size, 0);
  assert.deepEqual([...job.saved], [1]);
  assert.equal(downloads.length, 1);
  await checkPdf(downloads[0], 142);
});

for (const format of ["cbz", "zip"]) {
  test(format + " keeps valid JPEGs in order across a missing middle image and a trailing 403", async () => {
    const { run, job, downloads } = setup([200, 404, 404, 200, 403, 403]);
    job.format = format;
    const log = await run(["first", "missing", "next", "last"], true);
    assert.ok(log.includes("Saved · 2/4 images (2 skipped: #2 HTTP 404, #4 HTTP 403)"));
    assert.ok(log.includes("#2 HTTP 404 · " + base + "missing"));
    assert.ok(log.includes("#4 HTTP 403 · " + base + "last"));
    assert.equal(job.failed.size, 0);
    assert.equal(downloads.length, 1);
    assert.ok(downloads[0].filename.endsWith("." + format));
    const entries = extractStored(Buffer.from(await downloads[0].pdf.arrayBuffer()));
    assert.deepEqual(entries.map(x => x.name), ["001.jpg", "002.jpg"]);
    assert.ok(entries.every(x => x.bytes.equals(jpeg)));
  });
}

for (const format of ["pdf", "cbz", "zip"]) {
  test(format + " strict mode fails the item after one retry without a partial file", async () => {
    for (const status of [403, 404, new TypeError("offline")]) {
      const { run, job, downloads, calls } = setup([200, status, status]);
      Object.assign(job, { format, skipFailedImages: false });
      const log = await run(["good", "blocked"], true);
      assert.equal(calls.length, 3);
      assert.match(log, /Failed/);
      assert.doesNotMatch(log, /skipped/i);
      assert.ok(job.failed.has(1));
      assert.equal(downloads.length, 0);
    }
  });

  test(format + " with only failed images stays retryable and never downloads an empty file", async () => {
    const { run, job, downloads, context } = setup([403, 403, 404, 404, 200, 200]);
    job.format = format;
    assert.match(await run(["gone", "blocked"], true), /No valid images remain/);
    assert.deepEqual([...job.failed], [1]);
    assert.equal(downloads.length, 0);
    const retry = context.failedPages(job, 1);
    await context.runQueue(job, retry, new AbortController().signal);
    assert.deepEqual([...job.saved], [1]);
    assert.equal(context.failedPages(job, 1).length, 0);
    assert.equal(downloads.length, 1);
  });
}

test("transient network and 403 errors recover without warnings, persistent network errors skip", async () => {
  const offline = new TypeError("Failed to fetch");
  const { run, downloads, calls, rules } = setup([offline, 200, 403, 200, offline, offline, 200]);
  const log = await run(["reconnect", "recover", "offline", "tail"], true);
  assert.ok(log.includes("Saved · 3/4 images (1 skipped: #3 Network error)"));
  assert.ok(log.includes("#3 Network error · " + base + "offline"));
  assert.doesNotMatch(log, /#1 |#2 |HTTP 0/);
  assert.equal(calls.length, 7);
  assert.equal(rules.size, 0);
  await checkPdf(downloads[0], 3);
});

test("non-image responses and worker failures are never reported as network skips", async () => {
  for (const kind of ["mime", "rule"]) {
    const { context, job, run, downloads } = setup([200, 200]);
    if (kind === "mime") {
      context.fetch = async () => new Response("<html>", { headers: { "Content-Type": "text/html" } });
    } else {
      context.setImageReferer = async () => { throw new Error("Rule failure"); };
    }
    const log = await run(["first", "second"], true);
    assert.doesNotMatch(log, /skipped/i);
    assert.ok(job.failed.has(1));
    assert.equal(downloads.length, 0);
  }
});

test("a source-tab retry uses the original document even after switching tabs", async () => {
  const { context, run, downloads, calls } = setup([200, 403]);
  const injected = [];
  context.chrome.tabs.query = async () => [
    { id: 5, status: "complete", active: true, url: base + "elsewhere" },
    { id: 7, status: "complete", active: false, url: source }
  ];
  context.chrome.scripting = { async executeScript(options) {
    injected.push(options);
    return [{ result: { ok: true, dataUrl: "data:image/jpeg;base64," + jpeg.toString("base64") } }];
  } };
  const log = await run(["first", "tab"], true);
  assert.equal(calls.length, 2);
  assert.equal(injected.length, 1);
  assert.equal(injected[0].world, "ISOLATED");
  assert.equal(injected[0].target.tabId, 7);
  assert.deepEqual([...injected[0].args], [source, base + "tab"]);
  assert.doesNotMatch(log, /Warning|Failed/);
  await checkPdf(downloads[0], 2);
  context.location = { href: base + "navigated" };
  assert.equal(await context.fetchDocumentImage(source, base + "tab"), null);
  assert.equal(calls.length, 2, "a navigation race must not issue a request");
});

test("live scans reject broken sources without dropping genuine lazy, pending or alternate candidates", () => {
  const node = (attrs, changes = {}) => ({
    localName: "img", complete: true, naturalWidth: 0, naturalHeight: 0,
    currentSrc: attrs.src ? new URL(attrs.src, source).href : "",
    getAttribute: key => attrs[key], getBoundingClientRect: () => ({ width: 540 }),
    closest: () => null, ...changes
  });
  const nodes = [
    node({ src: "/bad.jpg" }),
    node({ src: "/pending.jpg" }, { complete: false }),
    node({ "data-src": "/lazy.jpg" }),
    node({ src: "/placeholder.jpg", "data-original": "/original.jpg" }),
    node({ src: "/low.jpg", srcset: "/high.jpg 1500w" }),
    node({ src: "/valid.jpg" }, { naturalWidth: 500, naturalHeight: 700 })
  ];
  assert.deepEqual(Array.from(inspectGallery({ nodes }).images, x => x.filename),
    ["pending.jpg", "lazy.jpg", "original.jpg", "high.jpg", "valid.jpg"]);
  assert.ok(inspectGallery({ nodes, html: true }).images.some(x => x.filename === "bad.jpg"));
  const state = { __DATA__: { images: ["/bad.jpg", "/valid.jpg"] } };
  assert.deepEqual(Array.from(inspectGallery({ nodes, state }).images, x => x.filename), ["valid.jpg"]);
});

test("a denied page read preserves the HTTP 403 warning without a third attempt", async () => {
  const { run, context, downloads, calls } = setup([200, 403, new TypeError("Cross-origin response unavailable")]);
  context.location = { href: source };
  context.chrome.tabs.query = async () => [{ id: 3, status: "complete", url: source }];
  context.chrome.scripting = {
    executeScript: async ({ func, args }) => [{ result: await func(...args) }]
  };
  const credentials = [];
  const fetch = context.fetch;
  context.fetch = (url, options) => {
    credentials.push(options.credentials);
    return fetch(url, options);
  };
  const log = await run(["first", "denied"], true);
  assert.deepEqual(credentials, ["include", "include", "include"]);
  assert.equal(calls.length, 3);
  assert.ok(log.includes("#2 HTTP 403 · " + base + "denied"));
  await checkPdf(downloads[0], 1);
});

test("the most recent HTTP status wins on retry, including a 403 after a 404", async () => {
  const { run, downloads, calls } = setup([200, 404, 403]);
  const log = await run(["valid", "denied"], true);
  assert.equal(calls.length, 3);
  assert.ok(log.includes("Saved · 1/2 images (1 skipped: #2 HTTP 403)"));
  await checkPdf(downloads[0], 1);
});

test("customization defaults, site overrides and reset apply to partial files in every format", () => {
  const { context } = setup([]);
  const host = new URL(source).hostname;
  const prefs = { [host]: { skipFailedImages: false } };
  for (const format of ["pdf", "cbz", "zip"]) {
    assert.equal(context.resolveSettings({ format }, {}, host).values.skipFailedImages, true);
    assert.equal(context.resolveSettings({ format }, prefs, host).values.skipFailedImages, false);
    assert.equal(context.resetPreferences(prefs, host).globalSettings.skipFailedImages, true);
  }
});

test("individual retry selects only the requested outstanding index", () => {
  const { context } = setup([]);
  const job = { pages: [1, 2, 3, 4].map(index => ({ index })), failed: new Set([2, 4]) };
  assert.deepEqual(Array.from(context.failedPages(job, 4), x => x.index), [4]);
  assert.equal(context.failedPages(job, 3).length, 0);
  assert.deepEqual(Array.from(context.failedPages(job), x => x.index), [2, 4]);
});

test("cancel during backoff sends no retry", async () => {
  const { context, calls } = setup([404]);
  const controller = new AbortController();
  context.setTimeout = () => { queueMicrotask(() => controller.abort()); };
  await assert.rejects(context.request("FETCH_IMAGE", base + "a", controller.signal, source),
    { name: "AbortError" });
  assert.equal(calls.length, 1);
});

test("range positions and Windows-safe paths", () => {
  const { context } = setup([]);
  assert.deepEqual([...context.parseRange("1-5, 8", 8)], [1, 2, 3, 4, 5, 8]);
  assert.throws(() => context.parseRange("1-11", 10));
  const path = context.pdfPath({ batch: true, collection: "../CON", size: 8 },
    { index: 3 }, "..\\Draft<>|/1?*");
  assert.equal(path, "WebGalleryPDF/_CON/003 - Draft 1.pdf");
});

test("scanner selects the largest srcset and keeps unknown widths until decoding", () => {
  const { context } = setup([]);
  const image = attributes => ({
    localName: "img", getAttribute: key => attributes[key], closest: () => null,
    getBoundingClientRect: () => ({ width: 320 })
  });
  const nodes = [
    image({ srcset: "preview.png 120w, full.png 1440w", src: "preview.png" }),
    image({ srcset: "small.png 1x, retina.png 2x", width: "150" }),
    image({ src: "icon.png", width: "24" }),
    image({ "data-src": "large.jpg", src: "shim.png", width: "1" })
  ];
  const url = base + "gallery/";
  context.location = { href: url };
  Object.assign(context.document, { title: "Album", baseURI: url, querySelectorAll: () => nodes });
  const items = context.scanPage(url).images.filter(item => context.meetsWidth(item, 300));
  assert.deepEqual(Array.from(items, image => [image.filename, image.width]),
    [["full.png", 1440], ["retina.png", 300], ["large.jpg", 0]]);
});

function scanGallery(entries, ignoreUi) {
  const { context } = setup([]);
  const url = base + "gallery/";
  const nodes = entries.map(({ src, rendered = 500, container, alt }) => ({
    localName: "img", currentSrc: new URL(src, url).href, naturalWidth: 500, naturalHeight: 750,
    getAttribute: key => ({ src, alt })[key],
    getBoundingClientRect: () => ({ width: rendered }),
    closest: selector => selector.split(/,\s*/).includes(container) ? {} : null
  }));
  context.location = { href: url };
  Object.assign(context.document, { title: "Photos", baseURI: url, querySelectorAll: () => nodes });
  return context.scanPage(url, null, null, ignoreUi);
}

test("Gallery checks the rendered width separately from the 500px source", () => {
  const entries = [
    { src: "headshot.jpg", rendered: 48 },
    { src: "hidden.jpg", rendered: 0 },
    { src: "small.jpg", rendered: 119.9 },
    { src: "boundary.jpg", rendered: 120 }
  ];
  const result = scanGallery(entries);
  assert.equal(result.hiddenCount, 3);
  assert.deepEqual(Array.from(result.images, item => [item.filename, item.width, item.height]),
    [["boundary.jpg", 500, 750]]);
  assert.equal(scanGallery(entries, false).images.length, 4);
});

test("Gallery skips avatar, comment, navigation and UI URL matches only while enabled", () => {
  const containers = ['[class*="avatar" i]', '[class*="comment" i]', '[id*="comment" i]',
    "header", "footer", "nav"];
  const entries = containers.map((container, index) => ({ container, src: index + ".jpg" }));
  for (const src of ["AvAtAr.png", "user/PROFILE.jpg", "Emoji.png", "action-iCon.jpg"]) {
    entries.push({ src });
  }
  entries.push({ src: "photo.jpg" });
  assert.deepEqual(Array.from(scanGallery(entries).images, item => item.filename), ["photo.jpg"]);
  const raw = scanGallery(entries, false);
  assert.equal(raw.images.length, entries.length);
  assert.equal(raw.hiddenCount, 0);
});

test("an excluded duplicate cannot replace a full-size gallery image or change its order", () => {
  const result = scanGallery([
    { src: "print.jpg", container: "header", alt: "Header" },
    { src: "first.jpg", alt: "First" },
    { src: "print.jpg", alt: "Print" },
    { src: "print.jpg", rendered: 60, alt: "Thumbnail" }
  ]);
  assert.deepEqual(Array.from(result.images, image => image.alt), ["First", "Print"]);
  assert.equal(result.hiddenCount, 0);
});

test("batch HTML has no rendered size and ignores the live Gallery checkbox", () => {
  const { context } = setup([]);
  const image = {
    localName: "img", getAttribute: key => key === "src" ? "profile.jpg" : null,
    closest: () => null, getBoundingClientRect() { assert.fail("Cannot measure an inert document"); }
  };
  context.DOMParser = class {
    parseFromString() {
      return { title: "Album", querySelector: () => null, querySelectorAll: () => [image] };
    }
  };
  const result = context.scanPage(base, null, "<img>", true);
  assert.equal(result.images[0].filename, "profile.jpg");
  assert.equal(result.hiddenCount, 0);
});

test("batch skips a repeated 404, omits a decoded pixel silently and saves the valid image", async () => {
  const { run, job, calls, downloads } = setup([200, 404, 404, 200]);
  const log = await run(["tiny", "broken", "good"], true);
  const url = base + "broken";
  assert.deepEqual(calls.filter(call => call[0] === url), [[url, "default"], [url, "reload"]]);
  assert.ok(log.includes("Saved · 1/2 images (1 skipped: #2 HTTP 404)"));
  assert.ok(log.includes(url));
  assert.doesNotMatch(log, /tiny/);
  assert.equal(job.failed.size, 0);
  assert.equal(downloads.length, 1);
  await checkPdf(downloads[0], 1);
});

test("a missing HTML document is a failed page, never a skippable image", async () => {
  const { context, calls } = setup([404]);
  await assert.rejects(context.fetchGallery(base + "page", new AbortController().signal),
    /HTTP 404/);
  assert.deepEqual(calls, [[base + "page", "no-cache"]]);
});

function inspectGallery({ state = {}, scripts = [], html = false, nodes = [] }) {
  const { context } = setup([]);
  const doc = {
    title: "Collection", baseURI: source, scripts,
    querySelector: () => null, querySelectorAll: () => nodes
  };
  context.location = { href: source };
  context.window = state;
  Object.assign(context.document, doc);
  context.DOMParser = class { parseFromString() { return doc; } };
  return context.scanPage(source, null, html ? "<html></html>" : null);
}

for (const key of ["__DATA__", "__NEXT_DATA__", "__INITIAL_STATE__", "__NUXT__"]) {
  test(key + " selects one nested gallery and keeps DOM images separate", () => {
    const state = {
      avatars: ["people/1.png", "people/2.png", "people/3.png"],
      props: { gallery: [{ url: "scans\\/a.jpg" }, { src: "/b.webp" },
        { image: "c.avif" }, { link: base + "d.png?size=400" }, { link: "/b.webp" }] }
    };
    state.cycle = state;
    let inspected = false;
    Object.defineProperty(state, "computed", { enumerable: true, get() { inspected = true; } });
    const nodes = ["hero.jpg", "avatar.jpg"].map(src => ({
      localName: "img", getAttribute: key => key === "src" ? src : null,
      getBoundingClientRect: () => ({ width: 500 }), closest: () => null
    }));
    const result = inspectGallery({ state: { [key]: state }, nodes });
    assert.equal(inspected, false);
    assert.equal(result.source, "embedded");
    assert.deepEqual(Array.from(result.images, x => x.url),
      ["scans/a.jpg", "b.webp", "c.avif", "d.png?size=400"].map(path => base + path));
    assert.deepEqual(Array.from(result.domImages, x => x.filename), ["hero.jpg"]);
  });
}

test("raw HTML parses inline JSON assignments without executing scripts or mixing image lists", () => {
  const data = { meta: "a } ] string", props: { images: ["\\/a.jpg", "part/b.png"] } };
  const scripts = [
    { textContent: "window.other = { notJson: true }; window.__DATA__ = " +
      JSON.stringify(data) + "; throw new Error('must stay inert');" },
    { type: "application/json", textContent: '{"icons":["noise.png","more.png"]}' }
  ];
  const result = inspectGallery({ scripts, html: true });
  assert.equal(result.source, "embedded");
  assert.deepEqual(Array.from(result.images, x => x.url), [base + "a.jpg", base + "part/b.png"]);
});

test("raw JSON blocks handle escaped absolute URLs and reject unrelated lists", () => {
  const block = JSON.stringify({ resources: [base + "a.jpg", "/b.png", "c.webp"] })
    .replaceAll("/", "\\/");
  const result = inspectGallery({ html: true, scripts: [{ type: "application/json", textContent: block }] });
  assert.deepEqual(Array.from(result.images, x => x.url),
    [base + "a.jpg", base + "b.png", base + "c.webp"]);
  for (const entries of [["single.jpg"], ["/article/1", "/article/2"],
    ["a.jpg", "a.jpg"], ["javascript:void(0)", "b.png"], ["profile.jpg", "avatar.png"]]) {
    const gallery = inspectGallery({ state: { __DATA__: { links: entries } } });
    assert.equal(gallery.source, "dom");
    assert.equal(gallery.images.length, 0);
  }
});

test("link discovery removes excess whitespace, count suffixes and duplicate fragments", () => {
  const { context } = setup([]);
  context.location = { href: source };
  const nodes = [
    ["/sets/10", " Album   10  (4) "], ["/sets/10#skip", "Duplicate"],
    ["/sets/2", "Album 2 · 33 views"], ["/sets/1", "Album 1 [6]"], ["/info", "About"]
  ].map(([href, textContent]) => ({ textContent, getAttribute: () => href }));
  Object.assign(context.document, { title: "Series", baseURI: source, querySelectorAll: () => nodes });
  const entries = context.scanPage(source, "/sets/").links;
  assert.deepEqual(Array.from(entries, x => x.label), ["Album 10", "Album 2", "Album 1"]);
  const sorted = direction => Array.from(context.orderQueue(entries, "", direction), x => x.label);
  assert.deepEqual(sorted("asc"), ["Album 1", "Album 2", "Album 10"]);
  assert.deepEqual(sorted("desc"), ["Album 10", "Album 2", "Album 1"]);
  assert.deepEqual(sorted("added"), ["Album 10", "Album 2", "Album 1"]);
});

test("prefix counts use unique pages and preserve distinct hash routes", () => {
  const { context } = setup([]);
  const entries = ["sets/1", "sets/2", "sets/3", "sets/1#duplicate", "about", "blog/a/", "blog/b/",
    "post/a", "posts/b", "#/views/1", "#/views/2"].map(path => ({ url: base + path }));
  const groups = context.linkGroups(entries);
  assert.deepEqual(Array.from(groups, x => [x.prefix, x.count]),
    [["/sets/", 3], ["/blog/", 2], ["#/views/", 2]]);
  assert.equal(context.orderQueue(entries, "/blog/", "added").length, 2);
  assert.equal(context.orderQueue(entries, "/post/", "added").length, 1);
});

test("a trailing 404 retries once with a scoped Referer, then saves the earlier image", async () => {
  const { run, calls, activeRules, rules, updates, downloads } = setup([200, 404, 404]);
  const log = await run(["good", "missing"]);
  assert.equal(calls.length, 3);
  assert.equal(activeRules.length, 3);
  for (const rule of activeRules) {
    assert.equal(rule.id, 9001);
    assert.deepEqual([...rule.condition.initiatorDomains], ["local"]);
    assert.deepEqual([...rule.condition.resourceTypes], ["xmlhttprequest", "image"]);
    assert.equal(rule.condition.urlFilter, "|" + base);
    assert.equal(rule.action.requestHeaders[0].header, "Referer");
    assert.equal(rule.action.requestHeaders[0].operation, "set");
    assert.equal(rule.action.requestHeaders[0].value, base);
  }
  assert.equal(rules.size, 0);
  assert.deepEqual([...updates.at(-1).removeRuleIds], [9001]);
  assert.ok(log.includes(base + "missing"));
  assert.ok(log.includes("Saved · 1/2 images (1 skipped: #2 HTTP 404)"));
  await checkPdf(downloads[0], 1);
});

test("concurrent sources cannot cross-contaminate each other or an HTML request", async () => {
  const { context, activeRules, rules } = setup([200, 200, 403]);
  const other = "https://" + randomUUID() + "/";
  const signal = new AbortController().signal;
  const image = base + "art.jpg";
  await Promise.all([
    context.request("FETCH_IMAGE", image, signal, source),
    context.request("FETCH_IMAGE", image, signal, other + "view?item=x"),
    assert.rejects(context.request("FETCH_HTML", source, signal), /HTTP 403/)
  ]);
  assert.deepEqual(activeRules.map(x => x?.action.requestHeaders[0].value), [base, other, undefined]);
  assert.equal(rules.size, 0);
});

test("worker tears down its session rule on cancellation and network exceptions", async () => {
  const { context, rules } = setup([]);
  const controller = new AbortController();
  context.fetch = async (_url, options) => {
    assert.ok(rules.has(9001));
    controller.abort();
    options.signal.throwIfAborted();
  };
  await assert.rejects(context.request("FETCH_IMAGE", base + "x", controller.signal, source),
    { name: "AbortError" });
  assert.equal(rules.size, 0);
  context.fetch = async () => { throw new Error("offline"); };
  await assert.rejects(context.request("FETCH_IMAGE", base + "y", new AbortController().signal, source),
    /offline/);
  assert.equal(rules.size, 0);
});

test("a group count excludes the directory and range changes preserve other groups", () => {
  const { context } = setup([]);
  const entries = ["sets/", "sets/1", "sets/2", "other/3"].map(path => ({ url: base + path }));
  const [group] = context.linkGroups(entries);
  const visible = context.orderQueue(entries, group.prefix, "added");
  assert.equal(group.count, 2);
  assert.equal(visible.length, 2);
  const selected = new Set(entries.map(item => item.url));
  const rows = visible.map((item, i) => ({ item, index: i + 1 }));
  context.updateVisibleSelection(selected, rows, context.parseRange("2", rows.length));
  assert.deepEqual([...selected], [base + "sets/", base + "sets/2", base + "other/3"]);
});

function temporaryTab() {
  const { context, connect } = setup([]);
  const messages = [], removed = [], created = [];
  let input, disconnect, timeout;
  const port = {
    name: "render-page",
    sender: { id: "local", url: context.chrome.runtime.getURL("sidepanel.html") },
    postMessage: message => messages.push(message),
    onMessage: { addListener(fn) { input = fn; } },
    onDisconnect: { addListener(fn) { disconnect = fn; } }
  };
  let deadlines = 0;
  context.setTimeout = fn => { timeout = fn; deadlines++; };
  context.chrome.tabs.create = async options => {
    created.push(options);
    return { id: 34 };
  };
  context.chrome.tabs.remove = async id => { removed.push(id); };
  connect(port);
  return { input, disconnect, expire: () => timeout(), deadlines: () => deadlines, created, removed, messages };
}

test("using the same temporary tab refreshes its idle deadline without opening another tab", async () => {
  const tab = temporaryTab();
  tab.input({ type: "OPEN", url: source, windowId: 7 });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(tab.deadlines(), 1);
  tab.input({ type: "USE_TAB" });
  tab.input({ type: "USE_TAB" });
  assert.equal(tab.deadlines(), 3);
  assert.equal(tab.created.length, 1);
  assert.deepEqual(tab.removed, []);
  tab.expire();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(tab.removed, [34]);
});

for (const reason of ["close", "disconnect", "timeout"]) {
  test("temporary tab removed on " + reason + " even if cancellation races tab creation", async () => {
    const tab = temporaryTab();
    tab.input({ type: "OPEN", url: source, windowId: 7 });
    if (reason === "disconnect") tab.disconnect();
    else if (reason === "close") tab.input({ type: "CLOSE" });
    else {
      await new Promise(resolve => setImmediate(resolve));
      tab.expire();
    }
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(tab.created.length, 1);
    assert.equal(tab.created[0].active, false);
    assert.equal(tab.created[0].windowId, 7);
    assert.deepEqual(tab.removed, [34]);
    if (reason === "timeout") assert.match(tab.messages.at(-1).error, /timed out/);
    else if (reason === "close") assert.equal(tab.messages.at(-1).closed, true);
    else assert.equal(tab.messages.length, 0);
  });
}

test("rendering runs once after decoding only a spacer, and respects opt-out", async () => {
  for (const enabled of [true, false]) {
    const { context, job, downloads, calls } = setup([200, 200]);
    const page = { index: 1, label: "Entry", url: source };
    Object.assign(job, { batch: true, pages: [page], size: 1, fallback: enabled });
    const tiny = { url: base + "tiny" };
    let opens = 0;
    context.fetchGallery = async () => ({ title: "Shell", images: [tiny] });
    context.renderGallery = async () => {
      opens++;
      return { title: "Art", images: [tiny, { url: base + "good" }] };
    };
    await context.runQueue(job, [page], new AbortController().signal);
    assert.equal(opens, Number(enabled));
    assert.equal(calls.filter(([url]) => url === tiny.url).length, 1);
    assert.equal(downloads.length, Number(enabled));
    if (enabled) await checkPdf(downloads[0], 1);
  }
});

test("JSON.parse wrappers stay inert and extensionless image paths keep their order", () => {
  const payload = JSON.stringify({ pages: [{ url: "/image/2" }, { url: "/image/1" }] });
  const scripts = [{ textContent: "window.__DATA__ = JSON.parse(" + JSON.stringify(payload) + ");" }];
  const result = inspectGallery({ html: true, scripts });
  assert.deepEqual(Array.from(result.images, x => x.url), [base + "image/2", base + "image/1"]);
});

test("closing the side panel interrupts a pending fetch and retires its Referer rule", async () => {
  const { context, rules } = setup([]);
  const { runtime } = context.chrome;
  const original = runtime.connect;
  let lifetime;
  runtime.connect = options => (lifetime = original(options));
  context.fetch = async (_url, { signal }) => {
    assert.ok(rules.has(9001));
    lifetime.disconnect();
    assert.ok(signal.aborted);
    signal.throwIfAborted();
  };
  await assert.rejects(context.request("FETCH_IMAGE", base + "photo", new AbortController().signal, source),
    /aborted/i);
  assert.equal(rules.size, 0);
});

// A saved scan must contain serializable entries only. Simulate sibling cards
// and unrelated link lists without installing a DOM library.
function collectionFixture(context, { heading = "   Field   Notes ", images = [], extra = [] } = {}) {
  const main = { localName: "main" };
  const region = (localName, inMain) => ({
    localName, parentElement: inMain ? main : null,
    matches: selector => selector.split(", ").includes(localName),
    closest: selector => inMain && selector.includes("main") ? main : null
  });
  const list = region("ol", true);
  const links = [];
  const add = (parentElement, href, textContent) => links.push({
    localName: "a", parentElement, textContent,
    getAttribute: attr => attr === "href" ? href : null
  });
  for (const [kind, count] of [["user", 51], ["character", 39], ["folder", 29]]) {
    const parent = region("ul", false);
    for (let i = 1; i <= count; i++) add(parent, "/" + kind + "/" + i, kind + " " + i);
  }
  for (let i = 13; i >= 1; i--) {
    const card = { localName: "li", parentElement: list };
    add(card, "/section/24958/" + i, " Part   " + i + " · 32 pages · 2026-12-08 | New ");
  }
  const h1 = heading && { localName: "h1", textContent: heading };
  context.location = { href: source };
  context.window = { __DATA__: { images } };
  Object.assign(context.document, {
    baseURI: source, title: "  Default   Title | Library  ",
    querySelector: selector => selector.includes("main h1") ? h1 : null,
    querySelectorAll: selector => selector === "a[href]" ? links.concat(extra) : []
  });
  return context.scanPage(source, "");
}

test("the 132-link index selects exactly the 13 sibling items and uses the main heading", () => {
  const { context } = setup([]);
  const { batch } = vm.runInContext("state", context);
  const scan = collectionFixture(context);
  assert.equal(scan.links.length, 132);
  assert.equal(scan.collection.prefix, "/section/24958/");
  assert.equal(scan.collection.strong, true);
  assert.equal(scan.collection.descending, true);
  context.mergeQueue(batch, scan.links, scan);
  assert.equal(batch.name, "Field Notes");
  assert.equal(batch.items.length, 132);
  assert.equal(batch.focused, true);
  assert.equal(batch.selected.size, 13);
  const visible = context.queueRows(batch, "asc");
  assert.deepEqual(Array.from(visible, item => item.label),
    Array.from({ length: 13 }, (_, i) => "Part " + (i + 1)));
  assert.ok(visible.every(item => batch.selected.has(item.url)));
  assert.equal(context.scanPage(source).collection.items.length, 13);
  batch.focused = false;
  assert.equal(context.queueRows(batch, "added").length, 132);
  assert.equal(collectionFixture(context, { heading: "" }).collectionTitle, "Default Title");
});

test("direct sibling links lose metadata and keep numeric titles in reading order", () => {
  const { context } = setup([]);
  const parentElement = { localName: "div" };
  const labels = ["Part #5 (24 pages) · [NEW]", "Part 4 Dec 8, 2026 · [31 images]",
    "Chapter 3 — 12/08/2026", "Issue 2 | 9 pages ·", "01", "Overview"];
  const anchors = labels.map((textContent, i) => ({
    localName: "a", textContent, parentElement,
    getAttribute: name => name === "href" ? "/set/" + i : null
  }));
  context.location = { href: source };
  Object.assign(context.document, {
    title: "Illustrations", baseURI: source,
    querySelectorAll: selector => selector === "a[href]" ? anchors : []
  });
  const result = context.scanPage(source, "");
  const items = context.linkedList(result.collection).items;
  assert.deepEqual(Array.from(items, item => item.label),
    ["01", "Issue 2", "Chapter 3", "Part 4", "Part #5"]);
});

test("a matching path outside the winning list never enters its selection", () => {
  const { context } = setup([]);
  const { batch } = vm.runInContext("state", context);
  const extra = [14, 15, 16].map(i => ({
    textContent: "Part " + i, getAttribute: () => "/section/24958/" + i,
    closest: selector => i === 14 ? null : selector.includes(i === 15 ? "sidebar" : "comment")
  }));
  const scan = collectionFixture(context, { extra });
  context.mergeQueue(batch, scan.links, scan);
  assert.equal(batch.items.length, 133);
  assert.equal(context.queueRows(batch, "asc").length, 13);
  assert.equal(batch.selected.has(base + "section/24958/14"), false);
  const filtered = context.scanPage(source, "/user/");
  context.mergeQueue(batch, filtered.links, filtered);
  assert.equal(batch.focused, false);
  assert.ok(!Array.from(batch.selected).some(url => url.includes("/user/")));
});

test("Select All, Clear, ranges and reverse affect only visible items and filenames start at 001", () => {
  const { context } = setup([]);
  const state = vm.runInContext("state", context);
  state.mode = "batch";
  const scan = collectionFixture(context);
  const list = state.batch;
  context.mergeQueue(list, scan.links, scan);
  const input = id => context.document.getElementById(id);
  input("collection").value = list.name;
  input("batchOrder").value = "asc";
  const hidden = list.items[0].url;
  list.selected.add(hidden);
  const select = indices => context.updateVisibleSelection(list.selected, context.listing(), indices);
  select(new Set());
  assert.deepEqual([...list.selected], [hidden]);
  select(new Set(Array.from(context.listing(), row => row.index)));
  assert.equal(list.selected.size, 14);
  list.reverse = true;
  select(context.parseRange("2, 5-6", 13));
  assert.ok(list.selected.has(hidden));
  assert.equal(list.selected.size, 4);
  const job = context.captureJob();
  assert.deepEqual(Array.from(job.pages, page => context.pdfPath(job, page, "Generic title")), [
    "WebGalleryPDF/Field Notes/001 - Part 12.pdf",
    "WebGalleryPDF/Field Notes/002 - Part 9.pdf",
    "WebGalleryPDF/Field Notes/003 - Part 8.pdf"
  ]);
  job.failed.add(2);
  assert.equal(context.failedPages(job)[0].index, 2);
  list.focused = false;
  list.reverse = false;
  assert.equal(context.queueRows(list, "added")[0].url, hidden);
});

test("two measured embedded thumbnails plus one cover open the linked list in Gallery", async () => {
  const { context, calls, rules, activeRules } = setup([200, 200]);
  collectionFixture(context, { images: ["/a.png", "/b.png", "/c.png", "/d.png"] });
  const page = context.scanPage(source);
  assert.equal(page.source, "embedded");
  assert.ok(page.images.every(item => !item.width));
  context.Image = class {
    async decode() { this.naturalWidth = 220; this.naturalHeight = 290; }
    removeAttribute() {}
  };
  await context.probeImages(page.images, source, new AbortController().signal);
  assert.deepEqual(calls.map(call => call[0]), [base + "a.png", base + "b.png"]);
  assert.ok(activeRules.every(rule => rule.action.requestHeaders[0].value === base));
  assert.equal(rules.size, 0);
  assert.deepEqual(Array.from(page.images, item => item.width), [220, 220, 0, 0]);
  const state = vm.runInContext("state", context);
  state.source = page;
  state.sources = {
    embedded: context.galleryList(page.images), dom: context.galleryList([{ width: 610, url: base + "cover" }])
  };
  state.linked = context.linkedList(page.collection);
  context.updateGalleryChoice();
  assert.equal(context.isLinked(), true);
  assert.equal(context.listing().length, 13);
  assert.equal(context.listing()[0].item.label, "Part 1");
  const job = context.captureJob();
  assert.ok(job.linked && job.batch && !job.saveAs);
  assert.equal(job.pages[0].url, base + "section/24958/1");
  state.source.viewPreference = "images";
  context.updateGalleryChoice();
  assert.equal(context.isLinked(), false);
  assert.equal(context.listing()[0].item.url, base + "cover");
  assert.equal(context.captureJob().batch, false);
});

test("a full gallery keeps single-PDF mode and the width threshold controls the choice", () => {
  const { context } = setup([]);
  const collection = { strong: true };
  const choose = (widths, minimum, group = collection) => context.galleryChoice({
    dom: { items: widths.map(width => ({ width })) }
  }, group, minimum).view;
  assert.equal(choose([800, 600, 1000], 300), "images");
  assert.equal(choose([800, 600], 300), "linked");
  assert.equal(choose([800, 600, 200, 180, 220, 110, 1000], 300), "linked");
  assert.equal(choose([300, 300, 300], 300), "images");
  assert.equal(choose([300, 300, 300], 301), "linked");
  assert.equal(choose([110, 110, 110], 300, null), "images");
  assert.equal(context.galleryChoice({
    embedded: { items: [{ width: 800 }, { width: 950 }, { width: 0 }] }, dom: { items: [] }
  }, collection, 300).view, "images");
});

test("an all-small batch reports the largest decoded width, ignoring layout estimates", async () => {
  const { context, run, downloads, job } = setup([200, 200]);
  const widths = [220, 64];
  context.Image = class {
    async decode() { this.naturalWidth = widths.shift(); this.naturalHeight = 25; }
    removeAttribute() {}
  };
  const log = await run(["large-thumbnail", "small-thumbnail"], true);
  assert.match(log, /No images met the 300px minimum \(largest found: 220px\)\. Lower Minimum Width/);
  assert.equal(downloads.length, 0);
  assert.deepEqual([...job.failed], [1]);
});

// v1.3 cross-reference checks treat binary streams as bytes. Separately
// verify the exact default catalog, fixed-size drawing boxes and destinations.
async function readObjects(blob) {
  assert.equal(blob.type, "application/pdf");
  const raw = Buffer.from(await blob.arrayBuffer()).toString("latin1");
  assert.ok(raw.startsWith("%PDF-1.4\n"));
  const start = Number(raw.match(/startxref\n(\d+)\n%%EOF\n$/)[1]);
  const lines = raw.slice(start).split("\n");
  assert.equal(lines[0], "xref");
  const size = Number(lines[1].split(" ")[1]);
  assert.equal(lines[2], "0000000000 65535 f ");
  assert.equal(lines[size + 2], "trailer");
  assert.equal(lines[size + 3], "<< /Size " + size + " /Root 1 0 R >>");
  const offsets = [0];
  for (let id = 1; id < size; id++) {
    assert.match(lines[id + 2], /^\d{10} 00000 n $/);
    const off = Number(lines[id + 2].slice(0, 10));
    assert.ok(off > offsets[id - 1] && off < start);
    assert.ok(raw.startsWith(id + " 0 obj\n", off));
    offsets.push(off);
  }
  offsets.push(start);
  const objects = [null];
  for (let id = 1; id < size; id++) {
    const block = raw.slice(offsets[id], offsets[id + 1]);
    assert.ok(block.endsWith("endobj\n"));
    if (block.includes("\nstream\n")) {
      const begin = block.indexOf("\nstream\n") + 8;
      const length = Number(block.match(/\/Length (\d+)/)[1]);
      assert.equal(block.slice(begin + length), "\nendstream\nendobj\n");
    }
    objects.push(block);
  }
  return objects;
}

const photo = (width, height) => ({ width, height, bytes: jpeg });

test("default PDF keeps native dimensions with one column and left-to-right viewing", async () => {
  const { context } = setup([]);
  const objects = await readObjects(context.buildPdfFromJpegs([photo(600, 900), photo(1200, 600)]));
  assert.equal(objects.length, 9);
  assert.match(objects[1], /\/PageLayout \/OneColumn \/ViewerPreferences << \/Direction \/L2R >>/);
  assert.doesNotMatch(objects[1], /Outlines|\/Version/);
  assert.match(objects[3], /MediaBox \[0 0 612 918\]/);
  assert.match(objects[8], /q\n612 0 0 306 0 0 cm/);
  assert.doesNotMatch(objects[5], / re f/);
});

test("A4 with 18 pt margins centers a spread on a custom RGB background", async () => {
  const { context } = setup([]);
  const objects = await readObjects(context.buildPdfFromJpegs([photo(1200, 600)], {
    pageSize: "a4", marginPt: 18, backgroundColor: "#00FF80", pageLayout: "SinglePage"
  }));
  assert.match(objects[1], /\/PageLayout \/SinglePage/);
  assert.match(objects[3], /MediaBox \[0 0 595\.28 841\.89\]/);
  assert.match(objects[5], /0 1 0\.50196078 rg 0 0 595\.28 841\.89 re f\n559\.28 0 0 279\.64 18 281\.125 cm/);
});

test("Letter portrait fits the printable height with symmetric margins and R2L preferences", async () => {
  const { context } = setup([]);
  const objects = await readObjects(context.buildPdfFromJpegs([photo(300, 900)], {
    pageSize: "letter", marginPt: 36, backgroundColor: "#000000", pageLayout: "TwoPageRight", readingDirection: "R2L"
  }));
  assert.match(objects[1], /PageLayout \/TwoPageRight \/ViewerPreferences << \/Direction \/R2L >> \/Version \/1\.5/);
  assert.match(objects[5], /0 0 0 rg 0 0 612 792 re f\n240 0 0 720 186 36 cm/);
});

test("PDF outlines form a doubly linked UTF-16BE tree with exact target page offsets", async () => {
  const { context } = setup([]);
  const titles = ["Start (A)\\B", "الفصل الأول 📙", "終"];
  const objects = await readObjects(context.buildPdfFromJpegs(Array(4).fill(photo(5, 7)), {
    pageLayout: "TwoPageLeft", outlines: titles.map((title, i) => ({ title, pageIndex: [0, 1, 3][i] }))
  }));
  assert.equal(objects.length, 19);
  assert.match(objects[1], /\/Outlines 15 0 R \/PageMode \/UseOutlines/);
  assert.match(objects[15], /\/Type \/Outlines \/First 16 0 R \/Last 18 0 R \/Count 3/);
  assert.ok(objects[16].includes("/Title (Start \\(A\\)\\\\B) /Parent 15 0 R /Next 17 0 R /Dest [3 0 R /Fit]"));
  const hex = objects[17].match(/\/Title <FEFF([0-9A-F]+)>/)[1];
  assert.equal(Buffer.from(hex, "hex").swap16().toString("utf16le"), titles[1]);
  assert.ok(objects[17].includes("/Parent 15 0 R /Prev 16 0 R /Next 18 0 R /Dest [6 0 R /Fit]"));
  assert.ok(objects[18].includes("/Parent 15 0 R /Prev 17 0 R /Dest [12 0 R /Fit]"));
});

test("the PDF writer rejects unsafe names in catalog values, invalid colors and invalid bookmark indices", () => {
  const { context } = setup([]);
  for (const options of [{ pageLayout: "Bogus" }, { readingDirection: "/R2L" }, { backgroundColor: "#111" },
    { pageSize: "bad" }, { marginPt: -1 }, { outlines: [{ title: "X", pageIndex: 1 }] }]) {
    assert.throws(() => context.buildPdfFromJpegs([photo(20, 30)], options), /Invalid PDF/);
  }
});

test("spread splitting respects strict threshold, odd center pixels and reading direction", () => {
  const { context } = setup([]);
  const slices = (w, h, opts) => Array.from(context.imageSlices(w, h, { splitSpreads: true, ...opts }),
    part => [part.x, part.sourceWidth, part.width, part.height]);
  assert.deepEqual(slices(1200, 1000), [[0, 1200, 1200, 1000]]);
  assert.deepEqual(slices(1600, 1000), [[0, 800, 800, 1000], [800, 800, 800, 1000]]);
  assert.deepEqual(slices(1601, 1000, { readingDirection: "R2L" }), [[800.5, 800.5, 800, 999], [0, 800.5, 800, 999]]);
  assert.equal(slices(2400, 900, { splitSpreads: false }).length, 1);
});

test("image width is capped after splitting, preserving proportions and never enlarging", () => {
  const { context } = setup([]);
  const dims = (w, h, maxImageWidth, splitSpreads) =>
    Array.from(context.imageSlices(w, h, { maxImageWidth, splitSpreads }), p => [p.width, p.height]);
  assert.deepEqual(dims(300, 450, 1800), [[300, 450]]);
  assert.deepEqual(dims(2000, 3000, 1400), [[1400, 2100]]);
  assert.deepEqual(dims(4800, 3000, 1800, true), [[1800, 2250], [1800, 2250]]);
  assert.deepEqual(dims(5000, 2500, 0), [[5000, 2500]]);
});

test("height and extreme ratio filters keep exact cutoffs, 2:1 spreads and pending measurements", () => {
  const { context } = setup([]);
  const check = (width, height, filterBanners = true) =>
    context.passesDimensions({ width, height }, { minimum: 300, minHeight: 100, filterBanners });
  assert.ok(check(900, 450) && check(450, 100) && check(300, 1500));
  assert.ok(!check(600, 100) && !check(300, 1501) && !check(400, 99));
  assert.ok(check(600, 100, false));
  assert.ok(check(0, 0));
  assert.ok(!check(299, 400));
});

test("include and exclude CSS scopes apply to live and parsed HTML, taking priority over unrelated state", () => {
  const { context } = setup([]);
  const fake = (name, selectors) => ({
    localName: "img", getAttribute: attr => attr === "src" ? name + ".jpg" : null,
    closest: selector => selectors.includes(selector) ? {} : null,
    getBoundingClientRect: () => ({ width: 700 })
  });
  const images = [fake("cover", [".book"]), fake("ui", [".book", ".ad"]), fake("other", [])];
  context.location = { href: source };
  context.window = { __DATA__: { images: ["/outside1.jpg", "/outside2.jpg"] } };
  const doc = Object.assign(context.document, {
    title: "Scoped", baseURI: source, scripts: [],
    querySelector: s => { if (s === "[") throw new SyntaxError(); return null; },
    querySelectorAll: s => s === "picture, img" ? images : []
  });
  context.DOMParser = class { parseFromString() { return doc; } };
  const names = (html, includeSelector, excludeSelector) => Array.from(context.scanPage(
    source, null, html, false, false, { includeSelector, excludeSelector }).images, i => i.filename);
  assert.deepEqual(names(null, ".book", ".ad"), ["cover.jpg"]);
  assert.deepEqual(names("<main>", ".book", ".ad"), ["cover.jpg"]);
  assert.deepEqual(names("<main>", "[", ".ad"), ["cover.jpg", "other.jpg"]);
});

test("presets override globals only on an exact host and resetting preserves other sites", () => {
  const { context } = setup([]);
  const one = randomUUID(), two = randomUUID();
  const global = { accent: "amber", theme: "oled", filterBanners: false, minHeight: 200 };
  const presets = { [one]: { theme: "comic", readingDirection: "R2L" }, [two]: { theme: "light" } };
  const local = context.resolveSettings(global, presets, one);
  assert.equal(local.site, true);
  assert.equal(local.values.theme, "comic");
  assert.equal(local.values.accent, "amber");
  assert.equal(local.values.readingDirection, "R2L");
  const other = context.resolveSettings(global, presets, one + "-other");
  assert.equal(other.site, false);
  assert.equal(other.values.theme, "oled");
  assert.equal(other.values.filterBanners, false);
  const reset = context.resetPreferences(presets, one);
  assert.equal(reset.globalSettings.minHeight, 0);
  assert.equal(reset.globalSettings.theme, "dark");
  assert.equal(reset.globalSettings.filterBanners, true);
  assert.equal(reset.sitePresets[two].theme, "light");
  assert.ok(!Object.hasOwn(reset.sitePresets, one));
  assert.equal(presets[one].theme, "comic");
});

test("invalid stored customization values fall back to safe defaults", () => {
  const { context } = setup([]);
  const prefs = context.cleanSettings({ backgroundColor: "#oops", format: "exe", theme: "new", minHeight: -1,
    maxImageWidth: 77, quality: "0.5", pageLayout: "Z", padding: 7, splitSpreads: "false", unknown: 1 });
  assert.deepEqual([prefs.backgroundColor, prefs.format, prefs.theme, prefs.minHeight, prefs.maxImageWidth,
    prefs.quality, prefs.pageLayout, prefs.padding, prefs.splitSpreads, prefs.unknown],
    ["#FFFFFF", "pdf", "dark", 0, 0, 0.92, "OneColumn", 3, false, undefined]);
});

test("template tokens are substituted once and every output path is portable", () => {
  const { context } = setup([]);
  const page = { index: 4, url: source, label: "../A\\B {date} | 2" };
  const job = {
    size: 8, padding: 4, batch: true, subfolder: "..\\LPT5", collection: "/../2026/..\\Photos",
    date: "2026-10-03", format: "cbz", filenameTemplate: "{domain}_{collection}_{date}_{index}_{title}"
  };
  const result = context.pdfPath(job, page, "Ignored");
  assert.equal(result, "_LPT5/2026 Photos/" + new URL(source).hostname + "_2026 Photos_2026-10-03_0004_A B {date} 2.cbz");
  assert.equal(context.pdfPath({ ...job, merge: true, format: "zip" }, page), "_LPT5/2026 Photos.zip");
  assert.equal(context.pdfPath({ ...job, batch: false, useSubfolder: true, galleryTemplate: "{index} - {title}" }, page),
    "_LPT5/0004 - A B {date} 2.cbz");
  assert.equal(context.numberLabel(1, 2, 2), "01");
  assert.equal(context.numberLabel(1, 108, 2), "001");
  assert.equal(context.renderFilename("{title}", { title: " ../COM2.pdf " }), "_COM2");
  const hostile = context.renderFilename("../{title}\\..", { title: "a/b:*?\x00\"<>|\u202e" });
  assert.equal(hostile, "a b");
});

test("reordering materializes visible sort order and preserves hidden slots and selections", () => {
  const { context } = setup([]);
  const items = ["b", "hidden", "c", "a"].map(url => ({ url }));
  const list = { items, selected: new Set(["b", "hidden"]), reverse: true };
  const rows = [items[3], items[0], items[2]].map(item => ({ item }));
  assert.ok(context.reorderVisible(list, rows, 0, 2));
  assert.deepEqual(Array.from(list.items, entry => entry.url), ["b", "hidden", "c", "a"]);
  assert.equal(list.reverse, false);
  assert.ok(list.manual);
  assert.deepEqual([...list.selected], ["b", "hidden"]);
  assert.equal(context.reorderVisible(list, rows, 0, -1), false);
});

function zipContext() {
  const context = vm.createContext({ TextEncoder, Uint8Array, Blob, Uint32Array, DataView, ArrayBuffer });
  vm.runInContext(readFileSync(join(__dirname, "..", "zip-builder.js"), "utf8"), context);
  return context;
}

// Extract using offsets and lengths from the central directory. Recompute
// the checksum bit by bit instead of reusing the writer's lookup table.
function extractStored(data) {
  const u32 = p => data.readUInt32LE(p), u16 = p => data.readUInt16LE(p);
  const end = data.length - 22;
  assert.equal(u32(end), 0x06054b50);
  let pos = u32(end + 16), offset = 0;
  const result = [];
  const start = pos;
  assert.equal(pos + u32(end + 12), end);
  for (let i = 0; i < u16(end + 10); i++) {
    assert.equal(u32(pos), 0x02014b50);
    assert.equal(u32(pos + 42), offset);
    assert.equal(u32(offset), 0x04034b50);
    assert.equal(u16(pos + 8), 0x0800);
    assert.equal(u16(pos + 10), 0);
    assert.deepEqual(data.subarray(offset + 4, offset + 30), data.subarray(pos + 6, pos + 32));
    const len = u16(pos + 28), size = u32(pos + 20);
    assert.equal(size, u32(pos + 24));
    const name = data.toString("utf8", pos + 46, pos + 46 + len);
    assert.equal(name, data.toString("utf8", offset + 30, offset + 30 + len));
    const first = offset + 30 + len + u16(offset + 28);
    const bytes = data.subarray(first, first + size);
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    assert.equal((~crc) >>> 0, u32(pos + 16));
    result.push({ name, bytes });
    offset = first + size;
    pos += 46 + len + u16(pos + 30) + u16(pos + 32);
  }
  assert.equal(offset, start);
  assert.equal(pos, end);
  return result;
}

test("CRC-32 standard vector and ZIP extraction with UTF-8 nested paths and Blob parts", async () => {
  const { buildZip, crc32 } = zipContext();
  assert.equal(crc32(Buffer.from("123456789")), 0xcbf43926);
  assert.equal(crc32(new Uint8Array()), 0);
  const names = ["001 - نشرة 🎨/001.jpg", "002 - 絵/002.jpg"];
  const archive = buildZip([{ name: names[0], bytes: jpeg },
    { name: names[1], bytes: new Blob([jpeg]), crc32: crc32(jpeg) }]);
  assert.equal(archive.type, "application/zip");
  const entries = extractStored(Buffer.from(await archive.arrayBuffer()));
  assert.deepEqual(entries.map(e => e.name), names);
  assert.ok(entries.every(e => e.bytes.equals(jpeg)));
  for (const name of ["../bad", "/absolute", "C:/bad", "a\\b", "a//b"]) {
    assert.throws(() => buildZip([{ name, bytes: jpeg }]), /archive path/);
  }
  assert.throws(() => buildZip(new Array(65535)), /ZIP limit/);
});

test("CBZ naming is ordered for single galleries and merged collections", async () => {
  const { context } = setup([]);
  const items = [{ title: "Start", index: 1, pages: [photo(300, 8), photo(300, 8)] },
    { title: "..\\Next?", index: 2, pages: [photo(300, 8)] }];
  const single = context.makeOutput({ format: "cbz" }, items.slice(0, 1));
  assert.equal(single.type, "application/vnd.comicbook+zip");
  assert.deepEqual(extractStored(Buffer.from(await single.arrayBuffer())).map(e => e.name), ["001.jpg", "002.jpg"]);
  const merged = context.makeOutput({ format: "zip", size: 2, padding: 2, merge: true }, items);
  assert.deepEqual(extractStored(Buffer.from(await merged.arrayBuffer())).map(e => e.name),
    ["01 - Start/01.jpg", "01 - Start/02.jpg", "02 - Next/01.jpg"]);
});

test("subfolder tokens render once in one safe component, including for merged output", () => {
  const { context } = setup([]);
  const page = { index: 1, url: source, label: "Page" };
  const job = { batch: true, size: 2, collection: "Prints", date: "2026-12-22",
    subfolder: "../{collection}: {date}", merge: true, mergedTemplate: "{collection} ({domain})" };
  assert.equal(context.pdfPath(job, page), "Prints 2026-12-22/Prints (" + new URL(source).hostname + ").pdf");
  assert.equal(context.pdfPath({ ...job, collection: "{date}", subfolder: "{collection}", merge: false }, page),
    "{date}/{date}/001 - Page.pdf");
  assert.equal(context.pdfPath({ ...job, subfolder: "../.." }, page).split("/")[0], "WebGalleryPDF");
});

test("a single-gallery template cannot inherit a previous queue's collection name", () => {
  const { context } = setup([]);
  const state = vm.runInContext("state", context);
  state.source = { url: source, title: "Volume", collectionTitle: "Gallery heading", view: "images" };
  context.document.getElementById("collection").value = "Other queue";
  const job = context.captureJob();
  job.galleryTemplate = "{index} - {collection} - {title}";
  assert.equal(context.pdfPath(job, job.pages[0]), "001 - Gallery heading - Volume.pdf");
});
