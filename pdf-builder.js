"use strict";

/**
 * Write a PDF 1.4 file from RGB JPEGs without re-encoding the image streams.
 * @param {Array<{bytes: Uint8Array, width: number, height: number}>} pages
 * @returns {Blob}
 */
function buildPdfFromJpegs(pages) {
  if (!Array.isArray(pages) || !pages.length) throw new Error("No images to export.");

  const encode = new TextEncoder();
  const output = [];
  const offsets = [0];
  let position = 0;

  function write(part) {
    const data = typeof part === "string" ? encode.encode(part) : part;
    output.push(data);
    position += data.byteLength;
  }

  function object(number, dictionary, stream) {
    offsets[number] = position;
    write(`${number} 0 obj\n<< ${dictionary}`);
    if (stream) {
      write(` /Length ${stream.byteLength} >>\nstream\n`);
      write(stream);
      write("\nendstream\n");
    } else {
      write(" >>\n");
    }
    write("endobj\n");
  }

  write("%PDF-1.4\n%");
  write(Uint8Array.of(0xe2, 0xe3, 0xcf, 0xd3, 0x0a));
  object(1, "/Type /Catalog /Pages 2 0 R");
  const children = pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  object(2, `/Type /Pages /Count ${pages.length} /Kids [${children}]`);

  for (let i = 0; i < pages.length; i++) {
    const { bytes, width, height } = pages[i] || {};
    if (!(bytes instanceof Uint8Array) || !bytes.length ||
        !Number.isInteger(width) || width < 1 || width > 65535 ||
        !Number.isInteger(height) || height < 1 || height > 65535) {
      throw new Error(`Invalid JPEG dimensions or bytes on page ${i + 1}.`);
    }

    const page = 3 + 3 * i;
    const picture = page + 1;
    const commands = page + 2;
    // Match the drawing matrix to the MediaBox exactly, including wide images.
    const h = (612 * height / width).toFixed(8).replace(/\.?0+$/, "");
    object(page, `/Type /Page /Parent 2 0 R /MediaBox [0 0 612 ${h}]\n` +
      `/Resources << /XObject << /Photo ${picture} 0 R >> >> /Contents ${commands} 0 R`);
    object(picture, `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} ` +
      "/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode", bytes);
    object(commands, "", encode.encode(`q\n612 0 0 ${h} 0 0 cm\n/Photo Do\nQ\n`));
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
