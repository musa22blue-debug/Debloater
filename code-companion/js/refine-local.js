// Refine Local 6 — the course-aware reasoning model that runs in this browser.
// It combines grounded course retrieval with a local reasoning layer: a safe
// Python-subset tracer, Python and GDScript expression rules, multiple-choice
// solving, page awareness, conversation repair (repeat / correction), maths,
// sequences, logic, planning, clarification and self-checking. It is not a
// large language model: when it does not know, it says so instead of guessing.
// No network, no API key and no per-answer cost.
import {
  traceCode, extractCode, solveMathWordProblem, solveSequence, solveLogic,
  planTask, detectClarification, classifyComplexity, selfCheck, applyFormatConstraints,
  parseChoiceQuestion, solveChoiceQuestion, solveLanguageExpression, matchChoiceOption, isNegatedQuestion,
} from "./refine-reasoning.js";
import { clarifyScriptAsk, classifyCodeIntent, codeAnswer, explainPython, extractFunctionName, generateCode, scriptAnswer, scriptBuildRequest } from "./refine-code.js";
import { local6Answer } from "./refine-local6.js";
//
// The "training" step is buildLocalModel(). It reads every lesson, term,
// practice step, hint and homework brief, splits them into passages, and
// learns three things:
//   1. which words are rare enough to identify a topic (BM25 weights),
//   2. which phrases are course concepts (the term lexicon),
//   3. how a question is shaped (definition, how-to, compare, homework).

export const LOCAL_MODEL = Object.freeze({
  name: "Refine Local 6",
  version: 6,
  kind: "local course model + reasoning + tracer + choices + page context + memory",
  apiCost: 0,
  unlimited: true,
});

// The fixed cost test. It covers lessons, terms, a comparison and homework on
// both tracks, and it runs in the browser and in the CLI.
export const LOCAL_MODEL_TESTS = Object.freeze([
  "What is a list?",
  "How does a for loop work?",
  "What is the difference between a list and a tuple?",
  "How do I handle errors in Python?",
  "How do I read a file?",
  "Where is the expense tracker homework?",
  "What is a dataclass?",
  "What is a node in Godot?",
  "What is delta in Godot?",
  "How do I make the player jump?",
  "Where is the contact book homework?",
  "How do I loop over a dictionary?",
]);

// An evaluation set. Each case names what a good answer must contain and where
// it should send the learner. A null "want" means the course must not answer.
// The regression test and the CLI both use it, so a change that makes one
// answer worse is caught.
export const LOCAL_MODEL_CASES = Object.freeze([
  { q: "What is a list?", want: /\*\*list\*\*/i, href: "#/lesson/L18" },
  { q: "What is a for loop?", want: /for loop/i, href: "#/lesson/L15" },
  { q: "How does a while loop stop?", want: /while loop/i, href: "#/lesson/L14" },
  { q: "What is a tuple?", want: /\*\*tuple\*\*/i, href: "#/lesson/L21" },
  { q: "What is the difference between a list and a tuple?", want: /mutable[\s\S]*immutable/i, href: "#/lesson/L18" },
  { q: "How do I handle errors in Python?", want: /try|except/i, href: "#/lesson/L32" },
  { q: "How do I read a file?", want: /open|read/i, href: "#/lesson/L33" },
  { q: "What is a dataclass?", want: /\*\*dataclass\*\*/i, href: "#/lesson/L40" },
  { q: "Where is the expense tracker homework?", want: /H8/, href: "#/homework/H8" },
  { q: "Where is the contact book homework?", want: /H7/, href: "#/homework/H7" },
  { q: "What is delta in Godot?", want: /\*\*delta\*\*/i, href: "#/lesson/G06" },
  { q: "What is a signal in Godot?", want: /\*\*signal\*\*/i, href: "#/lesson/G08" },
  { q: "How do I make the player jump?", want: /jump/i, href: "#/lesson/G06" },
  { q: "How do I loop over a dictionary?", want: /items\(\)/i, href: "#/lesson/L22" },
  { q: "What is the difference between = and ==?", want: /assigns[\s\S]*compares/i, href: "#/lesson/L09" },
  { q: "What is a syntax error?", want: /parse|syntax/i, href: "#/lesson/L31" },
  { q: "What is the difference between append and extend?", want: /append[\s\S]*extend/i, href: "#/lesson/L19" },
  { q: "How do I add an item to a list?", want: /append|insert|list method/i, href: "#/lesson/L19" },
  { q: "How do I debug my loop?", want: /debug|reproduce|hypothes/i, href: "#/lesson/L43" },
  { q: "wht is a tupel", want: /\*\*tuple\*\*/i, href: "#/lesson/L21" },
  { q: "How do I apend an item to a list?", want: /append/i, href: "#/lesson/L19" },
  { q: "What is the difference between a list, a tuple and a set?", want: /set/i, href: "#/lesson/L23" },
  { q: "Why use a tuple?", want: /tuple/i, href: "#/lesson/L21" },
  { q: "What happens if I divide by zero?", want: /zero|division/i, href: "#/lesson/L31" },
  { q: "Can I loop over a dictionary?", want: /items\(\)|dictionary/i, href: "#/lesson/L22" },
  { q: "Show me an example of a list", want: /```/, href: "#/lesson/L18" },
  { q: "How do I open a file safely?", want: /with open|with path|with\b/i, href: "#/lesson/L33" },
  { q: "What does len do?", want: /len|number of items/i, href: "#/lesson/L18" },
  { q: "What does sorted do?", want: /sorted/i, href: "#/lesson/L19" },
  { q: "How do I reverse a list?", want: /reverse/i, href: "#/lesson/L19" },
  { q: "How do I install Python?", want: /python\.org/i, href: "#/lesson/L02" },
  { q: "How do I check if a key is in a dictionary?", want: /key in|get\(/i, href: "#/lesson/L22" },
  { q: "How do I remove an item from a list?", want: /remove|pop/i, href: "#/lesson/L19" },
  { q: "What is a boolean?", want: /boolean|True|False/i, href: "#/lesson/L09" },
  { q: "How do I join two strings?", want: /join\(/i, href: "#/lesson/L08" },
  { q: "What does range do?", want: /range/i, href: "#/lesson/L15" },
  { q: "How do I make a comment?", want: /#|comment/i, href: "#/lesson/L04" },
  { q: "What is an index?", want: /index|position/i, href: "#/lesson/L08" },
  { q: "How do I convert text to a number?", want: /int\(|float\(|convert/i, href: "#/lesson/L11" },
  { q: "What is an exception?", want: /exception|error/i, href: "#/lesson/L31" },
  { q: "How do I import a module?", want: /import/i, href: "#/lesson/L35" },
  { q: "What is a scene in Godot?", want: /scene|node/i, href: "#/lesson/G01" },
  { q: "How do I return two values?", want: /min_max|low, high/i, href: "#/lesson/L27" },
  { q: "wht is a booleen?", want: /boolean/i, href: "#/lesson/L09" },
  { q: "how do i imprt a module?", want: /import/i, href: "#/lesson/L35" },
  { q: "what is an exeption?", want: /exception/i, href: "#/lesson/L31" },
  { q: "How do I make my code better?", want: /function|readable|test/i, href: "#/lesson/L30" },
  { q: "How can I improve my code?", want: /function|readable|test/i, href: "#/lesson/L30" },
  { q: "How do I write faster code?", want: /perf_counter|timeit|measure|set or dict/i, href: "#/lesson/L23" },
  { q: "How do I optimize my code?", want: /perf_counter|timeit|measure|set or dict/i, href: "#/lesson/L23" },
  { q: "How do I speed up my code?", want: /perf_counter|timeit|measure|set or dict/i, href: "#/lesson/L23" },
  { q: "How do I secure my code?", want: /validate|except|guard/i, href: "#/lesson/L32" },
  { q: "How do I make my code faster to read?", want: /total_score|one job/i, href: "#/lesson/L30" },
  { q: "How do I make my code easier to read?", want: /total_score|one job/i, href: "#/lesson/L30" },
  { q: "How do I make my Godot code better?", want: /scene|signal|node/i, href: "#/lesson/G02" },
  { q: "How do I make my code safer?", want: /validate|except|guard/i, href: "#/lesson/L32" },
  { q: "How do I make my Godot code faster?", want: /profil|_process|get_node|signal/i, href: "#/lesson/G03" },
  { q: "Why do I get a NameError: name 'score' is not defined?", want: /\*\*NameError\*\*|defined/i, href: "#/lesson/L31" },
  { q: "How do I fix IndexError: list index out of range?", want: /IndexError|out of range/i, href: "#/lesson/L31" },
  { q: "Why does my code say KeyError: 'name'?", want: /KeyError|get\(|key in/i, href: "#/lesson/L22" },
  { q: "Fix my code: for i in range(3) print(i)", want: /colon|SyntaxError/i, href: "#/lesson/L31" },
  { q: "My Godot code says Invalid get index 'name' on base 'null instance'", want: /null|node/i, href: "#/lesson/G02" },
  { q: "How do I join two strings and how do I reverse a list?", want: /join\([\s\S]*reverse|reverse[\s\S]*join\(/i, href: "#/lesson/L08", hrefs: ["#/lesson/L08", "#/lesson/L19"], mode: "mixed" },
  { q: "What is a list and why does an IndexError happen?", want: /list[\s\S]*IndexError|IndexError[\s\S]*list/i, href: "#/lesson/L18", hrefs: ["#/lesson/L18", "#/lesson/L31"], mode: "mixed" },
  { q: "What is the difference between a list and a tuple, and how do I join strings?", want: /list vs tuple[\s\S]*join\(/i, href: "#/lesson/L18", hrefs: ["#/lesson/L18", "#/lesson/L21", "#/lesson/L08"], mode: "mixed" },
  { q: "How do I remove duplicates and how do I sort a list?", want: /(?:set|dict\.fromkeys)[\s\S]*sort/i, href: "#/lesson/L23", hrefs: ["#/lesson/L23", "#/lesson/L19"], mode: "mixed" },
  { q: "How do I make a menu in Godot and how do I save a score?", want: /CanvasLayer[\s\S]*save|save[\s\S]*CanvasLayer/i, href: "#/lesson/G11", hrefs: ["#/lesson/G11", "#/lesson/G12"], mode: "mixed" },
  { q: "How do I join a list and why do I get a TypeError?", want: /join\([\s\S]*TypeError/i, href: "#/lesson/L08", hrefs: ["#/lesson/L08", "#/lesson/L11", "#/lesson/L31"], mode: "mixed" },
  { q: "What is a tuple and what is a KeyError?", want: /tuple[\s\S]*KeyError/i, href: "#/lesson/L21", hrefs: ["#/lesson/L21", "#/lesson/L22"], mode: "mixed" },
  { q: "What is a for loop and how do I use range?", want: /for loop[\s\S]*range|range[\s\S]*for loop/i, href: "#/lesson/L15", hrefs: ["#/lesson/L15"], mode: "mixed" },
  { q: "What is a class and how do I make an object?", want: /class[\s\S]*object|object[\s\S]*class/i, href: "#/lesson/L36", hrefs: ["#/lesson/L36"], mode: "mixed" },
  { q: "What is an IndexError and how do I reverse a list?", want: /IndexError[\s\S]*reverse|reverse[\s\S]*IndexError/i, href: "#/lesson/L31", hrefs: ["#/lesson/L31", "#/lesson/L19"], mode: "mixed" },
  { q: "My C++ code says expected ';' before '}' token", want: /semicolon/i, outside: "C++" },
  { q: "C++ error: 'cout' was not declared in this scope", want: /iostream|std::/i, outside: "C++" },
  { q: "C++ error: undefined reference to 'main'", want: /main/i, outside: "C++" },
  { q: "java.lang.NullPointerException", want: /NullPointerException|null/i, outside: "Java" },
  { q: "Java error: cannot find symbol", want: /symbol|spelling|import/i, outside: "Java" },
  { q: "Java error: ArrayIndexOutOfBoundsException", want: /index|length/i, outside: "Java" },
  { q: "What is a syntax error in C++?", want: null },
  { q: "What is a list in Java?", want: null },
  { q: "What does the word obfuscate mean?", want: null },
  { q: "What is a quokka?", want: null },
  { q: "What is a grade?", want: null },
  { q: "What is a name badge?", want: null },
  { q: "What is a saxophone?", want: null },
  { q: "What is a pint?", want: null },
  { q: "What is a seat?", want: null },
  { q: "What is a list in JavaScript?", want: null },
  { q: "What is a clause?", want: null },
  { q: "What is the population of Tokyo?", want: null },
  { q: "How do I make a web app?", want: null },
  { q: "Give me a pizza recipe.", want: null },
  { q: "How does machine learning work?", want: null },
  { q: "What is a list in C++?", want: null },
  { q: "What is a tupel in JavaScript?", want: null },
  { q: "What is a variable in Java?", want: null },
  { q: "How do I write a for loop in JavaScript?", want: null },
  { q: "What is a pointer in C?", want: null },
  { q: "Can you explain everything?", want: null },
]);

const STOP = new Set([
  "a", "about", "an", "and", "any", "are", "as", "at", "be", "been", "before", "between", "but", "by", "can", "could",
  "sample", "snippet",
  "define", "definition", "did", "difference", "differ", "do", "does", "doing", "explain", "from", "had", "has", "have", "he", "her", "here",
  "happen", "happened", "happens",   "example", "him", "his", "how", "i", "in", "into", "is", "it", "its", "know", "machine", "make", "makes", "me", "mean", "meaning", "more", "most", "my",
  "need", "of", "on", "or", "our", "over", "please", "really", "give", "should", "show", "simple", "simply", "so", "some", "tell", "than", "that",
  "the", "their", "them", "then", "there", "these", "they", "thing", "things", "this", "those", "to",
  "up", "us", "versus", "vs", "want", "was", "way", "we", "were", "what", "when", "where", "which", "who", "why",
  "use", "used", "using", "will", "with", "work", "working", "works", "would", "you", "your",
]);

// Words that say which course a question is about, not what it is about.
// They never raise the confidence bar, so "delta in Godot" can find delta.
const DOMAIN = new Set(["python", "godot", "gdscript", "course", "lesson", "homework", "code", "programming"]);

const GODOT_WORDS = new Set(["godot", "gdscript", "scene", "node", "signal", "tween", "autoload", "coin", "player", "jump", "characterbody2d", "area2d"]);
const PYTHON_WORDS = new Set(["python", "list", "tuple", "dict", "dictionary", "fstring", "boolean", "bool", "int", "float", "print", "input", "exception", "try", "except", "indentation", "traceback"]);

// Small, deliberate expansions. They connect the words a learner uses with
// the words the course uses; they do not invent extra topics.
const ALIASES = Object.freeze({
  add: ["append"],
  array: ["list"],
  list: ["array"],
  dictionary: ["dict"],
  dict: ["dictionary"],
  function: ["def", "return"],
  def: ["function"],
  loop: ["for", "while"],
  while: ["loop"],
  variable: ["name", "value"],
  error: ["exception", "try", "except", "traceback", "bug"],
  exception: ["error", "try", "except"],
  bug: ["error", "debug"],
  debug: ["bug", "error"],
  handle: ["try", "except", "catch"],
  catch: ["try", "except", "error"],
  class: ["object"],
  object: ["class"],
  file: ["open", "read", "write"],
  read: ["open", "file"],
  write: ["save", "file"],
  save: ["write", "json"],
  game: ["godot", "scene"],
  node: ["scene"],
  scene: ["node", "godot"],
  signal: ["emit", "connect"],
  connect: ["signal"],
  jump: ["gravity", "velocity"],
  player: ["characterbody2d", "velocity"],
  delta: ["frame", "time"],
  timer: ["timeout", "wait"],
  tween: ["animation", "modulate"],
  export: ["build"],
  serialise: ["json", "dump"],
  serialize: ["json", "dump"],
  persist: ["json", "file", "save"],
  integer: ["int"],
  decimal: ["float"],
  divide: ["division"],
  division: ["divide"],
  number: ["int", "float"],
  restart: ["reload", "scene"],
  mutable: ["change", "mutation"],
  immutable: ["cannot", "change"],
  oop: ["class", "object", "inheritance"],
  iterate: ["loop", "for"],
  traverse: ["loop", "for"],
  library: ["module", "package"],
  package: ["module", "library"],
  method: ["function", "class"],
  http: ["requests", "api"],
  fetch: ["requests", "api"],
});

// The query keeps stems ("sav", "writ"), so an alias must also be reachable by
// its stem. Without this, "save" is never expanded to "write" in a lesson check.
const ALIAS_STEMS = new Map();
for (const [key, values] of Object.entries(ALIASES)) {
  const word = stem(key);
  if (!ALIAS_STEMS.has(word)) ALIAS_STEMS.set(word, values);
}

const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

function aliasesFor(token) {
  return (hasOwn(ALIASES, token) ? ALIASES[token] : null) || ALIAS_STEMS.get(token) || [];
}

// Not every course idea is a glossary term. These learner words may anchor an
// answer through their listed aliases, so "handle errors" reaches the
// try/except lesson. They stay technical and small on purpose.
const ANCHOR_ALIASES = new Set([
  "error", "exception", "bug", "debug", "handle", "catch", "array", "integer", "decimal", "divide", "division", "serialize", "serialise", "persist",
]);

// The query keeps stems ("divid"), so the alias check uses stems too.
const ANCHOR_ALIAS_STEMS = new Map([...ANCHOR_ALIASES].map((word) => [stem(word), aliasesFor(word)]));

function passagesFor(model, lessonId) {
  return model.byLesson?.get(lessonId) || model.passages.filter((passage) => passage.id === lessonId);
}

/** Does any passage in the chosen lesson carry an alias of a strong query word? */
function anchorLessonMatch(model, top, required) {
  const aliases = required.flatMap((token) => ANCHOR_ALIAS_STEMS.get(token) || []);
  if (!aliases.length) return false;
  const wanted = new Set(aliases.map(stem));
  return passagesFor(model, top.id).some((passage) => [...wanted].some((token) => passage.tf.has(token)));
}

/** Does the chosen lesson mention this word, directly or through an alias? */
function lessonCovers(model, lessonId, token) {
  const wanted = new Set([token, ...aliasesFor(token).map(stem)]);
  return passagesFor(model, lessonId).some((passage) => [...wanted].some((word) => passage.tf.has(word)));
}

function stem(word) {
  let value = String(word || "").toLowerCase();
  if (value.length > 4 && value.endsWith("ies")) return `${value.slice(0, -3)}y`;
  if (value.length > 4 && /(ches|shes|xes|sses|zes)$/.test(value)) return value.slice(0, -2);
  if (value.length > 3 && value.endsWith("s") && !/(ss|us|is)$/.test(value)) value = value.slice(0, -1);
  if (value.length > 5 && value.endsWith("ing")) value = value.slice(0, -3);
  else if (value.length > 4 && value.endsWith("ed")) value = value.slice(0, -2);
  // write -> writ, make -> mak: keeps "writing", "writes" and "write" together.
  if (value.length > 3 && value.endsWith("e")) value = value.slice(0, -1);
  // running -> runn -> run, stopped -> stopp -> stop.
  if (value.length > 3 && /([b-df-hj-np-tv-z])\1$/.test(value) && !/(ll|ss|zz)$/.test(value)) value = value.slice(0, -1);
  return value;
}

function tokenize(value) {
  const prepared = String(value || "")
    // SyntaxError -> syntax error: the exception name then matches the two
    // words a learner uses, and the exact error lesson can win.
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/\bf-strings?\b/g, " fstring ")
    .replace(/[`*_#>]/g, " ")
    .replace(/==|=/g, (match) => ` ${match} `);
  const tokens = [];
  for (const piece of prepared.split(/[^a-z0-9+#.=]+/)) {
    // Keep a dotted file or number, but drop a sentence-final period.
    const raw = piece.replace(/^\.+|\.+$/g, "");
    if (!raw) continue;
    if (raw === "=" || raw === "==") { tokens.push(raw); continue; }
    if (raw.length < 2 || STOP.has(raw)) continue;
    const word = stem(raw);
    if (word.length < 2 || STOP.has(word)) continue;
    tokens.push(word);
  }
  return tokens;
}

function normalize(value) {
  return String(value || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function plainWords(value) {
  return String(value || "").toLowerCase()
    .split(/[^a-z0-9+#.]+/)
    .map((word) => word.replace(/^\.+|\.+$/g, ""))
    .filter(Boolean);
}

// A title can be asked as "What is Numbers?" or "What does the Numbers lesson
// cover?". Both reduce to one key before the lookup.
function titleKey(value) {
  return normalize(value).replace(/[^a-z0-9+#. ]+/g, " ").replace(/\s+/g, " ").trim();
}

function titleQueryKey(value) {
  let key = titleKey(value);
  key = key.replace(/^what should i (?:learn|know) (?:about|in)\s+/i, "")
    .replace(/^what does (?:the\s+)?/i, "")
    .replace(/^what (?:is|are) (?:the\s+)?/i, "")
    .replace(/^what(?:'s)?\s+(?:the\s+)?/i, "")
    .replace(/^(?:explain|define|describe)\s+/i, "")
    .replace(/^tell me about\s+/i, "")
    .replace(/^where is\s+/i, "")
    .replace(/^which lesson (?:is |has |covers? )?/i, "")
    .replace(/^(?:a|an|the)\s+/i, "");
  key = key.replace(/\s+(?:lesson|module)\b.*$/i, "")
    .replace(/\s+(?:cover(?:s|ed|ing)?|explain(?:s|ed|ing)?|mean(?:s|ing)?)\b.*$/i, "")
    .trim();
  return key;
}

function quizKey(value) {
  return normalize(value)
    .replace(/[`*_]/g, "")
    .replace(/[^a-z0-9+#=.+/%<> -]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function lowerFirst(value) {
  const text = String(value || "").replace(/[.]+$/, "").trim();
  return text.replace(/^[A-Z]/, (letter) => letter.toLowerCase());
}

// The question bank indexes questions built from the course itself: objectives
// and practice steps. Titles and quizzes have their own exact routes.
function trainingQuestions(lesson) {
  const items = [];
  for (const [index, objective] of (lesson.objectives || []).entries()) {
    const type = "objective";
    const source = `${lesson.id}:objective:${index}`;
    items.push({ q: objective, type, source });
    items.push({ q: `How do I ${lowerFirst(objective)}`, type, source });
  }
  for (const [index, step] of (lesson.practice?.steps || []).entries()) {
    const type = "step";
    const source = `${lesson.id}:step:${index}`;
    items.push({ q: step, type, source });
    items.push({ q: `How do I ${lowerFirst(step)}`, type, source });
  }
  return items;
}

// Common learner spellings. These are small and safe, not a broad language
// model: they repair the words that stop a question from reaching its term.
const SPELLING = Object.freeze({
  apend: "append",
  betwen: "between",
  booleen: "boolean",
  dictonary: "dictionary",
  dictionry: "dictionary",
  diffrence: "difference",
  differnce: "difference",
  exmaple: "example",
  exampl: "example",
  functon: "function",
  funtion: "function",
  hoe: "how",
  intger: "integer",
  plese: "please",
  pritn: "print",
  retun: "return",
  strng: "string",
  tupel: "tuple",
  variabel: "variable",
  waht: "what",
  wat: "what",
  wht: "what",
});

function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let previous = new Array(b.length + 1).fill(0).map((_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (current[j] < rowMin) rowMin = current[j];
    }
    if (rowMin > max) return max + 1;
    previous = current;
  }
  return previous[b.length];
}

/** Repair a typo against the course words, then keep the original symbols. */
function correctText(model, text) {
  const vocab = model.vocabulary || new Set(model.idf.keys());
  const surface = model.surface || new Map();
    return String(text || "").split(/(\s+)/).map((piece) => {
    if (!piece || /^\s+$/.test(piece)) return piece;
    // Keep sentence punctuation out of the spelling check: "mode." is a
    // course word with a full stop, not the typo that becomes "model".
    const trailing = (piece.match(/[.?!]+$/) || [""])[0];
    const body = trailing ? piece.slice(0, -trailing.length) : piece;
    const match = body.match(/^([^a-z0-9+#=.]+)?([a-z0-9+#=.]+)([^a-z0-9+#=.]+)?$/i);
    if (!match) return piece;
    const [, before = "", word = "", after = ""] = match;
    const lower = word.toLowerCase();
    if (lower === "=" || lower === "==" || /^\d/.test(lower)) return piece;
    if (model.compounds?.has(lower)) return piece;
    if (hasOwn(SPELLING, lower)) return `${before}${SPELLING[lower]}${after}${trailing}`;
    if (lower.length < 5 || STOP.has(lower) || vocab.has(stem(lower))
      || model.commonWords?.has(lower) || model.commonWords?.has(stem(lower))) return piece;
    const target = stem(lower);
    const max = lower.length >= 8 ? 2 : 1;
    let best = "";
    let bestDistance = max + 1;
    for (const candidate of vocab) {
      if (candidate[0] !== target[0] || Math.abs(candidate.length - target.length) > max) continue;
      const distance = editDistance(target, candidate, bestDistance - 1);
      if (distance < bestDistance) {
        best = candidate;
        bestDistance = distance;
        if (distance === 1) break;
      }
    }
    if (!best || bestDistance > max) return piece;
    return `${before}${surface.get(best) || best}${after}${trailing}`;
  }).join("");
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function clipText(text, max = 260) {
  const value = String(text || "").replace(/\s+/g, " ").trim();
  if (!value || value.length <= max) return value;
  const limit = Math.max(1, max - 1);
  const cut = value.slice(0, limit).replace(/\s+\S*$/, "").trimEnd();
  return `${cut || value.slice(0, limit)}…`;
}

function countTokens(tokens) {
  const counts = new Map();
  for (const token of tokens) counts.set(token, (counts.get(token) || 0) + 1);
  return counts;
}

function addPassage(list, meta, text, extra = {}) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length < 22) return;
  list.push({ ...meta, ...extra, text: clean.slice(0, 640) });
}

function lessonPassages(list, lesson, track) {
  const href = `#/lesson/${lesson.id}`;
  const objectives = Array.isArray(lesson.objectives) ? lesson.objectives.slice(0, 3) : [];
  const base = {
    id: lesson.id,
    track,
    kind: "lesson",
    number: lesson.number,
    lessonTitle: lesson.title,
    href,
    outcome: lesson.outcome || "",
    objectives,
  };
  addPassage(list, { ...base, kind: "overview" }, [lesson.outcome, lesson.blurb].filter(Boolean).join(" "), { source: `${lesson.id}:overview` });
  for (const [index, objective] of objectives.entries()) {
    addPassage(list, { ...base, kind: "objective" }, objective, { source: `${lesson.id}:objective:${index}` });
  }
  if (lesson.practice?.brief) {
    addPassage(list, { ...base, kind: "practice" }, lesson.practice.brief, { source: `${lesson.id}:practice` });
  }
  for (const [index, step] of (lesson.practice?.steps || []).entries()) {
    addPassage(list, { ...base, kind: "step", stepIndex: index }, step, { source: `${lesson.id}:step:${index}` });
  }
  for (const [index, hint] of (lesson.practice?.hints || []).entries()) {
    addPassage(list, { ...base, kind: "hint", stepIndex: index }, hint, { source: `${lesson.id}:hint:${index}` });
  }
  for (const [index, block] of (lesson.body || []).entries()) {
    const source = `${lesson.id}:body:${index}`;
    if (block.t === "p" || block.t === "h") addPassage(list, { ...base, kind: "body" }, block.text, { source });
    else if (block.t === "ul" || block.t === "ol" || block.t === "steps") {
      for (const [itemIndex, item] of (block.items || []).entries()) {
        addPassage(list, { ...base, kind: "bullet" }, item, { source: `${source}:${itemIndex}` });
      }
    } else if (block.t === "callout") {
      addPassage(list, { ...base, kind: "callout" }, block.text, { source });
    } else if (block.t === "code") {
      const caption = block.caption || block.title || "";
      if (caption) addPassage(list, { ...base, kind: "code" }, caption, { source, code: block.source || "", lang: block.lang || "python" });
    } else if (block.t === "table") {
      const rows = (block.rows || []).map((row) => row.join(" — ")).join(" ");
      addPassage(list, { ...base, kind: "table" }, rows, { source });
    }
  }
  for (const [index, question] of (lesson.quiz || []).entries()) {
    if (!question?.q) continue;
    addPassage(list, { ...base, kind: "quiz" }, `${question.q} ${(question.options || []).join(" ")} ${question.why || ""}`, { source: `${lesson.id}:quiz:${index}` });
  }
  for (const [index, term] of (lesson.terms || []).entries()) {
    addPassage(list, { ...base, kind: "term", term: term.term, definition: term.def }, `${term.term}: ${term.def}`, {
      source: `${lesson.id}:term:${index}`,
    });
  }
}

function homeworkPassages(list, item) {
  const href = `#/homework/${item.id}`;
  const base = {
    id: item.id,
    track: "python",
    kind: "homework",
    number: item.number,
    title: item.title,
    lessonTitle: item.title,
    href,
    brief: item.brief,
    requirements: Array.isArray(item.requirements) ? item.requirements : [],
    hints: Array.isArray(item.hints) ? item.hints : [],
  };
  addPassage(list, base, item.brief, { source: `${item.id}:brief` });
  for (const [index, requirement] of base.requirements.slice(0, 5).entries()) {
    addPassage(list, base, requirement, { source: `${item.id}:requirement:${index}` });
  }
  for (const [index, hint] of base.hints.entries()) {
    addPassage(list, { ...base, kind: "hint" }, hint, { source: `${item.id}:hint:${index}` });
  }
}

// Short, checked explanations for common ideas that go beyond the course text.
// The course always wins: these fill gaps and never replace a course term.
const EXTRA_CONCEPTS = Object.freeze([
  {
    term: "integer division",
    aliases: ["floor division", "int division"],
    def: "Integer division keeps only the whole-number part of a division. In Python, `//` is floor division and `/` always gives a float; in GDScript, `/` between two ints gives a truncated int.",
    code: `print(7 / 2)   # Python: 3.5\nprint(7 // 2)  # Python: 3\nprint(-7 // 2) # Python: -4 (rounds down)`,
    note: "In GDScript, 7 / 2 is 3 because both numbers are ints. Use 7.0 / 2.0 or 7 / 2.0 when you need 3.5.",
    lesson: "L11",
  },
  {
    term: "decorator",
    def: "A decorator is a function that wraps another function to add behaviour without changing its body.",
    code: `from functools import wraps

def shout(func):
    @wraps(func)
    def wrapper(*args, **kwargs):
        return func(*args, **kwargs).upper()
    return wrapper

@shout
def greet(name):
    return f"Hello, {name}"

print(greet("Ada"))  # HELLO, ADA`,
    note: "The @shout line is short for greet = shout(greet).",
    lesson: "L25",
  },
  {
    term: "generator",
    def: "A generator is a function that produces values one at a time with yield, so it does not build the whole list in memory.",
    code: `def squares(limit):
    for number in range(limit):
        yield number * number

for value in squares(4):
    print(value)  # 0, 1, 4, 9`,
    note: "A generator expression such as (n * n for n in range(4)) does the same job in one line.",
    lesson: "L24",
  },
  {
    term: "yield",
    def: "yield pauses a generator function, sends out one value, and keeps its place until the next value is asked for.",
    code: `def odds(limit):
    for number in range(limit):
        if number % 2 == 1:
            yield number

print(list(odds(8)))  # [1, 3, 5, 7]`,
    note: "Use yield for a stream of results. Use return when the function gives one final answer.",
    lesson: "L24",
  },
  {
    term: "closure",
    def: "A closure is an inner function that remembers the variables of the outer function after the outer call has ended.",
    code: `def make_counter():
    count = 0

    def step():
        nonlocal count
        count += 1
        return count

    return step

counter = make_counter()
print(counter(), counter())  # 1 2`,
    note: "The inner function keeps count alive. Use nonlocal when it must change that value.",
    lesson: "L28",
  },
  {
    term: "iterator",
    def: "An iterator is an object that gives one item at a time. The for loop calls next() until the iterator runs out.",
    code: `items = iter([10, 20])
print(next(items))  # 10
print(next(items))  # 20

for item in [1, 2, 3]:
    print(item)`,
    note: "An iterable can make an iterator. Lists, strings, dictionaries and files are all iterable.",
    lesson: "L24",
  },
  {
    term: "recursion",
    def: "Recursion is a function that calls itself on a smaller problem, with a base case that stops the calls.",
    code: `def factorial(n):
    if n <= 1:
        return 1
    return n * factorial(n - 1)

print(factorial(5))  # 120`,
    note: "Every recursive function needs a base case and a smaller input at each call.",
    lesson: "L25",
  },
  {
    term: "pip",
    def: "pip is Python's package installer. It downloads and installs third-party libraries from PyPI into the current environment.",
    code: `python -m pip install requests
python -m pip list`,
    lang: "bash",
    note: "Use python -m pip with the same interpreter that runs your script. Activate the project's virtual environment first.",
    lesson: "L41",
  },
  {
    term: "package",
    def: "A package is a group of Python modules in one folder. You import a package by name, then reach its modules with dots.",
    code: `# mypackage/__init__.py
# mypackage/tools.py

from mypackage import tools

print(tools)`,
    note: "A package groups related modules; a module is one .py file.",
    lesson: "L35",
  },
  {
    term: "linter",
    def: "A linter reads code without running it and points out style problems, unused names and likely bugs.",
    code: `python -m pip install ruff
ruff check .`,
    lang: "bash",
    note: "Ruff and flake8 are common Python linters. Fix the small findings before they hide a real bug.",
    lesson: "L30",
  },
  {
    term: "big o",
    aliases: ["big o notation"],
    def: "Big O describes how the work grows when the input grows: O(1) is constant, O(n) is linear and O(n log n) is a good sort.",
    code: `numbers = list(range(10_000))
print(9999 in numbers)   # O(n): scans the list
lookup = set(numbers)
print(9999 in lookup)    # O(1): hash lookup`,
    note: "Nested loops over the same input often mean O(n^2). Measure before you trade clarity for speed.",
    lesson: "L23",
  },
  {
    term: "shallow copy",
    aliases: ["shallow copying"],
    def: "A shallow copy makes a new outer container but shares the inner objects with the original.",
    code: `import copy

grid = [[1, 2], [3, 4]]
shallow = copy.copy(grid)
shallow[0][0] = 99
print(grid)  # [[99, 2], [3, 4]]: the inner list is shared`,
    note: "list(items) and items[:] also make a shallow copy. Changing a nested list changes both copies.",
    lesson: "L19",
  },
  {
    term: "deep copy",
    aliases: ["deep copying"],
    def: "A deep copy copies the container and every nested object inside it, so the two copies do not share data.",
    code: `import copy

grid = [[1, 2], [3, 4]]
deep = copy.deepcopy(grid)
deep[0][0] = 99
print(grid)  # [[1, 2], [3, 4]]: the original is unchanged`,
    note: "Use deepcopy for nested data you plan to change. It is slower than a shallow copy.",
    lesson: "L19",
  },
  {
    term: "race condition",
    def: "A race condition happens when two threads or processes touch shared data and the result depends on timing.",
    code: `import threading

count = 0
lock = threading.Lock()

def add_one():
    global count
    with lock:
        count += 1

threads = [threading.Thread(target=add_one) for _ in range(100)]
for thread in threads:
    thread.start()
for thread in threads:
    thread.join()

print(count)  # 100 with the lock`,
    note: "Without the lock, two threads can read the same old value, so one update is lost.",
  },
  {
    term: "thread",
    aliases: ["threading"],
    def: "A thread is one flow of execution inside a process. Threads share memory, so they must guard shared data.",
    code: `import threading

def work(name):
    print("working:", name)

worker = threading.Thread(target=work, args=("Ada",))
worker.start()
worker.join()
print("done")`,
    note: "Threads suit waiting on files and networks. Use multiprocessing for heavy CPU work in Python.",
  },
  {
    term: "async",
    aliases: ["async await", "asyncio", "asynchronous", "asynchronous programming"],
    def: "async and await let one thread wait for slow work such as network calls while other tasks keep running.",
    code: `import asyncio

async def greet():
    await asyncio.sleep(0.1)
    print("Hello after waiting")

asyncio.run(greet())`,
    note: "An async def makes a coroutine. Use asyncio.gather() to wait for several coroutines together.",
  },
  {
    term: "API",
    aliases: ["application programming interface"],
    def: "An API is an agreed way for one program to ask another for data or an action. Web APIs usually send JSON over HTTP.",
    code: `import json

payload = '{"name": "Ada", "score": 10}'
data = json.loads(payload)
print(data["name"])  # Ada`,
    note: "The API sets the names and shapes you can use. Read its documentation before you call it.",
    lesson: "L34",
  },
  {
    term: "regex",
    aliases: ["regexp", "regular expression"],
    def: "A regular expression is a small pattern language for finding, checking and replacing text.",
    code: `import re

text = "Order 12 has 3 items"
numbers = re.findall(r"\\d+", text)
print(numbers)  # ['12', '3']`,
    note: "Use a raw string such as r\"\\d+\" so backslashes reach the regex engine unchanged. re.search finds one match; re.sub replaces.",
    lesson: "L08",
  },
  {
    term: "unit test",
    aliases: ["unit testing", "unit tests"],
    def: "A unit test is a small automatic check of one piece of behaviour, with a clear input and expected result.",
    code: `def add(a, b):
    return a + b

assert add(2, 3) == 5
assert add(-1, 1) == 0
print("Both checks passed")`,
    note: "pytest finds functions named test_* and runs them. Test the edge cases, not only the happy path.",
    lesson: "L42",
  },
  {
    term: "refactoring",
    aliases: ["refactor"],
    def: "Refactoring changes the structure of code without changing what it does. Small steps plus tests keep it safe.",
    code: `def average(scores):
    if not scores:
        return 0
    return sum(scores) / len(scores)

def report(scores):
    return f"Average: {average(scores):.1f}"

print(report([4, 8, 10]))  # Average: 7.3`,
    note: "Rename, split one long function or remove a duplicate, then run the tests. Change one thing at a time.",
    lesson: "L30",
  },
  {
    term: "hashable",
    def: "A hashable object has a stable hash and can be a dictionary key or a set item. Strings, numbers and tuples of hashables work; lists and dictionaries do not.",
    code: `point = (3, 5)
seen = {point: "start"}
print(seen[(3, 5)])  # start
# [1, 2] as a key raises TypeError: unhashable type: 'list'`,
    note: "Keys must not change after they are inserted, because a changed hash would hide the entry.",
    lesson: "L23",
  },
  {
    term: "call stack",
    aliases: ["stack trace"],
    def: "The call stack is the list of function calls running right now. A traceback prints it, with the newest call last.",
    code: `def greet(name):
    return f"Hello, {name}"

def main():
    print(greet("Ada"))

main()`,
    note: "Read a traceback from the last line up: the error, then the line that caused it.",
    lesson: "L31",
  },
  {
    term: "duck typing",
    def: "Duck typing means code uses what an object can do, not what class it is. If it supports len() or iteration, the function accepts it.",
    code: `def describe(value):
    if hasattr(value, "__len__"):
        return f"{type(value).__name__} has {len(value)} items"
    return "no length"

print(describe([1, 2, 3]))
print(describe("hello"))`,
    note: "Python checks behaviour at runtime. Clear names and small functions still matter more than clever tricks.",
    lesson: "L36",
  },
  {
    term: "recursion",
    aliases: ["recursive function"],
    def: "Recursion is when a function calls itself to solve a smaller version of the same problem. Every recursive function needs a base case that stops the calls.",
    code: `def countdown(n):
    if n <= 0:  # base case
        return
    print(n)
    countdown(n - 1)

countdown(3)  # 3, 2, 1`,
    note: "Make the input smaller on every call and test the base case first. If the base case is missing, Python raises RecursionError.",
    lesson: "L25",
  },
  {
    term: "base case",
    def: "A base case is the stopping condition of a recursive function. It returns a value without calling the function again.",
    code: `def factorial(n):
    if n <= 1:  # base case
        return 1
    return n * factorial(n - 1)

print(factorial(5))  # 120`,
    note: "Without a base case the calls never stop and the call stack overflows.",
    lesson: "L25",
  },
  {
    term: "mutable default argument",
    aliases: ["mutable default"],
    def: "A list or dictionary used as a default parameter is created once and shared by every call. Use None and build a new value inside the function.",
    code: `def add_item(item, items=None):
    if items is None:
        items = []
    items.append(item)
    return items

print(add_item("a"))  # ['a']
print(add_item("b"))  # ['b']`,
    note: "Never write def f(items=[]). The default list is shared between calls.",
    lesson: "L26",
  },
  {
    term: "list comprehension",
    aliases: ["comprehension"],
    def: "A list comprehension builds a new list in one line: [expression for item in iterable if condition].",
    code: `numbers = [1, 2, 3, 4, 5, 6]
evens = [n for n in numbers if n % 2 == 0]
squares = [n * n for n in numbers]
print(evens)    # [2, 4, 6]
print(squares)  # [1, 4, 9, 16, 25, 36]`,
    note: "Keep comprehensions short. If the line stops being readable, use a normal for loop.",
    lesson: "L24",
  },
  {
    term: "slicing",
    aliases: ["slice"],
    def: "Slicing copies part of a string or list with [start:stop:step]. The start is included and the stop is excluded.",
    code: `word = "PYTHON"
print(word[0:3])   # PYT
print(word[-2:])   # ON
print(word[::-1])  # NOHTYP`,
    note: "A negative step walks backwards. Slicing makes a new string or list and leaves the original unchanged.",
    lesson: "L08",
  },
  {
    term: "f-string",
    aliases: ["formatted string literal", "f string"],
    def: "An f-string puts values inside text with {name}. Add a format spec such as :.2f for two decimal places.",
    code: `name = "Mia"
score = 7.456
print(f"{name} scored {score:.2f}")  # Mia scored 7.46`,
    note: "Put the f before the opening quote. Expressions inside braces run as normal Python.",
    lesson: "L05",
  },
  {
    term: "context manager",
    def: "A context manager runs setup and cleanup around a with block. Files close automatically even if an error happens.",
    code: `with open("notes.txt", "w", encoding="utf-8") as file:
    file.write("hello")
# the file is closed here, even after an error`,
    note: "Use with for files, locks and network connections. It prevents leaked resources.",
    lesson: "L33",
  },
  {
    term: "virtual environment",
    aliases: ["venv"],
    def: "A virtual environment is a private folder of packages for one project, so projects do not fight over versions.",
    code: `python -m venv .venv
# Windows: .venv\\Scripts\\activate
# macOS/Linux: source .venv/bin/activate
pip install requests`,
    note: "Create one per project. Add .venv/ to .gitignore and record packages in requirements.txt.",
    lesson: "L41",
  },
  {
    term: "pip",
    def: "pip is Python's package installer. It installs packages from PyPI into the active environment.",
    code: `pip install requests
pip freeze > requirements.txt
pip install -r requirements.txt`,
    note: "If pip is not found, use python -m pip. Install inside the project's virtual environment.",
    lesson: "L41",
  },
  {
    term: "git",
    def: "Git records snapshots of a project so you can see changes, undo mistakes and work on branches.",
    code: `git init
git add .
git commit -m "First working version"
git status`,
    note: "Commit small working steps. Never commit secrets or virtual environments.",
    lesson: "L41",
  },
  {
    term: "time complexity",
    aliases: ["complexity"],
    def: "Time complexity describes how the work grows as the input grows. O(1) is constant, O(n) scans, O(n²) compares pairs.",
    code: `# O(n): one pass
print(9999 in [1, 2, 3])       # scans the list
# O(1): hash lookup
print(9999 in {1, 2, 3})       # checks the set`,
    note: "Choose the right data structure first. A set or dict lookup is usually much faster than scanning a list.",
    lesson: "L23",
  },
  {
    term: "binary search",
    def: "Binary search finds an item in a sorted list by checking the middle and discarding half each time. It takes O(log n) steps.",
    code: `def binary_search(items, target):
    low, high = 0, len(items) - 1
    while low <= high:
        mid = (low + high) // 2
        if items[mid] == target:
            return mid
        if items[mid] < target:
            low = mid + 1
        else:
            high = mid - 1
    return -1

print(binary_search([1, 3, 5, 7, 9], 7))  # 3`,
    note: "The list must be sorted first. Use bisect.bisect_left in real code.",
    lesson: "L19",
  },
  {
    term: "hash map",
    aliases: ["hash table"],
    def: "A hash map stores key-value pairs and finds a value by key in about O(1) time. Python's dict is a hash map.",
    code: `ages = {"Mia": 14, "Leo": 12}
print(ages["Mia"])       # 14
print(ages.get("Ava", 0))  # 0`,
    note: "Keys must be hashable and unique. Use get() when a key may be missing.",
    lesson: "L22",
  },
  {
    term: "JSON",
    def: "JSON is a text format for data: objects, lists, strings, numbers, booleans and null. Python's json module converts to and from it.",
    code: `import json

data = {"name": "Mia", "scores": [4, 8]}
text = json.dumps(data)
back = json.loads(text)
print(back["name"])  # Mia`,
    note: "Use json.dump/load with a file object, and json.dumps/loads with strings. JSON keys are always strings.",
    lesson: "L34",
  },
  {
    term: "HTTP",
    def: "HTTP is the request-response protocol of the web. A client sends a method and URL; a server returns a status code and body.",
    code: `import urllib.request

with urllib.request.urlopen("https://example.com") as response:
    print(response.status)  # 200`,
    note: "GET reads, POST sends data. Check the status code and handle network errors.",
    lesson: "L35",
  },
  {
    term: "SQL",
    def: "SQL is the query language for relational databases. SELECT reads rows, INSERT adds, UPDATE changes and DELETE removes.",
    code: `SELECT name, score FROM students WHERE score >= 50 ORDER BY score DESC;`,
    note: "Use parameterised queries in Python (cursor.execute(sql, params)) instead of joining strings, to prevent SQL injection.",
    lesson: "L34",
  },
  {
    term: "inheritance",
    def: "Inheritance lets a child class reuse and extend a parent class. The child gets the parent's methods and can override them.",
    code: `class Animal:
    def speak(self):
        return "..."

class Dog(Animal):
    def speak(self):
        return "woof"

print(Dog().speak())  # woof`,
    note: "Prefer composition when a class is not truly a kind of the parent. Keep hierarchies shallow.",
    lesson: "L39",
  },
  {
    term: "polymorphism",
    def: "Polymorphism means different classes can be used through the same method name, and each gives its own behaviour.",
    code: `for animal in [Dog(), Cat()]:
    print(animal.speak())  # each class answers in its own way`,
    note: "Python uses duck typing: if the object has the method, the call works.",
    lesson: "L39",
  },
  {
    term: "encapsulation",
    def: "Encapsulation keeps an object's data and the methods that change it together, hiding internal details behind a clear interface.",
    code: `class BankAccount:
    def __init__(self, balance=0):
        self._balance = balance

    def deposit(self, amount):
        if amount > 0:
            self._balance += amount

    @property
    def balance(self):
        return self._balance`,
    note: "A leading underscore signals internal use. Use methods or properties to protect rules such as positive deposits.",
    lesson: "L38",
  },
  {
    term: "stack overflow",
    def: "A stack overflow happens when too many function calls are active at once, usually from recursion without a base case.",
    code: `def forever(n):
    return forever(n + 1)  # RecursionError: maximum recursion depth exceeded`,
    note: "Add a base case, or replace the recursion with a loop when the depth can be large.",
    lesson: "L31",
  },
  {
    term: "off-by-one error",
    def: "An off-by-one error uses a boundary that is one too high or too low, often with range() or indexes.",
    code: `items = ["a", "b", "c"]
for i in range(len(items)):  # 0, 1, 2
    print(items[i])
# range(1, len(items)) would skip the first item`,
    note: "range(stop) excludes stop. Indexes start at 0 and the last index is len(items) - 1.",
    lesson: "L15",
  },
  {
    term: "breakpoint",
    def: "A breakpoint pauses the debugger on a line so you can inspect variables and step through the code.",
    code: `def total(items):
    result = 0
    for item in items:
        result += item  # set a breakpoint here
    return result`,
    note: "In VS Code click the gutter or press F9. In Python 3.7+ call breakpoint() to pause.",
    lesson: "L43",
  },
  {
    term: "lambda function",
    aliases: ["lambda", "anonymous function"],
    def: "A lambda function is a small one-line function without a name, written as lambda inputs: expression. It returns the value of the expression.",
    code: `square = lambda x: x * x
print(square(5))  # 25

pairs = [("b", 2), ("a", 1)]
print(sorted(pairs, key=lambda pair: pair[1]))`,
    note: "Use a lambda for a short key or callback. Use def when the function needs a name, a docstring or more than one line.",
    lesson: "L25",
  },
  {
    term: "dictionary comprehension",
    aliases: ["dict comprehension"],
    def: "A dictionary comprehension builds a dictionary in one line with {key: value for item in items}.",
    code: `words = ["one", "two", "three"]
lengths = {word: len(word) for word in words}
print(lengths)  # {'one': 3, 'two': 3, 'three': 5}`,
    note: "Add an if after the loop to filter: {word: len(word) for word in words if len(word) > 3}.",
    lesson: "L24",
  },
  {
    term: "set comprehension",
    def: "A set comprehension builds a set in one line with {expression for item in items}. Duplicates are removed automatically.",
    code: `numbers = [1, 2, 2, 3, 4, 4]
unique_squares = {n * n for n in numbers}
print(unique_squares)  # {1, 4, 9, 16}`,
    note: "Use a list comprehension when order and repeats matter. Use a set comprehension for fast membership and unique values.",
    lesson: "L24",
  },
  {
    term: "generator expression",
    def: "A generator expression looks like a list comprehension with round brackets. It produces values one at a time and uses less memory.",
    code: `numbers = [1, 2, 3, 4]
total = sum(n * n for n in numbers)
print(total)  # 30`,
    note: "When it is the only argument of a function, you can drop the extra pair of brackets.",
    lesson: "L24",
  },
  {
    term: "OOP",
    aliases: ["object-oriented programming", "object oriented programming"],
    def: "OOP means object-oriented programming: putting data and the methods that use that data together in classes. Objects are instances of a class.",
    code: `class Counter:
    def __init__(self):
        self.value = 0

    def add(self):
        self.value += 1

counter = Counter()
counter.add()
print(counter.value)  # 1`,
    note: "Begin with one class that has a few attributes and methods. You do not need inheritance to start.",
    lesson: "L36",
  },
  {
    term: "encapsulation",
    def: "Encapsulation keeps an object's data private behind methods, so the rules cannot be broken from outside.",
    code: `class Account:
    def __init__(self, balance=0):
        self._balance = balance

    def deposit(self, amount):
        if amount <= 0:
            raise ValueError("amount must be positive")
        self._balance += amount

    @property
    def balance(self):
        return self._balance`,
    note: "A leading underscore means internal. Use properties for read-only values and methods for controlled changes.",
    lesson: "L38",
  },
  {
    term: "pathlib",
    def: "pathlib is the standard library module for file paths. It builds paths with / and offers read_text() and write_text().",
    code: `from pathlib import Path

path = Path("notes.txt")
path.write_text("first line\n", encoding="utf-8")
print(path.exists())
print(path.read_text(encoding="utf-8").strip())`,
    note: "Always pass encoding=\"utf-8\" for text. For binary data use read_bytes() and write_bytes().",
    lesson: "L33",
  },
  {
    term: "requests",
    def: "requests is an external library for HTTP calls: requests.get(url) or requests.post(url, json=data). Install it with pip install requests.",
    code: `import requests

response = requests.get("https://example.com", timeout=5)
response.raise_for_status()
print(response.status_code)
print(response.text[:80])`,
    note: "Always set timeout= and call raise_for_status(). The standard library urllib.request does the same job without an install.",
    lesson: "L41",
  },
  {
    term: "datetime",
    def: "The datetime module works with dates and times. date.today() gives the day; datetime.now() gives the day and the time.",
    code: `from datetime import date, datetime, timedelta

today = date.today()
print(today)
print(today + timedelta(days=7))
print(datetime.now().strftime("%H:%M"))`,
    note: "Use strptime(text, format) to read a date from text and strftime(format) to write one. Store dates as ISO text or real date objects, not custom strings.",
    lesson: "L35",
  },
  {
    term: "logging",
    def: "The logging module records messages with levels such as DEBUG, INFO, WARNING and ERROR, instead of scattering print() calls.",
    code: `import logging

logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
logging.info("starting the job")
logging.warning("the file was missing")
logging.error("the save failed")`,
    note: "Use print() for output the user asked for. Use logging for what happened inside the program.",
    lesson: "L43",
  },
  {
    term: "argparse",
    def: "argparse reads command-line arguments into names, adds --help text and reports bad arguments for you.",
    code: `import argparse

parser = argparse.ArgumentParser(description="Count words in a file.")
parser.add_argument("path")
parser.add_argument("--limit", type=int, default=10)
args = parser.parse_args()
print(args.path, args.limit)`,
    note: "Run the script as python tool.py notes.txt --limit 5. parse_args() also handles --help automatically.",
    lesson: "L35",
  },
  {
    term: "Counter",
    def: "collections.Counter counts items in one pass and returns a dictionary-like mapping, with most_common() for the top items.",
    code: `from collections import Counter

counts = Counter(["a", "b", "a"])
print(counts["a"])  # 2
print(counts.most_common(1))  # [('a', 2)]`,
    note: "A missing key in Counter returns 0 instead of raising KeyError, unlike a normal dictionary.",
    lesson: "L22",
  },
  {
    term: "defaultdict",
    def: "collections.defaultdict creates a missing key with a default value from a factory, such as list or int.",
    code: `from collections import defaultdict

by_length = defaultdict(list)
for word in ["cat", "dog", "bird"]:
    by_length[len(word)].append(word)
print(dict(by_length))  # {3: ['cat', 'dog'], 4: ['bird']}`,
    note: "Use defaultdict(list) for grouping. Use a normal dict with get() when you want missing keys to stay missing.",
    lesson: "L22",
  },
  {
    term: "itertools",
    def: "itertools has fast building blocks for lazy loops: count, cycle, repeat, chain, combinations and product.",
    code: `from itertools import combinations, chain

print(list(combinations([1, 2, 3], 2)))
print(list(chain([1, 2], [3, 4])))`,
    note: "Import only the names you need. Most itertools functions return lazy iterators, so wrap them in list() to inspect them.",
    lesson: "L24",
  },
  {
    term: "lru_cache",
    def: "functools.lru_cache remembers the results of a function, so repeated calls with the same arguments return at once.",
    code: `from functools import lru_cache

@lru_cache(maxsize=None)
def expensive(n):
    print("working for", n)
    return n * n

print(expensive(4))  # works once
print(expensive(4))  # cached`,
    note: "Use it on pure functions with hashable arguments. Clear old results with expensive.cache_clear().",
    lesson: "L30",
  },
  {
    term: "pytest",
    def: "pytest finds test_ functions in test files automatically and shows each pass or fail with the exact value.",
    code: `# test_math.py
def add(a, b):
    return a + b

def test_add():
    assert add(2, 3) == 5`,
    note: "Run python -m pytest in the project folder. Write plain assert lines; you rarely need classes.",
    lesson: "L42",
  },
  {
    term: "sqlite3",
    def: "sqlite3 is the standard library module for a small SQL database stored in one file.",
    code: `import sqlite3

with sqlite3.connect("notes.db") as db:
    db.execute("CREATE TABLE IF NOT EXISTS notes (text TEXT)")
    db.execute("INSERT INTO notes (text) VALUES (?)", ("hello",))
    rows = db.execute("SELECT text FROM notes").fetchall()
print(rows)  # [('hello',)]`,
    note: "Always pass values with ? placeholders, never paste them into the SQL string. The with block commits changes.",
    lesson: "L35",
  },
  {
    term: "Flask",
    def: "Flask is a small web framework. A route function returns the text or template for a URL.",
    code: `from flask import Flask

app = Flask(__name__)

@app.route("/")
def home():
    return "Hello from Flask"

if __name__ == "__main__":
    app.run(debug=True)`,
    note: "Install it with pip install flask. Keep debug=True only on your own computer, never on a public server.",
    lesson: "L41",
  },
  {
    term: "tkinter",
    def: "tkinter is the standard library GUI toolkit. A window holds widgets such as labels, buttons and entry boxes, and mainloop() keeps it open.",
    code: `import tkinter as tk

window = tk.Tk()
window.title("First app")
label = tk.Label(window, text="Hello")
label.pack(padx=20, pady=20)
button = tk.Button(window, text="Close", command=window.destroy)
button.pack()
window.mainloop()`,
    note: "Keep the layout simple with pack() at first. For larger layouts use grid() with one consistent row and column scheme.",
    lesson: "L35",
  },
  {
    term: "PyGame",
    def: "PyGame is a library for 2D games in Python. A game loop handles events, updates positions, draws the screen and waits for the next frame.",
    code: `import pygame

pygame.init()
screen = pygame.display.set_mode((640, 360))
clock = pygame.time.Clock()
running = True
while running:
    for event in pygame.event.get():
        if event.type == pygame.QUIT:
            running = False
    screen.fill((20, 20, 40))
    pygame.display.flip()
    clock.tick(60)
pygame.quit()`,
    note: "Install it with pip install pygame. Keep movement in one update function as the game grows.",
    lesson: "L41",
  },
  {
    term: "regular expression",
    aliases: ["regex", "regexp"],
    def: "A regular expression is a pattern for matching text. The re module finds matches, checks a full match or replaces parts of a string.",
    code: `import re

text = "Call 555-1234 or 555-9876"
numbers = re.findall(r"\d{3}-\d{4}", text)
print(numbers)  # ['555-1234', '555-9876']
print(bool(re.fullmatch(r"\w+@\w+\.\w+", "ada@example.com")))`,
    note: "Use r\"...\" raw strings for patterns. Prefer str methods such as split() and startswith() when they are enough.",
    lesson: "L08",
  },
  {
    term: "match case",
    def: "match and case is Python 3.10 pattern matching. It compares one value with several shapes in order, like a clearer if/elif chain.",
    code: `def describe(value):
    match value:
        case 0:
            return "zero"
        case [x, y]:
            return f"two items: {x}, {y}"
        case _:
            return "something else"

print(describe([1, 2]))  # two items: 1, 2`,
    note: "The underscore case is the default. match is not a switch with fall-through, so only the first matching case runs.",
    lesson: "L12",
  },
  {
    term: "type hint",
    aliases: ["type hints", "type annotation"],
    def: "A type hint names the expected type of a parameter or return value, such as name: str -> str. Python checks it with tools, not at runtime.",
    code: `def greet(name: str, times: int = 1) -> str:
    return (f"Hello, {name}! " * times).strip()

print(greet("Ada", 2))`,
    note: "Hints make code easier to read and help editors find mistakes. They do not convert values.",
    lesson: "L30",
  },
  {
    term: "requirements.txt",
    def: "requirements.txt lists the third-party packages a project needs, one per line, so pip install -r requirements.txt can rebuild the environment.",
    code: `# requirements.txt
requests==2.32.3
pytest==8.2.0`,
    note: "Save it inside the project folder and list only top-level packages. Keep the virtual environment folder out of version control.",
    lesson: "L41",
  },
]);

// Small, checked recipes for common how-to questions that are not full lessons.
// Each one returns a runnable example and a link to the closest lesson.
const RECIPES = Object.freeze([
  {
    id: "palindrome",
    pattern: /\bpalindrom\w*/i,
    title: "Check if a string is a palindrome",
    code: `def is_palindrome(text):
    cleaned = "".join(ch.lower() for ch in text if ch.isalnum())
    return cleaned == cleaned[::-1]

print(is_palindrome("Never odd or even"))  # True
print(is_palindrome("Python"))             # False`,
    note: "The cleaned string keeps only letters and digits, ignores case, and compares itself with its reverse.",
    lesson: "L08",
  },
  {
    id: "swap",
    pattern: /\bswap\b.*\b(variables?|values?|numbers?|items?|elements?|two|and)\b/i,
    title: "Swap two variables",
    code: `a = "first"
b = "second"

a, b = b, a
print(a, b)  # second first`,
    note: "Python evaluates the right side first, then assigns both names at once. No temporary variable is needed.",
    lesson: "L21",
  },
  {
    id: "merge-dicts",
    pattern: /\b(?:merge|combine|join)\b.*\b(?:dictionaries|dicts|mapping|maps?)\b/i,
    title: "Merge two dictionaries",
    code: `defaults = {"theme": "light", "size": 12}
overrides = {"size": 16}

merged = defaults | overrides
print(merged)  # {'theme': 'light', 'size': 16}`,
    note: "The | operator needs Python 3.9 or newer, and the right side wins on a shared key. For older Python use {**defaults, **overrides}.",
    lesson: "L22",
  },
  {
    id: "flatten",
    pattern: /\bflatten\b(?!\s+(?:nested\s+)?(?:ifs?|conditions?|branches?)\b)/i,
    title: "Flatten a nested list",
    code: `def flatten(items):
    result = []
    for item in items:
        if isinstance(item, list):
            result.extend(flatten(item))
        else:
            result.append(item)
    return result

print(flatten([1, [2, [3]]]))  # [1, 2, 3]`,
    note: "The recursive call handles lists inside lists. For one level only, use [item for row in rows for item in row].",
    lesson: "L17",
  },
  {
    id: "word-frequency",
    pattern: /\b(?:count|counts|counting|frequency|frequencies|occurrences)\b.*\b(?:words?|letters?|characters?)\b|\bword (?:frequency|count|counts)\b/i,
    title: "Count word frequency",
    code: `from collections import Counter

text = "the cat and the hat"
words = text.lower().split()
counts = Counter(words)
print(counts.most_common(2))  # [('the', 2), ('cat', 1)]`,
    note: "For a file, read it first with Path('notes.txt').read_text(encoding='utf-8'). split() separates words on spaces and newlines.",
    lesson: "L22",
  },
  {
    id: "sort-records",
    pattern: /\bsort\b.*\b(?:dictionaries|dicts?|records?|rows?)\b.*\blists?\b|\bsort\b.*\blists?\b.*\b(?:dictionaries|dicts?|records?|rows?)\b/i,
    title: "Sort a list of dictionaries",
    code: `students = [
    {"name": "Ada", "score": 10},
    {"name": "Linus", "score": 14},
]
ranked = sorted(students, key=lambda row: row["score"], reverse=True)
print(ranked[0]["name"])  # Linus`,
    note: "sorted() keeps every dictionary and orders the list by the key you name. Use reverse=False for smallest first.",
    lesson: "L20",
  },
  {
    id: "sort-dict",
    pattern: /\bsort\b.*\b(?:dictionaries|dictionary|dicts?|maps?|key-value pairs?)\b/i,
    title: "Sort a dictionary by value",
    code: `scores = {"Ada": 10, "Grace": 14, "Linus": 8}
ranked = sorted(scores.items(), key=lambda pair: pair[1], reverse=True)
print(ranked)  # [('Grace', 14), ('Ada', 10), ('Linus', 8)]`,
    note: "sorted() returns a list of (key, value) pairs. Keep it as a list for display, or wrap it in dict(...) to keep dictionary lookups.",
    lesson: "L20",
  },
  {
    id: "reverse-string",
    pattern: /\breverse\b.*\b(?:string|text|word|sentence|phrase)\b/i,
    title: "Reverse a string",
    code: `text = "Python"
print(text[::-1])  # nohtyP`,
    note: "A slice with step -1 walks the string backwards. Lists have reverse(), but strings do not.",
    lesson: "L08",
  },
  {
    id: "average",
    pattern: /\b(?:average|mean)\b(?!\s+to\b).*\b(?:list|numbers|scores|values|items)\b|\b(?:sum|total)\b.*\b(?:list|numbers|scores|values|items)\b|\badd up\b.*\blist\b/i,
    title: "Sum and average a list of numbers",
    code: `scores = [4, 8, 10]

total = sum(scores)
average = total / len(scores) if scores else 0
print(total, average)  # 22 7.333333333333333`,
    note: "Check for an empty list before dividing by len(scores). Round only when you display the result.",
    lesson: "L19",
  },
  {
    id: "even-odd",
    pattern: /\b(?:check\b.*\beven\b|even or odd|odd or even)\b/i,
    title: "Check if a number is even or odd",
    code: `def even_or_odd(number):
    return "even" if number % 2 == 0 else "odd"

print(even_or_odd(7))   # odd
print(even_or_odd(10))  # even`,
    note: "number % 2 gives the remainder after division by 2. A remainder of 0 means the number is even.",
    lesson: "L06",
  },
  {
    id: "missing-file",
    pattern: /\b(?:missing|not found)\b.*\bfile\b|\bfile\b.*\b(?:missing|not found)\b/i,
    title: "Handle a missing file",
    code: `from pathlib import Path

path = Path("notes.txt")
try:
    text = path.read_text(encoding="utf-8")
except FileNotFoundError:
    print("No file at", path)
    text = ""`,
    note: "Catch FileNotFoundError when a missing file is normal. Let other errors such as PermissionError show up so you can fix them.",
    lesson: "L33",
  },
  {
    id: "sort-tuples",
    pattern: /\bsort\b.*\b(?:tuples?|pairs?)\b.*\blists?\b|\bsort\b.*\blists?\b.*\b(?:tuples?|pairs?)\b/i,
    title: "Sort a list of tuples",
    code: `pairs = [("Ada", 10), ("Grace", 14), ("Linus", 8)]\n\nby_score = sorted(pairs, key=lambda pair: pair[1], reverse=True)\nprint(by_score[0])  # ('Grace', 14)\n\nalphabetical = sorted(pairs, key=lambda pair: pair[0])\nprint(alphabetical)  # Ada first`,
    note: "sorted() makes a new list. The key function chooses which part of each tuple to compare. Without key, Python compares the first item first, then the second.",
    lesson: "L21",
  },
  {
    id: "file-exists",
    pattern: /\b(?:check|test|see|know)\b.*\bfile\b.*\bexists?\b|\bdoes\b.*\bfile\b.*\bexist\b|\bfile exists\b/i,
    title: "Check if a file exists",
    code: `from pathlib import Path\n\npath = Path("notes.txt")\nif path.exists():\n    print("Found:", path.read_text(encoding="utf-8")[:30])\nelse:\n    print("No file yet:", path)`,
    note: "Path.exists() checks without opening the file. Use path.is_file() when you need a file, or path.is_dir() for a folder.",
    lesson: "L33",
  },
  {
    id: "round-decimals",
    pattern: /\bround\b.*\b(?:decimals?|decimal places?|places?|digits?|floats?)\b|\b(?:two|2)\s+decimal/i,
    title: "Round a number to two decimals",
    code: `price = 7.456\nprint(round(price, 2))  # 7.46\nprint(f"{price:.2f}")   # 7.46\n\nprint(round(2.5))       # 2\nprint(round(3.5))       # 4`,
    note: "round(value, 2) returns a float. Use an f-string :.2f when you want exactly two digits on screen, so 7.0 prints as 7.00. Python rounds exact halves to the nearest even number.",
    lesson: "L06",
  },
  {
    id: "squares-list",
    pattern: /\b(?:list of squares|squares?|square each|square every)\b.*\b(?:list|numbers?|range|values?)\b|\b(?:list|numbers?|values?)\b.*\bsquares?\b/i,
    title: "Build a list of squares",
    code: `squares = [n * n for n in range(1, 6)]\nprint(squares)  # [1, 4, 9, 16, 25]\n\n# The same thing with a loop\nsquares = []\nfor n in range(1, 6):\n    squares.append(n * n)`,
    note: "A list comprehension builds a new list in one line: [expression for name in iterable]. range(1, 6) starts at 1 and stops before 6.",
    lesson: "L24",
  },
  {
    id: "read-file",
    pattern: /\b(?:read|open|load)\b.*\bfile\b|\bfile\b.*\b(?:read|open|load)\b/i,
    title: "Read a text file safely",
    code: `with open("notes.txt", "r", encoding="utf-8") as file:\n    text = file.read()\n\nprint(text)\n\n# Line by line, without the newline:\nwith open("notes.txt", encoding="utf-8") as file:\n    for line in file:\n        print(line.strip())`,
    note: "The with block closes the file automatically. Always pass encoding=\"utf-8\" so text behaves the same on every computer. Catch FileNotFoundError when the file may be missing.",
    lesson: "L33",
  },
  {
    id: "write-file",
    pattern: /\b(?:write|save|append)\b.*\bfile\b|\bfile\b.*\b(?:write|save|append)\b/i,
    title: "Write to a text file",
    code: `with open("notes.txt", "w", encoding="utf-8") as file:\n    file.write("line one\\n")\n    file.write("line two\\n")\n\nwith open("notes.txt", "a", encoding="utf-8") as file:\n    file.write("line three\\n")`,
    note: "\"w\" replaces the file; \"a\" appends to the end. Use \"x\" when the file must not already exist.",
    lesson: "L33",
  },
  {
    id: "json-file",
    pattern: /\bjson\b/i,
    title: "Save and load JSON",
    code: `import json\n\ndata = {"name": "Mia", "scores": [4, 8, 10]}\n\nwith open("data.json", "w", encoding="utf-8") as file:\n    json.dump(data, file, indent=2)\n\nwith open("data.json", encoding="utf-8") as file:\n    loaded = json.load(file)\n\nprint(loaded["name"])  # Mia`,
    note: "json.dump writes to a file; json.dumps returns a string. JSON keys are strings and tuples become lists.",
    lesson: "L34",
  },
  {
    id: "csv-file",
    pattern: /\bcsv\b/i,
    title: "Read and write CSV",
    code: `import csv\n\nwith open("scores.csv", "w", newline="", encoding="utf-8") as file:\n    writer = csv.writer(file)\n    writer.writerow(["name", "score"])\n    writer.writerow(["Mia", 10])\n\nwith open("scores.csv", newline="", encoding="utf-8") as file:\n    for row in csv.DictReader(file):\n        print(row["name"], row["score"])`,
    note: "Use newline=\"\" with csv files on Windows. DictReader gives each row as a dictionary keyed by the header.",
    lesson: "L34",
  },
  {
    id: "count-words",
    pattern: /\bcount\b.*\bwords?\b|\bword count\b/i,
    title: "Count words in a text or file",
    code: `from collections import Counter\n\ntext = "the cat and the hat"\nwords = text.lower().split()\ncounts = Counter(words)\nprint(counts.most_common(2))  # [('the', 2), ('cat', 1)]\nprint(len(words))              # 5`,
    note: "split() breaks on whitespace. For a file, read it first and pass the text to the same code.",
    lesson: "L22",
  },
  {
    id: "factorial",
    pattern: /\bfactorial\b/i,
    title: "Calculate a factorial",
    code: `def factorial(n):\n    if n < 0:\n        raise ValueError("n must be 0 or more")\n    result = 1\n    for value in range(2, n + 1):\n        result *= value\n    return result\n\nprint(factorial(5))  # 120`,
    note: "A loop avoids recursion limits. math.factorial(n) is built in for real code.",
    lesson: "L25",
  },
  {
    id: "fibonacci",
    pattern: /\bfibonacci\b/i,
    title: "Generate Fibonacci numbers",
    code: `def fibonacci(count):\n    a, b = 0, 1\n    result = []\n    for _ in range(count):\n        result.append(a)\n        a, b = b, a + b\n    return result\n\nprint(fibonacci(8))  # [0, 1, 1, 2, 3, 5, 8, 13]`,
    note: "Keeping the last two values makes this O(n). Naive recursion repeats the same work many times.",
    lesson: "L15",
  },
  {
    id: "prime",
    pattern: /\bprime\b/i,
    title: "Check if a number is prime",
    code: `def is_prime(n):\n    if n < 2:\n        return False\n    for divisor in range(2, int(n ** 0.5) + 1):\n        if n % divisor == 0:\n            return False\n    return True\n\nprint(is_prime(17))  # True\nprint(is_prime(18))  # False`,
    note: "Only check divisors up to the square root: if a factor exists, one factor is at most sqrt(n).",
    lesson: "L15",
  },
  {
    id: "sort-dict-value",
    pattern: /\bsort\b.*\b(?:dictionary|dict)\b.*\b(?:value|values|score|scores)\b|\bsort\b.*\b(?:dictionary|dict)\b/i,
    title: "Sort a dictionary by value",
    code: `scores = {"Mia": 14, "Leo": 9, "Ava": 12}\n\nranked = sorted(scores.items(), key=lambda pair: pair[1], reverse=True)\nprint(ranked)  # [('Mia', 14), ('Ava', 12), ('Leo', 9)]\n\nfor name, score in ranked:\n    print(name, score)`,
    note: "sorted() returns a list of (key, value) tuples. Use reverse=True for highest first.",
    lesson: "L22",
  },
  {
    id: "reverse-string",
    pattern: /\breverse\b.*\b(?:string|text|word|sentence)\b|\b(?:string|text|word)\b.*\breverse\b/i,
    title: "Reverse a string",
    code: `text = "Python"\nprint(text[::-1])  # nohtyP\n\n# Without slicing:\nprint("".join(reversed(text)))  # nohtyP`,
    note: "[::-1] walks from the end to the start with step -1 and returns a new string.",
    lesson: "L08",
  },
  {
    id: "remove-duplicates",
    pattern: /\b(?:remove|drop|delete)\s+(?:the\s+)?duplicates?\b/i,
    title: "Remove duplicates from a list",
    code: `items = [3, 1, 2, 3, 1]\nunique = list(dict.fromkeys(items))\nprint(unique)  # [3, 1, 2]\n\n# Fast membership, order not kept:\nprint(set(items))  # {1, 2, 3}`,
    note: "dict.fromkeys keeps the first-seen order. A set is faster when order does not matter.",
    lesson: "L23",
  },
  {
    id: "min-max",
    pattern: /\b(?:largest|smallest|biggest|highest|lowest|max|min)\b.*\b(?:list|numbers?|values?|scores?)\b/i,
    title: "Find the largest and smallest value",
    code: `numbers = [4, 9, 2, 7]\nprint(max(numbers))  # 9\nprint(min(numbers))  # 2\nprint(sum(numbers) / len(numbers))  # 5.5`,
    note: "max() and min() work on any non-empty list of comparable values. Guard an empty list before calling them.",
    lesson: "L18",
  },
  {
    id: "even-odd",
    pattern: /\b(?:even|odd)\b.*\b(?:number|check|function|code)\b|\bcheck\b.*\b(?:even|odd)\b/i,
    title: "Check if a number is even or odd",
    code: `def even_or_odd(n):\n    return "even" if n % 2 == 0 else "odd"\n\nprint(even_or_odd(7))   # odd\nprint(even_or_odd(10))  # even`,
    note: "n % 2 is the remainder after dividing by 2. A remainder of 0 means even.",
    lesson: "L06",
  },
  {
    id: "multiplication-table",
    pattern: /\bmultiplication table\b/i,
    title: "Print a multiplication table",
    code: `for row in range(1, 6):\n    line = []\n    for col in range(1, 6):\n        line.append(f"{row * col:3}")\n    print("".join(line))`,
    note: "The outer loop picks the row and the inner loop builds each line. f\"{value:3}\" pads to three characters.",
    lesson: "L17",
  },
  {
    id: "godot-move",
    pattern: /\b(?:move|movement|walk)\b.*\b(?:character|player|sprite|node)\b|\b(?:character|player)\b.*\b(?:move|movement|walk)\b/i,
    title: "Move a character in Godot 4",
    code: `extends CharacterBody2D\n\n@export var speed: float = 220.0\n\nfunc _physics_process(delta: float) -> void:\n    var direction := Input.get_vector("move_left", "move_right", "move_up", "move_down")\n    velocity = direction * speed\n    move_and_slide()`,
    note: "Add move_left, move_right, move_up and move_down in Project Settings → Input Map. get_vector handles diagonals without making them faster.",
    lesson: "G05",
  },
  {
    id: "godot-timer",
    pattern: /\b(?:timer|spawn|spawning)\b.*\b(?:godot|enemy|coin|node|scene)\b|\b(?:godot|enemy|coin)\b.*\b(?:timer|spawn|spawning)\b/i,
    title: "Spawn objects with a Timer in Godot",
    code: `@export var coin_scene: PackedScene\n@onready var timer: Timer = $SpawnTimer\n\nfunc _ready() -> void:\n    timer.timeout.connect(_on_timer_timeout)\n    timer.start()\n\nfunc _on_timer_timeout() -> void:\n    var coin := coin_scene.instantiate()\n    add_child(coin)\n    coin.position = Vector2(randf_range(40, 600), 40)`,
    note: "Connect the timeout signal once in _ready. Instantiate the scene, add it to the tree, then set its position.",
    lesson: "G10",
  },
  {
    id: "center-text",
    pattern: /\bcenter\b.*\b(?:text|string|word|title|heading)\b|\b(?:text|string|word)\b.*\bcenter\b/i,
    title: "Center text in the terminal",
    code: `title = "Code Companion"
width = 30

print(title.center(width, "-"))
print(f"{title:^30}")
print(f"{'left':<10}{'middle':^10}{'right':>10}")`,
    note: "str.center(width, fill) pads both sides. In an f-string, :^30 centres inside a field of 30 characters.",
    lesson: "L08",
  },
  {
    id: "count-vowels",
    pattern: /\bcount\b.*\bvowels?\b|\b(?:number of|how many)\b.*\bvowels?\b/i,
    title: "Count vowels in a string",
    code: `def count_vowels(text):
    return sum(1 for ch in text.lower() if ch in "aeiou")

print(count_vowels("Code Companion"))  # 6`,
    note: "Lowercase the text first, then add 1 for each character in the vowel set. sum() totals the True values.",
    lesson: "L15",
  },
  {
    id: "leap-year",
    pattern: /\bleap year\b/i,
    title: "Check if a year is a leap year",
    code: `def is_leap(year):
    return year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)

print(is_leap(2024))  # True
print(is_leap(1900))  # False`,
    note: "A year divides by 4, except century years that do not divide by 400.",
    lesson: "L12",
  },
  {
    id: "anagram",
    pattern: /\banagram\b/i,
    title: "Check if two words are anagrams",
    code: `def is_anagram(first, second):
    clean = lambda text: sorted(ch.lower() for ch in text if ch.isalnum())
    return clean(first) == clean(second)

print(is_anagram("listen", "silent"))  # True`,
    note: "Two words are anagrams when their sorted letters match. sorted() returns a list you can compare directly.",
    lesson: "L23",
  },
  {
    id: "binary-search",
    pattern: /\bbinary search\b/i,
    title: "Binary search a sorted list",
    code: `def binary_search(items, target):
    low, high = 0, len(items) - 1
    while low <= high:
        middle = (low + high) // 2
        if items[middle] == target:
            return middle
        if items[middle] < target:
            low = middle + 1
        else:
            high = middle - 1
    return -1

print(binary_search([1, 3, 5, 7, 9], 7))  # 3`,
    note: "The list must be sorted. Each step throws away half of the remaining range, so the work grows like log n.",
    lesson: "L14",
  },
  {
    id: "sum-digits",
    pattern: /\bsum\b.*\bdigits?\b|\bdigits?\b.*\bsum\b/i,
    title: "Sum the digits of a number",
    code: `def digit_sum(number):
    return sum(int(digit) for digit in str(abs(number)))

print(digit_sum(472))  # 13`,
    note: "Convert the number to text so you can loop over each character, then turn each character back into an integer.",
    lesson: "L11",
  },
  {
    id: "temperature",
    pattern: /\b(?:celsius|fahrenheit|temperature)\b.*\b(?:convert|conversion|formula|calculate)\b|\bconvert\b.*\b(?:celsius|fahrenheit|temperature)\b/i,
    title: "Convert Celsius and Fahrenheit",
    code: `def celsius_to_fahrenheit(celsius):
    return celsius * 9 / 5 + 32

def fahrenheit_to_celsius(fahrenheit):
    return (fahrenheit - 32) * 5 / 9

print(celsius_to_fahrenheit(100))  # 212.0
print(fahrenheit_to_celsius(32))   # 0.0`,
    note: "Keep the formulas in tiny functions so you can test both directions. round(value, 1) gives one decimal place.",
    lesson: "L06",
  },
  {
    id: "countdown",
    pattern: /\b(?:countdown|count down)\b|\b(?:python|py)\b[\s\S]*\b(?:timer|stopwatch)\b|\b(?:make|create|build|write|code)\b[\s\S]{0,30}\b(?:timer|stopwatch)\b/i,
    title: "Make a countdown timer",
    code: `import time

for seconds in range(5, 0, -1):
    print(seconds)
    time.sleep(1)

print("Go!")`,
    note: "range(5, 0, -1) counts down because the step is -1. time.sleep(1) waits one second; use 3 in the playground so it finishes fast.",
    lesson: "L15",
  },
  {
    id: "simple-login",
    pattern: /\blogin\b|\bsign[- ]?in\b/i,
    title: "A simple login check (learning example)",
    code: `users = {"ada": "correct-horse"}

username = input("Username: ").strip().lower()
password = input("Password: ")

if username in users and users[username] == password:
    print(f"Welcome, {username}!")
else:
    print("Wrong username or password.")`,
    note: "This is for practice only: it stores the password as plain text. Real apps store a salted hash, never the password, and limit attempts. Do not use this code for a real login.",
    lesson: "L22",
  },
  {
    id: "password-hash",
    pattern: /\bhash\b.*\bpassword\b|\bpassword\b.*\bhash\b/i,
    title: "Hash a password safely",
    code: `import hashlib
import secrets

password = "correct-horse"
salt = secrets.token_bytes(16)
stored = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 150000)

check = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 150000)
print(check == stored)  # True`,
    note: "Store the salt and the hash, never the password. Prefer a dedicated library such as argon2-cffi for real accounts.",
    lesson: "L34",
  },
]);

const PRACTICE_TASKS = Object.freeze([
  {
    id: "lists",
    pattern: /\b(?:lists?|arrays?|sum|average|prices?)\b/i,
    title: "Shopping list cleanup",
    lesson: "L19",
    task: "You have a list of prices. Build a new list with only prices under 10, then print it with the total.",
    starter: `prices = [4, 12, 7, 18, 3, 9]\n\n# Build a new list named cheap.\ncheap = []\n\n# Print the list and sum(cheap).\n`,
    check: "Expected output: `[4, 7, 3, 9] 23`. Count the items: there should be four.",
    stretch: "Change the limit to 8, add `6` to prices, and check the new total.",
  },
  {
    id: "functions",
    pattern: /\b(?:functions?|defs?|returns?|parameters?)\b/i,
    title: "Build a score formatter",
    lesson: "L27",
    task: "Write a function `is_even(n)` that returns True when n is even and False otherwise. Print it for 4 and 7.",
    starter: `def is_even(n):\n    # Return True for even numbers, False for odd.\n    pass\n\nprint(is_even(4))\nprint(is_even(7))\n`,
    check: "Expected output: `True` on the first line and `False` on the second.",
    stretch: "Add a second function `grade(score)` that returns `\"pass\"` at 50 or more and `\"retry\"` below 50.",
  },
  {
    id: "loops",
    pattern: /\b(?:loops?|for loop|while|range|repeat|iteration)\b/i,
    title: "Vowel hunter",
    lesson: "L15",
    task: "Use a for loop to print only the vowels in the word `python`.",
    starter: `word = "python"\nfor letter in word:\n    # Print letter only if it is a vowel.\n    pass\n`,
    check: "Expected output: `o`.",
    stretch: "Count the vowels instead, then print the count with an f-string.",
  },
  {
    id: "dicts",
    pattern: /\b(?:dicts?|dictionaries|dictionary|keys?|values?)\b/i,
    title: "Safe stock lookup",
    lesson: "L22",
    task: "Read a stock dictionary with `get()`. Print how many cups of tea and how many coffees are in stock without crashing when a key is missing.",
    starter: `stock = {"tea": 4}\n\nprint("tea:", stock.get("tea", 0))\n# Now print coffee with a safe default.\n`,
    check: "Expected output: `tea: 4` and `coffee: 0`.",
    stretch: "Add two to the tea count and print the updated dictionary.",
  },
  {
    id: "strings",
    pattern: /\b(?:strings?|text|words?|slicing)\b/i,
    title: "Clean name badge",
    lesson: "L08",
    task: "Take a name with extra spaces, clean it, and print a greeting in title case with an f-string.",
    starter: `raw = "  ada lovelace  "\n\n# strip(), title() and an f-string go here.\n`,
    check: "Expected output: `Hello, Ada Lovelace!`.",
    stretch: "Print just the first letter and the length of the cleaned name.",
  },
  {
    id: "files",
    pattern: /\b(?:files?|csv|json|read|write|save)\b/i,
    title: "Two-line notebook",
    lesson: "L33",
    task: "Write two lines to `notes.txt` with a `with` block, then read them back and print the line count.",
    starter: `# Write "line one" and "line two" to notes.txt.\n# Read the file back and print len(lines).\n`,
    check: "Expected output: `2`.",
    stretch: "Append a third line with mode `\"a\"` and check the count again.",
  },
  {
    id: "errors",
    pattern: /\b(?:errors?|exceptions?|try|except|crash)\b/i,
    title: "Friendly number input",
    lesson: "L32",
    task: "Convert `text = \"abc\"` with `int()`. Catch ValueError and print a clear message instead of crashing.",
    starter: `text = "abc"\n\ntry:\n    number = int(text)\nexcept ValueError:\n    # Print a friendly message.\n    pass\n`,
    check: "Expected output: `Please enter a whole number.` with no traceback.",
    stretch: "Set text to `\"12\"` and print `number + 1` in the success path.",
  },
  {
    id: "oop",
    pattern: /\b(?:classes?|objects?|oop|methods?)\b/i,
    title: "Book card",
    lesson: "L36",
    task: "Make a `Book` class with `title` and `pages`, add a `summary()` method, and print the summary for one object.",
    starter: `class Book:\n    def __init__(self, title, pages):\n        # Store title and pages on self.\n        pass\n\n    def summary(self):\n        # Return a short sentence.\n        pass\n\nbook = Book("Python Basics", 120)\nprint(book.summary())\n`,
    check: "Expected: a sentence that includes `Python Basics` and `120`.",
    stretch: "Create a second Book and change one page count after it is made.",
  },
  {
    id: "godot",
    pattern: /\b(?:godot|gdscript|game|player|scene|node)\b/i,
    title: "Move the player",
    lesson: "G05",
    lang: "gdscript",
    task: "Attach a script to a CharacterBody2D and move it with the arrow keys.",
    starter: `extends CharacterBody2D\n\nfunc _physics_process(delta):\n    var direction = Input.get_vector("ui_left", "ui_right", "ui_up", "ui_down")\n    # Set velocity, then call move_and_slide().\n    pass\n`,
    check: "Run the scene with F6. The player moves smoothly with the arrow keys.",
    stretch: "Give the player a higher speed with an exported variable.",
  },
]);

/**
 * Build the course index. This is the model's training step: it indexes the
 * course into weighted passages, learns a concept lexicon from every term,
 * and keeps the extra weight of titles and definitions.
 */
export function buildLocalModel({ lessons = [], godotLessons = [], homework = [], offlineWords: offlineData = null, offlineCommon: offlineCommonData = null } = {}) {
  const raw = [];
  for (const lesson of lessons) lessonPassages(raw, lesson, "python");
  for (const lesson of godotLessons) lessonPassages(raw, lesson, "godot");
  for (const item of homework) homeworkPassages(raw, item);

  const seen = new Set();
  const passages = [];
  const df = new Map();
  for (const passage of raw) {
    const key = `${passage.source}|${normalize(passage.text)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const tokens = tokenize(passage.text);
    if (tokens.length < 3) continue;
    const tf = countTokens(tokens);
    const titleTokens = new Set(tokenize(passage.lessonTitle || ""));
    const termTokens = new Set(tokenize(passage.term || ""));
    for (const token of titleTokens) tf.set(token, (tf.get(token) || 0) + 1.4);
    for (const token of termTokens) tf.set(token, (tf.get(token) || 0) + 2.2);
    const prepared = {
      ...passage,
      order: passages.length,
      tf,
      titleTokens,
      termTokens,
      tokenCount: Math.max(8, tokens.length),
      norm: normalize(passage.text),
    };
    passages.push(prepared);
    for (const token of tf.keys()) df.set(token, (df.get(token) || 0) + 1);
  }

  const total = passages.length;
  const idf = new Map();
  for (const [token, count] of df) {
    idf.set(token, Math.log((total + 1) / (count + 0.5)) + 0.35);
  }

  // A concept lexicon from every course term. A duplicate term that names a
  // lesson title is the better entry ("Functions: ..." beats "print is a function").
  const lexicon = new Map();
  for (const passage of passages) {
    if (passage.kind !== "term" || !passage.term) continue;
    const key = normalize(passage.term);
    const entry = {
      term: passage.term,
      def: passage.definition,
      lessonId: passage.id,
      lessonTitle: passage.lessonTitle,
      href: passage.href,
      source: passage.source,
      track: passage.track,
      tokens: [...new Set(tokenize(passage.term))],
      title: normalize(passage.term),
    };
    const existing = lexicon.get(key);
    if (!existing) { lexicon.set(key, entry); continue; }
    const titleMentions = normalize(passage.lessonTitle).includes(key);
    if (existing.track !== passage.track) {
      // Shared words ("loop", "condition", "array") exist on both tracks.
      // Keep both entries: conceptMatches picks the track the question uses.
      const variants = existing.variants || (existing.variants = []);
      const priorIndex = variants.findIndex((item) => item.track === passage.track);
      if (priorIndex < 0) variants.push(entry);
      else if (titleMentions && !normalize(variants[priorIndex].lessonTitle).includes(key)) variants[priorIndex] = entry;
      continue;
    }
    const oldTitleMentions = normalize(existing.lessonTitle).includes(key);
    if (titleMentions && !oldTitleMentions) lexicon.set(key, entry);
  }
  const allLessons = [...lessons, ...godotLessons];
  const lessonById = new Map(allLessons.map((lesson) => [lesson.id, lesson]));
  let extraConcepts = 0;
  for (const item of EXTRA_CONCEPTS) {
    const related = item.lesson ? lessonById.get(item.lesson) : null;
    const names = [item.term, ...(item.aliases || [])];
    let added = false;
    for (const name of names) {
      const key = normalize(name);
      // The course always wins. Extra knowledge only fills a real gap.
      if (lexicon.has(key)) continue;
      lexicon.set(key, {
        term: item.term,
        def: item.def,
        curated: true,
        code: item.code,
        lang: item.lang || "python",
        note: item.note || "",
        lessonId: related?.id || "",
        lessonTitle: related?.title || "",
        href: related ? `#/lesson/${related.id}` : "",
        source: `extra:${item.term}`,
        track: related?.track === "godot" || item.lang === "gdscript" ? "godot" : "python",
        tokens: [...new Set(tokenize(`${item.term} ${name}`))],
        title: key,
      });
      added = true;
    }
    if (added) extraConcepts += 1;
  }

  // Compile each concept pattern once. A question runs many matches, so this
  // keeps replies fast without changing what is matched. Include curated
  // extras and every track variant.
  const allLexiconEntries = [];
  for (const entry of lexicon.values()) {
    allLexiconEntries.push(entry, ...(entry.variants || []));
  }
  for (const entry of allLexiconEntries) {
    if (!entry.term || entry.term.length > 42) continue;
    const parts = entry.title.match(/[a-z0-9+#=.]+/g) || [];
    if (!parts.length) continue;
    const head = parts.slice(0, -1).map(escapeRegExp).join("[- ]+");
    const last = parts[parts.length - 1];
    const tail = last.endsWith("y")
      ? `${escapeRegExp(last.slice(0, -1))}(?:y|ies)`
      : `${escapeRegExp(last)}(?:s|es)?`;
    entry.regex = new RegExp(`(^|[^a-z0-9])${head ? `${head}[- ]+` : ""}${tail}($|[^a-z0-9])`, "i");
  }

  // A spell fix must put back a real word, not a stem: "tupel" becomes "tuple".
  const surface = new Map();
  for (const entry of lexicon.values()) {
    for (const raw of String(entry.term).match(/[a-z0-9+#=.]+/gi) || []) surface.set(stem(raw), raw.toLowerCase());
  }
  // CharacterBody2D and PackedScene are often typed as one lower-case word.
  const compounds = new Map();
  for (const entry of lexicon.values()) {
    const compact = String(entry.term).toLowerCase().replace(/[^a-z0-9]/g, "");
    if (compact.length >= 6 && !compounds.has(compact)) compounds.set(compact, entry);
  }

  // A small course question bank. It routes objective and step questions to
  // the exact passage that teaches them, without adding answer passages.
  const titles = new Map();
  const quizzes = new Map();
  const homeworkTitles = homework
    .map((item) => ({ id: item.id, href: `#/homework/${item.id}`, key: titleKey(item.title).replace(/\s+/g, "") }))
    .filter((item) => item.key.length >= 6)
    .sort((a, b) => b.key.length - a.key.length);
  const training = [];
  const seenTraining = new Set();
  for (const lesson of allLessons) {
    const href = `#/lesson/${lesson.id}`;
    const fullTitle = String(lesson.title || "").trim();
    const baseTitle = fullTitle.split(":")[0].trim();
    for (const title of [baseTitle, fullTitle]) {
      const key = titleKey(title);
      if (key.length >= 4) {
        const hit = titles.get(key);
        if (!hit) titles.set(key, { id: lesson.id, href, title: fullTitle });
        else if (hit.id !== lesson.id && !(hit.also || []).some((item) => item.id === lesson.id)) {
          if (!hit.also) hit.also = [];
          hit.also.push({ id: lesson.id, href, title: fullTitle });
        }
      }
    }
    for (const [index, quiz] of (lesson.quiz || []).entries()) {
      if (!quiz?.q) continue;
      const key = quizKey(quiz.q);
      if (!key || quizzes.has(key)) continue;
      quizzes.set(key, { ...quiz, index, id: lesson.id, href, title: fullTitle });
    }
    for (const item of trainingQuestions(lesson)) {
      const tokens = [...new Set(tokenize(item.q))];
      if (!tokens.length) continue;
      const key = `${lesson.id}|${item.type}|${tokens.join(" ")}`;
      if (seenTraining.has(key)) continue;
      seenTraining.add(key);
      training.push({ id: lesson.id, href, title: fullTitle, type: item.type, source: item.source, tokens: new Set(tokens) });
    }
  }

  // Lookup tables keep each question off a full scan of every passage.
  const byToken = new Map();
  const byLesson = new Map();
  for (const passage of passages) {
    for (const token of passage.tf.keys()) {
      const list = byToken.get(token);
      if (list) list.push(passage);
      else byToken.set(token, [passage]);
    }
    const lessonList = byLesson.get(passage.id);
    if (lessonList) lessonList.push(passage);
    else byLesson.set(passage.id, [passage]);
  }

  // Curated concept words must survive typo repair and count as known words.
  const extraVocabulary = new Set();
  for (const entry of lexicon.values()) {
    if (entry.curated) for (const token of entry.tokens) extraVocabulary.add(token);
  }

  const avgLength = passages.reduce((sum, passage) => sum + passage.tokenCount, 0) / Math.max(1, total);
  const offlineWords = offlineData ? new Map(Object.entries(offlineData)) : null;
  const commonWords = new Set(offlineCommonData || []);

  return {
    ...LOCAL_MODEL,
    passages,
    byToken,
    byLesson,
    idf,
    lexicon,
    vocabulary: new Set([...idf.keys(), ...extraVocabulary]),
    surface,
    offlineWords,
    commonWords,
    compounds,
    titles,
    quizzes,
    homeworkTitles,
    training,
    avgLength,
    stats: {
      passages: total,
      terms: idf.size,
      concepts: lexicon.size,
      extraConcepts,
      lessons: lessons.length + godotLessons.length,
      homework: homework.length,
      offlineWords: offlineWords?.size || 0,
      commonWords: commonWords.size,
      training: training.length,
      quizzes: quizzes.size,
    },
    builtAt: Date.now(),
  };
}

let offlineLoad = null;

/**
 * Load the word bank (definitions and the recognition list) on the first
 * Refine AI open. Course answers work without it.
 */
export async function loadOfflineWords(model) {
  if (!model) return null;
  if (model.offlineWords?.size && model.commonWords?.size) return model;
  if (!offlineLoad) {
    offlineLoad = Promise.all([
      import("./data/offline-common.js"),
      import("./data/offline-words.js"),
    ]).then(([{ OFFLINE_COMMON }, { OFFLINE_WORDS }]) => ({ OFFLINE_COMMON, OFFLINE_WORDS }));
  }
  try {
    const bank = await offlineLoad;
    model.commonWords = new Set(bank.OFFLINE_COMMON);
    model.offlineWords = new Map(Object.entries(bank.OFFLINE_WORDS));
    model.stats.commonWords = model.commonWords.size;
    model.stats.offlineWords = model.offlineWords.size;
    return model;
  } catch (error) {
    offlineLoad = null;
    throw error;
  }
}

function conceptMatches(model, text) {
  const padded = ` ${normalize(text).replace(/[^a-z0-9=+. ]+/g, " ").replace(/\s+/g, " ").trim()} `;
  const found = [];
  const tokens = tokenize(text);
  const track = detectTrack(tokens);
  const wantGodot = track === "godot" || (track !== "python" && GODOT_PROMPT_WORDS.test(String(text || "")));
  const preferPython = preferPythonPrompt(text, track);
  for (const base of model.lexicon.values()) {
    const entries = base.variants?.length ? [base, ...base.variants] : [base];
    const entry = wantGodot
      ? (entries.find((item) => item.track === "godot") || base)
      : (entries.find((item) => item.track !== "godot") || base);
    // A shared programming word without a Godot signal stays on the Python
    // track ("What is a loop?"), while a Godot-only term (viewport) answers a
    // plain question about it and "How do I use loop?" may reach G27.
    if (preferPython && entry.track === "godot" && SHARED_PROGRAMMING_TERMS.has(normalize(entry.term))
      && !genericGodotAllowed(text, track)) continue;
    if (!entry.regex) continue;
    const match = entry.regex.exec(padded);
    if (!match) continue;
    const start = match.index + match[1].length;
    const end = match.index + match[0].length - match[2].length;
    found.push({ entry, at: start, end });
  }
  found.sort((a, b) => a.at - b.at || (b.end - b.at) - (a.end - a.at)
    || Number(a.entry.term.endsWith("()")) - Number(b.entry.term.endsWith("()"))
    || b.entry.title.length - a.entry.title.length);
  // "race condition" already names the phrase; do not also match the shorter
  // course term "condition" inside it.
  const kept = [];
  for (const item of found) {
    const inside = kept.some((outer) => item.at >= outer.at && item.end <= outer.end
      && (item.end - item.at) < (outer.end - outer.at));
    if (!inside) kept.push(item);
  }
  return kept;
}

// ---------------------------------------------------------------------------
// Code errors. Each entry matches a real message, names the likely cause and
// shows the smallest fix. An unknown error is not guessed; it stays with the
// normal course answer. These answers came from patterns in good assistant
// answers: cause, fix, one small example, then the lesson.
// ---------------------------------------------------------------------------

const PYTHON_ERRORS = Object.freeze([
  {
    name: "UnboundLocalError",
    pattern: /\bUnboundLocalError\b/i,
    what: "A function used a local name before it gave that name a value.",
    why: "One assignment inside the function makes the name local for the whole function, even on a line above the assignment.",
    fix: "Give the local name a value first, or pass the value in as a parameter. Avoid `global` unless you truly need it.",
    code: `def show():
    total = 0  # give the local name a value first
    return total

print(show())`,
    lessons: ["L31", "L43"],
  },
  {
    name: "NameError",
    pattern: /\bNameError\b|\bname ['"][^'"]+['"] is not defined\b/i,
    what: "Python reached a name that does not exist yet.",
    why: "The name is misspelled, it is defined later, or it lives inside another function.",
    fix: "Define it before the line that uses it, or pass it into the function as an argument.",
    code: `score = 0
print(score)  # define the name first

def show(total):
    print(total)  # the value arrives as an argument

show(score)`,
    lessons: ["L31", "L43"],
  },
  {
    name: "TypeError",
    pattern: /\bTypeError\b|\bunsupported operand type\b|\bcan only concatenate\b|\bnot callable\b/i,
    what: "A value has the wrong type for this operation.",
    why: "Text met a number, or you called something that is not a function. `input()` returns text, so `age + 1` fails until you convert it.",
    fix: "Convert at the edge with `int()`, `float()` or `str()`, then check the value with `print(repr(value))`.",
    code: `age_text = input("Age: ")
age = int(age_text)
print(age + 1)`,
    lessons: ["L11", "L31"],
  },
  {
    name: "IndexError",
    pattern: /\bIndexError\b|\b(?:list|string|tuple) index out of range\b/i,
    what: "An index points outside the sequence. Python says `list index out of range`.",
    why: "The sequence is shorter than the index. Python starts at 0, so a list of three items has indexes 0, 1 and 2.",
    fix: "Check the length first, or use `-1` for the last item. A loop over `items` avoids the index in most cases.",
    code: `items = [10, 20, 30]
if items:
    print(items[-1])  # the last item, safely

for item in items:
    print(item)  # no index needed`,
    lessons: ["L31", "L18"],
  },
  {
    name: "KeyError",
    pattern: /\bKeyError\b/i,
    what: "The dictionary does not have that key.",
    why: "`scores[\"Ada\"]` crashes when `Ada` was never added. A missing key is not the same as a key with a value of `None`.",
    fix: "Check with `key in scores`, or use `scores.get(key, default)` when a missing key is normal.",
    code: `scores = {"Ada": 10}
if "Ada" in scores:
    print(scores["Ada"])

print(scores.get("Grace", 0))  # a safe default`,
    lessons: ["L22", "L31"],
  },
  {
    name: "ValueError",
    pattern: /\bValueError\b|\binvalid literal for int\b/i,
    what: "The value has the right type but a bad value.",
    why: "`int(\"hello\")` cannot become a number, and `int(\"4.5\")` fails too. Text input often causes this.",
    fix: "Validate the input and catch the specific error. For decimals, use `float()`; for whole numbers, use `int()`.",
    code: `text = "42"
try:
    number = int(text)
except ValueError:
    print("Not a whole number:", text)
else:
    print(number + 1)`,
    lessons: ["L31", "L11"],
  },
  {
    name: "ZeroDivisionError",
    pattern: /\bZeroDivisionError\b|\bdivision by zero\b/i,
    what: "The program tried to divide by zero.",
    why: "A count or a length was 0 when it should have been above 0. Python raises an error instead of returning infinity.",
    fix: "Guard the divisor before the division, and decide what the result should be for zero.",
    code: `def share(total, people):
    if people == 0:
        return 0
    return total / people

print(share(10, 0))`,
    lessons: ["L31", "L30"],
  },
  {
    name: "AttributeError",
    pattern: /\bAttributeError\b|\bhas no attribute\b/i,
    what: "The value does not have that attribute or method.",
    why: "The name is misspelled, the object is `None`, or this type never had that method. `None.upper()` and `list.apend()` both fail.",
    fix: "Check for `None` first, then check the spelling and the type. Use `dir(value)` or the docs when you are unsure.",
    code: `name = None
if name is not None:
    print(name.upper())

items = [1, 2]
items.append(3)  # append, not apend
print(items)`,
    lessons: ["L31", "L19"],
  },
  {
    name: "IndentationError",
    pattern: /\bIndentationError\b|\bunexpected indent\b|\bexpected an indented block\b/i,
    what: "The spaces at the start of a line do not match the block above it.",
    why: "Python uses indentation to show which lines belong together. A mix of tabs and spaces, or one missing space, breaks the block.",
    fix: "Use four spaces for each level. Do not mix tabs and spaces. Keep the body of `if`, `for`, `def` and `try` indented one level.",
    code: `def greet(name):
    if name:
        return f"Hello, {name}"
    return "Hello"

print(greet("Ada"))`,
    lessons: ["L31", "L04"],
  },
  {
    name: "SyntaxError",
    pattern: /\bSyntaxError\b|\binvalid syntax\b|\bexpected ':'\b/i,
    what: "Python could not parse the line.",
    why: "A colon, bracket, quote or comma is missing. The error often points at the line after the real mistake.",
    fix: "Read the line above the caret too. End every `if`, `for`, `while`, `def`, `class`, `try` and `except` header with a colon.",
    code: `for i in range(3):
    print(i)

if i == 2:
    print("Done")`,
    lessons: ["L31", "L43"],
  },
  {
    name: "ModuleNotFoundError",
    pattern: /\bModuleNotFoundError\b|\bNo module named\b/i,
    what: "Python cannot find the module you imported.",
    why: "The package is not installed, the name is misspelled, or you are using a different Python environment.",
    fix: "Install the package in the same environment that runs the script, then import it by its real name.",
    code: `python -m pip install requests`,
    extra: `import requests
print(requests.__version__)`,
    lang: "bash",
    lessons: ["L35", "L31"],
  },
  {
    name: "FileNotFoundError",
    pattern: /\bFileNotFoundError\b|\bNo such file or directory\b/i,
    what: "The path does not point to a real file.",
    why: "The file is in another folder, the name has a typo, or the current working directory is not the one you expect.",
    fix: "Build the path from the script file with `Path(__file__).with_name(...)`, then print the path before you open it.",
    code: `from pathlib import Path

path = Path(__file__).with_name("notes.txt")
print(path)
print(path.read_text(encoding="utf-8"))`,
    lessons: ["L33", "L31"],
  },
  {
    name: "RecursionError",
    pattern: /\bRecursionError\b|\bmaximum recursion depth\b/i,
    what: "A function called itself too many times.",
    why: "The base case is missing, or the input never gets smaller, so the function never stops.",
    fix: "Add a base case and make the recursive call use a smaller value. Test the smallest case first.",
    code: `def countdown(n):
    if n <= 0:  # the base case stops the calls
        return
    print(n)
    countdown(n - 1)

countdown(3)`,
    lessons: ["L31", "L43"],
  },
  {
    name: "ImportError",
    pattern: /\bImportError\b|cannot import name/i,
    what: "Python found the module but not the name you asked for.",
    why: "The name is spelled differently, it lives in a submodule, or the installed package is an old version.",
    fix: "Check the spelling and the package docs. Use `from package import name` only for names the package exports, and upgrade the package if the name is new.",
    code: `# Check what the module really exports:\nimport math\nprint([name for name in dir(math) if "sqrt" in name])  # ['sqrt']`,
    lessons: ["L35", "L31"],
  },
  {
    name: "PermissionError",
    pattern: /\bPermissionError\b|permission denied/i,
    what: "The operating system refused access to a file or folder.",
    why: "The file is open in another program, the path is a protected folder, or the account lacks permission.",
    fix: "Close the program using the file, write to a folder you own such as the project folder, and check the path. Do not run everything as administrator.",
    code: `from pathlib import Path\n\npath = Path("notes.txt")\ntry:\n    path.write_text("hello", encoding="utf-8")\nexcept PermissionError:\n    print("Close the file or choose another folder:", path.resolve())`,
    lessons: ["L33", "L31"],
  },
  {
    name: "StopIteration",
    pattern: /\bStopIteration\b/i,
    what: "next() was called on an iterator that has no more items.",
    why: "The loop or iterator ran out, or next() was called more times than there are values.",
    fix: "Pass a default to next(iterator, default), or use a for loop which stops cleanly.",
    code: `items = iter([1, 2])\nprint(next(items))          # 1\nprint(next(items))          # 2\nprint(next(items, None))    # None instead of an error`,
    lessons: ["L20", "L31"],
  },
  {
    name: "RuntimeError",
    pattern: /\bRuntimeError\b/i,
    what: "A general error raised while the program is running.",
    why: "The exact cause is in the message: a dictionary changed size during iteration, a thread problem, or a library rule.",
    fix: "Read the message and the line number. For a dictionary changed during iteration, loop over list(data.items()) or build a new list.",
    code: `data = {"a": 1, "b": 2}\nfor key, value in list(data.items()):\n    if value == 1:\n        data[key] = 10\nprint(data)  # {'a': 10, 'b': 2}`,
    lessons: ["L31", "L43"],
  },
  {
    name: "MemoryError",
    pattern: /\bMemoryError\b/i,
    what: "Python ran out of memory while building a value.",
    why: "A huge list, an infinite loop that appends, or a recursive function that never stops.",
    fix: "Process data in chunks or line by line, use a generator, and check loop limits. Do not build a giant list when you only need a total.",
    code: `# Stream a file line by line instead of reading it all at once:\nwith open("big.txt", encoding="utf-8") as file:\n    for line in file:\n        pass  # handle one line at a time`,
    lessons: ["L33", "L31"],
  },
  {
    name: "UnicodeDecodeError",
    pattern: /\bUnicodeDecodeError\b|codec can't decode/i,
    what: "Python could not decode the bytes in a file as text with the chosen encoding.",
    why: "The file is not UTF-8 (for example Windows-1252), or it is a binary file such as an image.",
    fix: "Open text files with encoding=\"utf-8\". If the file uses another encoding, pass that encoding; for binary files use mode \"rb\".",
    code: `with open("notes.txt", encoding="utf-8") as file:\n    text = file.read()\nprint(text[:40])`,
    lessons: ["L33", "L31"],
  },
  {
    name: "JSONDecodeError",
    pattern: /\bJSONDecodeError\b|Expecting value.*line/i,
    what: "The text is not valid JSON.",
    why: "The file is empty, uses single quotes, has a trailing comma, or contains plain text instead of JSON.",
    fix: "Print the first 200 characters to see what is there. Use json.dumps() to create valid JSON and json.loads() only on JSON text.",
    code: `import json\n\ntry:\n    data = json.loads('{"name": "Mia"}')\n    print(data)\nexcept json.JSONDecodeError as err:\n    print("Invalid JSON:", err)`,
    lessons: ["L34", "L31"],
  },
  {
    name: "ConnectionError",
    pattern: /\bConnectionError\b|\bTimeoutError\b|connection refused|timed out/i,
    what: "A network request could not connect or took too long.",
    why: "The server is down, the URL is wrong, the machine is offline, or a firewall blocked the request.",
    fix: "Check the URL and the connection, add a timeout, and catch the error so the program can show a clear message.",
    code: `import urllib.request\n\ntry:\n    with urllib.request.urlopen("https://example.com", timeout=5) as response:\n        print(response.status)\nexcept OSError as err:\n    print("Network problem:", err)`,
    lessons: ["L35", "L31"],
  },
  {
    name: "OSError",
    pattern: /\bOSError\b|\bIsADirectoryError\b|\bNotADirectoryError\b/i,
    what: "The operating system could not complete a file or folder operation.",
    why: "The path points to a folder instead of a file, the folder does not exist, or the disk is full.",
    fix: "Print the path and check whether it is a file or folder. Create parent folders with Path.mkdir(parents=True, exist_ok=True) before writing.",
    code: `from pathlib import Path\n\npath = Path("output/notes.txt")\npath.parent.mkdir(parents=True, exist_ok=True)\npath.write_text("hello", encoding="utf-8")\nprint(path.read_text(encoding="utf-8"))`,
    lessons: ["L33", "L31"],
  },
  {
    name: "AssertionError",
    pattern: /\bAssertionError\b/i,
    what: "An assert statement found that its condition was false.",
    why: "The value did not match what the test expected, or the code changed behaviour.",
    fix: "Print the actual and expected values just before the assert. Fix the cause, not the assert, unless the expectation was wrong.",
    code: `def add(a, b):\n    return a + b\n\nexpected = 5\nactual = add(2, 3)\nprint(actual, expected)\nassert actual == expected`,
    lessons: ["L42", "L31"],
  },
  {
    name: "OverflowError",
    pattern: /\bOverflowError\b/i,
    what: "A number became too large for the operation or type.",
    why: "Python ints do not overflow, but float operations can, and libraries such as numpy have fixed-size numbers.",
    fix: "Use Python ints for exact large whole numbers, or Decimal for money. Check the range before converting to float.",
    code: `from decimal import Decimal\n\nprice = Decimal("0.10") + Decimal("0.20")\nprint(price)  # 0.30 exact`,
    lessons: ["L06", "L31"],
  },
]);

const GODOT_ERRORS = Object.freeze([
  {
    name: "Godot null instance",
    pattern: /\bnull instance\b|Invalid get index .* on base|Attempt to call function .* on a null|Invalid access to property or key/i,
    what: "A node path or a saved reference points to nothing.",
    why: "`get_node()` returned null because the path is wrong, the node was not ready yet, or it was freed.",
    fix: "Cache the node with `@onready`, use the real path from the Scene tree, and check `is_instance_valid()` before use.",
    code: `@onready var label: Label = $ScoreLabel

func _ready() -> void:
    if is_instance_valid(label):
        label.text = "Ready"`,
    lang: "gdscript",
    lessons: ["G02"],
  },
  {
    name: "Godot identifier not declared",
    pattern: /Identifier .* not declared in the current scope/i,
    what: "GDScript does not know that name.",
    why: "The variable was never declared, the name is misspelled, or it belongs to another script.",
    fix: "Declare it with `var` at the top of the script, or reach the other node through a real path and a typed variable.",
    code: `extends Node2D

var score: int = 0

func add_score(points: int) -> void:
    score += points`,
    lang: "gdscript",
    lessons: ["G02", "G04"],
  },
]);

// C++ and Java are outside this course, but a named compiler error still gets
// a clear hint. These answers have no course link and say so.
const CPP_ERRORS = Object.freeze([
  {
    name: "C++ missing semicolon",
    pattern: /expected\s+['"]?;['"]?\s+(?:before|after)|expected\s+['"]?;['"]?\s*$/i,
    what: "The compiler reached the end of a statement before a semicolon.",
    why: "Every C++ statement ends with `;`. A `}` closes a block; it does not end the statement before it.",
    fix: "Add `;` after the statement. Check the line above the reported line too.",
    code: `#include <iostream>

int main() {
    std::cout << "Hello" << std::endl;
    return 0;
}`,
    lang: "cpp",
    outside: "C++",
    lessons: [],
  },
  {
    name: "C++ cout or cin not declared",
    pattern: /['"]?(?:cout|cin)['"]?\s+was\s+not\s+declared|no\s+member\s+named\s+['"]?(?:cout|cin)['"]?/i,
    what: "The compiler does not know `cout` or `cin`.",
    why: "They live in `<iostream>` and in the `std` namespace.",
    fix: "Add `#include <iostream>` and write `std::cout` or `std::cin`. You can add `using namespace std;` after the include.",
    code: `#include <iostream>

int main() {
    std::cout << "Hello" << std::endl;
    return 0;
}`,
    lang: "cpp",
    outside: "C++",
    lessons: [],
  },
  {
    name: "C++ missing main",
    pattern: /undefined\s+reference\s+to\s+['"`]?main['"`]?/i,
    what: "The linker cannot find `main`.",
    why: "A C++ program starts at `main()`. It is missing, misspelled, or in a file that was not compiled.",
    fix: "Add `int main() { return 0; }`, or compile the file that holds it.",
    code: `int main() {
    return 0;
}`,
    lang: "cpp",
    outside: "C++",
    lessons: [],
  },
  {
    name: "C++ vector out of range",
    pattern: /std::out_of_range|vector::_M_range_check/i,
    what: "A vector index or `at()` call is outside the vector.",
    why: "A vector of two items has indexes 0 and 1. Index 2 does not exist.",
    fix: "Check `size()` first. Use `back()` for the last item, or `at()` when you want a checked error.",
    code: `#include <iostream>
#include <vector>

int main() {
    std::vector<int> items{10, 20};
    if (!items.empty()) {
        std::cout << items.back() << std::endl;
    }
    return 0;
}`,
    lang: "cpp",
    outside: "C++",
    lessons: [],
  },
]);

const JAVA_ERRORS = Object.freeze([
  {
    name: "Java NullPointerException",
    pattern: /\bNullPointerException\b/i,
    what: "A reference is null, and the code used it as an object.",
    why: "`name.length()` fails when `name` is null. A missing array or list item can also be null.",
    fix: "Check `value != null` before use, and fix the code that left it null. Use `Objects.requireNonNull` when a value must exist.",
    code: `String name = null;
if (name != null) {
    System.out.println(name.length());
}`,
    lang: "java",
    outside: "Java",
    lessons: [],
  },
  {
    name: "Java cannot find symbol",
    pattern: /\bcannot\s+find\s+symbol\b/i,
    what: "The Java compiler cannot resolve a name.",
    why: "The name is misspelled, not imported, outside its scope, or it was never declared.",
    fix: "Check the spelling, add the import, and declare the name before use.",
    code: `int score = 10;
System.out.println(score);`,
    lang: "java",
    outside: "Java",
    lessons: [],
  },
  {
    name: "Java index out of bounds",
    pattern: /\b(?:Array)?IndexOutOfBoundsException\b/i,
    what: "An array or list index is outside its valid range.",
    why: "Java arrays start at 0. An array of two items has indexes 0 and 1.",
    fix: "Check `array.length` first. Use `array[array.length - 1]` for the last item.",
    code: `int[] items = {10, 20};
if (items.length > 0) {
    System.out.println(items[items.length - 1]);
}`,
    lang: "java",
    outside: "Java",
    lessons: [],
  },
  {
    name: "Java missing return",
    pattern: /\bmissing\s+return\s+statement\b/i,
    what: "A method that returns a value can reach its end without a return.",
    why: "Every path through a non-void method must return a value.",
    fix: "Add a return for the last path, or throw an exception there.",
    code: `static int score(boolean pass) {
    if (pass) {
        return 10;
    }
    return 0;
}`,
    lang: "java",
    outside: "Java",
    lessons: [],
  },
  {
    name: "Java missing semicolon",
    pattern: /\bjava\b[\s\S]*['"];['"]\s+expected|['"];['"]\s+expected[\s\S]*\bjava\b/i,
    what: "A Java statement is missing a semicolon.",
    why: "Most Java statements end with `;`.",
    fix: "Add `;` at the end of the statement above the reported line.",
    code: `int score = 10;
System.out.println(score);`,
    lang: "java",
    outside: "Java",
    lessons: [],
  },
  {
    name: "Java public class file name",
    pattern: /class\s+\w+\s+is\s+public,\s+should\s+be\s+declared\s+in\s+a\s+file\s+named/i,
    what: "A public class must live in a file with the same name.",
    why: "The Java compiler uses the public class name to find the source file.",
    fix: "Rename the file to `ClassName.java`, or remove `public` if the class is not shared.",
    code: `public class Main {
    public static void main(String[] args) {
        System.out.println("Hello");
    }
}`,
    lang: "java",
    outside: "Java",
    lessons: [],
  },
]);

const SYNTAX_SPECS = Object.freeze({
  colon: {
    name: "SyntaxError",
    title: "a colon is missing",
    what: "A header line did not end with a colon.",
    why: "Python needs `:` after `if`, `for`, `while`, `def`, `class`, `try`, `except`, `else`, `elif`, `finally` and `with`.",
    fix: "Add `:` to the end of the header, then indent the body one level.",
    lessons: ["L31", "L43"],
  },
  print: {
    name: "SyntaxError",
    title: "this is Python 2 print syntax",
    what: "`print` is a function in Python 3, so it needs parentheses.",
    why: "Python 2 allowed `print \"text\"`. Python 3 does not.",
    fix: "Put the value inside `print(...)`.",
    code: `print("hello")`,
    lessons: ["L31"],
  },
  assign: {
    name: "SyntaxError",
    title: "an assignment is inside a condition",
    what: "A condition used `=` instead of `==`.",
    why: "`=` stores a value. `==` compares two values. Python rejects an assignment in an `if` or `while` condition.",
    fix: "Use `==` when you compare, and keep `=` for assignment.",
    code: `score = 10
if score == 10:
    print("Pass")`,
    lessons: ["L09", "L31"],
  },
});

const SYNTAX_FIX = Object.freeze({
  def: `def greet(name):\n    return f"Hello, {name}"`,
  class: `class Player:\n    def __init__(self, name):\n        self.name = name`,
  if: `if score >= 10:\n    print("Pass")`,
  elif: `if score >= 10:\n    print("Pass")\nelif score > 0:\n    print("Almost")`,
  else: `if score >= 10:\n    print("Pass")\nelse:\n    print("Try again")`,
  for: `for i in range(3):\n    print(i)`,
  while: `while count < 3:\n    count += 1`,
  try: `try:\n    print(10 / 0)\nexcept ZeroDivisionError:\n    print("Cannot divide by zero")`,
  except: `try:\n    print(10 / 0)\nexcept ZeroDivisionError as err:\n    print(err)`,
  finally: `try:\n    print("work")\nfinally:\n    print("done")`,
  with: `with open("notes.txt", encoding="utf-8") as handle:\n    print(handle.read())`,
});

function looksLikeCode(text) {
  const value = String(text || "");
  if (/```/.test(value)) return true;
  // A prose line can start with "for" or "if". Only call it code when the
  // line also carries code punctuation, a quote or a comparison sign.
  const codeLine = /[()=:"'<>]/;
  const headerLike = /^\s*(?:def|class|if|elif|else|for|while|try|except|finally|with|import|from|print\b)/;
  if (value.split(/\r?\n/).some((line) => codeLine.test(line) && headerLike.test(line))) return true;
  return /\b(?:print\s*\(|def\s+\w+\s*\(|for\s+\w+\s+in\s+|while\s+[\w.]+\s*[<>=]|if\s+[\w.]+\s*(?:==|!=|>=|<=|>|<)|import\s+\w+)\b/.test(value)
    || /\b(?:if|while)\b[^\n:=]*=[^=]/.test(value);
}

function syntaxProblem(raw) {
  if (!looksLikeCode(raw)) return null;
  const code = String(raw)
    .replace(/```[a-z]*\n?/gi, "")
    .replace(/```/g, "")
    .replace(/^\s*(?:please\s+)?(?:fix|check|debug|review)\s+(?:my|this|that|the)\s+(?:code|script|program)\s*:?\s*/i, "")
    .replace(/^\s*(?:here(?:'s| is)\s+)?(?:my|the)\s+(?:code|script|program)\s*:?\s*/i, "")
    .replace(/^\s*code\s*:\s*/i, "")
    .replace(/^\s+/, "");
  for (const line of code.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const header = trimmed.match(/^(def|class|if|elif|else|for|while|try|except|finally|with)\b/);
    const codeLine = /[()=:"'<>]/.test(trimmed) || /```/.test(raw);
    if (header && codeLine && !/:/.test(trimmed)) {
      return { ...SYNTAX_SPECS.colon, code: SYNTAX_FIX[header[1]] || SYNTAX_FIX.for, line: trimmed };
    }
    if (/^print\s+["']/.test(trimmed)) return { ...SYNTAX_SPECS.print, line: trimmed };
    if (/^(?:if|while)\b/.test(trimmed) && /[^=!<>]=[^=]/.test(trimmed)) return { ...SYNTAX_SPECS.assign, line: trimmed };
  }
  return null;
}

function codeProblemAnswer(model, spec, source = "") {
  const links = [];
  for (const id of spec.lessons || []) {
    const passage = model.passages.find((item) => item.id === id && item.kind === "overview");
    if (passage && !links.some((link) => link.href === passage.href)) {
      links.push({ label: `Open ${passage.lessonTitle}`, href: passage.href });
    }
  }
  const lines = [
    `**${spec.name}${spec.title ? ` — ${spec.title}` : ""}**`,
    "",
    spec.what,
    "",
    `**Why:** ${spec.why}`,
    "",
    `**Fix:** ${spec.fix}`,
    "",
    "**Example**",
    `\`\`\`${spec.lang || "python"}`,
    spec.code,
    "```",
  ];
  if (spec.extra) lines.push("", "Then in Python:", "```python", spec.extra, "```");
  if (spec.outside) lines.push("", `_${spec.outside} error. This answer is outside the Python and Godot course._`);
  if (source && spec.line) lines.push("", `Your line: \`${clipText(spec.line, 90)}\``);
  lines.push("", "Read the last line of the error first. It names the real problem.");
  const first = spec.lessons?.[0] || "";
  return {
    text: lines.join("\n"),
    links: links.slice(0, 2),
    kind: "error",
    mode: "error",
    topic: first
      ? { term: `${spec.name} fix`, def: spec.fix, lesson: { id: first, title: links[0]?.label.replace(/^Open /, "") || first } }
      : spec.outside ? { term: `${spec.name} fix`, def: spec.fix, lesson: null } : undefined,
    sources: (spec.lessons || [])
      .map((id) => model.passages.find((item) => item.id === id && item.kind === "overview")?.source)
      .filter(Boolean),
  };
}

function codeErrorComparison(model, specs) {
  const answers = specs.map((spec) => codeProblemAnswer(model, spec));
  const links = [];
  for (const answer of answers) {
    for (const link of answer.links || []) {
      if (!links.some((item) => item.href === link.href)) links.push(link);
    }
  }
  const tail = "\n\nRead the last line of the error first. It names the real problem.";
  const blocks = answers.map((answer, index) => {
    const body = answer.text.split("\n").slice(1).join("\n").replace(tail, "").trim();
    return `**${specs[index].name}**\n\n${body}`;
  });
  const first = answers[0]?.topic?.lesson;
  return {
    text: `**${specs.map((spec) => spec.name).join(" vs ")}**\n\n${blocks.join("\n\n")}${tail}`,
    links: links.slice(0, 3),
    kind: "comparison",
    mode: "compare",
    topic: first ? { term: specs.map((spec) => spec.name).join(" vs "), def: specs[0].what, lesson: first } : undefined,
    sources: [...new Set(answers.flatMap((answer) => answer.sources || []))],
  };
}

/** Explain a real code error, or a common syntax fault in pasted code. */
export function explainCodeProblem(model, prompt) {
  const raw = String(prompt || "");
  if (!model?.passages?.length || !raw) return null;
  // A named language controls which error tables apply. "NameError in Java"
  // must not get the Python answer, and "NullPointerException in Python" must
  // not get the Java answer. A bare error name still uses the matching table.
  const courseLanguage = /\b(?:python|godot|gdscript)\b/i.test(raw);
  const outsideLanguage = /\b(?:c\+\+|cpp|g\+\+|clang\+\+|java|javascript|typescript|html|css|php|ruby|rust|swift|kotlin|c#)\b/i.test(raw);
  const matched = [...PYTHON_ERRORS, ...GODOT_ERRORS, ...CPP_ERRORS, ...JAVA_ERRORS]
    .filter((spec) => {
      if (spec.outside && courseLanguage && !outsideLanguage) return false;
      if (!spec.outside && outsideLanguage && !courseLanguage) return false;
      return true;
    })
    .filter((spec) => spec.pattern.test(raw))
    .sort((a, b) => raw.search(a.pattern) - raw.search(b.pattern));
  if (matched.length >= 2 && /\b(?:difference|differ|versus|vs\.?|compare|or|and)\b/i.test(raw)) {
    return codeErrorComparison(model, matched.slice(0, 2));
  }
  if (matched.length) return codeProblemAnswer(model, matched[0]);
  const syntax = syntaxProblem(raw);
  if (syntax) return codeProblemAnswer(model, syntax, raw);
  return null;
}

// Two full questions joined by "and", "also" or "then". A bare term after
// "and" is a comparison, not a second question, so it stays whole.
const MIXED_SPLIT = /(?:^|[\s,;]+)(?:and|also|plus|then)[\s,;]+(?=(?:(?:how|what|why|where|when|which|who|can|could|should|does|do|will|would)\b|(?:give|show|tell|suggest|build|create|write|make)\s+(?:me\s+|us\s+)?(?:a|an|one|some|my)\s+(?:small\s+|mini\s+|little\s+)?(?:python\s+|godot\s+)?project\b))/i;

function cleanAskedPart(value) {
  return String(value || "").replace(/^[\s,;]+/, "").replace(/[\s,;?]+$/, "").trim();
}

/** Split "join X and how do I reverse Y?" into two real questions. */
export function splitMixedAsk(text) {
  const value = String(text || "").trim();
  if (!value || value.length > 400) return [];
  let parts = value.split(MIXED_SPLIT).map(cleanAskedPart).filter(Boolean);
  if (parts.length < 2) {
    const questions = value.split(/(?<=\?)\s+/).map(cleanAskedPart).filter(Boolean);
    // A sentence after a question mark is often an explanation, not a second
    // question. Only split when each later part starts a real question.
    const laterQuestions = questions.slice(1).every((part) => /^(?:how|what|why|where|when|which|who|can|could|should|is|are|does|do|will|would)\b/i.test(part));
    if (questions.length >= 2 && questions.every((part) => part.length > 8) && laterQuestions) parts = questions;
  }
  if (parts.length < 2 || parts.length > 3) return [];
  const usable = parts.every((part) => {
    if (part.length < 8) return false;
    // "and how do I fix it?" is a follow-up, not a second subject.
    if (/^(?:how (?:do|can) i )?(?:fix|solve|repair) (?:it|that|this)\b/i.test(part)) return false;
    // "and what each one is for?" asks about the same subject, not a new one.
    if (/^what (?:each|every|one|it|that|this|they)\b/i.test(part)) return false;
    return tokenize(part).length >= 1;
  });
  return usable ? parts : [];
}

function mixedAnswer(entries, missing = []) {
  const answers = entries.map((entry) => entry.answer);
  const links = [];
  for (const answer of answers) {
    for (const link of answer.links || []) {
      if (!links.some((item) => item.href === link.href)) links.push(link);
    }
  }
  const sources = [...new Set(answers.flatMap((answer) => answer.sources || []))];
  const total = entries.length + missing.length;
  const heading = missing.length
    ? `**${entries.length} of ${total} parts answered**`
    : `**${answers.length === 1 ? "One part answered" : `${answers.length} parts, answered in order`}**`;
  // Keep the original part numbers. A missing middle part must not make the
  // third question look like Part 2.
  const blocks = [];
  for (let index = 0; index < total; index += 1) {
    const answer = entries.find((entry) => entry.index === index)?.answer;
    if (answer) {
      blocks.push(`**Part ${index + 1}**\n\n${answer.text}`);
      continue;
    }
    const part = missing.find((item) => item.index === index)?.part || "";
    blocks.push(`**Part ${index + 1}**\n\n_I could not match “${clipText(part, 60)}” in this course. A connected model can help with that part._`);
  }
  return {
    text: `${heading}\n\n${blocks.join("\n\n")}`,
    links: links.slice(0, 4),
    kind: "mixed",
    mode: "mixed",
    topic: answers.find((answer) => answer.topic)?.topic,
    sources: sources.slice(0, 6),
    ...(missing.length ? { webQuery: missing[0].part } : {}),
  };
}

/** One classifier for "make my code better" questions and their focus. */
export function improveIntent(text) {
  const value = String(text || "").toLowerCase();
  if (!value) return null;
  const object = /\b(code|program|function|script|project)\b/.test(value);
  const action = /\b(improv\w*|refactor|clean up|optimi[sz]\w*|speed up|secur\w*|harden\w*|simplif\w*|maintain|reduce|prevent)\b/.test(value);
  const makeLike = /\b(make|write|keep)\b/.test(value);
  const adjective = /\b(better|clean\w*|clear\w*|read(?:able|ability)|fast\w*|quick\w*|safe\w*|short\w*|simpl\w*|effici\w*|maintain\w*|easier|slow\w*|robust\w*|reliabl\w*|secur\w*|perform\w*|pythonic)\b/.test(value);
  const standalone = /\b(best practices?|clean code|readable code|code quality|code smell)\b/.test(value);
  const performance = /\b(perform\w*|memory\w*|speed\w*|readab\w*|safe\w*)\b/.test(value);
  if (!(object && (action || (makeLike && adjective))) && !standalone && !(action && performance)) return null;
  // "Faster to read" asks for readability, not raw speed.
  if (/\b(to|for)\s+read(?:ing)?\b|readab\w*|easier to read|hard to read/.test(value)) return "readability";
  if (/\b(fast\w*|speed\w*|slow\w*|perform\w*|effici\w*|optimi[sz]\w*|memory\w*|timeit|profil\w*|quick\w*)\b/.test(value)) return "speed";
  if (/\b(safe\w*|secur\w*|robust\w*|reliabl\w*|crash\w*|guard\w*|valid\w*|prevent\w*|harden\w*|bug[- ]?proof|error[- ]?proof)\b/.test(value)) return "safety";
  if (/\b(read(?:able|ability)|clean\w*|clear\w*|simpl\w*|maintain\w*|short\w*|concise|understand\w*|easier)\b/.test(value)) return "readability";
  return "general";
}

const GODOT_PROJECT_IDEAS = [
  { title: "Coin rush", pitch: "Make a spinning coin that disappears when the player touches it.", steps: ["Create an Area2D named Coin with a Sprite2D and a CollisionShape2D child.", "Connect body_entered on the coin and add the coin to a score label.", "Call queue_free() on the coin so it disappears after pickup."], stretch: "Add a Timer that spawns a new coin every few seconds." },
  { title: "Double jump platformer", pitch: "Add one extra jump in the air and a clean landing reset.", steps: ["Track jumps_left on the player character and reset it in _on_floor.", "In _input, allow a jump when jumps_left is greater than zero.", "Give each jump a small burst with AnimatedSprite2D or a sound."], stretch: "Coyote time: allow a jump for a few frames after leaving a ledge." },
  { title: "Talking NPC", pitch: "Make a character you can walk up to and talk to with a dialogue box.", steps: ["Add an Area2D talk zone next to the NPC and detect the player.", "Show a CanvasLayer with a Label and a short line of text.", "Hide the box when the player leaves or presses interact again."], stretch: "Store three lines in an array and advance with each interact press." },
  { title: "Health pickup", pitch: "Create a heart that restores health and leaves a small visual effect.", steps: ["Give the player a health variable and a take_damage function.", "Add an Area2D heart that calls a heal function on body_entered.", "Clamp health so it never passes the maximum and update a health bar."], stretch: "Add a hurt flash using a Tween on the sprite modulate colour." },
  { title: "Day-night tint", pitch: "Change the scene lighting over time with a simple colour overlay.", steps: ["Add a CanvasLayer with a ColorRect set to a transparent blue.", "Tween the ColorRect alpha between day and night over several seconds.", "Show the current time of day with a small Label in the corner."], stretch: "Make street lamps turn on automatically when the overlay gets dark." },
];

const PROJECT_IDEAS = [
  { title: "Expense splitter", pitch: "Split one bill between friends, with a tip, and print who pays what.", steps: ["Ask for the bill, the tip percent and the number of people.", "Work out the total and divide it. Check that people is not zero.", "Print one line per person with two decimal places."], stretch: "Add an uneven split: one person had no dessert." },
  { title: "Flashcard quizzer", pitch: "A tiny study tool that asks three questions and scores your answers.", steps: ["Store three question and answer pairs in a dictionary.", "Loop over them, ask with input(), and compare a cleaned answer.", "Print the score and one sentence for every missed card."], stretch: "Load the cards from a JSON file so they survive a restart." },
  { title: "Daily journal saver", pitch: "Save one dated note each day and read your last entries back.", steps: ["Ask for one sentence with input().", "Open journal.txt in append mode with a with block and write the date and sentence.", "Read the last five lines and print them."], stretch: "Count how many days in a row you wrote an entry." },
  { title: "Password coach", pitch: "Check a password and explain what would make it stronger.", steps: ["Ask for a password, then check its length, digits and upper and lower case.", "Build a list of missing rules instead of one vague error.", "Print a score out of four and one next step."], stretch: "Make a small generator for a strong fake password." },
  { title: "Number stats board", pitch: "Turn a list of numbers into a small, readable report.", steps: ["Start with a list of at least six numbers.", "Use built-ins to find total, min, max and average. Guard an empty list.", "Print each value with a label and one clear line at the top."], stretch: "Let the user type the numbers as comma separated text." },
  { title: "Mini shop receipt", pitch: "Build a receipt from a basket of items, prices and tax.", steps: ["Keep the basket as a list of dictionaries of name and price.", "Loop to print each line, then add the subtotal and tax.", "Format every price with two decimals and align the columns."], stretch: "Add a discount code that changes one line." },
];

/** A small build idea with three steps. Rotates once per day, or by `rotate` on Regenerate. */
export function projectIdeaAnswer(prompt, rotate = 0, track = "python") {
  const lower = String(prompt || "").toLowerCase();
  if (!/(project idea|mini project|something to build|what should i build|build today|project i can finish)/.test(lower)) return null;
  const isGodot = String(track || "").toLowerCase() === "godot";
  const ideas = isGodot ? GODOT_PROJECT_IDEAS : PROJECT_IDEAS;
  const shift = Math.max(0, Math.floor(Number(rotate) || 0));
  const seed = ((Math.floor(Date.now() / 86400000) + shift) % ideas.length + ideas.length) % ideas.length;
  const project = ideas[seed];
  const outro = isGodot
    ? "Open the Godot track, build step 1 first, and run the scene before you add step 2. Ask me to explain any line you get stuck on."
    : "Open the playground, build step 1 first, and run it before you add step 2. Ask me to explain any line you get stuck on.";
  return {
    text: `**Mini project: ${project.title}**\n\n${project.pitch}\n\n**Build it in three steps**\n${project.steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}\n\n**Stretch goal:** ${project.stretch}\n\n${outro}`,
    mode: "plan",
    local: true,
    links: isGodot
      ? [{ label: "Open the Godot track", href: "#/godot" }]
      : [{ label: "Open the playground", href: "#/playground" }, { label: "Open the course", href: "#/course" }],
    topic: { term: project.title, def: project.pitch },
  };
}

const COMPARE_PATTERN = /\b(?:difference|differ|versus|vs\.?|compared?|instead of)\b/i;

function detectIntent(text) {
  if (improveIntent(text)) return "improve";
  if (COMPARE_PATTERN.test(text) || /\b(?:which (?:one|is)|should i use)\b/.test(text)) return "compare";
  if (/\b(better|cleaner|faster|safer|shorter|simpler)\b/.test(text) && /\bthan\b/.test(text)) return "compare";
  if (/\b(where|which lesson)\b/.test(text) && /\b(homework|assignment|exercise|lesson|page|project|capstone)\b/.test(text)) return "where";
  if (/\b(homework|assignment|exercise|challenge|capstone|project)\b/.test(text)) {
    // "What is an assignment?" asks for the programming term, not for a brief.
    const generic = /^(?:what(?:'s| is| are)|explain|define|tell me about|describe|what does)\b/.test(text)
      && /\b(?:assignment|exercise|project)\b/.test(text)
      && !/\b(?:homework|expense|contact|tracker|book|brief|requirements?)\b/.test(text);
    if (!generic) return "homework";
  }
  if (/^why\b/.test(text)) return "why";
  if (/\b(how|what happens|can i|how can i|is it possible|should i)\b/.test(text)
    && !/^what should i (?:know|learn)\b/.test(text)) return "howto";
  if (/\b(example|sample|snippet|show me)\b/.test(text)) return "example";
  if (/\b(what is|what are|what does|what do|what should i (?:know|learn)|define|definition|meaning|explain|tell me about|why)\b/.test(text)) return "definition";
  return "topic";
}

function detectTrack(tokens) {
  const godot = tokens.some((token) => GODOT_WORDS.has(token));
  const python = tokens.some((token) => PYTHON_WORDS.has(token));
  if (godot && !python) return "godot";
  if (python && !godot) return "python";
  return "";
}

// Without an explicit Godot signal, a shared word ("list", "loop", "range",
// "function") belongs to Python, which is the first track. New GDScript
// lessons must not take those questions away from the Python lessons.
const GODOT_PROMPT_WORDS = /\b(?:godot|gdscript|characterbody2d|node2d|area2d|_ready|_process|_physics_process|@export|@onready|queue_free|move_and_slide|packedscene|animatedsprite2d|sprite2d|camera2d|autoload|scene tree|control node|control nodes|signal|signals|tween|tweens|collision|collisions|coin|coins|enemy|enemies|hud|menu|health|score|spawn|timer|sprite|sprites|animation|animations|vector|vectors|resource|resources|node|nodes|scene|scenes)\b/i;

function preferPythonPrompt(raw, track) {
  if (track === "godot") return false;
  if (track === "python") return true;
  return !GODOT_PROMPT_WORDS.test(String(raw || ""));
}

const GENERIC_TERMS = new Set(["list", "tuple", "dictionary", "set", "string", "class", "object", "function", "file", "module", "variable", "int", "float", "boolean"]);
// Words that belong to programming in both tracks. Without a Godot signal a
// plain question ("What is a loop?") stays on the Python track, while a how-to
// "How do I use loop?" may still open the Godot lesson that teaches it.
const SHARED_PROGRAMMING_TERMS = new Set([
  "loop", "loops", "for loop", "while loop", "condition", "conditions", "array", "arrays",
  "function", "functions", "variable", "variables", "list", "lists", "dictionary", "dictionaries",
  "tuple", "tuples", "string", "strings", "class", "classes", "object", "objects", "method", "methods",
  "integer", "int", "float", "boolean", "bool", "none", "null", "operator", "operators",
  "parameter", "parameters", "argument", "arguments", "return", "returns", "comment", "comments",
  "bug", "bugs", "debugging", "debug", "error", "errors", "syntax", "file", "files", "module",
  "modules", "import", "range", "index", "indexes", "key", "keys", "value", "values",
]);
function isUseQuestion(text) {
  return /^\s*(?:how (?:do|can) i|how to|where (?:do|can) i)\s+use\b/i.test(String(text || ""));
}
function genericGodotAllowed(text, track) {
  const raw = String(text || "");
  if (track === "python" || /\bpython\b/i.test(raw)) return false;
  if (isUseQuestion(raw)) return true;
  return /\b(?:what(?:'s| is| are)\b|explain\b|define\b|describe\b|tell me about\b|meaning\b|mean\b|know about\b|learn about\b)/i.test(raw);
}
function godotConceptWins(text, track, entry) {
  if (!entry || entry.track !== "godot") return false;
  const key = normalize(entry.term);
  if (!SHARED_PROGRAMMING_TERMS.has(key)) return true;
  return genericGodotAllowed(text, track);
}

function definitionFocus(matches) {
  if (!matches.length) return null;
  if (matches.length >= 2) {
    const first = normalize(matches[0].entry.term);
    const last = normalize(matches[matches.length - 1].entry.term);
    // "list method" asks about a method, not about lists in general.
    if (GENERIC_TERMS.has(first) && !GENERIC_TERMS.has(last)) return matches[matches.length - 1].entry;
  }
  return matches[0].entry;
}

function buildQuery(model, text, intent) {
  const tokens = tokenize(text);
  if (!tokens.length) return null;
  const direct = [...new Set(tokens)];
  const expanded = new Map();
  for (const token of direct) expanded.set(token, 1);
  for (const token of direct) {
    for (const alias of aliasesFor(token)) {
      const word = stem(alias);
      if (!expanded.has(word)) expanded.set(word, 0.45);
    }
  }
  // "Godot" and "Python" name the course, not the topic. Skip them here so a
  // question like "make a game in Godot" is ranked by "game".
  let matches = conceptMatches(model, text).filter((item) => !DOMAIN.has(normalize(item.entry.term)));
  if (preferPythonPrompt(text, detectTrack(direct))) {
    const pythonMatches = matches.filter((item) => item.entry.track !== "godot");
    if (pythonMatches.length) matches = pythonMatches;
  }
  const focus = matches[0]?.entry || null;
  // CamelCase identifiers such as CharacterBody2D are one token when typed in
  // lower case. The lexicon knows the parts; add them to the query.
  if (focus) {
    for (const token of focus.tokens) {
      if (!direct.includes(token)) direct.push(token);
      if (!expanded.has(token)) expanded.set(token, 1);
    }
  }
  const required = direct.filter((token) => !DOMAIN.has(token) && model.idf.has(token));
  const totalWeight = required.reduce((sum, token) => sum + (model.idf.get(token) || 1), 0);
  if (!totalWeight) return null;
  return {
    text,
    intent,
    direct,
    required,
    totalWeight,
    focus,
    matches,
    phrase: required.length >= 2 ? required.join(" ") : "",
    track: detectTrack(direct),
    terms: [...expanded].map(([token, weight]) => ({ token, weight, idf: model.idf.get(token) || 1.8 })),
  };
}

function rankPassages(model, query) {
  const ranked = [];
  // Only passages that contain a query word can score. The inverted index
  // turns a scan of every passage into a short list of candidates.
  const candidates = new Set();
  if (model.byToken) {
    for (const term of query.terms) {
      const list = model.byToken.get(term.token);
      if (list) for (const passage of list) candidates.add(passage);
    }
  }
  const source = model.byToken ? candidates : model.passages;
  for (const passage of source) {
    let score = 0;
    let covered = 0;
    let hits = 0;
    for (const term of query.terms) {
      const tf = passage.tf.get(term.token) || 0;
      if (!tf) continue;
      const length = 1 - 0.72 + 0.72 * (passage.tokenCount / Math.max(8, model.avgLength));
      score += (term.idf * tf * 2.2 / (tf + 1.2 * length)) * term.weight;
      if (term.weight === 1 && query.required.includes(term.token)) { covered += term.idf; hits += 1; }
    }
    if (!score) continue;
    // Two words that sit together are a stronger signal than the same two
    // words far apart: "syntax error", "try except", "list tuple".
    if (query.phrase && passage.norm.includes(query.phrase)) score += 3.2;

    if (query.focus) {
      if (passage.term && normalize(passage.term) === query.focus.title) score += 3.2;
      // A broad concept lesson should not own a specific how-to question.
      // "add an item to a list" belongs to the list-methods lesson, not Lists.
      if (passage.id === query.focus.lessonId) score += query.intent === "howto" && query.required.length >= 3 ? 2 : 5;
      if (passage.titleTokens.has(query.focus.title)) score += 0.8;
    }
    if (query.intent === "howto" && (passage.kind === "step" || passage.kind === "practice")) score += 1.1;
    if (query.intent === "howto" && passage.kind === "hint") score += 0.3;
    if (query.intent === "howto" && passage.kind === "term") score -= 1.4;
    if (query.intent === "example" && passage.code) score += 1.2;
    if (query.intent === "example" && passage.kind === "term") score -= 1.2;
    if ((query.intent === "homework" || query.intent === "where") && passage.kind === "homework") score += 2.2;
    if (query.intent === "definition" && passage.kind === "term") score += 0.8;
    if (query.track && passage.track !== query.track) score -= 1.6;

    const coverage = totalCoverage(query, covered);
    ranked.push({ passage, score, coverage, hits });
  }
  ranked.sort((a, b) => b.score - a.score || (b.coverage - a.coverage)
    || ((a.passage.order ?? 0) - (b.passage.order ?? 0)));
  return ranked;
}

function totalCoverage(query, covered) {
  return query.totalWeight ? Math.min(1, covered / query.totalWeight) : 0;
}

function lessonSteps(model, lessonId) {
  return passagesFor(model, lessonId)
    .filter((passage) => passage.kind === "step")
    .sort((a, b) => (a.stepIndex || 0) - (b.stepIndex || 0))
    .map((passage) => passage.text);
}

function lessonHints(model, lessonId) {
  return passagesFor(model, lessonId)
    .filter((passage) => passage.kind === "hint")
    .sort((a, b) => (a.stepIndex || 0) - (b.stepIndex || 0))
    .map((passage) => passage.text);
}

// A method named in a how-to must appear in the example. Without this, a
// general "list" block can win over the block that actually calls sort().
const CODE_ACTIONS = new Set([
  "add", "append", "clear", "copy", "discard", "get", "insert", "join", "keys", "open", "pop",
  "read", "remove", "reverse", "sort", "split", "update", "values", "write",
]);

function lessonCode(model, lessonId, prefer = "") {
  const blocks = passagesFor(model, lessonId).filter((passage) => passage.code);
  if (!blocks.length) return null;
  const want = tokenize(prefer);
  const primary = want.find((token) => CODE_ACTIONS.has(token)) || "";
  const scored = blocks
    .map((passage) => {
      const code = String(passage.code || "").toLowerCase();
      const caption = String(passage.text || "").toLowerCase();
      // The caption says what the example teaches, so it matters more than a
      // word that only appears inside the code.
      const codeHits = want.filter((token) => code.includes(token)).length;
      const captionHits = want.filter((token) => caption.includes(token)).length;
      const primaryHit = primary ? code.includes(primary) || caption.includes(primary) : false;
      return { passage, primaryHit, hits: codeHits + captionHits * 2 };
    })
    .sort((a, b) => (primary ? Number(b.primaryHit) - Number(a.primaryHit) : 0)
      || b.hits - a.hits
      || a.passage.code.length - b.passage.code.length);
  return scored[0].passage;
}

function pickContext(model, entry) {
  const tokens = entry.tokens.filter((token) => token !== "=" && token !== "==");
  let best = null;
  if (!entry.lessonId) return null;
  for (const passage of passagesFor(model, entry.lessonId)) {
    if (!["overview", "body", "practice", "callout", "objective"].includes(passage.kind)) continue;
    if (passage.text.length < 45) continue;
    const hits = tokens.filter((token) => passage.tf.has(token)).length;
    if (!hits) continue;
    // A term buried at the end of an unrelated paragraph is not its explanation.
    const place = passage.norm.indexOf(normalize(entry.term));
    if (place < 0 || place > 140) continue;
    const kind = passage.kind === "body" ? 3 : passage.kind === "overview" ? 2.4 : passage.kind === "practice" ? 1.6 : passage.kind === "callout" ? 1.2 : passage.kind === "objective" ? 0.4 : 0;
    const fit = Math.abs(clipText(passage.text, 210).length - 150) / 150;
    const at = tokens.length ? passage.norm.indexOf(normalize(entry.term)) : -1;
    const early = at === 0 ? 2 : at > 0 && at < 14 ? 1.4 : 0;
    const order = Number(passage.source.split(":")[2] || 0);
    const score = kind + hits * 1.4 + early - fit - Math.min(6, order) * 0.22;
    if (!best || score > best.score) best = { passage, score };
  }
  return best?.passage || null;
}

function lexiconEntryFor(model, term, text, track) {
  const base = model.lexicon.get(normalize(term));
  if (!base) return null;
  const entries = base.variants?.length ? [base, ...base.variants] : [base];
  const wantGodot = track === "godot" || (track !== "python" && GODOT_PROMPT_WORDS.test(String(text || "")));
  return wantGodot
    ? (entries.find((item) => item.track === "godot") || base)
    : (entries.find((item) => item.track !== "godot") || base);
}

function termAnswer(model, entry) {
  const lines = [`**${entry.term}**`, "", entry.def];
  let links = [];
  let context = null;
  if (entry.curated) {
    if (entry.code) {
      lines.push("", "**Example**", "```" + (entry.lang || "python"), entry.code, "```");
    }
    if (entry.note) lines.push("", entry.note);
    lines.push("", `_Extra ${entry.track === "godot" ? "Godot" : "Python"} concept, offline._`);
    if (entry.href && entry.lessonTitle) {
      lines.push("", `Related lesson: **${entry.lessonTitle}**.`);
      links = [{ label: `Open ${entry.lessonTitle}`, href: entry.href }];
    }
  } else {
    context = pickContext(model, entry);
    if (context) lines.push("", clipText(context.text, 240));
    lines.push("", `You meet it in **${entry.lessonTitle}**.`);
    links = [{ label: `Open ${entry.lessonTitle}`, href: entry.href }];
  }
  const topic = {
    term: entry.term,
    def: entry.def,
    lesson: entry.lessonId ? { id: entry.lessonId, title: entry.lessonTitle } : null,
  };
  return {
    text: lines.join("\n"),
    links,
    kind: entry.curated ? "concept" : "definition",
    mode: "definition",
    topic,
    sources: [entry.source, context?.source].filter(Boolean),
  };
}

const CONTRAST = /\b(but|whereas|instead|unlike|however|change|changes|changed|mutable|immutable|grow|grows|fixed)\b/i;

function comparisonAnswer(model, concepts, ranked) {
  const list = (concepts || []).filter(Boolean).slice(0, 3);
  const [first, second] = list;
  if (!first || !second) return null;

  const candidates = ranked
    .map((item) => item.passage)
    .filter((passage) => passage.kind !== "term" && hasConcepts(passage, first, second));
  const both = list.every((item) => item.entry);
  // A bare operator pair ("= vs ==") needs the sentence that names both jobs.
  const operatorPair = /^(=|==)$/.test(first.label) && /^(=|==)$/.test(second.label);
  const shared = operatorPair
    ? candidates.find((passage) => /\b(assigns?|compares?)\b/i.test(passage.text)) || candidates[0]
    : candidates.find((passage) => CONTRAST.test(passage.text)) || (both ? null : candidates[0]);

  if (!both && !shared) return null;
  const heading = both
    ? `**${list.map((item) => item.entry.term).join(" vs ")}**`
    : `**${first.label} vs ${second.label}**`;
  const lines = [heading];
  if (both) {
    for (const item of list) lines.push("", `**${item.entry.term}** — ${item.entry.def}`);
  }
  if (shared) {
    lines.push("", clipText(shared.text, 300));
    if (!both) lines.push("", `You meet it in **${shared.lessonTitle}**.`);
  }
  const links = [];
  for (const item of list) {
    const entry = item.entry;
    if (entry?.href && entry.lessonTitle && !links.some((link) => link.href === entry.href)) {
      links.push({ label: `Open ${entry.lessonTitle}`, href: entry.href });
    }
  }
  if (shared?.href && shared.lessonTitle && !links.some((link) => link.href === shared.href)) {
    links.push({ label: `Open ${shared.lessonTitle}`, href: shared.href });
  }
  const firstLesson = first.entry?.lessonId && first.entry.lessonTitle
    ? { id: first.entry.lessonId, title: first.entry.lessonTitle }
    : null;
  return {
    text: lines.join("\n"),
    links: links.slice(0, 3),
    kind: "comparison",
    mode: "compare",
    topic: first.entry ? { term: first.entry.term, def: first.entry.def, lesson: firstLesson } : undefined,
    sources: [first.entry?.source, second.entry?.source, shared?.source].filter(Boolean),
  };
}

function hasConcepts(passage, first, second) {
  const check = (concept) => concept.entry
    ? concept.entry.tokens.every((token) => passage.tf.has(token))
    : passage.tf.has(stem(concept.label));
  return check(first) && check(second);
}

function lessonAnswer(model, passage, intent, hits = 1, prefer = "", lead = null) {
  const title = passage.lessonTitle;
  const steps = lessonSteps(model, passage.id);
  const hints = lessonHints(model, passage.id);
  const practice = model.passages.find((item) => item.id === passage.id && item.kind === "practice");
  const overview = model.passages.find((item) => item.id === passage.id && item.kind === "overview");
  let main = passage.text;
  let specificHowto = false;
  if (intent === "howto") {
    // A matched bullet or step is more specific than the practice brief:
    // "reverse a list" should show reverse(), not append/insert.
    specificHowto = SPECIFIC_KINDS.has(passage.kind) && hits >= 1;
    if (!specificHowto) main = steps.length
      ? (practice?.text || overview?.text || passage.text)
      : (overview?.text || practice?.text || passage.text);
  } else if (intent === "definition" || intent === "lesson") {
    // A definition of a lesson topic starts with the lesson outcome, not the
    // one bullet that happened to match the question.
    main = overview?.text || passage.text;
  }
  const lines = [`**${title}**`, ""];
  if (intent === "howto" && passage.kind === "objective" && lead?.def) {
    lines.push(`**${lead.term}** — ${clipText(lead.def, 200)}`, "");
  }
  lines.push(clipText(main, intent === "howto" ? 300 : 260));

  let help = (steps.length ? steps : intent === "howto"
    ? (passage.objectives || [])
    : (passage.objectives?.length ? passage.objectives : hints)).slice(0, 3);
  if (intent === "howto" && specificHowto) {
    // Keep only the lesson steps that talk about the asked action, so a
    // "reverse a list" answer does not list append, sort and copy instead.
    const words = new Set((String(prefer).toLowerCase().match(/[a-z0-9_]{3,}/g) || []).map(stem));
    for (const token of passage.titleTokens || []) words.delete(token);
    const source = steps.length ? steps : (passage.objectives || []);
    help = source.filter((step) => {
      if (step.trim() === main.trim()) return false;
      return (step.toLowerCase().match(/[a-z0-9_]{3,}/g) || []).some((word) => words.has(stem(word)));
    }).slice(0, 3);
    // A specific objective can match no other step by word; still give the
    // learner the lesson's next actions instead of a bare paragraph.
    if (!help.length) help = source.slice(0, 3);
  }
  if (help.length && passage.kind !== "body") {
    lines.push("", "**Do this**", ...help.map((item) => `• ${clipText(item, 150)}`));
  } else if (!specificHowto && passage.objectives?.length) {
    lines.push("", ...passage.objectives.slice(0, 2).map((item) => `• ${item}`));
  }
  if (intent === "howto") {
    const block = lessonCode(model, passage.id, `${prefer} ${lead?.term || ""}`);
    if (block) {
      const code = String(block.code || "").split("\n").slice(0, 10).join("\n").slice(0, 520);
      // Do not show an example that never calls the method the answer is about.
      const method = main.match(/^`([a-z_]+)\(\)`/i)?.[1];
      const methodShown = method ? new RegExp(`\\b${method}\\(`).test(code) : true;
      if (code && methodShown) lines.push("", "**Example**", "```" + (block.lang === "gdscript" ? "gdscript" : "python"), code, "```");
      else if (method && TRY_METHODS.has(method)) lines.push("", "**Example**", "```python", `items = [1, 2, 3]\nitems.${method}()\nprint(items)`, "```");
    }
  }
  return {
    text: lines.join("\n"),
    links: [{ label: `Open ${title}`, href: passage.href }],
    kind: "lesson",
    mode: intent === "howto" ? "howto" : "lesson",
    topic: { term: title, def: clipText(main, 150), lesson: { id: passage.id, title } },
    sources: [passage.source],
  };
}

function homeworkAnswer(model, passage) {
  const requirements = (passage.requirements || []).slice(0, 3).map((item) => `• ${item}`).join("\n");
  const hint = (passage.hints || [])[0];
  const text = `**H${passage.number} · ${passage.title}**\n\n${passage.brief}${requirements ? `\n\n${requirements}` : ""}${hint ? `\n\n_Start here: ${hint}_` : ""}`;
  return {
    text,
    links: [{ label: "Open this assignment", href: passage.href }],
    kind: "homework",
    mode: "homework",
    sources: [passage.source],
  };
}

function exampleAnswer(model, passage) {
  const block = passage.code ? passage : lessonCode(model, passage.id, passage.text);
  if (!block) return lessonAnswer(model, passage, "lesson");
  const code = String(block.code || "").split("\n").slice(0, 14).join("\n").slice(0, 700);
  const lang = block.lang === "gdscript" ? "gdscript" : "python";
  const lines = [`**${passage.lessonTitle}**`, ""];
  if (block.text) lines.push(clipText(block.text, 200), "");
  lines.push(`\`\`\`${lang}`, code, "```");
  return {
    text: lines.join("\n"),
    links: [{ label: `Open ${passage.lessonTitle}`, href: passage.href }],
    kind: "lesson",
    mode: "example",
    sources: [block.source],
  };
}

/** The noun a later "it" in a mixed question points back to. */
function previousPartTopic(part) {
  const text = String(part || "");
  const object = text.match(/\b(?:a|an|the)\s+([a-z][a-z0-9_+#.]*)\b/i);
  if (object && !STOP.has(object[1].toLowerCase())) return object[1];
  const words = text.toLowerCase().match(/[a-z][a-z0-9_+#.]*/g) || [];
  return [...words].reverse().find((word) => !STOP.has(word) && word.length > 2) || "";
}

/** Rewrite a short follow-up with the topic of the last answer. */
function applyFollowUp(prompt, context = {}) {
  const topic = context?.topic?.term ? String(context.topic.term).trim() : "";
  if (!topic) return prompt;
  const lower = normalize(prompt);
  if (/^(more|more please|tell me more|explain more|go deeper|simpler|in simple terms|again)[?.!]*$/.test(lower)) {
    return `${topic} explained in simple terms`;
  }
  if (/^why[?.!]*$/.test(lower)) return `why use ${topic}`;
  if (/^(example|give me an example|an example|show me|show me an example)[?.!]*$/.test(lower)) return `example of ${topic}`;
  const about = lower.match(/^(?:what|how) about (?:a |an |the )?([a-z0-9 +#.=]{2,30})\?*$/);
  if (about) return `What is the difference between ${topic} and ${about[1].trim()}?`;
  if (/\b(it|that|this)\b/.test(lower) && lower.split(/\s+/).length <= 12) {
    return prompt.replace(/\b(it|that|this)\b/i, topic);
  }
  return prompt;
}

/** "say that again", "repeat that", "again" and similar meta requests. */
export function repeatIntent(prompt) {
  const lower = normalize(prompt).replace(/[’]/g, "'").replace(/[.?!,~]+/g, " ").replace(/\s+/g, " ").trim();
  if (!lower || lower.length > 72) return false;
  const lead = "(?:(?:please|ok|okay|hey|yo|bro|so|now|can you|could you|would you|will you)\\s+)*";
  const target = "(?:that|it|this|your (?:last )?(?:answer|reply|response)|the (?:last )?(?:answer|reply|response))";
  return new RegExp(`^${lead}(?:say|tell me|show me|read|give me|repeat|do)\\s+${target}\\s+(?:again|once more|one more time)(?: please)?$`).test(lower)
    || new RegExp(`^${lead}(?:repeat(?: that| it| this| yourself| your last answer)?|say again|come again|again|what did you say|pardon|one more time|say it once more)(?: please)?$`).test(lower);
}

/** "I didn't say that", "that's not what I asked", "you misread me". */
export function correctionIntent(prompt) {
  const lower = normalize(prompt).replace(/[’]/g, "'").replace(/\s+/g, " ").trim();
  if (!lower || lower.length > 150) return false;
  return /\b(?:i|we)\s+(?:didn'?t|did not|never)\s+(?:say|ask|write|type|mean|request)\b/.test(lower)
    || /\bnot what i (?:said|asked|meant|typed|wrote|requested)\b/.test(lower)
    || /\bthat'?s not what (?:i|the user)\b/.test(lower)
    || /\byou (?:misread|misheard|misunderstood|read it wrong|heard me wrong)\b/.test(lower)
    || /\bwrong question\b/.test(lower);
}

/**
 * Handle conversation-level meta turns that must not reach the course model:
 * repeating the last answer word for word, and recovering after the learner
 * says the assistant answered the wrong question.
 */
// Show only the question stem, not a flattened option list, when recovering
// what the user asked.
function conversationQuestion(prompt) {
  const raw = String(prompt || "").trim();
  const parsed = parseChoiceQuestion(raw);
  return String(parsed?.stem || raw.split(/\n/)[0] || raw).replace(/\s+/g, " ").trim();
}

export function metaConversationAnswer(prompt, context = {}) {
  const raw = String(prompt || "").trim();
  if (!raw) return null;
  const previousAnswer = String(context.previousAnswer || "").trim();
  const previousPrompt = String(context.previousPrompt || "").trim();
  if (repeatIntent(raw)) {
    if (!previousAnswer) {
      return {
        text: "There is no earlier answer to repeat yet. Ask your question first, then say “say that again”.",
        mode: "repeat", kind: "guide", local: true, check: "No earlier answer in this chat", confidence: 0.7, verified: false,
      };
    }
    return {
      text: previousAnswer,
      links: Array.isArray(context.previousLinks) ? context.previousLinks : [],
      mode: "repeat", kind: "repeat", local: true, check: "Repeated the previous answer word for word", confidence: 0.99, verified: false,
      topic: context.topic,
    };
  }
  if (correctionIntent(raw)) {
    const metaLike = (value) => !value || repeatIntent(value) || correctionIntent(value) || repairIntent(value) || /^(hi|hello|hey|thanks|thank you|ok|okay|bye)\b/i.test(value);
    const directPrompt = !metaLike(previousPrompt) ? previousPrompt : "";
    const directAnswer = directPrompt && previousAnswer ? previousAnswer : "";
    const sourcePrompt = directPrompt || String(context.originalPrompt || "").trim();
    const sourceAnswer = directAnswer || (!directPrompt ? String(context.originalAnswer || "").trim() : "");
    const links = directPrompt && Array.isArray(context.previousLinks) && context.previousLinks.length
      ? context.previousLinks
      : Array.isArray(context.originalLinks) ? context.originalLinks : [];
    if (sourcePrompt && sourceAnswer) {
      return {
        text: `**You're right — that is not what you said.**\n\nYou asked: “${clipText(conversationQuestion(sourcePrompt), 180)}”\n\n${sourceAnswer}`,
        links,
        mode: "repeat", kind: "repeat", local: true, check: "Recovered your earlier question and its answer", confidence: 0.95, verified: false,
        topic: context.topic,
      };
    }
    if (sourcePrompt) {
      return {
        text: `**You're right — let me answer what you actually asked.**\n\n“${clipText(sourcePrompt.replace(/\s+/g, " "), 180)}”`,
        links, mode: "clarify", kind: "guide", local: true, check: "Restated your earlier question", confidence: 0.7, verified: false,
      };
    }
    return {
      text: "**You're right — let me start from your words.**\n\nWhat would you like me to answer? Paste your question (or the part of the page you mean) and I will answer that one thing.",
      links: [], mode: "clarify", kind: "guide", local: true, check: "Asked for the real question", confidence: 0.6, verified: false,
    };
  }
  return null;
}

const PAGE_QUESTION = /\b(?:(?:do|can|could)\s+you\s+(?:see|know|recogni[sz]e|read|access)\b[^.!?]{0,28}\b(?:this|current|open)?\s*(?:page|lesson|screen|site|app)|what\s+(?:page|lesson|screen)\s+(?:is\s+this|am\s+i\s+(?:on|looking\s+at|viewing|seeing)|are\s+we\s+(?:on|viewing))|what\s+page\s+am\s+i\s+on|where\s+am\s+i(?:\s+right\s+now)?[?.!]*$|what\s+am\s+i\s+(?:looking\s+at|seeing|viewing)|what\s+is\s+this\s+(?:page|lesson|screen)|what(?:'s|\s+is)\s+(?:on|in)\s+this\s+(?:page|lesson)|describe\s+(?:this|the\s+current)\s+(?:page|lesson|screen)|tell\s+me\s+about\s+this\s+(?:page|lesson|screen)|is\s+this\s+(?:the\s+)?[\w -]{0,30}(?:page|lesson)|help\s+(?:me\s+)?(?:with|on)\s+(?:this|the\s+current)\s+page|i\s+need\s+help\s+(?:with|on)\s+this\s+page|(?:explain|summari[sz]e|overview\s+of)\s+(?:this|the\s+current)\s+(?:page|lesson)|what\s+does\s+this\s+(?:page|lesson)\s+(?:teach|cover|show))\b/i;

const PAGE_DESCRIPTIONS = Object.freeze({
  home: "the Home dashboard. It shows today's next step, your study plan, quick stats and links to the playground and Byte Arcade",
  course: "the Course map. It lists every Python module and lesson with your progress",
  godot: "the Godot track. It has 15 GDScript lessons for 2D games, from the Godot editor to exporting a build",
  playground: "the Playground. You write and run Python here; ask me to trace or review your code",
  homework: "the Homework page. It lists assignments with requirements, hints and real checks",
  arcade: "Byte Arcade. It holds quick practice games for Python and Godot ideas",
  revision: "the Revision hub. It holds due flashcards, weak topics and mixed practice",
  timetable: "the Timetable. It sets your weekly study plan and session length",
  progress: "the Progress page. It shows lessons done, XP, streak and your activity",
  settings: "Settings. It controls appearance, accent colour, study rhythm, Refine AI and data",
  docs: "the Docs page. It holds reference sheets and guides",
});

/** Answer "do you see this page and what is it?" from the open page context. */
export function pageAnswer(prompt, context = {}) {
  const raw = String(prompt || "").trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (!PAGE_QUESTION.test(lower)) return null;
  const lesson = context.lesson || null;
  const homework = context.homework || null;
  const module = context.module || null;
  const route = String(context.route || "");
  const label = String(context.label || "");
  const sees = /\b(?:do|can|could)\s+you\s+(?:see|know|recogni[sz]e|read|access)\b/i.test(lower);
  if (lesson) {
    const code = `${lesson.track === "godot" ? "G" : "L"}${String(lesson.number ?? "").padStart(2, "0")}`;
    const objectives = (lesson.objectives || []).slice(0, 3).map((item) => `• ${item}`).join("\n");
    const practice = lesson.practice?.brief || "";
    const lines = [
      sees ? "**Yes — I can see the page you have open.**" : `**This page: ${lesson.title}**`,
      "",
      `It is **${lesson.title}** (${lesson.track === "godot" ? "Godot" : "Python"} track, lesson ${code}).`,
    ];
    if (lesson.outcome || lesson.blurb) lines.push("", `**Goal:** ${lesson.outcome || lesson.blurb}`);
    if (objectives) lines.push("", "**What it covers**", objectives);
    if (practice) lines.push("", `**Try this first:** ${practice}`);
    lines.push("", "Ask me to explain any step, or say “quiz me” for a quick check.");
    return {
      text: lines.join("\n"),
      links: [{ label: `Open ${lesson.title}`, href: `#/lesson/${lesson.id}` }],
      mode: "page", kind: "page",
      topic: { term: lesson.title, def: clipText(lesson.outcome || lesson.blurb || "", 150), lesson: { id: lesson.id, title: lesson.title } },
      check: "Read from the open lesson page", confidence: 0.95, verified: false,
    };
  }
  if (homework) {
    const brief = String(homework.brief || homework.blurb || homework.description || homework.outcome || "").replace(/\s+/g, " ").trim();
    const lines = [
      sees ? "**Yes — I can see the page you have open.**" : `**This page: ${homework.title}**`,
      "",
      `It is the **${homework.title}** homework assignment${homework.number ? ` (H${homework.number})` : ""}.`,
    ];
    if (brief) lines.push("", `**Brief:** ${clipText(brief, 280)}`);
    const reqs = (homework.requirements || homework.deliverables || []).slice(0, 3)
      .map((item) => (typeof item === "string" ? item : item?.text || item?.title || "")).filter(Boolean);
    if (reqs.length) lines.push("", "**Requirements**", reqs.map((item) => `• ${clipText(item, 120)}`).join("\n"));
    lines.push("", "Ask me about a requirement, or paste your code and ask for a review.");
    return {
      text: lines.join("\n"),
      links: [{ label: `Open ${homework.title}`, href: `#/homework/${homework.id}` }],
      mode: "page", kind: "page",
      topic: { term: homework.title, def: clipText(brief, 150) },
      check: "Read from the open homework page", confidence: 0.95, verified: false,
    };
  }
  if (module) {
    const lines = [
      sees ? "**Yes — I can see the page you have open.**" : `**This page: ${module.title}**`,
      "",
      `It is **${module.title}**, module ${module.id} of the Python course.`,
    ];
    if (module.outcome || module.blurb) lines.push("", `**Goal:** ${module.outcome || module.blurb}`);
    if (module.lessons?.length) lines.push("", `It has ${module.lessons.length} lesson${module.lessons.length === 1 ? "" : "s"}. Ask me which lesson to start with.`);
    return {
      text: lines.join("\n"), links: [{ label: "Open the course", href: `#/course?m=${module.id}` }],
      mode: "page", kind: "page", check: "Read from the open module page", confidence: 0.93, verified: false,
    };
  }
  if (route && Object.prototype.hasOwnProperty.call(PAGE_DESCRIPTIONS, route)) {
    const name = label || route[0].toUpperCase() + route.slice(1);
    return {
      text: `${sees ? "**Yes — I can see the page you have open.**" : `**This page: ${name}**`}\n\nThis is **${name}** — ${PAGE_DESCRIPTIONS[route]}.\n\nOpen a lesson, homework or module and ask again when you want detail about that page.`,
      links: [], mode: "page", kind: "page", check: "Read from the open page route", confidence: 0.9, verified: false,
    };
  }
  if (route) {
    return {
      text: `${sees ? "**Yes — I can see which page is open.**" : `**This page: ${label || route}**`}\n\nYou are on the **${label || route}** page in Code Companion.\n\nOpen a lesson or homework page and ask again for its goal and steps.`,
      links: [], mode: "page", kind: "page", check: "Read from the open page route", confidence: 0.85, verified: false,
    };
  }
  return {
    text: "**I cannot see your screen directly.** This chat only gets page context when you use it inside Code Companion.\n\nTell me the lesson title (for example “Area2D and collision shapes”), or open that lesson page and ask again. I will then tell you its goal, key steps and first practice task.",
    links: [], mode: "guide", kind: "guide", check: "No page context was provided", confidence: 0.65, verified: false,
  };
}

/** A short rejection or frustration, not a technical question. */
export function repairIntent(prompt) {
  const lower = normalize(prompt).replace(/[.?!,~]+/g, " ").replace(/\s+/g, " ").trim();
  if (!lower || lower.length > 80) return false;
  if (correctionIntent(prompt)) return true;
  const words = lower.split(/\s+/).filter(Boolean);
  if (words.length > 10) return false;
  // Never hijack a real Python, course or domain question.
  if (/\b(?:python|code|coding|script|program|function|error|exception|traceback|bug|debug|lesson|homework|course|term|quiz|list|tuple|dictionary|set|string|integer|float|boolean|variable|loop|range|class|object|file|module|import|print|input|output|godot|gdscript|game|duplicate|explain|example|meaning|difference|how do|how does|what is|what are|why)\b/.test(lower)) return false;
  return /^(?:no+|nope|nah|bad|omg|bruh|bro|ugh|argh|wtf|huh|seriously|come on|stop|wait)\b/.test(lower)
    || /\b(?:wrong|bad|not right|not correct|incorrect|not good|no good|meh|bad answer|not helpful|useless|terrible|awful|garbage|trash|redo|retry|try again|regenerate|remake|you misunderstood|not what i meant|i meant|fix it|fix that|do it again)\b/.test(lower);
}

/** Recover from a bad answer: retry with a real example, or ask one useful question. */
function repairAnswer(context = {}) {
  const previousPrompt = String(context.previousPrompt || "").trim();
  const previousAnswer = String(context.previousAnswer || "");
  const topicTerm = String(context.topic?.term || "").trim();
  if (previousPrompt) {
    const retry = generateCode(previousPrompt);
    if (retry && retry.source) {
      const proposed = scriptAnswer(retry);
      const same = previousAnswer.includes(retry.source) || previousAnswer.trim() === proposed.text.trim();
      if (!same) {
        const wasPlaceholder = /clean starting point|# 1\. Check the input|Small script skeleton|tell me the input, the output/i.test(previousAnswer)
          || /^Function:/.test(topicTerm);
        const opening = wasPlaceholder
          ? "**You are right — my last answer was only a skeleton.** Here is a real, runnable example for your request:"
          : "**Let me try that again with a concrete example.**";
        return {
          ...proposed,
          text: `${opening}\n\n${proposed.text}`,
          local: true,
          model: LOCAL_MODEL.name,
          repaired: true,
        };
      }
    }
  }
  const name = extractFunctionName(previousPrompt) || extractFunctionName(topicTerm);
  const example = name ? ` For example: \`${name}([1, 2, 2]) -> True\` and \`${name}([1, 2, 3]) -> False\`.` : "";
  const usableTopic = topicTerm && !/^Function:/.test(topicTerm) && !/^(?:print|say|tell|show|repeat|that|this|it)\b/i.test(topicTerm) && topicTerm.split(/\s+/).length <= 5;
  const subject = usableTopic ? ` about **${clipText(topicTerm, 60)}**` : name ? ` for \`${name}\`` : "";
  const asked = previousPrompt && previousPrompt.split(/\s+/).length <= 24 && !repeatIntent(previousPrompt) && !correctionIntent(previousPrompt)
    ? `\n\nYour question was: “${clipText(previousPrompt.replace(/\s+/g, " "), 160)}”.`
    : "";
  const lines = [
    "**My last answer missed the mark.**",
    "",
    `Tell me what to change${subject}, or give one detail: what goes in, what should come out, or one example.${example}${example ? "" : " I will not repeat the same answer."}${asked}`,
  ];
  return {
    text: lines.join("\n"),
    links: context.topic?.lesson ? [{ label: `Open ${context.topic.lesson.title}`, href: `#/lesson/${context.topic.lesson.id}` }] : [],
    kind: "guide",
    mode: "clarify",
    webQuery: false,
    topic: context.topic,
    check: "Waiting for one detail; no guess repeated",
    confidence: 0.6,
    local: true,
    model: LOCAL_MODEL.name,
  };
}

const OTHER_LANGUAGES = /\b(javascript|typescript|java|html|css|php|ruby|rust|swift|kotlin)\b|\b(c\+\+|c#)/i;
const C_LANGUAGE = /\bin\s+(c)(?!\+\+|#)\b|\bc\s+language\b/i;

// Filler words do not make a question outside the course.
const FILLER = new Set([
  "actually", "basic", "basics", "beginner", "correctly", "english", "exactly", "honestly", "kindly", "maybe",
  "plain", "please", "preferably", "properly", "quick", "quickly", "really", "safely", "simply", "today",
]);

// Connectives can be absent from a lesson without making the question outside it.
const COVERAGE_FILLER = new Set(["check", "if", "then", "else", "verify", "when"]);
// No-argument list methods that a one-line example can show directly.
const TRY_METHODS = new Set(["clear", "pop", "reverse", "sort"]);
const SPECIFIC_KINDS = new Set(["body", "bullet", "step", "callout", "objective"]);
const KIND_ORDER = { body: 0, step: 0, bullet: 1, callout: 1, objective: 2 };

/** Words the course has never seen: a topic it cannot check. */
function unknownWords(model, text) {
  const vocab = model.vocabulary || new Set(model.idf.keys());
  return [...new Set(plainWords(text))].filter((word) =>
    word.length >= 4
    && !/\d/.test(word)
    && !STOP.has(word)
    && !FILLER.has(word)
    && !DOMAIN.has(word)
    && !hasOwn(ALIASES, word)
    && !hasOwn(SPELLING, word)
    && !vocab.has(stem(word))
    && !model.compounds?.has(word)
    && !model.commonWords?.has(word)
    && !model.commonWords?.has(stem(word))
    && !model.offlineWords?.has(word));
}

/**
 * A general English word from the offline bank. This is a fallback: a course
 * answer always wins first. The labels make clear that it is not the course.
 */
function offlineWordAnswer(model, prompt) {
  if (!/^(?:what|who|explain|define|tell me about|meaning of)\b/i.test(String(prompt || ""))) return null;
  const value = normalize(prompt)
    .replace(/^(?:can|could|would)\s+you\s+(?:please\s+)?/i, "")
    .replace(/^what\s+does\s+the\s+word\s+/i, "")
    .replace(/^what\s+(?:does|do)\s+/i, "")
    .replace(/^what(?:'s| is| are)\s+(?:a|an|the)?\s*/i, "")
    .replace(/^who\s+(?:is|are|was|were)\s+(?:a|an|the)?\s*/i, "")
    .replace(/^(?:explain|define|tell me about|meaning of)\s+(?:a|an|the)?\s*/i, "")
    .replace(/\s+mean(?:ing)?$/i, "")
    .replace(/[?.!]+$/g, "")
    .trim();
  if (!/^[a-z]{2,30}$/i.test(value) || STOP.has(value)) return null;
  const entry = model.offlineWords?.get(value) || model.offlineWords?.get(stem(value));
  if (!Array.isArray(entry) || !entry.length) return null;
  // "What is a seat?" asks for the noun, not the verb. The article is a simple
  // signal; a "what does X mean?" question keeps the frequency order.
  const wantsNoun = /\b(?:a|an)\s+[a-z]/i.test(prompt) && !/\b(?:does|do|to)\b/i.test(prompt);
  const senses = [...entry].sort((a, b) => {
    if (!wantsNoun) return 0;
    return (a.p === "noun" ? 0 : 1) - (b.p === "noun" ? 0 : 1);
  }).slice(0, 3);
  const title = value.charAt(0).toUpperCase() + value.slice(1).toLowerCase();
  const lines = [`**${title}**`, ""];
  for (const sense of senses) {
    lines.push(`• _(${sense.p})_ ${sense.d}${sense.e ? ` Example: “${sense.e}”` : ""}`);
  }
  lines.push("", "_General English, offline. This is not from the course._");
  return {
    text: lines.join("\n"),
    links: [],
    kind: "definition",
    mode: "offline",
    topic: { term: value, def: senses[0].d, lesson: null },
    sources: [],
  };
}

/** A useful answer when the question does not match a lesson. */
function guideAnswer(prompt, detail = []) {
  const clean = clipText(prompt, 140);
  const extra = detail.length ? ` I do not know **${detail.slice(0, 2).join("**, **")}** from this course.` : "";
  return {
    text: `**I could not match that to a course lesson.**\n\n“${clean}” did not match a lesson or term closely enough, so I will not guess.${extra}\n\nI can help with Python, Godot, this course's lessons, homework and study plans. Try a course term, “explain this lesson”, “review my code”, or “where is the ... homework?”.\n\nFor a general question, Web look-up can add a dictionary or Wikipedia fact when it is on. A connected model gives broader answers, and Refine AI 6's built-in local model is free too.`,
    links: [
      { label: "Open the course", href: "#/course" },
      { label: "Open homework", href: "#/homework" },
      { label: "Open the glossary", href: "#/help" },
    ],
    kind: "guide",
    mode: "guide",
    sources: [],
  };
}

function menuAnswer(model) {
  const lesson = model.passages.find((passage) => passage.id === "G11" && passage.kind === "overview")
    || model.passages.find((passage) => passage.id === "G11");
  const title = lesson?.lessonTitle || "HUD, game over and restart";
  const lines = [
    "**A Godot menu**",
    "",
    "A menu uses the same screen-space pattern as the HUD: a `CanvasLayer` with `Control` nodes on top of the game.",
    "",
    "1. Add a `CanvasLayer`, then a `Control` root. Set the control to the full rect.",
    "2. Add a `VBoxContainer` for the buttons. It keeps them in one column when the window changes.",
    "3. Add `Button` nodes for Start, Options and Quit. Connect each button's `pressed` signal in the editor.",
    "4. Change scene for Start:",
    "```gdscript",
    'get_tree().change_scene_to_file("res://game.tscn")',
    "```",
    "5. For a pause menu, set `get_tree().paused = true` and set the menu's `process_mode` to `Node.PROCESS_MODE_ALWAYS` so it still responds.",
    "",
    `The **${title}** lesson covers the \`CanvasLayer\`, anchors and pause pattern.`,
  ];
  return {
    text: lines.join("\n"),
    links: lesson ? [{ label: `Open ${title}`, href: lesson.href }] : [],
    kind: "lesson",
    mode: "howto",
    topic: { term: "Godot menu", def: "A CanvasLayer with Control nodes and Buttons.", lesson: lesson ? { id: "G11", title } : null },
    sources: lesson ? [lesson.source] : [],
  };
}

function duplicatesAnswer(model) {
  const lesson = model.passages.find((passage) => passage.id === "L23" && passage.kind === "overview");
  const lines = [
    "**Remove duplicates**",
    "",
    "A `set` holds only unique values. Convert the list to a set when order does not matter.",
    "",
    "**Example**",
    "```python",
    "items = [1, 2, 2, 3, 3]",
    "unique = list(dict.fromkeys(items))  # keeps the first order",
    "print(unique)",
    "",
    "fast = list(set(items))  # order is not kept",
    "print(fast)",
    "```",
    "",
    "Use `dict.fromkeys(items)` when the order matters. Use `set(items)` when it does not.",
  ];
  return {
    text: lines.join("\n"),
    links: lesson ? [{ label: `Open ${lesson.lessonTitle}`, href: lesson.href }] : [],
    kind: "lesson",
    mode: "howto",
    topic: lesson
      ? { term: "remove duplicates", def: "A set keeps only unique values.", lesson: { id: lesson.id, title: lesson.lessonTitle } }
      : undefined,
    sources: lesson ? [lesson.source] : [],
  };
}

function relatedLesson(model, id) {
  const overview = passagesFor(model, id).find((passage) => passage.kind === "overview");
  return overview
    ? { id, title: overview.lessonTitle, href: overview.href, source: overview.source }
    : null;
}

function cardAnswer({ lines, related, term, def }) {
  return {
    text: lines.join("\n"),
    links: related ? [{ label: `Open ${related.title}`, href: related.href }] : [],
    kind: "lesson",
    mode: "howto",
    topic: { term, def, lesson: related ? { id: related.id, title: related.title } : null },
    sources: related ? [related.source] : [],
  };
}

function wrongTrackAnswer(entry, track) {
  const other = entry.track === "godot" ? "Godot" : "Python";
  const lesson = entry.href && entry.lessonTitle ? { id: entry.lessonId, title: entry.lessonTitle, href: entry.href } : null;
  const lines = [
    `**${entry.term} is a ${other} concept**`, "",
    `You asked on the ${track === "godot" ? "Godot" : "Python"} track, so I will not show a ${other} example here.`,
    "",
    entry.def,
  ];
  if (lesson) lines.push("", `Read the ${other} lesson **${lesson.title}**, or switch to the ${other} chat tab for the full example.`);
  else lines.push("", `Switch to the ${other} chat tab for the full example.`);
  return {
    text: lines.join("\n"),
    links: lesson ? [{ label: `Open ${lesson.title}`, href: lesson.href }] : [],
    kind: "guide",
    mode: "guide",
    webQuery: false,
    topic: { term: entry.term, def: entry.def, lesson: lesson ? { id: lesson.id, title: lesson.title } : null },
    sources: [entry.source],
  };
}

function recipeAnswer(model, prompt) {
  const raw = String(prompt || "");
  if (!/\b(how|can|could|write|make|show|give|check|count|merge|combine|flatten|sort|reverse|swap|average|sum|total|add up|handle|explain|define|what is|what does)\b/i.test(raw)) return null;
  const recipe = RECIPES.find((item) => item.pattern.test(raw));
  if (!recipe) return null;
  const related = relatedLesson(model, recipe.lesson);
  const lines = [
    `**${recipe.title}**`, "",
    "**Example**",
    "```python",
    recipe.code,
    "```",
    "",
    recipe.note,
  ];
  if (related) lines.push("", `Closest lesson: **${related.title}**.`);
  return cardAnswer({ lines, related, term: recipe.title, def: recipe.note });
}

function practiceAnswer(model, raw) {
  if (!/\b(?:practice|exercise|mini[- ]?task|task)\b/i.test(raw)) return null;
  if (!/\b(?:give|make|create|suggest|show|need|want|send|start|tiny|small|quick)\b/i.test(raw)
    && !/^(?:practice|exercise|task)\b/i.test(raw.trim())) return null;
  if (/\bhomework\b/i.test(raw) && !/\b(?:practice|exercise|task)\b/i.test(raw)) return null;
  const task = PRACTICE_TASKS.find((item) => item.pattern.test(raw))
    || (/(?:godot|gdscript)/i.test(raw) ? PRACTICE_TASKS.find((item) => item.id === "godot") : PRACTICE_TASKS.find((item) => item.id === "functions"));
  if (!task) return null;
  const related = relatedLesson(model, task.lesson);
  const lines = [
    `**Practice task: ${task.title}**`, "",
    task.task, "",
    "**Starter**",
    `\`\`\`${task.lang || "python"}`,
    task.starter.trimEnd(),
    "```", "",
    `**Check:** ${task.check}`, "",
    `**Stretch:** ${task.stretch}`,
  ];
  if (related) lines.push("", `Closest lesson: **${related.title}**.`);
  const answer = cardAnswer({ lines, related, term: task.title, def: task.task });
  return { ...answer, topic: { term: task.title, def: task.task, lesson: related ? { id: related.id, title: related.title } : null } };
}

function godotGameAnswer(model) {
  const start = relatedLesson(model, "G01");
  const finish = relatedLesson(model, "G15");
  const lines = [
    "**Make your first Godot game**", "",
    "1. Install Godot 4 and create a 2D project. Learn the editor with **Open the engine** (G01).",
    "2. Put a `CharacterBody2D` in a scene with a `CollisionShape2D` and a `Sprite2D`.",
    "3. Read input with `Input.get_vector(...)`, set `velocity`, and call `move_and_slide()` (G05).",
    "4. Add a coin as an `Area2D`. Connect `body_entered` to a script that adds a point and calls `queue_free()` (G07, G08).",
    "5. Add a HUD with a score label, a restart button, and a saved best score (G11, G12).",
    "6. Export a Windows build when the loop feels fun (G14).",
    "",
    "Start with the smallest loop that works: move, collect, score, restart. Add one feature at a time and press F6 after each change.",
  ];
  const links = [start, finish].filter(Boolean).map((lesson) => ({ label: `Open ${lesson.title}`, href: lesson.href }));
  return {
    text: lines.join("\n"),
    links,
    kind: "lesson",
    mode: "howto",
    topic: { term: "first Godot game", def: "Move a CharacterBody2D, collect a coin, show a score, then export.", lesson: start ? { id: start.id, title: start.title } : null },
    sources: [start?.source, finish?.source].filter(Boolean),
  };
}

function godotButtonAnswer(model) {
  const related = relatedLesson(model, "G11");
  const lines = [
    "**Add a button in Godot**", "",
    "1. In the scene tree, click **+** and add a `CanvasLayer`, then a `Control` under it. Set the control to the full rect.",
    "2. Add a `VBoxContainer` inside the control so buttons stay in one column on any window size.",
    "3. Add a `Button` under the container. Set its **Text** in the Inspector, such as `Start`.",
    "4. Connect the button's `pressed` signal in the **Node → Signals** tab to a script function:",
    "```gdscript",
    "func _on_start_pressed() -> void:",
    '    get_tree().change_scene_to_file("res://game.tscn")',
    "```",
    "5. Or make a button from code:",
    "```gdscript",
    "var button := Button.new()",
    'button.text = "Start"',
    "button.pressed.connect(_on_start_pressed)",
    "add_child(button)",
    "```",
    "",
    "If clicks do nothing, check that the control is not behind another control and that `mouse_filter` is not set to Ignore.",
  ];
  if (related) lines.push("", `Read the full pattern in **${related.title}**.`);
  return cardAnswer({ lines, related, term: "Godot button", def: "A Button inside a Control and VBoxContainer, with its pressed signal connected." });
}

function godotExportAnswer(model) {
  const related = relatedLesson(model, "G14");
  const lines = [
    "**Export a Godot game**", "",
    "1. Install the export templates for your exact Godot version: **Editor → Manage Export Templates → Download and Install**. They are about 1 GB.",
    "2. Open **Project → Export**, click **Add…**, then choose **Windows Desktop** (or **Web**).",
    "3. Click **Export Project**, pick an empty folder, and save. Keep the `.pck` file beside the `.exe`, or enable embedding.",
    "4. Run the exported game outside Godot. Zip the whole folder before you share it.",
    "",
    "If Export is greyed out, the export templates are missing. The lesson gives the full walkthrough.",
  ];
  if (related) lines.push("", `Read the full steps in **${related.title}**.`);
  return cardAnswer({
    lines,
    related,
    term: "Godot export",
    def: "Install the export templates, add a Windows preset, then export the project.",
  });
}

/** A short, practical answer to "how do I write better code?". */
function improveAnswer(model, track = "", focus = "general") {
  const godot = track === "godot";
  const pythonLessons = {
    speed: ["L23", "L24", "L20"],
    safety: ["L32", "L42", "L31"],
    readability: ["L30", "L38", "L43"],
    general: ["L30", "L42", "L43"],
  };
  const godotLessons = {
    speed: ["G03", "G10", "G08"],
    safety: ["G08", "G09", "G03"],
    readability: ["G02", "G04", "G08"],
    general: ["G02", "G04", "G08"],
  };
  const pythonCopy = {
    speed: `**Make your code run faster**

• Measure first. Time the slow part with \`time.perf_counter()\` or \`timeit\`.
• Use the right structure: a \`set\` or \`dict\` lookup is faster than scanning a long list.
• Move repeated work out of the loop. Build the result in one pass.
• Stop when it is fast enough. Keep the clearer version until a measurement proves the need.`,
    safety: `**Make your code safer**

• Validate input at the edge: type, range and the empty case.
• Catch only the errors you expect. Use specific exception types, never a bare \`except\`.
• Guard the risky line: check for zero before you divide, and check the length before you index.
• Test the bad input and the boundary case, not only the happy path.`,
    readability: `**Make your code easier to read and change**

• Give each function one job. Split a function that validates, calculates and prints.
• Use names that say what the value means: \`total_score\`, not \`x\`.
• Return early for bad input, so the main path stays easy to follow.
• Add a docstring or type hints when the purpose is not obvious.
• Test one small case after each change. Change one thing, then check again.`,
    general: `**Make your code easier to read and change**

• Give each function one job. Split a function that validates, calculates and prints.
• Use names that say what the value means: \`total_score\`, not \`x\`.
• Validate input and test the bad cases, not only the happy path.
• Measure before you optimize. Keep the clearer version until a measurement proves the need.`,
  };
  const godotCopy = {
    speed: `**Make your Godot game run faster**

• Measure first. Use the Godot profiler or a timer. Do not guess.
• Do not do heavy work in \`_process\`. Do it in \`_ready\`, a timer or a signal.
• Cache node lookups with \`@onready\`. Do not call \`get_node()\` every frame.
• Turn polling into signals. Update only when something changes.`,
    safety: `**Make your Godot game safer**

• Check \`is_instance_valid()\` before you use a node that may be freed.
• Use \`queue_free()\` and drop stale references.
• Validate exported values and array indexes.
• Guard division and missing nodes before you use them.`,
    readability: `**Make your Godot code easier to read and change**

• Keep each scene focused on one job, with a small node tree.
• Use clear node and variable names. Add a type to exported variables.
• Connect signals instead of reaching across the tree by a long path.
• Test one scene at a time. Run the game after each change.`,
    general: `**Make your Godot code easier to read and change**

• Keep each scene focused on one job, with a small node tree.
• Use clear node and variable names. Add a type to exported variables.
• Connect signals instead of reaching across the tree by a long path.
• Profile before you optimize. Keep the simpler version until a measurement proves the need.`,
  };
  const lessons = ((godot ? godotLessons : pythonLessons)[focus] || (godot ? godotLessons : pythonLessons).general)
    .map((id) => model.passages.find((passage) => passage.id === id && passage.kind === "overview"))
    .filter(Boolean);
  const body = (godot ? godotCopy : pythonCopy)[focus] || (godot ? godotCopy : pythonCopy).general;
  const examples = godot ? {
    speed: `@onready var score_label: Label = $ScoreLabel

func add_score(points: int) -> void:
    score += points          # no get_node() in _process
    score_label.text = str(score)`,
    safety: `@onready var target: Node2D = get_node_or_null("Target")

func _ready() -> void:
    if is_instance_valid(target):
        target.queue_free()`,
    readability: `signal scored(points: int)

func add_score(points: int) -> void:
    score += points
    scored.emit(points)`,
    general: `@onready var score_label: Label = $ScoreLabel

func add_score(points: int) -> void:
    score += points
    score_label.text = str(score)`,
  } : {
    speed: `import time

numbers = list(range(100_000))
start = time.perf_counter()
found = 99_999 in set(numbers)   # a set lookup is fast
print(found, f"{time.perf_counter() - start:.6f}s")`,
    safety: `def share(total: float, people: int) -> float:
    if people <= 0:
        raise ValueError("people must be above zero")
    return total / people

try:
    print(share(10, 0))
except ValueError as err:
    print("Bad input:", err)`,
    readability: `def average(scores: list[int]) -> float:
    if not scores:
        return 0
    return sum(scores) / len(scores)

print(average([4, 8, 10]))`,
    general: `def average(scores: list[int]) -> float:
    if not scores:
        return 0
    return sum(scores) / len(scores)

print(average([4, 8, 10]))`,
  };
  const code = examples[focus] || examples.general;
  const terms = {
    speed: godot ? "fast Godot code" : "fast code",
    safety: godot ? "safe Godot code" : "safe code",
    readability: godot ? "clean Godot code" : "clean code",
    general: godot ? "clean Godot code" : "clean code",
  };
  return {
    text: `${body}\n\n**Example**\n\`\`\`${godot ? "gdscript" : "python"}\n${code}\n\`\`\`\n\nThese lessons go deeper:`,
    links: lessons.map((passage) => ({ label: `Open ${passage.lessonTitle}`, href: passage.href })),
    kind: "lesson",
    mode: "lesson",
    topic: lessons[0]
      ? { term: terms[focus] || terms.general, def: clipText(body.split("\n\n")[0].replace(/\*\*/g, ""), 150), lesson: { id: lessons[0].id, title: lessons[0].lessonTitle } }
      : undefined,
    sources: lessons.map((passage) => passage.source).filter(Boolean),
  };
}

const CHOICE_STOP = new Set(["the", "and", "for", "with", "that", "this", "from", "into", "are", "was", "were", "has", "have", "its", "you", "your", "not", "but", "can", "will"]);

/** Match a choice question against the exact lesson quiz, then calculation, then course retrieval. */
function localChoiceAnswer(model, raw, context = {}) {
  const parsed = parseChoiceQuestion(raw);
  if (!parsed) return null;
  const negated = isNegatedQuestion(parsed.stem);
  const choiceRefusal = () => ({
    text: `**I cannot pick one option safely here.**\n\nThis multiple-choice question is not covered by a checked lesson quiz or one of my local rules${negated ? ", and it uses a negative such as “NOT”, “EXCEPT” or “false”, so a guess could flip the answer" : ""}. Re-read the lesson section, or ask the question without the options and I will explain the idea.`,
    links: [], sources: [], mode: "choice", kind: "guide", local: true,
    verified: false, confidence: 0.45, check: "Refused: no checked answer for this option set",
  });
  // 1) The same question exists in a lesson quiz: reuse its checked answer.
  if (model?.quizzes?.size) {
    const key = quizKey(parsed.stem);
    let quiz = model.quizzes.get(key);
    // A fuzzy quiz match ignores added words such as NOT or EXCEPT, so it is
    // only safe when the stem has no negation.
    if (!quiz && !negated) {
      const words = new Set(tokenize(parsed.stem));
      if (words.size >= 3) {
        let best = null;
        for (const item of model.quizzes.values()) {
          const qWords = new Set(tokenize(item.q));
          let common = 0;
          for (const word of words) if (qWords.has(word)) common += 1;
          const union = words.size + qWords.size - common;
          const score = union ? common / union : 0;
          if (score >= 0.8 && (!best || score > best.score)) best = { item, score };
        }
        quiz = best?.item;
      }
    }
    if (quiz && Array.isArray(quiz.options) && Number.isInteger(quiz.answer)) {
      const correctText = quiz.options[quiz.answer];
      const index = matchChoiceOption(parsed.options, correctText);
      if (index >= 0) {
        const option = parsed.options[index];
        const why = String(quiz.why || "That is the answer the lesson gives.");
        const letter = option.letter;
        return {
          text: parsed.oneAnswer ? `**${letter}) ${option.text}**` : `**${letter}) ${option.text}**\n\n${why}`,
          answer: letter, choice: option.text, mode: "choice", kind: "choice",
          links: [{ label: `Open ${quiz.title}`, href: quiz.href }],
          topic: { term: quiz.title, def: clipText(why, 150), lesson: { id: quiz.id, title: quiz.title } },
          sources: [`${quiz.id}:quiz:${quiz.index}`],
          verified: true, confidence: 0.98, check: "Checked against the lesson quiz",
        };
      }
    }
  }
  // A negative question with no exact quiz answer is refused, not guessed.
  if (negated) return context._choiceLookup === false ? null : choiceRefusal();
  // 2) Calculation or expression rules (for example GDScript 7 / 2).
  const solved = solveChoiceQuestion(raw);
  if (solved) return solved;
  // 3) Use the course answer for the question stem, then pick the one option
  // whose meaningful words all appear in that answer. Ambiguous -> no guess.
  const stem = parsed.stem.replace(/\s+/g, " ").trim();
  if (context._choiceLookup === false) return null;
  if (stem.length < 6) return choiceRefusal();
  const usable = (answer) => answer && !["guide", "offline", "clarify"].includes(answer.mode) && String(answer.text || "").length >= 20;
  const scoreInner = (answer) => {
    const plain = String(answer.text || "").toLowerCase();
    return parsed.options.map((option, index) => {
      const words = (String(option.text).toLowerCase().match(/[a-z0-9_]+/g) || []).filter((word) => word.length >= 2 && !CHOICE_STOP.has(word));
      if (!words.length) return { index, score: 0 };
      const found = words.filter((word) => new RegExp(`(^|[^a-z0-9_])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9_])`).test(plain)).length;
      return { index, score: found / words.length };
    }).sort((a, b) => b.score - a.score);
  };
  let inner = localModelCore(model, stem, { ...context, _noChoice: true, _choiceLookup: false });
  let scored = usable(inner) ? scoreInner(inner) : null;
  const clearWinner = (list) => Boolean(list && list[0] && list[0].score >= 1 && (list[1]?.score || 0) < list[0].score);
  // If the whole question stem did not reach a lesson, try its key course
  // words (for example "function" from "Which keyword defines a function?").
  if (!usable(inner) || !clearWinner(scored)) {
    const questionWords = new Set(["which", "what", "whose", "where", "when", "why", "how", "does", "do", "did", "is", "are", "the", "this", "that", "these", "those", "for", "from", "with", "and", "python", "gdscript", "godot", "correct", "following", "best", "used", "uses", "use", "stores", "store", "holds", "hold", "defines", "define", "creates", "create", "returns", "return", "gives", "give", "called", "keyword", "word"]);
    const candidates = [...new Set((stem.toLowerCase().match(/[a-z]{4,}/g) || []).filter((word) => !questionWords.has(word)))].slice(0, 6);
    for (const word of candidates) {
      const alt = localModelCore(model, word, { ...context, _noChoice: true, _choiceLookup: false });
      if (!usable(alt)) continue;
      const altScored = scoreInner(alt);
      if (clearWinner(altScored)) { inner = alt; scored = altScored; break; }
    }
  }
  if (!usable(inner) || !scored) return choiceRefusal();
  const best = scored[0];
  const second = scored[1] || { score: 0 };
  if (!best || best.score < 1 || second.score >= best.score) return choiceRefusal();
  const winner = parsed.options[best.index];
  if (/^(?:all|none|both)\b.*\b(?:above|of these|options)\b/i.test(winner.text)) return choiceRefusal();
  const why = clipText(String(inner.text).replace(/\*\*/g, "").replace(/\s+/g, " ").trim(), 260);
  return {
    text: parsed.oneAnswer ? `**${winner.letter}) ${winner.text}**` : `**${winner.letter}) ${winner.text}**\n\n${why}`,
    answer: winner.letter, choice: winner.text, mode: "choice", kind: "choice",
    links: inner.links || [], topic: inner.topic, sources: inner.sources || [],
    verified: false, confidence: 0.8, check: "Picked from the course answer; open the linked lesson to confirm",
  };
}

function quizAnswer(item) {
  const correct = Array.isArray(item.options) && Number.isInteger(item.answer) ? item.options[item.answer] : "";
  const lines = [`**${item.title}**`, ""];
  lines.push(item.why || "This question checks the lesson.");
  if (correct) lines.push("", `Answer: **${correct}**`);
  lines.push("", `You meet this in **${item.title}**.`);
  return {
    text: lines.join("\n"),
    links: [{ label: `Open ${item.title}`, href: item.href }],
    kind: "lesson",
    mode: "quiz",
    topic: { term: item.title, def: clipText(item.why || "", 150), lesson: { id: item.id, title: item.title } },
    sources: [`${item.id}:quiz:${item.index}`],
  };
}

function overviewAnswer(model, entry, text, howto = false) {
  const overview = passagesFor(model, entry.id).find((passage) => passage.kind === "overview");
  if (!overview) return null;
  const answer = lessonAnswer(model, overview, howto ? "howto" : "lesson", 1, text);
  if (entry.also?.length) {
    const links = [...(answer.links || [])];
    for (const item of entry.also) {
      if (item.id !== entry.id && !links.some((link) => link.href === item.href)) {
        links.push({ label: `Open ${item.title}`, href: item.href });
      }
    }
    answer.links = links;
  }
  return answer;
}

function trainedAnswer(model, item, text) {
  const passage = item.source
    ? model.passages.find((entry) => entry.source === item.source)
    : null;
  if (!passage) return overviewAnswer(model, item, text, true);
  return lessonAnswer(model, passage, "howto", 1, text);
}

function homeworkTitleMatch(model, raw) {
  if (!/\b(?:homework|assignment)\b/i.test(raw)) return null;
  // Strip only the question wrapper, not articles inside a real title, so
  // "Find the contact book homework" reaches H7 as well as the full title.
  let query = titleKey(raw).replace(/[.?!]+$/, "");
  let previous = "";
  while (query !== previous) {
    previous = query;
    query = query.replace(/^(?:find|where|which|what|is|are|the|a|an|assignment|homework)\s+/i, "");
  }
  query = query.replace(/\s+(?:homework|assignment)$/i, "").trim();
  const compact = query.replace(/\s+/g, "");
  if (compact.length < 5) return null;
  return (model.homeworkTitles || []).find((item) => compact.includes(item.key) || item.key.includes(compact)) || null;
}

/** Find the closest question in the course question bank. */
function trainingMatch(model, text) {
  const query = new Set(tokenize(text));
  if (query.size < 2) return null;
  let best = null;
  for (const item of model.training || []) {
    if (!item.tokens.size) continue;
    let common = 0;
    for (const token of query) if (item.tokens.has(token)) common += 1;
    if (!common) continue;
    const union = query.size + item.tokens.size - common;
    const jaccard = common / union;
    const cover = common / Math.min(query.size, item.tokens.size);
    // A short query that is only a subset of a long course sentence is too
    // weak: "handle errors" must not become the whole try/except objective.
    if (jaccard < 0.6) continue;
    const score = jaccard + cover * 0.1;
    if (!best || score > best.score) best = { ...item, score };
  }
  return best;
}

function examplesAnswer(model, raw) {
  const match = raw.match(/\b(?:give|show|list|tell)\s+(?:me\s+)?(\d+|one|two|three|four|five|a few|some)\s+(?:examples?|ways?)\s+(?:of|for)\s+(.+?)(?:[.?!]|$)/i);
  if (!match) return null;
  const words = { one: 1, two: 2, three: 3, four: 4, five: 5, "a few": 3, some: 3 };
  const count = Math.max(1, Math.min(6, words[match[1].toLowerCase()] || Number(match[1]) || 3));
  const topic = match[2].trim().replace(/\s+/g, " ");
  const lower = topic.toLowerCase();
  const stop = new Set(["python", "godot", "give", "show", "examples", "example", "some", "few", "the", "for", "and", "with", "using", "about"]);
  const tokens = lower.split(/[^a-z0-9_]+/).filter((token) => token.length >= 3 && !stop.has(token));
  const stems = [...new Set(tokens.flatMap((token) => [token, token.replace(/s$/, "")]))];
  const lesson = model.passages.find((passage) => passage.kind === "overview" && stems.some((token) => passage.titleTokens?.has(token) || String(passage.lessonTitle || passage.title || "").toLowerCase().includes(token)))
    || model.passages.find((passage) => passage.kind === "term" && passage.term && stems.some((token) => String(passage.term).toLowerCase().includes(token)));
  // Pull real code examples from the matching lesson instead of canned answers.
  const blocks = lesson
    ? model.passages.filter((passage) => passage.id === lesson.id && passage.kind === "code" && passage.code).slice(0, count)
    : [];
  const examples = blocks.map((block) => `\`\`\`python\n${String(block.code).split("\n").slice(0, 5).join("\n")}\n\`\`\`${block.text ? ` — ${block.text}` : ""}`);
  while (examples.length < count) {
    examples.push(`Try changing one value in example ${examples.length + 1} and predict the output before you run it.`);
  }
  const picked = examples.slice(0, count);
  const lines = [`**${count} example${count === 1 ? "" : "s"} of ${topic}**`, "", ...picked.map((item, index) => `${index + 1}. ${item}`)];
  return {
    text: lines.join("\n"),
    mode: "example",
    kind: "example",
    links: lesson ? [{ label: lesson.lessonTitle || lesson.title || "Open lesson", href: `#/lesson/${lesson.id}` }] : [],
    topic: { term: topic, def: `Examples of ${topic}` },
  };
}

/**
 * A cautious bridge for in-domain programming questions that rank just under
 * the normal bar. Outside subjects never use it, and the answer says it is a
 * closest course match so the learner can open the lesson and check.
 */
function closestCourseAnswer(model, raw, text, intent, ranked) {
  if (!["definition", "howto", "topic", "example"].includes(intent)) return null;
  const lower = String(raw || "").toLowerCase();
  if (/\b(?:machine learning|web app|website|javascript|java|c\+\+|html|css|pizza|recipe|saxophone|volcano|helicopter|capital of)\b/.test(lower)) return null;
  const programming = /\b(?:python|code|coding|program|script|function|method|loop|list|tuple|dictionary|dict|string|class|object|error|bug|file|module|package|api|library|decorator|generator|lambda|algorithm|variable|input|output|print|debug|pytest|flask|pygame|tkinter|sqlite|pathlib|requests)\b/i.test(text);
  if (!programming) return null;
  const top = ranked.find((item) => !["term", "homework"].includes(item.passage.kind) && item.coverage >= 0.34 && item.score >= 0.28);
  if (!top) return null;
  const answer = lessonAnswer(model, top.passage, intent === "howto" || intent === "example" ? "howto" : "definition", top.hits, text, null);
  if (!answer) return null;
  return { ...answer, text: `_Closest match in this course. Open the linked lesson to confirm._\n\n${answer.text}` };
}

/**
 * Answer a question from the course index. Returns null only for an empty
 * question. An outside subject gets a clear guide answer, never a guess.
 */
function localModelCore(model, prompt, context = {}) {
  if (!model?.passages?.length) return null;
  const raw = String(prompt || "").trim();
  if (!raw) return null;
  // "What is a list? It stores items in order." is one question plus an
  // explanation. Answer the question, not the whole paragraph.
  const questionOnly = raw.match(/^(.{3,}?\?)\s+([\s\S]+)$/);
  const primary = questionOnly && !/^(?:how|what|why|where|when|which|who|can|could|should|is|are|does|do|will|would)\b/i.test(questionOnly[2])
    ? questionOnly[1].trim()
    : raw;
  // "I do not understand loops" is a question about loops. Drop the wrapper so
  // the normal course route can find the lesson and its explanation.
  // Rejections and frustration like "nooo omg" get a recovery path, not a
  // dictionary lookup or "I do not know nooo".
  // ---- Refine Local 6 meta turns, open-page answers and multiple choice ----
  const meta = metaConversationAnswer(raw, context);
  if (meta) return { ...meta, local: true, model: LOCAL_MODEL.name };
  const page = pageAnswer(raw, context);
  if (page) return { ...page, local: true, model: LOCAL_MODEL.name };
  if (!context._noChoice) {
    const choice = localChoiceAnswer(model, raw, context);
    if (choice) return { ...choice, local: true, model: LOCAL_MODEL.name };
  }
  if (repairIntent(raw)) return { ...repairAnswer(context), local: true, model: LOCAL_MODEL.name };
  const asked = applyFollowUp(primary, context).replace(
    /^(?:please\s+)?(?:i\s+(?:do not|don't|dont)\s+(?:really\s+)?(?:understand|get)|i(?:'m| am)\s+(?:really\s+)?confused\s+(?:about|by)|help me\s+understand)\s+/i,
    "",
  );
  const text = correctText(model, normalize(asked)
    .replace(/\bloop(?:ing|s|ed)?\s+through\b/g, "loop over")
    .replace(/\bintegers?\b/g, "int")
    .replace(/\bdecimals?\b/g, "float")
    .replace(/\bdicts?\b/g, "dictionary")
    .replace(/\badd(?:s|ed|ing)?\s+(?:(?:an?|the)\s+)?(?:item\s+)?to\s+(?:(?:a|an|the)\s+)?list\b/g, "append to a list"));
  if (!text) return null;
  // Two full questions get two answers, in the same order. If only one part
  // is in the course, keep that answer and name the part that is not.
  // This runs before the language guard so a mixed question can still answer
  // its Python half, and a code error can still answer before the guard.
  const mixed = splitMixedAsk(raw);
  if (mixed.length) {
    const answers = mixed.map((part, index) => {
      let partContext = { ...context };
      if (/\b(?:godot|gdscript|characterbody2d|node2d|area2d|_ready|_process|signal|scene|node|menu|hud|coin|player)\b/i.test(raw)
        && !/\bpython\b/i.test(raw)) partContext = { ...partContext, __mixedGodot: true };
      // A later "it" points at the part before it, not at the chat topic.
      if (index > 0 && /\b(it|that|this)\b/i.test(part)) {
        const term = previousPartTopic(mixed[index - 1]);
        if (term) partContext = { ...partContext, topic: { term } };
      }
      return localModelAnswer(model, part, partContext);
    });
    const entries = answers
      .map((answer, index) => ({ answer, index }))
      .filter(({ answer }) => answer && answer.mode !== "guide");
    const missing = mixed
      .map((part, index) => ({ part, index, answer: answers[index] }))
      .filter(({ answer }) => !answer || answer.mode === "guide")
      .map(({ part, index }) => ({ part, index }));
    if (entries.length >= 2) return { ...mixedAnswer(entries, missing), local: true, model: LOCAL_MODEL.name };
    if (entries.length === 1 && missing.length) return { ...mixedAnswer(entries, missing), local: true, model: LOCAL_MODEL.name };
  }
  // A mini project is a whole answer, so it comes after multi-part asks are split.
  const projectIdea = projectIdeaAnswer(raw, context.rotate, context.track);
  if (projectIdea) return { ...projectIdea, model: LOCAL_MODEL.name };
  // A short expression with a named language or backticks gets an exact,
  // checked answer (Python tracer or GDScript int/float rules).
  const expression = solveLanguageExpression(raw);
  if (expression) {
    // An exact lesson-quiz prompt keeps its prepared answer and lesson link.
    const quiz = model.quizzes?.get(quizKey(raw)) || model.quizzes?.get(quizKey(raw.replace(/^(?:quiz|question)\s*:\s*/i, "")));
    if (quiz) return { ...quizAnswer(quiz), local: true, model: LOCAL_MODEL.name };
    return { ...expression, local: true, model: LOCAL_MODEL.name };
  }
  // ---- Refine Local 6 reasoning layer: trace, maths, logic, planning ----
  // These routes are deterministic and self-checked. They run before course
  // retrieval so a code-trace or word problem is never mistaken for a lesson.
  const asksOutput = /\b(?:what does (?:this|the following|the) (?:code|program|snippet|script) (?:print|output|do|return)|what is the output|predict (?:the )?output|trace (?:this|the) (?:code|program|snippet)|dry run|run this (?:code|snippet|program)|what will (?:this|the following) (?:code|program|snippet) (?:print|output))\b/i.test(raw)
    || (/\b(?:what|which|predict|trace|show|tell|find)\b[\s\S]*\b(?:prints?|output|result|returns?)\b/i.test(raw) && /```|\n/.test(raw));
  const hasCodeShape = /```/.test(raw) || /\b(?:print\s*\(|for\s+\w+\s+in\s+|while\s+.+:|def\s+\w+\s*\(|if\s+.+:|elif\s+.+:|else\s*:|[A-Za-z_]\w*\s*=\s*[^=])/.test(raw);
  // A handled exception inside “what does this print?” must reach the tracer
  // first. A named error or pasted broken code still gets a fix before the
  // course intent; a general "what is an error?" question does not match.
  const problem = asksOutput && hasCodeShape ? null : explainCodeProblem(model, raw);
  if (problem) return { ...problem, local: true, model: LOCAL_MODEL.name };
  // C++ and Java are outside this course. A named error above is still
  // answered, but a general question gets a guide, never a Python guess.
  const other = raw.match(OTHER_LANGUAGES);
  const language = (other && (other[1] || other[2])) || raw.match(C_LANGUAGE)?.[1] || (C_LANGUAGE.test(raw) ? "C" : "");
  if (language) return { ...guideAnswer(raw, [language.toLowerCase() === "c" ? "C" : language]), local: true, model: LOCAL_MODEL.name };
  if (asksOutput && hasCodeShape) {
    const code = extractCode(raw);
    if (code) {
      const traced = traceCode(code);
      if (traced?.ok) {
        const traceLines = traced.trace.slice(0, 8).map((step) => `Line ${step.line}: ${step.code || "(assignment)"}${Object.keys(step.vars).length ? ` → ${Object.entries(step.vars).map(([key, value]) => `${key} = ${value}`).join(", ")}` : ""}`);
        const text = `**Code trace**\n\nI ran this snippet in the local teaching tracer (a safe Python subset, no files or input).\n\n**Output**\n\`\`\`text\n${traced.output || "(no output)"}\n\`\`\`\n\n**How it gets there**\n${traceLines.map((line) => `• ${line}`).join("\n")}\n\n_${traced.steps} steps · checked locally_`;
        return { text, mode: "trace", kind: "trace", local: true, model: LOCAL_MODEL.name, verified: true, confidence: 0.96, check: "Checked by the local tracer", trace: traced };
      }
      if (traced && !traced.ok) {
        const explained = explainPython(code);
        const errorText = String(traced.error || "");
        const known = /^(ZeroDivisionError|NameError|TypeError|ValueError|IndexError|KeyError|AttributeError|RecursionError|SyntaxError|IndentationError):/.test(errorText);
        const hint = known
          ? `This looks like a real runtime error: **${clipText(errorText, 140)}**.\n\n`
          : "";
        return {
          text: `**Code trace**\n\nI could not run this snippet to the end in the local teaching tracer: ${errorText}${traced.line ? ` (line ${traced.line})` : ""}.\n\n${traced.output ? `Output before it stopped:\n\`\`\`text\n${traced.output}\n\`\`\`\n\n` : ""}${hint}${explained.text}`,
          links: explained.links || [],
          mode: "code", kind: "code", local: true, model: LOCAL_MODEL.name, verified: false, confidence: 0.66, check: "Static code analysis; the tracer stopped early",
        };
      }
    }
  }
  // Code the learner pasted or has open: explain, review, fix or improve it
  // with the deeper static reader. "What does this print" already went to the
  // tracer above; a trace failure now explains the code instead of stopping.
  const hasCodeBlock = /```/.test(raw)
    || /\n\s*(?:def|class|for|while|if|import|print)\b/.test(raw)
    || /\b(?:explain|review|fix|debug|check|what does)\b[^\n]*\b(?:this|the|my)\s+(?:code|script|program)\s*:\s*(?:def|class|for|while|if|import|print)\b/i.test(raw);
  const pastedCode = String(context.code || (hasCodeBlock ? extractCode(raw) : "")).trim();
  const codeIntent = pastedCode ? classifyCodeIntent(raw) : "";
  if (codeIntent && codeIntent !== "trace") {
    const coded = codeAnswer(model, pastedCode, raw, context);
    if (coded) return { ...coded, local: true, model: LOCAL_MODEL.name };
  }
  // A direct "write / make / print ..." request gets a small script before the
  // planner can turn it into a project plan or the maths layer can grab it.
  const scriptSchedule = /\b(?:script|program|function|code)\b/i.test(raw) && /\b(?:print|display|output|show)\b/i.test(raw);
  const asksPlan = /\b(?:plan|roadmap|step[- ]by[- ]step|steps to)\b/i.test(raw)
    || (/\bschedule\b/i.test(raw) && !scriptSchedule);
  const codeCommand = Boolean(scriptBuildRequest(raw));
  const generated = !asksPlan && codeCommand ? generateCode(raw) : null;
  if (generated) {
    return { ...scriptAnswer(generated), local: true, model: LOCAL_MODEL.name };
  }
  // A vague build request gets one useful question, never an empty skeleton
  // with TODO comments. How-to and definition questions keep their course route.
  const buildAsk = !asksPlan && codeCommand && /\b(?:script|program|function|code|game)\b/i.test(raw);
  if (buildAsk) {
    return { ...clarifyScriptAsk(raw), local: true, model: LOCAL_MODEL.name };
  }
  // "What is 17 * 23? Reply with the number only." is a question plus an output
  // rule. Strip the rule before the solvers read the question; the final
  // answer form is applied later by applyFormatConstraints.
  const solverAsk = raw
    .replace(/([.!?])\s+(?:please\s+)?(?:reply|answer|respond|return|give(?:\s+me)?|output|write)\s+(?:with\s+|using\s+)?(?:only\s+|just\s+)?(?:the\s+|a\s+|an\s+)?(?:numbers?|name|word|symbol|letter|value|result|answer|one word|a single word|json(?:\s+object)?)(?:\s+only)?\s*[.!]?\s*$/i, "$1")
    .trim() || raw;
  // A Godot step can mention a radius or shape without being a maths problem.
  const godotCodeAsk = /\b(?:Area2D|Node2D|CharacterBody2D|CollisionShape2D|Sprite2D|CanvasLayer|ColorRect|queue_free|packedscene)\b|\.tscn\b/i.test(raw);
  const math = godotCodeAsk ? null : solveMathWordProblem(solverAsk);
  if (math) return { ...math, mode: "math", local: true, model: LOCAL_MODEL.name };
  const sequence = solveSequence(solverAsk);
  if (sequence) return { ...sequence, mode: "logic", local: true, model: LOCAL_MODEL.name };
  const logic = solveLogic(solverAsk);
  if (logic) return { ...logic, mode: "logic", local: true, model: LOCAL_MODEL.name };
  const plan = planTask(solverAsk, context);
  if (plan) return { ...plan, mode: "plan", local: true, model: LOCAL_MODEL.name };
  const examples = examplesAnswer(model, raw);
  if (examples) return { ...examples, local: true, model: LOCAL_MODEL.name };
  const clarify = detectClarification(raw, context);
  if (clarify) return { text: `**One quick question**\n\n${clarify}`, mode: "clarify", kind: "guide", local: true, model: LOCAL_MODEL.name };
  // A question built from a course objective or step must keep its exact
  // trained answer. Shortcuts for recipes, export steps and extra concepts
  // stay out of its way.
  const earlyTrained = trainingMatch(model, raw);
  const keepCourse = Boolean(earlyTrained && earlyTrained.score >= 0.8);
  const queryTrack = context?.__mixedGodot ? "godot" : detectTrack(tokenize(text));
  // An exact quiz prompt has a prepared answer from the lesson quiz.
  const exactQuiz = model.quizzes?.get(quizKey(raw))
    || model.quizzes?.get(quizKey(raw.replace(/^(?:quiz|question)\s*:\s*/i, "")))
    || model.quizzes?.get(quizKey(text));
  if (exactQuiz) return { ...quizAnswer(exactQuiz), local: true, model: LOCAL_MODEL.name };
  // A Godot menu is a small extension of the HUD pattern in G11. Answer it
  // with the course's CanvasLayer and Button ideas, not a generic guide.
  if (!keepCourse && /\b(?:menu|start screen|pause menu)\b/i.test(text)
    && /\b(?:godot|gdscript|game|button|canvaslayer|hud)\b/i.test(text)
    && !/\b(?:autoload|paste|script|connect|pressed|signal)\b/i.test(text)) {
    return { ...menuAnswer(model), local: true, model: LOCAL_MODEL.name };
  }
  // A common "remove duplicates" question names a set, even though the word
  // "duplicate" is not in the course text.
  if (/\b(?:remove|drop|delete)\s+(?:the\s+)?duplicates?\b/i.test(text)) {
    return { ...duplicatesAnswer(model), local: true, model: LOCAL_MODEL.name };
  }
  // A named homework title wins over a general capstone lesson or recipe, even
  // when the title contains a word the course also uses for a lesson.
  const homeworkTitle = homeworkTitleMatch(model, raw);
  if (homeworkTitle) {
    const card = model.passages.find((passage) => passage.id === homeworkTitle.id && passage.kind === "homework");
    if (card) return { ...homeworkAnswer(model, card), local: true, model: LOCAL_MODEL.name };
  }
  // Shipping a Godot project is about export templates and a preset, not the
  // @export variable keyword. A Python build question is not a Godot export.
  if (!keepCourse && queryTrack !== "python" && /\bexport\b/i.test(text)
    && /\b(?:game|build|windows|exe|project|release|itch|template|preset|scene|greyed|grayed|disabled|unavailable)\b/i.test(text)
    && !/@export\b/i.test(raw)
    && !/\bexport(?:ed|ing)?\s+var/i.test(raw)) {
    return { ...godotExportAnswer(model), local: true, model: LOCAL_MODEL.name };
  }
  // Python has no course lesson about packaging an app. Without this guard the
  // "export" alias for "build" turns the question into a lesson about sets.
  if (!keepCourse && queryTrack === "python" && /\bexport\b/i.test(text)
    && !/\b(?:godot|gdscript|scene|game)\b/i.test(text)
    && !/@export\b/i.test(raw) && !/\bexport(?:ed|ing)?\s+var/i.test(raw)) {
    return { ...guideAnswer(raw), local: true, model: LOCAL_MODEL.name };
  }
  const recipe = keepCourse || queryTrack === "godot" ? null : recipeAnswer(model, raw);
  if (recipe) return { ...recipe, local: true, model: LOCAL_MODEL.name };
  const practice = keepCourse ? null : practiceAnswer(model, raw);
  if (practice) return { ...practice, local: true, model: LOCAL_MODEL.name };
  if (!keepCourse && (queryTrack === "godot" || /\b(?:godot|gdscript)\b/i.test(raw)) && /\bbutton\b/i.test(text)
    && /\b(?:add|make|create|connect|press|pressed|click|ui|menu|hud|start)\b/i.test(text)) {
    return { ...godotButtonAnswer(model), local: true, model: LOCAL_MODEL.name };
  }
  if (!keepCourse && queryTrack !== "python" && /\bgodot\b|\bgdscript\b/i.test(raw)
    && /\b(?:make|build|create|start|begin|learn)\b.*\b(?:game|project)\b/i.test(text)) {
    return { ...godotGameAnswer(model), local: true, model: LOCAL_MODEL.name };
  }
  // General "how do I debug?" asks for a method, not for a code review of a missing editor.
  if (!keepCourse && (/^(?:please\s+)?(?:help\s+me\s+)?how\s+(?:do|can|should)\s+i\s+debug\b|\bdebugging\b/i.test(raw))
    && !/\b(?:error|traceback|exception)\b/i.test(raw)
    && !model.titles?.has(titleQueryKey(text))) {
    const related = relatedLesson(model, "L43");
    const lines = [
      "**Debug your code in five steps**", "",
      "1. Read the **last line** of the traceback first. It names the error and the line.",
      "2. Run the smallest input that still fails, so the bug is easy to see.",
      "3. Print the values just before the failing line. Check their types and shape.",
      "4. Make one small change and run it again. Do not change three things at once.",
      "5. Write down what fixed it, so the next bug is faster.",
      "",
      "Paste the last line of the traceback or the short code here when you want a specific fix.",
    ];
    if (related) lines.push("", `The **${related.title}** lesson has a full walkthrough.`);
    return { ...cardAnswer({ lines, related, term: "debugging", def: "Read the last traceback line, reproduce small, print values, change one thing." }), local: true, model: LOCAL_MODEL.name };
  }
  // "Fix my code" with no error and no code cannot be answered. Ask for the
  // one thing that makes the answer possible instead of guessing a lesson.
  if (/^(?:please\s+)?(?:help\s+me\s+)?(?:how\s+(?:do|can|should)\s+i\s+)?(?:fix|debug|repair)\s+(?:my|this|the|our)\s+(?:code|script|program|bug)\s*\?*$/i.test(raw)) {
    return {
      text: "**I need the error or the code.**\n\nPaste the last line of the traceback, or put your code in the editor and ask me to review it. A named error lets me give the smallest fix.",
      links: [],
      kind: "guide",
      mode: "guide",
      local: true,
      model: LOCAL_MODEL.name,
    };
  }
  // Code-quality words such as "optimize" and "secure" are not course terms,
  // so this intent must run before the unknown-word guard.
  const improve = improveIntent(text);
  if (improve) return { ...improveAnswer(model, detectTrack(tokenize(text)), improve), local: true, model: LOCAL_MODEL.name };
  // A Java error name in a Python question must not become a Python lesson.
  if (/\b(?:NullPointerException|ArrayIndexOutOfBoundsException|CannotFindSymbol)\b/i.test(raw)
    && /\bpython\b/i.test(raw) && !/\bjava\b/i.test(raw)) {
    return { ...guideAnswer(raw, ["Java"]), local: true, model: LOCAL_MODEL.name };
  }
  // The same rule for the C++ exception out_of_range: it is not the Python range() term.
  if (/\bout_of_range\b/i.test(raw) && /\bpython\b/i.test(raw) && !/\b(?:c\+\+|cpp|cxx)\b/i.test(raw)) {
    return { ...guideAnswer(raw, ["C++"]), local: true, model: LOCAL_MODEL.name };
  }
  // "What is Numbers?" asks for the lesson with that title, not a dictionary word.
  if (/^(?:what|explain|define|describe|tell|where|which)\b/i.test(raw)) {
    const onePrefix = titleKey(raw)
      .replace(/^what does (?:the\s+)?/i, "")
      .replace(/\s+(?:lesson|module)\b.*$/i, "")
      .trim();
    const rawKey = titleKey(raw);
    const stripped = titleQueryKey(text).replace(/^what (?:is|are)\s+/i, "");
    const title = model.titles?.get(rawKey)
      || model.titles?.get(onePrefix)
      || model.titles?.get(titleQueryKey(text))
      || model.titles?.get(stripped)
      || model.titles?.get(rawKey.replace(/^what (?:is|are)\s+(?=what\b)/i, ""))
      || model.titles?.get(rawKey.replace(/^what should i (?:learn|know) (?:about|in)\s+/i, ""))
      || model.titles?.get(rawKey.replace(/^where is\s+/i, "").replace(/\s+explained$/i, ""));
    if (title) {
      const answer = overviewAnswer(model, title, text);
      if (answer) return { ...answer, local: true, model: LOCAL_MODEL.name };
    }
  }
  // Questions built from course objectives, practice steps and quizzes are
  // matched against the trained question bank. A named term still uses the
  // lexicon, so this never replaces a precise definition.
  const localConcepts = conceptMatches(model, text);
  const definitionShape = /^(?:what(?:'s| is| are)|explain|define|describe|tell me about|why)\b/i.test(raw)
    && !/^what does it mean to\b/i.test(raw);
  const compareShape = COMPARE_PATTERN.test(text);
  // A checked extra concept answers its own question, with a code example and
  // a clear label. Comparisons still use the normal two-sided route.
  const curatedHit = !compareShape && !keepCourse ? localConcepts.find((item) => item.entry.curated) : null;
  if (curatedHit) {
    if (queryTrack && curatedHit.entry.track && queryTrack !== curatedHit.entry.track) {
      return { ...wrongTrackAnswer(curatedHit.entry, queryTrack), local: true, model: LOCAL_MODEL.name };
    }
    return { ...termAnswer(model, curatedHit.entry), local: true, model: LOCAL_MODEL.name };
  }
  if (!(definitionShape && localConcepts.length)) {
    const trained = earlyTrained || trainingMatch(model, raw);
    const strong = trained && (trained.score >= 0.8 || !localConcepts.length);
    // A how-to that names two things ("explain int vs float") is still a
    // course step. A definition comparison stays a comparison.
    const compareOk = !compareShape
      || (/^(?:how|what does it mean to)\b/i.test(raw) && trained?.score >= 0.9);
    if (strong && compareOk) {
      const answer = trainedAnswer(model, trained, text);
      if (answer) return { ...answer, local: true, model: LOCAL_MODEL.name };
    }
  }
  // A question about broken code with no code or error text asks for the
  // missing detail instead of "I do not know why, code, wrong".
  const needsCodeDetail = /\b(?:(?:my|this|the\s+following)\s+(?:code|script|program|function)\b[\s\S]*\b(?:wrong|broken|error|bug|fail|fails|failed|not\s+working|doesn'?t\s+work|does\s+not\s+work)\b|(?:wrong|broken|not\s+working|doesn'?t\s+work)\b[\s\S]*\b(?:code|script|program|function|python|gdscript)\b|^(?:why|what)\b[\s\S]*\b(?:wrong|broken|failing|fails)\b)/i.test(raw);
  if (needsCodeDetail && !/```/.test(raw) && !/\n/.test(raw) && !extractCode(raw)) {
    return {
      text: "**I can help with that code.**\n\nPaste the code (or the last line of the error) here, and say what you expected to happen. I will point to the likely line and the smallest fix.",
      links: [], sources: [], mode: "clarify", kind: "clarify", local: true, model: LOCAL_MODEL.name,
      verified: false, confidence: 0.7, check: "Asked for the code or error text",
    };
  }
  // The offline English bank is a fallback only: the course answer always wins.
  const offline = offlineWordAnswer(model, raw);
  const unknown = unknownWords(model, text);
  if (unknown.length) {
    return { ...(offline || guideAnswer(raw, unknown)), local: true, model: LOCAL_MODEL.name };
  }
  const intent = detectIntent(text);
  const query = buildQuery(model, text, intent);
  if (!query) {
    // Two extra concepts can still be compared even when the course word list
    // has no weighted token for them (for example "thread vs async").
    if (compareShape && localConcepts.length >= 2) {
      const items = localConcepts.slice(0, 3).map((item) => ({ entry: item.entry, label: item.entry.term }));
      const comparison = comparisonAnswer(model, items, []);
      if (comparison) return { ...comparison, local: true, model: LOCAL_MODEL.name };
    }
    const entry = definitionFocus(localConcepts);
    if (entry) return { ...termAnswer(model, entry), local: true, model: LOCAL_MODEL.name };
    return { ...(offline || guideAnswer(raw)), local: true, model: LOCAL_MODEL.name };
  }
  let ranked = rankPassages(model, query);
  const godotConceptFocus = localConcepts.some((item) => godotConceptWins(text, queryTrack, item.entry));
  if (preferPythonPrompt(raw, queryTrack) && !godotConceptFocus) {
    const pythonRanked = ranked.filter((item) => item.passage.track !== "godot");
    if (pythonRanked.some((item) => item.coverage >= 0.4)) ranked = pythonRanked;
  }
  const matches = query.matches;

  if (intent === "compare" && matches.length >= 2) {
    const comparison = comparisonAnswer(model, matches.slice(0, 3).map((item) => ({ entry: item.entry, label: item.entry.term })), ranked);
    if (comparison) return { ...comparison, local: true, model: LOCAL_MODEL.name };
  }
  if (intent === "compare" && matches.length < 2) {
    // Only build a comparison when the question names two sides. Otherwise a
    // stray "faster" or "better" turns unrelated words into "x vs y".
    if (!/\b(vs\.?|versus|difference|differ|compare|than|or)\b/.test(text)) {
      return { ...guideAnswer(raw), local: true, model: LOCAL_MODEL.name };
    }
    const words = query.required.slice(0, 2).map((token) => ({ label: model.surface?.get(token) || token }));
    if (words.length === 2) {
      const comparison = comparisonAnswer(model, words, ranked);
      if (comparison) return { ...comparison, local: true, model: LOCAL_MODEL.name };
    }
  }

  // "Save a score" is the saved-best lesson (G12), not the score HUD lesson.
  // Keep the question on the saving lesson when the ask is on the Godot track.
  if ((queryTrack === "godot" || context?.__mixedGodot) && /\bsave\b/i.test(text) && /\b(?:score|best)\b/i.test(text)) {
    const saved = model.passages.filter((item) => item.id === "G12");
    if (saved.length) {
      query.focus = null;
      ranked = [
        ...saved.map((passage) => ({ passage, score: 99, coverage: 1, hits: 1 })),
        ...ranked.filter((item) => item.passage.id !== "G12"),
      ];
    }
  }
  let eligible = ranked.filter((item) => item.coverage >= 0.4);
  if (!eligible.length || eligible[0].score < 0.4) {
    const closest = closestCourseAnswer(model, raw, text, intent, eligible.length ? eligible : ranked);
    if (closest) return { ...closest, local: true, model: LOCAL_MODEL.name };
    return { ...(offline || guideAnswer(raw)), local: true, model: LOCAL_MODEL.name };
  }
  let best = eligible[0];
  // If the question names a course concept, its own lesson is the home of the
  // answer even when another lesson repeats the word more often.
  const focusItem = query.focus
    ? eligible.find((item) => item.passage.id === query.focus.lessonId && item.passage.kind !== "term")
    : null;
  if (focusItem && focusItem !== best && focusItem.score >= best.score * 0.85) best = focusItem;
  const pool = intent === "howto" || intent === "example"
    ? eligible.filter((item) => item.passage.kind !== "term")
    : eligible;
  let top;
  if (intent === "howto") {
    // Prefer a concrete step, bullet or paragraph over an overview, so the
    // answer starts with the asked action instead of a lesson summary.
    const focusLesson = query.focus?.lessonId || best.passage.id;
    let specificPool = pool.filter((item) => item.passage.id === focusLesson && SPECIFIC_KINDS.has(item.passage.kind));
    if (!specificPool.length) specificPool = pool.filter((item) => item.passage.id === best.passage.id && SPECIFIC_KINDS.has(item.passage.kind));
    specificPool.sort((a, b) => (b.hits - a.hits)
      || (b.score - a.score)
      || ((KIND_ORDER[a.passage.kind] ?? 1) - (KIND_ORDER[b.passage.kind] ?? 1)));
    const candidate = specificPool[0];
    const needsSpecific = best.passage.kind === "term" || !SPECIFIC_KINDS.has(best.passage.kind);
    top = needsSpecific && candidate && (best.passage.kind === "term" || candidate.score >= best.score * 0.55)
      ? candidate.passage
      : best.passage;
  } else if (intent === "example" && best.passage.kind === "term") {
    top = pool[0]?.passage || best.passage;
  } else {
    top = best.passage;
  }
  // A general "handle errors" question should start from the lesson overview,
  // which shows try/except, not from one narrow body paragraph.
  if (intent === "howto" && /\b(?:handle|catch)\b.*\b(?:error|exception)s?\b/i.test(text)) {
    const overview = model.passages.find((item) => item.id === top.id && item.kind === "overview");
    if (overview) top = overview;
  }
  // "Show me an example of a list" should start from the lesson and its
  // first clear example, not from whichever caption repeats "list" most.
  if (intent === "example" && query.focus) {
    const overview = model.passages.find((item) => item.id === query.focus.lessonId && item.kind === "overview");
    if (overview) top = overview;
  }
  // A topic word the chosen lesson never uses means the question has a part
  // the lesson cannot answer. Do not answer only the familiar half.
  const focusEntry = ["definition", "topic", "why"].includes(intent) ? definitionFocus(matches) : null;
  const coverageId = focusEntry?.lessonId || top.id;
  const missingFrom = (id) => query.required.filter((token) => !COVERAGE_FILLER.has(token) && !lessonCovers(model, id, token));
  let uncovered = missingFrom(coverageId);
  if (uncovered.length) {
    // The focus lesson can miss a specific word the question names, such as
    // "append" inside a question about a "list". Before saying a part is
    // unknown, move to the best lesson that covers every required word.
    const coversAll = (id) => missingFrom(id).length === 0;
    const rescue = eligible.find((item) => item.passage.id !== coverageId
      && coversAll(item.passage.id)
      && (!queryTrack || item.passage.track === queryTrack));
    if (rescue) {
      const rescueId = rescue.passage.id;
      const pick = (pool) => pool
        .filter((item) => item.passage.id === rescueId && SPECIFIC_KINDS.has(item.passage.kind))
        .sort((a, b) => (b.hits - a.hits) || (b.score - a.score) || ((KIND_ORDER[a.passage.kind] ?? 1) - (KIND_ORDER[b.passage.kind] ?? 1)))[0];
      // A body paragraph carries no action list, so an objective or bullet is
      // the better home for a how-to answer when the lesson has one.
      const specific = pick(eligible.filter((item) => item.passage.kind !== "body")) || pick(eligible);
      const general = eligible.find((item) => item.passage.id === rescueId && !["term", "homework"].includes(item.passage.kind));
      top = specific?.passage || general?.passage || rescue.passage;
      uncovered = missingFrom(rescueId);
    }
  }
  if (uncovered.length) {
    const asked = plainWords(text);
    const words = uncovered.map((token) => asked.find((word) => stem(word) === token) || model.surface?.get(token) || token);
    return { ...guideAnswer(raw, words), local: true, model: LOCAL_MODEL.name };
  }

  const homeworkBase = (passage) => /^H\d+$/.test(passage.id)
    ? model.passages.find((item) => item.id === passage.id && item.kind === "homework")
    : null;
  // A course answer must be anchored in the course. If the question names no
  // course concept and no word from the chosen passage's own title or term,
  // an incidental word picked that passage; stay silent instead of guessing.
  const anchored = Boolean(query.focus)
    || [...top.titleTokens].some((token) => query.required.includes(token))
    || [...top.termTokens].some((token) => query.required.includes(token))
    || anchorLessonMatch(model, top, query.required)
    || (query.required.length >= 2 && top.norm.includes(query.required.join(" ")));
  if (!anchored) return { ...(offline || guideAnswer(raw)), local: true, model: LOCAL_MODEL.name };
  // A homework brief is the right answer only when the question asks for one.
  // A definition that happens to rank a homework passage must not become a
  // "here is the assignment" reply.
  const wantsHomework = intent === "homework" || intent === "where";
  if (top.kind === "homework" && !wantsHomework) return { ...(offline || guideAnswer(raw)), local: true, model: LOCAL_MODEL.name };
  const card = wantsHomework ? (top.kind === "homework" ? top : homeworkBase(top)) : null;
  if (card) return { ...homeworkAnswer(model, card), local: true, model: LOCAL_MODEL.name };
  if (intent === "example") {
    const example = exampleAnswer(model, top);
    return { ...example, local: true, model: LOCAL_MODEL.name };
  }
  if (intent === "definition" || intent === "topic" || intent === "why") {
    const entry = definitionFocus(matches);
    if (entry) return { ...termAnswer(model, entry), local: true, model: LOCAL_MODEL.name };
  }
  if (intent === "howto" || intent === "topic") {
    return { ...lessonAnswer(model, top, "howto", best.hits, text, definitionFocus(matches)), local: true, model: LOCAL_MODEL.name };
  }
  if (top.kind === "term" && top.term) {
    const entry = lexiconEntryFor(model, top.term, text, queryTrack);
    // The question must name the whole term. One shared word ("clause" in
    // "guard clause") is not enough to answer as that term.
    const named = entry && entry.tokens.filter((token) => !STOP.has(token)).every((token) => query.direct.includes(token));
    if (entry && named) return { ...termAnswer(model, entry), local: true, model: LOCAL_MODEL.name };
    // A broad word can name no single term: "loop" is split between for and
    // while. If the chosen lesson title itself carries the asked word, answer
    // from that lesson instead of refusing the whole question.
    const titleNamesIt = [...top.titleTokens].some((token) => query.required.includes(token));
    if (titleNamesIt) {
      const general = eligible.find((item) => item.passage.id === top.id && !["term", "homework"].includes(item.passage.kind))
        || eligible.find((item) => !["term", "homework"].includes(item.passage.kind));
      if (general) return { ...lessonAnswer(model, general.passage, intent, general.hits), local: true, model: LOCAL_MODEL.name };
    }
    return { ...(offline || guideAnswer(raw)), local: true, model: LOCAL_MODEL.name };
  }
  if (best.coverage >= 0.5) {
    return { ...lessonAnswer(model, top, intent, best.hits), local: true, model: LOCAL_MODEL.name };
  }
  return { ...(offline || guideAnswer(raw)), local: true, model: LOCAL_MODEL.name };
}

/**
 * Public answer entry point. It runs the core model, applies explicit format
 * constraints (for example "in two sentences") and attaches an honest
 * self-check: verified, grounded, or uncertain.
 */
export function localModelAnswer(model, prompt, context = {}) {
  // Refine Local 6 runs first: exact, formatted answers for maths, logic,
  // reading, tools, safety and fixed facts. Anything it does not cover falls
  // through to the course-aware core below.
  const l6 = local6Answer(prompt, { model, context });
  const alreadyFormatted = Boolean(l6 && l6.formatted);
  const answer = l6 ? { ...l6, local: true, model: LOCAL_MODEL.name } : localModelCore(model, prompt, context);
  if (!answer) return answer;
  if (alreadyFormatted) delete answer.formatted;
  // Every answer carries arrays for links and sources so callers never guess.
  if (!Array.isArray(answer.links)) answer.links = [];
  if (!Array.isArray(answer.sources)) answer.sources = [];
  if (typeof answer.text === "string" && !alreadyFormatted) answer.text = applyFormatConstraints(answer.text, prompt);
  if (!answer.check) {
    const check = selfCheck(prompt, answer, { verified: answer.verified, confidence: answer.confidence, check: answer.check });
    answer.confidence = check.confidence;
    answer.confidenceLabel = check.label;
    answer.check = check.note;
    answer.verified = check.verified;
  } else if (answer.confidence !== undefined) {
    answer.confidenceLabel = answer.confidence >= 0.85 ? "high" : answer.confidence >= 0.6 ? "medium" : "low";
  }
  return answer;
}

/** Run the fixed cost test. Also used by the CLI and the settings panel. */
export function runLocalModelCheck(model, prompts = LOCAL_MODEL_TESTS) {
  const started = (typeof performance !== "undefined" ? performance.now() : Date.now());
  const results = [];
  for (const prompt of prompts) {
    const answer = localModelAnswer(model, prompt);
    results.push({ prompt, answer });
  }
  const ended = (typeof performance !== "undefined" ? performance.now() : Date.now());
  return {
    total: prompts.length,
    answered: results.filter((item) => item.answer).length,
    tokens: results.reduce((sum, item) => sum + (item.answer ? Math.ceil(item.answer.text.length / 4) : 0), 0),
    ms: Math.max(0, Math.round(ended - started)),
    results,
    apiCost: 0,
  };
}

/** Score a set of realistic questions. Used by the CLI and the regression test. */
export function runLocalModelCases(model, cases = LOCAL_MODEL_CASES) {
  const results = cases.map((item) => {
    const answer = localModelAnswer(model, item.q, item.context || {});
    const want = item.want === null ? null : item.want instanceof RegExp ? item.want : new RegExp(String(item.want), "i");
    const href = item.hrefs
      ? item.hrefs.every((path) => answer?.links?.some((link) => link.href === path))
      : item.href ? Boolean(answer?.links?.some((link) => link.href === item.href)) : true;
    const mode = !item.mode || answer?.mode === item.mode;
    return {
      prompt: item.q,
      ok: want
        ? Boolean(answer) && want.test(answer.text) && href && mode
        : Boolean(answer) && (
            (answer.mode === "guide" && /could not match/i.test(answer.text))
            || (answer.mode === "offline" && /General English, offline/.test(answer.text))
          ),
      answer,
      negative: item.want === null,
      href: item.href || "",
    };
  });
  return {
    total: cases.length,
    passed: results.filter((item) => item.ok).length,
    results,
  };
}










/**
 * Retrieve the course passages that are genuinely relevant to a prompt, for
 * use as optional supporting context in the LLM-first studio (Study mode).
 * Returns [] when nothing clears the relevance thresholds, so the caller can
 * simply carry on with general knowledge. Never used to gate an answer.
 */
export function retrieveCourse(model, prompt, { limit = 3, minScore = 2.5, minCoverage = 0.34 } = {}) {
  if (!model?.passages?.length) return [];
  const raw = String(prompt || "").replace(/\s+/g, " ").trim();
  if (!raw || raw.length > 600) return [];
  const text = normalize(raw);
  if (!text) return [];
  try {
    const intent = detectIntent(text);
    const query = buildQuery(model, text, intent);
    if (!query) return [];
    const ranked = rankPassages(model, query);
    const max = Math.max(1, Math.min(6, Number(limit) || 3));
    return ranked
      .filter((item) => item && item.passage && item.passage.text && item.score >= minScore && item.coverage >= minCoverage)
      .slice(0, max)
      .map((item) => ({
        id: item.passage.id || "",
        kind: item.passage.kind || "",
        title: item.passage.lessonTitle || item.passage.title || item.passage.term || item.passage.id || "Course material",
        heading: item.passage.title || item.passage.term || "",
        source: item.passage.source || "Code Companion course",
        text: String(item.passage.text || "").slice(0, 1400),
        score: Math.round(item.score * 100) / 100,
        coverage: Math.round(item.coverage * 100) / 100,
      }));
  } catch {
    return [];
  }
}
