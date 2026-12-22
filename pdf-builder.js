"use strict";

// Literal strings are convenient for plain ASCII. All other titles use the
// PDF Unicode text-string form, including both UTF-16 units of astral symbols.
function pdfBookmarkTitle(value) {
  const title = String(value);
  if (/^[\x20-\x7e]*$/.test(title)) return "(" + title.replace(/[\\()]/g, "\\$&") + ")";
  let hex = "FEFF";
  for (let i = 0; i < title.length; i++) hex += title.charCodeAt(i).toString(16).padStart(4, "0");
  return "<" + hex.toUpperCase() + ">";
}

/**
 * Build a PDF from ordered RGB JPEG pages. Plain calls retain the native
 * 612-point page width and proportional height. Outline destinations are
 * zero-based page indices. Merged collections can pass immutable Blob parts.
 */
function buildPdfFromJpegs(pages, options = {}) {
  if (!Array.isArray(pages) || !pages.length) throw new Error("No images to export.");
  const {
    pageSize = "native", marginPt = 0, backgroundColor = "#FFFFFF",
    pageLayout = "OneColumn", readingDirection = "L2R", outlines = []
  } = options;
  if (!["native", "a4", "letter"].includes(pageSize) || ![0, 18, 36].includes(marginPt) ||
      !/^#[0-9a-f]{6}$/i.test(backgroundColor) ||
      !["SinglePage", "OneColumn", "TwoPageRight", "TwoPageLeft"].includes(pageLayout) ||
      !["L2R", "R2L"].includes(readingDirection)) throw new Error("Invalid PDF settings.");
  if (!Array.isArray(outlines) || outlines.some(item => !Number.isInteger(item?.pageIndex) ||
    item.pageIndex < 0 || item.pageIndex >= pages.length || typeof item.title !== "string")) {
    throw new Error("Invalid PDF bookmark or page index.");
  }

  const encode = new TextEncoder();
  const output = [];
  const offsets = [0];
  let position = 0;
  const length = data => data instanceof Blob ? data.size : data.byteLength;
  const number = n => Number(n.toFixed(8)) === 0 ? "0" : n.toFixed(8).replace(/\.?0+$/, "");
  const rgb = backgroundColor.slice(1).match(/../g).map(pair => number(parseInt(pair, 16) / 255)).join(" ");

  function write(part) {
    const data = typeof part === "string" ? encode.encode(part) : part;
    output.push(data);
    position += length(data);
  }

  function object(id, dictionary, stream) {
    offsets[id] = position;
    write(`${id} 0 obj\n<< ${dictionary}`);
    if (stream) {
      write(` /Length ${length(stream)} >>\nstream\n`);
      write(stream);
      write("\nendstream\n");
    } else {
      write(" >>\n");
    }
    write("endobj\n");
  }

  const pageId = i => 3 + i * 3;
  const root = pageId(pages.length);
  write("%PDF-1.4\n%");
  write(Uint8Array.of(0xe2, 0xe3, 0xcf, 0xd3, 0x0a));
  let catalog = `/Type /Catalog /Pages 2 0 R /PageLayout /${pageLayout} /ViewerPreferences << /Direction /${readingDirection} >>`;
  // Only the facing-page names require the PDF 1.5 catalog override.
  if (pageLayout.startsWith("TwoPage")) catalog += " /Version /1.5";
  if (outlines.length) catalog += ` /Outlines ${root} 0 R /PageMode /UseOutlines`;
  object(1, catalog);
  const children = pages.map((_, i) => `${pageId(i)} 0 R`).join(" ");
  object(2, `/Type /Pages /Count ${pages.length} /Kids [${children}]`);

  for (let i = 0; i < pages.length; i++) {
    const { bytes, width, height } = pages[i] || {};
    if (!(bytes instanceof Uint8Array || bytes instanceof Blob) || !length(bytes) ||
        !Number.isInteger(width) || width < 1 || width > 65535 ||
        !Number.isInteger(height) || height < 1 || height > 65535) {
      throw new Error(`Invalid JPEG dimensions or bytes on page ${i + 1}.`);
    }
    const page = pageId(i);
    const [w, h] = pageSize === "a4" ? [595.28, 841.89] :
      pageSize === "letter" ? [612, 792] : [612, 612 * height / width];
    const available = Math.min((w - 2 * marginPt) / width, (h - 2 * marginPt) / height);
    if (available <= 0) throw new Error("Margins leave no printable area. Reduce the margin or choose a fixed paper size.");
    const dw = width * available, dh = height * available;
    const x = (w - dw) / 2, y = (h - dh) / 2;
    const box = `${number(w)} ${number(h)}`;
    const fill = x > 1e-8 || y > 1e-8 ? `${rgb} rg 0 0 ${box} re f\n` : "";
    const matrix = `${number(dw)} 0 0 ${number(dh)} ${number(x)} ${number(y)} cm`;
    object(page, `/Type /Page /Parent 2 0 R /MediaBox [0 0 ${box}]\n` +
      `/Resources << /XObject << /Photo ${page + 1} 0 R >> >> /Contents ${page + 2} 0 R`);
    object(page + 1, `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} ` +
      "/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode", bytes);
    object(page + 2, "", encode.encode(`q\n${fill}${matrix}\n/Photo Do\nQ\n`));
  }

  if (outlines.length) {
    object(root, `/Type /Outlines /First ${root + 1} 0 R /Last ${root + outlines.length} 0 R /Count ${outlines.length}`);
    outlines.forEach(({ title, pageIndex }, i) => {
      const id = root + i + 1;
      let item = `/Title ${pdfBookmarkTitle(title)} /Parent ${root} 0 R`;
      if (i) item += ` /Prev ${id - 1} 0 R`;
      if (i + 1 < outlines.length) item += ` /Next ${id + 1} 0 R`;
      object(id, item + ` /Dest [${pageId(pageIndex)} 0 R /Fit]`);
    });
  }

  const xref = position;
  if (xref > 9999999999) throw new Error("The file exceeds the PDF 1.4 offset limit.");
  write(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) {
    write(`${String(offset).padStart(10, "0")} 00000 n \n`);
  }
  write(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(output, { type: "application/pdf" });
}
