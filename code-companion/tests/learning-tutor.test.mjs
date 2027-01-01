import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  TUTOR_LEVELS, normalizeTutorLevel, trimTutorContext, tutorContextBlock,
  buildTutorSystemPrompt, quickTutorActions, buildTutorRequest, buildLocalTutorResponse,
  isGodotContext, isGodotQuestion, buildProgressiveTutorHints, GODOT_QUICK_HELP, answerGodotQuestion,
  analyzeGodotError, answerGodotError, formatGodotErrorHelp, extractGodotErrorText, looksLikeGodotError,
} from "../js/learning/tutor-prompts.js";
import { buildTutorContext, buildGodotProjectTutorContext, setTutorContext, replaceTutorContext, clearTutorContext, getTutorContext } from "../js/learning/tutor-context.js";
import { GODOT_LESSONS } from "../js/data/godot.js";
import { PROJECTS } from "../js/learning/projects-data.js";

const godotLesson = GODOT_LESSONS.find((lesson) => lesson.id === "G23");
const godotCtx = {
  lessonId: godotLesson.id,
  title: godotLesson.title,
  track: "godot",
  stage: godotLesson.stage,
  stageTitle: godotLesson.stageTitle,
  topic: godotLesson.topic,
  outcome: godotLesson.outcome,
  objectives: godotLesson.objectives,
  revisionObjectives: godotLesson.revisionObjectives,
  section: "Step 1",
  learnerCode: "extends Node2D\n\nfunc _ready() -> void:\n\tprint(\"hi\")",
  lastError: "res://main.gd:3 - Parse Error: Expected end of statement",
  project: "g-hello-script",
};

const lessonCtx = {
  lessonId: "L05",
  title: "Functions: named, reusable steps",
  module: "Module 2",
  track: "python",
  outcome: "Write and call a simple function.",
  objectives: ["Explain what a Python function does.", "Write a simple function.", "Call it with different arguments."],
  section: "Defining a function",
  question: "Which keyword starts a function definition?",
  lastAnswer: "return",
  lastCorrect: false,
  wrongCount: 2,
  mistakes: [{ question: "Which keyword starts a function definition?", answer: "return" }],
};

test("tutor levels are simple, standard and detailed", () => {
  assert.deepEqual(TUTOR_LEVELS.map((item) => item.id), ["simple", "standard", "detailed"]);
  assert.equal(normalizeTutorLevel("simple"), "simple");
  assert.equal(normalizeTutorLevel("DETAILED"), "detailed");
  assert.equal(normalizeTutorLevel("nonsense"), "standard");
  assert.equal(normalizeTutorLevel(""), "standard");
});

test("trimTutorContext drops everything except the useful tutor fields", () => {
  const trimmed = trimTutorContext({
    ...lessonCtx,
    history: [{ role: "user", text: "secret full history" }],
    profile: { name: "Mukarram", email: "not-sent@example.com" },
    completed: { L01: true, L02: true },
    code: "print('full file')",
  });
  assert.equal(trimmed.lessonId, "L05");
  assert.equal(trimmed.title, lessonCtx.title);
  assert.deepEqual(trimmed.objectives, lessonCtx.objectives);
  assert.equal(trimmed.history, undefined);
  assert.equal(trimmed.profile, undefined);
  assert.equal(trimmed.completed, undefined);
  assert.equal(trimmed.code, undefined);
  assert.ok(!JSON.stringify(trimmed).includes("Mukarram"));
  assert.ok(!JSON.stringify(trimmed).includes("full history"));
});

test("trimTutorContext clips long text and limits list sizes", () => {
  const trimmed = trimTutorContext({
    title: "T".repeat(500),
    outcome: "O".repeat(500),
    objectives: Array.from({ length: 12 }, (_, index) => `Objective ${index} ${"x".repeat(300)}`),
    mistakes: Array.from({ length: 12 }, (_, index) => `Mistake ${index}`),
    wrongCount: 500,
  });
  assert.equal(trimmed.title.length, 120);
  assert.equal(trimmed.outcome.length, 220);
  assert.ok(trimmed.objectives.length <= 5);
  assert.ok(trimmed.objectives.every((item) => item.length <= 160));
  assert.ok(trimmed.mistakes.length <= 5);
  assert.equal(trimmed.wrongCount, 99);
});

test("system prompt is grounded in the lesson and states the teaching rules", () => {
  const prompt = buildTutorSystemPrompt(lessonCtx, "standard");
  assert.match(prompt, /Functions: named, reusable steps/);
  assert.match(prompt, /Write and call a simple function\./);
  assert.match(prompt, /Explain what a Python function does\./);
  assert.match(prompt, /Defining a function/);
  assert.match(prompt, /Do not invent lesson requirements/);
  assert.match(prompt, /Never claim the learner passed, completed, mastered/);
  assert.match(prompt, /give one hint and a guiding question first/);
  assert.match(prompt, /what is right, what is wrong, why/);
  assert.match(prompt, /Never claim you ran code/);
  assert.match(prompt, /wrong-answer feedback rule/);
  assert.match(prompt, /marked wrong/);
});

test("system prompt changes depth with the explanation level", () => {
  const simple = buildTutorSystemPrompt(lessonCtx, "simple");
  const standard = buildTutorSystemPrompt(lessonCtx, "standard");
  const detailed = buildTutorSystemPrompt(lessonCtx, "detailed");
  assert.match(simple, /very simply: short sentences/);
  assert.match(standard, /beginner course level/);
  assert.match(detailed, /include why it works, one edge case/);
  assert.notEqual(simple, standard);
  assert.notEqual(standard, detailed);
  assert.equal(buildTutorSystemPrompt(lessonCtx, "unknown"), standard);
});

test("wrong-answer guidance only appears when the last answer was wrong", () => {
  const wrong = buildTutorSystemPrompt({ ...lessonCtx, lastCorrect: false });
  const right = buildTutorSystemPrompt({ ...lessonCtx, lastCorrect: true });
  const fresh = buildTutorSystemPrompt({ ...lessonCtx, lastCorrect: undefined, lastAnswer: "" });
  assert.match(wrong, /wrong-answer feedback rule/);
  assert.match(wrong, /marked wrong/);
  assert.doesNotMatch(right, /wrong-answer feedback rule/);
  assert.match(right, /last answer \(correct\)/);
  assert.doesNotMatch(fresh, /wrong-answer feedback rule/);
  assert.doesNotMatch(fresh, /last answer/);
});

test("no lesson context gives an honest empty-lesson prompt", () => {
  const prompt = buildTutorSystemPrompt({});
  assert.match(prompt, /No lesson is open/);
  assert.doesNotMatch(prompt, /Lesson:/);
  assert.equal(tutorContextBlock({}), "");
});

test("quick actions cover the tutor help set and gate why-wrong on a wrong answer", () => {
  const actions = quickTutorActions(lessonCtx);
  const ids = actions.map((item) => item.id);
  for (const id of ["simplify", "example", "hint", "why-wrong", "steps", "words", "practice", "challenge"]) {
    assert.ok(ids.includes(id), `missing action ${id}`);
  }
  assert.equal(actions.find((item) => item.id === "why-wrong").available, true);
  const noWrong = quickTutorActions({ ...lessonCtx, lastCorrect: true, lastAnswer: "def" });
  assert.equal(noWrong.find((item) => item.id === "why-wrong").available, false);
  const noLesson = quickTutorActions({});
  assert.ok(noLesson.every((item) => item.available === false));
  assert.equal(noLesson.find((item) => item.id === "hint").prompt.includes("this lesson"), true);
  // Tutor action prompts must not look like "remember my preference" statements.
  for (const action of actions) {
    assert.doesNotMatch(action.prompt, /\b(?:please\s+(?:use|keep|give|explain)|don'?t\s+(?:use|give)|do not\s+(?:use|give)|keep\s+(?:answers?|it|replies?|explanations?))\b/i);
  }
});

test("hint prompt asks for guidance without the full answer and includes the question", () => {
  const request = buildTutorRequest("hint", lessonCtx, "simple");
  assert.ok(request);
  assert.equal(request.id, "hint");
  assert.equal(request.level, "simple");
  assert.match(request.prompt, /Which keyword starts a function definition\?/);
  assert.match(request.prompt, /not the full answer/);
  assert.match(request.system, /very simply/);
  assert.equal(request.context.title, lessonCtx.title);
});

test("why-wrong request explains the wrong answer and asks for another try", () => {
  const request = buildTutorRequest("why-wrong", lessonCtx, "detailed");
  assert.ok(request);
  assert.match(request.prompt, /"return"/);
  assert.match(request.prompt, /Which keyword starts a function definition\?/);
  assert.match(request.prompt, /what is right, what is wrong, why/);
  assert.match(request.prompt, /Let me try again/);
  assert.match(request.system, /include why it works/);
  assert.equal(buildTutorRequest("why-wrong", { ...lessonCtx, lastCorrect: true }), null);
});

test("requests refuse actions without lesson context and never leak extra fields", () => {
  assert.equal(buildTutorRequest("simplify", {}), null);
  assert.equal(buildTutorRequest("does-not-exist", lessonCtx), null);
  const request = buildTutorRequest("practice", { ...lessonCtx, history: ["private"], profile: { name: "x" } });
  assert.ok(request);
  assert.equal(request.context.history, undefined);
  assert.equal(request.context.profile, undefined);
  assert.ok(!JSON.stringify(request).includes("private"));
});

const fakeLesson = {
  id: "L05",
  title: "Functions: named, reusable steps",
  outcome: "Write and call a simple function.",
  objectives: ["Explain what a Python function does.", "Write a simple function."],
  terms: [{ term: "function", def: "A named block of code you can call again." }, { term: "argument", def: "A value you pass into a function." }],
  practice: { brief: "Write greet(name) and call it twice.", hints: ["Start with the def keyword.", "Indent the body by four spaces."] },
  quiz: [{ q: "Which keyword starts a function definition?", options: ["def", "return", "class", "import"], answer: 0, why: "def starts a function definition." }],
};

test("offline tutor replies are grounded in the lesson and do not reveal quiz answers", () => {
  const hint = buildLocalTutorResponse("hint", lessonCtx, fakeLesson);
  // Two wrong answers step to the second practice hint; the solution stays hidden.
  assert.ok(hint && hint.text.includes("Indent the body by four spaces."));
  assert.doesNotMatch(hint.text, /def greet/);
  assert.match(hint.text, /A hint, not the answer/);
  assert.match(hint.text, /Defining a function/);
  assert.equal(hint.links[0].href, "#/lesson/L05");
  assert.ok(!hint.text.includes("return"));
  const firstHint = buildLocalTutorResponse("hint", { ...lessonCtx, wrongCount: 1 }, fakeLesson);
  assert.ok(firstHint.text.includes("Start with the def keyword."));

  const why = buildLocalTutorResponse("why-wrong", lessonCtx, fakeLesson);
  assert.ok(why && why.text.includes("return") && why.text.includes("function — A named block"));
  assert.match(why.text, /What to check/);

  const practice = buildLocalTutorResponse("practice", lessonCtx, fakeLesson);
  assert.ok(practice && practice.text.includes("Which keyword starts a function definition?"));
  assert.ok(practice.text.includes("A. def") && practice.text.includes("D. import"));
  assert.ok(!practice.text.includes("def starts a function definition"));
  assert.ok(!/correct/i.test(practice.text));

  const simplify = buildLocalTutorResponse("simplify", lessonCtx, fakeLesson);
  assert.ok(simplify.text.includes("Write and call a simple function."));
  assert.ok(simplify.text.includes("Explain what a Python function does."));

  const words = buildLocalTutorResponse("words", lessonCtx, fakeLesson);
  assert.ok(words.text.includes("**function**") && words.text.includes("**argument**"));

  const challenge = buildLocalTutorResponse("challenge", lessonCtx, fakeLesson);
  assert.equal(challenge.links[0].href, "#/projects");
  assert.ok(challenge.text.includes("Projects"));

  assert.equal(buildLocalTutorResponse("unknown", lessonCtx, fakeLesson), null);
  // Every offline reply is honest about its source.
  for (const id of ["simplify", "example", "hint", "why-wrong", "steps", "words", "practice", "challenge"]) {
    const reply = buildLocalTutorResponse(id, lessonCtx, fakeLesson);
    assert.ok(reply && /Grounded in this lesson/.test(reply.text), `${id} carries the grounded note`);
    assert.doesNotMatch(reply.text, /you (?:passed|completed|mastered)/i);
  }
});

test("offline tutor reply works with no lesson data and stays useful", () => {
  const reply = buildLocalTutorResponse("hint", { lessonId: "L99", title: "Topic", question: "What is a loop?", wrongCount: 2 }, null);
  assert.ok(reply && reply.text.includes("What is a loop?"));
  assert.equal(reply.links[0].href, "#/lesson/L99");
});

test("context block stays small and lists only known lesson facts", () => {
  const block = tutorContextBlock({
    ...lessonCtx,
    title: "T".repeat(400),
    outcome: "O".repeat(400),
    objectives: Array.from({ length: 8 }, (_, i) => `Goal ${i} ${"y".repeat(300)}`),
    code: "SECRET_CODE",
    completed: { L01: true },
  });
  assert.ok(block.length <= 800);
  assert.match(block, /Tutor lesson context/);
  assert.match(block, /Section in view: Defining a function/);
  assert.match(block, /marked wrong/);
  assert.ok(!block.includes("SECRET_CODE"));
  assert.ok(!block.includes("completed"));
});

test("Godot context builder keeps stage, code and error but drops body, quiz answers and history", () => {
  assert.equal(GODOT_LESSONS.length, 45, "the tutor is tested across the whole Godot track");
  for (const lesson of GODOT_LESSONS) {
    const extra = {
      section: "Step 1",
      learnerCode: "extends Node2D\n\nfunc _ready() -> void:\n\tprint(\"typed here\")",
      lastError: "res://main.gd:4 - Parse Error: Expected end of statement",
      project: "g-player",
      history: [{ role: "user", text: "SECRET_HISTORY" }],
      profile: { name: "PRIVATE_NAME" },
      quizAnswers: { 0: 2 },
      body: "FULL_LESSON_BODY_SHOULD_NOT_LEAK",
      practice: { code: "SHOULD_NOT_LEAK" },
      completed: { G01: true },
    };
    const built = buildTutorContext(lesson, extra);
    assert.equal(built.lessonId, lesson.id);
    assert.equal(built.title, lesson.title);
    assert.equal(built.track, "godot");
    assert.equal(built.stage, lesson.stage, `${lesson.id} stage`);
    assert.equal(built.stageTitle, lesson.stageTitle, `${lesson.id} stage title`);
    assert.equal(built.topic, lesson.topic, `${lesson.id} topic`);
    assert.ok(built.objectives.length >= 3 && built.objectives.length <= 4, `${lesson.id} compact objectives`);
    assert.ok(built.revisionObjectives.length >= 2, `${lesson.id} revision focus`);
    assert.equal(built.learnerCode, extra.learnerCode);
    assert.equal(built.lastError, extra.lastError);
    assert.equal(built.project, "g-player");
    const serialised = JSON.stringify(built);
    for (const secret of ["SECRET_HISTORY", "PRIVATE_NAME", "FULL_LESSON_BODY", "SHOULD_NOT_LEAK"]) {
      assert.ok(!serialised.includes(secret), `${lesson.id} context must drop ${secret}`);
    }
    for (const key of ["completed", "quizAnswers", "history", "profile", "body", "practice"]) {
      assert.equal(built[key], undefined, `${lesson.id} context must drop field ${key}`);
    }
    assert.ok(!Object.keys(built).some((key) => /answer|solution/i.test(key)), `${lesson.id} no quiz answer fields`);
    const block = tutorContextBlock(built);
    assert.ok(block.length <= 1400, `${lesson.id} context block stays compact (${block.length})`);
    assert.match(block, /Stage \d+ — /, `${lesson.id} stage in prompt`);
    assert.match(block, /Learner code:/, `${lesson.id} code in prompt`);
    assert.match(block, /Last Godot error:/, `${lesson.id} error in prompt`);
    assert.ok(!block.includes("FULL_LESSON_BODY"), `${lesson.id} no full body`);
  }
  const long = buildTutorContext(godotLesson, { learnerCode: "x".repeat(5000), lastError: "e".repeat(5000) });
  assert.ok(long.learnerCode.length <= 700);
  assert.ok(long.lastError.length <= 320);
  // The legacy `code` field stays dropped; pages use `learnerCode`.
  assert.equal(trimTutorContext({ title: "T", code: "LEGACY" }).code, undefined);
  const kept = trimTutorContext({ title: "T", track: "godot", learnerCode: godotCtx.learnerCode, lastError: godotCtx.lastError });
  assert.equal(kept.learnerCode, godotCtx.learnerCode);
  assert.equal(kept.lastError, godotCtx.lastError);
});

test("Godot system prompt adds Godot 4.5 rules and leaves Python prompts alone", () => {
  const prompt = buildTutorSystemPrompt(godotCtx, "standard");
  assert.match(prompt, /Godot 4\.5/);
  assert.match(prompt, /Use tabs for indentation/);
  assert.match(prompt, /no KinematicBody2D, no yield/);
  assert.match(prompt, /1 Nudge, 2 Approach, 3 Next step, 4 Full explanation/);
  assert.match(prompt, /Call causes possible, not certain; never claim you ran Godot/);
  assert.match(prompt, /res:\/\/main\.gd:3 - Parse Error/);
  const pythonPrompt = buildTutorSystemPrompt(lessonCtx, "standard");
  assert.doesNotMatch(pythonPrompt, /Godot tutoring rules/);
  assert.doesNotMatch(buildTutorSystemPrompt({}), /Godot tutoring rules/);
  assert.equal(isGodotContext(godotCtx), true);
  assert.equal(isGodotContext({ lessonId: "G01" }), true);
  assert.equal(isGodotContext(lessonCtx), false);
});

test("four progressive hints exist for every Godot lesson and never jump to the answer early", () => {
  for (const lesson of GODOT_LESSONS) {
    const hints = buildProgressiveTutorHints({ lessonId: lesson.id, title: lesson.title, track: "godot", objectives: lesson.objectives }, lesson);
    assert.deepEqual(hints.map((hint) => hint.title), ["Nudge", "Approach", "Next step", "Full explanation"], lesson.id);
    for (const hint of hints) {
      assert.ok(hint.body && hint.body.length > 12, `${lesson.id} ${hint.title} body`);
      assert.equal(typeof hint.level, "number");
    }
    for (const early of hints.slice(0, 3)) {
      assert.doesNotMatch(early.body, /```/, `${lesson.id} ${early.title} must not reveal code blocks`);
    }
    assert.match(hints[3].body, /```gdscript/, `${lesson.id} full explanation shows GDScript`);
    assert.ok(hints[3].points.length >= 1, `${lesson.id} full explanation points`);
  }
});

test("Godot quick actions add hints 2-4 and error help only on Godot lessons", () => {
  const ids = quickTutorActions(godotCtx).filter((action) => action.available).map((action) => action.id);
  for (const id of ["simplify", "example", "hint", "steps", "words", "practice", "challenge", "hint-2", "hint-3", "hint-full", "godot-error"]) {
    assert.ok(ids.includes(id), `missing available Godot action ${id}`);
  }
  const pythonIds = quickTutorActions(lessonCtx).filter((action) => action.available).map((action) => action.id);
  for (const id of ["hint-2", "hint-3", "hint-full", "godot-error"]) {
    assert.ok(!pythonIds.includes(id), `${id} is Godot-only`);
  }
  assert.ok(quickTutorActions({}).every((action) => action.available === false));
  for (const action of quickTutorActions(godotCtx)) {
    assert.doesNotMatch(action.prompt, /\b(?:please\s+(?:use|keep|give|explain)|don'?t\s+(?:use|give)|do not\s+(?:use|give)|keep\s+(?:answers?|it|replies?|explanations?))\b/i);
  }
  const full = buildTutorRequest("hint-full", godotCtx, "detailed");
  assert.ok(full);
  assert.match(full.prompt, /full explanation/i);
  assert.match(full.system, /include why it works/);
  const errReq = buildTutorRequest("godot-error", godotCtx);
  assert.ok(errReq);
  assert.match(errReq.prompt, /Expected end of statement/);
  assert.match(errReq.prompt, /possible causes/);
  const noErr = buildTutorRequest("godot-error", { ...godotCtx, lastError: "" });
  assert.match(noErr.prompt, /paste the first error line/i);
  assert.equal(buildTutorRequest("hint-2", lessonCtx), null, "Godot hint 2 is not offered on Python lessons");
});

test("offline Godot hint and error replies are grounded and honest", () => {
  for (const lesson of GODOT_LESSONS) {
    const reply = buildLocalTutorResponse("hint-full", { ...godotCtx, lessonId: lesson.id, title: lesson.title }, lesson);
    assert.ok(reply, `${lesson.id} full hint`);
    assert.match(reply.text, /Full explanation/);
    assert.match(reply.text, /Grounded in this lesson/);
    assert.doesNotMatch(reply.text, /you (?:passed|completed|mastered)/i);
    const early = buildLocalTutorResponse("hint-2", { ...godotCtx, lessonId: lesson.id, title: lesson.title }, lesson);
    assert.match(early.text, /Hint 2 — Approach/);
    assert.doesNotMatch(early.text, /```/, `${lesson.id} hint 2 stays a hint`);
  }
  for (const id of ["hint-2", "hint-3", "hint-full", "godot-error"]) {
    const reply = buildLocalTutorResponse(id, godotCtx, godotLesson);
    assert.ok(reply && reply.text.length > 40, `${id} reply`);
    assert.match(reply.text, /Grounded in this lesson/);
  }
  const errorReply = buildLocalTutorResponse("godot-error", godotCtx, godotLesson);
  assert.match(errorReply.text, /Possible causes/);
  assert.match(errorReply.text, /not certain/);
  assert.match(errorReply.text, /Corrected example \(Godot 4\.5\)/);
  assert.match(errorReply.text, /Your turn/);
  assert.ok(errorReply.text.includes("Expected end of statement"));
  assert.ok(errorReply.links.some((link) => link.href === "#/lesson/G45"));
  const noCode = buildLocalTutorResponse("godot-error", { ...godotCtx, learnerCode: "" }, godotLesson);
  assert.match(noCode.text, /do not have your script in context/);
  const noError = buildLocalTutorResponse("godot-error", { ...godotCtx, lastError: "" }, godotLesson);
  assert.match(noError.text, /Paste the FIRST line/);
  assert.match(noError.text, /file name and line number/);
});

test("Godot error analyzer covers common errors with possible causes and Godot 4 fixes", () => {
  const cases = [
    ["Parse Error: Expected end of statement at res://player.gd:4", "expected-end-of-statement"],
    ["res://player.gd:7 - Parse Error: Identifier \"speeed\" not declared in the current scope.", "identifier-not-declared"],
    ["Node not found: Player (relative to res://main.gd:3)", "node-not-found"],
    ["Invalid call. Nonexistent function 'start' on a null instance", "null-instance"],
    ["Signal 'pressed' is already connected to callable '_on_pressed'", "signal-already-connected"],
    ["Invalid call. Nonexistent function 'show_health' in base 'Node'. Expected 2 arguments", "wrong-argument-count"],
    ["Cannot assign a value of type String to variable of type int", "type-mismatch"],
    ["Parse Error: Used space character for indentation instead of tab", "indentation"],
    ["Invalid call. Nonexistent function 'foo' in base 'Node'", "invalid-call"],
  ];
  for (const [text, id] of cases) {
    const result = analyzeGodotError(text, "extends Node");
    assert.equal(result.matched, true, `${id} matched`);
    assert.equal(result.id, id, `${id} classification for ${text}`);
    assert.ok(result.type.length > 5 && result.meaning.length > 30, `${id} plain meaning`);
    assert.ok(result.where.length > 15, `${id} where to look`);
    assert.ok(Array.isArray(result.causes) && result.causes.length >= 2, `${id} possible causes`);
    assert.ok(result.corrected.includes("\t") || result.corrected.includes("func "), `${id} corrected example`);
    assert.doesNotMatch(result.corrected, /\byield\b|KinematicBody2D|(^|[^@])\bexport\s+var\b/, `${id} corrected example uses Godot 4`);
    assert.doesNotMatch(result.corrected, /\nonready\s+var/, `${id} no Godot 3 onready`);
    assert.ok(result.why.length > 20, `${id} why the fix works`);
    assert.ok(result.avoid.length >= 1, `${id} how to avoid`);
    assert.ok(result.youDo.length > 10, `${id} independent check`);
    assert.equal(result.observed, true);
    assert.equal(result.codeSupplied, true);
    assert.match(result.note, /Possible causes only/);
    assert.match(formatGodotErrorHelp(result), /Possible causes/);
  }
  const loc = analyzeGodotError("res://player.gd:7 - Parse Error: Identifier \"speeed\" not declared in the current scope.");
  assert.match(loc.where, /res:\/\/player\.gd:7/);
  assert.ok(loc.causes.some((cause) => /typo|capitalisation|spelling/i.test(cause)));
  const unknown = analyzeGodotError("something odd happened");
  assert.equal(unknown.matched, false);
  assert.equal(unknown.id, "unknown");
  assert.equal(unknown.corrected, "");
  assert.match(formatGodotErrorHelp(unknown), /Unrecognised or incomplete error/);
  assert.match(formatGodotErrorHelp(unknown), /Paste the first error line/i);
  const answered = answerGodotError(cases[0][0], "extends Node");
  assert.match(answered.text, /Godot 4\.5/);
  assert.ok(answered.links.some((link) => link.href === "#/lesson/G45"));
  assert.equal(looksLikeGodotError("hello world"), false);
  assert.equal(looksLikeGodotError(cases[0][0]), true);
  assert.equal(extractGodotErrorText("My code fails: res://player.gd:4 - Parse Error: Expected end of statement"), "res://player.gd:4 - Parse Error: Expected end of statement");
  assert.equal(extractGodotErrorText("what is a variable"), "");
});

test("quick Godot help answers all listed topics with snippets and independent checks", () => {
  const ids = GODOT_QUICK_HELP.map((item) => item.id);
  for (const id of ["extends-node2d", "extends-characterbody2d", "ready-process-physics", "what-is-signal", "character-not-moving", "what-is-delta", "parser-error", "connect-button-signal", "node-not-found", "gdscript-indentation"]) {
    assert.ok(ids.includes(id), `quick help topic ${id}`);
  }
  assert.equal(GODOT_QUICK_HELP.length, 10, "ten quick Godot help topics");
  const samples = [
    ["What does extends Node2D mean?", "extends-node2d"],
    ["What does CharacterBody2D do?", "extends-characterbody2d"],
    ["Difference between _ready and _process and _physics_process", "ready-process-physics"],
    ["What is a signal in Godot?", "what-is-signal"],
    ["Why is my character not moving?", "character-not-moving"],
    ["What does delta do in Godot?", "what-is-delta"],
    ["How do I read a parser error?", "parser-error"],
    ["How do I connect a button signal in code?", "connect-button-signal"],
    ["Node not found: Player", "node-not-found"],
    ["GDScript tabs and spaces indentation", "gdscript-indentation"],
  ];
  for (const [question, id] of samples) {
    const answer = answerGodotQuestion(question, "standard");
    assert.ok(answer, `${id} answer`);
    assert.equal(answer.topic, id, `${id} matched topic for: ${question}`);
    assert.match(answer.text, /```gdscript/, `${id} has a Godot snippet`);
    assert.match(answer.text, /\*\*(?:Your turn|Check yourself):/, `${id} ends with a check`);
    assert.match(answer.text, /not a live model/, `${id} honest source note`);
    assert.doesNotMatch(answer.text, /\byield\b|KinematicBody2D|(^|[^@])\bexport\s+var\b/);
    assert.ok(answer.links.some((link) => link.href === "#/godot"));
  }
  assert.equal(answerGodotQuestion("how do I boil rice"), null);
  assert.equal(answerGodotQuestion(""), null);
  assert.equal(isGodotQuestion("What does delta do in Godot?"), true);
  assert.equal(isGodotQuestion("how do I boil rice"), false);
});

test("Godot project tutor context carries learner code, error and honest labels", () => {
  const godotProject = PROJECTS.find((project) => project.subject === "Godot" && project.id === "g-player-stats");
  const pythonProject = PROJECTS.find((project) => project.subject !== "Godot");
  assert.ok(godotProject && pythonProject);
  assert.equal(buildGodotProjectTutorContext(pythonProject), null, "Python projects keep their own context path");
  const untouched = buildGodotProjectTutorContext(godotProject, null, {});
  assert.equal(untouched.project, "g-player-stats");
  assert.equal(untouched.track, "godot");
  assert.equal(untouched.lessonId, godotProject.lessonIds[0]);
  assert.equal(untouched.section, "Godot project workspace");
  assert.ok(untouched.title.length > 0);
  assert.equal(untouched.learnerCode, undefined, "untouched starter code is not labelled learner code");
  assert.equal(untouched.lastError, undefined);
  const live = buildGodotProjectTutorContext(godotProject, GODOT_LESSONS.find((lesson) => lesson.id === "G20"), {
    learnerCode: "extends Node\n\nfunc _ready() -> void:\n\tprint(score)",
    lastError: "Static check report (not Godot output): 1 of 3 checks failed",
  });
  assert.equal(live.project, "g-player-stats");
  assert.equal(live.lessonId, "G20");
  assert.match(live.learnerCode, /print\(score\)/);
  assert.match(live.lastError, /Static check report/);
  const block = tutorContextBlock(live);
  assert.match(block, /Godot project workspace/);
  assert.match(block, /print\(score\)/);
  assert.match(block, /Static check report/);
  const source = readFileSync(new URL("../js/views/projects.js", import.meta.url), "utf8");
  for (const marker of ["buildGodotProjectTutorContext", "replaceTutorContext", "Error message from Godot", "Static check report (not Godot output)"]) {
    assert.ok(source.includes(marker), `projects.js should include ${marker}`);
  }
  // Replacing the context must drop cleared fields so a cleared error box or
  // reset project cannot leave stale lastError or learnerCode for the tutor.
  clearTutorContext();
  setTutorContext({ project: "g-player-stats", learnerCode: "extends Node", lastError: "old error" });
  replaceTutorContext({ project: "g-player-stats", section: "Godot project workspace" });
  const cleared = getTutorContext();
  assert.equal(cleared.lastError, undefined, "clearing the error box removes stale lastError");
  assert.equal(cleared.learnerCode, undefined, "resetting code removes stale learnerCode");
  assert.equal(cleared.project, "g-player-stats");
  clearTutorContext();
});

test("refine.js wires the Godot tutor actions and has no fake pause", () => {
  const source = readFileSync(new URL("../js/refine.js", import.meta.url), "utf8");
  for (const marker of ["answerGodotQuestion", "answerGodotError", "extractGodotErrorText", "godotTutorOverride", "learnerCode", "lastError", "mode: \"godot-tutor\"", "quickTutorActions"]) {
    assert.ok(source.includes(marker), `refine.js should include ${marker}`);
  }
  assert.doesNotMatch(source, /aria-label="Pause|data-refine-pause|>Pause<|Pause generating|resume generation/i, "no fake Pause control");
  assert.match(source, /Stop generating/);
  const steps = buildTutorRequest("hint-3", godotCtx);
  assert.ok(steps && /Next step/.test(steps.prompt) && /next step/i.test(steps.system));
});
