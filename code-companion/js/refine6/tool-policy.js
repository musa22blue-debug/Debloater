// Refine AI 6 — per-turn tool selection.
// Tool schemas make small local models slower and more talkative when the
// question does not need a tool. This module decides which of the user's
// enabled tools are offered for one message. It is deterministic and pure.

import { needsWebResearch } from "./router.js";

const EXPLICIT_USE = /\b(?:use|using|call|calling|run|running)\s+(?:the\s+)?(calculator|datetime|data_query|python|kb_search|memory_search|web_search|web_fetch)(?:\s+tool)?\b/gi;
const NAMED_TOOL = /\b(calculator|datetime|data_query|python|kb_search|memory_search|web_search|web_fetch)\s+tool\b/gi;

// Arithmetic stated with numbers and operators.
const ARITHMETIC_DIRECT = [
  /\d\s*(?:\*\*|[+\-*×÷])\s*[\d(]/, // 17 * 23, 2**3, 3x + 7
  /\d\s*\/\s*\d/, // 12 / 4 (but not 7 // 2)
  /\d+(?:\.\d+)?\s*%\s*(?:of|off)\b/i, // 15% of 240, 25% off 80
  /\b(?:discount(?:ed)?|reduc(?:ed|tion)|increas(?:ed|e)|markdown|markup)\s+(?:by|of)\s+\d+(?:\.\d+)?\s*(?:%|percent\b)/i,
];
// Arithmetic words need a number in the message too, so "explain how to
// calculate a percentage" stays plain chat. Code-writing asks skip the
// calculator unless the user names it.
const ARITHMETIC_WORDS = [
  /\b(?:sqrt|square root|calculate|compute|evaluate|solve|to the power of|divided by|multiplied by)\b/i,
  /\b(?:sum|average|mean|product) of\s+\d/i,
  /\b(?:area|volume|perimeter|circumference) of\b/i,
  /\b\d+(?:\.\d+)?\s*(?:percent|per cent)\s+of\b/i,
];
// Multi-step money word problems where a comparison or saving must be worked
// out from several numbers, for example a monthly plan compared with a yearly
// plan. A reasoning puzzle such as the bat-and-ball problem has money words but
// no currency amount paired with a saving or per-period comparison, so it stays
// a pure reasoning task with no calculator.
const MONEY_AMOUNT = /(?:[$€£¥]|\b(?:dollars?|euros?|pounds?|usd|eur|gbp)\b)/i;
const MONEY_COMPARE = /\b(?:sav(?:e|es|ed|ing|ings)|cheaper|difference|compared|instead|per\s+(?:day|week|month|year|hour|item|person)|annual|yearly|monthly|weekly|daily)\b/i;
// Day-of-week arithmetic from a named weekday, for example "If today is
// Wednesday, what day is it 10 days from today?". The datetime tool has a
// weekday action that counts modulo 7.
// It must also ask for a day or date, so "Meet me on Monday, it has been 3 days" stays chat.
const WEEKDAY_SHIFT = /^(?=[\s\S]*\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b)(?=[\s\S]*\b\d+\s*(?:days?|weeks?)\b)(?=[\s\S]*(?:\b(?:what|which)\s+(?:day|weekday|date)\b|\bday\s+of\s+the\s+week\b))/i;
// Rate, speed and unit-price word problems that state a quantity per unit (or a
// speed) and ask for a total, for example "60 km/h for 3 hours, how far?" or
// "2 eggs per cake, how many eggs for 7 cakes?". Classic reasoning puzzles
// (bat-and-ball, sheep), worker "at the same rate" puzzles and code asks have no
// per-unit amount with a total question, so they stay plain chat.
const RATE_WORD_PROBLEM = [
  /\b\d+(?:\.\d+)?\s*(?:km\/h|mph|m\/s|kmh|kph|kilometres? per hour|kilometers? per hour|miles? per hour|metres? per second|meters? per second)\b[^?.]*\b(?:for|in)\s+\d+(?:\.\d+)?\s*(?:hours?|minutes?|seconds?|h|min|s)\b/i,
  /\b\d+(?:\.\d+)?\s+\w+\s+per\s+\w+[\s\S]{0,80}\bhow (?:many|much|far|long)\b/i,
];
const QUESTION_TOTAL = /\bhow (?:many|much|far|long)\b/i;
const CODE_TASK = /\b(?:write|create|implement|debug|fix|refactor|code|script|function|program|class)\b/i;
const DATETIME = [
  /\b\d{4}-\d{2}-\d{2}\b/,
  /\b(?:today'?s|current) (?:date|day)\b/i,
  /\bwhat(?:'s| is) the current time\b(?!\s+(?:complexity|zone|limit|out))/i,
  /\b(?:what(?:'s| is) the date|what date is it|what day is it|what time is it)\s*[?.!]*$/i,
  /\bwhat(?:'s| is) the date today\b/i,
  /\bwhat day is today\b/i,
  /\b(?:tell|give|show) me the (?:current |today'?s )?(?:date|time)\b/i,
  /\bhow many (?:whole )?days (?:between|from|until|since)\b/i,
  /\bdays? (?:between|until|since)\b/i,
  /\badd \d+ (?:days?|weeks?|months?) to\b/i,
  WEEKDAY_SHIFT,
];
const DATA_QUERY = [
  /\b(?:csv|tsv)\b/i,
  /```(?:json|csv|tsv)?\s*[[{]/i,
  /(?:^|\n)\s*[[{]\s*["']?[A-Za-z_][\w -]*["']?\s*:/,
];
const KB_SEARCH = /\b(?:knowledge base|my (?:notes|documents?|docs|files?|library)|search (?:my|the) (?:notes|documents?|docs|files?|library)|according to my (?:notes|documents?|docs)|from my (?:notes|documents?|docs))\b/i;
const MEMORY_SEARCH = /\b(?:what do you (?:remember|know about me|recall)|do you remember|saved memor(?:y|ies)|my (?:memory|memories about me)|remember about me)\b/i;
const PYTHON_TASK = /\b(?:run|execute) (?:this|the|my) (?:python |)code\b/i;
const WEB_FETCH = /https?:\/\/[^\s]+/i;

function explicitTools(text) {
  const found = new Set();
  for (const pattern of [EXPLICIT_USE, NAMED_TOOL]) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(text))) found.add(match[1].toLowerCase());
  }
  return found;
}

/**
 * Pick the tools to offer for one user message.
 *
 * Only tools the user enabled are returned, in the order they were enabled.
 * A tool is offered when the message names it ("use the calculator tool"),
 * or when the message clearly needs that kind of tool. Ordinary chat gets no
 * tools, which keeps the reply short, fast and free of tool narration.
 */
export function selectTools(prompt, enabledTools = [], { hasDocuments = true } = {}) {
  const enabled = (Array.isArray(enabledTools) ? enabledTools : [])
    .filter((name) => typeof name === "string" && name);
  if (!enabled.length) return [];
  const text = String(prompt || "");
  if (!text.trim()) return [];
  const lower = text.toLowerCase();
  const named = explicitTools(text);
  // Dates contain hyphens between digits; mask them before arithmetic checks.
  const noDates = text.replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ");
  const codeTask = CODE_TASK.test(lower);
  const hasDigits = /\d/.test(noDates);
  const wants = {
    calculator: !codeTask && (ARITHMETIC_DIRECT.some((pattern) => pattern.test(noDates))
      || (hasDigits && ARITHMETIC_WORDS.some((pattern) => pattern.test(noDates)))
      || (hasDigits && MONEY_AMOUNT.test(noDates) && MONEY_COMPARE.test(noDates))
      || (hasDigits && QUESTION_TOTAL.test(noDates) && RATE_WORD_PROBLEM.some((pattern) => pattern.test(noDates)))),
    datetime: DATETIME.some((pattern) => pattern.test(text)),
    data_query: DATA_QUERY.some((pattern) => pattern.test(text)),
    kb_search: hasDocuments !== false && KB_SEARCH.test(lower),
    memory_search: MEMORY_SEARCH.test(lower),
    web_search: needsWebResearch(text),
    web_fetch: WEB_FETCH.test(text),
    python: PYTHON_TASK.test(text),
  };
  const picked = [];
  for (const name of enabled) {
    if (picked.includes(name)) continue;
    if (named.has(name) || wants[name] === true) picked.push(name);
  }
  return picked;
}
