// Pure helpers for Refine AI. Kept separate from the panel so they are easy
// to test and cannot touch the DOM by accident.
import { LESSONS } from "./data/lessons/index.js";
import { GODOT_LESSONS } from "./data/godot.js";
import { HOMEWORK } from "./data/homework.js";
import { generateCode } from "./refine-code.js";

export function estimateTokens(text) {
  const value = String(text || "");
  if (!value) return 0;
  return Math.max(1, Math.ceil(value.length / 4));
}

/** Trim one piece of context to a fixed number of characters, on a word edge. */
export function clipText(text, max = 160) {
  const value = String(text || "").replace(/\s+/g, " ").trim();
  if (!value || value.length <= max) return value;
  const limit = Math.max(1, max - 1);
  const cut = value.slice(0, limit).replace(/\s+\S*$/, "").trimEnd();
  return `${cut || value.slice(0, limit)}…`;
}

/** A small, stable site index. Built once, not on every message. */
let libraryCache = null;
export function siteLibrary() {
  if (libraryCache) return libraryCache;
  const entries = [];
  for (const lesson of LESSONS) {
    entries.push({
      kind: "lesson",
      id: lesson.id,
      title: lesson.title,
      href: `#/lesson/${lesson.id}`,
      text: `${lesson.title} ${lesson.blurb} ${lesson.outcome} ${(lesson.objectives || []).join(" ")} ${(lesson.terms || []).map((term) => `${term.term} ${term.def}`).join(" ")}`.toLowerCase(),
    });
  }
  for (const lesson of GODOT_LESSONS) {
    entries.push({
      kind: "godot",
      id: lesson.id,
      title: lesson.title,
      href: `#/lesson/${lesson.id}`,
      text: `${lesson.title} ${lesson.blurb} ${lesson.outcome} ${(lesson.objectives || []).join(" ")} ${(lesson.terms || []).map((term) => `${term.term} ${term.def}`).join(" ")}`.toLowerCase(),
    });
  }
  for (const item of HOMEWORK) {
    entries.push({
      kind: "homework",
      id: item.id,
      title: item.title,
      href: `#/homework/${item.id}`,
      text: `${item.title} ${item.brief} ${(item.requirements || []).join(" ")}`.toLowerCase(),
    });
  }
  libraryCache = entries;
  return entries;
}

/** Ranked site search. This is the same index the AI uses to ground answers. */
export function searchLibrary(query, limit = 6) {
  const words = String(query || "").toLowerCase().split(/[^a-z0-9+#.]+/).filter((word) => word.length > 2);
  if (!words.length) return [];
  return siteLibrary()
    .map((entry) => {
      const title = entry.title.toLowerCase();
      let score = 0;
      for (const word of words) {
        if (title.includes(word)) score += 4;
        if (entry.text.includes(word)) score += 2;
      }
      if (title.includes(words.join(" "))) score += 5;
      return { ...entry, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, Math.min(12, limit)));
}

/**
 * The usage fixer for history. Keep the newest turns in a small budget and
 * remember the last older questions in one short line. A long chat then costs
 * a small, fixed amount on every turn instead of resending the transcript.
 * The memory line is reserved inside the same budget.
 */
export function condenseHistory(history, budget = 180, maxMessages = 4) {
  const source = (Array.isArray(history) ? history : []).filter((item) => item && item.content);
  const kept = [];
  let used = 0;
  let firstKept = source.length;
  const room = Math.max(1, budget - 48);
  for (let index = source.length - 1; index >= 0; index -= 1) {
    let item = source[index];
    if (kept.length && kept[0].role === item.role && kept[0].content === item.content) continue;
    let cost = estimateTokens(item.content);
    if (kept.length && (used + cost > room || kept.length >= maxMessages)) break;
    // The newest turn also has a cap. One long answer must not blow the
    // budget for every later question in the chat.
    if (!kept.length && cost > room) {
      item = { ...item, content: clipText(item.content, Math.max(24, room * 4)) };
      cost = estimateTokens(item.content);
    }
    kept.unshift(item);
    used += cost;
    firstKept = index;
  }
  const older = source.slice(0, firstKept).filter((item) => item.role === "user");
  const memory = older.slice(-2).map((item) => clipText(item.content, 60)).join(" · ");
  return { messages: kept, memory };
}

/**
 * Build one chat request. The stable instructions stay first and identical, so
 * OpenRouter can reuse a cached prefix. The page, memory and history follow.
 * `session_id` is an OpenRouter feature, so only its endpoint gets it.
 */
export function emptyUsage() {
  return { prompt: 0, completion: 0, total: 0, cached: 0, cacheWrite: 0, reasoning: 0, cost: null };
}

/** Normalise the usage block that OpenAI-compatible servers return. */
export function readUsage(data) {
  const usage = data && typeof data === "object" && data.usage ? data.usage : {};
  const num = (value) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 0);
  const prompt = num(usage.prompt_tokens);
  const completion = num(usage.completion_tokens);
  const costValue = usage.cost;
  const cost = costValue === null || costValue === undefined || !Number.isFinite(Number(costValue)) ? null : Number(costValue);
  return {
    prompt,
    completion,
    total: num(usage.total_tokens) || prompt + completion,
    cached: num(usage.prompt_tokens_details?.cached_tokens),
    cacheWrite: num(usage.prompt_tokens_details?.cache_write_tokens),
    reasoning: num(usage.completion_tokens_details?.reasoning_tokens),
    cost,
  };
}

/** Add two usage blocks, including both attempts after a retry. */
export function addUsage(left, right) {
  const a = left || emptyUsage();
  const b = right || emptyUsage();
  const cost = a.cost === null && b.cost === null ? null : (a.cost || 0) + (b.cost || 0);
  return {
    prompt: a.prompt + b.prompt,
    completion: a.completion + b.completion,
    total: a.total + b.total,
    cached: a.cached + b.cached,
    cacheWrite: a.cacheWrite + b.cacheWrite,
    reasoning: a.reasoning + b.reasoning,
    cost,
  };
}

/** A short dollar value for one answer. Empty when the cost is unknown. */
export function formatCost(value) {
  if (value === null || value === undefined) return "";
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return "";
  if (n === 0) return "$0";
  if (n < 0.00001) return "<$0.00001";
  const fixed = n < 0.1 ? n.toFixed(5) : n < 1 ? n.toFixed(3) : n.toFixed(2);
  return `$${fixed.replace(/0+$/, "").replace(/\.$/, "")}`;
}

export function buildChatRequest({
  model, system, context = "", memory = "", past = "", style = "", history = [],
  content, maxTokens = 240, thinking = false, sessionId = "", endpoint = "",
} = {}) {
  let openRouter = false;
  try { openRouter = new URL(String(endpoint)).hostname === "openrouter.ai"; } catch (err) { /* not a URL */ }
  const body = {
    model,
    messages: [
      { role: "system", content: system },
      { role: "system", content: [context, past ? `From earlier chats: ${past}` : "", memory ? `Earlier asks: ${memory}` : "", style].filter(Boolean).join("\n\n") },
      ...(Array.isArray(history) ? history : []),
      { role: "user", content },
    ],
    max_tokens: maxTokens,
    temperature: thinking ? 0.3 : 0.4,
  };
  // OpenRouter always returns cost and cache details in its usage object.
  // The old usage.include flag is deprecated and has no effect.
  if (openRouter && sessionId) body.session_id = sessionId;
  return body;
}

export function contextBudget({ thinking = false } = {}) {
  return thinking ? 260 : 180;
}

/** Short questions stay short. Code, plans and quizzes get more room. */
export function answerBudget({ thinking = false, prompt = "" } = {}) {
  const heavy = /(code|script|review|debug|bug|error|traceback|function|class|project|game|godot|plan|quiz)/i.test(String(prompt));
  if (thinking) return heavy ? 720 : 560;
  return heavy ? 600 : 240;
}

/**
 * Local-first routing: when a cloud model is connected, clear course answers
 * run on this device for $0 instead of spending API tokens. Unknown or general
 * questions still go to the connected model.
 */
export function shouldAnswerLocally({ localFirst = false, hasImage = false, mode = "", prompt = "", local = false } = {}) {
  if (!localFirst || hasImage) return false;
  if (String(prompt || "").length > 500) return false;
  if (mode === "guide") return false;
  if (local) return true;
  return ["definition", "howto", "compare", "example", "topic", "lesson", "homework", "error", "mixed", "quiz"].includes(mode);
}

/** Name the local server family from its endpoint, for labels and help text. */
export function localServerKind(endpoint) {
  try {
    const url = new URL(String(endpoint || ""));
    if (!isLocalEndpoint(endpoint)) return "";
    if (url.port === "8080" || /llama/i.test(url.hostname)) return "llama.cpp";
    if (url.port === "1234") return "lmstudio";
    return "local";
  } catch {
    return "";
  }
}

/**
 * Automatic routing for Refine. Simple, grounded course questions stay on
 * Refine Local 6. Harder questions, images and anything Local 5 cannot ground
 * go to the connected model (llama.cpp, LM Studio or a cloud API).
 * Pure and deterministic so the browser and the tests share one rule.
 */
export function routeRefineRequest({
  endpoint = "", model = "", key = "", hasImage = false, prompt = "", candidate = null,
  autoRoute = true, localFirst = true, code = "", thinking = false,
} = {}) {
  const ready = Boolean(String(endpoint || "").trim() && String(model || "").trim() && (String(key || "").trim() || isLocalEndpoint(endpoint)));
  if (!ready) return { target: "local", reason: "no-model" };
  if (hasImage) return { target: "model", reason: "image" };
  const local = isLocalEndpoint(endpoint);
  const mode = candidate?.mode || "";
  const text = String(prompt || "").trim();
  const codeLines = String(code || "").split(/\r?\n/).filter((line) => line.trim()).length;
  const grounded = Boolean(candidate) && mode !== "guide" && mode !== "clarify";
  const hard = text.length > 420
    || codeLines > 24
    || /\b(?:essay|story|poem|translate|summari[sz]e (?:this|the) (?:article|document)|brainstorm|design a|architecture|refactor|optimise|optimize|explain why|prove|compare .* and .* in depth|step[- ]by[- ]step guide)\b/i.test(text)
    || (thinking && text.length > 160);
  if (local) {
    // A local model is optional and private. Auto mode keeps easy questions on
    // Local 5 and sends only the harder ones to the local model.
    if (autoRoute) {
      if (grounded && !hard) return { target: "local", reason: "simple" };
      return { target: "model", reason: grounded ? "hard" : "needs-model" };
    }
    if (localFirst && grounded && !hard) return { target: "local", reason: "local-first" };
    return { target: "model", reason: "model-mode" };
  }
  // Cloud endpoints keep the existing local-first switch.
  if (localFirst && grounded && shouldAnswerLocally({ localFirst: true, hasImage: false, mode, prompt: text, local: candidate?.local === true })) {
    return { target: "local", reason: "local-first" };
  }
  return { target: "model", reason: "cloud" };
}

/** Remove a common opener and extra blank lines before an answer is shown. */
export function tidyAnswer(value) {
  return String(value || "")
    .replace(/^(sure|certainly|of course)[!,.]?\s*/i, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const ANSWER_CACHE_TTL = 6 * 60 * 60 * 1000;

/**
 * Read the cache with its expiry enforced now, not only at boot. A tab can
 * stay open for hours; a stale answer must not be served after six hours.
 * The returned list is already pruned and ready to save.
 */
export function pickCachedAnswer(cache, key, now = Date.now(), ttl = ANSWER_CACHE_TTL) {
  const live = (Array.isArray(cache) ? cache : []).filter((entry) => entry
    && typeof entry.key === "string"
    && typeof entry.text === "string"
    && Number(entry.at) > now - ttl);
  return {
    answer: live.find((entry) => entry.key === key) || null,
    cache: live,
  };
}

/**
 * A stable key for a repeated ask. A cache hit sends no tokens, so the same
 * question on the same page and model costs nothing the second time.
 */
export function answerCacheKey({ prompt = "", page = "", track = "python", model = "", thinking = false, context = "" } = {}) {
  const text = `v3|${String(prompt).toLowerCase().replace(/\s+/g, " ").trim()}|${page}|${track}|${model}|${thinking ? "think" : "quick"}|${context}`;
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) hash = ((hash * 33) ^ text.charCodeAt(index)) >>> 0;
  return `${hash.toString(36)}-${text.length.toString(36)}`;
}

// Words the course may not define yet. Site terms win when both exist.
const EXTRA_TERMS = [
  ["variable", "A variable is a name that points to a value. `age = 12` creates it, and `age` reads the value later."],
  ["integer", "An integer is a whole number with no decimal point, such as `3` or `-12`."],
  ["float", "A float is a number with a decimal point, such as `3.5`. `0.1 + 0.2` shows a long decimal because of how computers store floats."],
  ["string", "A string is text in quotes, such as `\"Ada\"`. You can join, slice and search it."],
  ["boolean", "A boolean is either `True` or `False`. A condition makes one, and `if` uses it to choose a path."],
  ["list", "A list is an ordered, changeable collection, written `[1, 2, 3]`. Use `append()` to add an item and `[0]` to read the first."],
  ["dictionary", "A dictionary maps keys to values, written `{\"name\": \"Ada\"}`. Read a value with `d[\"name\"]` or `d.get(\"name\")`."],
  ["tuple", "A tuple is an ordered collection that cannot change, written `(x, y)`. It fits a fixed group of values."],
  ["set", "A set holds unique values with no order, written `{1, 2, 3}`. It is the fast way to remove duplicates."],
  ["function", "A function is a named block that takes inputs and can return a value. Define it with `def name(...):` and call it by name."],
  ["parameter", "A parameter is the name a function uses for an input. The value you pass when you call it is the argument."],
  ["argument", "An argument is a value you pass into a function call. It fills one of the function's parameters."],
  ["return", "`return` sends a value back from a function and ends the call. A function without it returns `None`."],
  ["loop", "A loop repeats a block. `for` walks a sequence; `while` repeats while its condition stays true."],
  ["condition", "A condition is an expression that is true or false, such as `score >= 50`. `if` uses it to pick a branch."],
  ["exception", "An exception reports an error. Catch one with `try` and `except`, then handle it or add context."],
  ["module", "A module is a Python file you can import, such as `math`. Write `import math`, then `math.sqrt(9)`."],
  ["package", "A package is a group of modules. Install one with `pip`, then import it by name."],
  ["import", "`import` loads a module so you can use its names. `from math import sqrt` brings one name in directly."],
  ["class", "A class is a blueprint for objects. It groups data and the methods that work on that data."],
  ["object", "An object is one value made from a class. It has its own data and can call the class methods."],
  ["method", "A method is a function attached to an object or a class. It reads the object through `self`."],
  ["recursion", "Recursion is a function that calls itself on a smaller problem, with a base case that stops it."],
  ["algorithm", "An algorithm is a clear set of steps that solves a problem, such as a search or a sort."],
  ["syntax", "Syntax is the grammar of Python. A syntax error means Python could not parse the line."],
  ["debug", "Debugging means finding the cause of a wrong result. Print the values, shrink the example, then test one change."],
  ["API", "An API is a defined way for one program to ask another for data or an action. It often speaks JSON over HTTP."],
  ["JSON", "JSON is a text format for data: objects with keys and arrays of values. Python reads it with the `json` module."],
  ["Git", "Git records versions of your files. A commit is a saved snapshot, and a branch is a separate line of work."],
  ["terminal", "A terminal is a text window where you run commands, such as `python script.py` or `pip install requests`."],
  ["IDE", "An IDE is an editor with tools built in: a runner, a debugger and a file tree. Code Companion is a small learning IDE."],
  ["index", "An index is a position in a sequence. Python starts at `0`, so the last item of `items` is `items[-1]`."],
  ["slice", "A slice copies part of a sequence. `items[1:4]` takes indexes 1, 2 and 3; the end is excluded."],
  ["comment", "A comment starts with `#`. Python ignores it; it is there for the next reader."],
  ["key", "A key is the name a dictionary uses to find a value. Keys are unique and hashable, such as strings or numbers."],
  ["value", "A value is the data itself: a number, string, list or object. A variable or key points to it."],
  ["operator", "An operator combines values, such as `+`, `*`, `==` or `and`. `==` compares; `=` assigns."],
  ["scope", "Scope decides where a name is visible. A name made inside a function is local; a name outside is global."],
  ["library", "A library is reusable code you import. The standard library ships with Python; others come from `pip`."],
  ["interpreter", "The Python interpreter reads and runs your code. CPython is the standard implementation."],
  ["compiler", "A compiler translates a whole program before it runs. Python compiles to bytecode first, then the interpreter runs it."],
  ["bug", "A bug is a mistake in code that gives a wrong result or an error. Reproduce it small, then fix one cause."],
  ["code", "Code is the text of a program. Python code lives in `.py` files and runs in the interpreter."],
  ["script", "A script is a small program that runs from top to bottom. Start one with `python name.py`."],
  ["program", "A program is a set of instructions that does a job. A small script is a program too."],
  ["print", "`print()` shows a value in the output. It does not change the value or save it."],
  ["input", "`input()` pauses and reads text from the person using the program. The result is always a string."],
  ["file", "A file stores text or data on disk. Python reads it with `open()` or `Path.read_text()` and writes it with `write_text()`."],
  ["calculator", "A calculator takes numbers and an operator, does one sum, and returns the result. A program can do the same with a function and a few `if` checks."],
  ["password", "A strong password is long and random. Use Python's `secrets` module, not `random`, when you make one in code."],
];

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

let termCache = null;

/** Every lesson term, once, plus a fallback dictionary of common words. */
function allTerms() {
  if (termCache) return termCache;
  const seen = new Map();
  const add = (term, def, lesson = null) => {
    const key = String(term || "").trim().toLowerCase();
    if (key.length < 2 || seen.has(key)) return;
    seen.set(key, { term: String(term).trim(), def, lesson });
  };
  for (const lesson of LESSONS) for (const term of lesson.terms || []) add(term.term, term.def, lesson);
  for (const lesson of GODOT_LESSONS) for (const term of lesson.terms || []) add(term.term, term.def, lesson);
  for (const [term, def] of EXTRA_TERMS) add(term, def);
  termCache = Array.from(seen.values());
  return termCache;
}

/** Find the exact concept a definition question asks about. */
export function lookupTerm(prompt) {
  const lower = String(prompt || "").toLowerCase();
  if (!/\b(what is|what's|what are|what does|what do|define|meaning|explain|tell me about|how does|how do)\b/.test(lower)) return null;
  // "What does this code do?" is a request about the editor, not a definition.
  if (/\b(?:this|that|my|the) (?:code|script|program)\b/.test(lower)) return null;
  let best = null;
  for (const entry of allTerms()) {
    const base = escapeRegExp(entry.term.toLowerCase());
    // Dictionary -> dictionaries, list -> lists, class -> classes.
    const plural = base.endsWith("y") ? `${base.slice(0, -1)}(?:y|ies)` : `${base}(?:s|es)?`;
    if (!new RegExp(`\\b${plural}\\b`, "i").test(lower)) continue;
    if (!best || entry.term.length > best.term.length) best = entry;
  }
  return best;
}

/** A short follow-up such as "why?" or "example", not a new question. */
export function isFollowUpQuestion(prompt) {
  return /^(?:more|more please|tell me more|why|example|give me an example|an example|simpler|in simple terms|again)[?.!]*$/i.test(String(prompt || "").trim());
}

/** A server on this machine or the local network usually needs no key. */
export function isLocalEndpoint(endpoint) {
  try {
    const host = new URL(String(endpoint || "")).hostname.toLowerCase();
    if (!host) return false;
    if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]") return true;
    if (host.endsWith(".local")) return true;
    return /^(10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(host);
  } catch (err) {
    return false;
  }
}

const BOUNDARY = /\b(hack|phish|malware|exploit|bomb|weapon|poison|kill myself|suicide|self harm|child porn|explicit sex|steal (?:a )?(?:password|card)|bypass (?:a )?(?:login|paywall)|credit card dump)\b/i;

/** A short, non-judgemental boundary. No lecture, no links. */
export function safetyReply(prompt) {
  const text = String(prompt || "");
  if (!BOUNDARY.test(text)) return "";
  if (/kill myself|suicide|self harm/i.test(text)) {
    return "I cannot help with harm. If you are in danger, contact a local emergency service or a trusted person now. You matter more than this course. I can stay with Python or study questions when you are ready.";
  }
  return "I cannot help with harm, hacking, weapons or private data. I can help with safe Python, Godot, study plans and debugging your own code. Ask me one of those instead.";
}

/** One checked script generator for all local callers. */
export function scriptTemplate(prompt) {
  return generateCode(prompt);
}

export function godotScriptRequest(lower) {
  return /gdscript|godot script|player movement|characterbody/.test(lower);
}

function roundResult(value) {
  return Number.isInteger(value) ? value : Math.round(value * 10000) / 10000;
}

/** Safe, local arithmetic and small everyday sums. Only digits and operators
 * reach the evaluator. */
export function safeMath(prompt) {
  const raw = String(prompt || "")
    .toLowerCase()
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/^(what is|what's|calculate|solve|how much is|evaluate)\s+/, "")
    .replace(/\?+$/, "")
    .trim();
  if (!raw) return null;
  const percent = raw.match(/^(\d+(?:\.\d+)?)\s*(?:%|percent)\s+of\s+(\d+(?:\.\d+)?)$/);
  if (percent) {
    return { expression: raw, result: roundResult((Number(percent[1]) / 100) * Number(percent[2])) };
  }
  const average = raw.match(/^(?:the )?average(?: of)?\s+(.+)$/);
  if (average && /^[\d.,\sand]+$/.test(average[1])) {
    const numbers = (average[1].match(/\d+(?:\.\d+)?/g) || []).map(Number);
    if (numbers.length) {
      return { expression: raw, result: roundResult(numbers.reduce((sum, number) => sum + number, 0) / numbers.length) };
    }
  }
  const root = raw.match(/^(?:the )?square root(?: of)?\s+(\d+(?:\.\d+)?)$/);
  if (root) return { expression: `√${root[1]}`, result: roundResult(Math.sqrt(Number(root[1]))) };
  if (!/^[\d\s+\-*/().]+$/.test(raw) || !/[+*/-]/.test(raw)) return null;
  try {
    // The whitelist above excludes letters, quotes, brackets and semicolons.
    const result = Function(`"use strict"; return (${raw});`)();
    if (typeof result !== "number" || !Number.isFinite(result)) return null;
    return { expression: raw, result: roundResult(result) };
  } catch (err) {
    return null;
  }
}

/** Definition or explanation questions must outrank script templates. */
export function isDefinitionQuestion(prompt) {
  const lower = String(prompt || "").toLowerCase().trim();
  if (/\b(script|program|exercise|code)\b/.test(lower)) return false;
  return /^(?:(?:can|could|would) you (?:please )?|please )?(?:what(?:'s| is| are| does)|explain|define|meaning of|tell me about|how does)\b/.test(lower);
}

/** ISO date arithmetic for everyday questions. */
export function daysUntil(prompt) {
  const text = String(prompt || "");
  const match = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (!match || !/(days?|until|before|left|away)/i.test(text)) return null;
  const [year, month, day] = match[1].split("-").map(Number);
  const target = new Date(year, month - 1, day, 12, 0, 0);
  if (Number.isNaN(target.getTime())) return null;
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12, 0, 0);
  return { date: match[1], days: Math.round((target - start) / 86400000) };
}

function stripStrings(source) {
  return String(source || "")
    .replace(/"""[\s\S]*?"""/g, '""')
    .replace(/'''[\s\S]*?'''/g, "''")
    .replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""');
}

/**
 * A deliberately small, explainable checker. It finds the mistakes beginners
 * make most often, and it never pretends to run the code.
 */
export function analyzeCode(code) {
  const source = String(code || "");
  if (!source.trim()) {
    return { empty: true, findings: ["The editor is empty. Write a few lines, or open a lesson with a starter."] };
  }
  const findings = [];
  const lines = source.split(/\r?\n/);
  const tabIndented = lines.filter((line) => /^\t+/.test(line)).length;
  const spaceIndented = lines.filter((line) => /^ {2,}/.test(line)).length;
  if (tabIndented && spaceIndented) {
    findings.push("This file mixes tabs and spaces. Use one style in the whole block.");
  }

  lines.forEach((line, index) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return;
    // Mask strings and comments before pattern checks, so a message such as
    // print("x == None") is not reported as code. Indentation still uses the
    // original line.
    const code = stripStrings(line).replace(/#.*$/, "").trim();
    if (!code) return;
    const lineNumber = index + 1;
    if (/^(if|elif|else|for|while|def|class|try|except|finally|with)\b/.test(code) && !/:\s*$/.test(code)) {
      findings.push(`Line ${lineNumber}: this block needs a colon at the end.`);
    }
    if (/^(if|elif|while)\b/.test(code) && /(?<![=!<>])=(?!=)/.test(code)) {
      findings.push(`Line ${lineNumber}: use == for a comparison, not =.`);
    }
    if (/^print\s+["']/.test(code)) {
      findings.push(`Line ${lineNumber}: print is a function in Python 3. Add parentheses.`);
    }
    if (/^(else|elif|except|finally)\b/.test(code)) {
      // Find the header at the same indentation; lines inside the block are
      // deeper, so the line just above except: is often body code, not try:.
      const indent = (line.match(/^[ \t]*/) || [""])[0].length;
      let parent = null;
      for (let prevIndex = index - 1; prevIndex >= 0; prevIndex -= 1) {
        const prevRaw = lines[prevIndex];
        const prev = stripStrings(prevRaw).replace(/#.*$/, "").trim();
        if (!prev) continue;
        const prevIndent = (prevRaw.match(/^[ \t]*/) || [""])[0].length;
        if (prevIndent === indent) { parent = prev; break; }
        if (prevIndent < indent) break;
      }
      if (!parent) {
        findings.push(`Line ${lineNumber}: this ${code.split(/[\s:(]/)[0]} has no matching block above it.`);
      } else if (!/^(?:if|elif|else|try|except|finally|for|while)\b/.test(parent)) {
        findings.push(`Line ${lineNumber}: check the block above it; the previous line may be missing a colon.`);
      }
    }
    if (/^def\s+\w+\s*\([^)]*=\s*(\[\]|\{\})\s*[,)]/.test(code)) {
      findings.push(`Line ${lineNumber}: do not use a list or dictionary as a default value. It is shared between calls. Use None and build a new one inside the function.`);
    }
    if (/^except\s*:\s*$/.test(code)) {
      findings.push(`Line ${lineNumber}: a bare except catches every error. Name the error you expect, such as except ValueError:.`);
    }
    if (/(?:^|[^=!<>])(?:==|!=)\s*None\b/.test(code)) {
      findings.push(`Line ${lineNumber}: use is None or is not None when you check for None.`);
    }
    if (/\brange\s*\(\s*len\s*\(/.test(code)) {
      findings.push(`Line ${lineNumber}: if you need the index and the item, use enumerate(items). If you only need the item, loop over the list directly.`);
    }
    if (/\bis\s+(?!not\b)(?:["']|-?\d)/.test(code)) {
      findings.push(`Line ${lineNumber}: use == to compare values. is checks whether two names point at the same object.`);
    }
  });

  const clean = stripStrings(source).replace(/#.*$/gm, "");
  const stack = [];
  const pairs = { ")": "(", "]": "[", "}": "{" };
  for (const char of clean) {
    if (char === "(" || char === "[" || char === "{") stack.push(char);
    else if (pairs[char]) {
      if (stack.pop() !== pairs[char]) {
        findings.push("A closing bracket does not match its opening bracket.");
        break;
      }
    }
  }
  if (stack.length) findings.push("A bracket is still open at the end of the file.");

  if (/\binput\s*\(\s*\)/.test(source)) {
    findings.push("input() with no prompt is hard to test. Add a short prompt, for example input(\"Name: \").");
  }

  return { empty: false, findings: [...new Set(findings)].slice(0, 6), lines: lines.length };
}
