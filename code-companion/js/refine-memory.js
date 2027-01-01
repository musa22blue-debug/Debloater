// Long-term memory for Refine Local 6. It stores a small, transparent set of
// preferences, facts, project notes and conversation summaries in this browser.
// Every entry can be inspected, corrected or forgotten by the learner.

const STORE_KEY = "python-studio.refine.memory.v2";
const MAX_ENTRIES = 80;
const STOP = new Set([
  "the", "and", "for", "with", "that", "this", "what", "when", "where", "which", "who", "how",
  "why", "are", "was", "were", "you", "your", "about", "from", "have", "has", "had", "does",
  "did", "can", "could", "should", "would", "will", "please", "tell", "give", "make", "use",
  "using", "used", "into", "onto", "than", "then", "them", "they", "there", "here", "just",
  "like", "want", "need", "know", "remember", "memory", "memories", "prefer", "preference",
  "preferences", "answer", "answers", "response", "responses", "thing", "things", "some", "any",
]);

let memoryStore = null;

function storage() {
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch { /* private mode */ }
  return null;
}

function blank() {
  return { version: 2, entries: [], updatedAt: null };
}

export function loadLongMemory() {
  if (memoryStore) return memoryStore;
  const store = storage();
  if (!store) { memoryStore = blank(); return memoryStore; }
  try {
    const raw = store.getItem(STORE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && Array.isArray(parsed.entries)) {
      memoryStore = {
        version: 2,
        entries: parsed.entries.filter((entry) => entry && typeof entry.text === "string").slice(-MAX_ENTRIES),
        updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : null,
      };
    } else {
      memoryStore = blank();
    }
  } catch {
    memoryStore = blank();
  }
  return memoryStore;
}

export function saveLongMemory(data = loadLongMemory()) {
  memoryStore = data;
  data.updatedAt = new Date().toISOString();
  const store = storage();
  if (store) {
    try { store.setItem(STORE_KEY, JSON.stringify(data)); } catch { /* storage full */ }
  }
  return data;
}

export function clearLongMemory() {
  memoryStore = blank();
  const store = storage();
  if (store) {
    try { store.removeItem(STORE_KEY); } catch { /* private mode */ }
  }
  return memoryStore;
}

export function allMemories() {
  return loadLongMemory().entries.slice().sort((a, b) => (b.importance - a.importance) || String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

function uid() {
  return `mem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function cleanText(value) {
  return String(value || "").replace(/\s+/g, " ").trim().replace(/^[,;:\-–—\s]+|[,;:\-–—\s]+$/g, "");
}

function sentenceCase(value) {
  const text = cleanText(value);
  if (!text) return "";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function tokens(value) {
  return String(value || "").toLowerCase().split(/[^a-z0-9+#.]+/).filter((word) => word.length > 1 && !STOP.has(word)).map(stem);
}

function stem(word) {
  return String(word || "").replace(/(?:ing|ed|ies|es|s)$/, (match) => (match === "ies" ? "y" : ""));
}

const SYNONYMS = {
  prefer: ["like", "want", "favorite", "favourite", "style"],
  answer: ["response", "reply", "explain", "explanation"],
  short: ["brief", "concise", "quick", "small"],
  example: ["examples", "sample", "samples"],
  code: ["program", "script", "python", "gdscript"],
  error: ["bug", "exception", "traceback", "crash"],
  project: ["app", "game", "assignment", "build"],
  editor: ["vscode", "vs", "pycharm", "ide", "tool"],
  name: ["called", "call"],
  learning: ["learn", "study", "studying", "beginner"],
  struggle: ["hard", "confused", "stuck", "difficult", "weak"],
};

function expand(words) {
  const out = new Set(words);
  for (const word of words) {
    for (const [key, list] of Object.entries(SYNONYMS)) {
      if (word === key || list.includes(word)) {
        out.add(key);
        for (const item of list) out.add(stem(item));
      }
    }
  }
  return out;
}

function similarity(a, b) {
  const A = new Set(tokens(a));
  const B = new Set(tokens(b));
  if (!A.size || !B.size) return 0;
  let overlap = 0;
  for (const word of A) if (B.has(word)) overlap += 1;
  return overlap / (A.size + B.size - overlap);
}

function importanceFor(kind, text) {
  let score = kind === "preference" ? 4 : kind === "project" ? 4 : kind === "fact" ? 3 : 2;
  if (/\b(?:always|never|important|remember|must|hate|love|prefer)\b/i.test(text)) score += 1;
  return Math.max(1, Math.min(5, score));
}

function tagsFor(kind, text) {
  const tags = new Set([kind]);
  const lower = String(text).toLowerCase();
  for (const [key, list] of Object.entries(SYNONYMS)) {
    if (lower.includes(key) || list.some((item) => lower.includes(item))) tags.add(key);
  }
  for (const word of tokens(text).slice(0, 5)) tags.add(word);
  return [...tags].slice(0, 10);
}

export function addMemory({ kind = "fact", text, importance = null, source = "chat" } = {}) {
  const value = sentenceCase(text);
  if (!value || value.length < 4) return null;
  const data = loadLongMemory();
  const now = new Date().toISOString();
  // Duplicate detection and correction: a near-identical entry is updated,
  // never duplicated. A correction replaces the old wording.
  let match = null;
  let best = 0;
  for (const entry of data.entries) {
    const score = similarity(entry.text, value);
    if (score > best) { best = score; match = entry; }
  }
  const correction = /^(?:actually|no[,\s]|correction|i changed|update)\b/i.test(value);
  if (match && (best >= 0.72 || (correction && best >= 0.3))) {
    match.text = value.length >= match.text.length || correction ? value : match.text;
    match.kind = kind || match.kind;
    match.importance = Math.max(match.importance, importance ?? importanceFor(kind, value));
    match.tags = [...new Set([...(match.tags || []), ...tagsFor(kind, value)])].slice(0, 12);
    match.updatedAt = now;
    match.source = source;
    saveLongMemory(data);
    return match;
  }
  const entry = {
    id: uid(),
    kind,
    text: value,
    importance: importance ?? importanceFor(kind, value),
    tags: tagsFor(kind, value),
    createdAt: now,
    updatedAt: now,
    hits: 0,
    lastUsed: null,
    source,
  };
  data.entries.push(entry);
  if (data.entries.length > MAX_ENTRIES) {
    data.entries.sort((a, b) => (b.importance - a.importance) || String(b.updatedAt).localeCompare(String(a.updatedAt)));
    data.entries = data.entries.slice(0, MAX_ENTRIES);
  }
  saveLongMemory(data);
  return entry;
}

export function forgetMemory(id) {
  const data = loadLongMemory();
  const before = data.entries.length;
  data.entries = data.entries.filter((entry) => entry.id !== id);
  if (data.entries.length !== before) saveLongMemory(data);
  return data.entries.length !== before;
}

export function updateMemory(id, text) {
  const data = loadLongMemory();
  const entry = data.entries.find((item) => item.id === id);
  if (!entry) return null;
  const value = sentenceCase(text);
  if (!value) return null;
  entry.text = value;
  entry.tags = tagsFor(entry.kind, value);
  entry.updatedAt = new Date().toISOString();
  saveLongMemory(data);
  return entry;
}

function extractFromPrompt(prompt) {
  const raw = cleanText(prompt);
  const found = [];
  if (!raw) return found;
  const lower = raw.toLowerCase();
  // Split compound statements so "My name is Mia and I prefer short answers"
  // becomes two clean memories.
  const parts = raw.split(/\s+(?:and|but|also|plus)\s+(?=(?:i|my|we|our|please|use|don't|do not)\b)/i).map(cleanText).filter(Boolean);
  for (const part of parts) {
    const p = part.toLowerCase();
    if (/\b(?:i prefer|i like|i want|i love|i hate|please (?:use|keep|give|explain)|always (?:use|give|show)|don't (?:use|give)|do not (?:use|give)|keep (?:answers?|it|replies?|explanations?))\b/.test(p)) {
      found.push({ kind: "preference", text: part });
      continue;
    }
    if (/\bmy name is\b|\bcall me\b|\bi am (?:learning|new to|a beginner|a student|using|working)\b|\bi(?:'m| am) (?:learning|new to|using|working on)\b|\bi use\b|\bi (?:struggle|am stuck|find .* (?:hard|difficult))\b/.test(p)) {
      const project = /\b(?:working on|building|making|my project|our project|my app|my game|my script)\b/.test(p);
      found.push({ kind: project ? "project" : "fact", text: part });
      continue;
    }
    if (/\b(?:my|our) (?:project|app|game|script|assignment)\b|\bi(?:'m| am) (?:building|making|creating|working on)\b/.test(p)) {
      found.push({ kind: "project", text: part });
      continue;
    }
    if (/\bremember (?:that|this)?\b/.test(p)) {
      const text = part.replace(/^.*?\bremember (?:that|this)?\s*/i, "");
      if (text.length >= 4) found.push({ kind: "fact", text });
    }
  }
  return found;
}

export function rememberFromTurn({ prompt = "", answer = "", context = {} } = {}) {
  const added = [];
  for (const item of extractFromPrompt(prompt)) {
    const entry = addMemory({ kind: item.kind, text: item.text, source: "chat" });
    if (entry) added.push(entry);
  }
  // A lesson context is useful project memory only when the learner asks to
  // remember it; otherwise it stays in the short-term context packet.
  if (context.lesson?.title && /\bremember (?:this|that) lesson\b/i.test(prompt)) {
    const entry = addMemory({ kind: "project", text: `Currently studying ${context.lesson.title} (${context.lesson.id})`, source: "lesson" });
    if (entry) added.push(entry);
  }
  return added;
}

export function retrieveMemories(query, limit = 4) {
  const data = loadLongMemory();
  const qTokens = expand(tokens(query));
  if (!qTokens.size) {
    return allMemories().slice(0, limit).map((entry) => ({ ...entry, score: entry.importance / 5 }));
  }
  const now = Date.now();
  const scored = data.entries.map((entry) => {
    const eTokens = expand(tokens(`${entry.text} ${(entry.tags || []).join(" ")}`));
    let overlap = 0;
    for (const word of qTokens) if (eTokens.has(word)) overlap += 1;
    const coverage = overlap / Math.max(1, qTokens.size);
    const precision = overlap / Math.max(1, eTokens.size);
    const ageDays = entry.updatedAt ? Math.max(0, (now - Date.parse(entry.updatedAt)) / 86400000) : 30;
    const recency = Math.max(0, 1 - ageDays / 60);
    const score = coverage * 0.55 + precision * 0.15 + (entry.importance / 5) * 0.2 + recency * 0.1;
    return { ...entry, score: Math.round(score * 1000) / 1000 };
  }).filter((entry) => entry.score > 0.12).sort((a, b) => b.score - a.score).slice(0, limit);
  for (const entry of scored) {
    const live = data.entries.find((item) => item.id === entry.id);
    if (live) { live.hits = (live.hits || 0) + 1; live.lastUsed = new Date().toISOString(); }
  }
  if (scored.length) saveLongMemory(data);
  return scored;
}

export function memoryPromptBlock(query, limit = 4) {
  const items = retrieveMemories(query, limit);
  if (!items.length) return "";
  return `Long-term memory (relevant, learner-controlled):\n${items.map((item) => `- [${item.kind}] ${item.text}`).join("\n")}`;
}

export function summarizeConversation(messages = []) {
  const list = (Array.isArray(messages) ? messages : []).filter((message) => message && message.content);
  const asks = list.filter((message) => message.role === "user").map((message) => cleanText(message.content));
  const prefs = [];
  for (const ask of asks) for (const item of extractFromPrompt(ask)) prefs.push(item);
  const recent = asks.slice(-4).map((ask) => ask.slice(0, 90));
  const summary = recent.length ? `Conversation about: ${recent.join(" · ")}` : "";
  return { summary, asks: asks.length, preferences: prefs, recent };
}

export function rememberConversation(messages = []) {
  const info = summarizeConversation(messages);
  if (!info.summary) return null;
  return addMemory({ kind: "conversation", text: info.summary, importance: 2, source: "summary" });
}

export function memorySummary() {
  const entries = loadLongMemory().entries;
  const byKind = { preference: 0, fact: 0, project: 0, conversation: 0 };
  for (const entry of entries) byKind[entry.kind] = (byKind[entry.kind] || 0) + 1;
  return { total: entries.length, byKind, updatedAt: loadLongMemory().updatedAt };
}

export function memoryStatementAnswer(query) {
  const raw = String(query || "").trim();
  if (!raw || /\?\s*$/.test(raw)) return null;
  const items = extractFromPrompt(raw);
  if (!items.length) return null;
  return {
    text: `Saved to long-term memory on this device:\n\n${items.map((item) => `• **${item.kind}** — ${item.text}`).join("\n")}\n\nI will use it when it is relevant. Open **Refine settings → Long-term memory** to correct or forget any item.`,
    mode: "memory",
    local: true,
    links: [],
  };
}

export function memoryAnswer(query) {
  const lower = String(query || "").toLowerCase();
  if (!/\b(?:what do you (?:know|remember)|do you remember|my preferences?|about me|my memory|remember about me|what have i told you)\b/.test(lower)) return null;
  const entries = allMemories();
  if (!entries.length) {
    return {
      text: "I do not have any long-term memories yet. Tell me a preference (for example “I prefer short answers with examples”) or a project fact, and I will remember it on this device. You can see and forget every memory in Refine settings.",
      mode: "memory",
      local: true,
    };
  }
  const relevant = retrieveMemories(query, 6);
  const list = (relevant.length ? relevant : entries.slice(0, 6));
  const grouped = { preference: "Preferences", fact: "Facts", project: "Projects", conversation: "Conversations" };
  const sections = [];
  for (const kind of ["preference", "fact", "project", "conversation"]) {
    const rows = list.filter((entry) => entry.kind === kind);
    if (rows.length) sections.push(`**${grouped[kind]}**\n${rows.map((entry) => `• ${entry.text}`).join("\n")}`);
  }
  return {
    text: `Here is what I remember on this device:\n\n${sections.join("\n\n")}\n\nOpen **Refine settings → Long-term memory** to correct or forget any item.`,
    mode: "memory",
    local: true,
    links: [],
  };
}
