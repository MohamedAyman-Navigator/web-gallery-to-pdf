"use strict";

// Run from the repository root with node --test. No browser or packages needed.
const test = require("node:test");
const assert = require("node:assert/strict");
const { resolveObjectURL } = require("node:buffer");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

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
    id: "local", getURL: path => "chrome-extension://local/" + path,
    onStartup: event, onInstalled: event,
    onMessage: { addListener(fn) { handleMessage = fn; } },
    sendMessage: message => new Promise(resolve => {
      handleMessage(message, { id: runtime.id, url: runtime.getURL("sidepanel.html") }, resolve);
    })
  };
  const chrome = {
    runtime,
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
    chrome, document, URL, TextEncoder, Uint8Array, Blob, AbortSignal, btoa,
    clearTimeout, setTimeout: fn => setTimeout(fn, 0),
    async fetch(url, options) {
      calls.push([url, options.cache]);
      const status = responses.shift();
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
  for (const filename of ["background.js", "pdf-builder.js", "sidepanel.js"]) {
    vm.runInContext(readFileSync(join(__dirname, "..", filename), "utf8"), context, { filename });
  }
  const job = { saved: new Set(), failed: new Set(), minimum: 300, quality: 0.92 };
  async function run(names, batch = false) {
    const images = names.map(filename => ({ url: "https://example.test/" + filename, filename }));
    const page = { index: 1, label: "Album", images };
    Object.assign(job, { batch, pages: [page], size: 1, collection: "Folder" });
    if (batch) {
      images[0].width = 12;
      images[1].width = 1024;
      context.fetchGallery = async () => ({ title: "Album", images });
    }
    await context.runQueue(job, job.pages, new AbortController().signal);
    return document.getElementById("log").text;
  }
  return { context, run, job, calls, downloads };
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
  const missing = "https://example.test/missing";
  assert.deepEqual(calls, [
    ["https://example.test/first", "default"], [missing, "default"],
    [missing, "reload"], ["https://example.test/last", "default"]
  ]);
  assert.ok(log.includes("Saved (2 images, 1 skipped: HTTP 404)"));
  assert.ok(log.includes(missing));
  assert.equal(job.failed.size, 0);
  assert.equal(job.saved.size, 1);
  assert.equal(downloads.length, 1);
  await checkPdf(downloads[0], 2);
});

test("batch uses decoded width, silently filters a pixel and records a missing 410", async () => {
  const { run, downloads } = setup([200, 200, 410, 410]);
  const log = await run(["large", "tiny", "gone"], true);
  assert.ok(log.includes("Saved (1 image, 1 skipped: HTTP 410)"));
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

for (const code of [403, 429, 503]) {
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

test("cancel during backoff sends no retry", async () => {
  const { context, calls } = setup([404]);
  const controller = new AbortController();
  context.setTimeout = () => { queueMicrotask(() => controller.abort()); };
  await assert.rejects(context.request("FETCH_IMAGE", "https://example.test/a", controller.signal),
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
  const url = "https://example.test/gallery/";
  context.location = { href: url };
  Object.assign(context.document, { title: "Album", baseURI: url, querySelectorAll: () => nodes });
  const items = context.scanPage(url).images.filter(item => context.meetsWidth(item, 300));
  assert.deepEqual(Array.from(items, image => [image.filename, image.width]),
    [["full.png", 1440], ["retina.png", 300], ["large.jpg", 0]]);
});

function scanGallery(entries, ignoreUi) {
  const { context } = setup([]);
  const url = "https://example.test/gallery/";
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
  const result = context.scanPage("https://example.test/", null, "<img>", true);
  assert.equal(result.images[0].filename, "profile.jpg");
  assert.equal(result.hiddenCount, 0);
});

test("batch skips a repeated 404, omits a decoded pixel silently and saves the valid image", async () => {
  const { run, job, calls, downloads } = setup([200, 404, 404, 200]);
  const log = await run(["tiny", "broken", "good"], true);
  const url = "https://example.test/broken";
  assert.deepEqual(calls.filter(call => call[0] === url), [[url, "default"], [url, "reload"]]);
  assert.ok(log.includes("Saved (1 image, 1 skipped: HTTP 404)"));
  assert.ok(log.includes(url));
  assert.doesNotMatch(log, /tiny/);
  assert.equal(job.failed.size, 0);
  assert.equal(downloads.length, 1);
  await checkPdf(downloads[0], 1);
});

test("a missing HTML document is a failed page, never a skippable image", async () => {
  const { context, calls } = setup([404]);
  await assert.rejects(context.fetchGallery("https://example.test/page", new AbortController().signal),
    /HTTP 404/);
  assert.deepEqual(calls, [["https://example.test/page", "no-cache"]]);
});
