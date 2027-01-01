// Refine AI 6 — document extraction and chunking for the local knowledge base.
// Plain ES module. No DOM assumption, no network, no dependencies.
// Extraction is honest: PDF text is best-effort and scanned PDFs are rejected
// with a clear message. Nothing is OCR'd or guessed.

const TEXT_EXT = ["txt", "text", "md", "markdown", "rst", "log", "tex", "srt", "vtt", "env"];
const CODE_EXT = [
  "py", "js", "mjs", "cjs", "ts", "tsx", "jsx", "gd", "gdscript", "rs", "c", "h", "cpp", "hpp",
  "cc", "java", "cs", "go", "rb", "php", "sh", "bash", "bat", "cmd", "ps1", "sql", "css", "scss",
  "xml", "toml", "ini", "cfg", "conf", "yaml", "yml",
];
const DATA_EXT = ["json", "jsonl", "csv", "tsv"];
const HTML_EXT = ["html", "htm"];

export const SUPPORTED_EXTENSIONS = Object.freeze([
  ...TEXT_EXT, ...CODE_EXT, ...DATA_EXT, ...HTML_EXT, "docx", "pdf",
]);

const MAX_ZIP_ENTRY_BYTES = 8 * 1024 * 1024;
const MAX_PDF_STREAM_BYTES = 12 * 1024 * 1024;
const MAX_PDF_TEXT_CHARS = 2_000_000;

/* ------------------------------- helpers -------------------------------- */

function fail(message, code = "invalid") {
  const error = new Error(message);
  error.code = code;
  return error;
}

function toBytes(data) {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (typeof data === "string") return new TextEncoder().encode(data);
  return new Uint8Array(0);
}

function extOf(name) {
  const base = String(name || "").split(/[\\/]/).pop().toLowerCase();
  const match = base.match(/\.([a-z0-9]+)$/);
  return match ? match[1] : "";
}

function kindForExt(ext) {
  if (HTML_EXT.includes(ext)) return "html";
  if (ext === "docx") return "docx";
  if (ext === "pdf") return "pdf";
  if (ext === "md" || ext === "markdown") return "markdown";
  if (DATA_EXT.includes(ext)) return "data";
  if (CODE_EXT.includes(ext)) return "code";
  return "text";
}

/* ------------------------------- text ------------------------------------ */

/** Decode UTF-8 bytes to text. Strips a BOM and removes NUL characters. */
export function decodeText(bytes) {
  let text;
  if (typeof bytes === "string") text = bytes;
  else {
    const view = toBytes(bytes);
    try {
      text = new TextDecoder("utf-8").decode(view);
    } catch {
      text = "";
      for (let i = 0; i < view.length; i += 1) text += String.fromCharCode(view[i]);
    }
  }
  return String(text).replace(/^\uFEFF/, "").replace(/\u0000/g, "");
}

/** Normalise spaces and blank lines but keep paragraph breaks and list lines. */
export function cleanText(text) {
  return String(text || "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/\u00A0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function looksBinary(view) {
  const limit = Math.min(view.length, 4096);
  if (!limit) return false;
  let odd = 0;
  for (let i = 0; i < limit; i += 1) {
    const byte = view[i];
    if (byte === 0) return true;
    if (byte < 9 || (byte > 13 && byte < 32)) odd += 1;
  }
  return odd / limit > 0.1;
}

const NAMED_ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—",
  hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©", reg: "®",
  trade: "™", times: "×", divide: "÷", middot: "·", bull: "•",
};

function decodeEntities(text) {
  return String(text || "")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10FFFF ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code <= 0x10FFFF ? String.fromCodePoint(code) : "";
    })
    .replace(/&([a-z]+);/gi, (whole, name) => NAMED_ENTITIES[name.toLowerCase()] ?? whole);
}

/** Turn HTML into readable text. Uses the DOM when present, else a regex pass. */
export function parseHtml(html) {
  const source = String(html || "");
  if (typeof DOMParser !== "undefined") {
    try {
      const doc = new DOMParser().parseFromString(source, "text/html");
      doc
        .querySelectorAll("script,style,noscript,template,svg,head,nav,footer,aside,form,iframe,canvas,select")
        .forEach((node) => node.remove());
      doc.querySelectorAll("br").forEach((node) => node.replaceWith("\n"));
      doc.querySelectorAll("li").forEach((node) => node.prepend("- "));
      doc
        .querySelectorAll("p,div,section,article,h1,h2,h3,h4,h5,h6,li,tr,blockquote,pre,table,ul,ol")
        .forEach((node) => node.append("\n"));
      doc.querySelectorAll("td,th").forEach((node) => node.append(" | "));
      const body = doc.body || doc.documentElement;
      return cleanText(body ? body.textContent || "" : "");
    } catch {
      // Fall through to the regex pass.
    }
  }
  let text = source
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template|svg|head|nav|footer|aside|form|iframe|canvas|select)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<(br|hr)\b[^>]*>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<\/(td|th)\s*>/gi, " | ")
    .replace(/<\/(p|div|section|article|h[1-6]|li|tr|blockquote|pre|table|ul|ol|dl|dt|dd)\s*>/gi, "\n")
    .replace(/<(p|div|section|article|h[1-6]|li|tr|blockquote|pre|table|ul|ol|dl|dt|dd)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  text = decodeEntities(text);
  return cleanText(text).replace(/\n- \n/g, "\n- ");
}

/* ------------------------------ chunking -------------------------------- */

function splitHeadingSections(cleaned) {
  const lines = cleaned.split("\n");
  const sections = [];
  let current = { heading: "", lines: [] };
  for (const line of lines) {
    const match = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (match) {
      if (current.heading || current.lines.some((item) => item.trim())) sections.push(current);
      current = { heading: match[2].trim(), lines: [line] };
    } else {
      current.lines.push(line);
    }
  }
  if (current.heading || current.lines.some((item) => item.trim())) sections.push(current);
  return sections;
}

function packWords(text, maxChars) {
  const words = text.split(/\s+/).filter(Boolean);
  const pieces = [];
  let current = "";
  for (let word of words) {
    // A single token longer than a chunk (for example a long URL) must be cut.
    while (word.length > maxChars) {
      if (current) { pieces.push(current); current = ""; }
      pieces.push(word.slice(0, maxChars));
      word = word.slice(maxChars);
    }
    if (!word) continue;
    if (!current) { current = word; continue; }
    if (current.length + 1 + word.length <= maxChars) current += ` ${word}`;
    else { pieces.push(current); current = word; }
  }
  if (current) pieces.push(current);
  return pieces;
}

function splitParagraph(paragraph, maxChars) {
  if (paragraph.length <= maxChars) return [paragraph];
  const sentences = paragraph.split(/(?<=[.!?。！？；;])\s+/).filter((item) => item.trim());
  const pieces = [];
  let buffer = "";
  const flush = () => { if (buffer.trim()) pieces.push(buffer.trim()); buffer = ""; };
  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      flush();
      if (sentence.includes("\n")) {
        for (const line of sentence.split("\n")) {
          if (!line.trim()) continue;
          if (line.length > maxChars) pieces.push(...packWords(line, maxChars));
          else pieces.push(line.trim());
        }
      } else {
        pieces.push(...packWords(sentence, maxChars));
      }
      continue;
    }
    if (!buffer) { buffer = sentence; continue; }
    if (buffer.length + 1 + sentence.length <= maxChars) buffer += ` ${sentence}`;
    else { flush(); buffer = sentence; }
  }
  flush();
  // Re-pack small sentence pieces so chunks stay close to maxChars.
  const packed = [];
  let current = "";
  for (const piece of pieces) {
    if (!current) { current = piece; continue; }
    if (current.length + 1 + piece.length <= maxChars) current += ` ${piece}`;
    else { packed.push(current); current = piece; }
  }
  if (current) packed.push(current);
  return packed;
}

function tailAtWord(text, maxLen) {
  if (maxLen <= 0) return "";
  const source = String(text || "").trim();
  if (source.length <= maxLen) return source;
  let tail = source.slice(source.length - maxLen);
  const space = tail.search(/\s/);
  if (space >= 0 && space < tail.length - 1) tail = tail.slice(space + 1);
  return tail.trim();
}

/**
 * Split text into semantic chunks. Headings start new sections; paragraphs stay
 * whole where possible; long sections overlap by `overlap` characters on a word
 * edge. No chunk is cut in the middle of a word unless one token is longer than
 * maxChars. Chunks under 20 characters are dropped.
 */
export function chunkText(text, { maxChars = 900, overlap = 120 } = {}) {
  const limit = Math.max(80, Math.round(Number(maxChars) || 900));
  const over = Math.max(0, Math.min(Math.floor(limit / 2), Math.round(Number(overlap) || 0)));
  const cleaned = cleanText(text);
  if (!cleaned) return [];
  const chunks = [];
  for (const section of splitHeadingSections(cleaned)) {
    const body = section.lines.join("\n").trim();
    if (!body) continue;
    const heading = section.heading || "";
    const emit = (value) => {
      const trimmed = String(value || "").trim();
      if (trimmed.length >= 20) chunks.push({ text: trimmed, heading: heading || null });
      return trimmed.length >= 20 ? trimmed : "";
    };
    if (body.length <= limit) { emit(body); continue; }
    // A long section is split into units that leave room for the overlap on the
    // next chunk, so no chunk crosses the size cap and no word is cut in half.
    const innerLimit = Math.max(40, limit - over - 2);
    const paragraphs = body.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
    const units = [];
    for (const paragraph of paragraphs) units.push(...splitParagraph(paragraph, innerLimit));
    if (!units.length) continue;
    let current = "";
    let lastEmitted = "";
    for (const unit of units) {
      if (!current) { current = unit; continue; }
      if (current.length + 2 + unit.length <= limit) {
        current += `\n\n${unit}`;
        continue;
      }
      const pushed = emit(current);
      if (pushed) lastEmitted = pushed;
      if (over > 0 && lastEmitted) {
        const room = Math.max(0, limit - unit.length - 2);
        const tail = tailAtWord(lastEmitted, Math.min(over, room));
        current = tail ? `${tail}\n\n${unit}` : unit;
      } else {
        current = unit;
      }
    }
    emit(current);
  }
  return chunks
    .map((chunk, index) => ({
      index,
      text: chunk.text,
      tokens: Math.max(1, Math.ceil(chunk.text.length / 4)),
      heading: chunk.heading,
    }))
    .filter((chunk) => chunk.text.length >= 20);
}

/* --------------------------------- ZIP ---------------------------------- */

function readU16(view, offset) { return view.getUint16(offset, true); }
function readU32(view, offset) { return view.getUint32(offset, true); }

export async function inflateBytes(bytes, format) {
  if (typeof DecompressionStream === "undefined") {
    throw fail("This browser cannot decompress compressed files.", "not-supported");
  }
  const data = toBytes(bytes);
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream(format));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function inflateWithFallback(bytes, formats) {
  let lastError = null;
  for (const format of formats) {
    try {
      return await inflateBytes(bytes, format);
    } catch (error) {
      lastError = error;
      if (error && error.code === "not-supported") throw error;
    }
  }
  throw lastError || fail("Decompression failed.");
}

/**
 * Read one entry from a ZIP archive using the central directory. Supports
 * stored (0) and deflate (8) entries up to 8 MB. Returns null when absent.
 */
export async function extractZipEntry(bytes, entryName) {
  const data = toBytes(bytes);
  if (data.length < 22) throw fail("This file is not a ZIP archive.");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let eocd = -1;
  const stop = Math.max(0, data.length - 22 - 65535);
  for (let i = data.length - 22; i >= stop; i -= 1) {
    if (readU32(view, i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw fail("This file is not a ZIP archive.");
  const total = readU16(view, eocd + 10);
  const cdSize = readU32(view, eocd + 12);
  const cdOffset = readU32(view, eocd + 16);
  if (total === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) {
    throw fail("ZIP64 archives are not supported.", "not-supported");
  }
  if (cdOffset + cdSize > data.length) throw fail("The ZIP central directory is damaged.");
  const wanted = String(entryName || "").replace(/^\/+/, "").toLowerCase();
  let cursor = cdOffset;
  for (let entry = 0; entry < total; entry += 1) {
    if (cursor + 46 > data.length || readU32(view, cursor) !== 0x02014b50) {
      throw fail("The ZIP central directory is damaged.");
    }
    const flags = readU16(view, cursor + 8);
    const method = readU16(view, cursor + 10);
    const compressedSize = readU32(view, cursor + 20);
    const uncompressedSize = readU32(view, cursor + 24);
    const nameLen = readU16(view, cursor + 28);
    const extraLen = readU16(view, cursor + 30);
    const commentLen = readU16(view, cursor + 32);
    const localOffset = readU32(view, cursor + 42);
    const nameBytes = data.subarray(cursor + 46, cursor + 46 + nameLen);
    const name = new TextDecoder("utf-8").decode(nameBytes).replace(/\\/g, "/").toLowerCase();
    cursor += 46 + nameLen + extraLen + commentLen;
    if (name !== wanted) continue;
    if (uncompressedSize > MAX_ZIP_ENTRY_BYTES) {
      throw fail(`The entry "${entryName}" is too large (over 8 MB).`);
    }
    if (localOffset + 30 > data.length || readU32(view, localOffset) !== 0x04034b50) {
      throw fail("The ZIP entry header is damaged.");
    }
    const localNameLen = readU16(view, localOffset + 26);
    const localExtraLen = readU16(view, localOffset + 28);
    const start = localOffset + 30 + localNameLen + localExtraLen;
    const end = start + compressedSize;
    if (end > data.length) throw fail("The ZIP entry is truncated.");
    const raw = data.subarray(start, end);
    if (method === 0) {
      if (uncompressedSize && raw.length < uncompressedSize) throw fail("The ZIP entry is truncated.");
      return new Uint8Array(raw);
    }
    if (method === 8) {
      let out;
      try {
        out = await inflateBytes(raw, "deflate-raw");
      } catch (error) {
        if (error && error.code === "not-supported") throw error;
        throw fail("The compressed entry could not be decompressed.", "invalid");
      }
      if (out.length > MAX_ZIP_ENTRY_BYTES) throw fail(`The entry "${entryName}" is too large (over 8 MB).`);
      return out;
    }
    throw fail(`ZIP compression method ${method} is not supported.`, "not-supported");
  }
  return null;
}

function decodeXmlEntities(text) {
  // decodeEntities reads named, decimal and hex references in one pass, so a
  // literal "&amp;#x41;" stays "&#x41;" and is not decoded twice.
  return decodeEntities(String(text || ""));
}

/** Extract readable text from a Word .docx file (word/document.xml). */
export async function extractDocx(bytes) {
  const data = toBytes(bytes);
  const xmlBytes = await extractZipEntry(data, "word/document.xml");
  if (!xmlBytes) {
    throw fail("This file is not a DOCX document (word/document.xml is missing).");
  }
  const xml = new TextDecoder("utf-8").decode(xmlBytes);
  // Keep only text nodes so deleted/instruction text is not pulled in.
  const parts = [];
  const re = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>|<\/w:p\s*>|<\/w:tc\s*>|<\/w:tr\s*>/g;
  let match;
  while ((match = re.exec(xml))) {
    if (match[1] !== undefined) parts.push(decodeXmlEntities(match[1]));
    else if (/^<w:tab/.test(match[0]) || match[0].startsWith("</w:tc")) parts.push(" ");
    else if (/<\/w:tr/.test(match[0])) parts.push("\n");
    else if (match[0].startsWith("<w:br") || match[0].startsWith("</w:p")) parts.push("\n");
  }
  const text = cleanText(parts.join(""));
  if (!text) throw fail("This DOCX has no readable text.");
  return text;
}

/* --------------------------------- PDF ---------------------------------- */

function bytesToLatin1(bytes) {
  let out = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    out += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return out;
}

function decodePdfStringBytes(chars) {
  const raw = chars.join("");
  if (raw.length >= 2 && raw.charCodeAt(0) === 0xfe && raw.charCodeAt(1) === 0xff) {
    const out = new Uint8Array(raw.length - 2);
    for (let i = 2; i < raw.length; i += 1) out[i - 2] = raw.charCodeAt(i) & 0xff;
    try { return new TextDecoder("utf-16be").decode(out); } catch { return ""; }
  }
  return raw;
}

function readPdfLiteral(s, start) {
  const chars = [];
  let depth = 1;
  let i = start + 1;
  while (i < s.length) {
    const ch = s[i];
    if (ch === "\\") {
      const next = s[i + 1];
      if (next === undefined) { i += 1; break; }
      const map = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "(": "(", ")": ")", "\\": "\\" };
      if (next in map) { chars.push(map[next]); i += 2; continue; }
      if (next === "\r" || next === "\n") {
        i += 2;
        if (next === "\r" && s[i] === "\n") i += 1;
        continue;
      }
      if (/[0-7]/.test(next)) {
        let oct = next;
        let j = i + 2;
        while (j < s.length && oct.length < 3 && /[0-7]/.test(s[j])) { oct += s[j]; j += 1; }
        chars.push(String.fromCharCode(parseInt(oct, 8)));
        i = j;
        continue;
      }
      chars.push(next);
      i += 2;
      continue;
    }
    if (ch === "(") { depth += 1; chars.push(ch); i += 1; continue; }
    if (ch === ")") {
      depth -= 1;
      if (depth === 0) { i += 1; break; }
      chars.push(ch);
      i += 1;
      continue;
    }
    chars.push(ch);
    i += 1;
  }
  return { text: decodePdfStringBytes(chars), next: i };
}

function readPdfHex(s, start) {
  let hex = "";
  let i = start + 1;
  while (i < s.length && s[i] !== ">") {
    if (/[0-9a-f]/i.test(s[i])) hex += s[i];
    i += 1;
  }
  if (s[i] === ">") i += 1;
  if (hex.length % 2) hex += "0";
  const chars = [];
  for (let j = 0; j < hex.length; j += 2) chars.push(String.fromCharCode(parseInt(hex.slice(j, j + 2), 16)));
  return { text: decodePdfStringBytes(chars), next: i };
}

function pdfArrayText(items) {
  let text = "";
  for (const item of items) {
    if (typeof item === "string") text += item;
    else if (typeof item === "number" && item <= -150) text += " ";
  }
  return text;
}

/** Read text-showing operators from one decoded PDF content stream. */
function extractPdfContentText(content) {
  const s = String(content || "");
  let out = "";
  const stack = [];
  let i = 0;
  const push = (value) => { if (stack.length < 64) stack.push(value); };
  const lastText = () => {
    for (let k = stack.length - 1; k >= 0; k -= 1) {
      if (typeof stack[k] === "string") return stack[k];
      if (Array.isArray(stack[k])) return pdfArrayText(stack[k]);
    }
    return "";
  };
  while (i < s.length) {
    const ch = s[i];
    if (ch === " " || ch === "\n" || ch === "\r" || ch === "\t" || ch === "\f" || ch === "\0") { i += 1; continue; }
    if (ch === "%") {
      while (i < s.length && s[i] !== "\n" && s[i] !== "\r") i += 1;
      continue;
    }
    if (ch === "(") {
      const read = readPdfLiteral(s, i);
      push(read.text);
      i = read.next;
      continue;
    }
    if (ch === "<") {
      if (s[i + 1] === "<") {
        // Inline dictionary: skip to the matching ">>".
        i += 2;
        let depth = 1;
        while (i < s.length && depth > 0) {
          if (s[i] === "<" && s[i + 1] === "<") { depth += 1; i += 2; continue; }
          if (s[i] === ">" && s[i + 1] === ">") { depth -= 1; i += 2; continue; }
          i += 1;
        }
        continue;
      }
      const read = readPdfHex(s, i);
      push(read.text);
      i = read.next;
      continue;
    }
    if (ch === "[") {
      const items = [];
      i += 1;
      while (i < s.length && s[i] !== "]") {
        const c = s[i];
        if (c === " " || c === "\n" || c === "\r" || c === "\t" || c === "\f" || c === "\0") { i += 1; continue; }
        if (c === "(") {
          const read = readPdfLiteral(s, i);
          items.push(read.text);
          i = read.next;
          continue;
        }
        if (c === "<") {
          const read = readPdfHex(s, i);
          items.push(read.text);
          i = read.next;
          continue;
        }
        const num = s.slice(i).match(/^[+-]?(?:\d+\.?\d*|\.\d+)/);
        if (num) { items.push(Number(num[0])); i += num[0].length; continue; }
        i += 1;
      }
      if (i < s.length) i += 1;
      push(items);
      continue;
    }
    if (ch === "/") {
      const name = s.slice(i + 1).match(/^[^\s/[\]<>(){}%]*/);
      const len = name ? name[0].length : 0;
      push({ name: s.slice(i + 1, i + 1 + len) });
      i += 1 + len;
      continue;
    }
    const num = s.slice(i).match(/^[+-]?(?:\d+\.?\d*|\.\d+)/);
    if (num) { push(Number(num[0])); i += num[0].length; continue; }
    if (/[A-Za-z*'"]/.test(ch)) {
      let op = "";
      if (ch === "'" || ch === '"') {
        op = ch;
        i += 1;
      } else {
        let j = i;
        while (j < s.length && /[A-Za-z*]/.test(s[j])) j += 1;
        op = s.slice(i, j);
        i = j;
      }
      switch (op) {
        case "Tj": out += lastText(); break;
        case "'":
        case '"':
          out += `\n${lastText()}`;
          break;
        case "TJ": out += lastText(); break;
        case "Td":
        case "TD": {
          const ty = Number(stack[stack.length - 1]);
          const tx = Number(stack[stack.length - 2]);
          if (Number.isFinite(ty) && Math.abs(ty) > 0.01) out += "\n";
          else if (Number.isFinite(tx) && Math.abs(tx) > 0.01) out += " ";
          break;
        }
        case "T*":
        case "Tm":
        case "ET":
          out += "\n";
          break;
        default:
          break;
      }
      stack.length = 0;
      continue;
    }
    i += 1;
  }
  return out;
}

/**
 * Best-effort text extraction from a PDF. Reads text operators from plain or
 * FlateDecode content streams. No OCR: a PDF without text throws not-supported.
 */
export async function extractPdf(bytes) {
  const data = toBytes(bytes);
  const latin = bytesToLatin1(data);
  if (!latin.includes("%PDF-") && !latin.includes("%PDF")) {
    throw fail("This file is not a PDF document.");
  }
  const warnings = [];
  const pages = (latin.match(/\/Type\s*\/Page\b/g) || []).length;
  const parts = [];
  let skippedStreams = 0;
  let decompressionMissing = false;
  const re = /stream\r?\n/g;
  let match;
  while ((match = re.exec(latin))) {
    const dataStart = match.index + match[0].length;
    const end = latin.indexOf("endstream", dataStart);
    if (end < 0) break;
    let dataEnd = end;
    if (latin[dataEnd - 1] === "\n") dataEnd -= 1;
    if (latin[dataEnd - 1] === "\r") dataEnd -= 1;
    re.lastIndex = end + 9;
    if (dataEnd <= dataStart) continue;
    const objStart = latin.lastIndexOf("obj", match.index);
    const dict = latin.slice(Math.max(0, objStart < 0 ? match.index - 1500 : objStart), match.index);
    if (
      /\/Subtype\s*\/Image\b/i.test(dict)
      || /\/Length1\b/.test(dict)
      || /\/FontFile\b/i.test(dict)
      || /\/Metadata\b/i.test(dict)
      || /\/Type\s*\/(?:XRef|ObjStm|Metadata|EmbeddedFile)\b/i.test(dict)
    ) continue;
    if (dataEnd - dataStart > MAX_PDF_STREAM_BYTES) { skippedStreams += 1; continue; }
    const raw = data.subarray(dataStart, dataEnd);
    let contentBytes = raw;
    if (/\/FlateDecode\b/.test(dict)) {
      if (typeof DecompressionStream === "undefined") { decompressionMissing = true; continue; }
      try {
        contentBytes = await inflateWithFallback(raw, ["deflate", "deflate-raw"]);
      } catch (error) {
        if (error && error.code === "not-supported") { decompressionMissing = true; continue; }
        skippedStreams += 1;
        continue;
      }
    } else if (/\/Filter\b/.test(dict)) {
      // Other stream filters (LZW, ASCII85, DCT, JBIG2 …) are not decoded here.
      skippedStreams += 1;
      continue;
    }
    let text = "";
    try {
      text = extractPdfContentText(bytesToLatin1(contentBytes));
    } catch {
      text = "";
    }
    if (text.trim()) parts.push(text);
    if (parts.join("").length > MAX_PDF_TEXT_CHARS) break;
  }
  let text = cleanText(parts.join("\n"));
  if (!text) {
    if (decompressionMissing) {
      throw fail("This PDF needs decompression, but this browser does not provide it.", "not-supported");
    }
    if (/\/Encrypt\b/.test(latin)) {
      throw fail("This PDF is encrypted, so its text cannot be read. Remove the password or encryption and import it again.", "not-supported");
    }
    throw fail("This PDF has no extractable text. Scanned PDFs need OCR.", "not-supported");
  }
  warnings.push("PDF text extraction is best-effort. Tables, columns and some embedded fonts may not keep their layout.");
  if (skippedStreams) warnings.push(`${skippedStreams} PDF stream${skippedStreams === 1 ? "" : "s"} could not be decoded (for example images or unsupported filters).`);
  text = text.slice(0, MAX_PDF_TEXT_CHARS);
  return { text, pages: pages || 1, warnings };
}

/* ------------------------------ dispatch -------------------------------- */

const MIME_KINDS = [
  ["application/pdf", "pdf"],
  ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "docx"],
  ["text/html", "html"],
  ["text/markdown", "markdown"],
  ["application/json", "data"],
];

function extFromMime(type) {
  const value = String(type || "").toLowerCase().split(";")[0].trim();
  for (const [mime, ext] of MIME_KINDS) if (value === mime) return ext;
  if (value === "text/csv") return "csv";
  if (value === "text/plain") return "txt";
  if (value.startsWith("text/")) return "txt";
  return "";
}

/**
 * Extract readable text from an uploaded file. Returns
 * `{ text, kind, warnings, meta }`. Throws honest errors for unsupported or
 * unreadable files.
 */
export async function extractText({ name = "document", type = "", data } = {}) {
  const displayName = String(name || "document");
  let ext = extOf(displayName);
  if (!ext) ext = extFromMime(type);
  const isString = typeof data === "string";
  const rawBytes = isString ? null : toBytes(data);
  const size = isString ? data.length : rawBytes.length;
  if (ext === "pdf") {
    if (isString) throw fail("The PDF must be loaded as bytes, not text.");
    const { text, pages, warnings } = await extractPdf(rawBytes);
    return { text, kind: "pdf", warnings, meta: { ext, type, bytes: size, pages } };
  }
  if (ext === "docx") {
    if (isString) throw fail("The DOCX file must be loaded as bytes, not text.");
    const text = await extractDocx(rawBytes);
    return {
      text,
      kind: "docx",
      warnings: [],
      meta: { ext, type, bytes: size },
    };
  }
  if (HTML_EXT.includes(ext)) {
    const html = isString ? data : decodeText(rawBytes);
    const text = parseHtml(html);
    if (!text) throw fail(`No readable text was found in ${displayName}.`);
    return { text, kind: "html", warnings: [], meta: { ext, type, bytes: size } };
  }
  const known = TEXT_EXT.includes(ext) || CODE_EXT.includes(ext) || DATA_EXT.includes(ext);
  if (!known) {
    if (rawBytes && looksBinary(rawBytes)) {
      throw fail(`Unsupported file type${ext ? ` ".${ext}"` : ""}. Use text, code, HTML, DOCX or PDF files.`);
    }
    if (!ext && !String(type).toLowerCase().startsWith("text/") && !isString) {
      // Unknown extension with no text MIME: sniff the content.
      if (rawBytes && looksBinary(rawBytes)) {
        throw fail("Unsupported file type. Use text, code, HTML, DOCX or PDF files.");
      }
    }
  }
  if (rawBytes && looksBinary(rawBytes)) {
    throw fail(`${displayName} looks like a binary file, not text.`);
  }
  const text = cleanText(isString ? data : decodeText(rawBytes));
  if (!text) throw fail(`No readable text was found in ${displayName}.`);
  const kind = kindForExt(ext);
  const warnings = [];
  if (!known && !ext) warnings.push("The file type was not recognised, so it was read as plain text.");
  return { text, kind, warnings, meta: { ext: ext || "txt", type, bytes: size } };
}
