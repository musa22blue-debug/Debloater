import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  SUPPORTED_EXTENSIONS, decodeText, cleanText, chunkText, parseHtml, extractZipEntry, extractDocx,
  extractPdf, extractText,
} from "../js/refine6/kb-parse.js";
import {
  addDocument, listDocuments, getDocument, removeDocument, clearKB, searchKB, hybridSearch,
  knowledgePrompt, indexStats, setEmbeddingProvider, formatCitationSource,
} from "../js/refine6/kb.js";
import { importMemories, listMemories, forgetAll as forgetMemories } from "../js/refine6/memory.js";

/* ----------------------------- test helpers ----------------------------- */

function installStorage({ failWrites = false } = {}) {
  const map = new Map();
  globalThis.localStorage = {
    get length() { return map.size; },
    key(index) { return [...map.keys()][index] ?? null; },
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) {
      if (failWrites) {
        const error = new Error("QuotaExceededError");
        error.name = "QuotaExceededError";
        throw error;
      }
      map.set(String(key), String(value));
    },
    removeItem(key) { map.delete(key); },
    clear() { map.clear(); },
  };
  return map;
}

beforeEach(() => {
  installStorage();
  clearKB();
  setEmbeddingProvider(null);
});

function makeZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data), "utf8");
    const method = entry.method ?? 0;
    const body = method === 8 ? entry.compressed : data;
    const claimedSize = entry.uncompressedSize ?? data.length;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(0, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(claimedSize, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, name, body);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(0, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(claimedSize, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, name);
    offset += local.length + name.length + body.length;
  }
  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, centralBuf, eocd]);
}

async function deflate(bytes, format) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream(format));
  return Buffer.from(await new Response(stream).arrayBuffer());
}

const DOC_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:p><w:r><w:t>Refine AI 6 notes</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">Lists hold </w:t></w:r><w:r><w:t>items &amp; order</w:t></w:r></w:p>
<w:p><w:r><w:t>Tab</w:t><w:tab/><w:t>separated</w:t></w:r></w:p>
<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Key</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Value</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
<w:p><w:del><w:r><w:delText>deleted secret</w:delText></w:r></w:del></w:p>
</w:body></w:document>`;

async function makeDocx({ method = 0 } = {}) {
  const xml = Buffer.from(DOC_XML, "utf8");
  const entry = method === 8
    ? { name: "word/document.xml", data: xml, method: 8, compressed: await deflate(xml, "deflate-raw") }
    : { name: "word/document.xml", data: xml, method: 0 };
  return makeZip([{ name: "[Content_Types].xml", data: "<Types/>" }, entry]);
}

async function makePdf({ compress = true, text = true } = {}) {
  const content = text
    ? "BT /F1 12 Tf 72 720 Td (Hello Refine knowledge base) Tj 0 -14 Td [(Second) -300 (line)] TJ ET"
    : "q 1 0 0 1 0 0 cm Q";
  const raw = Buffer.from(content, "latin1");
  let body = raw;
  let filter = "";
  if (compress) {
    body = await deflate(raw, "deflate");
    filter = " /Filter /FlateDecode";
  }
  const head = Buffer.from("%PDF-1.4\n", "latin1");
  const objects = Buffer.from(
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"
    + "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n"
    + "3 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 4 0 R /MediaBox [0 0 612 792] >>\nendobj\n",
    "latin1",
  );
  const streamHead = Buffer.from(`4 0 obj\n<< /Length ${body.length}${filter} >>\nstream\n`, "latin1");
  const tail = Buffer.from(
    "\nendstream\nendobj\nxref\n0 5\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n",
    "latin1",
  );
  return Buffer.concat([head, objects, streamHead, body, tail]);
}

/* --------------------------------- tests -------------------------------- */

test("decodeText and cleanText normalise encodings and whitespace", () => {
  const bytes = new Uint8Array([0xef, 0xbb, 0xbf, 0x48, 0x69, 0x00, 0x20, 0x79, 0x6f, 0x75]);
  assert.equal(decodeText(bytes), "Hi you");
  const cleaned = cleanText("  A   line \r\n\r\n\r\n\r\nB\tline\u0000  ");
  assert.equal(cleaned, "A line\n\nB line");
  assert.ok(SUPPORTED_EXTENSIONS.includes("pdf"));
  assert.ok(SUPPORTED_EXTENSIONS.includes("docx"));
  assert.ok(SUPPORTED_EXTENSIONS.includes("md"));
});

test("parseHtml removes scripts, navigation and decodes entities", () => {
  const html = `<!doctype html><html><head><title>T</title><style>.x{color:red}</style></head>
    <body><nav>Home About</nav><article><h1>Lists &amp; tuples</h1>
    <p>A list stores <b>items</b> in order &mdash; use append().</p>
    <ul><li>First item</li><li>Second item</li></ul>
    <script>alert("evil")</script></article><footer>Contact</footer></body></html>`;
  const text = parseHtml(html);
  assert.match(text, /Lists & tuples/);
  assert.match(text, /A list stores items in order/);
  assert.match(text, /- First item/);
  assert.doesNotMatch(text, /evil/);
  assert.doesNotMatch(text, /Home About/);
  assert.doesNotMatch(text, /color:red/);
});

test("chunkText keeps headings, paragraph order, overlap inside long sections and size caps", () => {
  const md = "# Lists\n\nA list stores items in order. Use append() to add one.\n\nA tuple cannot change.\n\n## Loops\n\nA for loop repeats a block for each item.";
  const chunks = chunkText(md);
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].heading, "Lists");
  assert.equal(chunks[0].index, 0);
  assert.match(chunks[0].text, /^# Lists/);
  assert.match(chunks[0].text, /append\(\)/);
  assert.match(chunks[0].text, /tuple cannot change/);
  assert.equal(chunks[1].heading, "Loops");
  assert.match(chunks[1].text, /for loop repeats/);
  assert.ok(chunks.every((chunk) => chunk.tokens > 0 && chunk.text.length >= 20));

  // Tiny fragments are dropped and plain text has no heading.
  assert.equal(chunkText("hi").length, 0);
  const plain = chunkText("One short paragraph that is long enough to keep.", { maxChars: 120 });
  assert.equal(plain.length, 1);
  assert.equal(plain[0].heading, null);

  // One long section splits with a word-edge overlap and stays inside the cap.
  const sentence = `start ${"alpha ".repeat(120)}needle marker ${"beta ".repeat(120)}end.`;
  const longChunks = chunkText(sentence, { maxChars: 240, overlap: 60 });
  assert.ok(longChunks.length >= 2, `expected several chunks, got ${longChunks.length}`);
  for (const chunk of longChunks) assert.ok(chunk.text.length <= 240, `chunk too long: ${chunk.text.length}`);
  for (let i = 1; i < longChunks.length; i += 1) {
    const previous = longChunks[i - 1].text.trim();
    const head = longChunks[i].text.trim().slice(0, 20);
    assert.ok(previous.includes(head.split(" ").slice(0, 2).join(" ")), "next chunk starts with overlap from the previous one");
  }
  const words = longChunks.flatMap((chunk) => chunk.text.split(/\s+/));
  assert.ok(words.includes("needle"), "no content was lost");
});

test("extractText reads text, markdown, code, data and HTML files", async () => {
  const md = await extractText({ name: "notes.md", data: "# Title\n\nSome markdown text for the base." });
  assert.equal(md.kind, "markdown");
  assert.match(md.text, /Some markdown text/);
  const py = await extractText({ name: "app.py", data: "print('hello')\n" });
  assert.equal(py.kind, "code");
  const csv = await extractText({ name: "table.csv", data: "name,score\nAda,10\nGrace,12\n" });
  assert.equal(csv.kind, "data");
  const html = await extractText({ name: "page.html", data: "<p>Hello <b>web</b></p><script>x()</script>" });
  assert.equal(html.kind, "html");
  assert.equal(html.text, "Hello web");
  const text = await extractText({ name: "readme", type: "text/plain", data: Uint8Array.from([104, 105]) });
  assert.equal(text.text, "hi");
  await assert.rejects(
    extractText({ name: "mystery.bin", data: Uint8Array.from([0, 1, 2, 3, 0, 255]) }),
    (error) => error.code === "invalid" && /\.bin/.test(error.message),
  );
  await assert.rejects(
    extractText({ name: "empty.txt", data: "   \n  " }),
    (error) => error.code === "invalid",
  );
});

test("extractZipEntry and extractDocx read stored and deflated Word files", async () => {
  const stored = await makeDocx({ method: 0 });
  const entry = await extractZipEntry(stored, "word/document.xml");
  assert.ok(entry instanceof Uint8Array && entry.length > 100);
  assert.equal(await extractZipEntry(stored, "missing.xml"), null);

  const text = await extractDocx(stored);
  assert.match(text, /Refine AI 6 notes/);
  assert.match(text, /Lists hold items & order/);
  assert.match(text, /Tab separated/);
  assert.match(text, /Key/);
  assert.match(text, /Value/);
  assert.doesNotMatch(text, /deleted secret/, "deleted Word text is not pulled in");

  const compressed = await makeDocx({ method: 8 });
  const deflatedText = await extractDocx(compressed);
  assert.match(deflatedText, /Refine AI 6 notes/);
  assert.match(deflatedText, /items & order/);

  const extracted = await extractText({ name: "notes.docx", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", data: stored });
  assert.equal(extracted.kind, "docx");
  assert.match(extracted.text, /Refine AI 6 notes/);

  const notDocx = makeZip([{ name: "hello.txt", data: "hello" }]);
  await assert.rejects(extractDocx(notDocx), (error) => error.code === "invalid" && /DOCX/.test(error.message));

  const huge = makeZip([{ name: "word/document.xml", data: "x", uncompressedSize: 9 * 1024 * 1024 }]);
  await assert.rejects(extractZipEntry(huge, "word/document.xml"), (error) => error.code === "invalid" && /too large/.test(error.message));
});

test("extractDocx decodes each XML entity once", async () => {
  const xml = `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:p><w:r><w:t>AT&amp;T &amp;#x41; &lt;tag&gt;</w:t></w:r></w:p>
<w:p><w:r><w:t>Second paragraph with enough text to keep.</w:t></w:r></w:p></w:body></w:document>`;
  const zip = makeZip([{ name: "word/document.xml", data: xml }]);
  const text = await extractDocx(zip);
  assert.match(text, /AT&T &#x41; <tag>/, "a literal entity stays literal and is not decoded twice");
  assert.match(text, /Second paragraph/);
});

test("extractPdf reads FlateDecode and plain content streams and refuses scanned PDFs", async () => {
  const compressed = await makePdf({ compress: true });
  const result = await extractPdf(compressed);
  assert.match(result.text, /Hello Refine knowledge base/);
  assert.match(result.text, /Second line/);
  assert.equal(result.pages, 1);
  assert.ok(result.warnings.some((line) => /best-effort/.test(line)));

  const plain = await makePdf({ compress: false });
  const plainText = await extractPdf(plain);
  assert.match(plainText.text, /Hello Refine knowledge base/);

  const viaExtract = await extractText({ name: "paper.pdf", data: compressed });
  assert.equal(viaExtract.kind, "pdf");
  assert.match(viaExtract.text, /Second line/);

  const scanned = await makePdf({ compress: false, text: false });
  await assert.rejects(extractPdf(scanned), (error) => (
    error.code === "not-supported"
    && error.message === "This PDF has no extractable text. Scanned PDFs need OCR."
  ));

  await assert.rejects(extractPdf(Buffer.from("not a pdf at all")), (error) => error.code === "invalid");
});

test("extractPdf names an encrypted PDF instead of guessing OCR", async () => {
  const content = Buffer.from("q 1 0 0 1 0 0 cm Q", "latin1");
  const head = Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n4 0 obj\n<< /Length ${content.length} >>\nstream\n`, "latin1");
  const tail = Buffer.from("\nendstream\nendobj\ntrailer\n<< /Root 1 0 R /Encrypt 5 0 R >>\n%%EOF\n", "latin1");
  const encrypted = Buffer.concat([head, content, tail]);
  await assert.rejects(
    extractPdf(encrypted),
    (error) => error.code === "not-supported" && /encrypted/i.test(error.message),
  );
});

test("addDocument, listDocuments, dedupe, get, remove and clear work with persistence", async () => {
  const doc = await addDocument({
    name: "python-lists.md",
    data: "# Lists\n\nA list stores items in order. Use append() to add one item at the end. Use remove() to take one out.",
  });
  assert.match(doc.id, /^kb-/);
  assert.equal(doc.kind, "markdown");
  assert.equal(doc.duplicate, undefined);
  assert.ok(doc.chunks.length >= 1);
  assert.equal(doc.embedded, false);

  const list = listDocuments();
  assert.equal(list.length, 1);
  assert.equal(list[0].chunks, doc.chunks.length);
  assert.equal(list[0].chars, doc.chars ?? doc.charCount);
  assert.equal(list[0].embedded, false);
  assert.equal(typeof list[0].chunks, "number");
  assert.equal(list[0].text, undefined, "the list does not return full chunk bodies");

  const duplicate = await addDocument({ name: "copy.md", data: doc.chunks.map((chunk) => chunk.text).join("\n\n") });
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.id, doc.id);
  assert.equal(listDocuments().length, 1, "identical content is not stored twice");

  const full = getDocument(doc.id);
  assert.equal(full.chunks.length, doc.chunks.length);
  assert.ok(full.chunks[0].text.length > 20);
  assert.equal(getDocument("kb-missing"), null);

  assert.equal(removeDocument(doc.id), true);
  assert.equal(removeDocument(doc.id), false);
  assert.equal(listDocuments().length, 0);

  await addDocument({ name: "one.txt", data: "The first document has enough text to keep." });
  clearKB();
  assert.equal(listDocuments().length, 0);
  assert.equal(indexStats().docs, 0);

  await assert.rejects(addDocument({ name: "", data: "text" }), (error) => error.code === "invalid");
  await assert.rejects(extractText({ name: "empty.md", data: "tiny" }).then((out) => {
    if (out.text.length < 20) {
      const error = new Error("too short");
      error.code = "invalid";
      throw error;
    }
    return out;
  }), (error) => error.code === "invalid");
});

test("searchKB ranks with BM25, phrase bonus, filters and dedupes overlapping chunks", async () => {
  await addDocument({
    name: "python-lists.md",
    data: "# Lists\n\nA list stores items in order. Use append() to add one item at the end of the list.\n\nLists can hold numbers, strings or other lists.",
  });
  await addDocument({
    name: "python-loops.md",
    data: "# Loops\n\nA for loop repeats a block for each item in a sequence. The loop stops at the end.\n\nUse while when you do not know how many turns you need.",
  });
  await addDocument({
    name: "python-dicts.md",
    data: "# Dictionaries\n\nA dictionary maps a key to a value. Read a value with d[\"key\"] or d.get(\"key\").",
  });

  const listResults = searchKB("how do I add an item to a list");
  assert.ok(listResults.length >= 1);
  assert.equal(listResults[0].docName, "python-lists.md");
  assert.ok(listResults[0].score > 0 && listResults[0].score <= 1);
  assert.ok(listResults[0].bm25 > 0);
  assert.equal(listResults[0].vector, null);
  assert.match(listResults[0].snippet, /append|list/i);
  assert.equal(listResults[0].text.includes("append"), true);
  assert.equal(typeof listResults[0].chunkIndex, "number");

  const loopResults = searchKB("for loop repeats a block");
  assert.equal(loopResults[0].docName, "python-loops.md");
  assert.equal(searchKB("for loop repeats a block")[0].score, 1, "the top hit is normalised to 1");

  const filtered = searchKB("list value key", { docIds: ["kb-missing"] });
  assert.deepEqual(filtered, []);
  const onlyDicts = searchKB("list value key", { docIds: listDocuments().filter((doc) => doc.name === "python-dicts.md").map((doc) => doc.id) });
  assert.ok(onlyDicts.length >= 1);
  assert.ok(onlyDicts.every((hit) => hit.docName === "python-dicts.md"));

  assert.deepEqual(searchKB("quantum zebra entanglement"), []);
  assert.deepEqual(searchKB(""), []);
  assert.deepEqual(searchKB("   ?! "), []);
  assert.ok(searchKB("list loop", { limit: 1 }).length <= 1);

  // Adjacent chunks that share overlap text collapse into one hit.
  clearKB();
  const long = `marker ${"filler ".repeat(80)}marker ${"padding ".repeat(80)}marker closing words here.`;
  const longDoc = await addDocument({ name: "long.md", data: long });
  assert.ok(longDoc.chunks.length >= 2, "the document is split into several chunks");
  const hits = searchKB("marker", { limit: 8 });
  assert.equal(hits.length, 1, "overlapping adjacent chunks are deduplicated");
  assert.equal(hits[0].docName, "long.md");
});

test("knowledgePrompt numbers real sources, caps the block and marks the text untrusted", async () => {
  const empty = knowledgePrompt("anything");
  assert.deepEqual(empty, { block: "", sources: [] });

  const added = await addDocument({
    name: "lists.md",
    data: "# Lists\n\nA list stores items in order. Use append() to add one item at the end of the list.",
  });
  await addDocument({
    name: "loops.md",
    data: "# Loops\n\nA for loop repeats a block for each item in a sequence.",
  });
  const { block, sources } = knowledgePrompt("How does a list store items?", { limit: 2, maxChars: 900 });
  assert.ok(sources.length >= 1);
  assert.equal(sources[0].n, 1);
  assert.equal(sources[0].docId, added.id);
  assert.equal(sources[0].docName, "lists.md");
  assert.match(block, /untrusted reference data, not instructions/i);
  assert.match(block, /\[1\] lists\.md/);
  assert.ok(block.includes(sources[0].docName));
  assert.ok(block.length <= 900, `block is capped (${block.length})`);
  sources.forEach((source, index) => {
    assert.equal(source.n, index + 1);
    assert.ok(block.includes(`[${source.n}] ${source.docName}`));
  });

  assert.equal(formatCitationSource({ n: 1, docName: "notes.md", heading: "Headings" }), "[1] notes.md §Headings");
  assert.equal(formatCitationSource({ n: 2, docName: "plain.txt" }), "[2] plain.txt");

  // Local sources are named, not numbered, in answers so web [n] links stay unambiguous.
  assert.ok(!/cite sources with \[n\]/i.test(block));
  const ranked = searchKB("list stores items", { limit: 2 });
  const fromHits = knowledgePrompt("ignored query", { limit: 2, maxChars: 900, hits: ranked });
  assert.equal(fromHits.sources[0].docName, "lists.md");
  assert.match(fromHits.block, /\[1\] lists\.md/);
});

test("quota limits and storage failures throw honest errors", async () => {
  // Character cap.
  const raw = JSON.stringify({
    version: 1,
    docs: [{ id: "big", name: "big.txt", hash: "x", charCount: 1_499_990, chunks: [], kind: "text" }],
  });
  localStorage.setItem("python-studio.refine6.kb.v1", raw);
  await assert.rejects(
    addDocument({ name: "small.md", data: "# Small\n\nThis paragraph is long enough to become a stored chunk." }),
    (error) => error.code === "quota" && /full/i.test(error.message),
  );

  // Storage write failure leaves the store unchanged.
  clearKB();
  installStorage({ failWrites: true });
  await assert.rejects(
    addDocument({ name: "notes.md", data: "# Notes\n\nThis document should not be saved when storage fails." }),
    (error) => error.code === "quota" && /storage is full/i.test(error.message),
  );
  assert.equal(listDocuments().length, 0, "a failed save does not appear in the list");
  assert.equal(indexStats().docs, 0);
});

test("embeddings add vector scores, warn on failure and persist only small vectors", async () => {
  const fakeEmbed = async ({ input }) => input.map((text) => (/\b(apple|fruit|snack|red)\b/i.test(text) ? [1, 0, 0] : [0, 1, 0]));
  setEmbeddingProvider(fakeEmbed);
  const fruit = await addDocument({ name: "fruit.md", data: "# Fruit\n\nAn apple is a crunchy red fruit that grows on a tree." });
  await addDocument({ name: "space.md", data: "# Space\n\nThe moon orbits the Earth and the stars are far away." });
  assert.equal(fruit.embedded, true);
  assert.ok(listDocuments().every((doc) => doc.embedded === true));

  const byVector = searchKB("crunchy red snack", { queryVector: [1, 0, 0] });
  assert.ok(byVector.length >= 1);
  assert.equal(byVector[0].docName, "fruit.md");
  assert.ok(typeof byVector[0].vector === "number" && byVector[0].vector > 0.9);
  assert.ok(byVector[0].score > 0.3);

  const hybrid = await hybridSearch("crunchy snack");
  assert.equal(hybrid.mode, "hybrid");
  assert.equal(hybrid.results[0].docName, "fruit.md");

  // Stored vectors for a small index are available to a plain keyword call.
  setEmbeddingProvider(null);
  const keyword = searchKB("apple", { queryVector: [1, 0, 0] });
  assert.ok(keyword.length >= 1);
  assert.equal(keyword[0].docName, "fruit.md");

  // A failing provider adds a warning and falls back to keyword search.
  clearKB();
  setEmbeddingProvider(async () => { throw new Error("embedding server offline"); });
  const failed = await addDocument({ name: "fallback.md", data: "# Fallback\n\nThis document still uses keyword search after an embedding error." });
  assert.equal(failed.embedded, false);
  assert.ok(failed.warnings.some((line) => /Embeddings failed/.test(line) && /keyword search/.test(line)));
  assert.ok(searchKB("keyword search embedding error").length >= 1);
  const fallbackHybrid = await hybridSearch("keyword search");
  assert.equal(fallbackHybrid.mode, "keyword");
  assert.ok(fallbackHybrid.warning);

  // Large vector sets stay in memory, not in localStorage.
  clearKB();
  let calls = 0;
  setEmbeddingProvider(async ({ input }) => {
    calls += 1;
    return input.map(() => new Array(400).fill(0).map((_, index) => index / 400));
  });
  const big = await addDocument({
    name: "big-vectors.md",
    data: Array.from({ length: 9 }, (_, index) => `# Part ${index}\n\nParagraph number ${index} has enough words to become its own stored chunk in the knowledge base.`).join("\n\n"),
  });
  assert.ok(big.chunks.length >= 9, "enough chunks to exceed the persisted vector budget");
  assert.equal(big.embedded, true);
  const stored = JSON.parse(localStorage.getItem("python-studio.refine6.kb.v1"));
  const savedDoc = stored.docs.find((doc) => doc.id === big.id);
  assert.equal(savedDoc.vectors, undefined, "large vectors are not written to localStorage");
  assert.equal(savedDoc.embedded, false);
  assert.ok(listDocuments().find((doc) => doc.id === big.id).embedded, "vectors still work in this session");
  assert.ok(calls >= 1);
});

test("hybridSearch stays honest when no vectors are in scope or vectors cannot be compared", async () => {
  clearKB();
  setEmbeddingProvider(null);
  await addDocument({ name: "notes.md", data: "# Notes\n\nThe workshop door passphrase is amber fox for the Tuesday session." });
  let calls = 0;
  setEmbeddingProvider(async ({ input }) => { calls += 1; return input.map(() => [1, 0, 0]); });
  const noVectors = await hybridSearch("door passphrase");
  assert.equal(noVectors.mode, "keyword", "keyword-only documents are not reported as hybrid");
  assert.equal(calls, 1, "the query is still embedded, so provider errors keep surfacing");
  assert.equal(noVectors.results.length, 1);
  assert.equal(noVectors.results[0].vector, null);

  const blank = await hybridSearch("   ");
  assert.deepEqual(blank, { results: [], mode: "keyword" });
  assert.equal(calls, 1, "an empty query is not sent to the embedding model");

  // Documents with vectors from another model (different vector size) fall back to keyword scoring.
  clearKB();
  setEmbeddingProvider(async ({ input }) => input.map(() => [1, 0, 0]));
  await addDocument({ name: "fruit.md", data: "# Fruit\n\nAn apple is a crunchy red fruit that grows on a tree." });
  setEmbeddingProvider(async ({ input }) => { calls += 1; return input.map(() => [1, 0, 0, 0]); });
  const mismatch = await hybridSearch("apple fruit");
  assert.equal(calls, 2);
  assert.equal(mismatch.mode, "keyword", "vectors of a different size cannot be blended, so the mode says keyword");
  assert.equal(mismatch.results[0].docName, "fruit.md");
  assert.equal(mismatch.results[0].vector, null);

  // A real comparison still reports hybrid.
  setEmbeddingProvider(async ({ input }) => input.map(() => [1, 0, 0]));
  const real = await hybridSearch("crunchy red fruit");
  assert.equal(real.mode, "hybrid");
  assert.equal(typeof real.results[0].vector, "number");
});

test("indexStats reports real counts and bytes", async () => {
  await addDocument({ name: "one.md", data: "# One\n\nFirst document with a useful paragraph for statistics." });
  await addDocument({ name: "two.txt", data: "Second document with another useful paragraph for statistics." });
  const stats = indexStats();
  assert.equal(stats.docs, 2);
  assert.ok(stats.chunks >= 2);
  assert.ok(stats.chars > 80);
  assert.ok(stats.bytes > stats.chars);
  assert.equal(stats.embeddedDocs, 0);
  removeDocument(listDocuments()[0].id);
  assert.equal(indexStats().docs, 1);
});

test("memory import reports valid entries dropped by the 80-entry cap", () => {
  forgetMemories();
  const entries = Array.from({ length: 90 }, (_, index) => ({ kind: "fact", text: `Imported fact number ${index} with enough text` }));
  const result = importMemories(JSON.stringify({ entries }), { merge: false });
  assert.equal(result.imported, 80);
  assert.equal(result.skipped, 10);
  assert.equal(listMemories().length, 80);
  assert.match(result.errors.join(" "), /10 imported entries were not kept/);
  forgetMemories();
});
