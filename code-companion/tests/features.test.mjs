import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { LESSONS } from "../js/data/lessons/index.js";
import { GODOT_LESSONS } from "../js/data/godot.js";
import { buildFillGaps, buildOrderPuzzles } from "../js/lesson-games.js";
import { checkExplanation, reviewCard, coachReport, ensureAllCards, cardFor, dueCards, revisionSummary } from "../js/revision.js";
import { s, save, journeyFor, setJourneyPractice } from "../js/state.js";
import { traceCode, solveMathWordProblem, solveLogic, selfCheck, planTask } from "../js/refine-reasoning.js";
import { rememberFromTurn, allMemories, retrieveMemories, forgetMemory, clearLongMemory } from "../js/refine-memory.js";
import { LESSON_GUIDES, guideFor } from "../js/data/lesson-guides.js";
import { explainPythonError, codeParts, buildCodeMap, buildGuideSteps, buildProgressiveHints, stripMd, workedSolution } from "../js/lesson-help.js";
import { lessonSignals, masterySummary, MASTERY_STEPS } from "../js/mastery.js";
import { lessonCardHtml } from "../js/lesson-card.js";

// Minimal browser globals for the state/revision modules in Node.
const store = new Map();
globalThis.localStorage = {
  get length() { return store.size; },
  key(index) { return [...store.keys()][index] ?? null; },
  getItem(key) { return store.has(key) ? store.get(key) : null; },
  setItem(key, value) { store.set(String(key), String(value)); },
  removeItem(key) { store.delete(key); },
  clear() { store.clear(); },
};
globalThis.document = {
  dispatchEvent() {},
  addEventListener() {},
  querySelector() { return null; },
  getElementById() { return null; },
};

const ALL = [...LESSONS, ...GODOT_LESSONS];

test("Godot practice journey sync helper updates only known lessons", () => {
  const before = s.journey;
  s.journey = {};
  const done = setJourneyPractice("G20", true);
  assert.equal(done.practice, true);
  assert.equal(journeyFor("G20").practice, true);
  assert.equal(s.journey.G20.practice, true);
  save(true);
  const saved = JSON.parse(localStorage.getItem("code-companion.v1") || "{}");
  assert.equal(saved.journey.G20.practice, true, "practice state is persisted");
  setJourneyPractice("G20", false);
  assert.equal(journeyFor("G20").practice, false);
  const unknown = setJourneyPractice("NOPE", true);
  assert.ok(!unknown || unknown.practice !== true, "unknown lesson id is ignored");
  s.journey = before;
});

test("Godot practice, lesson, video panel and home copy stay wired", () => {
  const practice = readFileSync(new URL("../js/views/godot-practice.js", import.meta.url), "utf8");
  assert.ok(practice.includes("setJourneyPractice"));
  assert.match(practice, /setJourneyPractice\(lesson\.id, done === checks\.length\)/);
  assert.ok(practice.includes("gd-practice-sync"));
  const lesson = readFileSync(new URL("../js/views/lesson.js", import.meta.url), "utf8");
  assert.ok(lesson.includes('addEventListener("gd-practice-sync"'));
  const panel = readFileSync(new URL("../js/godot-video-panel.js", import.meta.url), "utf8");
  assert.ok(panel.includes("picks.slice(1)"));
  assert.ok(panel.includes("More picks for this lesson"));
  const home = readFileSync(new URL("../js/views/godot.js", import.meta.url), "utf8");
  assert.ok(!home.includes("Full courses are also listed inside the lesson player"));
  assert.ok(home.includes("lists any extra picks under it"));
  assert.ok(!/\bverified picks\b/.test(home), "home does not label every extra pick verified");
});

test("every lesson has at least three fill gaps and one order puzzle", () => {
  for (const lesson of ALL) {
    assert.ok(buildFillGaps(lesson).length >= 3, `${lesson.id} fill gaps`);
    assert.ok(buildOrderPuzzles(lesson).length >= 1, `${lesson.id} order puzzle`);
  }
});

test("order puzzles have no duplicate lines and no comments except the comments lesson", () => {
  for (const lesson of ALL) {
    for (const puzzle of buildOrderPuzzles(lesson)) {
      const lines = puzzle.lines.map((line) => line.trim());
      assert.equal(new Set(lines).size, lines.length, `${lesson.id} duplicate lines`);
      if (lesson.id !== "L04") {
        assert.ok(!lines.some((line) => line.startsWith("#") || line.startsWith("//")), `${lesson.id} comment line`);
      }
    }
  }
});

test("explanation check rejects 'I do not know' and repeated-term spam", () => {
  const lesson = ALL.find((item) => item.id === "L18");
  const unsure = checkExplanation(lesson, "I do not know what a list is but list list list list list list list list list list");
  assert.ok(unsure.score <= 25, `unsure score ${unsure.score}`);
  assert.equal(unsure.ok, false);
  const spam = checkExplanation(lesson, "list list list list list list list list list list list list");
  assert.ok(spam.score <= 25, `spam score ${spam.score}`);
  const good = checkExplanation(lesson, "A list stores many values in order. You can read an item by index, slice a sublist, and loop over the items with a for loop.");
  assert.ok(good.score >= 60, `good score ${good.score}`);
});

test("flashcards schedule with SM-2-lite and coach can skip recording", () => {
  s.revision = { cards: {}, attempts: {}, sessions: [], lastCoach: null, explanations: {} };
  ensureAllCards();
  const cards = Object.values(s.revision.cards);
  assert.ok(cards.length > 100);
  const card = cards[0];
  const again = reviewCard(card.id, "again");
  assert.equal(again.interval, 0);
  assert.equal(again.reps, 1);
  assert.equal(again.lapses, 1);
  const good = reviewCard(card.id, "good");
  assert.equal(good.interval, 3);
  assert.equal(good.reps, 2);
  const before = JSON.stringify(s.revision.attempts);
  const report = coachReport({ lessonId: "L18", correct: 1, total: 2, wrong: [0], source: "drill", record: false });
  assert.equal(report.pct, 50);
  assert.equal(JSON.stringify(s.revision.attempts), before);
  const recorded = coachReport({ lessonId: "L18", correct: 2, total: 2, wrong: [], source: "lesson" });
  assert.equal(recorded.pct, 100);
  assert.equal(s.revision.attempts.L18.attempts, 1);
  assert.ok(revisionSummary().curve.length >= 8);
  assert.ok(dueCards().length >= 0);
  assert.ok(cardFor(card.id));
});

test("long-term memory dedupes, retrieves and forgets", () => {
  clearLongMemory();
  rememberFromTurn({ prompt: "My name is Mia and I prefer short answers with examples.", answer: "Noted." });
  rememberFromTurn({ prompt: "I am learning Python loops and I use VS Code on Windows.", answer: "Good." });
  rememberFromTurn({ prompt: "My name is Mia and I prefer short answers with examples.", answer: "Noted." });
  const all = allMemories();
  assert.ok(all.length >= 2);
  assert.equal(all.filter((item) => /prefer short answers/i.test(item.text)).length, 1);
  const found = retrieveMemories("what do I prefer for answers", 3);
  assert.ok(found.some((item) => /prefer short answers/i.test(item.text)));
  assert.equal(forgetMemory(all[0].id), true);
  assert.equal(allMemories().length, all.length - 1);
  clearLongMemory();
});

test("reasoning layer traces code, solves maths and logic, and stays honest in self-check", () => {
  const trace = traceCode("x = 5\nprint(x * 2)");
  assert.equal(trace.ok, true);
  assert.equal(trace.output, "10");
  const math = solveMathWordProblem("What is 15% of 240?");
  assert.match(math.text, /\b36\b/);
  const logic = solveLogic("All birds have wings. Robin is a bird. Does Robin have wings?");
  assert.match(logic.text, /Yes/i);
  const plan = planTask("How do I build a small todo app in Python? Give me a step-by-step plan.");
  assert.match(plan.text, /1\./);
  assert.match(plan.text, /todo/i);
  const linked = selfCheck("What is a list?", { text: "A list stores items.", mode: "definition", links: [{ href: "#/lesson/L18" }] });
  assert.equal(linked.verified, false);
  assert.equal(linked.label, "medium");
  const checked = selfCheck("x", { text: "ok" }, { verified: true, confidence: 0.95, check: "Checked" });
  assert.equal(checked.verified, true);
  assert.equal(checked.label, "high");
});

function resetLearning() {
  s.completed = {};
  s.quiz = {};
  s.journey = {};
  s.practice = {};
  s.notes = {};
  s.bookmarks = [];
  s.explanation = {};
  s.revision = { cards: {}, attempts: {}, sessions: [], lastCoach: null, explanations: {} };
}

test("every lesson has a plain-language guide: why, real work and remember", () => {
  assert.equal(Object.keys(LESSON_GUIDES).length, ALL.length);
  for (const lesson of ALL) {
    const guide = guideFor(lesson.id);
    assert.ok(guide, `${lesson.id} guide missing`);
    for (const field of ["why", "realWorld", "remember"]) {
      assert.equal(typeof guide[field], "string", `${lesson.id} ${field} type`);
      assert.ok(guide[field].length >= 30, `${lesson.id} ${field} too short`);
      assert.ok(!/[<>]/.test(guide[field]), `${lesson.id} ${field} has raw markup`);
    }
  }
});

test("Python errors explain the type, the line and a concrete fix", () => {
  const trace = "Traceback (most recent call last):\n  File \"<your code>\", line 2, in <module>\nNameError: name 'total' is not defined";
  const info = explainPythonError(trace);
  assert.equal(info.type, "NameError");
  assert.equal(info.line, 2);
  assert.match(info.message, /total/);
  assert.ok(info.what.length > 10 && info.fix.length > 10 && info.tip.length > 10);
  const indent = explainPythonError("  File \"main.py\", line 4\nIndentationError: unexpected indent");
  assert.equal(indent.type, "IndentationError");
  assert.equal(indent.line, 4);
  const zero = explainPythonError("ZeroDivisionError: division by zero");
  assert.equal(zero.type, "ZeroDivisionError");
  assert.equal(zero.line, null);
  const unknown = explainPythonError("SomeNewError: broke");
  assert.equal(unknown.type, "SomeNewError");
  assert.ok(unknown.fix.length > 10);
  assert.equal(explainPythonError("Traceback (most recent call last):\n  all good"), null);
  assert.equal(explainPythonError(""), null);
});

test("code parts mark keywords, names, parameters, calls, variables and text", () => {
  const source = "# add two numbers\ndef add(a, b):\n    total = a + b\n    return total\n\nprint(add(2, 3))";
  const parts = codeParts(source);
  const find = (kind, text) => parts.find((part) => part.kind === kind && part.text === text);
  assert.ok(find("keyword", "def"));
  assert.ok(find("name", "add"));
  assert.ok(find("params", "a, b"));
  assert.ok(find("call", "print"));
  assert.equal(parts.filter((part) => part.kind === "call" && part.text === "add").length, 1);
  assert.ok(find("variable", "total"));
  assert.ok(find("number", "2"));
  assert.ok(find("comment", "# add two numbers"));
  for (const part of parts) {
    assert.ok(part.detail.length > 10, `${part.kind} ${part.text} detail`);
    assert.ok(part.end > part.start && part.end <= source.length);
  }
  const sorted = [...parts].sort((a, b) => a.start - b.start);
  assert.deepEqual(parts.map((p) => p.start), sorted.map((p) => p.start));
  const gd = codeParts("var speed = 200\nfunc _ready():\n    print(speed)", "gdscript");
  assert.ok(gd.some((part) => part.kind === "variable" && part.text === "speed"));
  assert.ok(gd.some((part) => part.kind === "keyword" && part.text === "func"));
  const strings = codeParts('name = "Mia"\nprint(name)');
  assert.ok(strings.some((part) => part.kind === "string" && part.text === '"Mia"'));
  assert.ok(strings.some((part) => part.kind === "variable" && part.text === "name"));
});

test("code map groups parts with counts, examples and a first explanation", () => {
  const map = buildCodeMap('def greet(name):\n    print("Hi " + name)\n\ngreet("Ada")');
  const kinds = map.categories.map((category) => category.kind);
  for (const kind of ["keyword", "name", "params", "call", "string"]) {
    assert.ok(kinds.includes(kind), `category ${kind}`);
  }
  const calls = map.categories.find((category) => category.kind === "call");
  assert.equal(calls.count, 2);
  assert.ok(calls.detail.length > 10);
  assert.ok(calls.examples.includes("print") && calls.examples.includes("greet"));
  assert.ok(map.categories.every((category) => !kinds.includes("number") || category.kind !== "number" || category.count >= 1));
});

test("guide steps target real page elements and annotate code tokens", () => {
  const l01 = ALL.find((lesson) => lesson.id === "L01");
  const steps = buildGuideSteps(l01, { isGodot: false });
  assert.ok(steps.length >= 6);
  assert.equal(steps[0].id, "outcome");
  assert.equal(steps[0].target, ".lesson-outcome");
  assert.ok(steps.some((step) => step.token && step.token.end > step.token.start));
  assert.ok(steps.some((step) => /\[data-run-code\]/.test(step.target)));
  assert.ok(steps.some((step) => step.target === ".practice"));
  assert.ok(steps.some((step) => step.target === ".quiz"));
  for (const step of steps) {
    assert.ok(step.target && step.target.startsWith("."), `target ${step.target}`);
    assert.ok(step.title.length > 2 && step.text.length > 10, `step ${step.id}`);
  }
  const titles = steps.map((step) => step.title);
  assert.equal(new Set(titles).size, titles.length, "guide step titles are distinct");
  const tokenTitles = steps.filter((step) => step.token).map((step) => step.title);
  assert.ok(tokenTitles.some((title) => /print|text string/i.test(title)), `L01 token steps: ${tokenTitles.join(" | ")}`);
  const fnLesson = ALL.find((lesson) => (lesson.body || []).some((block) => block.t === "code" && /\bdef \w+\(/.test(block.source || "")));
  const fnSteps = buildGuideSteps(fnLesson, { isGodot: false });
  assert.ok(fnSteps.some((step) => step.token && /def|function|\(/.test(step.title)), "function token step");
  assert.ok(fnSteps.some((step) => step.ask && step.reveal), "at least one thinking check");
  const g01 = GODOT_LESSONS.find((lesson) => lesson.id === "G01");
  const gdSteps = buildGuideSteps(g01, { isGodot: true });
  assert.ok(gdSteps.some((step) => step.target === ".gd-practice"));
  assert.ok(!gdSteps.some((step) => /\[data-run-code\]/.test(step.target)));
});

test("progressive hints give four levels and keep the full plan last", () => {
  for (const lesson of [ALL.find((item) => item.id === "L01"), GODOT_LESSONS.find((item) => item.id === "G01")]) {
    const hints = buildProgressiveHints(lesson);
    assert.equal(hints.length, 4);
    for (const hint of hints) {
      assert.ok(hint.title.length > 4 && hint.body.length > 10, `${lesson.id} ${hint.title}`);
    }
    assert.ok(hints[3].points.length >= 3, `${lesson.id} full walkthrough points`);
    assert.match(hints[0].title, /Nudge/i);
    assert.match(hints[1].title, /Approach/i);
  }
  assert.equal(stripMd("**Bold** and `code` with [a link](https://example.com)"), "Bold and code with a link");
});

test("mastery comes from real activity and lesson cards show real state", () => {
  resetLearning();
  const lesson = ALL.find((item) => item.id === "L01");
  let signals = lessonSignals(lesson);
  assert.equal(MASTERY_STEPS.length, 5);
  assert.equal(signals.state, "new");
  assert.equal(signals.pct, 0);
  s.journey = { L01: { read: true, practice: false } };
  signals = lessonSignals(lesson);
  assert.equal(signals.state, "progress");
  assert.equal(signals.steps.read, true);
  assert.equal(signals.pct, 20);
  s.journey = { L01: { read: true, practice: true } };
  s.quiz = { L01: { correct: 1, total: 2 } };
  signals = lessonSignals(lesson);
  assert.equal(signals.state, "revise");
  assert.equal(signals.needsReview, true);
  assert.equal(signals.steps.practice, true);
  assert.equal(signals.steps.check, false);
  let html = lessonCardHtml(lesson, { isNext: true, moduleTitle: "Getting started" });
  assert.match(html, /lesson-row lesson-card state-revise/);
  assert.match(html, /Needs revision/);
  assert.match(html, /href="#\/lesson\/L01"/);
  assert.equal((html.match(/<i class="on"><\/i>/g) || []).length, 2);
  assert.match(html, /40%/);
  s.quiz = { L01: { correct: 2, total: 2 } };
  s.revision.explanations = { L01: { score: 75 } };
  signals = lessonSignals(lesson);
  assert.equal(signals.steps.check, true);
  assert.equal(signals.steps.recall, true);
  assert.equal(signals.state, "progress");
  s.completed = { L01: { at: "2026-12-29T10:00:00.000Z", quiz: { correct: 2, total: 2 } } };
  s.bookmarks = ["L01"];
  signals = lessonSignals(lesson);
  assert.equal(signals.state, "done");
  assert.equal(signals.doneCount, 5);
  assert.equal(signals.pct, 100);
  html = lessonCardHtml(lesson, { isNext: false, moduleTitle: "Getting started" });
  assert.match(html, /state-done/);
  assert.match(html, /Completed/);
  assert.match(html, /Saved/);
  assert.equal((html.match(/<i class="on"><\/i>/g) || []).length, 5);
  s.completed = { L01: { at: "2026-12-29T10:00:00.000Z", quiz: { correct: 1, total: 2 } } };
  s.quiz = { L01: { correct: 1, total: 2 } };
  html = lessonCardHtml(lesson, { isNext: false });
  assert.match(html, /Completed · check to review/);
  const summary = masterySummary([lesson]);
  assert.equal(summary.review, 1, "a completed lesson with a failed check counts as to-review");
  assert.equal(summary.counts.done, 1);
  const g01 = GODOT_LESSONS.find((lesson) => lesson.id === "G01");
  const gdHtml = lessonCardHtml(g01, { isNext: false, moduleTitle: "First steps in Godot" });
  assert.match(gdHtml, /Godot lesson G01/);
  assert.ok(!/Lesson 01/.test(gdHtml), "Godot cards use the G number");
  resetLearning();
});

/* ---------- rewritten curriculum + offline Python + assistant helpers ---------- */

test("all 89 lessons teach step by step with outcomes, worked examples and checks", () => {
  assert.equal(ALL.length, 89, "89 lessons in total");
  assert.equal(LESSONS.length, 44, "44 Python lessons");
  assert.equal(GODOT_LESSONS.length, 45, "45 Godot lessons");
  for (const lesson of ALL) {
    assert.match(lesson.outcome || "", /^You can /, `${lesson.id} outcome starts with You can`);
    assert.ok(Array.isArray(lesson.objectives) && lesson.objectives.length >= 3, `${lesson.id} objectives`);
    const body = lesson.body || [];
    assert.ok(body.length >= 14 && body.length <= 24, `${lesson.id} body length ${body.length}`);
    const steps = body.filter((block) => block.t === "h" && /^Step \d+/.test(block.text || ""));
    assert.ok(steps.length >= 3, `${lesson.id} has step headings`);
    const codes = body.filter((block) => block.t === "code");
    assert.ok(codes.length >= 3, `${lesson.id} has at least 3 code blocks`);
    assert.ok(codes.some((block) => /^Worked example:/.test(block.title || "")), `${lesson.id} has a worked example`);
    const checks = body.filter((block) => block.t === "check");
    assert.ok(checks.length >= 2, `${lesson.id} has at least 2 quick checks`);
    for (const item of checks) {
      assert.ok(typeof item.q === "string" && item.q.trim().length > 0, `${lesson.id} check question`);
      assert.ok(Array.isArray(item.options) && item.options.length === 3, `${lesson.id} check has 3 options`);
      assert.equal(new Set(item.options).size, 3, `${lesson.id} check options are unique`);
      assert.ok(Number.isInteger(item.answer) && item.answer >= 0 && item.answer < item.options.length, `${lesson.id} check answer index`);
      assert.ok(typeof item.why === "string" && item.why.length >= 20, `${lesson.id} check explanation`);
    }
    assert.ok(body.some((block) => block.t === "callout" && block.kind === "warn"), `${lesson.id} warning`);
    const rememberIndex = body.findIndex((block) => block.t === "h" && /What to remember/.test(block.text || ""));
    assert.ok(rememberIndex >= 0 && rememberIndex >= body.length - 2, `${lesson.id} ends with What to remember`);
    assert.ok(lesson.practice && lesson.practice.checks && lesson.practice.checks.length >= 1, `${lesson.id} practice checks`);
    if (lesson.track !== "godot") {
      assert.ok(typeof lesson.practice.solution === "string" && lesson.practice.solution.trim().length > 20, `${lesson.id} practice solution`);
    }
  }
});

test("workedSolution gives guarded practice code for Python and Godot lessons", () => {
  for (const lesson of ALL) {
    const solution = workedSolution(lesson);
    assert.ok(solution, `${lesson.id} has a worked solution`);
    if (lesson.track === "godot") {
      assert.equal(solution.isGodot, true);
      assert.equal(solution.lang, "gdscript");
      if ((lesson.practice.code || "").trim()) assert.equal(solution.code, lesson.practice.code);
      else assert.ok(solution.code.trim().length > 20, `${lesson.id} uses its worked example as reference`);
    } else {
      assert.equal(solution.isGodot, false);
      assert.equal(solution.lang, "python");
      assert.equal(solution.code, lesson.practice.solution);
    }
    assert.ok(solution.code.trim().length > 20, `${lesson.id} solution is not empty`);
    assert.ok(solution.label.length > 8, `${lesson.id} solution label`);
  }
  assert.equal(workedSolution({ track: "python", practice: {} }), null);
  assert.equal(workedSolution(null), null);
});

test("Python lessons use the bundled Pyodide files and no CDN", () => {
  const files = ["pyodide.js", "pyodide.asm.js", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"];
  for (const file of files) {
    const url = new URL(`../assets/pyodide/${file}`, import.meta.url);
    assert.ok(existsSync(url), `${file} is bundled`);
    assert.ok(statSync(url).size > 1000, `${file} is not empty`);
  }
  const lock = JSON.parse(readFileSync(new URL("../assets/pyodide/pyodide-lock.json", import.meta.url), "utf8"));
  assert.ok(lock.info && lock.packages && Object.keys(lock.packages).length > 5, "lock file is valid");
  const runner = readFileSync(new URL("../js/runner.js", import.meta.url), "utf8");
  assert.match(runner, /assets\/pyodide\//, "runner loads the bundled folder");
  assert.doesNotMatch(runner, /cdn\.jsdelivr/i, "runner has no CDN fallback");
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /cdn\.jsdelivr/i, "index has no CDN script");
  const conf = JSON.parse(readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"));
  const csp = String(conf.app?.security?.csp || "");
  assert.ok(csp.length > 20, "CSP is set");
  assert.doesNotMatch(csp, /cdn\.jsdelivr/i, "CSP allows no CDN");
  assert.match(csp, /'wasm-unsafe-eval'/, "CSP allows bundled WebAssembly");
  const build = readFileSync(new URL("../scripts/build-app.mjs", import.meta.url), "utf8");
  for (const file of files) assert.ok(build.includes(file), `build checks ${file}`);
});
