import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LESSONS } from "../js/data/lessons/index.js";
import { GODOT_LESSONS } from "../js/data/godot.js";
import { difficultyFor } from "../js/lesson-card.js";
import { recordAttempt, missedItems } from "../js/revision.js";
import { s } from "../js/state.js";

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

function resetLearning() {
  s.revision = { cards: {}, attempts: {}, sessions: [], lastCoach: null, explanations: {} };
}

test("every lesson shows a difficulty band that rises with the course", () => {
  const bands = new Set(["Beginner", "Intermediate", "Advanced", "Project"]);
  for (const lesson of ALL) {
    const level = difficultyFor(lesson);
    assert.ok(bands.has(level.label), `${lesson.id} has a band`);
    assert.ok(level.key, `${lesson.id} has a band key`);
  }
  assert.equal(difficultyFor(LESSONS.find((lesson) => lesson.m === 1)).label, "Beginner");
  assert.equal(difficultyFor(LESSONS.find((lesson) => lesson.m === 3)).label, "Intermediate");
  assert.equal(difficultyFor(LESSONS.find((lesson) => lesson.m === 6)).label, "Advanced");
  assert.equal(difficultyFor(LESSONS.find((lesson) => lesson.m === 8)).label, "Project");
  assert.equal(difficultyFor(GODOT_LESSONS[0]).label, "Beginner");
  assert.equal(difficultyFor(GODOT_LESSONS.find((lesson) => lesson.id === "G01")).label, "Beginner");
  assert.equal(difficultyFor(GODOT_LESSONS.find((lesson) => lesson.id === "G15")).label, "Project");
  assert.equal(difficultyFor(null).label, "");
});

test("a lesson remembers the questions missed in the last check", () => {
  resetLearning();
  const lesson = LESSONS[0];
  assert.deepEqual(missedItems(lesson.id), [], "no check recorded yet");

  const total = lesson.quiz.length;
  recordAttempt(lesson.id, total - 1, total, [0], "lesson");
  const missed = missedItems(lesson.id);
  assert.equal(missed.length, 1, "one missed question");
  assert.equal(missed[0].index, 0, "keeps the question number");
  assert.ok(missed[0].q.length > 0, "has the question text");
  assert.ok(missed[0].answer.length > 0, "has the correct answer");
  assert.ok(missed[0].why.length > 0, "has the explanation");
  assert.deepEqual(s.revision.attempts[lesson.id].lastWrong, [0], "saved for the next visit");

  recordAttempt(lesson.id, total, total, [], "lesson");
  assert.deepEqual(missedItems(lesson.id), [], "a perfect check clears the list");

  recordAttempt(lesson.id, total - 1, total, [99], "lesson");
  assert.deepEqual(missedItems(lesson.id), [], "an unknown question number is ignored");

  // Older saved records have no missed list and must not throw.
  resetLearning();
  s.revision.attempts[lesson.id] = {
    best: 50, last: 50, attempts: 1, lastAt: "2026-12-29T10:00:00.000Z", source: "lesson",
  };
  assert.deepEqual(missedItems(lesson.id), [], "a legacy record is safe");
  assert.deepEqual(missedItems("NOPE"), [], "an unknown lesson is safe");
  resetLearning();
});

test("Explain mode, teach-back and the lesson quiz include the new learning aids", () => {
  const help = readFileSync(new URL("../js/lesson-help.js", import.meta.url), "utf8");
  const lesson = readFileSync(new URL("../js/views/lesson.js", import.meta.url), "utf8");
  const card = readFileSync(new URL("../js/lesson-card.js", import.meta.url), "utf8");
  assert.match(help, /lh-mini-check/, "Explain mode adds a quick check");
  assert.match(help, /lh-mini-opt/, "quick check options are buttons");
  assert.match(lesson, /data-teach-explain/, "a weak teach-back offers the simple explanation");
  assert.match(lesson, /openLessonHelp\(\{ lesson, root, trigger: explainBtn, mode: "explain" \}\)/, "the button opens Explain mode");
  assert.match(lesson, /id="quizReview"/, "the quiz has a host for missed questions");
  assert.match(lesson, /missedItems\(lesson\.id\)/, "the review reads the last missed questions");
  assert.match(card, /lc-level/, "lesson cards show the difficulty band");
});
