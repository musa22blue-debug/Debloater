// Measure the deterministic side of the Refine AI learning tutor pipeline.
// This script builds real contexts, prompts, hints and offline replies for all
// 45 Godot lessons. It does NOT load a language model and does NOT use the web.
// Run from code-companion/:  node scripts/measure-ai-pipeline.mjs
import os from "node:os";
import { performance } from "node:perf_hooks";
import { GODOT_LESSONS } from "../js/data/godot.js";
import { LESSONS } from "../js/data/lessons/index.js";
import { buildTutorContext } from "../js/learning/tutor-context.js";
import {
  trimTutorContext, tutorContextBlock, quickTutorActions, buildTutorRequest, buildTutorSystemPrompt,
  buildProgressiveTutorHints, buildLocalTutorResponse, answerGodotQuestion, answerGodotError,
  extractGodotErrorText, GODOT_QUICK_HELP,
} from "../js/learning/tutor-prompts.js";

const ROUNDS = 40;
const WARMUP = 5;
const bytes = (value) => Buffer.byteLength(String(value ?? ""), "utf8");

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * q))];
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return {
    median: Number(at(0.5).toFixed(4)),
    p95: Number(at(0.95).toFixed(4)),
    mean: Number(mean.toFixed(4)),
    min: Number(sorted[0].toFixed(4)),
    max: Number(sorted[sorted.length - 1].toFixed(4)),
  };
}

function round(fn) {
  return () => {
    let out;
    for (let i = 0; i < GODOT_LESSONS.length; i += 1) out = fn(GODOT_LESSONS[i], i);
    return out;
  };
}

function bench(fn, rounds = ROUNDS) {
  for (let i = 0; i < WARMUP; i += 1) fn();
  const times = [];
  const payloads = [];
  for (let i = 0; i < rounds; i += 1) {
    const t0 = performance.now();
    const out = fn();
    times.push(performance.now() - t0);
    if (out && typeof out === "object" && Number.isFinite(out.bytes)) payloads.push(out.bytes);
  }
  return { msPerRound: stats(times), payloadBytes: payloads.length ? stats(payloads) : null };
}

// A realistic learner context for each lesson: stage, topic, revision focus,
// a short practice snippet, one parse error and the linked project.
const contexts = GODOT_LESSONS.map((lesson) => {
  const code = String(lesson.practice?.code || "extends Node2D\n\nfunc _ready() -> void:\n\tprint(\"Hello\")").slice(0, 420);
  return buildTutorContext(lesson, {
    section: "Practice",
    learnerCode: code,
    lastError: "res://player.gd:4 - Parse Error: Expected end of statement",
    project: "g-player",
    lastAnswer: "return",
    lastCorrect: false,
    wrongCount: 1,
  });
});

const sampleQuestions = GODOT_QUICK_HELP.map((item) => item.label);
const sampleErrors = [
  "Parse Error: Expected end of statement at res://player.gd:4",
  "res://player.gd:7 - Parse Error: Identifier \"speeed\" not declared in the current scope.",
  "Node not found: Player (relative to res://main.gd:3)",
  "Invalid call. Nonexistent function 'start' on a null instance",
  "Signal 'pressed' is already connected to callable '_on_pressed'",
  "Invalid call. Nonexistent function 'show_health' in base 'Node'. Expected 2 arguments",
  "Cannot assign a value of type String to variable of type int",
  "Parse Error: Used space character for indentation instead of tab",
  "Invalid call. Nonexistent function 'foo' in base 'Node'",
];

const contextRounds = bench(round((lesson, index) => {
  const built = buildTutorContext(lesson, {
    section: "Practice",
    learnerCode: String(lesson.practice?.code || "").slice(0, 420),
    lastError: "res://player.gd:4 - Parse Error: Expected end of statement",
    project: "g-player",
  });
  const trimmed = trimTutorContext(built);
  const block = tutorContextBlock(trimmed);
  return { bytes: bytes(block) };
}));

const promptRounds = bench(round((lesson, index) => {
  const c = contexts[index];
  const actions = quickTutorActions(c);
  const system = buildTutorSystemPrompt(c, "standard");
  const hintFull = buildTutorRequest("hint-full", c, "standard");
  const errReq = buildTutorRequest("godot-error", c, "standard");
  return { bytes: bytes(system) + bytes(hintFull?.prompt || "") + bytes(errReq?.prompt || "") + bytes(actions.map((a) => a.prompt).join(" ")) };
}));

const hintRounds = bench(round((lesson, index) => {
  const hints = buildProgressiveTutorHints(contexts[index], lesson);
  return { bytes: bytes(hints.map((hint) => hint.body).join("\n")) };
}));

const replyActions = ["simplify", "hint", "hint-2", "hint-3", "hint-full", "godot-error", "steps", "words", "practice", "challenge"];
const replyRounds = bench(round((lesson, index) => {
  let total = 0;
  for (const action of replyActions) total += bytes(buildLocalTutorResponse(action, contexts[index], lesson)?.text || "");
  return { bytes: total };
}));

const quickRounds = bench(() => {
  let total = 0;
  for (const question of sampleQuestions) {
    const answer = answerGodotQuestion(question, "standard");
    if (answer) total += bytes(answer.text);
  }
  return { bytes: total };
});

const errorRounds = bench(() => {
  let total = 0;
  for (const errorText of sampleErrors) {
    const extracted = extractGodotErrorText(`My code fails: ${errorText}`);
    const answer = answerGodotError(extracted || errorText, "extends Node2D\n\nfunc _ready() -> void:\n\tpass");
    total += bytes(answer.text);
  }
  return { bytes: total };
});

const generalLesson = LESSONS.find((lesson) => lesson.id === "L05") || LESSONS[0];
const generalCtx = {
  lessonId: generalLesson.id,
  title: generalLesson.title,
  track: "python",
  outcome: generalLesson.outcome,
  objectives: generalLesson.objectives,
  section: "Defining a function",
  lastAnswer: "return",
  lastCorrect: false,
  wrongCount: 2,
};
const generalPromptRounds = bench(() => {
  const block = tutorContextBlock(trimmedContext(generalCtx));
  const system = buildTutorSystemPrompt(generalCtx, "standard");
  const reply = buildLocalTutorResponse("hint", generalCtx, generalLesson);
  return { bytes: bytes(block) + bytes(system) + bytes(reply?.text || "") };
});
function trimmedContext(value) { return trimTutorContext(value); }

// Whole-pipeline process cost for one Godot lesson turn (context + prompt + hint + offline reply).
const oneTurnRounds = bench(() => {
  let total = 0;
  for (let i = 0; i < GODOT_LESSONS.length; i += 1) {
    const lesson = GODOT_LESSONS[i];
    const c = contexts[i];
    const block = tutorContextBlock(c);
    const system = buildTutorSystemPrompt(c, "standard");
    const hints = buildProgressiveTutorHints(c, lesson);
    const reply = buildLocalTutorResponse("hint-2", c, lesson);
    total += bytes(block) + bytes(system) + bytes(hints[3].body) + bytes(reply?.text || "");
  }
  return { bytes: total };
});

const heapBefore = process.memoryUsage();
const cpuBefore = process.cpuUsage();
const wall0 = performance.now();
for (let i = 0; i < 10; i += 1) {
  // Repeat the same kind of work as the reply, prompt and hint rounds.
  for (let j = 0; j < GODOT_LESSONS.length; j += 1) {
    const lesson = GODOT_LESSONS[j];
    const c = contexts[j];
    quickTutorActions(c);
    buildTutorSystemPrompt(c, "standard");
    buildProgressiveTutorHints(c, lesson);
    buildLocalTutorResponse("hint-full", c, lesson);
    buildLocalTutorResponse("godot-error", c, lesson);
  }
}
const wallMs = performance.now() - wall0;
const cpu = process.cpuUsage(cpuBefore);
const heapAfter = process.memoryUsage();

const perLessonTurn = {
  contextMsEquivalent: Number((contextRounds.msPerRound.median / GODOT_LESSONS.length).toFixed(4)),
  promptMsEquivalent: Number((promptRounds.msPerRound.median / GODOT_LESSONS.length).toFixed(4)),
  hintMsEquivalent: Number((hintRounds.msPerRound.median / GODOT_LESSONS.length).toFixed(4)),
  offlineReplyMsEquivalent: Number((replyRounds.msPerRound.median / GODOT_LESSONS.length).toFixed(4)),
};

const report = {
  generatedAt: new Date().toISOString(),
  environment: {
    node: process.version,
    platform: `${os.platform()} ${os.release()} (${os.arch()})`,
    cpu: os.cpus()[0]?.model || "unknown",
    logicalCpus: os.cpus().length,
    totalRamGb: Number((os.totalmem() / 1024 ** 3).toFixed(1)),
    modelLoaded: false,
    networkUsed: false,
  },
  scope: {
    godotLessons: GODOT_LESSONS.length,
    rounds: ROUNDS,
    warmupRounds: WARMUP,
    note: "Timings cover deterministic JavaScript only: context trimming, prompt building, hint building, quick-help and offline replies. No live language model was loaded or measured.",
  },
  godotTrack: {
    contextBuild: contextRounds,
    promptBuild: promptRounds,
    hintBuild: hintRounds,
    offlineReplies: replyRounds,
    progressiveHintLevels: 4,
    offlineActions: replyActions.length,
    quickHelpTopics: GODOT_QUICK_HELP.length,
    errorSamples: sampleErrors.length,
  },
  quickHelpRounds: quickRounds,
  errorAnalyzerRounds: errorRounds,
  generalPythonPrompt: generalPromptRounds,
  wholeTurnAll45Lessons: oneTurnRounds,
  perLessonEquivalentMs: perLessonTurn,
  processCostOver10Rounds: {
    wallMs: Number(wallMs.toFixed(1)),
    cpuUserMs: Number((cpu.user / 1000).toFixed(1)),
    cpuSystemMs: Number((cpu.system / 1000).toFixed(1)),
    heapUsedBeforeMb: Number((heapBefore.heapUsed / 1024 ** 2).toFixed(1)),
    heapUsedAfterMb: Number((heapAfter.heapUsed / 1024 ** 2).toFixed(1)),
    heapDeltaMb: Number(((heapAfter.heapUsed - heapBefore.heapUsed) / 1024 ** 2).toFixed(1)),
    rssMb: Number((heapAfter.rss / 1024 ** 2).toFixed(1)),
    note: "Node process measurements only, not model RAM/CPU or GPU use.",
  },
};

console.log("Refine AI tutor pipeline measurement");
console.log(`Godot lessons: ${GODOT_LESSONS.length} · rounds per stage: ${ROUNDS} · warmup: ${WARMUP}`);
console.log(`Environment: ${report.environment.cpu}, ${report.environment.logicalCpus} logical CPUs, ${report.environment.totalRamGb} GB RAM, Node ${report.environment.node}`);
console.log("");
console.log("Stage (all 45 lessons per round)        median ms   p95 ms   median payload bytes");
const row = (label, data) => console.log(`${label.padEnd(40)} ${String(data.msPerRound.median).padStart(9)} ${String(data.msPerRound.p95).padStart(8)} ${String(data.payloadBytes?.median ?? "-").padStart(22)}`);
row("Context build + trim + block", contextRounds);
row("Prompt + quick actions + system", promptRounds);
row("4-level progressive hints", hintRounds);
row("Offline replies (10 actions)", replyRounds);
row("Quick help (10 topics)", quickRounds);
row("Error analyzer (9 samples)", errorRounds);
row("General Python prompt + hint", generalPromptRounds);
row("Whole turn (context+prompt+hint+reply)", oneTurnRounds);
console.log("");
console.log("Per-lesson equivalent median ms:", JSON.stringify(perLessonTurn));
console.log("Process over 10 mixed rounds:", JSON.stringify(report.processCostOver10Rounds));
console.log("");
console.log("Limits: no local or remote language model was loaded. First-token latency, tokens/second, live streaming speed, model RAM/CPU/GPU use and answer quality from a live model are NOT measured by this script.");
console.log("");
console.log("JSON:");
console.log(JSON.stringify(report, null, 2));
