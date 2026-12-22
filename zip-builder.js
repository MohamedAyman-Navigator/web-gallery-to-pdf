"use strict";

// Reflected IEEE CRC-32, shared by regular ZIP files and comic archives.
const zipCrcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let n = 0; n < 8; n++) i = (i >>> 1) ^ (i & 1 ? 0xedb88320 : 0);
  return i >>> 0;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ zipCrcTable[(crc ^ bytes[i]) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Write a classic ZIP without recompressing JPEGs. Each entry has a UTF-8
 * name and either Uint8Array bytes or a Blob with a precomputed crc32.
 */
function buildZip(files, type = "application/zip") {
  const max = 0xffffffff;
  const tooLarge = () => { throw new Error("Classic ZIP limit reached. Export fewer pages or lower JPEG quality."); };
  if (!Array.isArray(files) || !files.length) throw new Error("No pages to archive.");
  if (files.length >= 0xffff) tooLarge();
  const names = new Set();
  const encoder = new TextEncoder();
  const parts = [], directory = [];
  let offset = 0, directorySize = 0;
  for (const file of files) {
    const { name, bytes } = file;
    if (typeof name !== "string" || /[\\:\x00-\x1f]/.test(name) ||
        name.split("/").some(part => !part || part === "." || part === "..") || names.has(name)) {
      throw new Error("Invalid or duplicate archive path.");
    }
    names.add(name);
    const path = encoder.encode(name);
    const blob = bytes instanceof Blob;
    if (!blob && !(bytes instanceof Uint8Array)) throw new Error("Expected binary ZIP data.");
    const size = blob ? bytes.size : bytes.byteLength;
    const crc = blob ? file.crc32 : crc32(bytes);
    if (!Number.isInteger(crc) || crc < 0 || crc > max) throw new Error("Missing ZIP checksum.");
    if (path.length > 65535 || size >= max || offset + 30 + path.length + size >= max) tooLarge();

    const local = new Uint8Array(30 + path.length);
    const header = new DataView(local.buffer);
    header.setUint32(0, 0x04034b50, true);
    header.setUint16(4, 20, true);       // Version needed
    header.setUint16(6, 0x0800, true);   // UTF-8, STORE method and no descriptor
    header.setUint16(12, 0x0021, true);  // Earliest valid DOS date, 1980-01-01
    header.setUint32(14, crc, true);
    header.setUint32(18, size, true);
    header.setUint32(22, size, true);
    header.setUint16(26, path.length, true);
    local.set(path, 30);
    parts.push(local, bytes);

    const central = new Uint8Array(46 + path.length);
    const record = new DataView(central.buffer);
    record.setUint32(0, 0x02014b50, true);
    record.setUint16(4, 20, true);
    central.set(local.subarray(4, 30), 6);
    record.setUint32(42, offset, true);
    central.set(path, 46);
    directory.push(central);
    directorySize += central.length;
    offset += local.length + size;
  }
  if (offset + directorySize + 22 >= max) tooLarge();
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end], { type });
}
