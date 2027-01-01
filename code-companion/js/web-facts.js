// Optional online facts for a question the local course model cannot answer.
// This module never runs during a local answer. The panel calls it only after
// a "could not match" guide, and only when the learner leaves Web look-up on.
// It sends the cleaned subject, never the chat or the learner's code.

export const WEB_FACT_TIMEOUT = 5000;

function clipSummary(value, max = 850) {
  const text = String(value || "").replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1).replace(/\s+\S*$/, "").trimEnd();
  return `${cut || text.slice(0, max - 1)}…`;
}

function titleCase(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  return text[0].toUpperCase() + text.slice(1);
}

/**
 * Turn a question into a short subject. "What does the word obfuscate mean?"
 * becomes "obfuscate"; "Who was Ada Lovelace?" becomes "Ada Lovelace".
 */
export function cleanLookupQuery(prompt) {
  let value = String(prompt || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!value) return "";
  const patterns = [
    /^what\s+does\s+the\s+word\s+["'“”]?(.+?)["'“”]?\s+mean\??$/i,
    /^what\s+does\s+["'“”]?(.+?)["'“”]?\s+mean\??$/i,
    /^what\s+(?:is|are|was|were)\s+(?:a|an|the)?\s*(.+)$/i,
    /^who\s+(?:is|are|was|were)\s+(.+)$/i,
    /^where\s+(?:is|are|was|were)\s+(.+)$/i,
    /^when\s+(?:is|was|did)\s+(.+)$/i,
    /^which\s+(.+)$/i,
    /^how\s+does\s+(.+?)(?:\s+work)?$/i,
    /^tell me about\s+(.+)$/i,
    /^explain\s+(.+)$/i,
    /^define\s+(.+)$/i,
    /^meaning\s+of\s+(.+)$/i,
  ];
  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (match) {
      value = match[1];
      break;
    }
  }
  value = value.replace(/[?.!]+$/g, "").replace(/^["'“”]+|["'“”]+$/g, "").trim();
  return value.slice(0, 120).trim();
}

/** A code block and a personal detail never leave this computer. */
export function canLookUpOnline(prompt) {
  const text = String(prompt || "");
  if (text.length > 300) return false;
  if (/```|(^|\n)\s*(?:def|class|import|from|for|while|if|print\()/m.test(text)) return false;
  if (/\b(?:my|our)\s+(?:name|email|phone|address|password|api key)\b|\b(?:password|api key)\b/i.test(text)) return false;
  return true;
}

/** Only a general who/what/where question may leave this computer. */
export function isLookupQuestion(prompt) {
  return /^(?:can|could|would)\s+you\s+(?:please\s+)?(?:tell me about|explain|define)\b|^(?:what|who|where|when|which|tell me about|explain|define|meaning of|how does)\b/i
    .test(String(prompt || "").trim());
}

export function dictionaryUrl(word) {
  return `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(String(word || "").toLowerCase())}`;
}

export function wikiSearchUrl(query) {
  return `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=1&format=json&origin=*`;
}

export function wikiExtractUrl(title) {
  return `https://en.wikipedia.org/w/api.php?action=query&prop=extracts|info&inprop=url&explaintext=1&exintro=1&redirects=1&format=json&formatversion=2&origin=*&titles=${encodeURIComponent(title)}`;
}

/** Read the first good definition from dictionaryapi.dev. */
export function parseDictionary(data, word = "") {
  if (!Array.isArray(data)) return null;
  const entry = data.find((item) => item && Array.isArray(item.meanings) && item.meanings.length);
  if (!entry) return null;
  const meaning = entry.meanings.find((item) => Array.isArray(item.definitions) && item.definitions.some((def) => def?.definition));
  const definitions = (meaning?.definitions || []).filter((item) => item?.definition).slice(0, 2);
  const definition = definitions[0];
  if (!definition) return null;
  const part = meaning.partOfSpeech ? `(${meaning.partOfSpeech}) ` : "";
  // A common word can have more than one sense. Show the first two, so a
  // learner sees the everyday meaning too, not only an archaic one.
  const senses = definitions.length > 1
    ? definitions.map((item, index) => `${index + 1}. ${item.definition}`).join("\n")
    : definition.definition;
  let summary = `${part}${senses}`.trim();
  if (definition.example) summary += `\n\nExample: “${definition.example}”`;
  const title = titleCase(entry.word || word);
  return {
    title,
    summary: clipSummary(summary, 650),
    url: `https://en.wiktionary.org/wiki/${encodeURIComponent(entry.word || word)}`,
    source: "Dictionary",
  };
}

export function parseWikiSearch(data) {
  const result = data?.query?.search?.[0];
  return result && !result.missing ? String(result.title || "").trim() : "";
}

export function parseWikiExtract(data) {
  const pages = data?.query?.pages;
  const list = Array.isArray(pages) ? pages : Object.values(pages || {});
  const page = list.find((item) => item && !item.missing && item.extract && item.title);
  if (!page) return null;
  return {
    title: String(page.title),
    summary: clipSummary(page.extract, 900),
    url: page.fullurl || `https://en.wikipedia.org/wiki/${encodeURIComponent(String(page.title).replace(/ /g, "_"))}`,
    source: "Wikipedia",
  };
}

async function fetchJson(fetchImpl, url, deadline) {
  const remaining = deadline - Date.now();
  if (remaining <= 0) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), remaining);
  try {
    const response = await fetchImpl(url, { signal: controller.signal, headers: { Accept: "application/json" } });
    if (!response?.ok) return null;
    return await response.json();
  } catch (err) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Look up one general subject. A single word asks the dictionary first, then
 * Wikipedia. A name or a phrase goes straight to Wikipedia. Any failure returns
 * null, so the caller keeps the honest local guide answer.
 */
export async function lookupWebFact(prompt, { fetchImpl = globalThis.fetch, timeoutMs = WEB_FACT_TIMEOUT } = {}) {
  if (typeof fetchImpl !== "function" || !isLookupQuestion(prompt) || !canLookUpOnline(prompt)) return null;
  const query = cleanLookupQuery(prompt);
  if (!query) return null;
  // One deadline covers the whole lookup, not one timeout per request. An
  // offline machine then waits a few seconds, not three times the timeout.
  const deadline = Date.now() + timeoutMs;
  const word = /^[a-z][a-z'-]{2,}$/i.test(query) ? query : "";
  if (word) {
    const data = await fetchJson(fetchImpl, dictionaryUrl(word), deadline);
    const found = parseDictionary(data, word);
    if (found) return found;
  }
  const search = await fetchJson(fetchImpl, wikiSearchUrl(query), deadline);
  const title = parseWikiSearch(search);
  if (!title) return null;
  const extract = await fetchJson(fetchImpl, wikiExtractUrl(title), deadline);
  return parseWikiExtract(extract);
}
