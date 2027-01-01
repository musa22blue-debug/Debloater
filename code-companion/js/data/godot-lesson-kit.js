// Shared builders for the new Godot 4.5 lessons (G16-G45).
// A lesson is plain data. The same lesson view renders it and the tests below
// check its teaching structure, so every lesson teaches, shows code and practises.
import { p, h, ul, ol, code, tip, warn, note, steps, table, check } from "./schema.js";

/** GDScript code block. Use real tabs inside the source. */
export const gd = (source, opts = {}) => code(source, { lang: "gdscript", ...opts });

/** Body blocks. */
export const blocks = { p, h, ul, ol, gd, tip, warn, note, steps, table, check };
export { p, h, ul, ol, tip, warn, note, steps, table, check };

/** Glossary block for the lesson body (optional). */
export const termsBlock = (...pairs) => ({ t: "terms", items: pairs.map(([term, def]) => ({ term, def })) });

/** Glossary pairs for the lesson's `terms` array. */
export const glossary = (...pairs) => pairs.map(([term, def]) => ({ term, def }));

/** A document link shown in the lesson's Docs panel. */
export const doc = (title, url, note) => ({ title, url, note });

/** One independent exercise. Types: predict, identify, complete, debug, create, modify, explain. */
export const exercise = (type, prompt, options, answer, why, extra = {}) => {
  if (Array.isArray(options) && options.length) {
    return { type, prompt, options, answer, why, ...extra };
  }
  // Open task (create / explain / modify): self-check against a sample answer.
  return { type, prompt, options: [], answer: -1, why, sample: options || "", ...extra };
};

const TWO_SPACE_TABS = /^( {2,})/m;

/**
 * Normalise and check one new Godot lesson.
 * Throws a readable Error with every missing or weak field, so a bad lesson
 * fails at import/test time instead of shipping half-empty teaching content.
 */
export function godotLesson(id, def) {
  const lesson = {
    id,
    track: "godot",
    title: def.title,
    blurb: def.blurb,
    minutes: def.minutes,
    outcome: def.outcome,
    objectives: def.objectives || [],
    prerequisites: def.prerequisites || [],
    stage: def.stage || 0,
    topic: def.topic || "",
    keywords: def.keywords || [],
    body: def.body || [],
    practice: { mode: "godot", ...(def.practice || {}) },
    quiz: def.quiz || [],
    terms: (def.terms || []).map((pair) => (Array.isArray(pair) ? { term: pair[0], def: pair[1] } : pair)),
    exercises: def.exercises || [],
    revisionObjectives: def.revisionObjectives || [],
    projectIds: def.projectIds || [],
    docs: def.docs || [],
    video: def.video || { query: def.videoQuery || `${def.title} Godot 4 GDScript tutorial` },
  };

  const problems = validateGodotLesson(lesson);
  if (problems.length) {
    throw new Error(`Godot lesson ${id} is not complete:\n- ${problems.join("\n- ")}`);
  }
  return lesson;
}

/** Return a list of problems. Empty means the lesson meets the teaching schema. */
export function validateGodotLesson(lesson) {
  const problems = [];
  const need = (ok, message) => { if (!ok) problems.push(message); };
  need(lesson.id && /^G\d\d$/.test(lesson.id), "id must look like G16");
  need(typeof lesson.title === "string" && lesson.title.length >= 4, "title");
  need(typeof lesson.blurb === "string" && lesson.blurb.length >= 20, "blurb (20+ chars)");
  need(Number.isFinite(lesson.minutes) && lesson.minutes >= 5 && lesson.minutes <= 45, "minutes (5-45)");
  need(typeof lesson.outcome === "string" && /^You can /.test(lesson.outcome), "outcome must start with 'You can '");
  need(Array.isArray(lesson.objectives) && lesson.objectives.length >= 3, "at least 3 objectives");
  need(typeof lesson.topic === "string" && lesson.topic.length >= 2, "topic");
  need(Array.isArray(lesson.keywords) && lesson.keywords.length >= 3, "at least 3 search keywords");
  need(Array.isArray(lesson.revisionObjectives) && lesson.revisionObjectives.length >= 2, "at least 2 revisionObjectives");

  const body = lesson.body || [];
  need(body.length >= 14 && body.length <= 24, `body must have 14-24 blocks (has ${body.length})`);
  const headings = body.filter((b) => b.t === "h");
  need(headings.filter((b) => /^Step \d+/.test(b.text || "")).length >= 3, "at least 3 'Step N — ...' headings");
  const codes = body.filter((b) => b.t === "code");
  need(codes.length >= 3, `at least 3 GDScript code blocks in the body (has ${codes.length})`);
  need(codes.some((b) => /^Worked example:/.test(b.title || "")), "one code block titled 'Worked example: ...'");
  for (const [i, block] of codes.entries()) {
    need(block.lang === "gdscript", `body code block ${i + 1} must use gd(...)`);
    need(typeof block.source === "string" && block.source.trim().length > 20, `body code block ${i + 1} source is too short`);
    need(!/^\s*def\s/m.test(block.source || ""), `body code block ${i + 1} uses Python def`);
    need(!/\byield\b/.test(block.source || ""), `body code block ${i + 1} uses Godot 3 yield`);
    need(!/\bKinematicBody2D\b/.test(block.source || ""), `body code block ${i + 1} uses Godot 3 KinematicBody2D`);
    need(!/(?<!@)\bexport\s+var\b/.test(block.source || ""), `body code block ${i + 1} uses Godot 3 export var (use @export)`);
    need(!TWO_SPACE_TABS.test(block.source || ""), `body code block ${i + 1} indents with spaces; GDScript uses tabs`);
  }
  const checks = body.filter((b) => b.t === "check");
  need(checks.length >= 2, "at least 2 quick check blocks");
  for (const [i, item] of checks.entries()) {
    need(typeof item.q === "string" && item.q.trim().length > 8, `check ${i + 1} question`);
    need(Array.isArray(item.options) && item.options.length === 3, `check ${i + 1} needs exactly 3 options`);
    need(new Set(item.options).size === (item.options || []).length, `check ${i + 1} options must be unique`);
    need(Number.isInteger(item.answer) && item.answer >= 0 && item.answer < (item.options || []).length, `check ${i + 1} answer index`);
    need(typeof item.why === "string" && item.why.length >= 20, `check ${i + 1} why (20+ chars)`);
  }
  need(body.some((b) => b.t === "callout" && b.kind === "warn"), "one warn(...) callout for a common mistake");
  const rememberIndex = body.findIndex((b) => b.t === "h" && /What to remember/.test(b.text || ""));
  need(rememberIndex >= 0 && rememberIndex >= body.length - 2, "ends with a 'What to remember' heading in the last 2 blocks");

  const practice = lesson.practice || {};
  need(practice.mode === "godot", "practice.mode must be 'godot'");
  need(typeof practice.title === "string" && practice.title.length >= 4, "practice.title");
  need(typeof practice.brief === "string" && practice.brief.length >= 20, "practice.brief");
  need(Array.isArray(practice.steps) && practice.steps.length >= 3, "practice.steps needs 3+ steps");
  need(typeof practice.outcome === "string" && practice.outcome.length >= 15, "practice.outcome (what you should see)");
  need(Array.isArray(practice.checks) && practice.checks.length >= 2, "practice.checks needs 2+ checks");
  need(Array.isArray(practice.hints) && practice.hints.length >= 1, "practice.hints needs at least 1 hint");
  if (practice.code) {
    need(/^[\w.-]+\.gd$/.test(practice.fileName || ""), "practice.fileName must be a .gd file name");
    need(practice.code.includes("\t"), "practice.code must use tabs");
    need(practice.code.trim().length > 20, "practice.code is too short");
  }

  need(Array.isArray(lesson.quiz) && lesson.quiz.length >= 2, "2+ quiz questions");
  for (const [i, question] of (lesson.quiz || []).entries()) {
    need(typeof question.q === "string" && question.q.length > 8, `quiz ${i + 1} question`);
    need(Array.isArray(question.options) && question.options.length >= 3, `quiz ${i + 1} options`);
    need(new Set(question.options || []).size === (question.options || []).length, `quiz ${i + 1} options must be unique`);
    need(Number.isInteger(question.answer) && question.answer >= 0 && question.answer < (question.options || []).length, `quiz ${i + 1} answer index`);
    need(typeof question.why === "string" && question.why.length > 20, `quiz ${i + 1} why (over 20 chars)`);
  }
  need(Array.isArray(lesson.terms) && lesson.terms.length >= 2, "2+ glossary terms");
  for (const term of lesson.terms || []) {
    need(term && term.term && term.def && String(term.def).length >= 8, `term '${term && term.term}' needs a definition`);
  }

  const exercises = lesson.exercises || [];
  need(exercises.length >= 5, `at least 5 independent exercises (has ${exercises.length})`);
  const types = new Set(exercises.map((item) => item.type));
  for (const required of ["predict", "debug", "complete", "modify", "explain"]) {
    need(types.has(required), `missing exercise type '${required}'`);
  }
  for (const [i, item] of exercises.entries()) {
    need(typeof item.prompt === "string" && item.prompt.length >= 12, `exercise ${i + 1} prompt`);
    need(typeof item.why === "string" && item.why.length >= 12, `exercise ${i + 1} why`);
    if ((item.options || []).length) {
      need(Array.isArray(item.options) && item.options.length >= 3, `exercise ${i + 1} needs 3+ options`);
      need(Number.isInteger(item.answer) && item.answer >= 0 && item.answer < item.options.length, `exercise ${i + 1} answer index`);
    } else {
      need(typeof item.sample === "string" && item.sample.length >= 10, `open exercise ${i + 1} needs a sample answer`);
    }
  }

  need(Array.isArray(lesson.docs) && lesson.docs.length >= 1, "at least 1 official docs link");
  for (const link of lesson.docs || []) {
    need(/^https:\/\/docs\.godotengine\.org\//.test(link.url || ""), `doc link must be on docs.godotengine.org (${link.url})`);
  }
  return problems;
}
