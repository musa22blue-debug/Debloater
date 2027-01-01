import test from "node:test";
import assert from "node:assert/strict";
import { LESSONS } from "../js/data/lessons/index.js";
import { GODOT_LESSONS } from "../js/data/godot.js";
import {
  s, defaultState, normalizeState, isDone, recordQuiz, completeLesson,
} from "../js/state.js";
import {
  REVISION_INTERVALS, REVISION_MINI_PROJECTS, buildRevisionItems, revisionKeywords, revisionItemId,
  normalizeRevisionOutput, checkRevisionAnswer, scheduleLessonRevision, gradeRevisionItem,
  dueRevision, upcomingRevision, revisionItemsForLesson, recordRevisionSession, revisionMiniProjects,
  completeMiniProject, revisionOverview, GODOT_REVISION_PROJECTS,
} from "../js/revision.js";
import {
  SKILL_MAP, SKILL_GROUPS, MASTERY_STATUSES, computeSkillMastery, masteryLabelFor, learningTrend,
  summariseProjectStore, projectEvidenceForSkill,
} from "../js/learning/skills.js";
import { readFileSync } from "node:fs";
import { dayKey, addDays } from "../js/util.js";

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
const BY_ID = new Map(ALL.map((lesson) => [lesson.id, lesson]));

function resetState() {
  for (const key of Object.keys(s)) delete s[key];
  const fresh = defaultState();
  fresh.revision = { cards: {}, attempts: {}, sessions: [], explanations: {}, lastCoach: null, schedule: {}, miniProjects: {}, reviewSessions: [] };
  Object.assign(s, fresh);
}

function complete(lessonId) {
  s.completed[lessonId] = { at: new Date().toISOString(), quiz: null };
}

function schedule(lesson) {
  complete(lesson.id);
  return scheduleLessonRevision(lesson.id, { lesson, result: { completed: true } });
}

test("revision items are grounded in real lesson content for every lesson", () => {
  for (const lesson of ALL) {
    const items = buildRevisionItems(lesson);
    assert.ok(items.length >= 2 && items.length <= 6, `${lesson.id} builds 2-6 items`);
    const ids = new Set();
    for (const item of items) {
      assert.ok(!ids.has(item.id), `${lesson.id} item ids are unique`);
      ids.add(item.id);
      assert.ok(["recall", "understanding", "application", "practical"].includes(item.type), `${lesson.id} item type is valid`);
      assert.ok(["choice", "output", "open", "self"].includes(item.kind), `${lesson.id} item kind is valid`);
      assert.ok(item.prompt && item.prompt.length > 8, `${lesson.id} has a prompt`);
      assert.ok(item.criteria && Array.isArray(item.criteria.rubric), `${lesson.id} has a rubric`);
      assert.equal(item.lessonId, lesson.id);
    }
    const check = (lesson.body || []).find((block) => block.t === "check");
    if (check) {
      const choice = items.find((item) => item.kind === "choice");
      assert.ok(choice, `${lesson.id} check becomes a choice item`);
      assert.equal(choice.correctIndex, check.answer, `${lesson.id} uses the real check answer`);
      assert.equal(choice.options.length, check.options.length);
    }
    const code = (lesson.body || []).find((block) => block.t === "code" && block.output && block.source && block.source.length <= 260);
    if (code) {
      const output = items.find((item) => item.kind === "output");
      assert.ok(output, `${lesson.id} code example becomes an output item`);
      assert.equal(output.expectedOutput, normalizeRevisionOutput(code.output));
    }
    if (lesson.terms?.length) {
      const recall = items.find((item) => item.type === "recall");
      if (recall) assert.ok(recall.prompt.includes(lesson.terms[0].term) || lesson.terms.some((term) => recall.prompt.includes(term.term)), `${lesson.id} recall names a real term`);
    }
    const practical = items.find((item) => item.type === "practical");
    assert.ok(practical && practical.selfCheck === true, `${lesson.id} has an honest self-check practical item`);
    const plainObjective = String(lesson.objectives[0]).replace(/[`*~\[\]]/g, "").replace(/\s+/g, " ").trim();
    assert.ok(practical.prompt.includes(plainObjective.slice(0, 12)), `${lesson.id} practical uses a real objective`);
  }
});

test("revision keywords strip filler and keep the idea", () => {
  const keywords = revisionKeywords("A function is a reusable block of code that you can call many times.", "function");
  assert.ok(keywords.includes("reusable"));
  assert.ok(keywords.includes("block"));
  assert.ok(!keywords.includes("function"), "the term itself is excluded");
  assert.ok(!keywords.includes("the") && !keywords.includes("that"));
  assert.equal(revisionItemId("L01", "recall", "same prompt"), revisionItemId("L01", "recall", "same prompt"));
  assert.notEqual(revisionItemId("L01", "recall", "a"), revisionItemId("L01", "recall", "b"));
});

test("output normalisation ignores line endings and trailing spaces", () => {
  assert.equal(normalizeRevisionOutput("Hello\r\nWorld  \r\n\r\n"), "Hello\nWorld");
  assert.equal(normalizeRevisionOutput("  indented\nnext  "), "  indented\nnext", "leading indentation is kept because output can depend on it");
  assert.equal(normalizeRevisionOutput(null), "");
});

test("checkRevisionAnswer grades each item type deterministically", () => {
  const choice = { kind: "choice", options: ["A", "B", "C"], correctIndex: 1, criteria: { rubric: ["Because B."] } };
  assert.equal(checkRevisionAnswer(choice, 1).correct, true);
  assert.equal(checkRevisionAnswer(choice, 0).correct, false);
  assert.equal(checkRevisionAnswer(choice, { index: 2 }).expectedText, "B");

  const output = { kind: "output", expectedOutput: "Hello\nWorld" };
  assert.equal(checkRevisionAnswer(output, "Hello\r\nWorld  ").correct, true);
  assert.equal(checkRevisionAnswer(output, "Hello").correct, false);
  assert.equal(checkRevisionAnswer(output, "").correct, false);

  const open = { kind: "open", criteria: { keywords: ["reusable", "block", "call", "name"] } };
  assert.equal(checkRevisionAnswer(open, "A reusable block of code").correct, true);
  assert.equal(checkRevisionAnswer(open, "a block you call later").correct, true);
  assert.equal(checkRevisionAnswer(open, "something with code").correct, false);
  assert.equal(checkRevisionAnswer(open, "").correct, false);

  const selfItem = { kind: "self", selfCheck: true };
  assert.equal(checkRevisionAnswer(selfItem, { selfChecked: true }).correct, true);
  assert.equal(checkRevisionAnswer(selfItem, { selfChecked: false }).correct, false);
});

test("lessons only enter revision after completion and never duplicate", () => {
  resetState();
  const lesson = BY_ID.get("L01");
  assert.equal(scheduleLessonRevision("L01", { lesson }), null, "an incomplete lesson schedules nothing");
  assert.equal(s.revision.schedule.L01, undefined);

  const first = schedule(lesson);
  assert.ok(first && first.added >= 2, "completing the lesson adds items");
  assert.equal(first.firstDue, addDays(dayKey(), 1), "first review is scheduled for the next day");
  const count = Object.keys(s.revision.schedule.L01.items).length;
  const again = scheduleLessonRevision("L01", { lesson, result: { completed: true } });
  assert.equal(again.added, 0, "re-completing does not duplicate items");
  assert.equal(Object.keys(s.revision.schedule.L01.items).length, count);
  assert.equal(revisionOverview(s).dueCount, 0, "nothing is due on the day it was scheduled");
  assert.equal(revisionOverview(s).scheduled.length, 1);

  // A weak quiz puts the first review on the same day instead of tomorrow.
  const weak = BY_ID.get("L03");
  s.quiz.L03 = { correct: 0, total: 3 };
  complete("L03");
  const weakResult = scheduleLessonRevision("L03", { lesson: weak });
  assert.equal(weakResult.firstDue, dayKey());
  assert.ok(revisionOverview(s).dueCount >= 2, "weak quiz items are due today");
});

test("spaced intervals follow 1, 3, 7, 16, 35 days and adapt to confidence", () => {
  resetState();
  const lesson = BY_ID.get("L01");
  schedule(lesson);
  const entry = s.revision.schedule.L01;
  const itemId = Object.keys(entry.items)[0];
  const state = () => s.revision.schedule.L01.state[itemId];

  let result = gradeRevisionItem("L01", itemId, { correct: true, confidence: "medium" });
  assert.equal(state().box, 1);
  assert.equal(result.interval, 1);
  assert.equal(state().due, addDays(dayKey(), 1));

  result = gradeRevisionItem("L01", itemId, { correct: true, confidence: "high" });
  assert.equal(state().box, 2);
  assert.equal(result.interval, 3);
  result = gradeRevisionItem("L01", itemId, { correct: true, confidence: "medium" });
  assert.equal(state().box, 3);
  assert.equal(result.interval, 7);
  result = gradeRevisionItem("L01", itemId, { correct: true, confidence: "medium" });
  assert.equal(state().box, 4);
  assert.equal(result.interval, 16);
  result = gradeRevisionItem("L01", itemId, { correct: true, confidence: "medium" });
  assert.equal(state().box, 5);
  assert.equal(result.interval, 35);
  result = gradeRevisionItem("L01", itemId, { correct: true, confidence: "medium" });
  assert.equal(state().box, 5, "box caps at 5");
  assert.equal(result.interval, 35);
  assert.deepEqual(REVISION_INTERVALS, [1, 3, 7, 16, 35]);

  // Low confidence on a correct answer keeps a shorter repeat and holds the box.
  result = gradeRevisionItem("L01", itemId, { correct: true, confidence: "low" });
  assert.equal(state().box, 5);
  assert.equal(result.interval, Math.round(35 * 0.5));
  assert.equal(state().due, addDays(dayKey(), 18));

  // A wrong answer drops the item back to box 1 and returns tomorrow.
  result = gradeRevisionItem("L01", itemId, { correct: false, confidence: "high" });
  assert.equal(state().box, 1);
  assert.equal(result.interval, 1);
  assert.equal(state().due, addDays(dayKey(), 1));
  assert.equal(state().wrong, 1);
  assert.equal(state().lastResult, "wrong");
  assert.equal(entry.history.length, 8, "each grade is recorded in history");
  assert.equal(entry.history.at(-1).correct, false);
  assert.equal(entry.history.at(-1).confidence, "high");
});

test("revision grades never change lesson completion, quiz or XP", () => {
  resetState();
  scheduleLessonRevision("L01", { lesson: BY_ID.get("L01"), result: { completed: true } });
  completeLesson("L01", { quiz: { correct: 1, total: 2 } });
  s.quiz.L01 = { correct: 1, total: 2, at: new Date().toISOString() };
  const before = { completed: JSON.stringify(s.completed), quiz: JSON.stringify(s.quiz), xp: s.xp };
  for (const itemId of Object.keys(s.revision.schedule.L01.items)) {
    gradeRevisionItem("L01", itemId, { correct: false, confidence: "low" });
  }
  assert.equal(JSON.stringify(s.completed), before.completed);
  assert.equal(JSON.stringify(s.quiz), before.quiz);
  assert.equal(s.xp, before.xp);
  assert.equal(isDone("L01"), true);
});

test("due and upcoming lists come from the schedule only", () => {
  resetState();
  assert.equal(dueRevision(s).length, 0);
  assert.equal(upcomingRevision(s).length, 0);

  schedule(BY_ID.get("L01"));
  const items = revisionItemsForLesson("L01", s);
  assert.ok(items.length >= 2);
  gradeRevisionItem("L01", items[0].itemId, { correct: false, confidence: "medium" });
  gradeRevisionItem("L01", items[1].itemId, { correct: true, confidence: "medium" });

  const dueToday = dueRevision(s, dayKey());
  assert.ok(!dueToday.some((row) => row.itemId === items[0].itemId), "wrong item returns tomorrow, not today");
  assert.equal(dueToday.length, 0);
  const tomorrow = dueRevision(s, addDays(dayKey(), 1));
  assert.ok(tomorrow.length >= 2, "graded items come due tomorrow alongside the rest of the schedule");
  assert.ok(tomorrow.some((row) => row.itemId === items[0].itemId && row.overdueDays === 0));
  assert.ok(tomorrow.some((row) => row.itemId === items[1].itemId), "a first correct answer schedules the next review for tomorrow");

  const upcoming = upcomingRevision(s, dayKey(), 7);
  assert.ok(upcoming.length >= 2);
  const late = dueRevision(s, addDays(dayKey(), 4));
  assert.ok(late.every((row) => row.overdueDays === 3), "overdue days are measured from the due date");

  assert.equal(gradeRevisionItem("L01", "missing-id", { correct: true }), null);
});

test("a wrong answer puts the topic into Needs practice and a session is logged separately", () => {
  resetState();
  schedule(BY_ID.get("L01"));
  const items = revisionItemsForLesson("L01", s);
  gradeRevisionItem("L01", items[0].itemId, { correct: false, confidence: "low" });
  let overview = revisionOverview(s, addDays(dayKey(), 1));
  assert.equal(overview.needsPractice.length, 1);
  assert.equal(overview.needsPractice[0].lessonId, "L01");
  assert.equal(overview.needsPractice[0].wrong, 1);

  const record = recordRevisionSession({
    results: [
      { lessonId: "L01", itemId: items[0].itemId, correct: false, confidence: "low", retry: false },
      { lessonId: "L01", itemId: items[1].itemId, correct: true, confidence: "high", retry: false },
      { lessonId: "L01", itemId: items[0].itemId, correct: true, confidence: "medium", retry: true },
    ],
  });
  assert.equal(record.total, 2);
  assert.equal(record.correct, 1);
  assert.equal(record.attempts, 3);
  assert.deepEqual(record.lessonIds, ["L01"]);
  assert.equal(record.confidence.low, 1);
  assert.equal(s.revision.reviewSessions.length, 1);
  assert.equal(s.revision.sessions.length, 0, "flashcard sessions stay a separate log");

  overview = revisionOverview(s);
  assert.equal(overview.sessionCount, 1);
  assert.equal(overview.reviewSessions[0].correct, 1);
  assert.equal(overview.accuracy, 0, "accuracy reflects the graded item (wrong)");
  assert.equal(recordRevisionSession({ results: [] }), null);
});

test("mini-projects unlock only from completed lessons and record completion separately", () => {
  resetState();
  const locked = revisionMiniProjects(s);
  assert.ok(locked.length >= 5);
  assert.ok(locked.every((project) => project.available === false));
  const blocked = completeMiniProject("mp-guess-number", { stepsChecked: 99 });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "locked");
  assert.deepEqual(blocked.missing, ["L05", "L11", "L12", "L14"]);
  assert.equal(completeMiniProject("mp-unknown", { stepsChecked: 99 }).ok, false);

  for (const id of ["L05", "L11", "L12", "L14"]) complete(id);
  const available = revisionMiniProjects(s);
  const guess = available.find((project) => project.id === "mp-guess-number");
  assert.equal(guess.available, true);
  assert.ok(available.find((project) => project.id === "mp-shopping-total").available === false, "other mini-projects stay locked");
  const overview = revisionOverview(s);
  assert.ok(overview.miniProjects.some((p) => p.id === "mp-guess-number"));
  assert.ok(overview.miniLocked.length >= 1);

  assert.equal(completeMiniProject("mp-guess-number", { stepsChecked: 1, reflection: "loops" }).reason, "steps");
  const done = completeMiniProject("mp-guess-number", { stepsChecked: guess.steps.length, reflection: "Loops need a clear stop." });
  assert.equal(done.ok, true);
  assert.equal(s.revision.miniProjects["mp-guess-number"].steps, guess.steps.length);
  assert.equal(s.revision.miniProjects["mp-guess-number"].reflection, "Loops need a clear stop.");
  assert.equal(s.completed.L15, undefined, "completing a mini-project never completes a lesson");
  assert.equal(isDone("L05"), true);
  assert.equal(revisionMiniProjects(s).find((p) => p.id === "mp-guess-number").completed, true);
  assert.equal(revisionOverview(s).miniDone, 1);

  // Godot mini-project needs real Godot lessons.
  for (const id of ["G02", "G03", "G05", "G07"]) complete(id);
  assert.equal(revisionMiniProjects(s).find((p) => p.id === "mp-godot-player").available, true);
  assert.ok(REVISION_MINI_PROJECTS.every((project) => project.requires.every((id) => BY_ID.has(id))), "every required lesson exists");
});

test("state normalisation keeps old revision data and cleans new schedule data", () => {
  const legacy = normalizeState({
    revision: {
      cards: { "L01:program": { id: "L01:program", lessonId: "L01", front: "Program", back: "A set of steps", ease: 2.5, interval: 1, due: "2027-01-05", reps: 2, lapses: 0 } },
      attempts: { L01: { best: 80, last: 60, attempts: 2, lastAt: "2027-01-01T10:00:00.000Z", source: "lesson" } },
      sessions: [{ at: "2027-01-01T10:00:00.000Z", cardId: "L01:program", grade: "good", lessonId: "L01" }],
      explanations: { L01: { text: "A recipe", score: 70, at: "2027-01-01T10:00:00.000Z" } },
      lastCoach: { lessonId: "L01", correct: 2, total: 3 },
    },
  });
  assert.equal(Object.keys(legacy.revision.cards).length, 1, "old flashcards survive");
  assert.equal(legacy.revision.attempts.L01.best, 80, "old attempts survive");
  assert.equal(legacy.revision.sessions.length, 1, "old flashcard sessions survive");
  assert.equal(legacy.revision.explanations.L01.score, 70, "old explanations survive");
  assert.deepEqual(legacy.revision.lastCoach, { lessonId: "L01", correct: 2, total: 3 });
  assert.deepEqual(legacy.revision.schedule, {});
  assert.deepEqual(legacy.revision.miniProjects, {});
  assert.deepEqual(legacy.revision.reviewSessions, []);

  const entry = {
    lessonId: "L01",
    createdAt: "2027-01-01T10:00:00.000Z",
    items: {
      "L01:understanding:abc": {
        id: "L01:understanding:abc", type: "understanding", kind: "choice", prompt: "Which one?",
        options: ["A", "B"], correctIndex: 9, criteria: { keywords: ["because"], rubric: ["Reason"] }, source: "lesson check",
      },
      "L01:application:def": {
        id: "L01:application:def", type: "application", kind: "output", prompt: "Output?", code: "print(1)",
        expectedOutput: "1", criteria: { keywords: [], rubric: [] }, source: "lesson code example",
      },
      bad: { prompt: "" },
    },
    state: {
      "L01:understanding:abc": { box: 99, due: "not-a-date", reviews: 2, correct: 1, wrong: 1, lastResult: "wrong", confidence: "nope" },
      "L01:application:def": { box: -3, due: "2027-01-09", reviews: 1, correct: 1, wrong: 0, lastResult: "correct", confidence: "high" },
      missing: { box: 2, due: "2027-01-09" },
    },
    history: [
      { at: "2027-01-02T09:00:00.000Z", itemId: "L01:understanding:abc", correct: false, confidence: "low", box: 1, due: "2027-01-03" },
      { at: "", itemId: "L01:understanding:abc", correct: true },
    ],
    mistakes: ["A mistake", 42],
  };
  const state = normalizeState({
    revision: {
      schedule: { L01: entry, BAD: { items: {}, state: {} } },
      miniProjects: { "mp-guess-number": { completedAt: "2027-01-03T10:00:00.000Z", steps: 5, reflection: "ok" }, nope: { completedAt: "x" } },
      reviewSessions: [{ at: "2027-01-03T10:00:00.000Z", total: 3, correct: 2, attempts: 4, lessonIds: ["L01", "BAD"], confidence: { low: 1, medium: 1, high: 1 } }],
    },
  });
  assert.ok(state.revision.schedule.L01, "valid lesson schedule survives");
  assert.equal(state.revision.schedule.BAD, undefined, "unknown lesson ids are dropped");
  const sched = state.revision.schedule.L01;
  assert.equal(Object.keys(sched.items).length, 2, "empty-prompt item is dropped");
  assert.equal(sched.items["L01:understanding:abc"].correctIndex, 1, "correct index is clamped to the options");
  assert.equal(sched.state["L01:understanding:abc"].box, 5, "box is clamped to 5");
  assert.equal(sched.state["L01:understanding:abc"].confidence, null, "invalid confidence is dropped");
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(sched.state["L01:understanding:abc"].due), "bad due date falls back to today");
  assert.equal(sched.state["L01:understanding:abc"].lastResult, "wrong");
  assert.equal(sched.state["L01:application:def"].box, 0, "negative box clamps to 0");
  assert.equal(sched.state.missing, undefined, "state for a dropped item is removed");
  assert.equal(sched.history.length, 1, "only valid history rows survive");
  assert.deepEqual(sched.mistakes, ["A mistake"]);
  assert.equal(state.revision.miniProjects["mp-guess-number"].steps, 5);
  assert.equal(state.revision.miniProjects.nope, undefined);
  assert.equal(state.revision.reviewSessions.length, 1);
  assert.deepEqual(state.revision.reviewSessions[0].lessonIds, ["L01"]);
});

test("skill map covers every real lesson once, with acyclic prerequisites", () => {
  const allIds = ALL.map((lesson) => lesson.id).sort();
  const covered = SKILL_MAP.flatMap((skill) => skill.lessons).sort();
  assert.deepEqual(covered, allIds, "every Python and Godot lesson maps to one skill");
  const ids = new Set(SKILL_MAP.map((skill) => skill.id));
  for (const skill of SKILL_MAP) {
    assert.ok(skill.lessons.length > 0, `${skill.id} has lessons`);
    for (const required of skill.requires) {
      assert.ok(ids.has(required), `${skill.id} requires a real skill`);
      assert.notEqual(required, skill.id, `${skill.id} cannot require itself`);
    }
  }
  const visiting = new Set();
  const visited = new Set();
  const visit = (id) => {
    assert.ok(!visiting.has(id), `no dependency cycle through ${id}`);
    if (visited.has(id)) return;
    visiting.add(id);
    const skill = SKILL_MAP.find((entry) => entry.id === id);
    for (const required of skill.requires) visit(required);
    visiting.delete(id);
    visited.add(id);
  };
  for (const skill of SKILL_MAP) visit(skill.id);
});

test("mastery labels are cautious and require real evidence", () => {
  const empty = computeSkillMastery({});
  assert.ok(empty.skills.every((skill) => skill.status === "Not started"));
  assert.deepEqual(Object.keys(empty.summary), MASTERY_STATUSES);

  // Opening or completing lessons is Learning at most.
  const learning = computeSkillMastery({ completed: { L01: { at: "2027-01-01T10:00:00.000Z" } } });
  const output = learning.skills.find((skill) => skill.id === "output");
  assert.equal(output.status, "Learning");
  assert.equal(output.completed, 1);

  // A weak quiz needs revision; a strong quiz alone is Practising, not mastery.
  const weak = computeSkillMastery({ completed: { L01: {} }, quiz: { L01: { correct: 1, total: 3 } } });
  assert.equal(weak.skills.find((skill) => skill.id === "output").status, "Needs revision");
  const strong = computeSkillMastery({
    completed: { L01: {}, L02: {} },
    quiz: { L01: { correct: 2, total: 2 }, L02: { correct: 2, total: 2 } },
  });
  assert.equal(strong.skills.find((skill) => skill.id === "output").status, "Practising");

  // Demonstrated needs quiz success AND spaced review success on the required lessons.
  const schedule = {
    L01: { items: { a: {}, b: {} }, state: { a: { box: 2, reviews: 2, lastResult: "correct" }, b: { box: 2, reviews: 2, lastResult: "correct" } } },
  };
  const oneLesson = computeSkillMastery({
    completed: { L01: {}, L02: {} },
    quiz: { L01: { correct: 2, total: 2 }, L02: { correct: 2, total: 2 } },
    revision: { schedule },
  });
  assert.equal(oneLesson.skills.find((skill) => skill.id === "output").status, "Practising", "one lesson with reviews is not enough for a two-lesson skill");

  const demoState = {
    completed: { L01: {}, L02: {}, L03: {} },
    quiz: { L01: { correct: 2, total: 2 }, L02: { correct: 2, total: 2 } },
    revision: {
      schedule: {
        ...schedule,
        L02: { items: { c: {} }, state: { c: { box: 3, reviews: 3, lastResult: "correct" } } },
      },
    },
  };
  const demo = computeSkillMastery(demoState);
  const demoOutput = demo.skills.find((skill) => skill.id === "output");
  assert.equal(demoOutput.status, "Demonstrated");
  assert.equal(demo.summary.Demonstrated, 1);

  // One wrong review item flips it back to Needs revision: mastery is not permanent.
  const regressed = computeSkillMastery({
    ...demoState,
    revision: {
      schedule: {
        ...demoState.revision.schedule,
        L02: { items: { c: {} }, state: { c: { box: 1, reviews: 3, lastResult: "wrong" } } },
      },
    },
  });
  assert.equal(regressed.skills.find((skill) => skill.id === "output").status, "Needs revision");

  // Single-lesson skill needs only one lesson.
  const single = computeSkillMastery({
    completed: { L22: {} },
    quiz: { L22: { correct: 3, total: 3 } },
    revision: { schedule: { L22: { items: { a: {} }, state: { a: { box: 2, reviews: 2, lastResult: "correct" } } } } },
  });
  assert.equal(single.skills.find((skill) => skill.id === "dictionaries").status, "Demonstrated");

  // Direct label rules.
  assert.equal(masteryLabelFor({ started: false }, 3), "Not started");
  assert.equal(masteryLabelFor({ started: true, wrongNow: 1 }, 3), "Needs revision");
  assert.equal(masteryLabelFor({ started: true, wrongNow: 0, quizBestPct: 55 }, 3), "Needs revision");
  assert.equal(masteryLabelFor({ started: true, wrongNow: 0, quizBestPct: 70, completedLessons: 2, demonstratedLessons: 2 }, 3), "Practising");
});

test("learning trend plots only days with real timestamps", () => {
  assert.deepEqual(learningTrend({}).days, []);
  assert.equal(learningTrend({}).hasEnough, false);
  const trend = learningTrend({
    quiz: {
      L01: { correct: 3, total: 4, at: "2027-01-01T10:00:00.000Z" },
      L02: { correct: 2, total: 2, at: "2027-01-03T09:00:00.000Z" },
    },
    revision: {
      schedule: {
        L01: {
          history: [
            { at: "2027-01-01T12:00:00.000Z", itemId: "a", correct: true },
            { at: "2027-01-01T12:05:00.000Z", itemId: "b", correct: false },
            { at: "2027-01-02T12:05:00.000Z", itemId: "b", correct: true },
            { at: "bad-date", itemId: "c", correct: true },
          ],
        },
      },
    },
  });
  assert.equal(trend.hasEnough, true);
  assert.deepEqual(trend.days.map((day) => day.date), ["2027-01-01", "2027-01-02", "2027-01-03"]);
  assert.equal(trend.days[0].quizPct, 75);
  assert.equal(trend.days[0].revisionPct, 50);
  assert.equal(trend.days[0].revisionCount, 2);
  assert.equal(trend.days[1].quizPct, null);
  assert.equal(trend.days[1].revisionPct, 100);
  assert.equal(trend.days[2].quizPct, 100);
  assert.equal(trend.days[2].revisionPct, null);
});

test("project store summary counts only genuinely completed projects", () => {
  assert.deepEqual(summariseProjectStore(null, "acc1"), { completed: 0, ids: [] });
  const raw = JSON.stringify({
    version: 1,
    profiles: {
      acc1: { activeId: "p1", projects: { p1: { completed: true }, p2: { completed: false }, p3: { completed: true } } },
      acc2: { projects: { p9: { completed: true } } },
    },
  });
  const summary = summariseProjectStore(raw, "acc1");
  assert.equal(summary.completed, 2);
  assert.deepEqual(summary.ids.sort(), ["p1", "p3"]);
  assert.equal(summariseProjectStore(raw, "missing-account").completed, 0, "unknown accounts do not borrow other accounts' work");
  assert.equal(summariseProjectStore("not json", "acc1").completed, 0);
});

test("shape setting has a default and normalises safely", () => {
  assert.equal(defaultState().settings.shape, "balanced");
  assert.equal(normalizeState({}).settings.shape, "balanced");
  assert.equal(normalizeState({ settings: { shape: "sharp", corner: 8 } }).settings.shape, "sharp");
  assert.equal(normalizeState({ settings: { shape: "rounded", corner: 28 } }).settings.shape, "rounded");
  assert.equal(normalizeState({ settings: { shape: "nonsense", corner: 28 } }).settings.shape, "rounded");
  const legacy = normalizeState({ settings: { corner: 8 } });
  assert.equal(legacy.settings.shape, "sharp", "older saves without shape derive it from corner");
});


/* ---------- Godot Learning 2.0: skills, project evidence, revision ---------- */

test("Godot skill map uses five progress groups and covers all 45 lessons once", () => {
  const godotSkills = SKILL_MAP.filter((skill) => skill.track === "godot");
  const expectedGroups = ["GDScript Fundamentals", "Godot Foundations", "Gameplay Development", "Building Game Systems", "Independent Project Work"];
  assert.deepEqual([...new Set(godotSkills.map((skill) => skill.group))].sort(), expectedGroups.slice().sort());
  const declaredGroups = SKILL_GROUPS.filter((entry) => entry.track === "godot").map((entry) => entry.group);
  assert.deepEqual(declaredGroups, expectedGroups);
  for (const group of expectedGroups) {
    assert.ok(godotSkills.some((skill) => skill.group === group), `${group} has skills`);
  }
  const godotIds = GODOT_LESSONS.map((lesson) => lesson.id).sort();
  const covered = godotSkills.flatMap((skill) => skill.lessons).sort();
  assert.deepEqual(covered, godotIds, "each Godot lesson maps to one primary skill");
  assert.equal(godotIds.length, 45);
  for (const skill of godotSkills) {
    assert.ok(skill.canDo && skill.canDo.length > 20, `${skill.id} says what the learner can do`);
    assert.ok(skill.detail && skill.detail.length > 10, `${skill.id} detail`);
    assert.ok(skill.requires.every((id) => SKILL_MAP.some((entry) => entry.id === id)), `${skill.id} requires real skills`);
    assert.ok(!/mastered/i.test(skill.label), `${skill.id} avoids mastery wording`);
  }
  const languageIds = godotSkills.filter((skill) => skill.group === "GDScript Fundamentals").flatMap((skill) => skill.lessons);
  for (const id of ["G20", "G21", "G22", "G23", "G24", "G25", "G26", "G27", "G28", "G29"]) {
    assert.ok(languageIds.includes(id), `${id} in GDScript Fundamentals`);
  }
  const view = readFileSync(new URL("../js/views/progress.js", import.meta.url), "utf8");
  for (const text of ["data-skill-group", "What you can do:", "Projects built:", "Skill map", "SKILL_GROUPS", "sm-evidence"]) {
    assert.ok(view.includes(text), `progress view includes ${text}`);
  }
  assert.ok(view.includes("computeSkillMastery(s, { projectIds: projectSummary.ids })"), "progress passes real project records as evidence");
});

test("Godot mastery labels use serious evidence and completed projects cautiously", () => {
  assert.deepEqual(MASTERY_STATUSES, ["Not started", "Learning", "Practising", "Demonstrated", "Needs revision"]);
  const work = {
    completed: { G15: { at: "2027-01-01T10:00:00.000Z" } },
    journey: { G15: { read: true, practice: true } },
    quiz: { G15: { correct: 2, total: 2 } },
  };
  const withoutProject = computeSkillMastery(work).skills.find((skill) => skill.id === "gd-game-capstone");
  assert.equal(withoutProject.status, "Practising", "a quiz alone is not mastery");
  assert.equal(withoutProject.evidence.completedProjects, 0);

  const withProject = computeSkillMastery(work, { projectIds: ["g-complete-game", "unrelated-project"] }).skills.find((skill) => skill.id === "gd-game-capstone");
  assert.equal(withProject.status, "Demonstrated");
  assert.equal(withProject.evidence.completedProjects, 1);
  assert.deepEqual(withProject.evidence.completedProjectIds, ["g-complete-game"]);
  assert.deepEqual(projectEvidenceForSkill("gd-game-capstone", ["g-complete-game", "other"]), ["g-complete-game"]);
  assert.deepEqual(projectEvidenceForSkill("output", ["g-complete-game"]), [], "Python skills ignore project records");

  const projectOnly = computeSkillMastery({}, { projectIds: ["g-complete-game"] }).skills.find((skill) => skill.id === "gd-game-capstone");
  assert.equal(projectOnly.status, "Practising");
  assert.equal(projectOnly.evidence.completedProjects, 1);

  const regressed = computeSkillMastery({
    ...work,
    revision: { schedule: { G15: { items: { a: {} }, state: { a: { box: 1, reviews: 3, lastResult: "wrong" } } } } },
  }, { projectIds: ["g-complete-game"] }).skills.find((skill) => skill.id === "gd-game-capstone");
  assert.equal(regressed.status, "Needs revision");

  assert.equal(computeSkillMastery({}).skills.every((skill) => skill.status === "Not started"), true);
});


test("every Godot lesson builds grounded revision items and schedules separately from quiz", () => {
  for (const lesson of GODOT_LESSONS) {
    const items = buildRevisionItems(lesson);
    assert.ok(items.length >= 2 && items.length <= 6, `${lesson.id} builds 2-6 items`);
    assert.ok(items.every((item) => item.lessonId === lesson.id), `${lesson.id} items stay on this lesson`);
    assert.ok(items.some((item) => item.kind === "choice"), `${lesson.id} has a real check question`);
    const practical = items.find((item) => item.type === "practical");
    assert.ok(practical && practical.selfCheck === true, `${lesson.id} has an honest practical self-check`);
    assert.ok(/in Godot on your PC/.test(practical.prompt), `${lesson.id} practical sends the learner to Godot, not the Python Playground`);
    const code = (lesson.body || []).find((block) => block.t === "code" && block.output && block.source && block.source.length <= 260);
    if (!code) assert.ok(!items.some((item) => item.kind === "output"), `${lesson.id} invents no Python output item`);
    assert.ok(items.some((item) => item.type === "recall") || items.some((item) => item.type === "understanding"), `${lesson.id} covers ideas, not only facts`);
  }

  resetState();
  const dictionaries = BY_ID.get("G29");
  schedule(dictionaries);
  const entry = s.revision.schedule.G29;
  assert.ok(entry, "completing a Godot lesson schedules its revision items");
  const types = new Set(Object.values(entry.items).map((item) => item.type));
  assert.ok(types.has("understanding") && types.has("practical"), "mixed activity types are scheduled");
  const completedBefore = JSON.stringify(s.completed.G29);
  const quizBefore = JSON.stringify(s.quiz.G29 ?? null);
  const itemId = Object.keys(entry.items)[0];
  const result = gradeRevisionItem("G29", itemId, { correct: true, confidence: "medium" });
  assert.equal(result.interval, 1);
  assert.equal(entry.state[itemId].box, 1);
  assert.equal(JSON.stringify(s.completed.G29), completedBefore, "revision never rewrites lesson completion");
  assert.equal(JSON.stringify(s.quiz.G29 ?? null), quizBefore, "revision never rewrites quiz records");
  assert.deepEqual(REVISION_INTERVALS, [1, 3, 7, 16, 35]);
});

test("Godot revision mini-projects map to real lessons and record completion separately", () => {
  assert.ok(GODOT_REVISION_PROJECTS.length >= 7, "at least seven Godot mini-projects");
  const ids = GODOT_REVISION_PROJECTS.map((project) => project.id);
  assert.equal(new Set(ids).size, ids.length, "mini-project ids are unique");
  for (const expected of ["mp-godot-player", "mp-godot-health", "mp-godot-button", "mp-godot-inventory", "mp-godot-enemy-status", "mp-godot-collectible", "mp-godot-clock"]) {
    assert.ok(ids.includes(expected), `${expected} exists`);
  }
  for (const project of GODOT_REVISION_PROJECTS) {
    assert.equal(project.track, "godot");
    assert.ok(project.title && project.why && project.steps.length >= 4 && project.rubric.length >= 3, `${project.id} is complete`);
    assert.ok(project.requires.length >= 3, `${project.id} names the lessons it builds on`);
    for (const id of project.requires) {
      assert.ok(id.startsWith("G") && BY_ID.has(id), `${project.id} requires real Godot lesson ${id}`);
    }
  }

  resetState();
  const before = revisionMiniProjects(s).find((project) => project.id === "mp-godot-health");
  assert.equal(before.available, false);
  assert.deepEqual(before.missing, ["G20", "G26", "G39"]);
  assert.equal(completeMiniProject("mp-godot-health", { stepsChecked: 99 }).reason, "locked");
  for (const id of ["G20", "G26", "G39"]) complete(id);
  const open = revisionMiniProjects(s).find((project) => project.id === "mp-godot-health");
  assert.equal(open.available, true);
  assert.equal(revisionMiniProjects(s).find((project) => project.id === "mp-godot-button").available, false, "unrelated mini-projects stay locked");
  assert.equal(completeMiniProject("mp-godot-health", { stepsChecked: 2 }).reason, "steps");
  const done = completeMiniProject("mp-godot-health", { stepsChecked: open.steps.length, reflection: "Clamp keeps health valid." });
  assert.equal(done.ok, true);
  assert.equal(s.revision.miniProjects["mp-godot-health"].steps, open.steps.length);
  assert.equal(s.revision.miniProjects["mp-godot-health"].reflection, "Clamp keeps health valid.");
  assert.equal(s.completed["mp-godot-health"], undefined, "completing a mini-project never adds a lesson completion");
  assert.equal(revisionOverview(s).miniDone, 1);
  assert.ok(revisionOverview(s).miniProjects.some((project) => project.id === "mp-godot-health"));
});
