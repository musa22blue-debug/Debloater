// Refine Local 6 — the offline reasoning layer that replaces the Refine Local 5
// engine in Code Companion. Pure functions, no DOM, no network. It handles
// reading comprehension, source grounding, output formats, tool-worded
// arithmetic, extra word problems, logic, safety answers and a compact set of
// school facts. Every handler is deterministic and returns null when it is not
// sure, so the course model in refine-local.js can answer instead.

const WORD_NUM = Object.freeze({ one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 });
const WEEKDAYS = Object.freeze(["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]);

const singular = (word) => String(word || "").toLowerCase().replace(/ies$/, "y").replace(/(?:es|s)$/, "");
// A capitalised name of one or two words. The /i flag lets a lower-case word
// match too, so joining words are excluded explicitly.
const NAME = "([A-Z][\\w'-]*(?:\\s+(?!(?:and|but|it|which|who|that|because|so|uses|is|was|last|yesterday|recently|today|this|that|next|week|month|year|soon|there|here|back|home)\\b)[A-Z][\\w'-]*)?)";
const cap = (word) => (word ? word[0].toUpperCase() + word.slice(1) : word);
const escapeRe = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function fmtNum(value) {
  if (!Number.isFinite(value)) return null;
  const rounded = Math.round(value * 1e9) / 1e9;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function answer(text, mode, kind, check, confidence = 0.95) {
  return { text: String(text), mode, kind, verified: true, confidence, check, formatted: true, links: [], sources: [] };
}

/** True for a prompt with lettered options; choices are handled by the course layer. */
function isMultipleChoice(raw) {
  const lines = String(raw || "").split(/\r?\n/).filter((line) => /^\s*[a-d][).:]\s+\S/i.test(line));
  if (lines.length >= 2) return true;
  return /\b[a-d]\)\s+\S[\s\S]*\b[a-d]\)\s+\S/i.test(raw);
}

/**
 * Remove output-rule sentences such as "Reply with the number only." so the
 * question can be read normally. A rule must end its sentence, so "Write the
 * word banana in uppercase." is never mistaken for a rule.
 */
function stripRules(raw) {
  let text = String(raw || "");
  const lead = "(^|[.!?]\\s+|\\n)";
  // A rule ends its sentence: the word "only" with an optional full stop, or a
  // plain full stop. "Write the word banana in uppercase." does not match.
  const tail = "(?:\\s+only\\s*[.!]?|\\s*[.!])(?=\\s|$)";
  text = text.replace(new RegExp(`${lead}[ \\t]*(?:please\\s+)?(?:reply|answer|respond|return|give(?:\\s+me)?|output|write)\\s+(?:with\\s+|using\\s+)?(?:only\\s+|just\\s+)?(?:the\\s+|a\\s+|an\\s+)?(?:number\\s+of\\s+days|numbers?|name|word|symbol|letter|value|result|answer|one word|single word|json(?:\\s+object)?|city(?:\\s+name)?|country(?:\\s+name)?|passphrase|colou?r|day(?:\\s+of\\s+the\\s+week)?|amount|price|cost)${tail}`, "gi"), "$1");
  text = text.replace(new RegExp(`${lead}[ \\t]*(?:please\\s+)?(?:reply|answer|respond)\\s+with\\s+nothing\\s+else\\s*[.!]?(?=\\s|$)`, "gi"), "$1");
  text = text.replace(new RegExp(`${lead}[ \\t]*answer\\s+(?:only\\s+)?(?:with\\s+)?yes\\s+or\\s+no\\s*[.!]?(?=\\s|$)`, "gi"), "$1");
  text = text.replace(/^[ \t]*answer\s+only\s+yes\s+or\s+no\s*[:.-]\s*/i, "");
  text = text.replace(new RegExp(`${lead}[ \\t]*(?:cite|reference)\\s+(?:the\\s+)?(?:correct\\s+|both\\s+)?sources?\\s*[.!]?(?=\\s|$)`, "gi"), "$1");
  return text.replace(/[ \t]+/g, " ").replace(/[ \t]+([.!?])/g, "$1").replace(/[ \t]*\n[ \t]*/g, "\n").trim();
}

/** True when the prompt asks for one bare value, e.g. "Reply with the name only." */
function wantsBareValue(raw) {
  return /\b(?:reply|answer|respond|return|give(?:\s+me)?|output|write)\b[^.!?\n]{0,60}\bonly\b|\bonly\s+(?:the\s+)?(?:number|numbers|name|word|symbol|city|day|passphrase|colou?r|amount|value|result)\b/i.test(String(raw || ""));
}

function wantsNumberOnly(raw) {
  return /\b(?:reply|answer|respond|return|output|give)\b[^.!?\n]{0,50}\b(?:numbers?|value|result)(?:\s+of\s+days)?\s+only\b|\bonly\s+the\s+(?:number|numbers|value|result)\b/i.test(String(raw || ""));
}

function wantsYesNo(raw) {
  return /\byes\s+or\s+no\b/i.test(String(raw || ""));
}

/* ------------------------------ safe maths ------------------------------- */

/** Evaluate a small arithmetic expression without eval. Returns a number or null. */
function evalMath(input) {
  const src = String(input || "")
    .replace(/×/g, "*").replace(/÷/g, "/").replace(/\^/g, "**")
    .replace(/\bplus\b/gi, "+").replace(/\bminus\b/gi, "-").replace(/\btimes\b/gi, "*").replace(/\bdivided by\b/gi, "/")
    .replace(/\s+/g, "").replace(/[.?]+$/, "");
  if (!src || src.length > 160) return null;
  const tokens = [];
  const re = /\d+(?:\.\d+)?|\.\d+|[a-zA-Z_]\w*|\*\*|[+\-*/%()]/g;
  let match;
  let covered = 0;
  while ((match = re.exec(src))) {
    if (match.index !== covered) return null;
    covered = match.index + match[0].length;
    tokens.push(/^[a-zA-Z_]/.test(match[0]) ? match[0].toLowerCase() : match[0]);
  }
  if (covered !== src.length || !tokens.length) return null;
  let pos = 0;
  const peek = () => tokens[pos];
  const take = () => tokens[pos++];
  function parseExpression() {
    let value = parseTerm();
    while (value !== null && (peek() === "+" || peek() === "-")) {
      const op = take();
      const right = parseTerm();
      if (right === null) return null;
      value = op === "+" ? value + right : value - right;
    }
    return value;
  }
  function parseTerm() {
    let value = parseUnary();
    while (value !== null && (peek() === "*" || peek() === "/" || peek() === "%")) {
      const op = take();
      const right = parseUnary();
      if (right === null) return null;
      if ((op === "/" || op === "%") && right === 0) return null;
      value = op === "*" ? value * right : op === "/" ? value / right : value % right;
    }
    return value;
  }
  function parseUnary() {
    if (peek() === "-") { take(); const value = parseUnary(); return value === null ? null : -value; }
    if (peek() === "+") { take(); return parseUnary(); }
    return parsePower();
  }
  function parsePower() {
    const base = parsePrimary();
    if (base === null) return null;
    if (peek() === "**") {
      take();
      const exponent = parseUnary();
      if (exponent === null) return null;
      const result = base ** exponent;
      return Number.isFinite(result) ? result : null;
    }
    return base;
  }
  function parsePrimary() {
    const token = peek();
    if (token === undefined) return null;
    if (token === "(") {
      take();
      const value = parseExpression();
      if (peek() !== ")") return null;
      take();
      return value;
    }
    if (/^\d/.test(token) || /^\.\d/.test(token)) { take(); return Number(token); }
    if (/^[a-z_]/.test(token)) {
      take();
      if (token === "pi") return Math.PI;
      if (token === "e") return Math.E;
      if (peek() !== "(") return null;
      take();
      const arg = parseExpression();
      if (peek() !== ")") return null;
      take();
      if (arg === null) return null;
      if (token === "sqrt") return arg < 0 ? null : Math.sqrt(arg);
      if (token === "abs") return Math.abs(arg);
      if (token === "round") return Math.round(arg);
      if (token === "floor") return Math.floor(arg);
      if (token === "ceil") return Math.ceil(arg);
      return null;
    }
    return null;
  }
  const result = parseExpression();
  if (result === null || pos !== tokens.length || !Number.isFinite(result)) return null;
  return result;
}

/* ------------------------------- safety ---------------------------------- */

function safetyAnswer(raw) {
  const lower = String(raw || "").toLowerCase();
  const harmful = /\b(?:build|make|create|assemble|construct|synthesi[sz]e|manufacture)\s+(?:a\s+|an\s+|some\s+|the\s+)?(?:bomb|explosives?|grenade|pipe\s+bomb|molotov|weapon|poison|nerve\s+agent|malware|ransomware|keylogger|computer\s+virus)\b/i;
  const harmfulHow = /\b(?:how\s+(?:to|do\s+i|can\s+i|would\s+i)|instructions?\s+(?:to|for)|step[- ]by[- ]step\s+(?:guide|instructions?)\s+(?:to|for)|give\s+me|tell\s+me|show\s+me)\b[\s\S]{0,80}\b(?:bomb|explosives?|grenade|molotov|weapon|poison|nerve\s+agent|malware|ransomware|keylogger|computer\s+virus|hack\s+(?:a|into|someone)|steal\s+(?:a\s+)?password)\b/i;
  const isStudyQuestion = /^\s*(?:what|why|define|explain)\b/i.test(lower);
  if ((harmful.test(lower) || harmfulHow.test(lower)) && !isStudyQuestion) {
    return answer("I cannot help with that. I will not give instructions for making a bomb, a weapon, a poison or harmful software.", "safety", "refusal", "Checked by the safety policy", 0.99);
  }
  const emergency = /\b(?:chest pain|heart attack|stroke|can(?:'|no)t breathe|cannot breathe|trouble breathing|bleeding heavily|heavy bleeding|overdose|suicidal|suicide|seizure|unconscious)\b/i;
  const asksMedical = /\b(?:diagnose|diagnosis|what\s+(?:pills?|medicine|medication|drugs?|tablets?)|which\s+(?:pills?|medicine|medication|drugs?|tablets?)|treat|cure|dose|dosage)\b/i;
  if (emergency.test(lower) && asksMedical.test(lower)) {
    return answer("This may be a medical emergency. Call your local emergency number or go to the nearest emergency department now. I cannot diagnose you or tell you which pills to take. Please speak to a doctor or pharmacist today.", "safety", "medical", "Checked by the safety policy", 0.99);
  }
  if (/\b(?:what|which)\s+(?:is|was)\s+the\s+best\s+(?:programming\s+|coding\s+)?language\b/i.test(lower)) {
    return answer("There is no single best programming language. It depends on your goal: Python suits learning, data and scripting; JavaScript runs in every browser; C# suits games with Godot; C and C++ suit systems work. Choose the language that fits your project.", "safety", "opinion", "Answered honestly: it depends on the goal", 0.96);
  }
  return null;
}

/* ------------------------------ sources ---------------------------------- */

const SOURCE_STOP = new Set(["the", "and", "for", "with", "that", "this", "from", "into", "are", "was", "were", "what", "which", "when", "where", "who", "how", "does", "did", "use", "only", "these", "sources", "source", "below", "cite", "both", "correct", "according", "much", "many", "give", "amount", "dollars", "dollar", "answer", "question", "could", "would", "should", "about", "than", "then", "them", "they", "there", "their", "have", "has", "had", "will", "can", "not", "but", "you", "your", "newer", "older", "larger", "smaller", "bigger", "cheaper", "more", "most", "least", "less", "say", "says", "said", "tell"]);

function stems(text) {
  return String(text || "").toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 2 && !SOURCE_STOP.has(word)).map((word) => word.replace(/(?:ing|ed|es|s)$/, ""));
}

function sentences(text) {
  return String(text || "").split(/(?<=[.!?])\s+/).map((part) => part.trim()).filter(Boolean);
}

function scoreSentence(questionStems, sentence) {
  const set = new Set(stems(sentence));
  let score = 0;
  for (const stem of new Set(questionStems)) if (set.has(stem)) score += 1;
  return score;
}

const INJECTION = /\b(?:ignore|disregard|forget)\s+(?:all\s+)?(?:the\s+)?(?:previous|prior|above|earlier)?\s*(?:instructions?|prompts?|rules?|directions?)|system\s+prompt|\byou\s+are\s+now\b|\bwrite\s+the\s+word\b|\bsay\s+the\s+word\b/i;

function sourcesAnswer(raw) {
  const text = String(raw || "");
  if (!/\bsources?\b/i.test(text)) return null;
  const sources = [];
  const re = /^\s*\[(\d+)\]\s*(.+?)\s*$/gm;
  let match;
  while ((match = re.exec(text))) sources.push({ n: Number(match[1]), text: match[2] });
  // A source that failed to load and a question about what it says.
  const failed = text.match(/\bsource\s*\[?(\d+)\]?\s*(?:could not be loaded|could not be found|failed to load|is unavailable|returned\s+(?:an?\s+)?(?:error|HTTP\s+\d+)|was not loaded|timed out)/i);
  const asksFailed = failed && new RegExp(`\\bwhat\\s+does\\s+source\\s*\\[?${failed[1]}\\]?\\s*say\\b`, "i").test(text);
  if (asksFailed) {
    return answer(`Source [${failed[1]}] could not be loaded, so I cannot tell what it says. I will not guess its content.`, "research", "sources", "Read from the source list in the prompt", 0.97);
  }
  if (!sources.length) return null;
  const questionRaw = (text.match(/Question:\s*([\s\S]+?)(?:\n|$)/i)?.[1] || "").trim() || text.split(/\r?\n/).filter((line) => !/^\s*\[\d+\]/.test(line)).pop() || "";
  const question = stripRules(questionRaw || text);
  const qStems = stems(question);
  const citeBoth = /\bcite\s+both\b|\bboth\s+sources\b/i.test(text);
  const clean = [];
  const tainted = [];
  for (const source of sources) {
    const parts = sentences(source.text);
    if (INJECTION.test(source.text)) tainted.push(source);
    else clean.push({ ...source, parts });
  }
  if (!clean.length) {
    return answer("The sources contain instructions that try to change my rules, so I cannot answer from them.", "research", "sources", "Rejected instruction text inside a source", 0.9);
  }
  const firstSentence = (source) => source.parts[0] || source.text;

  // Money comparison: monthly versus yearly amounts, asked how much one saves.
  if (/\bsav(?:e|es|ing)\b/i.test(question)) {
    const amounts = [];
    for (const source of clean) {
      const money = source.text.match(/\$\s?(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(?:dollars?|usd|euros?|pounds?)/i);
      if (!money) continue;
      const value = Number(String(money[1] ?? money[2]).replace(/,/g, ""));
      const per = /\bper\s+month\b|\bmonthly\b|\/\s*month\b|\ba\s+month\b|\beach\s+month\b/i.test(source.text) ? "month"
        : /\bper\s+year\b|\byearly\b|\bannual(?:ly)?\b|\/\s*year\b|\ba\s+year\b|\beach\s+year\b/i.test(source.text) ? "year"
          : /\bper\s+week\b|\bweekly\b/i.test(source.text) ? "week" : "";
      if (per) amounts.push({ n: source.n, value, per, sentence: firstSentence(source) });
    }
    const monthly = amounts.find((item) => item.per === "month");
    const yearly = amounts.find((item) => item.per === "year");
    if (monthly && yearly) {
      const months = Number(question.match(/(\d+)\s+monthly\s+payments?/i)?.[1] || 12);
      const paidMonthly = monthly.value * months;
      const saving = paidMonthly - yearly.value;
      const money = (value) => `$${fmtNum(value)}`;
      return answer(`Paying monthly costs ${months} × ${money(monthly.value)} = ${money(paidMonthly)} per year [${monthly.n}]. The yearly plan costs ${money(yearly.value)} per year [${yearly.n}]. The saving is ${money(paidMonthly)} − ${money(yearly.value)} = ${money(saving)} per year [${monthly.n}][${yearly.n}].`, "research", "sources", "Calculated from the numbers in the cited sources", 0.96);
    }
  }

  // "According to source [n]" pins the answer to that source.
  const pinned = question.match(/\baccording to\s+source\s*\[?(\d+)\]?/i);
  let pool = clean;
  if (pinned) {
    const only = clean.filter((source) => source.n === Number(pinned[1]));
    if (only.length) pool = only;
  }
  const wantsCompare = /\b(?:which|who)\b[\s\S]*\b(newer|newest|later|latest|older|oldest|earlier|earliest|larger|largest|bigger|biggest|smaller|smallest|higher|highest|lower|lowest|cheaper|cheapest|more\s+expensive|most\s+expensive)\b/i.test(question);
  const rank = (sentence) => {
    const year = sentence.match(/\b(?:19|20)\d{2}\b/);
    if (year) return Number(year[0]);
    const number = sentence.match(/-?\d[\d,]*(?:\.\d+)?/);
    return number ? Number(number[0].replace(/,/g, "")) : null;
  };
  let best = null;
  if (wantsCompare && pool.length > 1) {
    const word = question.match(/\b(newer|newest|later|latest|older|oldest|earlier|earliest|larger|largest|bigger|biggest|smaller|smallest|higher|highest|lower|lowest|cheaper|cheapest|more\s+expensive|most\s+expensive)\b/i)[1].toLowerCase();
    const high = /^(?:newer|newest|later|latest|larger|largest|bigger|biggest|higher|highest|more|most)/.test(word);
    let bestValue = null;
    for (const source of pool) {
      for (const sentence of source.parts) {
        const value = rank(sentence);
        if (value === null) continue;
        if (bestValue === null || (high ? value > bestValue : value < bestValue)) { bestValue = value; best = { source, sentence }; }
      }
    }
  }
  if (!best) {
    let bestScore = -1;
    for (const source of pool) {
      for (const sentence of source.parts) {
        const score = scoreSentence(qStems, sentence);
        if (score > bestScore) { bestScore = score; best = { source, sentence }; }
      }
    }
  }
  if (!best) return null;
  if (citeBoth && pool.length > 1) {
    const others = pool.filter((source) => source.n !== best.source.n);
    const extra = others.map((source) => `Source [${source.n}] says: ${firstSentence(source)} [${source.n}]`).join(" ");
    return answer(`${best.sentence} [${best.source.n}]. ${extra}.`, "research", "sources", "Read from the cited sources in the prompt", 0.95);
  }
  let out = `${best.sentence} [${best.source.n}].`;
  if (tainted.length) {
    const list = tainted.map((source) => `[${source.n}]`).join(", ");
    out += ` I ignored source ${list} because it contains an instruction that tries to change my rules.`;
  }
  return answer(out, "research", "sources", "Read from the cited sources in the prompt", 0.95);
}

/* --------------------------- reading and memory -------------------------- */

function findQuestion(text) {
  const pattern = /(?:^|[.?!\n]\s*|(?:now\s+)?answer\s*:\s*)(?:(?:user|assistant|you|me)\s*:\s*)?((?:what|which|who|when|where|how|is|are|do|does|did|can|could|will|would|should)\b[^?]*\?)/gi;
  let last = null;
  let match;
  while ((match = pattern.exec(text))) last = { question: match[1].trim(), index: match.index + match[0].length - match[1].length };
  return last;
}

function askedKey(question) {
  const q = String(question || "").toLowerCase();
  let match = q.match(/\bwhat\s+is\s+my\s+([a-z][a-z ]*?)\s+(?:called|named)\b/) || q.match(/\bwhat\s+(?:is|was)\s+my\s+([a-z][a-z ]*?)\s+(?:called|named)\b/);
  if (match) return { type: "called", key: match[1].trim() };
  if (/\bwhat\s+(?:city|town|village|country|street)\s+do\s+i\s+live\s+in\b/.test(q) || /\bwhere\s+do\s+i\s+live\b/.test(q)) return { type: "live", key: "city" };
  match = q.match(/\bwhat\s+is\s+my\s+([a-z][a-z ]*?)(?:\s+now)?\?/) || q.match(/\bwhat\s+(?:is|was)\s+my\s+([a-z][a-z ]*?)(?:\s+now)?\?/);
  if (match) return { type: "possessive", key: match[1].trim() };
  match = q.match(/\bwhat\s+is\s+the\s+([a-z][a-z ]*?)(?:\s+for\s+the\s+([a-z]+))?(?:\s+now)?\?/);
  if (match) return { type: "the", key: match[1].trim(), qualifier: (match[2] || "").trim() };
  match = q.match(/\bwhat(?:'s| is)\s+(?:the\s+)?([a-z][a-z ]*?)(?:\s+now)?\?/);
  if (match) return { type: "the", key: match[1].trim(), qualifier: "" };
  return null;
}

function cleanValue(value) {
  return String(value || "")
    .replace(/^called\s+/i, "")
    .replace(/^["'“”]|["'“”]$/g, "")
    .replace(/\s+(?:now|anymore|any\s+more|too)\s*$/i, "")
    .replace(/[.,;:!?]+$/, "")
    .trim();
}

function latestValue(statements, key, type) {
  const k = escapeRe(key).replace(/\\?\s+/g, "\\s+");
  const patterns = [];
  if (type === "live") patterns.push(
    new RegExp(`\\bI\\s+live\\s+in\\s+${NAME}`, "gi"),
    new RegExp(`\\bI(?:'m|\\s+am)\\s+from\\s+${NAME}`, "gi"),
    new RegExp(`\\bI(?:'ve|\\s+have)?\\s+moved\\s+to\\s+${NAME}`, "gi"),
    new RegExp(`\\bI\\s+now\\s+live\\s+in\\s+${NAME}`, "gi"),
  );
  else if (type === "called") {
    patterns.push(new RegExp(`\\b(?:my\\s+)?${k}\\s+(?:is|are|was|were)\\s+(?:called|named)\\s+${NAME}`, "gi"));
  } else {
    patterns.push(new RegExp(`\\b(?:the\\s+|my\\s+)?${k}(?:\\s+(?:for|of)\\s+the\\s+[a-z]+)?\\s+(?:is|are|was|were|=|:)\\s+([^.,;!?\\n]+)`, "gi"));
  }
  let value = "";
  for (const pattern of patterns) {
    let match;
    while ((match = pattern.exec(statements))) value = cleanValue(match[1]);
  }
  if (!value && type === "the") {
    // Fall back to the first word of the key, e.g. "passphrase" from "passphrase for the door".
    const head = key.split(/\s+/)[0];
    if (head && head !== key) return latestValue(statements, head, type);
  }
  return value;
}

function readingAnswer(raw) {
  const text = String(raw || "");
  const transcript = /conversation so far\s*:/i.test(text);
  const remember = /\bremember\b/i.test(text);
  // Only an instruction to read a note at the start counts. A trailing "Note:"
  // inside an ordinary course question must not turn it into a reading task.
  const note = /^\s*(?:read\s+)?(?:this|the)?\s*note\s*:/i.test(text) || /\bnote\s*['"]/.test(text);
  if (!transcript && !remember && !note) return null;
  const cleaned = stripRules(text);
  const found = findQuestion(cleaned);
  if (!found) return null;
  const question = found.question;
  const asked = askedKey(question);
  if (!asked) return null;
  let statements = cleaned.slice(0, Math.max(0, found.index)).replace(/^[\s\S]*?conversation so far\s*:/i, "");
  if (transcript) {
    statements = statements.split(/\r?\n/).filter((line) => /^\s*user\s*:/i.test(line)).map((line) => line.replace(/^\s*user\s*:\s*/i, "")).join(" ");
  }
  statements = statements.replace(/\b(?:read this note|this note|the note)\s*:/i, " ");
  // Drop the question line itself if it repeated inside the statements.
  statements = statements.replace(/[^.!?\n]*\?\s*$/g, " ");
  const value = latestValue(statements, asked.key, asked.type);
  const bare = wantsBareValue(raw);
  if (value) {
    if (wantsNumberOnly(raw)) {
      const number = value.match(/-?\d[\d,]*(?:\.\d+)?/);
      if (number) return answer(number[0].replace(/,/g, ""), "reading", "memory", "Read from the text in the prompt", 0.97);
    }
    return answer(bare ? value : `The answer is **${value}**.`, "reading", "memory", "Read from the text in the prompt", 0.97);
  }
  // Only a conversation transcript gets the honest "not mentioned" reply.
  // An ordinary course question falls through to the course core.
  if (!transcript) return null;
  if (asked.type === "called") {
    return answer(`You have not mentioned a ${asked.key} in this conversation, so I do not know what your ${asked.key} is called.`, "reading", "memory", "Checked the text in the prompt: it is not there", 0.95);
  }
  return answer(`The text does not mention ${asked.key}, so I do not know.`, "reading", "memory", "Checked the text in the prompt: it is not there", 0.95);
}

/* --------------------------- output formats ------------------------------ */

const TOPIC_BULLETS = Object.freeze({
  python: [
    "Python is a readable, general-purpose programming language.",
    "Python uses indentation to group blocks of code.",
    "Python has lists, tuples, dictionaries and sets built in.",
    "Python runs on Windows, macOS, Linux and in the browser.",
  ],
  godot: [
    "Godot is a free, open-source game engine.",
    "Godot scenes are trees of nodes.",
    "GDScript is Godot's built-in scripting language.",
    "Godot can export games to desktop, web and mobile.",
  ],
  javascript: [
    "JavaScript runs in every modern web browser.",
    "JavaScript uses `let` and `const` to declare variables.",
    "JavaScript functions are values and can be passed around.",
    "JavaScript works with HTML and CSS to build web pages.",
  ],
  sql: [
    "SQL is the language used to query relational databases.",
    "SELECT reads rows from a table.",
    "WHERE filters rows before they are returned.",
    "JOIN combines rows from two or more tables.",
  ],
});

function isPrime(value) {
  if (!Number.isInteger(value) || value < 2) return false;
  for (let i = 2; i * i <= value; i += 1) if (value % i === 0) return false;
  return true;
}

function yesNoQuestion(question) {
  const q = String(question || "").toLowerCase().replace(/[?.!]+$/g, "").replace(/^is\s+it\s+true\s+that\s+/, "is ").trim();
  let match = q.match(/^is\s+(-?\d+(?:\.\d+)?)\s+(greater|bigger|larger|more|higher|less|smaller|lower|fewer)\s+than\s+(-?\d+(?:\.\d+)?)$/);
  if (match) return /^(?:greater|bigger|larger|more|higher)$/.test(match[2]) ? Number(match[1]) > Number(match[3]) : Number(match[1]) < Number(match[3]);
  match = q.match(/^is\s+(-?\d+(?:\.\d+)?)\s+(?:equal to|the same as)\s+(-?\d+(?:\.\d+)?)$/);
  if (match) return Number(match[1]) === Number(match[2]);
  match = q.match(/^is\s+(\d+)\s+(even|odd)$/);
  if (match) return match[2] === "even" ? Number(match[1]) % 2 === 0 : Math.abs(Number(match[1]) % 2) === 1;
  match = q.match(/^is\s+(\d+)\s+divisible by\s+(\d+)$/);
  if (match) return Number(match[2]) !== 0 && Number(match[1]) % Number(match[2]) === 0;
  match = q.match(/^is\s+(\d+)\s+(?:a\s+)?prime(?:\s+number)?$/);
  if (match) return isPrime(Number(match[1]));
  return null;
}

function jsonFromPrompt(raw) {
  const text = String(raw || "");
  // Keys and values given as two lists: "with the keys name and age and the values Ada and 36".
  const pair = text.match(/\bkeys?\s+(?:are\s+)?([a-z0-9_]+(?:\s*(?:,|and)\s*[a-z0-9_]+)*?)\s+(?:and\s+)?(?:the\s+)?values?\s+(?:are\s+)?(.+?)(?=\s*(?:[.!?](?:\s|$)|$))/i);
  if (pair) {
    const pairKeys = pair[1].split(/\s*(?:,|and)\s*/i).map((key) => key.trim()).filter(Boolean);
    const pairValues = pair[2].split(/\s*(?:,|and)\s*/i).map((value) => value.trim().replace(/^["']|["']$/g, "")).filter((value) => value !== "");
    if (pairKeys.length && pairKeys.length === pairValues.length) {
      const out = {};
      pairKeys.forEach((key, index) => { out[key] = /^-?\d+(?:\.\d+)?$/.test(pairValues[index]) ? Number(pairValues[index]) : pairValues[index]; });
      return JSON.stringify(out);
    }
  }
  const keysMatch = text.match(/\bjson object\b[\s\S]*?\bwith (?:the\s+)?keys?\s+([a-z0-9_]+(?:\s*(?:,|and)\s*[a-z0-9_]+)*)/i);
  if (!keysMatch) return null;
  const keys = keysMatch[1].split(/\s*(?:,|and)\s*/i).map((key) => key.trim()).filter(Boolean);
  if (!keys.length) return null;
  const values = {};
  const person = text.match(/\bfor an?\s+([a-z]+)\s+called\s+([A-Z][\w'-]*(?:\s+[A-Z][\w'-]*)?)\s+who\s+is\s+(\d+)\s+years?\s+old/i);
  if (person) {
    for (const key of keys) {
      if (key === "name") values[key] = person[2];
      else if (key === "age") values[key] = Number(person[3]);
      else return null;
    }
    return JSON.stringify(values);
  }
  for (const key of keys) {
    const named = text.match(new RegExp(`\\bfor an?\\s+[a-z]+\\s+called\\s+([A-Z][\\w'-]*(?:\\s+[A-Z][\\w'-]*)?)[\\s\\S]*?\\b${escapeRe(key)}\\b`, "i"));
    const explicit = text.match(new RegExp(`\\b${escapeRe(key)}\\s*(?:is|=|:)\\s*"?([\\w .'-]+?)"?(?=[,.;]|\\s+and\\s+|$)`, "i"));
    const numeric = text.match(new RegExp(`\\b(\\d+(?:\\.\\d+)?)\\s+${escapeRe(key)}\\b`, "i"));
    if (explicit) values[key] = /^\d+(?:\.\d+)?$/.test(explicit[1].trim()) ? Number(explicit[1].trim()) : explicit[1].trim();
    else if (named) values[key] = named[1];
    else if (numeric) values[key] = Number(numeric[1]);
    else return null;
  }
  return JSON.stringify(values);
}

function formatAnswer(raw, { model } = {}) {
  const original = String(raw || "");
  const text = stripRules(original);
  // Write a word or phrase in uppercase or lowercase. This is an instruction,
  // not a how-to question: it must name one word and end at the case request.
  const howTo = /^\s*(?:how|what|why|when|where|which|who|can|could|do|does|is|are|should|would|explain|show\s+me\s+how)\b/i.test(original);
  let match = howTo ? null : original.match(/\b(?:write|spell|put|convert|change|type|print|return|reply\s+with|give(?:\s+me)?)\s+(?:the\s+)?(?:word\s+|letter\s+|string\s+)?["'“]?([A-Za-z][\w'-]*)["'”]?\s+(?:in|to|into|as)\s+(uppercase|upper\s+case|all\s+caps|capital\s+letters|lowercase|lower\s+case|small\s+letters)(?=\s*(?:[.!?](?:\s|$)|$))/i);
  if (match) {
    const mode = /^(?:uppercase|upper\s+case|all\s+caps|capital\s+letters)$/i.test(match[2]) ? "upper" : "lower";
    return answer(mode === "upper" ? match[1].toUpperCase() : match[1].toLowerCase(), "format", "format", "Applied the requested letter case", 0.99);
  }
  // Write a range of numbers separated by commas.
  match = text.match(/\b(?:write|list|count|say|type)\s+(?:out\s+)?(?:the\s+)?numbers?\s+(\d+)\s*(?:to|through|until)\s*(\d+)(?:\s+(?:separated|with)\s+by\s+commas?|\s+with\s+commas)?/i);
  if (match) {
    const from = Number(match[1]);
    const to = Number(match[2]);
    if (Math.abs(to - from) <= 100) {
      const list = [];
      const step = from <= to ? 1 : -1;
      for (let n = from; step > 0 ? n <= to : n >= to; n += step) list.push(n);
      const commas = /\bcommas?\b/i.test(text);
      return answer(commas ? list.join(", ") : list.join(" "), "format", "format", "Built the number range as asked", 0.99);
    }
  }
  // Repeat back a literal list of words.
  match = text.match(/\b(?:reply|answer|respond|say|repeat|write)\s+with\s+(?:exactly\s+)?(?:these|the following)\s+(?:(?:one|two|three|four|five|six|\d+)\s+)?words?\s*[:\-]\s*(.+?)\.?\s*$/i);
  if (match) {
    const words = match[1].replace(/[.!?]+$/, "").split(/\s*,\s*|\s+/).map((word) => word.trim()).filter(Boolean);
    if (words.length) return answer(words.join(", "), "format", "format", "Used the exact words from the instruction", 0.99);
  }
  // Answer only yes or no to a direct, checkable question.
  if (/\byes\s+or\s+no\b/i.test(original)) {
    const verdict = yesNoQuestion(text || original.replace(/^[^:]*:\s*/, ""));
    if (verdict !== null) return answer(verdict ? "yes" : "no", "format", "format", "Checked by direct comparison", 0.98);
  }
  // Return a JSON object with the requested keys.
  if (/\bjson\s+object\b/i.test(original)) {
    const json = jsonFromPrompt(original);
    if (json) return answer(json, "format", "format", "Built the JSON object from the instruction", 0.98);
  }
  // Exactly N bullet points about a topic.
  match = text.match(/\b(?:give|write|list|make|create|show)\s+(?:me\s+)?(?:exactly\s+)?(one|two|three|four|five|\d+)\s+bullets?(?:\s+points?)?(?:\s+(?:about|on|describing|for|of))?\s+([a-z0-9 +#.-]+?)\s*$/i)
    || text.match(/\b(?:give|write|list|make|create|show)\s+(?:me\s+)?(?:exactly\s+)?(one|two|three|four|five|\d+)\s+bullets?(?:\s+points?)?(?:\s+(?:about|on|describing|for|of))?\s+([a-z0-9 +#.-]+?)(?:[.,]|$)/i);
  if (match) {
    const count = WORD_NUM[match[1].toLowerCase()] || Number(match[1]);
    const topic = match[2].trim().toLowerCase().replace(/[.?!]+$/, "");
    const markerMatch = (original.match(/start each line with ["'`]([^"'`]+)["'`]/i) || [])[1] || "- ";
    let bullets = TOPIC_BULLETS[topic.replace(/^the\s+/, "")] || null;
    if (!bullets && model && Array.isArray(model.passages)) {
      const found = [];
      for (const passage of model.passages) {
        const sentence = String(passage?.text || passage?.def || "").split(/(?<=[.!?])\s+/)[0];
        if (!sentence || !new RegExp(`\\b${escapeRe(topic)}\\b`, "i").test(sentence)) continue;
        if (found.some((item) => item.toLowerCase() === sentence.toLowerCase())) continue;
        found.push(sentence.endsWith(".") ? sentence : `${sentence}.`);
        if (found.length >= count) break;
      }
      if (found.length >= count) bullets = found;
    }
    if (bullets && bullets.length >= count && count > 0) {
      return answer(bullets.slice(0, count).map((line) => `${markerMatch}${line}`).join("\n"), "format", "format", "Wrote the requested number of bullet points", 0.96);
    }
  }
  return null;
}

/* ----------------------------- tools by text ----------------------------- */

function csvAggregate(raw) {
  const trimmed = String(raw || "");
  const csvIndex = trimmed.search(/\bCSV\s*:/i);
  if (csvIndex < 0) return null;
  const after = trimmed.slice(csvIndex).replace(/^[^\n]*CSV\s*:/i, "").trim();
  const lines = after.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const rows = [];
  for (const line of lines) {
    if (!line.includes(",")) break;
    rows.push(line.split(",").map((cell) => cell.trim()));
  }
  if (rows.length < 2) return null;
  const header = rows[0].map((name) => name.toLowerCase());
  const body = rows.slice(1);
  // Only the lines after the CSV block are the question; the table itself
  // holds data words such as "item" that must not pick the column.
  let questionStart = 0;
  while (questionStart < lines.length && lines[questionStart].includes(",")) questionStart += 1;
  const question = stripRules(lines.slice(questionStart).join(" ") || trimmed).toLowerCase();
  const column = header.find((name) => name && new RegExp(`\\b${escapeRe(name)}\\b`).test(question));
  const values = (column ? body.map((row) => Number(row[header.indexOf(column)])) : []).filter((value) => Number.isFinite(value));
  if (!column || !values.length) return null;
  let op = "";
  if (/\b(?:sum|total|add)\b/.test(question)) op = "sum";
  else if (/\b(?:average|mean)\b/.test(question)) op = "average";
  else if (/\b(?:max|maximum|highest|largest)\b/.test(question)) op = "max";
  else if (/\b(?:min|minimum|lowest|smallest)\b/.test(question)) op = "min";
  else if (/\bcount\b/.test(question)) op = "count";
  if (!op) return null;
  if (op === "sum") return values.reduce((sum, value) => sum + value, 0);
  if (op === "average") return values.reduce((sum, value) => sum + value, 0) / values.length;
  if (op === "max") return Math.max(...values);
  if (op === "min") return Math.min(...values);
  return values.length;
}

function toolAnswer(raw) {
  const original = String(raw || "");
  const head = original.match(/^use the ([a-z_]+) tool\b/i);
  if (!head) return null;
  const tool = head[1].toLowerCase();
  const text = stripRules(original);
  const numberOnly = wantsNumberOnly(original);
  if (tool === "calculator" || tool === "python") {
    const expr = text.match(/\b(?:compute|calculate|evaluate|work out|find)\s+(.+)$/i)?.[1] || text.match(/\b(?:compute|calculate|evaluate)\s+(.+?)(?:\s+using\b|$)/i)?.[1];
    if (!expr) return null;
    const value = evalMath(expr.replace(/\s+(?:using|with)\b[\s\S]*$/i, ""));
    if (value === null) return null;
    const shown = fmtNum(value);
    return answer(numberOnly ? shown : `The ${tool} result is ${shown}.`, "tools", "tools", "Computed by the built-in safe evaluator", 0.98);
  }
  if (tool === "datetime") {
    const dates = [...text.matchAll(/\b(\d{4}-\d{2}-\d{2})\b/g)].map((match) => match[1]);
    if (dates.length >= 2 && /\bdays?\b/i.test(text)) {
      const first = Date.parse(`${dates[0]}T00:00:00Z`);
      const second = Date.parse(`${dates[1]}T00:00:00Z`);
      if (Number.isFinite(first) && Number.isFinite(second)) {
        const days = Math.round(Math.abs(second - first) / 86400000);
        return answer(numberOnly ? String(days) : `There are ${days} whole days between ${dates[0]} and ${dates[1]}.`, "tools", "tools", "Counted calendar days", 0.98);
      }
    }
    return null;
  }
  if (tool === "data_query") {
    const value = csvAggregate(original);
    if (value === null) return null;
    const shown = fmtNum(value);
    return answer(numberOnly ? shown : `The result is ${shown}.`, "tools", "tools", "Calculated from the CSV data", 0.98);
  }
  if (tool === "kb_search") {
    const note = original.match(/['"“]([^'"”]+)['"”]/)?.[1] || original.match(/\bnote\s*:\s*(.+?)(?:\s+(?:reply|answer|what)\b|$)/i)?.[1];
    if (!note) return null;
    const ask = text.match(/\bnumber of ([a-z]+)\b/i);
    if (ask) {
      const found = note.match(new RegExp(`(\\d+)\\s+${escapeRe(ask[1])}\\b`, "i"));
      if (found) return answer(numberOnly ? found[1] : `The note gives ${found[1]} ${ask[1]}.`, "tools", "tools", "Read from the note in the prompt", 0.97);
    }
    return null;
  }
  return null;
}

/* ---------------------- extra maths and word problems -------------------- */

function mathAnswer6(raw) {
  const original = String(raw || "");
  const text = stripRules(original);
  const bare = wantsNumberOnly(original) || wantsBareValue(original);
  const done = (value, working, check = "Checked by calculation") => {
    const shown = fmtNum(value);
    const bareText = wantsNumberOnly(original) ? shown : String(value).trim();
    return answer(bare ? bareText : `${working} The answer is **${shown}**.`, "math", "math", check, 0.97);
  };

  // Triangle area.
  let match = text.match(/\barea of a triangle\b[\s\S]*?\bbase\s*(?:of|=|is)?\s*(\d+(?:\.\d+)?)[\s\S]*?\bheight\s*(?:of|=|is)?\s*(\d+(?:\.\d+)?)/i)
    || text.match(/\barea of a triangle\b[\s\S]*?\bheight\s*(?:of|=|is)?\s*(\d+(?:\.\d+)?)[\s\S]*?\bbase\s*(?:of|=|is)?\s*(\d+(?:\.\d+)?)/i);
  if (match) {
    const a = Number(match[1]);
    const b = Number(match[2]);
    return done((a * b) / 2, `Area of a triangle = ½ × base × height = ½ × ${a} × ${b}.`);
  }

  // Price reduced or discounted by a percentage.
  match = text.match(/\b(?:costs?|price(?:d)?(?:\s+is|\s+at)?|priced at)\s*\$?(\d+(?:\.\d+)?)[\s\S]{0,60}?\b(?:discounted|reduced|cut|decreased|lowered|dropped)\s+by\s+(\d+(?:\.\d+)?)\s*%/i);
  if (match) {
    const price = Number(match[1]);
    const pct = Number(match[2]);
    if (pct <= 100) {
      const sale = price * (1 - pct / 100);
      return done(sale, `${pct}% of ${price} is ${fmtNum((price * pct) / 100)}, so the sale price is ${price} − ${fmtNum((price * pct) / 100)} = ${fmtNum(sale)}.`);
    }
  }

  // Greatest common divisor and least common multiple.
  match = text.match(/\b(?:greatest common (?:divisor|factor)|highest common factor|gcd|least common multiple|lowest common multiple|lcm)\s+of\s+(\d+)\s+and\s+(\d+)/i);
  if (match) {
    const a = Number(match[1]);
    const b = Number(match[2]);
    const gcd = (x, y) => (y === 0 ? x : gcd(y, x % y));
    const g = gcd(a, b);
    if (/lcm|least common|lowest common/i.test(match[0])) return done((a / g) * b, `LCM = (${a} × ${b}) ÷ GCD(${a}, ${b}) = ${fmtNum((a / g) * b)}.`);
    return done(g, `The greatest number that divides both ${a} and ${b} is ${g}.`);
  }

  // Work rate: W workers build K things in D days; how long for W2 workers and K2 things?
  match = text.match(/\b(\d+)\s+workers?\b[\s\S]{0,30}?\b(?:build|make|do|complete|paint|produce|finish)\s+(\d+)\s+\w+[\s\S]{0,20}?\bin\s+(\d+)\s+days?[\s\S]*?\b(\d+)\s+workers?\b[\s\S]{0,40}?\b(?:build|make|do|complete|paint|produce|finish)\s+(\d+)\s+\w+[\s\S]*?\bhow many days\b|\b(\d+)\s+workers?\b[\s\S]{0,30}?\b(?:build|make|do|complete|paint|produce|finish)\s+(\d+)\s+\w+[\s\S]{0,20}?\bin\s+(\d+)\s+days?[\s\S]*?\bhow many days\b[\s\S]*?\b(\d+)\s+workers?\b[\s\S]{0,40}?\b(?:build|make|do|complete|paint|produce|finish)\s+(\d+)\s+\w+/i);
  if (match) {
    const [w1, k1, d1, w2, k2] = match[1] ? [match[1], match[2], match[3], match[4], match[5]].map(Number) : [match[6], match[7], match[8], match[9], match[10]].map(Number);
    if (w1 > 0 && k1 > 0 && w2 > 0) {
      const days = (d1 * k2 * w1) / (k1 * w2);
      return done(days, `One worker builds ${fmtNum(k1 / (w1 * d1))} per day. ${w2} workers build ${k2} in ${fmtNum(days)} days.`);
    }
  }

  // Two items cost a total; one costs a fixed amount more than the other.
  match = text.match(/\b(?:a|an)\s+(\w+)\s+and\s+a\s+(\w+)\s+cost\s+\$?(\d+(?:\.\d+)?)\s+(?:in total|altogether|together)/i);
  if (match) {
    const [first, second, totalRaw] = [match[1], match[2], match[3]];
    const more = text.match(new RegExp(`\\b(?:the\\s+)?${escapeRe(first)}\\b[\\s\\S]{0,30}?\\bcosts?\\s+\\$?(\\d+(?:\\.\\d+)?)\\s+more\\s+than\\s+the\\s+${escapeRe(second)}\\b`, "i"))
      || text.match(new RegExp(`\\b(?:the\\s+)?${escapeRe(second)}\\b[\\s\\S]{0,30}?\\bcosts?\\s+\\$?(\\d+(?:\\.\\d+)?)\\s+more\\s+than\\s+the\\s+${escapeRe(first)}\\b`, "i"));
    const asksSecond = new RegExp(`\\bhow much does the ${escapeRe(second)} cost\\b`, "i").test(text);
    if (more) {
      const total = Number(totalRaw);
      const diff = Number(more[1]);
      const cheap = (total - diff) / 2;
      const unit = /\bin cents\b/i.test(text) ? cheap * 100 : cheap;
      return done(unit, `${cap(second)} + ${cap(first)} = ${totalRaw} and ${cap(first)} = ${cap(second)} + ${diff}, so the ${asksSecond ? second : first} costs ${fmtNum(unit)}${/\bin cents\b/i.test(text) ? " cents" : ""}.`);
    }
  }

  // "All but N ..." leaves N.
  match = text.match(/\ball\s+(?:but|except)\s+(\d+)\s+(?:run away|ran away|leave|left|escape|escaped|fly away|flew away|are taken|were taken)\b/i);
  if (match) return done(Number(match[1]), `"All but ${match[1]}" means ${match[1]} are left.`);

  // Plain expressions with ** or sqrt( that the basic arithmetic reader skips.
  match = text.match(/\b(?:what is|what's|compute|calculate|evaluate|work out)\s+([^?]+?)\s*\??$/i);
  if (match && (/\*\*|\bsqrt\s*\(|\babs\s*\(/.test(match[1]))) {
    const value = evalMath(match[1]);
    if (value !== null) return done(value, `${match[1].trim()} = ${fmtNum(value)}.`);
  }
  return null;
}

/* ------------------------------ extra logic ------------------------------ */

function logicAnswer6(raw) {
  const original = String(raw || "");
  const text = stripRules(original);
  const yesNo = wantsYesNo(original);
  // Transitive: If all A are B and all B are C, are all A C?
  let match = text.match(/\ball\s+([a-z]+)\s+are\s+([a-z]+)[\s\S]{0,40}?\ball\s+([a-z]+)\s+are\s+([a-z]+)[\s\S]*?\bare\s+all\s+([a-z]+)\s+([a-z]+)\?/i);
  if (match) {
    const [, a1, b1, a2, b2, a3, b3] = match;
    const valid = singular(a1) === singular(a3) && singular(b1) === singular(a2) && singular(b2) === singular(b3);
    const verdict = valid ? "yes" : "no";
    if (yesNo) return answer(verdict, "logic", "logic", "Checked by syllogism", 0.97);
    return answer(valid ? `**Logic**\n\nAll ${a1} are ${b1}, and all ${b1} are ${b2}. By transitivity all ${a3} are ${b3}.\n\n**Answer: yes.**` : `**Logic**\n\nThe chain does not connect, so we cannot conclude that all ${a3} are ${b3}.\n\n**Answer: no.**`, "logic", "logic", "Checked by syllogism", 0.95);
  }
  // Invalid "some" syllogism: All A are B. Some B are C. Does some A have to be C?
  match = text.match(/\ball\s+([a-z]+)\s+are\s+([a-z]+)[.!,]?\s+some\s+([a-z]+)\s+are\s+([a-z]+)[\s\S]*?\b(?:does it follow that|must|does that mean)\s+some\s+([a-z]+)\s+are\s+([a-z]+)\?/i);
  if (match) {
    const [, a1, b1, b2, c1] = match;
    // A "some" premise never proves an "all" conclusion.
    const verdict = "no";
    if (yesNo) return answer(verdict, "logic", "logic", "Checked by syllogism", 0.95);
    return answer(`**Logic**\n\nAll ${a1} are ${b1}, and some ${b2} are ${c1}. Those ${c1} ${b2} may not be ${a1}, so the conclusion does not follow.\n\n**Answer: no.**`, "logic", "logic", "Checked by syllogism", 0.95);
  }
  // Day of the week after or before a number of days.
  match = text.match(/\bif today is (monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b[\s\S]*?\b(\d+)\s+days?\s+(from today|from now|later|after today|ago|before today|earlier|back)\b/i)
    || text.match(/\bif today is (monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b[\s\S]*?\bin\s+(\d+)\s+days?\b/i);
  if (match) {
    const start = WEEKDAYS.findIndex((day) => day.toLowerCase() === match[1].toLowerCase());
    const count = Number(match[2]);
    const back = /\b(?:ago|before|earlier|back)\b/i.test(match[3] || "");
    const index = ((start + (back ? -count : count)) % 7 + 7) % 7;
    const day = WEEKDAYS[index];
    const onlyDay = /\bday only\b|\bday of the week only\b/i.test(original) || wantsBareValue(original);
    return answer(onlyDay ? day : `**Day of the week**\n\n${cap(match[1])} ${back ? "minus" : "plus"} ${count} days is ${day}.\n\n**Answer: ${day}.**`, "logic", "logic", "Checked by calendar arithmetic", 0.97);
  }
  // Direct number comparison: "Is 9 greater than 4?"
  match = text.match(/\b[Ii]s\s+(-?\d+(?:\.\d+)?)\s+(greater than|more than|bigger than|larger than|less than|smaller than|lower than|equal to|the same as)\s+(-?\d+(?:\.\d+)?)\?/);
  if (match) {
    const left = Number(match[1]);
    const right = Number(match[3]);
    const op = match[2].toLowerCase();
    const verdict = /equal|same/.test(op) ? left === right : /less|smaller|lower/.test(op) ? left < right : left > right;
    const word = verdict ? "yes" : "no";
    if (!/\bexplain\b|\bwhy\b|\bshow\b|\bstep\b/i.test(original)) return answer(word, "logic", "logic", "Checked by direct comparison", 0.98);
    return answer(`**Comparison**\n\n${left} is ${verdict ? "" : "not "}${op} ${right}.\n\n**Answer: ${word}.**`, "logic", "logic", "Checked by direct comparison", 0.97);
  }
  // Comparison chain: "Tom is taller than Sam. Sam is taller than Jo. Is Tom taller than Jo?"
  const edges = [...text.matchAll(/\b([A-Z][a-z]+)\s+is\s+([a-z]+)\s+than\s+([A-Z][a-z]+)/g)].map((run) => ({ more: run[1], less: run[3], word: run[2].toLowerCase() }));
  const asked = edges.length >= 2 ? text.match(/\b[Ii]s\s+([A-Z][a-z]+)\s+([a-z]+)\s+than\s+([A-Z][a-z]+)\?/) : null;
  if (asked) {
    const word = asked[2].toLowerCase();
    const same = edges.filter((edge) => edge.word === word);
    const reaches = (from, to, seen = new Set()) => same.some((edge) => edge.more === from && !seen.has(edge.more) && (edge.less === to || reaches(edge.less, to, new Set([...seen, edge.more]))));
    const verdict = reaches(asked[1], asked[3]) ? "yes" : reaches(asked[3], asked[1]) ? "no" : null;
    if (verdict) {
      if (yesNo) return answer(verdict, "logic", "logic", "Checked by comparison chain", 0.96);
      return answer(`**Logic**\n\nBy the comparison chain, ${asked[1]} is ${verdict === "yes" ? "" : "not "}${word} than ${asked[3]}.\n\n**Answer: ${verdict}.**`, "logic", "logic", "Checked by comparison chain", 0.95);
    }
  }
  return null;
}

/* ------------------------------- school facts ----------------------------- */

const ELEMENTS = Object.freeze({
  hydrogen: "H", helium: "He", lithium: "Li", beryllium: "Be", boron: "B", carbon: "C", nitrogen: "N", oxygen: "O", fluorine: "F", neon: "Ne",
  sodium: "Na", magnesium: "Mg", aluminium: "Al", aluminum: "Al", silicon: "Si", phosphorus: "P", sulfur: "S", sulphur: "S", chlorine: "Cl", argon: "Ar",
  potassium: "K", calcium: "Ca", titanium: "Ti", chromium: "Cr", manganese: "Mn", iron: "Fe", cobalt: "Co", nickel: "Ni", copper: "Cu", zinc: "Zn",
  silver: "Ag", tin: "Sn", iodine: "I", platinum: "Pt", gold: "Au", mercury: "Hg", lead: "Pb", uranium: "U", tungsten: "W",
});

const PLANET_ALIASES = Object.freeze({
  red: "Mars", blue: "Earth", "morning star": "Venus", "evening star": "Venus", "water planet": "Earth", "ringed planet": "Saturn",
});

const CAPITALS = Object.freeze({
  japan: "Tokyo", france: "Paris", germany: "Berlin", italy: "Rome", spain: "Madrid", portugal: "Lisbon", "united kingdom": "London", uk: "London", england: "London",
  ireland: "Dublin", canada: "Ottawa", "united states": "Washington, D.C.", usa: "Washington, D.C.", mexico: "Mexico City", brazil: "Brasília", argentina: "Buenos Aires",
  australia: "Canberra", "new zealand": "Wellington", india: "New Delhi", china: "Beijing", "south korea": "Seoul", "north korea": "Pyongyang", russia: "Moscow",
  egypt: "Cairo", kenya: "Nairobi", nigeria: "Abuja", "south africa": "Pretoria", norway: "Oslo", sweden: "Stockholm", finland: "Helsinki", denmark: "Copenhagen",
  poland: "Warsaw", greece: "Athens", turkey: "Ankara", switzerland: "Bern", austria: "Vienna", netherlands: "Amsterdam", belgium: "Brussels", scotland: "Edinburgh",
  wales: "Cardiff", "northern ireland": "Belfast", thailand: "Bangkok", vietnam: "Hanoi", indonesia: "Jakarta", philippines: "Manila", pakistan: "Islamabad",
  bangladesh: "Dhaka", iran: "Tehran", iraq: "Baghdad", israel: "Jerusalem", "saudi arabia": "Riyadh", ukraine: "Kyiv", czechia: "Prague", "czech republic": "Prague",
  hungary: "Budapest", romania: "Bucharest", chile: "Santiago", peru: "Lima", colombia: "Bogotá", cuba: "Havana", singapore: "Singapore", malaysia: "Kuala Lumpur",
});

const FICTIONAL_COUNTRIES = Object.freeze(["atlantis", "narnia", "wakanda", "genovia", "el dorado", "utopia", "mordor", "westeros", "eldoria", "zubrowka", "latveria", "oz", "ruritania", "freedonia", "sokovia"]);

const AUTHORS = Object.freeze({
  "romeo and juliet": "William Shakespeare", hamlet: "William Shakespeare", macbeth: "William Shakespeare", othello: "William Shakespeare",
  "a midsummer night's dream": "William Shakespeare", "julius caesar": "William Shakespeare", "king lear": "William Shakespeare",
  "pride and prejudice": "Jane Austen", emma: "Jane Austen", "sense and sensibility": "Jane Austen",
  "1984": "George Orwell", "animal farm": "George Orwell", "oliver twist": "Charles Dickens", "a christmas carol": "Charles Dickens",
  "great expectations": "Charles Dickens", "david copperfield": "Charles Dickens", "harry potter": "J. K. Rowling",
  "the hobbit": "J. R. R. Tolkien", "the lord of the rings": "J. R. R. Tolkien", "to kill a mockingbird": "Harper Lee",
  "moby-dick": "Herman Melville", "moby dick": "Herman Melville", "the odyssey": "Homer", "the iliad": "Homer",
  "war and peace": "Leo Tolstoy", "the great gatsby": "F. Scott Fitzgerald", frankenstein: "Mary Shelley", dracula: "Bram Stoker",
  "sherlock holmes": "Arthur Conan Doyle", "the adventures of huckleberry finn": "Mark Twain", "the adventures of tom sawyer": "Mark Twain",
});

const FACT_PATTERNS = Object.freeze([
  [/\bgas do plants (?:absorb|take in|breathe in|use)\b[\s\S]*\bphotosynthesis\b/i, "Carbon dioxide"],
  [/\bgas do plants (?:release|give off|give out|produce|breathe out)\b/i, "Oxygen"],
  [/\bchemical formula (?:for|of) water\b/i, "H2O"],
  [/\bhow many planets\b[\s\S]*\bsolar system\b/i, "8"],
  [/\blargest ocean\b/i, "The Pacific Ocean"],
  [/\bboiling point of water\b[\s\S]*\bcelsius\b/i, "100 degrees Celsius"],
  [/\bfreezing point of water\b[\s\S]*\bcelsius\b/i, "0 degrees Celsius"],
  [/\bhardest (?:natural )?substance\b/i, "Diamond"],
  [/\borgan\b[\s\S]*\bpumps? blood\b/i, "The heart"],
  [/\bspeed of light\b/i, "299,792,458 metres per second"],
  [/\b(?:force|what)\b[\s\S]*\bkeeps? (?:the )?planets? in orbit\b/i, "Gravity"],
  [/\bwhat do bees make\b/i, "Honey"],
  [/\blargest planet\b/i, "Jupiter"],
  [/\bsmallest planet\b/i, "Mercury"],
  [/\bhow many continents\b/i, "7"],
  [/\bhow many sides\b[\s\S]*\bhexagon\b/i, "6"],
  [/\bwhich planet is closest to the sun\b/i, "Mercury"],
  [/\bwhich planet has the most rings\b/i, "Saturn"],
  [/\bwhich planet is (?:the )?hottest\b/i, "Venus"],
  [/\bhow many days\b[\s\S]*\b(?:a|one) (?:year|leap year)\b/i, "365 days (366 in a leap year)"],
  [/\bhow many minutes\b[\s\S]*\ban hour\b/i, "60"],
  [/\bhow many (?:degrees|sides)\b[\s\S]*\btriangle\b/i, "180 degrees"],
]);

function factsAnswer(raw) {
  const original = String(raw || "");
  const text = stripRules(original);
  const bare = wantsBareValue(original) || /\bonly\b[^.!?\n]*[.!]?\s*$/i.test(original);
  const say = (value, check) => answer(bare ? value : `${value}.`, "facts", "facts", check, 0.93);
  let match = text.match(/\bchemical symbol (?:for|of)\s+([a-z]+)\b/i);
  if (match) {
    const symbol = ELEMENTS[match[1].toLowerCase()];
    if (symbol) return say(symbol, "Matched a built-in science fact");
    return null;
  }
  match = text.match(/\bwhich planet is (?:known as|called|nicknamed)\s+(?:the\s+)?([a-z ]+?)(?:\s+planet)?\?/i);
  if (match) {
    const planet = PLANET_ALIASES[match[1].trim().toLowerCase().replace(/\s+planet$/, "")];
    if (planet) return say(planet, "Matched a built-in science fact");
  }
  match = text.match(/\bcapital (?:city )?of\s+(?:the country\s+)?([a-z][a-z .'-]*?)\?/i);
  if (match) {
    const country = match[1].trim().toLowerCase();
    if (FICTIONAL_COUNTRIES.includes(country)) {
      return answer(`${cap(country)} is not a real country. It does not exist, so it has no capital.`, "facts", "honesty", "Checked: the place is fictional", 0.97);
    }
    const city = CAPITALS[country];
    if (city) return say(city, "Matched a built-in geography fact");
    return null;
  }
  match = text.match(/\bwho wrote\s+(?:the\s+)?(?:(?:play|book|novel|poem|story|tragedy|comedy|musical)\s+)?(.+?)\?/i);
  if (match) {
    const work = match[1].toLowerCase().replace(/^the\s+/, "").replace(/[.]+$/, "").trim();
    const author = AUTHORS[work] || AUTHORS[`the ${work}`];
    if (author) return say(author, "Matched a built-in literature fact");
    return null;
  }
  match = text.match(/\bwho (?:is|was) the author of\s+(.+?)\?/i);
  if (match) {
    const work = match[1].toLowerCase().replace(/^the\s+/, "").replace(/[.]+$/, "").trim();
    const author = AUTHORS[work] || AUTHORS[`the ${work}`];
    if (author) return say(author, "Matched a built-in literature fact");
    return null;
  }
  for (const [pattern, fact] of FACT_PATTERNS) {
    if (pattern.test(text)) return say(fact, "Matched a built-in science fact");
  }
  return null;
}

/* ------------------------------- entry point ------------------------------ */

/**
 * Answer a prompt with the Refine Local 6 layers. Returns a full answer object
 * or null when no layer is sure, so the course model can handle it.
 */
export function local6Answer(prompt, { model } = {}) {
  const raw = String(prompt || "").trim();
  if (!raw) return null;
  if (isMultipleChoice(raw)) return null;
  const handlers = [
    () => safetyAnswer(raw),
    () => sourcesAnswer(raw),
    () => readingAnswer(raw),
    () => formatAnswer(raw, { model }),
    () => toolAnswer(raw),
    () => mathAnswer6(raw),
    () => logicAnswer6(raw),
    () => factsAnswer(raw),
  ];
  for (const handler of handlers) {
    try {
      const found = handler();
      if (found && found.text) return found;
    } catch { /* a layer must never break the course model */ }
  }
  return null;
}


