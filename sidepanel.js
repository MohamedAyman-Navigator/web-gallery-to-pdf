"use strict";

/**
 * Runs unchanged in the tab's MAIN world or against an inert copy of a queued
 * page. Keep all DOM helpers local so injection needs no page-side libraries.
 */
function scanPage(pageUrl, linkFilter = null, html = null, ignoreUi = true, renderedBatch = false) {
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

  function resolve(value, image = false, relativeTo = base) {
    const raw = value?.trim();
    if (!raw || (raw.startsWith("#") && !/^#!?\//.test(raw))) return "";
    if (image && /^data:image\/(?:png|jpe?g|webp|avif|gif|bmp)[;,]/i.test(raw)) return raw;
    try {
      const url = new URL(raw, relativeTo);
      if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
      if (image || !/^#!?\//.test(url.hash)) url.hash = "";
      return url.href;
    } catch {
      return "";
    }
  }

  const clean = value => (value || "").replace(/\s+/g, " ").trim();
  const title = clean(doc.title) || clean(doc.querySelector("h1")?.textContent) ||
    new URL(pageUrl).hostname;
  const found = new Map();

  const excluded = [
    "header", "nav", "footer", "aside", ".header", ".footer", ".navbar", "#header", "#footer",
    '[role="navigation"]', '[role="complementary"]',
    '[role="banner"]', '[role="contentinfo"]', '[class*="sidebar" i]', '[id*="sidebar" i]',
    '[class*="side-bar" i]', '[id*="side-bar" i]', '[class*="side_bar" i]', '[id*="side_bar" i]',
    '[class*="comment" i]', '[id*="comment" i]',
    '[class*="pagination" i]', '[aria-hidden="true"]', "[hidden]"
  ].join(", ");
  const metadata = [
    "time", "svg", "[datetime]", "[data-count]", "[data-badge]", ".badge", ".count",
    ".date", ".timestamp", ".meta", ".views", ".page-count", ".label-count", '[aria-hidden="true"]'
  ].join(", ");

  // Strip only recognizable suffixes. A numeric label on its own is a
  // valid item title, and titles can contain dates in the middle.
  const suffixes = [
    /(?:\([\d.,]+\)|\[[\d.,]+\])$/,
    /[\[(]?\b[\d.,]+[km]?\s*(?:views?|comments?|likes?|pages?|photos?|images?)[\])]?$/i,
    /[\[(]?\b(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})[\])]?$/,
    /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}$/i,
    /\b(?:\d{1,2}\s+)?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}$/i,
    /\b(?:\d{1,2}:\d{2}(?:\s*[ap]m)?|\d+\s+(?:minutes?|hours?|days?|weeks?|months?)\s+ago)$/i,
    /[\[(]?\b(?:new|updated|today|yesterday)[\])]?$/i
  ];

  function cleanLabel(node) {
    let value = node.innerText || node.textContent;
    if (node.querySelector?.(metadata)) {
      const copy = node.cloneNode(true);
      for (const mark of copy.querySelectorAll(metadata)) mark.remove();
      value = copy.textContent;
    }
    let label = clean(value) || clean(node.getAttribute?.("aria-label")) ||
      clean(node.title) || clean(node.querySelector?.("img[alt]")?.alt);
    const trimSeparator = text => text.replace(/[\s·|–—,:-]+$/, "");
    label = trimSeparator(label) || label;
    for (let i = 0; i < 8; i++) {
      const suffix = suffixes.find(pattern => pattern.test(label));
      if (!suffix) break;
      const shorter = trimSeparator(label.replace(suffix, ""));
      if (!shorter) break;
      label = shorter;
    }
    return label;
  }

  const mainHeading = live && !renderedBatch &&
    doc.querySelector?.('main h1, [role="main"] h1, article h1');
  const heading = (mainHeading && !mainHeading.closest?.('aside, nav, footer, [class*="comment" i], [class*="sidebar" i]') && mainHeading) ||
    (live && !renderedBatch &&
      [...doc.querySelectorAll("h1")].find(node => node.localName === "h1" && !node.closest?.(excluded)));
  const collectionTitle = (heading && cleanLabel(heading)) ||
    title.replace(/\s+(?:[|·–—]|-)\s+[^|·–—]+$/, "").trim() || title;

  function labelNumber(label) {
    const match = label.match(/(?:#|\b(?:part|chapter|issue|vol(?:ume)?|no)\.?\s*#?)\s*(\d+(?:\.\d+)?)/i) ||
      label.match(/(?:^|\s)(\d+(?:\.\d+)?)(?:\s*[:.)–—-]|\s*$)/);
    return match ? Number(match[1]) : null;
  }

  function discoverLinks(filter) {
    const links = new Map();
    const containers = new Map();
    const needle = (filter || "").trim().toLowerCase();
    const current = resolve(pageUrl);
    const origin = new URL(pageUrl).origin;
    const boilerplate = /(?:^|\/)(?:users?|profiles?|characters?|tags?|category|categories|folders?|login|logout|register|search|account|settings|sign-in|sign-up)(?:\/|$)/i;

    for (const anchor of doc.querySelectorAll("a[href]")) {
      if (anchor.closest?.(excluded)) continue;
      const url = resolve(anchor.getAttribute("href"));
      if (!url || url === current || !url.toLowerCase().includes(needle)) continue;
      const parsed = new URL(url);
      const route = /^#!?\//.test(parsed.hash) ? parsed.hash.replace(/^#!/, "#").split("?")[0] : parsed.pathname;
      const path = route.replace(/\/+$/, "");
      const noise = boilerplate.test(path) || /\.(?:png|gif|jpe?g|webp|avif|svg|zip|pdf)$/i.test(path) ||
        !!anchor.matches?.('[download], [rel~="next"], [rel~="prev"]');
      const label = cleanLabel(anchor);
      const number = labelNumber(label);
      let entry = links.get(url);
      if (!entry) {
        entry = { url, label, number, noise };
        links.set(url, entry);
      } else if (!entry.label || (entry.number === null && number !== null)) {
        Object.assign(entry, { label, number });
      }
      if (noise) continue;
      entry.noise = false;

      // Keep DOM identity local to the injected function. Repeated anchors
      // can be direct siblings or occupy the same position in sibling cards.
      let child = anchor, shape = "";
      for (let level = 0; child?.parentElement && level < 6; level++) {
        const parent = child.parentElement;
        if (parent.localName === "html" || (level && parent.localName === "body")) break;
        shape += "/" + child.localName;
        if (!containers.has(parent)) containers.set(parent, new Map());
        const patterns = containers.get(parent);
        if (!patterns.has(shape)) patterns.set(shape, []);
        patterns.get(shape).push({ entry, child, path, origin: parsed.origin });
        if (parent.matches?.('main, [role="main"]')) break;
        child = parent;
      }
    }

    let best = null;
    for (const [parent, patterns] of containers) {
      const inMain = !!parent.closest?.('main, article, [role="main"]');
      const list = !!parent.matches?.('ul, ol, tbody, [role="list"], [role="grid"], [class*="list" i], [class*="grid" i]');
      for (const rows of patterns.values()) {
        if (rows.length < 2) continue;
        const groups = new Map();
        for (const row of rows) {
          const parts = row.path.split("/");
          const levels = Math.min(parts.length - 1, 7);
          for (let n = 1; n <= levels; n++) {
            const prefix = parts.slice(0, n).join("/") + "/";
            const key = row.origin + prefix;
            if (!groups.has(key)) groups.set(key, { prefix, depth: n - 1, children: new Set(), entries: new Map() });
            const group = groups.get(key);
            if (group.children.has(row.child) || group.entries.has(row.entry.url)) continue;
            group.children.add(row.child);
            group.entries.set(row.entry.url, row.entry);
          }
        }
        for (const group of groups.values()) {
          if (group.entries.size < 2) continue;
          let items = [...group.entries.values()];
          const numbered = items.filter(item => item.number !== null);
          const numbers = [...new Set(numbered.map(item => item.number))];
          const series = numbers.length >= 3 && numbered.length / items.length >= 0.6;
          if (series) items = numbered;
          let up = 0, down = 0, steps = 0;
          for (let i = 1; i < numbers.length; i++) {
            const delta = numbers[i] - numbers[i - 1];
            if (delta > 0) up++;
            if (delta < 0) down++;
            if (Math.abs(delta) === 1) steps++;
          }
          const pairs = Math.max(1, numbers.length - 1);
          const hasNumbers = series || (numbers.length >= 2 && numbered.length === items.length);
          const ordered = hasNumbers && Math.max(up, down) / pairs >= 0.8;
          const sameSite = new URL(items[0].url).origin === origin;
          const share = items.length / rows.length;
          const score = (inMain ? 7 : 0) + (list ? 5 : 0) + (sameSite ? 3 : 0) +
            Math.min(group.depth, 4) * 5 + (series ? 12 : 0) + (ordered ? 8 : 0) +
            steps / pairs * 5 + Math.min(6, Math.log2(items.length)) +
            share * 3;
          // A list needs both repeated sibling structure and content evidence.
          if (!group.depth && !series && !list) continue;
          const strong = items.length >= 3 && (series || group.depth >= 2 ||
            (group.depth >= 1 && (list || inMain || share >= 0.8)));
          if (!best || (strong && !best.strong) || (strong === best.strong && score > best.score)) {
            best = { prefix: group.prefix, items, score, strong, descending: ordered && down > up };
          }
        }
      }
    }
    return { links: [...links.values()], collection: best };
  }

  if (linkFilter !== null) return { title, collectionTitle, ...discoverLinks(linkFilter) };
  const collection = live && !renderedBatch ? discoverLinks("").collection : null;

  function imageName(url) {
    if (url.startsWith("data:")) return "Inline image";
    const filename = new URL(url).pathname.split("/").pop() || "Image";
    try { return decodeURIComponent(filename); } catch { return filename; }
  }

  function isUiUrl(url) {
    return !url.startsWith("data:") && /avatar|profile|emoji|icon/i.test(url);
  }

  // Choose one coherent list. Never join separate lists or send the page's
  // application state back to the panel. Only plain data properties are read.
  function embeddedGallery() {
    const origin = new URL(pageUrl).origin + "/";
    const seen = new WeakSet();
    let best = null, remaining = 100000;
    const stateKeys = ["__DATA__", "__NEXT_DATA__", "__INITIAL_STATE__", "__NUXT__"];
    const ancillary = /avatar|profile|comment|emoji|icon|logo|sprite|thumb|banner|navigation|tracking/i;
    const imageKey = /image|photo|gallery|slide|picture|frame|scan|artwork/i;
    const file = /\.(?:avif|webp|jpe?g|jfif|png|apng|gif|bmp|svg|jxl|ico)(?:$|[?#])/i;

    function field(value, key) {
      if (!value || typeof value !== "object") return;
      return Object.getOwnPropertyDescriptor(value, key)?.value;
    }

    function candidate(value, key) {
      const object = typeof value === "object" && value !== null;
      const fields = object ? ["image", "src", "url", "link"] : [""];
      for (const name of fields) {
        const raw = object ? field(value, name) : value;
        if (typeof raw !== "string" || !raw.trim()) continue;
        const path = raw.trim().replace(/\\\//g, "/");
        const url = resolve(path, true, origin);
        if (!url) continue;
        const known = file.test(url) || /[?&](?:format|fm)=(?:png|jpe?g|webp|avif)(?:&|$)/i.test(url);
        // Extensionless endpoints need image-specific context. Ordinary
        // lists of relative links and application strings are not galleries.
        const imageField = name === "src" || name === "image" || imageKey.test(key) ||
          /\/(?:images?|photos?|pictures?|scans?)\//i.test(path);
        const endpoint = imageField && path.includes("/") &&
          !/\.(?:html?|php|json|js|css|pdf|mp4)(?:$|[?#])/i.test(url);
        if (!known && !endpoint && !url.startsWith("data:image/")) continue;
        return { url, known, alt: cleanText(field(value, "alt") || field(value, "title")) };
      }
    }

    function cleanText(value) {
      return typeof value === "string" ? clean(value).slice(0, 300) : "";
    }

    function evaluate(list, key) {
      if (list.length < 2 || list.length > remaining) return;
      const images = new Map();
      let identified = 0;
      for (let n = 0; n < list.length; n++) {
        if (--remaining <= 0) return;
        const entry = field(list, n);
        if (entry == null) continue;
        const item = candidate(entry, key);
        if (!item) return;
        if (isUiUrl(item.url) || images.has(item.url)) continue;
        if (item.known) identified++;
        images.set(item.url, {
          url: item.url, alt: item.alt, filename: imageName(item.url), width: 0, height: 0, exact: false
        });
      }
      if (images.size < 2) return;
      const score = (imageKey.test(key) ? 8 : /pages|files|items/i.test(key) ? 5 : 0) +
        (identified / images.size) * 3 + Math.log2(images.size);
      if (!best || score > best.score) best = { score, images: [...images.values()] };
    }

    function visit(value, key = "", depth = 0) {
      if (!value || typeof value !== "object" || depth > 24 || seen.has(value) || remaining <= 0) return;
      seen.add(value);
      if (Array.isArray(value)) evaluate(value, key);
      for (const property of Object.keys(value)) {
        if (--remaining <= 0) break;
        if (ancillary.test(property)) continue;
        const child = field(value, property);
        if (child && typeof child === "object") visit(child, property, depth + 1);
      }
    }

    function inspect(value) {
      try {
        if (typeof value === "string") value = JSON.parse(value);
        visit(value);
      } catch { /* A global may contain an opaque object or a non-JSON string. */ }
    }

    function parse(text) {
      try { inspect(JSON.parse(text)); } catch { /* Non-JSON scripts stay inert. */ }
    }

    // Locate the end of a JSON literal without treating a bracket inside a
    // quoted string as syntax. No inline script or expression is evaluated.
    function endOfJson(text, start) {
      let quoted = false, depth = 0;
      for (let i = start; i < text.length; i++) {
        const ch = text[i];
        if (quoted && ch === "\\") { i++; continue; }
        if (ch === '"') quoted = !quoted;
        if (quoted) continue;
        if (ch === "{" || ch === "[") depth++;
        if ((ch === "}" || ch === "]") && --depth === 0) return i + 1;
      }
      return -1;
    }

    if (live && typeof window !== "undefined") {
      for (const key of stateKeys) {
        try { inspect(field(window, key)); } catch { /* Ignore inaccessible globals. */ }
      }
    }
    for (const script of doc.scripts || []) {
      if (script.src || remaining <= 0) continue;
      const text = script.textContent?.trim();
      if (!text || text.length > 12 * 1024 * 1024) continue;
      if (/^(?:application|text)\/(?:[\w.-]+\+)?json\b/i.test(script.type) ||
          stateKeys.includes(script.id) || script.id === "__NUXT_DATA__") {
        parse(text);
        continue;
      }
      // Some servers serialize the JSON twice. Decode the literal as data
      // and never call a function from the page or interpret JavaScript.
      const wrapped = /\bJSON\.parse\(\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')\s*\)/g;
      let match;
      while ((match = wrapped.exec(text))) {
        const literal = match[1];
        if (literal[0] === '"') parse(literal);
        else parse(literal.slice(1, -1).replace(/\\'/g, "'"));
      }
      const assignment = /(?:\b(?:window|globalThis|self)\s*(?:\.\s*[\w$]+|\[\s*["'][\w$]+["']\s*\])|\b(?:var|let|const)\s+[\w$]+|\b__(?:DATA|NEXT_DATA|INITIAL_STATE|NUXT)__)\s*=\s*(?=\{|\[)/g;
      while (assignment.exec(text)) {
        const start = assignment.lastIndex;
        const end = endOfJson(text, start);
        if (end < 0) break;
        parse(text.slice(start, end));
        assignment.lastIndex = end;
      }
    }
    return best?.images || [];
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

  // A queued page has no reliable layout. Large menu images can otherwise
  // become PDF pages or prevent the temporary tab from rendering a viewer.
  const queued = !live || renderedBatch;
  const navigation = 'nav, [role="navigation"], [role="menu"], [role="menubar"], [hidden]';
  const landmarks = 'header, footer, [role="banner"], [role="contentinfo"]';
  const uiContainers = '[class*="avatar" i], [class*="comment" i], [id*="comment" i]' +
    (queued ? "" : ", header, footer, nav");
  const hidden = new Set();
  let contentImages = 0;
  for (const node of doc.querySelectorAll("picture, img")) {
    const picture = node.localName === "picture";
    if (!picture && node.closest("picture")) continue;
    const img = picture ? node.querySelector("img") || node : node;
    if (queued) {
      // Check each occurrence before deduplication. Article headers may
      // contain the main photograph, even if a menu uses the same URL.
      if (img.closest(navigation)) continue;
      if (img.closest(landmarks) && !img.closest('article, main, [role="main"]')) continue;
    }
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

    const ui = isUiUrl(url) || !!img.closest(uiContainers);
    const placeholder = !url.startsWith("data:") && /(?:^|[/_.-])(?:logo|loading|spinner|placeholder|spacer|pixel)(?:[_.-]|$)/i.test(url);
    if (!ui && !placeholder) contentImages++;
    if (live && (ignoreUi || renderedBatch)) {
      const small = !renderedBatch && img.getBoundingClientRect().width < 120;
      if (small || ui || (renderedBatch && placeholder)) {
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
      found.set(url, { url, alt, filename: imageName(url), width, height, exact });
    } else {
      if (!prior.alt) prior.alt = alt;
      if (exact || !prior.width) Object.assign(prior, { width, height, exact });
    }
  }
  const dom = [...found.values()];
  const embedded = embeddedGallery();
  const shell = !embedded.length && !!doc.scripts?.length && !contentImages;
  return {
    title, collectionTitle, collection, source: embedded.length ? "embedded" : "dom",
    images: embedded.length ? embedded : dom,
    domImages: embedded.length && live && !renderedBatch ? dom : [],
    hiddenCount: hidden.size, shell, hasScripts: !!doc.scripts?.length
  };
}

function linkPath(url) {
  const parsed = new URL(url);
  const path = /^#!?\//.test(parsed.hash) ? parsed.hash.replace(/^#!/, "#") : parsed.pathname;
  return path.replace(/\/+$/, "");
}

// Count unique links at each directory boundary. Give the most specific
// repeated prefix priority when two nested groups contain the same links.
function linkGroups(entries, limit = 5) {
  const counts = new Map();
  const seen = new Set();
  for (const entry of entries) {
    const url = queueUrl(entry.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const path = linkPath(url);
    let end = path.indexOf("/", path.startsWith("#") ? 2 : 1);
    for (let depth = 0; end > 0 && depth < 6; depth++) {
      const prefix = path.slice(0, end + 1);
      counts.set(prefix, (counts.get(prefix) || 0) + 1);
      end = path.indexOf("/", end + 1);
    }
  }
  const groups = [];
  for (const [prefix, count] of counts) {
    if (count < 2) continue;
    const parent = prefix.slice(0, prefix.lastIndexOf("/", prefix.length - 2) + 1);
    if (counts.get(parent) === count) {
      const duplicate = groups.find(group => group.prefix === parent);
      if (duplicate) duplicate.prefix = prefix;
    } else {
      groups.push({ prefix, count });
    }
  }
  return groups.sort((a, b) => b.count - a.count).slice(0, limit);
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
    if (!/^#!?\//.test(url.hash)) url.hash = "";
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
  const name = safeName(page.label || title, "Gallery", 96);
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

let requestNumber = 0;

async function request(type, url, signal, sourcePageUrl) {
  async function send(refresh) {
    signal.throwIfAborted();
    const requestId = ++requestNumber;
    const lifetime = chrome.runtime.connect({ name: "fetch:" + requestId });
    const abort = () => {
      chrome.runtime.sendMessage({ type: "CANCEL_FETCH", requestId }).catch(() => {});
    };
    signal.addEventListener("abort", abort, { once: true });
    try {
      return await chrome.runtime.sendMessage({ type, url, sourcePageUrl, refresh, requestId });
    } finally {
      signal.removeEventListener("abort", abort);
      lifetime.disconnect();
    }
  }
  let result = await send(false);
  signal.throwIfAborted();
  // Retry the image once, bypassing any cached "not found" response. Never
  // treat a missing webpage or a rate limit on the retry as a missing image.
  if (type === "FETCH_IMAGE" && missingImage(result?.status)) {
    await wait(400, signal);
    result = await send(true);
    signal.throwIfAborted();
  }
  if (!result?.ok) {
    const error = new Error(result?.error || "The browser did not return a response.");
    error.status = result?.status;
    throw error;
  }
  return result;
}

async function loadImage(item, signal, sourcePageUrl) {
  const image = new Image();
  image.src = item.url.startsWith("data:") ? item.url :
    (await request("FETCH_IMAGE", item.url, signal, sourcePageUrl)).dataUrl;
  await image.decode();
  signal.throwIfAborted();
  item.width = image.naturalWidth;
  item.height = image.naturalHeight;
  item.exact = true;
  if (!item.width || !item.height) throw new Error("Image dimensions unavailable.");
  return image;
}

async function makeJpeg(item, job, signal, sourcePageUrl) {
  const image = await loadImage(item, signal, sourcePageUrl);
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
  mode: "gallery", gallery: newList(), linked: newList(), batch: newList(),
  source: null, sources: {}, job: null, controller: null, measuring: false,
  scanning: false, linking: false
};

function minimumWidth() {
  const value = $("minimum").valueAsNumber;
  return Number.isFinite(value) ? Math.max(0, Math.min(65535, Math.round(value))) : 300;
}

function minimumMessage(minimum, largest) {
  return `No images met the ${minimum}px minimum (largest found: ${largest}px). ` +
    "Lower Minimum Width or switch to linked items if available.";
}

function orderQueue(items, prefix, order) {
  const entries = items.filter(item => !prefix || linkPath(item.url).startsWith(prefix));
  if (order === "reverse") return entries.reverse();
  if (order === "asc" || order === "desc") {
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
    const sign = order === "desc" ? -1 : 1;
    const numbered = entries.every(entry => Number.isFinite(entry.number));
    entries.sort((a, b) => sign * ((numbered ? a.number - b.number : 0) ||
      collator.compare(a.label || a.url, b.label || b.url) || collator.compare(a.url, b.url)));
  }
  return entries;
}

function isLinked() {
  return state.mode === "gallery" && state.source?.view === "linked";
}

function currentList() {
  return isLinked() ? state.linked : state[state.mode];
}

function imageEvidence(items, minimum) {
  let small = 0, full = 0;
  for (const item of items) {
    if (!item.width) continue;
    if (item.width < minimum) small++;
    else full++;
  }
  // Unknown sizes never count as measured full-size pages. Two matching
  // full-size samples can represent a longer, as-yet undecoded image list.
  const sampled = items.length > 2 && full === 2 && small === 0;
  return { full, small, isGallery: small <= full && (full >= 3 || sampled) };
}

function galleryChoice(sources, collection, minimum) {
  const embedded = imageEvidence(sources.embedded?.items || [], minimum);
  const dom = imageEvidence(sources.dom.items, minimum);
  const preferDom = dom.isGallery || (dom.full > 0 && embedded.small > embedded.full);
  const kind = sources.embedded && (embedded.isGallery || !preferDom) ? "embedded" : "dom";
  const linked = collection?.strong && !embedded.isGallery && !dom.isGallery;
  return { kind, view: linked ? "linked" : "images" };
}

function updateGalleryChoice() {
  const source = state.source;
  if (!source) return;
  const choice = galleryChoice(state.sources, source.collection, minimumWidth());
  source.kind = state.sources[source.preference]?.items.length ? source.preference : choice.kind;
  state.gallery = state.sources[source.kind];
  source.view = source.collection?.strong && source.viewPreference ?
    source.viewPreference : choice.view;
}

// Decode at most two candidates with the same request scope as an export.
// A timeout or a missing sample leaves the item eligible for manual checks.
async function probeImages(images, url, signal) {
  const limit = AbortSignal.any([signal, AbortSignal.timeout(3500)]);
  for (const item of images.slice(0, 2)) {
    if (item.exact || limit.aborted) continue;
    try {
      const image = await loadImage(item, limit, url);
      image.removeAttribute("src");
    } catch {
      if (limit.aborted) break;
    }
  }
}

function linkedList(group, prior) {
  const entries = group?.strong ? group.items.slice() : [];
  if (group?.descending) entries.sort((a, b) => a.number - b.number);
  const list = galleryList(entries, prior);
  if (prior?.customName) {
    list.name = prior.name;
    list.customName = true;
  }
  return list;
}

function queueRows(list, order) {
  const entries = list.focused && list.recommended ?
    list.items.filter(item => list.recommended.urls.has(item.url)) : list.items;
  return orderQueue(entries, list.prefix, order);
}

function listing() {
  const list = currentList();
  const batch = state.mode === "batch";
  const minimum = minimumWidth();
  const entries = batch ? queueRows(list, $("batchOrder").value) :
    isLinked() ? list.items.slice() : list.items.filter(item => meetsWidth(item, minimum));
  if ((batch || isLinked()) && list.reverse) entries.reverse();
  const rows = entries.map((item, i) => ({ item, index: i + 1 }));
  return !batch && !isLinked() && list.reverse ? rows.reverse() : rows;
}

function selectedPages(rows, selected) {
  return rows.filter(({ item }) => selected.has(item.url))
    .map(({ item }, i) => ({ ...item, index: i + 1 }));
}

function captureJob() {
  const linked = isLinked();
  const batch = state.mode === "batch" || linked;
  const list = currentList();
  const rows = listing();
  const pages = batch ? selectedPages(rows, list.selected) : [{
    index: 1, url: state.source.url, label: state.source.title,
    images: rows.filter(({ item }) => list.selected.has(item.url)).map(entry => entry.item)
  }];
  return {
    pages, batch, linked, size: pages.length, fallback: batch && $("fallback").checked,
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
  const sourcePageUrl = response.url || url;
  return { ...scanPage(sourcePageUrl, null, response.html), sourcePageUrl };
}

async function scanRenderedTab(tabId, signal) {
  const deadline = Date.now() + 18000;
  let loadedAt = 0, previous = "", latest;
  while (Date.now() < deadline) {
    signal.throwIfAborted();
    const tab = await chrome.tabs.get(tabId);
    if (tab.status === "complete" && queueUrl(tab.url || "")) {
      signal.throwIfAborted();
      const [frame] = await chrome.scripting.executeScript({
        target: { tabId }, world: "MAIN", func: scanPage,
        args: [tab.url, null, null, false, true]
      });
      signal.throwIfAborted();
      const result = frame?.result;
      if (result) {
        loadedAt ||= Date.now();
        latest = { ...result, sourcePageUrl: tab.url };
        const elapsed = Date.now() - loadedAt;
        // Empty shells can finish loading before a framework renders its
        // first images. Allow a short settling period for partial DOM lists.
        const urls = result.images.map(image => image.url).join("\n");
        if (result.source === "embedded" || !result.hasScripts ||
            (urls && urls === previous && elapsed >= 750) || elapsed >= 5000) {
          return latest;
        }
        previous = urls;
      }
    }
    await wait(250, signal);
  }
  if (latest) return latest;
  throw new Error("Background tab timed out while loading.");
}

async function renderGallery(url, signal) {
  signal.throwIfAborted();
  setPhase("Loading a temporary background tab…");
  const port = chrome.runtime.connect({ name: "render-page" });
  let ready, closed, error, done = false, closing = false;
  const opened = new Promise(resolve => { ready = resolve; });
  const removed = new Promise(resolve => { closed = resolve; });
  function finish(reason) {
    if (done) return;
    done = true;
    error = reason;
    ready(null);
    closed();
  }
  port.onMessage.addListener(message => {
    if (Number.isInteger(message.tabId)) ready(message.tabId);
    else finish(message.error);
  });
  port.onDisconnect.addListener(() => {
    finish(chrome.runtime.lastError?.message || "Background tab disconnected.");
  });
  function close() {
    if (done || closing) return;
    closing = true;
    port.postMessage({ type: "CLOSE" });
  }
  try {
    port.postMessage({ type: "OPEN", url, windowId });
    signal.addEventListener("abort", close, { once: true });
    const id = await opened;
    signal.throwIfAborted();
    if (id === null) throw new Error(error || "The background tab did not open.");
    return await Promise.race([
      scanRenderedTab(id, signal),
      removed.then(() => {
        signal.throwIfAborted();
        throw new Error(error || "The background tab closed before the scan finished.");
      })
    ]);
  } finally {
    // Wait for the worker to confirm removal before starting image fetches.
    signal.removeEventListener("abort", close);
    try {
      close();
      await removed;
    } finally {
      port.disconnect();
    }
    if (error && !signal.aborted) throw new Error(error);
  }
}

async function exportPage(job, page, row, signal) {
  let gallery = job.batch ? await fetchGallery(page.url, signal) :
    { title: page.label, images: page.images, sourcePageUrl: page.url };
  const pages = [];
  const attempted = new Set();
  let canRender = job.batch && job.fallback;
  let largest = 0;
  try {
    while (true) {
      row.name.textContent = page.label || gallery.title;
      const sourceUrl = gallery.sourcePageUrl || page.url;
      const items = job.batch && gallery.shell ? [] :
        gallery.images.filter(image => !attempted.has(image.url));
      for (const [i, image] of items.entries()) {
        signal.throwIfAborted();
        attempted.add(image.url);
        imageProgress(i, items.length);
        setPhase(`Processing image ${i + 1} of ${items.length}…`);
        try {
          const jpeg = await makeJpeg(image, job, signal, sourceUrl);
          signal.throwIfAborted();
          largest = Math.max(largest, image.width);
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
      if (pages.length || !canRender) break;
      canRender = false;
      gallery = await renderGallery(page.url, signal);
      signal.throwIfAborted();
    }

    if (!pages.length) {
      if (largest) {
        const skipped = row.skipped.length ? ` No valid images remain. ${skipSummary(row)}.` : "";
        throw new Error(minimumMessage(job.minimum, largest) + skipped);
      }
      if (row.skipped.length) throw new Error(`No valid images remain. ${skipSummary(row)}.`);
      throw new Error("No image sources found on this page.");
    }
    const count = pages.length;
    const filename = pdfPath(job, page, gallery.title);
    setPhase(job.saveAs ? "Choose where to save the PDF…" : "Saving PDF…");
    const saved = await savePdf(pages, filename, job.saveAs);
    return saved ? count : 0;
  } finally {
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
  $("jobType").textContent = retry ? "Retry" : job.linked ? "Linked collection" : job.batch ? "Batch queue" : "Gallery";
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

function renderGroups() {
  const container = $("groups");
  const batch = state.batch;
  const preferred = batch.recommended;
  const count = preferred ? batch.items.filter(item => preferred.urls.has(item.url)).length : 0;
  if (!count) batch.focused = false;
  const groups = linkGroups(batch.items).filter(group => !count || group.prefix !== preferred.prefix);
  if (batch.prefix && !groups.some(group => group.prefix === batch.prefix)) {
    const remaining = batch.items.filter(item => linkPath(item.url).startsWith(batch.prefix)).length;
    if (remaining) groups.unshift({ prefix: batch.prefix, count: remaining });
    else batch.prefix = "";
  }
  if (count) groups.unshift({ prefix: preferred.prefix, count, recommended: true });
  container.replaceChildren();
  container.hidden = !groups.length;
  if (!groups.length) return;
  for (const group of [{ prefix: "", count: batch.items.length }, ...groups]) {
    const { prefix, count, recommended = false } = group;
    const chip = element("button", "");
    const active = recommended ? batch.focused : !batch.focused && prefix === (batch.prefix || "");
    const label = recommended && prefix === "/" ? "Main items" : prefix || "All";
    chip.title = recommended ? "Detected collection · " + prefix : prefix || "Show all queued pages";
    chip.setAttribute("aria-pressed", String(active));
    chip.append(element("span", "", label), element("b", "", String(count)));
    chip.addEventListener("click", () => {
      batch.focused = recommended;
      batch.prefix = recommended ? "" : prefix;
      batch.reverse = false;
      $("batchOrder").value = recommended && preferred.descending ? "asc" : "added";
      $("range").value = "";
      $("list").scrollTop = 0;
      message();
      render();
    });
    container.append(chip);
  }
}

function renderList() {
  const batch = state.mode === "batch";
  const multi = batch || isLinked();
  const list = currentList();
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
    } else if (list.items.length && list.items.every(item => item.exact)) {
      title = "No images match this width";
      const largest = list.items.reduce((max, item) => Math.max(max, item.width), 0);
      hint = minimumMessage(minimumWidth(), largest);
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
      $("range").value = "";
      if (box.checked) list.selected.add(item.url);
      else list.selected.delete(item.url);
      updateSelection();
    });
    const id = element("span", "index", String(index).padStart(2, "0"));
    const details = element("span", "details");
    const name = multi ? item.label || new URL(item.url).hostname : item.alt || item.filename;
    const secondary = multi ? item.url : item.alt && item.alt !== item.filename ? item.filename : "";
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
    } else if (!multi) {
      label.append(element("span", "size", resolution(item)));
    }
    fragment.append(entry);
  }
  container.replaceChildren(fragment);
  container.scrollTop = scroll;
  updateSelection(rows);
}

function updateSelection(rows = listing()) {
  const selected = currentList().selected;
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
  const linked = isLinked();
  const multi = batch || linked;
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
    $("back").textContent = job.batch && !job.linked ? "Back to Batch Queue" : "Back to Gallery";
    $("tip").textContent = busy ? "Keep the panel open. You can switch tabs." :
      job.failed.size ? "Check the failed pages before retrying." :
      job.batch && job.saved.size ? "Find your files in WebGalleryPDF under Downloads." :
      "Choose a tab above to start another export.";
    if (follow) $("log").scrollTop = $("log").scrollHeight;
    return;
  }

  $("pageInfo").hidden = batch || !source;
  $("queueTools").hidden = !batch;
  $("outputOptions").hidden = !multi;
  $("galleryOptions").hidden = multi;
  $("fallbackOption").hidden = !multi;
  $("batchOrder").hidden = !batch || !state.batch.items.length;
  if (batch) renderGroups();
  if (multi) {
    const name = currentList().name ?? "Collection";
    if ($("collection").value !== name) $("collection").value = name;
  }
  $("scanLinks").disabled = $("addUrls").disabled = state.linking;
  $("exportText").textContent = linked ? "Export Selected Items to PDF" :
    batch ? "Export Selected Pages" : "Export Gallery to PDF";
  $("tip").textContent = multi ? "One PDF per item in WebGalleryPDF under Downloads." :
    "Keep the panel open. You can switch tabs.";
  if (!batch && source) {
    $("host").textContent = new URL(source.url).hostname;
    $("pageTitle").textContent = $("pageTitle").title = linked ? source.collectionTitle : source.title;
    const embedded = source.kind === "embedded";
    $("sourceRow").hidden = !state.gallery.items.length && !source.collection?.strong;
    $("sourceBadge").textContent = linked ? "Linked collection" :
      embedded ? "Source: Embedded gallery data" : "Source: DOM images";
    $("switchView").hidden = !source.collection?.strong;
    $("switchView").disabled = state.scanning || busy;
    $("switchView").textContent = linked ? "Show page images instead" : "Show linked items";
    $("switchSource").hidden = linked || !state.sources.embedded || !state.sources.dom.items.length;
    $("switchSource").disabled = state.scanning || busy;
    $("switchSource").textContent = embedded ? "Use DOM images" : "Use embedded data";
    $("hiddenCount").hidden = !source.hiddenCount;
    $("hiddenCount").textContent = `${source.hiddenCount} hidden`;
    const pending = !linked && state.gallery.items.some(image => !image.exact);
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
let scanTimer, scanController;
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

function galleryList(items, prior) {
  const list = newList();
  list.items = items;
  list.reverse = prior?.reverse || false;
  const previous = new Map(prior?.items.map(image => [image.url, image]));
  for (const item of items) {
    const old = previous.get(item.url);
    if (!old || prior.selected.has(item.url)) list.selected.add(item.url);
    if (old?.exact && !item.exact) {
      Object.assign(item, { width: old.width, height: old.height, exact: true });
    }
  }
  return list;
}

function cancelScan() {
  clearTimeout(scanTimer);
  scanController?.abort();
  scanController = null;
  revision++;
}

function scheduleScan(delay = 0, retries = 2) {
  if (state.controller) {
    pendingScan = true;
    return;
  }
  cancelScan();
  const ticket = revision;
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
    const same = page && state.source?.url === page.url && state.source.id === page.id;
    const previous = same ? state.source : null;
    const prior = same ? state.sources : {};
    const embedded = page?.source === "embedded";
    const sources = { dom: galleryList(embedded ? page.domImages : page?.images || [], prior.dom) };
    if (embedded) sources.embedded = galleryList(page.images, prior.embedded);

    // Keep tab metadata current without fetching previews while another
    // panel view is open. Revisit deferred candidates on return to Gallery.
    const candidates = (sources.embedded || sources.dom).items;
    const needsProbe = (embedded || page?.collection?.strong) &&
      candidates.slice(0, 2).some(item => !item.exact);
    const deferred = needsProbe && state.mode !== "gallery";
    if (needsProbe && !deferred) {
      message("Checking image sizes…");
      scanController = new AbortController();
      await probeImages(candidates, page.url, scanController.signal);
      if (ticket !== revision || state.controller) return;
      scanController = null;
    }
    state.scanning = false;
    state.scanError = error;
    state.sources = sources;
    state.gallery = sources.dom;
    state.linked = linkedList(page?.collection, same ? state.linked : null);
    if (!state.linked.customName) state.linked.name = page?.collectionTitle;
    if (!state.batch.items.length && !state.batch.customName) state.batch.name = page?.collectionTitle;
    state.source = page ? {
      url: page.url, id: page.id, title: page.title, hiddenCount: page.hiddenCount,
      collection: page.collection, collectionTitle: page.collectionTitle, deferred,
      preference: previous?.preference, viewPreference: previous?.viewPreference
    } : null;
    updateGalleryChoice();
    if (page?.shell && !page.collection?.strong && retries) {
      scanTimer = setTimeout(() => scheduleScan(0, retries - 1), 1100);
    }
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
  cancelScan();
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
        const image = await loadImage(item, signal, state.source.url);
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
    updateGalleryChoice();
    finishOperation();
  }
}

function mergeQueue(list, entries, scan) {
  const known = new Map(list.items.map(item => [item.url, item]));
  list.prefix = "";
  list.reverse = false;
  if (scan) {
    const eligible = entries.filter(entry => !entry.noise);
    const prefix = scan.collection?.prefix || linkGroups(eligible)[0]?.prefix;
    const content = scan.collection?.items ||
      (prefix ? eligible.filter(entry => linkPath(entry.url).startsWith(prefix)) : []);
    list.recommended = content.length ? {
      prefix, descending: !!scan.collection?.descending, urls: new Set(content.map(entry => entry.url))
    } : null;
    if (!list.customName) list.name = scan.collectionTitle;
  }
  list.focused = !!(scan && list.recommended);
  let added = 0, invalid = 0, duplicate = 0;
  for (const entry of entries) {
    const url = queueUrl(entry.url);
    if (!url) {
      invalid++;
      continue;
    }
    if (known.has(url)) {
      const existing = known.get(url);
      if (entry.label) Object.assign(existing, { label: entry.label, number: entry.number });
      duplicate++;
    } else {
      const item = { url, label: entry.label, number: entry.number };
      known.set(url, item);
      list.items.push(item);
      if (!entry.noise && (!list.focused || list.recommended.urls.has(url))) list.selected.add(url);
      added++;
    }
  }
  return { added, invalid, duplicate };
}

function addPages(entries, scan = null) {
  const list = state.batch;
  const { added, invalid, duplicate } = mergeQueue(list, entries, scan);
  $("range").value = "";
  $("list").scrollTop = 0;
  $("batchOrder").value = list.focused && list.recommended.descending ? "asc" : "added";
  const summary = list.focused ?
    [`${list.recommended.urls.size} linked items found`] :
    [`${added} ${added === 1 ? "page" : "pages"} added`];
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
    else addPages(result.links, result);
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
  const resume = mode === "gallery" && state.source?.deferred && !state.scanning;
  if (resume || (mode !== "gallery" && scanController)) scheduleScan();
  $("range").value = "";
  message();
  render();
}

function updateVisibleSelection(selected, rows, positions) {
  // Other link groups keep their own choices when this group changes.
  for (const { item, index } of rows) {
    if (positions.has(index)) selected.add(item.url);
    else selected.delete(item.url);
  }
}

function selectRows(positions) {
  const list = currentList();
  updateVisibleSelection(list.selected, listing(), positions);
  message();
  renderList();
}

$("galleryTab").addEventListener("click", () => switchMode("gallery"));
$("batchTab").addEventListener("click", () => switchMode("batch"));
$("activityTab").addEventListener("click", () => switchMode("activity"));
$("back").addEventListener("click", () => switchMode(state.job.batch && !state.job.linked ? "batch" : "gallery"));
$("rescan").addEventListener("click", () => {
  if (state.mode === "activity") switchMode("gallery");
  if (state.mode === "batch") message("Use Scan Links from Page to add links to the existing queue.");
  scheduleScan();
});
$("check").addEventListener("click", checkSizes);
$("switchSource").addEventListener("click", () => {
  if (!state.source || state.controller || state.scanning) return;
  const kind = state.source.kind === "dom" ? "embedded" : "dom";
  if (!state.sources[kind]?.items.length) return;
  state.source.kind = state.source.preference = kind;
  state.source.viewPreference = "images";
  state.gallery = state.sources[kind];
  $("range").value = "";
  $("list").scrollTop = 0;
  message();
  render();
});
$("switchView").addEventListener("click", () => {
  if (!state.source?.collection?.strong || state.controller || state.scanning) return;
  state.source.viewPreference = isLinked() ? "images" : "linked";
  updateGalleryChoice();
  $("range").value = "";
  $("list").scrollTop = 0;
  message();
  render();
});
$("collection").addEventListener("input", () => {
  const list = currentList();
  list.name = $("collection").value;
  list.customName = true;
});
$("batchOrder").addEventListener("change", () => {
  state.batch.reverse = false;
  $("range").value = "";
  $("list").scrollTop = 0;
  message();
  renderList();
});
$("ignoreUi").addEventListener("change", () => {
  $("range").value = "";
  $("list").scrollTop = 0;
  message();
  scheduleScan();
});
function filterWidth() {
  $("range").value = "";
  message();
  updateGalleryChoice();
  if (state.mode === "gallery") render();
}

$("minimum").addEventListener("input", filterWidth);
$("minimum").addEventListener("change", () => {
  $("minimum").value = String(minimumWidth());
  filterWidth();
});
$("selectAll").addEventListener("click", () => {
  $("range").value = "";
  selectRows(new Set(listing().map(row => row.index)));
});
$("clear").addEventListener("click", () => {
  $("range").value = "";
  selectRows(new Set());
});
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
  const list = currentList();
  list.reverse = !list.reverse;
  $("range").value = "";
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
