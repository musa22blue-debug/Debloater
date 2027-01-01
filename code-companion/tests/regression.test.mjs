import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { DEFAULT_SETTINGS, normalizeState, buildPlan, s } from "../js/state.js";
import { highlight, md, resultOutput } from "../js/util.js";
import { sanitizeStrokes } from "../js/whiteboard.js";
import {
  ARCADE_QUESTIONS, ARCADE_GODOT, ARCADE_MODES, ARCADE_TOPICS, ARCADE_PAIRS, ARCADE_POP, ARCADE_CLOZE, ARCADE_ORDER, ARCADE_SPOT, poolSize,
} from "../js/data/arcade.js";
import { buildRound, shuffleChoices, renumberPopKeys } from "../js/views/arcade.js";
import { LESSONS } from "../js/data/lessons/index.js";
import { HOMEWORK } from "../js/data/homework.js";
import { GODOT_LESSONS, GODOT_LINKS, GODOT_MODULES, GODOT_VIDEOS } from "../js/data/godot.js";
import { GODOT_TRACK, ALL_LESSON_IDS } from "../js/data/tracks.js";
import { CURATED_VIDEOS, PYTHON_DOCS } from "../js/data/course.js";
import { LESSON_VIDEOS, videosForLesson } from "../js/data/lesson-videos.js";
import { LESSON_DOCS, docsForLesson } from "../js/data/lesson-docs.js";
import { DIAGRAMS, diagramFor } from "../js/diagrams.js";
import { OFFLINE_COMMON } from "../js/data/offline-common.js";
import { OFFLINE_WORDS } from "../js/data/offline-words.js";
import { buildDailyDrill } from "../js/data/drills.js";
import { createRunSession } from "../js/run-session.js";
import { runner } from "../js/runner.js";
import {
  analyzeCode, estimateTokens, searchLibrary, condenseHistory, clipText, contextBudget, answerBudget, buildChatRequest, tidyAnswer,
  ANSWER_CACHE_TTL, pickCachedAnswer,
  emptyUsage, readUsage, addUsage, formatCost, answerCacheKey, shouldAnswerLocally,
  safetyReply, scriptTemplate, safeMath, daysUntil, isDefinitionQuestion, lookupTerm,
  isFollowUpQuestion, isLocalEndpoint, localServerKind, routeRefineRequest,
} from "../js/refine-core.js";
import { classifyCodeIntent, reviewPython, fixPython, explainPython, parseTraceback, generateCode, scriptAnswerText } from "../js/refine-code.js";
import { inputLines, joinInputLines, analyzeInputCalls, inputFields } from "../js/playground-input.js";
import { traceCode as traceReasoning, selfCheck } from "../js/refine-reasoning.js";
import {
  LOCAL_MODEL, LOCAL_MODEL_TESTS, LOCAL_MODEL_CASES, buildLocalModel, improveIntent, explainCodeProblem, splitMixedAsk,
  loadOfflineWords, localModelAnswer, runLocalModelCheck, runLocalModelCases,
} from "../js/refine-local.js";
import {
  cleanLookupQuery, isLookupQuestion, canLookUpOnline, dictionaryUrl, wikiSearchUrl, wikiExtractUrl,
  parseDictionary, parseWikiSearch, parseWikiExtract, lookupWebFact,
} from "../js/web-facts.js";

const localModel = buildLocalModel({ lessons: LESSONS, godotLessons: GODOT_LESSONS, homework: HOMEWORK, offlineWords: OFFLINE_WORDS, offlineCommon: OFFLINE_COMMON });

test("normalizes bad notes, bookmarks and timetable ids", () => {
  const state = normalizeState({
    profile: { name: 42 },
    notes: { L01: 42, L02: "keep this" },
    bookmarks: ["NOPE", "L02"],
    timetable: {
      sessions: [
        { date: "2026-01-01", ids: ["NOPE", "L02"], minutes: 30 },
        { date: "2026-01-02", ids: ["NOPE"], minutes: 20 },
      ],
    },
  });
  assert.equal(state.profile.name, "Guest");
  assert.deepEqual(state.notes, { L02: "keep this" });
  assert.deepEqual(state.bookmarks, ["L02"]);
  assert.equal(state.timetable.sessions.length, 1);
  assert.deepEqual(state.timetable.sessions[0].ids, ["L02"]);
});

test("normalizes durable lesson journey flags", () => {
  const state = normalizeState({
    journey: {
      L01: { read: true, practice: "yes" },
      L02: { read: 1, practice: true, extra: "drop" },
      NOPE: { read: true, practice: true },
    },
  });
  assert.deepEqual(state.journey.L01, { read: true, practice: false });
  assert.deepEqual(state.journey.L02, { read: false, practice: true });
  assert.equal(state.journey.NOPE, undefined);
});

test("normalizes malformed homework without losing a draft", () => {
  const state = normalizeState({
    profile: { name: "Ada" },
    homework: {
      H1: { code: "print(1)", checks: [{ passed: "yes", message: 4 }], attempts: "2" },
      H2: "not a record",
    },
  });
  assert.equal(state.homework.H2, undefined);
  assert.equal(state.homework.H1.code, "print(1)");
  assert.equal(state.homework.H1.hasDraft, true);
  assert.equal(state.homework.H1.attempts, 2);
  assert.deepEqual(state.homework.H1.checks, [{ name: "Check", passed: false, message: "" }]);
});

test("highlight keeps tabs and escapes markup", () => {
  const html = highlight("\tprint('x')");
  assert.ok(html.includes("\t"));
  assert.ok(html.includes("&#39;x&#39;"));
  assert.ok(!html.includes("<script"));
  assert.equal(md("Open [the lesson](#/lesson/L01)."), 'Open <a href="#/lesson/L01">the lesson</a>.');
  assert.equal(md("[safe](https://example.com)"), '<a href="https://example.com" target="_blank" rel="noopener">safe</a>');
  assert.equal(md("A variable _(noun)_ is a name."), "A variable <em>(noun)</em> is a name.");
  assert.equal(md("_Extra Python concept, offline._"), "<em>Extra Python concept, offline.</em>");
  assert.equal(md("Keep snake_case_name and `a_b_c` intact."), "Keep snake_case_name and <code>a_b_c</code> intact.");
  assert.equal(md("Open path/file_name.py."), "Open path/file_name.py.");
});

test("run output keeps stdout before stderr and traceback", () => {
  const text = resultOutput({ stdout: "one\n", stderr: "warn\n", error: "Traceback\n" });
  assert.equal(text, "one\nwarn\nTraceback");
});

test("Godot track has a complete, sequential lesson set", () => {
  assert.equal(GODOT_MODULES.length, 6);
  assert.equal(GODOT_LESSONS.length, 45);
  assert.equal(new Set(GODOT_LESSONS.map((lesson) => lesson.id)).size, 45);
  assert.deepEqual(GODOT_LESSONS.map((lesson) => lesson.number), Array.from({ length: 45 }, (_, i) => i + 1));
  assert.ok(GODOT_MODULES.every((module) => GODOT_LESSONS.some((lesson) => lesson.m === module.id)), "every stage has lessons");
  assert.equal(GODOT_TRACK.lessons, GODOT_LESSONS);
  for (const lesson of GODOT_LESSONS) {
    assert.ok(lesson.track === "godot", lesson.id);
    assert.ok(GODOT_MODULES.some((module) => module.id === lesson.m), lesson.id);
    assert.ok(ALL_LESSON_IDS.has(lesson.id), lesson.id);
  }
});

test("every Godot lesson is complete enough to teach from", () => {
  for (const lesson of GODOT_LESSONS) {
    assert.ok(lesson.title && lesson.outcome, lesson.id);
    assert.ok(lesson.body.length >= 5, `${lesson.id} body`);
    assert.ok(lesson.practice.mode === "godot", `${lesson.id} practice mode`);
    assert.ok(lesson.practice.steps.length >= 3, `${lesson.id} steps`);
    assert.ok(lesson.practice.checks.length >= 2, `${lesson.id} checks`);
    assert.ok(lesson.quiz.length >= 1, `${lesson.id} quiz`);
    assert.ok(lesson.terms.length >= 2, `${lesson.id} terms`);
    lesson.quiz.forEach((question) => {
      assert.ok(question.answer >= 0 && question.answer < question.options.length, question.q);
      assert.equal(new Set(question.options).size, question.options.length, question.q);
      assert.ok(question.why.length > 20, question.q);
    });
    const codeBlocks = lesson.body.filter((block) => block.t === "code");
    assert.ok(codeBlocks.length >= 1, `${lesson.id} code block`);
    for (const block of codeBlocks) {
      assert.equal(block.lang, "gdscript", `${lesson.id} code language`);
      assert.ok(!/^\s*def\s/m.test(block.source), `${lesson.id} uses def`);
      assert.ok(!/\byield\b/.test(block.source), `${lesson.id} uses Godot 3 yield`);
    }
    if (lesson.practice.code) {
      assert.ok(lesson.practice.code.includes("\t"), `${lesson.id} practice code uses tabs`);
    }
  }
});

test("Godot practices name their target file and keep the game chain intact", () => {
  for (const lesson of GODOT_LESSONS) {
    if (!lesson.practice.code) continue;
    assert.match(lesson.practice.fileName || "", /^[\w.-]+\.gd$/, `${lesson.id} target file`);
  }
  const byId = new Map(GODOT_LESSONS.map((lesson) => [lesson.id, lesson]));

  const g08 = byId.get("G08");
  assert.ok(g08.practice.steps.join(" ").includes("`coins`"), "G08 tells the learner to use the coins group");
  assert.ok(g08.practice.code.includes('get_nodes_in_group("coins")'), "G08 finds coins by group");

  const stateCode = byId.get("G12").body.find((block) => block.t === "code" && block.source.includes("best_score")).source;
  assert.ok(stateCode.includes("func _ready()") && stateCode.includes("load_saved()"), "G12 loads the saved best score");
  assert.ok(stateCode.includes("func save()") && stateCode.includes("func load_saved()"), "G12 autoload is complete");

  const coinCode = byId.get("G13").practice.code;
  assert.ok(coinCode.includes("signal collected"), "G13 keeps the signal");
  assert.ok(coinCode.includes("collected.emit(points)"), "G13 still scores");
  assert.ok(coinCode.includes("body_entered.connect"), "G13 still listens for the player");
  assert.ok(coinCode.includes("queue_free"), "G13 frees the coin");

  const gameCode = byId.get("G15").practice.code;
  assert.ok(gameCode.includes("reload_current_scene()"), "G15 restart works");
  assert.ok(gameCode.includes("restart_button.pressed.connect"), "G15 connects restart");
});

test("normalizes Godot marks and keeps Godot ids in progress", () => {
  const state = normalizeState({
    profile: { name: "Ada" },
    notes: { G01: "install it", NOPE: "drop" },
    bookmarks: ["G02", "NOPE"],
    quiz: { G01: { correct: 2, total: 2 } },
    godotSteps: { G01: [true, 1, "yes"], NOPE: [true] },
  });
  assert.deepEqual(state.notes, { G01: "install it" });
  assert.deepEqual(state.bookmarks, ["G02"]);
  assert.equal(state.quiz.G01.correct, 2);
  assert.deepEqual(state.godotSteps.G01, [true, false, false]);
  assert.equal(state.godotSteps.NOPE, undefined);
});

test("highlight knows GDScript keywords but leaves Python alone", () => {
  const gd = highlight("func _ready() -> void:\n\tprint(\"hi\")", "gdscript");
  assert.ok(gd.includes('tok-kw'));
  assert.ok(gd.includes('tok-bi'));
  assert.ok(highlight("var s := 'hi'", "gdscript").includes("&#39;"));
  const py = highlight("def ready():\n    print('hi')");
  assert.ok(py.includes('tok-kw'));
  assert.ok(!py.includes("func"));
});

test("every local image exists and every video thumbnail uses YouTube", () => {
  const files = [
    "js/views/home.js", "js/views/godot.js", "js/views/lesson.js",
    "js/views/track-switch.js", "js/video.js", "js/data/godot.js",
  ];
  const refs = new Set();
  for (const file of files) {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    for (const match of text.matchAll(/\.\/assets\/images\/[\w.-]+/g)) refs.add(match[0]);
  }
  assert.ok(refs.size >= 4, "the app uses real local images");
  for (const ref of refs) {
    assert.ok(existsSync(new URL(`../${ref.replace("./", "")}`, import.meta.url)), `${ref} exists`);
  }
  for (const video of [...CURATED_VIDEOS, ...GODOT_VIDEOS]) {
    assert.match(video.thumb, /^https:\/\/i\.ytimg\.com\//, `${video.id} thumbnail`);
  }
});

test("lesson support actions stay inside the lesson", () => {
  const text = readFileSync(new URL("../js/views/lesson.js", import.meta.url), "utf8");
  assert.ok(text.includes("data-help-note"), "the notes action exists");
  assert.ok(text.includes("data-open-playground"), "the playground action exists");
  assert.ok(!text.includes('href="#noteArea"'), "the notes action does not change the route");
});

test("every arcade question has a valid option index", () => {
  for (const question of ARCADE_QUESTIONS) {
    assert.ok(question.options.length >= 2, question.prompt);
    assert.ok(Number.isInteger(question.answer), question.prompt);
    assert.ok(question.answer >= 0 && question.answer < question.options.length, question.prompt);
    assert.equal(new Set(question.options).size, question.options.length, question.prompt);
  }
});

test("choice shuffling moves options and keeps the right answer", () => {
  const rightOf = (item) => item.options[item.answer];
  for (const item of ARCADE_QUESTIONS) {
    const once = shuffleChoices(item);
    assert.equal(once.options[once.answer], rightOf(item), item.prompt);
    assert.deepEqual([...once.options].sort(), [...item.options].sort(), item.prompt);
  }
  const term = ARCADE_QUESTIONS.find((item) => item.mode === "term");
  const seen = new Set();
  for (let i = 0; i < 40; i += 1) {
    const copy = shuffleChoices(term);
    assert.equal(copy.options[copy.answer], rightOf(term), "the answer index follows the right text");
    seen.add(copy.answer);
  }
  assert.ok(seen.size > 1, "the right answer does not stay in one slot");
  const termBank = [...ARCADE_QUESTIONS, ...ARCADE_GODOT.term].filter((item) => item.mode === "term");
  const seenInRounds = new Set();
  for (let i = 0; i < 30; i += 1) {
    const round = buildRound("term", "all");
    assert.equal(round.length, 6);
    for (const item of round) {
      const source = termBank.find((entry) => entry.prompt === item.prompt);
      assert.ok(source, item.prompt);
      assert.equal(item.options[item.answer], source.options[source.answer], "a built round keeps the right answer");
      seenInRounds.add(item.answer);
    }
  }
  assert.ok(seenInRounds.size > 1, "built rounds do not pin the right answer to one slot");
  const pop = ARCADE_POP[0];
  assert.equal(shuffleChoices(pop), pop, "Word Pop shuffles its own bubbles once");
});

test("Word Pop key badges renumber after a wrong pick", () => {
  const bubbles = Array.from({ length: 4 }, () => ({ disabled: false, dataset: {} }));
  renumberPopKeys(bubbles);
  assert.deepEqual(bubbles.map((bubble) => bubble.dataset.key), ["1", "2", "3", "4"]);
  bubbles[1].disabled = true;
  renumberPopKeys(bubbles);
  assert.deepEqual(bubbles.map((bubble) => bubble.dataset.key), ["1", undefined, "2", "3"]);
  assert.equal("key" in bubbles[1].dataset, false, "a disabled bubble loses its key");
  bubbles.splice(1, 1);
  renumberPopKeys(bubbles);
  assert.deepEqual(bubbles.map((bubble) => bubble.dataset.key), ["1", "2", "3"], "keys close the gap");
  const source = readFileSync(new URL("../js/views/arcade.js", import.meta.url), "utf8");
  assert.match(source, /renumberPopKeys\(stage\.querySelectorAll\("\.pop-bubble"\)\)/, "the game calls the tested helper");
  assert.match(source, /bubble\.disabled = true;\s*renumberPop\(\);/, "a wrong pick renumbers the remaining bubbles");
});

test("every arcade game and topic is complete", () => {
  const topicIds = new Set(ARCADE_TOPICS.map((topic) => topic.id));
  const modeIds = new Set(ARCADE_MODES.map((mode) => mode.id));
  assert.equal(topicIds.size, ARCADE_TOPICS.length, "topic ids are unique");
  assert.equal(modeIds.size, ARCADE_MODES.length, "game ids are unique");
  assert.ok(ARCADE_TOPICS.length >= 10, "the topic picker has range");
  assert.ok(ARCADE_MODES.length >= 7, "the arcade has seven games or more");
  for (const question of ARCADE_QUESTIONS) {
    assert.ok(modeIds.has(question.mode), question.prompt);
    assert.ok(topicIds.has(question.topic), `${question.prompt} uses a real topic`);
    assert.ok(question.why.length > 10, `${question.prompt} explains itself`);
  }
  for (const pair of ARCADE_PAIRS) {
    assert.ok(topicIds.has(pair.topic), pair.term);
    assert.ok(pair.term && pair.def, "a pair has both sides");
  }
  for (const code of ARCADE_CLOZE) {
    assert.ok(topicIds.has(code.topic), code.prompt);
    assert.ok(code.code.includes("____"), `${code.prompt} has a blank`);
    assert.ok(code.answer.length > 0, `${code.prompt} has an answer`);
  }
  for (const set of ARCADE_ORDER) {
    assert.ok(topicIds.has(set.topic), set.prompt);
    assert.ok(set.lines.length >= 2, `${set.prompt} has lines`);
    assert.equal(new Set(set.lines).size, set.lines.length, `${set.prompt} has no repeated line`);
  }
  for (const mode of ARCADE_MODES) {
    assert.ok(poolSize(mode.id, "all") >= 4, `${mode.title} can fill a round`);
  }
  for (const topic of ARCADE_TOPICS.filter((item) => item.id !== "all")) {
    for (const mode of ARCADE_MODES) {
      assert.ok(poolSize(mode.id, topic.id) >= 1, `${topic.label} has a ${mode.title} set`);
    }
  }
});

test("Memory Flip and Bug Spotter have complete rounds for every topic", () => {
  const topicIds = new Set(ARCADE_TOPICS.map((topic) => topic.id));
  assert.ok(ARCADE_SPOT.length >= 11, "Bug Spotter has a set for every topic");
  for (const item of ARCADE_SPOT) {
    assert.ok(topicIds.has(item.topic), item.prompt);
    assert.ok(Array.isArray(item.code) && item.code.length >= 2, item.prompt);
    assert.ok(Number.isInteger(item.bugLine) && item.bugLine >= 1 && item.bugLine <= item.code.length, item.prompt);
    assert.ok(item.why.length > 20, `${item.prompt} explains the bug`);
    assert.ok(item.fix && item.fix.length > 5, `${item.prompt} names the fix`);
  }
  assert.equal(buildRound("memory", "all").length, 3, "Memory Flip builds three pairs");
  assert.equal(buildRound("spot", "all").length, 6, "Bug Spotter builds six bugs");
  for (const topic of ARCADE_TOPICS.filter((item) => item.id !== "all")) {
    assert.ok(poolSize("memory", topic.id) >= 3, `${topic.label} has three Memory Flip pairs`);
    assert.equal(buildRound("memory", topic.id).length, 3, `${topic.label} Memory Flip is a full six-card board`);
    assert.ok(poolSize("spot", topic.id) >= 2, `${topic.label} has two Bug Spotter bugs`);
    assert.ok(buildRound("spot", topic.id).length >= 2, `${topic.label} Bug Spotter round has more than one bug`);
  }
  const source = readFileSync(new URL("../js/views/arcade.js", import.meta.url), "utf8");
  assert.ok(source.includes("function flipMemory"), "memory cards flip");
  assert.ok(source.includes("function pickSpot"), "Bug Spotter reads a tapped line");
  assert.ok(source.includes("spotAttempts"), "Bug Spotter also scores the fix");
  assert.ok(source.includes("arcade-playing"), "a live round hides the lobby hero so the game fits the screen");
  assert.ok(source.includes("focusMemoryCard"), "Memory Flip keeps keyboard focus after a flip");
  assert.ok(source.includes("finishing"), "Memory Flip locks the board before the result screen");
});

test("the playground can stop a run and report the caret", () => {
  const playground = readFileSync(new URL("../js/views/playground.js", import.meta.url), "utf8");
  assert.ok(playground.includes("session.stop()"), "Stop really stops the worker");
  assert.ok(playground.includes("id=\"runCode\""), "the studio has one Run button");
  assert.ok(playground.includes("onCaret"), "the status bar reads the caret");
  assert.ok(playground.includes("data-pane"), "output and input are real panes");
  const editor = readFileSync(new URL("../js/editor.js", import.meta.url), "utf8");
  assert.ok(editor.includes("bare"), "the editor can drop its own bar");
  assert.ok(editor.includes("reportCaret"), "the editor reports the caret");
  const runnerCode = readFileSync(new URL("../js/runner.js", import.meta.url), "utf8");
  assert.ok(runnerCode.includes("stop() {"), "the runner exposes stop");
});

test("a run session stops the worker on stop, cancel and dispose", async () => {
  let finish = null;
  const calls = { run: 0, stop: 0 };
  const engine = {
    run: () => {
      calls.run += 1;
      return new Promise((resolve) => { finish = resolve; });
    },
    stop: () => {
      calls.stop += 1;
      if (finish) finish({ stdout: "", stderr: "", error: "Run stopped by you.", checks: [], elapsed: 0, stopped: true });
    },
  };
  const editor = { value: "print(1)", setBusy() {}, getValue() { return this.value; } };
  const session = createRunSession(editor, engine);

  const first = session.run({ code: "print(1)" });
  assert.equal(session.busy, true);
  session.cancel();
  assert.equal(calls.stop, 1, "cancel stops the busy worker");
  assert.equal(session.busy, false);
  assert.equal((await first).status, "stale");

  session.cancel();
  assert.equal(calls.stop, 1, "cancel on an idle session leaves the worker alone");

  const second = session.run({ code: "print(1)" });
  session.stop();
  assert.equal(calls.stop, 2);
  const stopped = await second;
  assert.equal(stopped.status, "done");
  assert.equal(stopped.result.stopped, true);

  const third = session.run({ code: "print(1)" });
  session.dispose();
  assert.equal(calls.stop, 3, "dispose stops the busy worker");
  assert.equal((await third).status, "stale");
});

test("the runner can stop while Python is still loading", async () => {
  const RealWorker = globalThis.Worker;
  const realCreate = URL.createObjectURL;
  const realRevoke = URL.revokeObjectURL;
  class FakeWorker {
    static instances = [];
    static autoReady = false;
    constructor() {
      this.onmessage = null;
      this.onerror = null;
      this.terminated = false;
      FakeWorker.instances.push(this);
    }
    postMessage(msg) {
      if (msg.type === "load" && FakeWorker.autoReady) {
        queueMicrotask(() => { if (!this.terminated) this.onmessage?.({ data: { type: "ready" } }); });
      }
      if (msg.type === "run") {
        queueMicrotask(() => {
          if (this.terminated) return;
          this.onmessage?.({ data: { type: "result", id: msg.id, elapsed: 7, payload: { stdout: "ok\n", stderr: "", error: "", checks: [] } } });
        });
      }
    }
    terminate() { this.terminated = true; }
  }
  globalThis.Worker = FakeWorker;
  URL.createObjectURL = () => "blob:test";
  URL.revokeObjectURL = () => {};
  try {
    const loading = runner.run({ code: "while True: pass", timeout: 5000 });
    assert.equal(FakeWorker.instances.length, 1);
    runner.stop();
    const stopped = await loading;
    assert.equal(stopped.stopped, true, "Stop settles a run that is still loading");
    assert.equal(FakeWorker.instances[0].terminated, true, "the loading worker is terminated");

    FakeWorker.autoReady = true;
    const next = await runner.run({ code: "print('ok')", timeout: 5000 });
    assert.equal(FakeWorker.instances.length, 2, "the next run starts a fresh worker");
    assert.equal(next.stdout, "ok\n");
    assert.ok(!next.stopped);
    runner.hardReset();
  } finally {
    FakeWorker.autoReady = false;
    globalThis.Worker = RealWorker;
    URL.createObjectURL = realCreate;
    URL.revokeObjectURL = realRevoke;
  }
});

test("Daily 3 builds three valid questions and stays near the start", () => {
  const warm = buildDailyDrill([], "2026-12-13", "python");
  assert.equal(warm.length, 3);
  assert.ok(warm.every((question) => question.warmup && question.track === "python" && question.lessonNumber <= 5));
  assert.equal(new Set(warm.map((question) => question.lessonId)).size, 3);
  for (const question of warm) {
    assert.ok(question.answer >= 0 && question.answer < question.options.length, question.question);
    assert.equal(new Set(question.options).size, question.options.length, question.question);
    assert.ok(question.why.length > 10, question.question);
  }

  const godot = buildDailyDrill([], "2026-12-13", "godot");
  assert.ok(godot.every((question) => question.track === "godot" && question.lessonNumber <= 5));

  const done = buildDailyDrill(["L01", "L02", "L03"], "2026-12-13", "python");
  assert.equal(done.length, 3);
  assert.ok(done.every((question) => ["L01", "L02", "L03"].includes(question.lessonId)));
});

test("normalizes the new lock, drill and stretch state shapes", () => {
  const state = normalizeState({
    appLock: { enabled: true, hash: "abc", salt: "salt", autoLock: 999 },
    drills: { "2026-12-13": { correct: 99, total: 3, at: "now" }, bad: {} },
    stretch: { L01: [true, 1, "yes"], NOPE: [true] },
    stretchCredits: { L01: "2026-12-13", NOPE: "x" },
    quiz: { L01: { correct: 5, total: 1 } },
    settings: { dailyGoal: 999, strictMode: true, focusHome: true, showChallenge: false },
  });
  assert.equal(state.appLock.enabled, true);
  assert.equal(state.appLock.autoLock, 120);
  assert.equal(state.quiz.L01.correct, 1);
  assert.equal(state.quiz.L01.total, 1);
  const saltless = normalizeState({ appLock: { enabled: true, hash: "abc", salt: "" } });
  assert.equal(saltless.appLock.enabled, false, "a lock without a salt must not trap the user");
  assert.deepEqual(state.drills["2026-12-13"], { correct: 3, total: 3, at: "now" });
  assert.equal(state.drills.bad, undefined);
  assert.deepEqual(state.stretch.L01, [true, false, false]);
  assert.equal(state.stretch.NOPE, undefined);
  assert.deepEqual(state.stretchCredits, { L01: "2026-12-13" });
  assert.equal(state.settings.dailyGoal, 100);
  assert.equal(state.settings.strictMode, true);
  assert.equal(state.settings.focusHome, true);
  assert.equal(state.settings.showChallenge, false);
  const styled = normalizeState({ settings: { fontStyle: "technical", corner: 99, accentCustom: "#a1b2c3" } });
  assert.equal(styled.settings.fontStyle, "technical");
  assert.equal(styled.settings.corner, 30);
  assert.equal(styled.settings.accentCustom, "#a1b2c3");
  assert.equal(normalizeState({ settings: { fontStyle: "nope", corner: -4, accentCustom: "red" } }).settings.fontStyle, "editorial");
});

test("curated videos and official docs are complete", () => {
  assert.ok(CURATED_VIDEOS.length >= 6);
  assert.ok(PYTHON_DOCS.length >= 5);
  for (const doc of PYTHON_DOCS) {
    assert.ok(doc.title && doc.note, doc.title);
    assert.match(doc.url, /^https:\/\/(docs\.python\.org\/3\/|peps\.python\.org\/)/, doc.title);
  }
});

test("Refine AI helpers catch common beginner mistakes without false alarms", () => {
  assert.equal(estimateTokens(""), 0);
  assert.equal(estimateTokens("one two three four"), 5);
  const empty = analyzeCode("");
  assert.equal(empty.empty, true);
  const good = analyzeCode("for n in range(3):\n    print(n * 2)\n");
  assert.equal(good.empty, false);
  assert.deepEqual(good.findings, []);
  const bad = analyzeCode("if x = 1\nprint \"hi\"\n");
  assert.ok(bad.findings.some((finding) => finding.includes("==")));
  assert.ok(bad.findings.some((finding) => finding.toLowerCase().includes("colon")));
  assert.ok(bad.findings.some((finding) => finding.toLowerCase().includes("print")));
  assert.ok(analyzeCode("print(\"ok\"\n").findings.some((finding) => finding.toLowerCase().includes("bracket")));
  const risky = analyzeCode([
    "def add(items=[]):",
    "    if items == None:",
    "        return 0",
    "    for i in range(len(items)):",
    "        try:",
    "            print(items[i])",
    "        except:",
    "            pass",
    "    if items is 0:",
    "        return 1",
  ].join("\n"));
  assert.ok(risky.findings.some((finding) => /default value/i.test(finding)), "shared default value is flagged");
  assert.ok(risky.findings.some((finding) => /is None or is not None/.test(finding)), "== None is flagged");
  assert.ok(risky.findings.some((finding) => /enumerate/.test(finding)), "range(len()) is flagged");
  assert.ok(risky.findings.some((finding) => /bare except/.test(finding)), "bare except is flagged");
  assert.ok(risky.findings.some((finding) => /same object/.test(finding)), "is with a number literal is flagged");
  assert.ok(!risky.findings.some((finding) => /block above/.test(finding)), "a try/except block does not get a false colon warning");
  assert.deepEqual(analyzeCode("try:\n    value = int(text)\nexcept ValueError:\n    value = 0\n").findings, [], "a good try/except has no findings");
  assert.deepEqual(analyzeCode("if value != None:\n    print(value)\n").findings, ["Line 1: use is None or is not None when you check for None."]);
  assert.deepEqual(analyzeCode('print("this is 1 test")\n').findings, [], "string text is not treated as code");
  assert.deepEqual(analyzeCode('print("x == None")\n').findings, [], "None inside a string is not flagged");
  assert.deepEqual(analyzeCode('print("range(len(x))")\n').findings, [], "range(len()) inside a string is not flagged");
  assert.ok(analyzeCode("else:\n    print(1)\n").findings.some((finding) => /no matching block/.test(finding)), "a bare else is flagged");
  assert.ok(searchLibrary("lists and dictionaries").length > 0, "site search finds real lessons");
  assert.ok(searchLibrary("expense tracker").some((entry) => entry.kind === "homework"), "site search covers homework");
  const budgeted = condenseHistory([
    { role: "user", content: "first" },
    { role: "assistant", content: "second" },
    { role: "user", content: "third" },
  ], 2).messages;
  assert.deepEqual(budgeted.map((entry) => entry.content), ["third"], "the newest turn always survives the token budget");
  assert.equal(clipText("  lots   of\nspace ", 40), "lots of space");
  assert.equal(clipText("one two three four", 10), "one two…", "clipping stops on a word edge");
  assert.equal(clipText("abcdef", 4), "abc…");
  assert.equal(contextBudget({ thinking: false }), 180, "the history budget is small by default");
  assert.equal(contextBudget({ thinking: true }), 260);
  assert.equal(answerBudget({ thinking: false }), 240, "short questions get a short cap");
  assert.equal(answerBudget({ thinking: false, prompt: "review my code" }), 600, "code review gets room");
  assert.equal(answerBudget({ thinking: true, prompt: "review my code" }), 720);
  assert.equal(answerBudget({ thinking: true }), 560);
  assert.equal(shouldAnswerLocally({ localFirst: true, mode: "definition", prompt: "What is a list?" }), true, "local-first keeps a clear course answer off the API");
  assert.equal(shouldAnswerLocally({ localFirst: false, mode: "definition", prompt: "What is a list?" }), false, "local-first can be turned off");
  assert.equal(shouldAnswerLocally({ localFirst: true, mode: "guide", prompt: "What is a quokka?" }), false, "an unmatched question still goes to the cloud model");
  assert.equal(shouldAnswerLocally({ localFirst: true, mode: "definition", prompt: "What is a list?", hasImage: true }), false, "an image stays with a vision model");
  assert.equal(shouldAnswerLocally({ localFirst: true, mode: "quiz", prompt: "Quiz me on lists" }), true, "a local quiz costs no API tokens");
  assert.equal(shouldAnswerLocally({ localFirst: true, local: true, mode: "", prompt: "What is 2 + 2?" }), true, "a free local command skips the API");
  assert.equal(shouldAnswerLocally({ localFirst: true, local: true, mode: "guide", prompt: "How do I fly?" }), false, "a local guide still goes to the cloud model");
  assert.equal(shouldAnswerLocally({ localFirst: true, local: false, mode: "", prompt: "Tell me a story" }), false, "a plain cloud question stays on the API");
  assert.equal(tidyAnswer("Sure! Here is the fix.\n\n\n\nRun it."), "Here is the fix.\n\nRun it.", "a common opener and extra gaps are removed");
  assert.equal(tidyAnswer("Certainly. Use a list."), "Use a list.");
  const now = Date.now();
  const stale = pickCachedAnswer([
    { key: "old", text: "Old answer", at: now - ANSWER_CACHE_TTL - 1 },
    { key: "fresh", text: "Fresh answer", at: now - 1000 },
  ], "old", now);
  assert.equal(stale.answer, null, "an answer older than six hours is never served");
  assert.equal(stale.cache.length, 1, "the expired entry is pruned on lookup");
  assert.equal(pickCachedAnswer(stale.cache, "fresh", now).answer.text, "Fresh answer");
  const longHistory = Array.from({ length: 10 }, (_, index) => ({
    role: index % 2 ? "assistant" : "user",
    content: `${"detail ".repeat(60)}turn ${index}`,
  }));
  const condensed = condenseHistory(longHistory, 120);
  assert.ok(condensed.messages.length < longHistory.length, "the usage fixer drops old turns");
  assert.ok(condensed.messages.length <= 6, "only a few turns are sent");
  assert.ok(condensed.memory.includes("detail"), "dropped asks leave a short memory line");
  assert.ok(condensed.messages.reduce((sum, item) => sum + estimateTokens(item.content), 0) <= 120, "the condensed history stays inside its budget");
  const remote = buildChatRequest({
    model: "mock-1", system: "STABLE RULES", context: "Page: Home", memory: "asked about loops",
    style: "keep it short", history: [{ role: "assistant", content: "hi" }], content: "question",
    maxTokens: 380, thinking: false, sessionId: "s-1", endpoint: "https://openrouter.ai/api/v1",
  });
  assert.equal(remote.messages[0].content, "STABLE RULES", "stable rules stay first for the cache");
  assert.ok(remote.messages[1].content.includes("Page: Home"));
  assert.ok(remote.messages[1].content.includes("asked about loops"));
  assert.equal(remote.messages.at(-1).content, "question");
  assert.equal(remote.max_tokens, 380);
  assert.equal(remote.session_id, "s-1");
  assert.equal(remote.usage, undefined, "the deprecated usage.include flag is gone");
  const local = buildChatRequest({
    model: "mock-1", system: "STABLE", context: "Page: Home", content: "question",
    maxTokens: 380, sessionId: "s-1", endpoint: "http://127.0.0.1:18080/v1",
  });
  assert.equal(local.session_id, undefined, "session_id only goes to OpenRouter");
  assert.equal(local.usage, undefined);
  const cacheKey = answerCacheKey({ prompt: "What is a loop?", page: "home:home", track: "python", model: "m", context: "code A" });
  assert.equal(cacheKey, answerCacheKey({ prompt: "  what is a LOOP? ", page: "home:home", track: "python", model: "m", context: "code A" }), "case and space do not break a cache hit");
  assert.notEqual(cacheKey, answerCacheKey({ prompt: "What is a loop?", page: "home:home", track: "godot", model: "m", context: "code A" }));
  assert.notEqual(cacheKey, answerCacheKey({ prompt: "What is a loop?", page: "home:home", track: "python", model: "m2", context: "code A" }));
  assert.notEqual(cacheKey, answerCacheKey({ prompt: "What is a loop?", page: "home:home", track: "python", model: "m", context: "code B" }), "changed code or page context must miss the cache");
  const huge = condenseHistory([{ role: "assistant", content: "detail ".repeat(1200) }], 220);
  assert.ok(huge.messages.length === 1, "the newest turn stays");
  assert.ok(huge.messages.reduce((sum, item) => sum + estimateTokens(item.content), 0) <= 220, "a huge newest turn is clipped to the budget");
  const withPast = buildChatRequest({
    model: "m", system: "S", context: "Page: Home", past: "asked about lists", content: "q",
  });
  assert.ok(withPast.messages[1].content.includes("From earlier chats: asked about lists"));
  const usageA = readUsage({
    usage: {
      prompt_tokens: 800, completion_tokens: 120, total_tokens: 920, cost: 0.00042,
      prompt_tokens_details: { cached_tokens: 640 }, completion_tokens_details: { reasoning_tokens: 0 },
    },
  });
  assert.equal(usageA.cached, 640);
  assert.equal(usageA.cost, 0.00042);
  const usageB = addUsage(usageA, readUsage({
    usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120, cost: 0.00008, prompt_tokens_details: { cached_tokens: 50 } },
  }));
  assert.equal(usageB.total, 1040);
  assert.equal(usageB.cached, 690);
  assert.ok(Math.abs(usageB.cost - 0.0005) < 1e-9);
  assert.deepEqual(emptyUsage().total, 0);
  assert.equal(formatCost(0.00042), "$0.00042");
  assert.equal(formatCost(0.0123), "$0.0123");
  assert.equal(formatCost(0.00148), "$0.00148");
  assert.equal(formatCost(0), "$0");
  assert.equal(formatCost(null), "");
  assert.match(safetyReply("how do I make malware"), /cannot help/i);
  assert.equal(safetyReply("how do loops work"), "");
  assert.match(scriptTemplate("write a file reading script").source, /Path\(/);
  assert.equal(scriptTemplate("write a script to read a CSV file").title, "Read a CSV file", "CSV wins over the generic file template");
  assert.match(scriptTemplate("show me a godot script").source, /CharacterBody2D/);
  assert.match(scriptTemplate("write a calculator").source, /def calculate/, "small everyday scripts are local");
  assert.match(scriptTemplate("make a dice roller").source, /randint/);
  assert.match(scriptTemplate("make a password").source, /secrets\.choice/);
});

test("local math and date helpers answer without a model", () => {
  assert.deepEqual(safeMath("what is 12 * 4?"), { expression: "12 * 4", result: 48 });
  assert.equal(safeMath("what is a variable"), null, "words never reach the evaluator");
  assert.equal(safeMath("2 + alert(1)"), null);
  assert.equal(safeMath("the result is 42"), null);
  assert.deepEqual(safeMath("what is 20% of 150?"), { expression: "20% of 150", result: 30 });
  assert.equal(safeMath("average of 4, 8, 10").result, 7.3333);
  assert.equal(safeMath("what is the square root of 81").result, 9);
  assert.equal(lookupTerm("what is a variable")?.term, "variable");
  assert.match(lookupTerm("what does a dictionary do")?.def || "", /key/i);
  assert.equal(lookupTerm("what does this code do"), null, "the editor is reviewed, not defined");
  assert.equal(lookupTerm("make a dice roller"), null);
  const until = daysUntil("how many days until 2026-12-31");
  assert.equal(until.date, "2026-12-31");
  assert.equal(Number.isInteger(until.days), true);
  assert.equal(daysUntil("what is a date"), null);
  for (const prompt of [
    "can you explain a class?",
    "what does print do?",
    "what does a calculator do?",
    "what does a file do?",
    "tell me about loops",
  ]) assert.equal(isDefinitionQuestion(prompt), true, prompt);
  assert.equal(isDefinitionQuestion("make a dice roller"), false);
  assert.equal(isDefinitionQuestion("how do I make a password"), false);
  assert.equal(isDefinitionQuestion("what does this code do"), false);
});

test("local term, follow-up and endpoint helpers are precise", () => {
  const plural = lookupTerm("what are dictionaries");
  assert.ok(plural, "a plural definition question finds its term");
  assert.match(plural.term.toLowerCase(), /^dictionar/, plural.term);
  assert.equal(lookupTerm("what is a dictionary")?.term, "dictionary");
  assert.equal(lookupTerm("what does this code do"), null);
  assert.equal(isFollowUpQuestion("why?"), true);
  assert.equal(isFollowUpQuestion("tell me more."), true);
  assert.equal(isFollowUpQuestion("an example"), true);
  assert.equal(isFollowUpQuestion("why is 2 + 2 = 4"), false, "a new question is not a follow-up");
  assert.equal(isFollowUpQuestion("why is my code slow"), false);
  assert.equal(isLocalEndpoint("http://localhost:18080/v1"), true);
  assert.equal(isLocalEndpoint("http://172.16.4.2:1234/v1"), true);
  assert.equal(isLocalEndpoint("http://192.168.1.20:1234/v1"), true);
  assert.equal(isLocalEndpoint("https://api.openai.com/v1"), false);
  assert.equal(isLocalEndpoint("not a url"), false);
});

test("the offline word bank is on demand and absent from startup", async () => {
  const source = readFileSync(new URL("../js/refine-local.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /^import .*offline-(?:common|words)\.js/m, "the startup module does not import the bank");
  const bare = buildLocalModel({ lessons: LESSONS, godotLessons: GODOT_LESSONS, homework: HOMEWORK });
  assert.equal(bare.stats.offlineWords, 0, "the 1 MB bank is not loaded at startup");
  assert.equal(bare.stats.commonWords, 0, "the recognition list is not loaded at startup");
  assert.equal(localModelAnswer(bare, "What is a volcano?").mode, "guide", "no offline answer before the load");
  await loadOfflineWords(bare);
  assert.equal(bare.stats.offlineWords, 4000, "the bank loads on demand");
  assert.ok(bare.stats.commonWords >= 9000, "the recognition list loads with the bank");
  assert.equal(localModelAnswer(bare, "What is a volcano?").mode, "offline", "offline answers work after the load");
});

test("Refine Local 6 learns the course and answers its $0 cost check", () => {
  assert.equal(LOCAL_MODEL.name, "Refine Local 6");
  assert.equal(LOCAL_MODEL.apiCost, 0);
  assert.ok(localModel.stats.lessons >= 59, "both tracks are in the local model");
  assert.ok(localModel.stats.homework >= 10);
  assert.ok(localModel.stats.passages > 900, "the model has the whole course, not a sample");
  assert.ok(localModel.stats.offlineWords >= 4000, "the offline word bank is loaded");
  assert.ok(localModel.stats.commonWords >= 9000, "common English words are recognized");
  assert.ok(localModel.stats.terms > 1000);
  const check = runLocalModelCheck(localModel);
  assert.equal(check.total, LOCAL_MODEL_TESTS.length);
  assert.equal(check.answered, check.total, "every fixed cost-test question has a grounded answer");
  assert.equal(check.apiCost, 0);
  assert.equal(check.ms >= 0, true);
  const list = localModelAnswer(localModel, "What is a list?");
  assert.equal(list.kind, "definition");
  assert.match(list.text, /\*\*list\*\*/i);
  assert.match(list.sources[0], /^L/);
  assert.match(localModelAnswer(localModel, "What is an array?").text, /\*\*list\*\*/i, "a known synonym reaches the base course term");
  const loop = localModelAnswer(localModel, "How does a for loop work?");
  assert.match(loop.text, /for loop/i, "the exact loop beats a related term");
  assert.match(loop.links[0].href, /#\/lesson\/L/);
  const homework = localModelAnswer(localModel, "Where is the expense tracker homework?");
  assert.equal(homework.kind, "homework");
  assert.match(homework.text, /H8/);
  assert.match(homework.links[0].href, /#\/homework\/H8/);
  const node = localModelAnswer(localModel, "What is a node in Godot?");
  assert.match(node.text, /\*\*node\*\*/i);
  assert.match(node.links[0].href, /#\/lesson\/G/);
  const outside = localModelAnswer(localModel, "quantum chromodynamics");
  assert.equal(outside.mode, "guide", "an outside subject gets a guide, not a made-up answer");
  assert.match(outside.text, /could not match/i);
});

test("code-quality questions use one shared intent on both tracks", () => {
  assert.equal(improveIntent("How do I write faster code?"), "speed");
  assert.equal(improveIntent("How do I make my code easier to read?"), "readability");
  assert.equal(improveIntent("How can I improve my code?"), "general");
  assert.equal(improveIntent("How do I make my Godot code better?"), "general");
  assert.equal(improveIntent("How do I optimize my code?"), "speed");
  assert.equal(improveIntent("How do I speed up my code?"), "speed");
  assert.equal(improveIntent("How do I make my code less slow?"), "speed");
  assert.equal(improveIntent("How do I reduce memory usage?"), "speed");
  assert.equal(improveIntent("How do I improve performance?"), "speed");
  assert.equal(improveIntent("How do I secure my code?"), "safety");
  assert.equal(improveIntent("How do I make my code robust?"), "safety");
  assert.equal(improveIntent("How do I make my code faster to read?"), "readability");
  assert.equal(improveIntent("How do I make my code quicker to read?"), "readability");
  assert.equal(improveIntent("Write a dice roller"), null);
  assert.equal(improveIntent("How do I write a program?"), null);
  const python = localModelAnswer(localModel, "How do I write faster code?");
  assert.match(python.text, /perf_counter|timeit|measure|set or dict/i);
  assert.doesNotMatch(python.text, /total_score|one job/i, "speed advice must not answer with readability text");
  assert.match(python.links[0].href, /#\/lesson\/L/);
  const safe = localModelAnswer(localModel, "How do I make my code safer?");
  assert.match(safe.text, /validate|except|guard/i);
  assert.doesNotMatch(safe.text, /perf_counter|total_score/i);
  assert.match(safe.links[0].href, /#\/lesson\/L/);
  const readable = localModelAnswer(localModel, "How do I make my code easier to read?");
  assert.match(readable.text, /total_score|one job/i);
  const godot = localModelAnswer(localModel, "How do I make my Godot code better?");
  assert.match(godot.text, /scene|signal/i);
  assert.match(godot.links[0].href, /#\/lesson\/G/);
  const godotFast = localModelAnswer(localModel, "How do I make my Godot code faster?");
  assert.match(godotFast.text, /profil|_process|get_node|signal/i);
  assert.match(godotFast.links[0].href, /#\/lesson\/G/);
  const godotSafe = localModelAnswer(localModel, "How do I make my Godot code safer?");
  assert.match(godotSafe.text, /is_instance_valid|queue_free|valid/i);
  assert.match(godotSafe.links[0].href, /#\/lesson\/G/);
  assert.match(python.text, /```python/, "a speed answer includes a runnable example");
  assert.match(safe.text, /```python/, "a safety answer includes a runnable example");
  assert.match(readable.text, /```python/, "a readability answer includes a runnable example");
  assert.match(godot.text, /```gdscript/, "a Godot answer includes GDScript");
  assert.match(godotFast.text, /```gdscript/, "a speed Godot answer includes GDScript");
});

test("local error questions name the cause and show the smallest fix", () => {
  const name = localModelAnswer(localModel, "Why do I get a NameError: name 'score' is not defined?");
  assert.equal(name.mode, "error");
  assert.match(name.text, /\*\*NameError\*\*/);
  assert.match(name.text, /\*\*Fix:\*\*/);
  assert.match(name.text, /```python/);
  assert.ok(name.links.some((link) => link.href === "#/lesson/L31"));

  const key = localModelAnswer(localModel, "Why does my code say KeyError: 'name'?");
  assert.equal(key.mode, "error");
  assert.match(key.text, /get\(|key in/i);
  assert.ok(key.links.some((link) => link.href === "#/lesson/L22"));

  const broken = localModelAnswer(localModel, "Fix my code: for i in range(3) print(i)");
  assert.equal(broken.mode, "error");
  assert.match(broken.text, /colon/i);
  assert.match(broken.text, /```python/);

  const godot = localModelAnswer(localModel, "My Godot code says Invalid get index 'name' on base 'null instance'");
  assert.equal(godot.mode, "error");
  assert.match(godot.text, /null|node/i);
  assert.match(godot.text, /is_instance_valid\(/);
  assert.ok(godot.links.some((link) => link.href === "#/lesson/G02"));

  const module = localModelAnswer(localModel, "ModuleNotFoundError: No module named requests");
  assert.equal(module.mode, "error");
  assert.match(module.text, /```bash[\s\S]*pip install[\s\S]*```[\s\S]*Then in Python[\s\S]*```python/);

  const normal = localModelAnswer(localModel, "How do I handle errors in Python?");
  assert.equal(normal.mode, "howto", "a general error question stays with the lesson");
  assert.equal(explainCodeProblem(localModel, "What is a syntax error?"), null, "a definition question is not broken code");

  const both = localModelAnswer(localModel, "What is the difference between a KeyError and an IndexError?");
  assert.equal(both.mode, "compare", "two named errors can be compared");
  assert.match(both.text, /\*\*KeyError vs IndexError\*\*/);
  assert.match(both.text, /get\(/);
  assert.match(both.text, /out of range|len\(/);
  assert.ok((both.text.match(/```python/g) || []).length >= 2, "both errors show an example");
  assert.ok(both.links.some((link) => link.href === "#/lesson/L22"));
  assert.ok(both.links.some((link) => link.href === "#/lesson/L31"));
});

test("mixed asks answer both parts in order", () => {
  assert.deepEqual(splitMixedAsk("What is a list and what is a tuple?"), ["What is a list", "what is a tuple"]);
  assert.deepEqual(splitMixedAsk("What is the difference between a list and a tuple?"), [], "a comparison stays one question");
  assert.deepEqual(splitMixedAsk("Why does my code fail and how do I fix it?"), [], "a short follow-up is not a second subject");
  assert.deepEqual(splitMixedAsk("What is a list? It stores items in order."), [], "an explanation after a question is not a second question");

  const explained = localModelAnswer(localModel, "What is a list?\nIt stores items in order.");
  assert.equal(explained.kind, "definition", "the question is answered, not the explanation");
  assert.match(explained.text, /\*\*list\*\*/i);
  const prose = localModelAnswer(localModel, "What is a loop?\nfor each item, print it");
  assert.notEqual(prose.mode, "error", "an English sentence starting with for is not code");
  assert.match(prose.links[0].href, /#\/lesson\/(?:L1[45]|G27)/, "a broad loop question reaches a loop lesson");
  const example = localModelAnswer(localModel, "What is a for loop?\nfor example, this loop prints numbers");
  assert.notEqual(example.mode, "mixed", "an example sentence after a question is not a second question");

  const partial = localModelAnswer(localModel, "What is a quokka and how do I join a list?");
  assert.equal(partial.mode, "mixed", "an offline word and a course part are both answered");
  assert.match(partial.text, /join\(/);
  assert.match(partial.text, /quokka/i);
  assert.match(partial.text, /General English, offline/);

  const join = localModelAnswer(localModel, "How do I join two strings and how do I reverse a list?");
  assert.equal(join.mode, "mixed");
  assert.match(join.text, /join\(/i);
  assert.match(join.text, /reverse/i);
  assert.deepEqual(join.links.map((link) => link.href), ["#/lesson/L08", "#/lesson/L19"]);
  assert.ok(join.sources.length >= 2, "both parts cite course passages");
  assert.match(join.text, /```python[\s\S]*```python/, "both parts show a code example");

  const error = localModelAnswer(localModel, "What is a list and why does an IndexError happen?");
  assert.equal(error.mode, "mixed");
  assert.match(error.text, /list[\s\S]*IndexError/i);
  assert.ok(error.links.some((link) => link.href === "#/lesson/L18"));
  assert.ok(error.links.some((link) => link.href === "#/lesson/L31"));
});

test("web look-up cleans a subject and reads the public data shapes", async () => {
  assert.equal(cleanLookupQuery("What does the word obfuscate mean?"), "obfuscate");
  assert.equal(cleanLookupQuery("Who was Ada Lovelace?"), "Ada Lovelace");
  assert.equal(cleanLookupQuery("What is a quokka?"), "quokka");
  assert.equal(cleanLookupQuery("What is the capital of France?"), "capital of France");
  assert.equal(isLookupQuestion("What is a quokka?"), true);
  assert.equal(isLookupQuestion("How do I join a list?"), false);
  assert.equal(isLookupQuestion("Give me a pizza recipe."), false);
  assert.equal(canLookUpOnline("What is a quokka?"), true);
  assert.equal(canLookUpOnline("def f():\n    print(1)"), false, "code never leaves this computer");
  assert.equal(canLookUpOnline("my password is hunter2"), false, "a personal detail never leaves this computer");
  assert.match(dictionaryUrl("obfuscate"), /dictionaryapi\.dev\/api\/v2\/entries\/en\/obfuscate$/);
  assert.match(wikiSearchUrl("Ada Lovelace"), /origin=\*/);
  assert.match(wikiExtractUrl("Quokka"), /prop=extracts/);

  const dict = parseDictionary([{
    word: "obfuscate",
    meanings: [{ partOfSpeech: "verb", definitions: [
      { definition: "To make unclear.", example: "The note obfuscates the cause." },
      { definition: "To darken." },
    ] }],
  }], "obfuscate");
  assert.equal(dict.title, "Obfuscate");
  assert.equal(dict.source, "Dictionary");
  assert.match(dict.summary, /make unclear/i);
  assert.match(dict.summary, /To darken/i, "a second common sense is shown, not only the first");
  assert.match(dict.url, /en\.wiktionary\.org/);
  assert.equal(parseWikiSearch({ query: { search: [{ title: "Quokka" }] } }), "Quokka");
  const wiki = parseWikiExtract({ query: { pages: [{ title: "Quokka", extract: "The quokka is a small macropod.", fullurl: "https://en.wikipedia.org/wiki/Quokka" }] } });
  assert.equal(wiki.title, "Quokka");
  assert.match(wiki.summary, /macropod/);
  assert.equal(parseWikiExtract({ query: { pages: [{ title: "Missing", missing: true }] } }), null);

  const calls = [];
  const dictFetch = async (url) => {
    calls.push(url);
    return { ok: true, json: async () => [{ word: "obfuscate", meanings: [{ definitions: [{ definition: "To make unclear." }] }] }] };
  };
  const fact = await lookupWebFact("What does obfuscate mean?", { fetchImpl: dictFetch });
  assert.equal(fact.source, "Dictionary");
  assert.equal(calls.length, 1, "one dictionary request is enough");

  const wikiCalls = [];
  const wikiFetch = async (url) => {
    wikiCalls.push(url);
    if (url.includes("dictionaryapi")) return { ok: false };
    if (url.includes("list=search")) return { ok: true, json: async () => ({ query: { search: [{ title: "Quokka" }] } }) };
    return { ok: true, json: async () => ({ query: { pages: [{ title: "Quokka", extract: "The quokka is a small macropod.", fullurl: "https://en.wikipedia.org/wiki/Quokka" }] } }) };
  };
  const quokka = await lookupWebFact("What is a quokka?", { fetchImpl: wikiFetch });
  assert.equal(quokka.source, "Wikipedia");
  assert.equal(wikiCalls.length, 3, "dictionary, search, then the summary");
  assert.equal(await lookupWebFact("Tell me a pizza recipe", { fetchImpl: dictFetch }), null);
  assert.equal(await lookupWebFact("What is a quokka?", { fetchImpl: async () => ({ ok: false }) }), null, "a failed lookup stays local");

  let guardedCalls = 0;
  const guarded = await lookupWebFact("What is my password?", { fetchImpl: async () => { guardedCalls += 1; return { ok: false }; } });
  assert.equal(guarded, null);
  assert.equal(guardedCalls, 0, "a guarded prompt never reaches the network");

  const stalled = (url, options) => new Promise((resolve) => {
    options.signal.addEventListener("abort", () => resolve({ ok: false }));
  });
  const started = Date.now();
  const timed = await lookupWebFact("What is a quokka?", { fetchImpl: stalled, timeoutMs: 60 });
  assert.equal(timed, null);
  assert.ok(Date.now() - started < 1000, "one deadline stops a stalled lookup");
});

test("Refine Local 3 handles realistic lesson, term and homework questions", () => {
  const evaluation = runLocalModelCases(localModel);
  assert.equal(evaluation.total, 99, "the evaluation keeps 78 answered questions and 21 outside ones");
  assert.equal(evaluation.passed, evaluation.total, evaluation.results.filter((item) => !item.ok).map((item) => item.prompt).join(", "));
  const outside = new Set(LOCAL_MODEL_CASES.filter((item) => item.want === null).map((item) => item.q));
  for (const item of evaluation.results) {
    const answer = localModelAnswer(localModel, item.prompt);
    const source = LOCAL_MODEL_CASES.find((entry) => entry.q === item.prompt);
    if (source?.outside) {
      assert.equal(answer.mode, "error", `${item.prompt} gets a specific error answer`);
      assert.ok(answer.text.includes(`_${source.outside} error`), `${item.prompt} says it is outside the course`);
      assert.equal(answer.sources.length, 0, `${item.prompt} does not cite a course passage`);
      assert.equal(answer.links.length, 0, `${item.prompt} has no course link`);
      continue;
    }
    if (outside.has(item.prompt)) {
      if (answer.mode === "offline") {
        assert.match(answer.text, /General English, offline/, `${item.prompt} labels the offline answer`);
        assert.equal(answer.sources.length, 0, `${item.prompt} is not a course source`);
        assert.equal(answer.links.length, 0, `${item.prompt} has no course link`);
        continue;
      }
      assert.equal(answer.mode, "guide", `${item.prompt} gets an outside answer`);
      assert.match(answer.text, /could not match/i, `${item.prompt} says it will not guess`);
      continue;
    }
    assert.ok(answer.text.length > 60, `${item.prompt} has a real answer`);
    assert.ok(answer.sources.length > 0, `${item.prompt} cites a course passage`);
  }

  const compare = localModelAnswer(localModel, "What is the difference between a list and a tuple?");
  assert.equal(compare.mode, "compare");
  assert.match(compare.text, /mutable/i);
  assert.match(compare.text, /immutable/i);
  assert.deepEqual(compare.links.map((link) => link.href), ["#/lesson/L18", "#/lesson/L21"]);

  const howto = localModelAnswer(localModel, "How do I handle errors in Python?");
  assert.equal(howto.mode, "howto");
  assert.match(howto.text, /try\/except/i);
  assert.match(howto.text, /\*\*Do this\*\*/);
  assert.equal(howto.links[0].href, "#/lesson/L32");

  const jump = localModelAnswer(localModel, "How do I make the player jump?");
  assert.match(jump.text, /gravity/i);
  assert.match(jump.text, /\*\*Do this\*\*/);

  const card = localModelAnswer(localModel, "Where is the contact book homework?");
  assert.equal(card.kind, "homework");
  assert.match(card.text, /H7/);
  const helicopter = localModelAnswer(localModel, "how do I fly a helicopter");
  assert.equal(helicopter.mode, "guide", "no related-page guess outside the course");
  assert.match(helicopter.text, /could not match/i);

  const typo = localModelAnswer(localModel, "wht is a tupel");
  assert.equal(typo.kind, "definition");
  assert.match(typo.text, /\*\*tuple\*\*/i, "a common typo still reaches the term");

  const first = localModelAnswer(localModel, "What is a list?");
  const follow = localModelAnswer(localModel, "what about a tuple?", { topic: first.topic });
  assert.equal(follow.mode, "compare", "a short follow-up compares with the last topic");
  assert.match(follow.text, /list[\s\S]*tuple/i);

  const compareJoin = localModelAnswer(localModel, "What is the difference between a list and a tuple, and how do I join strings?");
  assert.equal(compareJoin.mode, "mixed", "a comparison plus a second question is split");
  assert.match(compareJoin.text, /list vs tuple/i);
  assert.match(compareJoin.text, /join\(/);
  assert.ok(compareJoin.links.some((link) => link.href === "#/lesson/L21"), "the tuple side is not folded away");

  const duplicates = localModelAnswer(localModel, "How do I remove duplicates?");
  assert.equal(duplicates.mode, "howto");
  assert.match(duplicates.text, /set|dict\.fromkeys/i);
  assert.equal(duplicates.links[0].href, "#/lesson/L23");

  const offlineWord = localModelAnswer(localModel, "What is a volcano?");
  assert.equal(offlineWord.mode, "offline");
  assert.match(offlineWord.text, /Volcano/);
  assert.match(offlineWord.text, /mountain|hot rock|ash/i);
  assert.match(offlineWord.text, /General English, offline/);
  assert.equal(offlineWord.sources.length, 0);

  const grade = localModelAnswer(localModel, "What is a grade?");
  assert.equal(grade.mode, "offline");
  assert.match(grade.text, /mark|score/i);

  const pint = localModelAnswer(localModel, "What is a pint?");
  assert.equal(pint.mode, "offline");
  assert.match(pint.text, /litre|liter|0\.47|0\.57/i);
  assert.match(OFFLINE_WORDS.computer[0].d, /machine|data|instruction/i);

  const menu = localModelAnswer(localModel, "How do I make a menu in Godot and how do I save a score?");
  assert.equal(menu.mode, "mixed", "both the menu and the save half are answered");
  assert.match(menu.text, /CanvasLayer/);
  assert.match(menu.text, /save|score/i);
  assert.ok(menu.links.some((link) => link.href === "#/lesson/G11"));
  assert.ok(menu.links.some((link) => link.href === "#/lesson/G12"));

  for (const prompt of ["What is a NameError in Java?", "What is a NullPointerException in Python?", "What is out_of_range in Python?"]) {
    const wrongLanguage = localModelAnswer(localModel, prompt);
    assert.equal(wrongLanguage.mode, "guide", `${prompt} must not get the wrong language error table`);
    assert.match(wrongLanguage.text, /could not match/i, `${prompt} says it will not guess`);
  }

  const quokka = localModelAnswer(localModel, "What is a quokka?");
  assert.equal(quokka.mode, "offline");
  assert.match(quokka.text, /marsupial|Australia/i);

  const genericFix = localModelAnswer(localModel, "How do I fix my code?");
  assert.match(genericFix.text, /I need the error/i, "a generic fix request asks for the error");
  assert.doesNotMatch(genericFix.text, /prove your code works/i);

  const cppGuide = localModelAnswer(localModel, "What is a syntax error in C++?");
  assert.equal(cppGuide.mode, "guide");
  assert.match(cppGuide.text, /C\+\+/);
  const javaGuide = localModelAnswer(localModel, "What is a list in Java?");
  assert.equal(javaGuide.mode, "guide");
  assert.match(javaGuide.text, /Java/);
});

test("harder mixed questions keep both halves", () => {
  const saveJson = localModelAnswer(localModel, "How do I open a file and how do I save JSON?");
  assert.equal(saveJson.mode, "mixed");
  assert.match(saveJson.text, /json\.dump/);
  assert.ok(saveJson.links.some((link) => link.href === "#/lesson/L33"));
  assert.ok(saveJson.links.some((link) => link.href === "#/lesson/L34"));

  const listSort = localModelAnswer(localModel, "What is a list and how do I sort it?");
  assert.equal(listSort.mode, "mixed");
  assert.match(listSort.text, /scores\.sort\(\)/);
  assert.ok(listSort.links.some((link) => link.href === "#/lesson/L18"));
  assert.ok(listSort.links.some((link) => link.href === "#/lesson/L19"));

  const listAdd = localModelAnswer(localModel, "What is a list and how do I add to it?");
  assert.equal(listAdd.mode, "mixed");
  assert.match(listAdd.text, /append/);
  assert.ok(listAdd.links.some((link) => link.href === "#/lesson/L19"));

  const sortReverse = localModelAnswer(localModel, "How do I sort a list and how do I reverse it?");
  assert.equal(sortReverse.mode, "mixed");
  assert.match(sortReverse.text, /scores\.sort\(\)/);
  assert.match(sortReverse.text, /items\.reverse\(\)/);

  const three = localModelAnswer(localModel, "How do I remove duplicates and how do I sort a list and how do I reverse it?", { topic: saveJson.topic });
  assert.equal(three.mode, "mixed");
  assert.match(three.text, /3 parts/);
  assert.match(three.text, /Remove duplicates[\s\S]*scores\.sort\(\)[\s\S]*items\.reverse\(\)/);

  const partialThree = localModelAnswer(localModel, "How do I remove duplicates and how do I sort a list and how do I fly a helicopter?");
  assert.equal(partialThree.mode, "mixed");
  assert.match(partialThree.text, /2 of 3 parts answered/);
  assert.match(partialThree.text, /Part 3[\s\S]*could not match[\s\S]*helicopter/i);

  const middleMissing = localModelAnswer(localModel, "How do I remove duplicates and how do I fly a helicopter and how do I sort a list?");
  assert.equal(middleMissing.mode, "mixed");
  assert.match(middleMissing.text, /2 of 3 parts answered/);
  assert.match(middleMissing.text, /Part 2[\s\S]*could not match[\s\S]*helicopter/i);
  assert.match(middleMissing.text, /Part 3[\s\S]*scores\.sort\(\)/);

  const wordAndCode = localModelAnswer(localModel, "What is a volcano and how do I join a list?");
  assert.equal(wordAndCode.mode, "mixed");
  assert.match(wordAndCode.text, /General English, offline/);
  assert.match(wordAndCode.text, /join\(/);

  const bothErrors = localModelAnswer(localModel, "C++ error: expected ';' before '}' token, and Java NullPointerException");
  assert.equal(bothErrors.mode, "compare");
  assert.match(bothErrors.text, /C\+\+ error\. This answer is outside/);
  assert.match(bothErrors.text, /Java error\. This answer is outside/);
  assert.equal(bothErrors.sources.length, 0);
});

test("Godot videos are real, curated and embeddable", () => {
  assert.ok(GODOT_VIDEOS.length >= 3);
  assert.equal(GODOT_VIDEOS[0].id, "godot-brackeys");
  assert.equal(GODOT_VIDEOS[0].url, "https://www.youtube.com/watch?v=LOhfqjmasi0");
  for (const video of GODOT_VIDEOS) {
    assert.ok(video.title && video.channel && video.note, video.id);
    assert.match(video.thumb, /^https:\/\/i\.ytimg\.com\/vi\/[\w-]+\/(hq|maxres)default\.jpg$/);
    assert.match(video.embed, /^https:\/\/www\.youtube-nocookie\.com\/embed\/[\w-]+$/);
    assert.match(video.url, /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]+$/);
  }
});

test("the Godot timetable builds Godot sessions in order", () => {
  const sessions = buildPlan(GODOT_LESSONS, { start: "2026-12-14" });
  assert.ok(sessions.length >= 1);
  assert.equal(sessions[0].date, "2026-12-14");
  assert.deepEqual(sessions[0].ids, GODOT_LESSONS.slice(0, 3).map((lesson) => lesson.id));
  assert.equal(sessions[0].minutes, GODOT_LESSONS.slice(0, 3).reduce((sum, lesson) => sum + lesson.minutes, 0));
  const all = sessions.flatMap((session) => session.ids);
  assert.deepEqual(all, GODOT_LESSONS.slice(0, all.length).map((lesson) => lesson.id));
  const state = normalizeState({ timetable: { track: "godot" } });
  assert.equal(state.timetable.track, "godot");
  assert.equal(normalizeState({ timetable: { track: "nope" } }).timetable.track, "python");
  const originalMinutes = s.timetable.minutes;
  s.timetable.minutes = 45;
  const longer = buildPlan(GODOT_LESSONS, { start: "2026-12-14" });
  s.timetable.minutes = originalMinutes;
  assert.equal(longer[0].ids.length, 4, "45-minute sessions hold four short lessons");
});

test("the course question bank routes titles, quizzes, steps and terms", () => {
  assert.ok(localModel.stats.training >= 251, "objectives and practice steps are in the question bank");
  assert.ok(localModel.stats.quizzes >= 74, "every lesson quiz is in the quiz map");

  const title = localModelAnswer(localModel, "What should I learn in Numbers?");
  assert.ok(title.links.some((link) => link.href === "#/lesson/L06"));
  assert.match(title.text, /Numbers/i);
  const titleCover = localModelAnswer(localModel, "What does the What programming actually means lesson cover?");
  assert.ok(titleCover.links.some((link) => link.href === "#/lesson/L01"));
  assert.match(titleCover.text, /What programming actually means/i);

  const quiz = localModelAnswer(localModel, "When does a finally block run?");
  assert.equal(quiz.mode, "quiz");
  assert.ok(quiz.links.some((link) => link.href === "#/lesson/L32"));
  assert.match(quiz.text, /finally/i);

  const homework = localModelAnswer(localModel, "Where is the contact book homework?");
  assert.ok(homework.links.some((link) => link.href === "#/homework/H7"));
  assert.match(homework.text, /H7/);
  const shortHomework = localModelAnswer(localModel, "Find the contact book homework.");
  assert.ok(shortHomework.links.some((link) => link.href === "#/homework/H7"), "a short homework title reaches H7");
  const expenseHomework = localModelAnswer(localModel, "Find the expense tracker homework.");
  assert.ok(expenseHomework.links.some((link) => link.href === "#/homework/H8"), "a short homework title reaches H8");

  const camel = localModelAnswer(localModel, "What is CharacterBody2D in Godot?");
  assert.ok(camel.links.some((link) => link.href === "#/lesson/G05"));
  assert.match(camel.text, /CharacterBody2D/);

  const fileMode = localModelAnswer(localModel, "Give me the meaning of file mode.");
  assert.ok(fileMode.links.some((link) => link.href === "#/lesson/L33"));
  assert.match(fileMode.text, /file mode/i);
  const string = localModelAnswer(localModel, "Give me the meaning of string.");
  assert.ok(string.links.some((link) => link.href === "#/lesson/L07"));
  assert.match(string.text, /\*\*string\*\*/i);

  const objective = localModelAnswer(localModel, "How can I read the last line of a traceback for the diagnosis?");
  assert.ok(objective.links.some((link) => link.href === "#/lesson/L31"));
  assert.match(objective.text, /read the last line of a traceback/i, "the exact objective is in the answer");
  assert.match(objective.text, /\*\*Do this\*\*/);
  const step = localModelAnswer(localModel, "How can I add an item to the end of a list with append?");
  assert.ok(step.links.some((link) => link.href === "#/lesson/L19"));
  assert.match(step.text, /\*\*Do this\*\*/);

  const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(packageJson.scripts["train:local"], "node scripts/train-local-model.mjs");
  assert.ok(existsSync(new URL("../scripts/train-local-model.mjs", import.meta.url)), "the question-bank harness exists");
});

test("Refine Local 3 adds checked concepts, recipes and Godot export", () => {
  assert.ok(localModel.stats.extraConcepts >= 22, "extra concepts are counted");
  assert.ok(localModel.stats.concepts >= 200, "the concept index grew");

  const concepts = [
    ["What is a decorator?", "**decorator**", "#/lesson/L25"],
    ["What is a generator?", "**generator**", "#/lesson/L24"],
    ["What is a closure?", "**closure**", "#/lesson/L28"],
    ["What is recursion?", "**recursion**", "#/lesson/L25"],
    ["What is a race condition?", "**race condition**", ""],
    ["What is a shallow copy?", "**shallow copy**", "#/lesson/L19"],
    ["What is a deep copy?", "**deep copy**", "#/lesson/L19"],
    ["What is a linter?", "**linter**", "#/lesson/L30"],
    ["What is pip?", "**pip**", "#/lesson/L41"],
    ["What is an API?", "**API**", "#/lesson/L34"],
    ["What is a thread?", "**thread**", ""],
    ["What is refactoring?", "**refactoring**", "#/lesson/L30"],
    ["What is a call stack?", "**call stack**", "#/lesson/L31"],
    ["What is duck typing?", "**duck typing**", "#/lesson/L36"],
    ["What is hashable?", "**hashable**", "#/lesson/L23"],
    ["What is a unit test?", "**unit test**", "#/lesson/L42"],
    ["What is a package?", "**package**", "#/lesson/L35"],
    ["What is yield?", "**yield**", "#/lesson/L24"],
  ];
  for (const [prompt, heading, href] of concepts) {
    const answer = localModelAnswer(localModel, prompt);
    assert.equal(answer.kind, "concept", prompt);
    assert.equal(answer.mode, "definition", prompt);
    assert.ok(answer.text.includes(heading), `${prompt} shows its own heading`);
    assert.match(answer.text, /```(?:python|bash)/, `${prompt} has a runnable example`);
    assert.ok(answer.text.includes("_Extra Python concept, offline._"), `${prompt} has the extra label`);
    if (href) assert.ok(answer.links.some((link) => link.href === href), `${prompt} links ${href}`);
    else assert.equal(answer.links.length, 0, `${prompt} has no forced lesson link`);
  }

  const generator = localModelAnswer(localModel, "What is a generator?");
  assert.match(generator.text, /yield/i);
  assert.doesNotMatch(generator.text, /vapor|apparatus/i, "a generator is not a dictionary vapour apparatus");
  assert.ok(generator.text.includes("Extra Python concept, offline."), "curated generator answer is labelled");
  const race = localModelAnswer(localModel, "What is a race condition?");
  assert.match(race.text, /threads or processes/i);
  assert.match(race.text, /timing/i);
  assert.doesNotMatch(race.text, /\*\*condition\*\*/i, "race condition does not fall back to a generic condition");
  const howtoConcept = localModelAnswer(localModel, "How do I use a decorator?");
  assert.equal(howtoConcept.kind, "concept", "a how-to about an extra concept still shows its example");
  assert.match(howtoConcept.text, /@shout/);

  const aliases = [
    ["What is a regular expression?", "regular expression"],
    ["What is regexp?", "regular expression"],
    ["What is asynchronous programming?", "async and await"],
    ["What is Big O notation?", "O(1)"],
    ["What is a dict?", "**dictionary**"],
  ];
  for (const [prompt, wanted] of aliases) {
    const answer = localModelAnswer(localModel, prompt);
    assert.ok(answer.text.includes(wanted), `${prompt} reaches ${wanted}`);
  }
  const bigO = localModelAnswer(localModel, "What is Big O notation?");
  assert.equal(bigO.kind, "concept");
  assert.match(bigO.text, /O\(n log n\)/);

  const deepShallow = localModelAnswer(localModel, "What is the difference between deep copy and shallow copy?");
  assert.equal(deepShallow.mode, "compare");
  assert.match(deepShallow.text, /deep copy vs shallow copy/);
  assert.match(deepShallow.text, /nested object/i);
  assert.match(deepShallow.text, /shares the inner objects/);

  const recipes = [
    ["How do I check if a string is a palindrome?", "def is_palindrome", "#/lesson/L08"],
    ["How do I swap two variables?", "a, b = b, a", "#/lesson/L21"],
    ["How do I merge two dictionaries?", "defaults | overrides", "#/lesson/L22"],
    ["How do I flatten a nested list?", "def flatten", "#/lesson/L17"],
    ["How do I count words in a file?", "Counter(words)", "#/lesson/L22"],
    ["How do I sort a dictionary by value?", "scores.items()", "#/lesson/L20"],
    ["How do I reverse a string?", "text[::-1]", "#/lesson/L08"],
    ["How do I find the average of a list?", "sum(scores)", "#/lesson/L19"],
    ["How do I check if a number is even or odd?", "number % 2", "#/lesson/L06"],
    ["How do I handle a missing file?", "except FileNotFoundError:", "#/lesson/L33"],
    ["How do I sort a list of tuples?", "key=lambda pair: pair[1]", "#/lesson/L21"],
    ["How do I check if a file exists?", "path.exists()", "#/lesson/L33"],
    ["How do I round a number to 2 decimals?", "round(price, 2)", "#/lesson/L06"],
    ["How do I make a list of squares?", "[n * n for n in range(1, 6)]", "#/lesson/L24"],
  ];
  for (const [prompt, wanted, href] of recipes) {
    const answer = localModelAnswer(localModel, prompt);
    assert.equal(answer.mode, "howto", prompt);
    assert.equal(answer.kind, "lesson", prompt);
    assert.ok(answer.text.includes(wanted), `${prompt} shows ${wanted}`);
    assert.ok(answer.text.includes("```python"), `${prompt} has runnable code`);
    assert.ok(answer.text.includes("Closest lesson:"), `${prompt} points to a lesson`);
    assert.ok(answer.links.some((link) => link.href === href), `${prompt} links ${href}`);
  }

  const exportAnswer = localModelAnswer(localModel, "How do I export a Godot game?");
  assert.equal(exportAnswer.mode, "howto");
  assert.equal(exportAnswer.kind, "lesson");
  assert.match(exportAnswer.text, /Manage Export Templates/);
  assert.match(exportAnswer.text, /Windows Desktop/);
  assert.ok(exportAnswer.links.some((link) => link.href === "#/lesson/G14"), "export reaches the Windows export lesson");
  assert.ok(!exportAnswer.links.some((link) => link.href === "#/lesson/G04"), "export does not land on @export");
  const exportKeyword = localModelAnswer(localModel, "What is @export in Godot?");
  assert.match(exportKeyword.text, /@export/);
  assert.ok(exportKeyword.links.some((link) => link.href === "#/lesson/G04"));

  const confused = localModelAnswer(localModel, "I do not understand loops");
  assert.equal(confused.mode, "howto");
  assert.ok(confused.links.some((link) => link.href === "#/lesson/L14"));
  assert.match(confused.text, /```python/);
  const confusedList = localModelAnswer(localModel, "I don't understand list comprehensions");
  assert.match(confusedList.text, /\*\*list comprehension\*\*/i);
  assert.ok(confusedList.links.some((link) => link.href === "#/lesson/L24"));

  const sortDicts = localModelAnswer(localModel, "How do I sort dictionaries by value?");
  assert.equal(sortDicts.mode, "howto");
  assert.ok(sortDicts.text.includes("scores.items()"));
  const sortRows = localModelAnswer(localModel, "How do I sort a list of dictionaries by value?");
  assert.equal(sortRows.mode, "howto");
  assert.match(sortRows.text, /Sort a list of dictionaries/);
  assert.ok(sortRows.text.includes('key=lambda row: row["score"]'));
  const explainFlatten = localModelAnswer(localModel, "Explain flatten in Python");
  assert.equal(explainFlatten.mode, "howto");
  assert.ok(explainFlatten.text.includes("def flatten"));

  const threadAsync = localModelAnswer(localModel, "What is the difference between a thread and async?");
  assert.equal(threadAsync.mode, "compare");
  assert.match(threadAsync.text, /\*\*thread vs async\*\*/);
  assert.equal(threadAsync.links.length, 0, "two lesson-less concepts do not invent a lesson link");
  const raceThread = localModelAnswer(localModel, "What is the difference between a race condition and a thread?");
  assert.equal(raceThread.mode, "compare");
  assert.match(raceThread.text, /\*\*race condition vs thread\*\*/);
  assert.doesNotMatch(raceThread.text, /\*\*condition\*\*/i, "a phrase does not compare its shorter nested term");
  assert.ok(raceThread.links.every((link) => link.href && link.label.trim().length > 5), "no empty comparison links");
  assert.ok(!raceThread.links.some((link) => link.href === "#/lesson/L12"), "the condition lesson is not dragged in");
  const threadList = localModelAnswer(localModel, "What is the difference between a thread and a list?");
  assert.equal(threadList.mode, "compare");
  assert.deepEqual(threadList.links, [{ label: "Open Lists: one name, many values", href: "#/lesson/L18" }]);

  const godotGenerator = localModelAnswer(localModel, "What is a generator in Godot?");
  assert.equal(godotGenerator.mode, "guide", "a Python concept asked on the Godot track is not a Python example");
  assert.match(godotGenerator.text, /Python concept/);
  assert.equal(godotGenerator.webQuery, false, "a track note is not replaced by web look-up");
  assert.ok(!godotGenerator.text.includes("```python"), "no Python code on the Godot track");
  const godotClosure = localModelAnswer(localModel, "How do I use a closure in Godot?");
  assert.equal(godotClosure.mode, "guide");
  assert.match(godotClosure.text, /Python concept/);

  const pythonExport = localModelAnswer(localModel, "How do I export a build in Python?");
  assert.notEqual(pythonExport.mode, "howto", "a Python build is not a Godot export");
  assert.ok(!pythonExport.links.some((link) => link.href === "#/lesson/G14"));
  const godotScene = localModelAnswer(localModel, "How do I export a Godot scene?");
  assert.equal(godotScene.mode, "howto");
  assert.ok(godotScene.links.some((link) => link.href === "#/lesson/G14"), "exporting a Godot scene reaches the export lesson");
  assert.match(godotScene.text, /Manage Export Templates/);
  const greyed = localModelAnswer(localModel, "Why is Export greyed out in Godot?");
  assert.equal(greyed.mode, "howto");
  assert.match(greyed.text, /export templates are missing/i);
  assert.ok(greyed.links.some((link) => link.href === "#/lesson/G14"));

  const firstGame = localModelAnswer(localModel, "How do I make a game in Godot?");
  assert.equal(firstGame.mode, "howto");
  assert.match(firstGame.text, /CharacterBody2D/);
  assert.ok(firstGame.links.some((link) => link.href === "#/lesson/G01"));
  assert.ok(firstGame.links.some((link) => link.href === "#/lesson/G15"));
  const button = localModelAnswer(localModel, "How do I add a button in Godot?");
  assert.equal(button.mode, "howto");
  assert.match(button.text, /pressed\.connect/);
  assert.ok(button.links.some((link) => link.href === "#/lesson/G11"));
  const htmlButton = localModelAnswer(localModel, "How do I add a button in HTML?");
  assert.notEqual(htmlButton.mode, "howto", "a web button is not answered with Godot code");
  assert.ok(!htmlButton.text.includes("pressed.connect"), "Godot button code stays on the Godot track");
  const debugPlan = localModelAnswer(localModel, "How do I debug my code?");
  assert.equal(debugPlan.mode, "howto");
  assert.match(debugPlan.text, /last line/i);
  assert.ok(debugPlan.links.some((link) => link.href === "#/lesson/L43"));
  const practiceTopics = [
    ["lists", "L19", "Shopping list cleanup"],
    ["functions", "L27", "Build a score formatter"],
    ["loops", "L15", "Vowel hunter"],
    ["dicts", "L22", "Safe stock lookup"],
    ["strings", "L08", "Clean name badge"],
    ["files", "L33", "Two-line notebook"],
    ["errors", "L32", "Friendly number input"],
    ["classes", "L36", "Book card"],
    ["Godot", "G05", "Move the player"],
  ];
  for (const [topic, lesson, title] of practiceTopics) {
    const practice = localModelAnswer(localModel, `Give me a practice task for ${topic}`);
    assert.equal(practice.mode, "howto", `${topic} practice task is a how-to answer`);
    assert.ok(practice.text.includes(`Practice task: ${title}`), `${topic} gets its own task (got ${JSON.stringify(practice.text.slice(0, 80))})`);
    assert.ok(practice.links.some((link) => link.href === `#/lesson/${lesson}`), `${topic} task links lesson ${lesson}`);
    if (topic === "Godot") {
      assert.match(practice.text, /```gdscript/);
      assert.match(practice.text, /func _physics_process/);
      assert.ok(!practice.text.includes("```python"), "Godot practice starter is not labelled Python");
    } else {
      assert.match(practice.text, /```python/);
    }
  }
  const practice = localModelAnswer(localModel, "Give me a practice task for functions");
  assert.equal(practice.mode, "howto");
  assert.match(practice.text, /Practice task/);
  assert.match(practice.text, /def is_even/);
  assert.ok(practice.links.some((link) => link.href === "#/lesson/L27"));
  const refineSource = readFileSync(new URL("../js/refine.js", import.meta.url), "utf8");
  assert.ok(refineSource.includes("quizLessonFor"), "quiz me works beyond the current lesson");
  assert.ok(refineSource.includes("localFirst"), "local-first routing is wired into the panel");
  assert.ok(refineSource.includes("refineLocalFirstPref"), "local-first can be switched off in settings");
  assert.ok(refineSource.includes("refineUsageLocal"), "usage shows what local-first saved");

  assert.equal(localModelAnswer(localModel, "What is a list in Java?").mode, "guide", "extra concepts do not bypass the language guard");
});

test("the shell has a boot cover and the new feature modules exist", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.ok(html.includes('id="boot"'));
  assert.ok(html.includes("bootReload"));
  // The CSP has no 'unsafe-inline': the boot helpers must live in external files.
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), "no inline scripts in index.html");
  assert.ok(!/\son[a-z]+\s*=\s*["']/i.test(html), "no inline event handlers in index.html");
  assert.ok(html.includes('src="./assets/boot-restore.js"'));
  const bootFallback = readFileSync(new URL("../assets/boot-fallback.js", import.meta.url), "utf8");
  assert.ok(bootFallback.includes("Still loading"), "the slow-load message lives in the boot fallback script");
  assert.ok(bootFallback.includes('addEventListener("click"') && bootFallback.includes("window.location.reload()"), "the Reload button works without an inline handler");
  for (const file of ["js/drill.js", "js/data/drills.js", "js/refine.js", "js/refine-core.js", "js/refine-local.js"]) {
    assert.ok(existsSync(new URL(`../${file}`, import.meta.url)), file);
  }
  assert.ok(html.includes('id="refineRoot"'));
  assert.ok(html.includes('id="refineBtn"'));
  assert.ok(html.includes('id="refineScrim"'));
  assert.ok(html.includes('id="i-cube"'));
  assert.ok(html.includes('id="i-image"'));
  const settings = readFileSync(new URL("../js/views/settings.js", import.meta.url), "utf8");
  assert.ok(settings.includes("strictMode"));
  assert.ok(settings.includes("dailyGoal"));
  const lesson = readFileSync(new URL("../js/views/lesson.js", import.meta.url), "utf8");
  assert.ok(lesson.includes("data-stretch"));
  assert.ok(lesson.includes("data-fc"));
  assert.ok(lesson.includes("focusBtn"));
  assert.ok(lesson.includes("refineLessonBtn"));
  assert.ok(lesson.includes("lesson-journey"), "the lesson has a visible journey rail");
  assert.ok(lesson.includes("data-journey"), "journey steps jump to the right section");
  assert.ok(lesson.includes('markJourney(lesson.id, "read")'), "Read is stored when the prose is read");
  assert.ok(lesson.includes('markJourney(lesson.id, "practice")'), "Practice is stored only after real checks");
  assert.ok(lesson.includes("paintJourney"), "journey states repaint after actions");
  assert.ok(lesson.includes("proseEndReached"), "Read waits for the end of the prose");
  assert.ok(lesson.includes("READ_DWELL_MS"), "a short dwell stops an instant jump");
  assert.ok(lesson.includes("readableNow"), "Read can complete in the focused preview");
  assert.ok(lesson.includes("hasFocus"), "a focused, hidden preview still counts as readable");
  assert.ok(!lesson.includes("setTimeout(markRead, 9000)"), "a fixed timer alone no longer marks Read");
  const css = readFileSync(new URL("../assets/styles.css", import.meta.url), "utf8");
  assert.match(css, /@keyframes refineDrift/, "the AI buttons have real motion");
  assert.match(css, /\.lj-step\.done/, "completed journey steps have their own state");
  assert.match(css, /\.refine-btn, \.refine-side[\s\S]{0,220}animation: none !important;/, "the AI motion respects reduced motion");
  const playground = readFileSync(new URL("../js/views/playground.js", import.meta.url), "utf8");
  assert.ok(playground.includes("refinePlay"));
  const homework = readFileSync(new URL("../js/views/homework.js", import.meta.url), "utf8");
  assert.ok(homework.includes("refineHw"));
  assert.ok(settings.includes("openRefineSettings"));
  assert.ok(settings.includes("appearance-preview"), "settings shows a live preview");
  assert.ok(settings.includes("data-font-style"), "settings exposes type choices");
  assert.ok(settings.includes("data-color='accentCustom'") || settings.includes('data-color="accentCustom"'), "settings exposes a custom accent");
  const stateSource = readFileSync(new URL("../js/state.js", import.meta.url), "utf8");
  assert.ok(stateSource.includes("python-studio.refine"), "Erase all removes the key, chats and cache");
  const checker = readFileSync(new URL("../scripts/check-openrouter.mjs", import.meta.url), "utf8");
  assert.ok(!checker.includes("include: true"), "the real check uses the current OpenRouter usage contract");
  const refine = readFileSync(new URL("../js/refine.js", import.meta.url), "utf8");
  assert.ok(refine.includes("refine-skills"), "Refine AI exposes a skills panel");
  assert.ok(refine.includes("refineThinking"), "Refine AI exposes thinking mode");
  assert.ok(refine.includes("contextPacket"), "Refine AI builds a compact context");
  assert.ok(refine.includes("condenseHistory"), "the usage fixer condenses old context");
  assert.ok(refine.includes("refineFixer"), "the panel shows the always-on usage fixer");
  assert.ok(!refine.includes("refineSaver"), "the saver toggle is gone");
  assert.ok(refine.includes("buildChatRequest"), "request shaping lives in the tested core");
  assert.ok(refine.includes("finish_reason"), "a cut-off reply is detected and retried");
  assert.ok(refine.includes("readUsage"), "the real usage block is read");
  assert.ok(refine.includes("formatCost"), "each answer shows its real cost");
  assert.ok(refine.includes("refineMemory"), "memory is visible in the panel");
  assert.ok(refine.includes("refineTabs"), "Python and Godot have separate chat tabs");
  assert.ok(refine.includes("settings-open") && refine.includes("skills-open"), "settings and skills take the panel cleanly");
  assert.ok(refine.includes("answerCacheKey"), "a repeated ask can reuse a saved answer");
  assert.ok(refine.includes("Answer cache"), "the cache can be cleared from settings");
  assert.ok(existsSync(new URL("../scripts/check-openrouter.mjs", import.meta.url)), "the real usage check script exists");
  assert.match(css, /\.refine-usage-card/, "the usage card has styles");
  assert.match(css, /\.refine-send/, "the composer has a real send button");
  assert.match(css, /\.refine-tab\b/, "the chat tabs have styles");
  assert.match(css, /\.refine-code-block/, "code blocks have a polished frame");
  assert.ok(refine.includes("refineProvider"), "Refine AI has provider presets");
  assert.ok(refine.includes("refine-local.js"), "Refine AI loads the local course model");
  assert.ok(refine.includes("Refine Local 6"), "the local model is named in the panel");
  assert.ok(refine.includes("data-refine-local-test"), "settings has the local cost test");
  assert.ok(refine.includes("modelHit.mode"), "a comparison or how-to answer comes before the term lookup");
  assert.ok(refine.includes('target="_blank" rel="noopener"'), "an online source opens safely in a new tab");
  assert.equal((refine.match(/web: message\.web === true/g) || []).length, 2, "the web label survives a saved chat");
  assert.ok(refine.includes("From the web:"), "a mixed answer can gain the missing online part");
  assert.ok(refine.includes("\"compare\", \"howto\", \"example\", \"homework\""), "the rich local intents are routed first");
  assert.ok(refine.includes("\"definition\", \"topic\""), "a term definition uses the richer local answer too");
  assert.ok(refine.includes("explicitSearch"), "an explicit search command still opens site results");
  assert.ok(existsSync(new URL("../scripts/test-local-model.mjs", import.meta.url)), "the local cost test script exists");
  const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(packageJson.scripts["test:local"], "node scripts/test-local-model.mjs");
  assert.equal(packageJson.scripts["test:stress"], "node scripts/stress-local-model.mjs");
  assert.ok(existsSync(new URL("../scripts/stress-local-model.mjs", import.meta.url)), "the stress check script exists");
  assert.ok(existsSync(new URL("../scripts/stress-ui.mjs", import.meta.url)), "the browser stress helper exists");
  assert.match(css, /\.refine-model-row/, "the model row has its own polish");
  assert.ok(refine.includes("[data-refine-test]"), "the connection can be tested");
  assert.ok(refine.includes("[data-refine-models]"), "the model list can be loaded");
  assert.match(css, /\.refine-fixer/, "the usage fixer has styles");
  assert.ok(!css.includes(".refine-saver"), "the saver styles are gone");
  const video = readFileSync(new URL("../js/video.js", import.meta.url), "utf8");
  assert.ok(video.includes("GODOT_VIDEOS"));
  assert.ok(video.includes("videosForLesson"), "the Videos tab shows picks for this lesson");
  assert.ok(video.includes("docsForLesson"), "the Docs tab shows docs for this lesson");
  assert.ok(video.includes("For this lesson"), "lesson videos have their own group heading");
  assert.ok(video.includes("Full courses"), "full courses stay listed below lesson videos");
  assert.ok(video.includes("data-try-step"), "the walkthrough can send a step to the playground");
  assert.ok(video.includes("runnable: block.run !== false"), "walkthrough steps keep the lesson's run flag");
  assert.ok(video.includes("this.tryBtn.hidden"), "Try this step hides on steps that cannot run");
  assert.ok(video.includes("step?.runnable"), "the Try this step click re-checks runnability");
  assert.match(css, /\.video-foot \.link-btn\[hidden\]/, "a hidden Try this step button stays hidden");
  assert.ok(video.includes("vs-thumb-art") && !video.includes("data-thumb-fallback") && !video.includes("i.ytimg.com"), "video tiles use local art and never load remote thumbnails");
  assert.ok(video.includes("vs-play"), "video tiles keep a clear play mark");
  const lessonView = readFileSync(new URL("../js/views/lesson.js", import.meta.url), "utf8");
  assert.ok(lessonView.includes("diagramFor"), "lessons load their concept diagram");
  assert.ok(lessonView.includes("lesson-figure"), "the diagram renders as a figure in the lesson");
  assert.ok(lessonView.includes("onOpenPlayground"), "the walkthrough can open the playground");
  assert.ok(lessonView.includes("loadInPlayground"), "loading code in the playground has one helper");
  assert.ok(lessonView.includes("visual.html"), "the lesson renders the responsive diagram HTML");
  assert.match(css, /\.dgm-card\b/, "the responsive diagrams have their own styles");
  assert.match(css, /\.dgm-flow\b/, "the diagram layouts wrap on small screens");
  const home = readFileSync(new URL("../js/views/home.js", import.meta.url), "utf8");
  assert.ok(home.includes("mountDrill"));
  assert.ok(home.includes("data-mission"), "Home shows today's missions");
  assert.ok(home.includes("Today's missions"), "the mission checklist is visible");
  assert.ok(home.includes("refreshMissions"), "missions refresh after an action on the page");
  assert.ok(home.includes("mountDrill(root.querySelector(\"#dailyDrill\"), refreshMissions)"), "finishing Daily 3 refreshes the checklist");
  const drillMountSource = readFileSync(new URL("../js/drill.js", import.meta.url), "utf8");
  assert.ok(drillMountSource.includes("onChange"), "the Daily 3 mount reports when a set closes");
  assert.ok(home.includes("GODOT_LESSONS.find"), "Home handles Godot timetable ids");
  assert.ok(home.includes("const track = s.timetable.track"));
  assert.ok(home.includes("trackLessons"));
  const drillSource = readFileSync(new URL("../js/drill.js", import.meta.url), "utf8");
  assert.ok(drillSource.includes("s.timetable?.track"), "Daily 3 follows the planned track");
  const drill = readFileSync(new URL("../js/drill.js", import.meta.url), "utf8");
  assert.ok(drill.includes("result.already"), "Daily 3 result copy distinguishes a first attempt");
});

test("every lesson has checked videos, official docs and a concept diagram", () => {
  const allIds = [...ALL_LESSON_IDS];
  assert.equal(allIds.length, 89);
  const allVideoIds = new Map();
  const sharedTutorials = new Set(["Rg2E_LE9Oe8"]);
  for (const id of allIds) {
    const videos = videosForLesson(id);
    assert.ok(Array.isArray(videos) && videos.length >= 1 && videos.length <= 3, `${id} has 1-3 videos`);
    assert.equal(new Set(videos.map((video) => video.id)).size, videos.length, `${id} has no repeated pick`);
    for (const video of videos) {
      assert.match(video.id, /^[A-Za-z0-9_-]{11}$/, `${id} video id is valid`);
      assert.ok(video.title && video.title.length > 4, `${id} video has a title`);
      assert.ok(video.channel && video.channel.length > 1, `${id} video has a channel`);
      assert.match(video.duration, /^\d+:\d{2}$/, `${id} video has a duration`);
      assert.equal(video.embed, `https://www.youtube-nocookie.com/embed/${video.id}`, `${id} embeds over privacy-friendly YouTube`);
      assert.equal(video.thumb, `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`, `${id} uses the real YouTube thumbnail`);
      assert.equal(video.url, `https://www.youtube.com/watch?v=${video.id}`, `${id} links to the video page`);
      if (allVideoIds.has(video.id)) {
        assert.ok(video.chaptersVerified === true || sharedTutorials.has(video.id), `video ${video.id} is repeated (${allVideoIds.get(video.id)} and ${id}) without a verified chapter`);
      }
      allVideoIds.set(video.id, id);
    }
  }
  for (const id of allIds) {
    const docs = docsForLesson(id);
    assert.ok(Array.isArray(docs) && docs.length >= 1, `${id} has official docs`);
    for (const doc of docs) {
      assert.ok(doc.title && doc.note, `${id} doc has a title and note`);
      assert.match(doc.url, /^https:\/\/(docs\.python\.org\/3\/|peps\.python\.org\/|docs\.godotengine\.org\/en\/stable\/|godotengine\.org\/)/, `${id} doc uses an official host: ${doc.url}`);
      assert.ok(!doc.url.includes("/library/functions.html"), `${id} doc avoids the old library redirect: ${doc.url}`);
      assert.ok(!doc.url.includes("/library/stdtypes.html") && !doc.url.includes("/library/constants.html") && !doc.url.includes("/library/exceptions.html"), `${id} doc uses canonical built-in pages: ${doc.url}`);
    }
  }
  assert.equal(GODOT_LINKS.signals, "https://docs.godotengine.org/en/stable/getting_started/step_by_step/signals.html");
  assert.ok(PYTHON_DOCS.some((doc) => doc.url === "https://docs.python.org/3/builtins/functions.html"), "Built-in Functions points at the live page");

  for (const id of allIds) {
    const visual = diagramFor(id);
    assert.ok(visual, `${id} has a concept diagram`);
    assert.ok(visual.title.length > 6 && visual.caption.length > 20, `${visual.id} diagram has a title and caption`);
    assert.ok(visual.html.startsWith("<div") && visual.html.endsWith("</div>"), `${visual.id} diagram is responsive HTML`);
    assert.ok(visual.html.includes("dgm-card"), `${visual.id} diagram has cards`);
    assert.ok(visual.html.includes("dgm-label") || visual.html.includes("dgm-code"), `${visual.id} diagram has labels`);
  }
  for (const [key, item] of Object.entries(DIAGRAMS)) {
    assert.ok(item.title && item.caption && item.html.startsWith("<div"), `diagram ${key} is complete`);
  }
  assert.ok(DIAGRAMS.loop && DIAGRAMS["game-loop"], "key diagrams exist for loops and the game loop");
  assert.equal(DEFAULT_SETTINGS.videoTab, "video", "new visitors see the lesson video first");
});

test("every lesson includes the whiteboard and term match tools", () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
  const whiteboard = read("js/whiteboard.js");
  const match = read("js/term-match.js");
  const lessonView = read("js/views/lesson.js");
  const index = read("index.html");
  const css = read("assets/styles.css");
  assert.ok(existsSync(new URL("../js/whiteboard.js", import.meta.url)), "whiteboard module exists");
  assert.ok(existsSync(new URL("../js/term-match.js", import.meta.url)), "term match module exists");

  assert.ok(index.includes('id="i-undo"') && index.includes('id="i-eraser"') && index.includes('id="i-board"'), "the sprite has undo, eraser and board icons");
  for (const needle of ["openWhiteboard", "openTermMatch", "openGameHub", "openFillGap", "openOrderLines", "whiteboardBtn", "matchBtn", "data-open-board", "data-open-match", "data-help-board", "hasSketch(lesson.id)", "closeBoard();", "closeGame();"]) {
    assert.ok(lessonView.includes(needle), `lesson view wires ${needle}`);
  }

  for (const needle of ["python-studio.board.v1", "pointerdown", "ResizeObserver", "destination-out", "data-undo", "data-clear", "data-png", "hasSketch", "sanitizeStrokes", "wb-swatch", "SAVE_BUDGETS", "keepFocus"]) {
    assert.ok(whiteboard.includes(needle), `whiteboard supports ${needle}`);
  }
  for (const needle of ["python-studio.match.v1", "ltm-tile", "ltm-dialog", "celebrate", "Play again", "trigger.focus", "clearWrong", "focusNextTile"]) {
    assert.ok(match.includes(needle), `term match supports ${needle}`);
  }
  assert.ok(css.includes(".tool-overlay") && css.includes(".board-canvas") && css.includes(".ltm-board") && css.includes(".tool-btn"), "the lesson tools have styles");
  assert.ok(css.includes("@keyframes toolPop") && css.includes("@keyframes tileShake"), "the tools have motion");

  const passStart = css.indexOf("Experience pass: lesson whiteboard, term match, motion and mobile cards");
  assert.ok(passStart > 0, "the experience pass styles are appended at the end");
  const passCss = css.slice(passStart);
  for (const bare of [/^\s*\.swatch\b/m, /^\s*\.match-board\b/m, /^\s*\.match-col\b/m, /^\s*\.match-tile\b/m, /^\s*\.match-win\b/m, /^\s*\.match-hud\b/m, /^\s*\.match-dialog\b/m]) {
    assert.ok(!bare.test(passCss), `the new styles never override shared class ${bare}`);
  }
  assert.match(css, /\.match-board \{ display: grid; grid-template-columns: minmax\(0, 0\.85fr\) minmax\(0, 1\.15fr\); gap: 10px; \}/, "Arcade Match Up keeps its own grid");
  assert.ok(css.includes(".match-tile.picked {") && css.includes(".match-tile.solved {") && css.includes(".match-tile.miss {"), "Arcade Match Up tile states are intact");
  assert.ok(passCss.includes(".wb-swatch") && passCss.includes(".ltm-tile") && passCss.includes(".ltm-board") && !/\.match-dialog\b/.test(passCss), "new tools use their own scoped class names");
  assert.match(match, /board\.querySelectorAll\("\.ltm-tile\.wrong"\)/, "wrong tiles are cleared from every pair");
  assert.match(match, /if \(matched\.size === terms\.length\) finishRound\(\);\s*else focusNextTile\(\);/, "focus moves to the next tile after a match");
  const utilSource = read("js/util.js");
  assert.ok(utilSource.includes("trapStack") && utilSource.includes("onTrapFocus"), "the focus trap follows focus and handles stacked dialogs");

  const allLessons = [...LESSONS, ...GODOT_LESSONS];
  assert.equal(allLessons.length, 89, "all lessons are checked");
  for (const lesson of allLessons) {
    assert.ok(Array.isArray(lesson.terms) && lesson.terms.length >= 2, `${lesson.id} has at least two terms for the game`);
    for (const term of lesson.terms) {
      assert.ok(term.term && term.def, `${lesson.id} term has a name and meaning`);
    }
  }
});

test("whiteboard saved data is sanitized, capped and safe to load", () => {
  assert.deepEqual(sanitizeStrokes(null), [], "null data is empty");
  assert.deepEqual(sanitizeStrokes({ length: 2 }), [], "objects are not stroke lists");
  assert.deepEqual(sanitizeStrokes([null, "bad", 4, { p: null }, { p: [null, "x", [1], [null, 0.4], [NaN, 0.2]] }]), [], "bad points and strokes are dropped without throwing");

  const cleaned = sanitizeStrokes([
    { c: "not-a-color", w: 999, e: true, p: [[0.123456, -2, "extra"], [0.5, 0.25], ["0.2", "0.3"], [null, 0.1]] },
    null,
    { c: "#6c5cf6", w: 6, p: [] },
    { c: "#0b9a84", w: 0, p: Array.from({ length: 900 }, (_, i) => [i / 900, 0.5]) },
  ]);
  assert.equal(cleaned.length, 2, "only strokes with valid points survive");
  assert.equal(cleaned[0].c, "#221c3a", "a bad colour falls back to ink");
  assert.equal(cleaned[0].w, 48, "pen width is capped");
  assert.equal(cleaned[0].e, 1, "the eraser flag is kept");
  assert.deepEqual(cleaned[0].p, [[0.1235, 0], [0.5, 0.25], [0.2, 0.3]], "points are checked, clamped and rounded; the null point is dropped");
  assert.equal(cleaned[1].c, "#0b9a84");
  assert.equal(cleaned[1].w, 1, "small pen widths are raised to the minimum");
  assert.equal(cleaned[1].p.length, 600, "long strokes are capped");
  assert.deepEqual(cleaned[1].p[cleaned[1].p.length - 1], [0.9989, 0.5], "the capped stroke keeps its final point");

  const many = Array.from({ length: 150 }, () => ({ c: "#221c3a", w: 6, p: [[0.1, 0.2]] }));
  assert.equal(sanitizeStrokes(many).length, 120, "old strokes beyond the cap are dropped");
});

test("auto routing keeps simple questions on Local 5 and sends hard asks to the local model", () => {
  assert.equal(localServerKind("http://localhost:9000/v1"), "local");
  assert.equal(localServerKind("http://127.0.0.1:8080/v1"), "llama.cpp");
  assert.equal(localServerKind("http://localhost:1234/v1"), "lmstudio");
  assert.equal(localServerKind("https://openrouter.ai/api/v1"), "");

  const local = "http://localhost:8080/v1";
  const candidate = { mode: "definition", local: true, links: [{ href: "#/lesson/L18" }] };
  assert.deepEqual(routeRefineRequest({ endpoint: local, model: "llama3.2", prompt: "What is a list?", candidate }), { target: "local", reason: "simple" });
  assert.deepEqual(routeRefineRequest({ endpoint: local, model: "llama3.2", prompt: "What is 2 + 2?", candidate: { local: true } }), { target: "local", reason: "simple" });
  assert.deepEqual(routeRefineRequest({ endpoint: local, model: "llama3.2", prompt: "Write an essay about the history of computing in depth", candidate }), { target: "model", reason: "hard" });
  assert.deepEqual(routeRefineRequest({ endpoint: local, model: "llama3.2", prompt: "What is the best database?", candidate: { mode: "guide", local: true } }), { target: "model", reason: "needs-model" });
  assert.deepEqual(routeRefineRequest({ endpoint: local, model: "llama3.2", prompt: "What is a list?", candidate, hasImage: true }), { target: "model", reason: "image" });
  assert.deepEqual(routeRefineRequest({ endpoint: local, model: "llama3.2", prompt: "What is a list?", candidate, autoRoute: false, localFirst: true }), { target: "local", reason: "local-first" });
  assert.deepEqual(routeRefineRequest({ endpoint: local, model: "llama3.2", prompt: "What is a list?", candidate, autoRoute: false, localFirst: false }), { target: "model", reason: "model-mode" });
  assert.deepEqual(routeRefineRequest({ endpoint: local, model: "llama3.2", prompt: "What is a list?", candidate, code: "x = 1\n".repeat(30) }), { target: "model", reason: "hard" });
  assert.deepEqual(routeRefineRequest({ endpoint: "", model: "", prompt: "What is a list?" }), { target: "local", reason: "no-model" });
  assert.deepEqual(routeRefineRequest({ endpoint: "https://openrouter.ai/api/v1", model: "m", key: "k", prompt: "What is a list?", candidate }), { target: "local", reason: "local-first" });
  assert.deepEqual(routeRefineRequest({ endpoint: "https://openrouter.ai/api/v1", model: "m", key: "k", prompt: "What is a list?", candidate: { mode: "guide", local: true } }), { target: "model", reason: "cloud" });
});

test("code review finds common Python bugs and applies safe fixes", () => {
  const source = "def add(a, b)\n    return a + b\nif x = 3:\n    print \"hi\"\nflag = true\nprint(flag == true)";
  const review = reviewPython(source);
  const titles = review.findings.map((item) => item.title);
  assert.ok(titles.includes("Missing colon"));
  assert.ok(titles.includes("Assignment inside a condition"));
  assert.ok(titles.includes("Python 2 print syntax"));
  assert.ok(titles.includes("Lowercase boolean or None"));
  const reviewText = explainPython(source);
  assert.equal(reviewText.mode, "code");
  assert.match(reviewText.text, /Line by line/i);

  const fixed = fixPython(source);
  assert.match(fixed.code, /def add\(a, b\):/);
  assert.match(fixed.code, /if x == 3:/);
  assert.match(fixed.code, /print\("hi"\)/);
  assert.match(fixed.code, /flag = True/);
  assert.ok(fixed.changes.length >= 4);

  const explained = explainPython("x = 5\nprint(x * 2)");
  assert.match(explained.text, /Stores `5` in `x`/);
  assert.match(explained.text, /10/);
  assert.equal(explained.mode, "code");

  const trace = parseTraceback("Traceback (most recent call last):\n  File \"a.py\", line 3, in <module>\n    1 / 0\nZeroDivisionError: division by zero");
  assert.equal(trace.type, "ZeroDivisionError");
  assert.equal(trace.line, 3);
  assert.equal(trace.message, "division by zero");

  const generated = generateCode("write a function to reverse a string");
  assert.match(generated.source, /^def reverse_text/);
  assert.equal(generateCode("Give me the meaning of program."), null);
  assert.equal(generateCode("What does function mean?"), null, "definition questions are not code asks");

  assert.equal(classifyCodeIntent("Review my code please"), "review");
  assert.equal(classifyCodeIntent("Explain what this code does"), "explain");
  assert.equal(classifyCodeIntent("Why does my code crash?"), "fix");

  const commentFix = fixPython("if x  # check\n    print(1)");
  assert.equal(commentFix.code.split("\n")[0], "if x: # check", "a missing colon goes before a trailing comment");

  const explainedMulti = localModelAnswer(localModel, "Explain this code: x = 5\nprint(x * 2)");
  assert.equal(explainedMulti.mode, "code");
  assert.match(explainedMulti.text, /Stores `5` in `x`/);
  assert.ok(!/NameError/.test(explainedMulti.text), "a prompt colon does not drop the first code line");
  const reviewedMulti = localModelAnswer(localModel, "Review this code: x = 5\nprint(x * 2)");
  assert.equal(reviewedMulti.mode, "code");
  assert.match(reviewedMulti.text, /read 2 lines/i);
});

test("tracer handles try/except, ternary and builtins, and Local 5 answers new coding asks", () => {
  const caught = traceReasoning("x = 5\ntry:\n    y = 10 / 0\nexcept ZeroDivisionError:\n    y = 7\nprint(y)");
  assert.equal(caught.ok, true);
  assert.equal(caught.output, "7");
  const ternary = traceReasoning("n = 4\nprint(\"even\" if n % 2 == 0 else \"odd\")");
  assert.equal(ternary.ok, true);
  assert.equal(ternary.output, "even");
  const builtins = traceReasoning("print(any([False, True]), all([True, True]))");
  assert.equal(builtins.ok, true);
  assert.equal(builtins.output, "True True");
  const typeCheck = traceReasoning("print(isinstance(3, int), isinstance(\"x\", str), isinstance(3.5, (int, float)))");
  assert.equal(typeCheck.ok, true);
  assert.equal(typeCheck.output, "True True True");
  const plainTrace = traceReasoning("print(2 + 2)");
  assert.equal(plainTrace.output, "4");
  assert.ok(JSON.stringify(plainTrace.trace).length < 500, "trace steps never dump builtin function source");
  assert.ok(!JSON.stringify(plainTrace).includes("=> {"), "trace output carries no JavaScript implementation");

  const handled = localModelAnswer(localModel, "What does this code print?\ntry:\n    y = 1/0\nexcept ZeroDivisionError:\n    y = 7\nprint(y)");
  assert.equal(handled.mode, "trace", "a handled exception reaches the tracer before the error catalogue");
  assert.match(handled.text, /\*\*Output\*\*[\s\S]*```text\n7\n```/);
  const plainPrint = localModelAnswer(localModel, "What does this code print?\nprint(2 + 2)");
  assert.equal(plainPrint.mode, "trace");
  assert.ok(plainPrint.text.length < 1200, "a short trace stays short");
  assert.ok(!plainPrint.text.includes("=>"), "a short trace does not dump JS source");

  const lambda = localModelAnswer(localModel, "What is a lambda function?");
  assert.equal(lambda.mode, "definition");
  assert.match(lambda.text, /lambda/i);
  const loop = localModelAnswer(localModel, "How do I loop through a list in python?");
  assert.notEqual(loop.mode, "guide");
  assert.match(loop.text, /for\b/i);
  const center = localModelAnswer(localModel, "How do I center text in python?");
  assert.equal(center.mode, "howto");
  assert.match(center.text, /\.center\(/);
  const login = localModelAnswer(localModel, "How do I make a simple login system?");
  assert.equal(login.mode, "howto");
  assert.match(login.text, /input\(/);
  const pathlib = localModelAnswer(localModel, "How do I use pathlib?");
  assert.equal(pathlib.mode, "definition");
  assert.match(pathlib.text, /pathlib/i);
  const reviewAsk = localModelAnswer(localModel, "review this code: def add(a, b)\n    return a + b");
  assert.match(reviewAsk.text, /Missing colon|colon is missing/i);
});

test("the side panel routes identity and general questions to the native engine", () => {
  const refine = readFileSync(new URL("../js/refine.js", import.meta.url), "utf8");
  for (const needle of [
    "nativeSideAnswer", "localAnswerSmart", "identityAnswer", "ensureNativeModel",
    "from \"./refine6/native-service.js\"", "from \"./refine6/identity.js\"", "from \"./refine6/prompt.js\"",
  ]) {
    assert.ok(refine.includes(needle), `Refine uses ${needle}`);
  }
  assert.ok(!refine.includes("data-refine-free-ram"), "the external runtime free-RAM button is gone");
  assert.ok(!refine.includes("keep_alive: 0"), "the old external runtime request shape is gone");
});

test("direct script asks get one short runnable script, not a plan or lesson link", () => {
  const hi = localModelAnswer(localModel, "make a pyhton script that prints hi");
  assert.equal(hi.mode, "code");
  assert.equal(hi.check, "Checked template; not run yet");
  assert.deepEqual(hi.links?.map((link) => link.href), ["#/playground"]);
  assert.match(hi.text, /print\("hi"\)/);
  assert.ok(!/input\(|Hello script|Step \{step\}|for step in/.test(hi.text), "a simple print ask needs no input or loop");
  assert.ok(!/I did not run it|Run it once, then tell me|Matched to a course lesson/.test(hi.text));
  assert.match(hi.text, /Run it in the playground to see the output\./);

  const hello = localModelAnswer(localModel, "write a python script that prints hello");
  assert.equal(hello.mode, "code");
  assert.match(hello.text, /print\("hello"\)/);

  const typo = generateCode("make a pyhton script that prints hi");
  assert.equal(typo.title, "Print hi");
  assert.equal(scriptTemplate("make a pyhton script that prints hi").source, 'print("hi")');
  assert.equal(generateCode("print hi").source, 'print("hi")', "a bare print command is a script ask too");
  assert.match(scriptAnswerText(typo), /Run it in the playground/);
  assert.ok(!/I did not run it/.test(scriptAnswerText(typo)));

  const read = localModelAnswer(localModel, "make a python script to read a text file");
  assert.equal(read.mode, "code");
  assert.match(read.text, /Path\("notes\.txt"\)/);
  assert.match(read.text, /if not path\.exists\(\)/, "the file example runs on a fresh machine");
  assert.match(read.text, /write_text/, "a missing notes.txt gets sample lines first");
  assert.ok(!/Create notes.txt beside the script/.test(read.text));
  assert.equal(scriptTemplate("write a script to read a CSV file").title, "Read a CSV file");

  const add = localModelAnswer(localModel, "write a python script that adds two numbers");
  assert.equal(add.mode, "code");
  assert.match(add.text, /print\(a \+ b\)/);
  assert.ok(!/Function:/.test(add.text), "add two numbers is not a generic skeleton");
  assert.match(localModelAnswer(localModel, "write a function to add two numbers").text, /def add\(a, b\):/);

  const count = localModelAnswer(localModel, "write a python script to print numbers 1 to 10");
  assert.equal(count.mode, "code");
  assert.match(count.text, /range\(1, 11\)/);
  const even = generateCode("print even numbers from 1 to 10");
  assert.match(even.source, /range\(2, 11, 2\)/);
  const stepped = generateCode("write a python script to print numbers 1 to 10 with step 2");
  assert.match(stepped.source, /range\(1, 11, 2\)/);
  const descending = generateCode("print numbers 10 to 1");
  assert.equal(descending.title, "Print numbers 10 to 1");
  assert.match(descending.note, /10 down to 1/);
  const reads = generateCode("write a python script that reads a file");
  assert.equal(reads.title, "Read a text file", "reads a file is a read script, not a write script");
  assert.match(reads.source, /if not path\.exists\(\)/);
  assert.match(reads.source, /read_text\(encoding="utf-8"\)/);
  const json = generateCode("write a python script to read a JSON file");
  assert.equal(json.title, "Read a JSON file");
  assert.ok(!/notes\.txt/.test(json.source));
  assert.match(json.source, /if not path\.exists\(\)/);

  const subtract = generateCode("write a python script to subtract 5 from 10");
  assert.match(subtract.source, /a = 10\nb = 5\nprint\(a - b\)/);
  const divide = generateCode("write a python script to divide 10 by 2");
  assert.match(divide.source, /a = 10\nb = 2\nprint\(a \/ b\)/);
  const multiply = generateCode("write a script that multiplies 6 by 7");
  assert.match(multiply.source, /a = 6\nb = 7\nprint\(a \* b\)/);
  assert.match(localModelAnswer(localModel, "make a python script that asks the user for two numbers and prints their sum").text, /input\("First number: "\)/);

  assert.equal(generateCode("write a script that prints the number 5").source, "print(5)");
  assert.equal(generateCode("make a script that prints hi to the user").source, 'print("hi")');
  assert.equal(generateCode("write a script that prints the answer to 2 + 2").source, "print(2 + 2)");
  assert.equal(generateCode("print the number 5").source, "print(5)");
  assert.match(localModelAnswer(localModel, "help me make a python script that prints hi").text, /print\("hi"\)/);
  assert.match(localModelAnswer(localModel, "write a python script to print my daily schedule").text, /print\("my daily schedule"\)/);
  assert.match(localModelAnswer(localModel, "i need a python script that reads a file").text, /Read a text file/);
  const repeat = generateCode("write a script that prints hello 3 times");
  assert.match(repeat.source, /range\(3\)/);
  const name = generateCode("make a program that prints my name");
  assert.match(name.source, /print\(name\)/);
  assert.ok(!/input\(/.test(name.source));

  const greeting = localModelAnswer(localModel, "make a python script that asks for your name and prints hello");
  assert.equal(greeting.mode, "code");
  assert.match(greeting.text, /input\("Your name: "\)/);
  assert.match(greeting.text, /Hello, \{name\}/);
  assert.match(greeting.text, /asks for each value before it runs/);
  const userInput = localModelAnswer(localModel, "alright make a script that is userinput ok");
  assert.equal(userInput.mode, "code");
  assert.ok(!/Step-by-step plan/.test(userInput.text), "a userinput script ask is not a project plan");
  assert.match(userInput.text, /input\("Enter something: "\)/);
  assert.match(userInput.text, /You entered: \{value\}/);
  assert.match(generateCode("make a script that takes user input").source, /input\(/);
  assert.match(generateCode("make a script that asks for input").source, /input\(/);
  assert.equal(generateCode("write a function that takes a string as input and reverses it").title, "Reverse a string", "a specific string generator still wins over generic user input");
  assert.equal(generateCode("write a function that takes a list of numbers as input and sums them").title, "Sum a list of numbers");
  assert.equal(generateCode("write a script that takes a list of numbers as input and sorts them").title, "Sort a list");
  assert.match(localModelAnswer(localModel, "can you write a python script that prints hi").text, /print\("hi"\)/);
  assert.match(localModelAnswer(localModel, "code a python script that prints hi").text, /print\("hi"\)/);

  const howto = localModelAnswer(localModel, "read a text file");
  assert.equal(howto.mode, "howto");
  assert.ok(!/I did not run it|Run it once, then tell me/.test(howto.text));

  const plan = localModelAnswer(localModel, "Make me a 7-day revision plan for loops and lists.");
  assert.equal(plan.mode, "plan");
  const appPlan = localModelAnswer(localModel, "How do I build a small todo app in Python? Give me a step-by-step plan.");
  assert.equal(appPlan.mode, "plan", "explicit plans keep their step-by-step plan");

  const checked = selfCheck("make a python script that prints hi", {
    mode: "code", text: hi.text, links: [{ label: "Open the playground", href: "#/playground" }],
  }, { confidence: 0.78, check: "Checked template; not run yet" });
  assert.equal(checked.note, "Checked template; not run yet");
  assert.equal(checked.label, "medium");
  assert.equal(checked.verified, false);
});

test("playground input dialog helpers understand input() calls and stdin lines", () => {
  for (const values of [[], [""], ["a"], ["a", ""], ["", ""], ["Ada", "42"]]) {
    assert.deepEqual(inputLines(joinInputLines(values)), values);
  }
  assert.deepEqual(inputLines("a\r\nb\r\n"), ["a", "b"]);
  assert.equal(joinInputLines([]), "");

  const hello = analyzeInputCalls('name = input("Your name: ").strip()\nprint(f"Hello, {name}!")');
  assert.equal(hello.count, 1);
  assert.deepEqual(hello.prompts, ["Your name:"]);

  const ignored = analyzeInputCalls('# input("comment")\ntext = "input(\\"string\\")"\nprint(text)');
  assert.equal(ignored.count, 0, "comments and strings are not input calls");

  const loop = analyzeInputCalls('for attempt in range(1, 4):\n    guess = int(input("Guess: "))');
  assert.equal(loop.count, 3);
  assert.deepEqual(loop.prompts, ["Guess:", "Guess:", "Guess:"]);
  const oneLine = analyzeInputCalls('for i in range(3): print(input("One: "))');
  assert.equal(oneLine.count, 3);
  const inlineOrder = analyzeInputCalls('for i in range(2): input("One: ") + input("Two: ")');
  assert.deepEqual(inlineOrder.prompts, ["One:", "Two:", "One:", "Two:"], "several calls on one loop line repeat in iteration order");
  const nested = analyzeInputCalls('for row in range(2):\n    for col in range(3):\n        print(input("Cell: "))');
  assert.equal(nested.count, 6);
  const unknownRange = analyzeInputCalls('limit = 4\nfor i in range(limit):\n    print(input("Value: "))');
  assert.equal(unknownRange.count, 1, "unknown loop counts fall back to one pre-run value");

  const noPrompt = analyzeInputCalls('value = input()\nprint(value)');
  assert.equal(noPrompt.count, 1);
  assert.deepEqual(noPrompt.prompts, ["Value 1"]);
  const method = analyzeInputCalls('box.input("not builtin")');
  assert.equal(method.count, 0);
  const escaped = analyzeInputCalls('name = input("Line 1\\nLine 2: ")');
  assert.deepEqual(escaped.prompts, ["Line 1 Line 2:"]);

  const fields = inputFields('name = input("Name: ")\nage = input("Age: ")', ["Ada"], 0);
  assert.equal(fields.count, 2);
  assert.deepEqual(fields.fields, [{ label: "Name:", value: "Ada" }, { label: "Age:", value: "" }]);
  const more = inputFields('for i in range(2): print(input("Again: "))', ["a", "b"], 3);
  assert.equal(more.count, 3);
  assert.equal(more.fields[2].label, "Value 3");

  const refineUi = readFileSync(new URL("../js/refine.js", import.meta.url), "utf8");
  const playgroundUi = readFileSync(new URL("../js/views/playground.js", import.meta.url), "utf8");
  const utilUi = readFileSync(new URL("../js/util.js", import.meta.url), "utf8");
  const styles = readFileSync(new URL("../assets/styles.css", import.meta.url), "utf8");
  for (const needle of ["data-use-code", "Use this code", "setPlaygroundCode", "setPlaygroundInput"]) {
    assert.ok(refineUi.includes(needle), `Refine has ${needle}`);
  }
  for (const needle of ["inputDialog", "analyzeInputCalls", "inputFieldsDialog", "joinInputLines", "applyInputText"]) {
    assert.ok(playgroundUi.includes(needle), `Playground has ${needle}`);
  }
  assert.ok(utilUi.includes("export function inputDialog"), "util exposes the input dialog");
  for (const needle of [".refine-code-use", ".input-fields", ".input-field-label"]) {
    assert.ok(styles.includes(needle), `styles include ${needle}`);
  }
});

test("vague script asks get a useful question and rejected answers get a retry", () => {
  const gridPrompt = "make a pyhton code that is like a duplicate of a grid board\nFunction: is_like_duplicate";
  const grid = generateCode(gridPrompt);
  assert.equal(grid?.title, "Grid board checker");
  assert.match(grid.source, /START = \[/);
  assert.match(grid.source, /def is_like_duplicate\(board, other=None\):/);
  assert.match(grid.source, /Same position:/);
  assert.ok(!/Check the input|clean starting point|Function:/.test(grid.source), "the grid starter is real code, not an empty skeleton");
  assert.ok(!/input\(/.test(grid.source), "the grid starter needs no input");
  const gridAnswer = localModelAnswer(localModel, gridPrompt);
  assert.equal(gridAnswer.mode, "code");
  assert.equal(gridAnswer.check, "Checked template; not run yet");
  assert.match(gridAnswer.text, /def is_like_duplicate/);
  assert.equal(gridAnswer.confidenceLabel, "medium");

  const namedDuplicate = generateCode("write a function called is_duplicate that checks a list for duplicate items");
  assert.equal(namedDuplicate?.title, "Check for duplicates");
  assert.match(namedDuplicate.source, /def is_duplicate\(value\):/);
  assert.match(namedDuplicate.source, /seen = set\(\)/);
  const listDuplicate = generateCode("write a function that takes a list and returns true if it has duplicates");
  assert.match(listDuplicate.source, /def has_duplicates\(value\):/);
  const compareDuplicate = generateCode("write a python function that checks if a number is a duplicate of another");
  assert.equal(compareDuplicate?.title, "Compare two values");
  assert.match(compareDuplicate.source, /def is_duplicate\(a, b\):/);
  assert.match(compareDuplicate.source, /return a == b/);
  assert.equal(generateCode("write a script to remove duplicates from a list").title, "Remove duplicates from a list");
  assert.equal(generateCode("make a script that duplicates a list"), null, "copying a list is not a duplicate check");
  assert.notEqual(generateCode("write a python function to count grid cells in a list")?.title, "Grid board checker", "a grid mention alone does not replace a specific ask with a board starter");
  assert.equal(generateCode("write a python script for a grid board")?.title, "Grid board checker");

  assert.equal(generateCode("write a function called is_even").title, "Check if a number is even or odd", "underscore names match specific generators");
  assert.equal(generateCode("write a function called is_palindrome").title, "Check if a word is a palindrome");
  assert.match(generateCode("write a function named count_words that counts words in a string").source, /def count_words/);
  assert.match(generateCode("print snake_case").source, /print\("snake_case"\)/, "literals keep underscores");
  const odd = generateCode("write a function called is_odd");
  assert.match(odd.source, /def is_odd\(number: int\) -> bool:\n    return number % 2 == 1/);
  assert.ok(!/is_even/.test(odd.source), "is_odd checks odd numbers, not just a renamed is_even");
  assert.match(generateCode("write a function called reverse_string").source, /def reverse_string/);
  assert.equal(generateCode("write a script to duplicate files"), null, "copying files is not a duplicate checker");
  assert.equal(generateCode("write a function to count duplicate words in a sentence"), null, "counting duplicates is not a plain word count or a yes/no checker");
  assert.equal(generateCode("write a function to count words in a sentence").title, "Count words in a sentence");
  assert.equal(generateCode("find duplicate characters in a string"), null);
  assert.equal(generateCode("write a script to remove duplicates from a list").title, "Remove duplicates from a list");

  const vague = localModelAnswer(localModel, "write a function called frobnicate");
  assert.equal(vague.mode, "clarify");
  assert.match(vague.text, /frobnicate/);
  assert.match(vague.text, /I will not return a do-nothing skeleton/);
  assert.ok(!/def frobnicate|Check the input|Step-by-step plan/.test(vague.text));
  assert.equal(generateCode("write a function called frobnicate"), null);
  assert.match(vague.links?.[0]?.href || "", /^#\/lesson\/L25$/);
  for (const ask of ["bro make a script that does the thing", "i need a python function called frobnicate", "i want a function called frobnicate", "ok write a function called frobnicate"]) {
    const unclear = localModelAnswer(localModel, ask);
    assert.equal(unclear?.mode, "clarify", ask + " gets one question, not a plan or course miss");
    assert.ok(!/Step-by-step plan|could not match/.test(unclear.text), ask);
  }
  assert.equal(localModelAnswer(localModel, "that was bad").mode, "clarify", "short rejection phrases recover too");

  const oldSkeleton = "**Function: is_like_duplicate**\n\n```python\ndef is_like_duplicate(value):\n    # 1. Check the input.\n    result = value\n    return result\n```\n\nI made a clean starting point from your words. Tell me the input, the output and one example, and I will fill in the body.";
  const repaired = localModelAnswer(localModel, "nooo omg", {
    topic: { term: "Function: is_like_duplicate", def: "I made a clean starting point from your words. Tell me the input, the output and one example, and I will fill in the body." },
    previousPrompt: gridPrompt,
    previousAnswer: oldSkeleton,
  });
  assert.equal(repaired.mode, "code");
  assert.match(repaired.text, /You are right/);
  assert.match(repaired.text, /Grid board checker/);
  assert.match(repaired.text, /def is_like_duplicate/);
  assert.ok(!/could not match|I do not know nooo/.test(repaired.text), "frustration is not treated as an unknown course word");
  assert.equal(repaired.check, "Checked template; not run yet");
  assert.equal(repaired.confidenceLabel, "medium");

  const noRepeat = localModelAnswer(localModel, "that is wrong", {
    previousPrompt: "make a script that prints hi",
    previousAnswer: localModelAnswer(localModel, "make a script that prints hi").text,
  });
  assert.equal(noRepeat.mode, "clarify");
  assert.match(noRepeat.text, /missed the mark/);
  assert.ok(!/print\("hi"\)/.test(noRepeat.text), "a rejection does not repeat the same script");
  assert.match(noRepeat.check, /Waiting for one detail/);

  const bare = localModelAnswer(localModel, "nooo omg");
  assert.equal(bare.mode, "clarify");
  assert.match(bare.text, /missed the mark/);
  assert.ok(!/could not match|I do not know nooo/.test(bare.text));
  assert.equal(localModelAnswer(localModel, "What is a list?").mode, "definition", "normal course questions still work");
});

test("mini projects, regenerate, follow-up chips and the admin command center are wired", () => {
  const project = localModelAnswer(localModel, "Give me one small project idea I can finish in 20 minutes, with three steps.");
  assert.equal(project.mode, "plan");
  assert.match(project.text, /Mini project: /);
  assert.match(project.text, /Build it in three steps/);
  assert.match(project.text, /Stretch goal:/);
  assert.ok((project.links || []).some((link) => /#\/playground/.test(link.href)));
  assert.match(project.text, /1\. /);
  assert.match(project.text, /2\. /);
  assert.match(project.text, /3\. /);
  const rotated = localModelAnswer(localModel, "Give me one small project idea I can finish in 20 minutes, with three steps.", { rotate: 1 });
  assert.notEqual(rotated.text, project.text, "Regenerate rotates to a fresh mini project");
  const godotProject = localModelAnswer(localModel, "Give me one small project idea I can build in 20 minutes, with three steps.", { track: "godot" });
  assert.equal(godotProject.mode, "plan");
  assert.match(godotProject.text, /Mini project: /);
  assert.ok((godotProject.links || []).some((link) => link.href === "#/godot"), "Godot mini projects link to the Godot track");
  assert.ok(!(godotProject.links || []).some((link) => link.href === "#/playground"), "Godot mini projects do not open the Python playground");
  assert.ok(!/\bPython\b/.test(godotProject.text), "Godot mini projects stay in GDScript");

  const mixedList = localModelAnswer(localModel, "What is a list and give me a mini project");
  assert.equal(mixedList.mode, "mixed", "project idea does not swallow the other half of a mixed ask");
  assert.match(mixedList.text, /\*\*list\*\*/i);
  assert.match(mixedList.text, /Mini project: /);
  const mixedDup = localModelAnswer(localModel, "How do I remove duplicates and what should I build today?");
  assert.equal(mixedDup.mode, "mixed");
  assert.match(mixedDup.text, /Remove duplicates/i);
  assert.match(mixedDup.text, /Mini project: /);

  const refineLocal = readFileSync(new URL("../js/refine-local.js", import.meta.url), "utf8");
  assert.match(refineLocal, /export function projectIdeaAnswer\(prompt, rotate = 0, track = "python"\)/);
  assert.match(refineLocal, /GODOT_PROJECT_IDEAS/);

  const refine = readFileSync(new URL("../js/refine.js", import.meta.url), "utf8");
  assert.match(refine, /!options\.regenerate \? findCachedAnswer/, "Regenerate skips the saved answer cache");
  assert.match(refine, /function regenerateLatest/);
  assert.match(refine, /data-followup=/);
  assert.match(refine, /id: "project"/);
});

test("Refine Local 6 solves multiple choice, reads the open page and handles repeat and correction", () => {
  const mcq = "what is 7 / 2 in GDScript?\na: 4\nb: an error\nc: 3\nd 3.5\n\ngive one answer.";
  const solved = localModelAnswer(localModel, mcq);
  assert.equal(solved.mode, "choice");
  assert.equal(solved.text, "**c) 3**");
  assert.match(solved.check, /lesson quiz/i);
  assert.ok(solved.links?.some((link) => link.href === "#/lesson/G04"));
  assert.doesNotMatch(solved.text, /Open the playground/i);
  const py = localModelAnswer(localModel, "What is 7 / 2 in Python?\na) 3\nb) 3.5\nc) 4\nd) an error");
  assert.equal(py.mode, "choice");
  assert.match(py.text, /\*\*b\) 3\.5\*\*/);
  const keyword = localModelAnswer(localModel, "Which keyword defines a function in Python?\na) func\nb) def\nc) function\nd) lambda");
  assert.equal(keyword.mode, "choice");
  assert.match(keyword.text, /\*\*b\) def\*\*/);
  const gd = localModelAnswer(localModel, "What is 9 / 2 in GDScript? a: 4 b: 4.5 c: 5 d: an error");
  assert.equal(gd.mode, "choice");
  assert.match(gd.text, /\*\*a\) 4\*\*/);
  const gdError = localModelAnswer(localModel, "What is 5 // 2 in GDScript? a: 2 b: 2.5 c: 3 d: an error");
  assert.equal(gdError.mode, "choice");
  assert.match(gdError.text, /\*\*d\) an error\*\*/);
  const expression = localModelAnswer(localModel, "What is `len(\"hello\")` in Python?");
  assert.equal(expression.mode, "math");
  assert.match(expression.text, /Answer: 5/);
  assert.match(expression.check, /Python tracer/);
  const g07 = GODOT_LESSONS.find((lesson) => lesson.id === "G07");
  const page = localModelAnswer(localModel, "do you see this page and what is it?", { lesson: g07 });
  assert.equal(page.mode, "page");
  assert.match(page.text, /Yes — I can see the page/);
  assert.match(page.text, /Area2D and collision shapes/);
  const help = localModelAnswer(localModel, "I NEED HELP WITH THIS PAGE", { lesson: g07 });
  assert.equal(help.mode, "page");
  assert.match(help.text, /Area2D and collision shapes/);
  assert.match(help.text, /Try this first/i);
  const repeated = localModelAnswer(localModel, "say that again", { previousPrompt: mcq, previousAnswer: solved.text, previousLinks: solved.links });
  assert.equal(repeated.mode, "repeat");
  assert.equal(repeated.text, solved.text);
  const corrected = localModelAnswer(localModel, "bro i didnt say that", { previousPrompt: "say that again", previousAnswer: solved.text, originalPrompt: mcq, originalAnswer: solved.text, originalLinks: solved.links });
  assert.match(corrected.text, /not what you said/i);
  assert.match(corrected.text, /7 \/ 2 in GDScript/);
  assert.match(corrected.text, /\*\*c\) 3\*\*/);
  const bareRepeat = localModelAnswer(localModel, "say that again");
  assert.equal(bareRepeat.mode, "repeat");
  assert.match(bareRepeat.text, /no earlier answer/i);
  assert.doesNotMatch(bareRepeat.text, /print\("that again"\)/);
  assert.equal(generateCode("say that again"), null);
  assert.match(corrected.text, /You asked: “what is 7 \/ 2 in GDScript\?”/i);
  assert.doesNotMatch(corrected.text, /a: 4/);
  const negated = localModelAnswer(localModel, "Which of these is NOT a Python type?\na) int\nb) list\nc) array\nd) str");
  assert.equal(negated.mode, "choice");
  assert.match(negated.text, /cannot pick one option safely/i);
  assert.doesNotMatch(negated.text, /\*\*[abcd]\)/);
  const negatedMethod = localModelAnswer(localModel, "Which of these is not a list method?\na) append()\nb) pop()\nc) push()\nd) remove()");
  assert.equal(negatedMethod.mode, "choice");
  assert.match(negatedMethod.text, /cannot pick one option safely/i);
  const outsideChoice = localModelAnswer(localModel, "Which planet is the largest?\na) Mars\nb) Earth\nc) Jupiter\nd) Venus");
  assert.equal(outsideChoice.mode, "choice");
  assert.match(outsideChoice.text, /cannot pick one option safely/i);
  assert.doesNotMatch(outsideChoice.text, /\*\*[abcd]\)/);
  const broken = localModelAnswer(localModel, "why is my code wrong?");
  assert.equal(broken.mode, "clarify");
  assert.match(broken.text, /Paste the code/);
  assert.ok(Array.isArray(broken.links) && Array.isArray(broken.sources));
  assert.match(localModelAnswer(localModel, "A is taller than B. B is taller than C. Who is shortest?").text, /C is the shortest/);
  assert.match(localModelAnswer(localModel, "All dogs are mammals. Rex is not a mammal. Is Rex a dog?").text, /cannot be a dog/);
  assert.match(localModelAnswer(localModel, "A meal costs 50 and you add a 20% tip. What is the total?").text, /60/);
  assert.match(localModelAnswer(localModel, "Solve 5(x + 2) = 30").text, /x = 4/);
});

test("Studio 2.0 CSS uses theme tokens and base rules only", () => {
  const css = readFileSync(new URL("../assets/styles.css", import.meta.url), "utf8");
  const marker = css.indexOf("Studio 2.0 — new components only");
  assert.ok(marker > 0, "Studio 2.0 section exists");
  const studio = css.slice(marker);
  assert.doesNotMatch(studio, /#[0-9a-fA-F]{3,8}\b/, "no raw hex colours in Studio 2.0");
  assert.doesNotMatch(studio, /\brgba?\(\s*\d/, "no raw rgb colours in Studio 2.0");
  assert.doesNotMatch(studio, /:root\s*\{/, "no late token override block in Studio 2.0");
  assert.match(css, /--accent-soft:\s*rgba\(var\(--accent-rgb\), 0\.11\)/);
  assert.match(css, /--accent-soft:\s*rgba\(var\(--accent-rgb\), 0\.16\)/);
  for (const accent of ["blue", "mint", "peach", "rose", "amber", "cyan"]) {
    const block = css.match(new RegExp(`\\[data-accent="${accent}"\\]\\s*\\{([^}]*)\\}`));
    assert.ok(block, `${accent} accent exists`);
    assert.match(block[1], /--accent:/);
    assert.match(block[1], /--accent-rgb:/);
    assert.match(block[1], /--accent-2:/);
    assert.doesNotMatch(block[1], /--accent-(?:soft|softer):/, "accents do not override soft tokens");
  }
  assert.equal((css.match(/^\s*:root\s*\{/gm) || []).length, 1, "one top-level token block");
});
