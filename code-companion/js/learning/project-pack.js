// Build a real, standard ZIP file in the browser (STORE method, no deps).
// One Godot project pack = a folder the learner can unzip and open in Godot.

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

/** CRC-32 of bytes (Uint8Array or string). */
export function crc32(input) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

const encoder = new TextEncoder();
const DOS_TIME = 0; // 00:00:00
const DOS_DATE = ((2027 - 1980) << 9) | (1 << 5) | 1; // 2027-01-01

function safeEntries(files) {
  const used = new Set();
  const out = [];
  for (const file of files || []) {
    if (!file || typeof file.path !== "string" || !file.path || typeof file.content !== "string") continue;
    const path = file.path.replace(/\\/g, "/");
    if (!path || path.startsWith("/") || /^[A-Za-z]:/.test(path) || path.split("/").includes("..")) continue;
    let unique = path;
    let n = 2;
    while (used.has(unique)) {
      const dot = path.lastIndexOf(".");
      unique = dot > 0 ? `${path.slice(0, dot)}-${n}${path.slice(dot)}` : `${path}-${n}`;
      n += 1;
    }
    used.add(unique);
    out.push({ name: unique, data: encoder.encode(file.content) });
  }
  return out;
}

/**
 * Build a ZIP archive (STORE, UTF-8 names).
 * @param {{path: string, content: string}[]} files
 * @returns {Uint8Array}
 */
export function buildProjectZip(files = []) {
  const entries = safeEntries(files);
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); // local file header
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 names
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, DOS_TIME, true);
    lv.setUint16(12, DOS_DATE, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, entry.data.length, true);
    lv.setUint32(22, entry.data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    chunks.push(local, entry.data);

    const cen = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true); // central directory header
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, DOS_TIME, true);
    cv.setUint16(14, DOS_DATE, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, entry.data.length, true);
    cv.setUint32(24, entry.data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cen.set(nameBytes, 46);
    central.push(cen);

    offset += local.length + entry.data.length;
  }

  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); // end of central directory
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const total = offset + centralSize + end.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of [...chunks, ...central, end]) { out.set(part, pos); pos += part.length; }
  return out;
}

/** File name for the downloaded zip, e.g. "p6-g-coins-godot.zip". */
export function projectZipName(project) {
  const base = String(project?.id || "godot-project").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  return `${base || "godot-project"}-godot.zip`;
}

/** Blob wrapper (browser only; returns null in Node where Blob is missing). */
export function projectZipBlob(files) {
  if (typeof Blob === "undefined") return null;
  const bytes = buildProjectZip(files);
  return new Blob([bytes], { type: "application/zip" });
}
