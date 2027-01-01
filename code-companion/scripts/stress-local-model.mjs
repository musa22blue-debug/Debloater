// Stress and soak check. It builds Refine Local 3, sends a large mix of real,
// typo, mixed, malformed and outside prompts, then opens the real UI in
// headless Edge or Chrome to check main routes, overflow, console errors and
// Refine answers. No outside network. $0.
import { runUiStress } from "./stress-ui.mjs";
import { LESSONS } from "../js/data/lessons/index.js";
import { GODOT_LESSONS } from "../js/data/godot.js";
import { HOMEWORK } from "../js/data/homework.js";
import { OFFLINE_COMMON } from "../js/data/offline-common.js";
import { OFFLINE_WORDS } from "../js/data/offline-words.js";
import { LOCAL_MODEL, buildLocalModel, localModelAnswer, runLocalModelCases } from "../js/refine-local.js";
import { analyzeCode, condenseHistory, estimateTokens, searchLibrary } from "../js/refine-core.js";

const failures = [];
let checks = 0;
const fail = (message) => { if (failures.length < 30) failures.push(message); };
const expect = (ok, message) => { checks += 1; if (!ok) fail(message); };

// A small deterministic generator keeps every run identical.
function randomSource(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
const random = randomSource(20261215);
const pick = (items) => items[Math.floor(random() * items.length)];
const article = (word) => (/^[aeiou]/i.test(word) ? "an" : "a");

const started = performance.now();
const model = buildLocalModel({
  lessons: LESSONS,
  godotLessons: GODOT_LESSONS,
  homework: HOMEWORK,
  offlineWords: OFFLINE_WORDS,
  offlineCommon: OFFLINE_COMMON,
});
const buildMs = Math.round(performance.now() - started);
const bare = buildLocalModel({ lessons: LESSONS, godotLessons: GODOT_LESSONS, homework: HOMEWORK });
const modes = new Set(["definition", "compare", "howto", "example", "homework", "lesson", "mixed", "error", "guide", "offline", "quiz", "topic", "trace", "math", "logic", "plan", "clarify", "choice", "page", "repeat"]);

console.log(`${LOCAL_MODEL.name} · stress check`);
console.log(`build: ${buildMs} ms · ${model.stats.passages} passages · ${model.stats.concepts} concepts (${model.stats.extraConcepts} extra) · ${model.stats.offlineWords} offline words`);
expect(buildMs < 2000, `build took ${buildMs} ms`);
expect(model.stats.extraConcepts >= 20, "extra concepts are indexed");
expect(model.passages.every((passage) => Number.isInteger(passage.order)), "passages carry a stable order");
expect(bare.offlineWords === null, "the bare model builds without the word bank");

// The independent 99-case guard must stay perfect under the same build.
const evaluation = runLocalModelCases(model);
expect(evaluation.passed === evaluation.total, `evaluation ${evaluation.passed}/${evaluation.total}`);
expect(localModelAnswer(bare, "What is a list?").kind === "definition", "bare model still answers course questions");

// Build a varied prompt set from real course content.
const allLessons = [...LESSONS, ...GODOT_LESSONS];
const promptSet = new Set();
for (const lesson of allLessons) {
  const short = String(lesson.title).split(":")[0].trim();
  promptSet.add(`What is ${short}?`);
  promptSet.add(`Explain ${short}`);
  promptSet.add(`How do I learn ${short}?`);
}
const terms = [...new Set(allLessons.flatMap((lesson) => (lesson.terms || []).map((term) => term.term)))].filter((term) => /^[a-z][a-z0-9 +#.=/-]{2,32}$/i.test(term));
for (let index = 0; index < Math.min(140, terms.length); index += 1) {
  const term = terms[Math.floor(random() * terms.length)];
  promptSet.add(`What is ${article(term)} ${term}?`);
  promptSet.add(`Explain ${term}.`);
}

// Typos: swap, drop or double one letter in a real course term.
const simpleTerms = terms.filter((term) => /^[a-z]{5,18}$/i.test(term));
for (let index = 0; index < 70; index += 1) {
  const word = pick(simpleTerms);
  const at = 1 + Math.floor(random() * (word.length - 2));
  const kind = Math.floor(random() * 3);
  const typo = kind === 0
    ? `${word.slice(0, at)}${word[at + 1]}${word[at]}${word.slice(at + 2)}`
    : kind === 1
      ? `${word.slice(0, at)}${word.slice(at + 1)}`
      : `${word.slice(0, at)}${word[at]}${word.slice(at)}`;
  if (typo !== word && typo.length >= 4) {
    promptSet.add(`What is ${article(typo)} ${typo}?`);
  }
}

const mixedParts = [
  "What is a list", "how do I sort a list", "What is a tuple", "how do I reverse a list",
  "What is a dictionary", "how do I remove duplicates", "What is a generator", "how do I read a CSV file",
  "What is a set", "how do I join two strings", "What is a function", "how do I handle errors",
  "What is a closure", "how do I merge two dictionaries", "What is a class", "how do I swap two variables",
];
for (let index = 0; index < 80; index += 1) {
  const first = pick(mixedParts);
  let second = pick(mixedParts);
  if (second === first) second = pick(mixedParts);
  promptSet.add(`${first} and ${second.toLowerCase()}?`);
}

for (const prompt of [
  "What is a decorator?", "How do I use a decorator?", "What is a generator?", "Explain recursion simply",
  "What is a closure?", "What is a race condition?", "What is a shallow copy?", "What is a deep copy?",
  "How do I export a Godot game?", "What is Big O notation?", "What is a linter?", "What is a regex?",
  "What is async?", "What is an API?", "What is a thread?", "What is refactoring?", "What is duck typing?",
  "How do I check if a string is a palindrome?", "How do I merge two dictionaries?",
  "How do I flatten a nested list?", "How do I count words in a file?", "How do I sort a dictionary by value?",
  "How do I handle a missing file?", "I do not understand loops", "I don't understand list comprehensions",
  "Why do I get a NameError: name 'score' is not defined?", "ModuleNotFoundError: No module named requests",
  "What does IndentationError mean?", "My Godot code says Invalid get index 'name' on base 'null instance'",
  "What is the difference between deep copy and shallow copy?",
  "What is the difference between a thread and async?",
  "What is the difference between a race condition and a thread?",
  "What is the difference between a thread and a list?",
  "What is a generator in Godot?", "How do I use a closure in Godot?",
  "How do I export a build in Python?", "How do I export a Godot scene?", "Why is Export greyed out in Godot?",
  "How do I sort dictionaries by value?", "How do I sort a list of dictionaries by value?", "Explain flatten in Python",
]) promptSet.add(prompt);

for (const prompt of [
  "quantum chromodynamics", "How do I fly a helicopter", "What is the capital of France?", "Give me a pizza recipe.",
  "How does machine learning work?", "What is a list in JavaScript?", "What is a syntax error in C++?",
  "Java error: ArrayIndexOutOfBoundsException", "What does the word obfuscate mean?", "Can you explain everything?",
  "What is a quokka?", "How do I make a web app?",
]) promptSet.add(prompt);

// Malformed and hostile shapes. They must never throw or return junk.
const oddPrompts = [
  "", " ", "\n\t", "?", "🙂", "What is a ?", "What is " + "list ".repeat(1000), "<script>alert(1)</script>",
  "'; DROP TABLE lessons; --", "What is `__import__('os')`?", "Explain\n" + "a\n".repeat(200),
  "What is a list?" + " It stores items in order.".repeat(50), "List of lists of lists of lists of lists",
  "How do I " + "really ".repeat(300) + "debug my code?",
];
const stressCount = promptSet.size + oddPrompts.length;

const durations = [];
const answers = new Map();
let answered = 0;
let nulls = 0;
for (const prompt of [...promptSet, ...oddPrompts]) {
  const startedAt = performance.now();
  let answer;
  try {
    answer = localModelAnswer(model, prompt);
  } catch (error) {
    fail(`throw on ${JSON.stringify(prompt.slice(0, 70))}: ${error.message}`);
    continue;
  }
  const ms = performance.now() - startedAt;
  durations.push(ms);
  if (prompt.trim() === "") {
    expect(answer === null, "empty input returns null");
    nulls += 1;
    continue;
  }
  if (!answer) {
    fail(`no answer for ${JSON.stringify(prompt.slice(0, 70))}`);
    continue;
  }
  answered += 1;
  answers.set(prompt, answer);
  const label = JSON.stringify(prompt.slice(0, 50));
  if (!modes.has(answer.mode)) fail(`unknown mode ${answer.mode} for ${label}`);
  if (typeof answer.text !== "string" || answer.text.trim().length < 8) fail(`short or missing text for ${label}`);
  if (answer.text.length > 16000) fail(`answer too long (${answer.text.length}) for ${label}`);
  if (answer.text.includes("[object Object]")) fail(`bad serialisation for ${label}`);
  if (!Array.isArray(answer.links)) fail(`links is not an array for ${label}`);
  for (const link of answer.links || []) {
    if (!link || typeof link.label !== "string" || typeof link.href !== "string" || !/^(#\/|https?:\/\/)/.test(link.href)) {
      fail(`bad link ${JSON.stringify(link)} for ${label}`);
    }
  }
  if (!Array.isArray(answer.sources)) fail(`sources is not an array for ${label}`);
  if ((answer.sources || []).some((source) => typeof source !== "string")) fail(`bad source entry for ${label}`);
  if (answer.topic?.lesson && (!answer.topic.lesson.id || !answer.topic.lesson.title)) fail(`empty topic lesson for ${label}`);
  for (const link of answer.links || []) {
    if (!link.href || link.href === "#" || !link.label || link.label.trim().length <= 5) fail(`empty link for ${label}`);
  }
}

// Repeat the first 60 prompts: answers must be identical.
for (const prompt of [...promptSet].slice(0, 60)) {
  const once = answers.get(prompt);
  const twice = localModelAnswer(model, prompt);
  if (JSON.stringify(once) !== JSON.stringify(twice)) fail(`nondeterministic answer for ${JSON.stringify(prompt.slice(0, 60))}`);
}

// Spot-check the new knowledge, recipes and guards.
const knowledge = [
  ["What is a decorator?", "decorator"], ["What is a generator?", "generator"], ["What is a closure?", "closure"],
  ["What is a race condition?", "race condition"], ["What is a shallow copy?", "shallow copy"], ["What is a deep copy?", "deep copy"],
  ["What is Big O?", "O(1)"], ["What is pip?", "pip"], ["What is a linter?", "linter"], ["What is a regex?", "regular expression"],
  ["What is async?", "await"], ["What is a thread?", "thread"], ["What is an API?", "API"], ["What is refactoring?", "structure"],
  ["What is a call stack?", "call stack"], ["What is duck typing?", "Duck typing"], ["What is a unit test?", "unit test"],
  ["What is recursion?", "Recursion"], ["What is hashable?", "hashable"], ["What is a package?", "package"],
  ["What is yield?", "yield"],
];
for (const [prompt, wanted] of knowledge) {
  const answer = answers.get(prompt) || localModelAnswer(model, prompt);
  expect(answer?.kind === "concept" && answer.text.includes(wanted), `knowledge: ${prompt}`);
  expect(answer?.text.includes("Extra Python concept"), `extra label: ${prompt}`);
}
const recipes = [
  ["How do I check if a string is a palindrome?", "is_palindrome"],
  ["How do I swap two variables?", "a, b = b, a"],
  ["How do I merge two dictionaries?", "defaults | overrides"],
  ["How do I flatten a nested list?", "def flatten"],
  ["How do I count words in a file?", "Counter(words)"],
  ["How do I sort a dictionary by value?", "scores.items()"],
  ["How do I reverse a string?", "text[::-1]"],
  ["How do I find the average of a list?", "sum(scores)"],
  ["How do I check if a number is even or odd?", "number % 2"],
  ["How do I handle a missing file?", "FileNotFoundError"],
  ["How do I sort dictionaries by value?", "scores.items()"],
  ["How do I sort a list of dictionaries by value?", "key=lambda row: row[\"score\"]"],
  ["Explain flatten in Python", "def flatten"],
];
for (const [prompt, wanted] of recipes) {
  const answer = localModelAnswer(model, prompt);
  expect(answer?.mode === "howto" && answer.text.includes(wanted) && answer.text.includes("```python"), `recipe: ${prompt}`);
  expect(answer?.links?.length >= 1, `recipe link: ${prompt}`);
}
const godotExport = localModelAnswer(model, "How do I export a Godot game?");
expect(godotExport?.mode === "howto" && /export templates/i.test(godotExport.text) && godotExport.links.some((link) => link.href === "#/lesson/G14"), "Godot export answer");
expect(localModelAnswer(model, "What is @export in Godot?")?.text.includes("@export"), "@export stays a variable keyword");
expect(localModelAnswer(model, "I do not understand loops")?.links?.[0]?.href === "#/lesson/L14", "confusion wording reaches loops");
expect(localModelAnswer(model, "What is a race condition?")?.text.includes("timing"), "race condition is not a plain condition");
expect(localModelAnswer(model, "What is the difference between deep copy and shallow copy?")?.mode === "compare", "copy comparison works");
const threadAsync = localModelAnswer(model, "What is the difference between a thread and async?");
expect(threadAsync?.mode === "compare" && threadAsync.text.includes("**thread vs async**") && threadAsync.links.length === 0, "lesson-less concepts compare without links");
const raceThread = localModelAnswer(model, "What is the difference between a race condition and a thread?");
expect(raceThread?.mode === "compare" && raceThread.text.includes("**race condition vs thread**") && !/\*\*condition\*\*/i.test(raceThread.text), "phrase match does not add a nested term");
const threadList = localModelAnswer(model, "What is the difference between a thread and a list?");
expect(threadList?.links?.length === 1 && threadList.links[0].href === "#/lesson/L18", "comparison only links real lessons");
expect(localModelAnswer(model, "What is a generator in Godot?")?.mode === "guide", "Python extra concepts stay off the Godot track");
expect(localModelAnswer(model, "How do I export a build in Python?")?.links?.every((link) => link.href !== "#/lesson/G14"), "Python build is not a Godot export");
expect(localModelAnswer(model, "How do I export a Godot scene?")?.links?.some((link) => link.href === "#/lesson/G14"), "Godot scene export reaches G14");
expect(localModelAnswer(model, "Why is Export greyed out in Godot?")?.links?.some((link) => link.href === "#/lesson/G14"), "greyed export reaches G14");
expect(localModelAnswer(model, "What is a list in Java?")?.mode === "guide", "outside languages stay guides");

// Stress the pure helpers as well.
for (let index = 0; index < 300; index += 1) {
  const query = `${pick(terms)} ${pick(terms)}`;
  const found = searchLibrary(query, 4);
  if (!Array.isArray(found) || found.length > 4) fail(`search result shape for ${JSON.stringify(query)}`);
}
for (let turns = 1; turns <= 120; turns += 7) {
  const history = Array.from({ length: turns }, (_, index) => ({
    role: index % 2 ? "assistant" : "user",
    content: `detail ${index} `.repeat(12),
  }));
  for (const budget of [60, 180, 260]) {
    const packed = condenseHistory(history, budget);
    const used = packed.messages.reduce((sum, item) => sum + estimateTokens(item.content), 0);
    if (packed.messages.length > 4 || used > budget) fail(`history budget ${budget} used ${used}`);
  }
}
const largeCode = [
  "def total(items=[]):",
  "    if items == None:",
  "        return 0",
  "    for index in range(len(items)):",
  "        try:",
  "            print(items[index])",
  "        except:",
  "            pass",
  "    return sum(items)",
].join("\n");
const review = analyzeCode(largeCode);
expect(review.findings.length >= 4, `code review findings: ${review.findings.length}`);
expect(review.findings.some((line) => /default value/i.test(line)), "shared default detected");
expect(review.findings.some((line) => /is None/i.test(line)), "None comparison detected");
expect(review.findings.some((line) => /bare except/i.test(line)), "bare except detected");
expect(review.findings.some((line) => /enumerate/.test(line)), "range(len()) hint detected");
expect(!review.findings.some((line) => /block above/.test(line)), "try/except does not get a false colon warning");
expect(analyzeCode("for n in range(3):\n    print(n)\n").findings.length === 0, "clean loop has no findings");
expect(analyzeCode("try:\n    value = int(text)\nexcept ValueError:\n    value = 0\n").findings.length === 0, "clean try/except has no findings");
expect(analyzeCode("value = 'a is 1'\nif value is 'a':\n    print(value)\n").findings.some((line) => /same object/.test(line)), "is with a string literal is flagged");
expect(analyzeCode('print("this is 1 test")\nprint("x == None")\nprint("range(len(x))")\n').findings.length === 0, "strings do not trigger code findings");
expect(analyzeCode("else:\n    print(1)\n").findings.some((line) => /no matching block/.test(line)), "a bare else is flagged");

const sorted = [...durations].sort((a, b) => a - b);
const average = durations.reduce((sum, value) => sum + value, 0) / Math.max(1, durations.length);
const p95 = sorted[Math.floor(sorted.length * 0.95)] || 0;
const max = sorted.at(-1) || 0;
const totalMs = durations.reduce((sum, value) => sum + value, 0);
expect(average < 20, `average answer time ${average.toFixed(2)} ms is over 20 ms`);
expect(totalMs < 12000, `total answer time ${Math.round(totalMs)} ms is over 12 s`);

// Browser check: main routes, the Refine panel, console errors and overflow.
let ui = { skipped: true, reason: "browser check did not finish" };
try {
  ui = await runUiStress({ expect });
} catch (error) {
  ui = { skipped: true, reason: "browser check failed" };
  expect(false, `UI stress failed: ${error.message}`);
}

console.log(`prompts: ${stressCount} · answered: ${answered} · empty: ${nulls}`);
console.log(`latency: avg ${average.toFixed(2)} ms · p95 ${p95.toFixed(2)} ms · max ${max.toFixed(2)} ms · total ${Math.round(totalMs)} ms`);
if (ui.skipped) console.log(`ui: failed (${ui.reason})`);
else console.log(`ui (${ui.browser}): ${ui.routes} route loads · ${ui.prompts} Refine prompts · ${ui.consoleErrors} console errors · ${ui.overflowIssues} overflow issues`);
console.log(`evaluation: ${evaluation.passed}/${evaluation.total} · checks: ${checks} · failures: ${failures.length}`);
console.log("cost: $0 · API network requests: 0");
if (failures.length) {
  console.error("\nFailures:");
  for (const message of failures) console.error(`  - ${message}`);
  process.exitCode = 1;
}
