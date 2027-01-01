// Pure tutor prompts and context trimming for the Refine AI learning tutor.
// No DOM access: Node imports this file directly for tests.
//
// Rules built in here:
// - The tutor sees only the lesson context it needs, never the whole history.
// - It teaches first (hint, guiding question, worked check) and explains wrong
//   answers (what is right, what is wrong, why, the idea, how to improve).
// - It must not invent lesson facts or claim progress or mastery.

export const TUTOR_LEVELS = Object.freeze([
  Object.freeze({ id: "simple", label: "Simple", hint: "Very short sentences and plain words" }),
  Object.freeze({ id: "standard", label: "Standard", hint: "Beginner course level with one example" }),
  Object.freeze({ id: "detailed", label: "Detailed", hint: "More depth, edge cases and checks" }),
]);

const LEVEL_IDS = TUTOR_LEVELS.map((item) => item.id);

const LEVEL_GUIDE = {
  simple: "Explain very simply: short sentences, everyday words, one idea at a time.",
  standard: "Explain at a beginner course level: clear steps and one concrete example.",
  detailed: "Explain in more detail: include why it works, one edge case and how to check the result.",
};

export function normalizeTutorLevel(value) {
  const id = String(value || "").trim().toLowerCase();
  return LEVEL_IDS.includes(id) ? id : "standard";
}

function text(value, max) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

// Keep code and error output readable: preserve line breaks, trim each line,
// collapse long blank runs and clip to a small size.
function multiline(value, max) {
  return String(value ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}

function clipInline(value, max) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

/** True when the context belongs to the Godot / GDScript track. */
export function isGodotContext(input = {}) {
  const c = input && typeof input === "object" ? input : {};
  const lessonId = String(c.lessonId || "");
  return c.track === "godot" || /^G\d+$/.test(lessonId);
}

/**
 * Keep only the fields the tutor needs, clipped to small sizes. Any other
 * property (full state, chat history, profile details) is dropped.
 */
export function trimTutorContext(input = {}) {
  const src = input && typeof input === "object" ? input : {};
  const out = {};
  const lessonId = text(src.lessonId, 40);
  if (lessonId) out.lessonId = lessonId;
  const title = text(src.title, 120);
  if (title) out.title = title;
  const moduleName = text(src.module, 80);
  if (moduleName) out.module = moduleName;
  const track = text(src.track, 20);
  if (track) out.track = track;
  const outcome = text(src.outcome, 220);
  if (outcome) out.outcome = outcome;
  const section = text(src.section, 120);
  if (section) out.section = section;
  const question = text(src.question, 220);
  if (question) out.question = question;
  const lastAnswer = text(src.lastAnswer, 260);
  if (lastAnswer) out.lastAnswer = lastAnswer;
  if (src.lastCorrect === true || src.lastCorrect === false) out.lastCorrect = src.lastCorrect;
  const wrongCount = Number(src.wrongCount);
  if (Number.isFinite(wrongCount) && wrongCount > 0) out.wrongCount = Math.min(99, Math.floor(wrongCount));
  const objectives = Array.isArray(src.objectives)
    ? src.objectives.map((item) => text(item, 160)).filter(Boolean).slice(0, 5)
    : [];
  if (objectives.length) out.objectives = objectives;
  const mistakes = Array.isArray(src.mistakes)
    ? src.mistakes.slice(-5).map((item) => {
      if (typeof item === "string") return text(item, 200);
      if (!item || typeof item !== "object") return "";
      const q = text(item.question ?? item.q, 140);
      const a = text(item.answer ?? item.lastAnswer ?? item.a, 160);
      if (q && a) return `${q} → ${a}`;
      return q || a;
    }).filter(Boolean)
    : [];
  if (mistakes.length) out.mistakes = mistakes;
  // Godot fields. `code` stays dropped for backwards compatibility: pages send
  // learner code only through `learnerCode`, and errors through `lastError`.
  if (isGodotContext({ track: out.track, lessonId: out.lessonId })) {
    const stage = Number(src.stage);
    if (Number.isFinite(stage) && stage > 0) out.stage = Math.min(20, Math.floor(stage));
    const stageTitle = text(src.stageTitle, 80);
    if (stageTitle) out.stageTitle = stageTitle;
    const topic = text(src.topic, 40);
    if (topic) out.topic = topic;
    const revisionObjectives = Array.isArray(src.revisionObjectives)
      ? src.revisionObjectives.map((item) => text(item, 140)).filter(Boolean).slice(0, 4)
      : [];
    if (revisionObjectives.length) out.revisionObjectives = revisionObjectives;
  }
  const learnerCode = multiline(src.learnerCode, 700);
  if (learnerCode) out.learnerCode = learnerCode;
  const lastError = multiline(src.lastError, 320);
  if (lastError) out.lastError = lastError;
  const project = text(src.project, 100);
  if (project) out.project = project;
  return out;
}

function hasLesson(c) {
  return Boolean(c.lessonId || c.title || c.outcome || (c.objectives && c.objectives.length));
}

/** Short context block for the course model and connected models. */
export function tutorContextBlock(input = {}) {
  const c = trimTutorContext(input);
  if (!hasLesson(c)) return "";
  // Priority order: lesson, stage, section, the learner's last answer (so wrong-
  // answer feedback always has it), goal, objectives, question, revision focus,
  // learner code, last error, project, count, mistakes.
  const rows = [];
  const add = (label, value, max) => {
    const v = text(value, max);
    if (v) rows.push(`- ${label}: ${v}`);
  };
  const addRaw = (label, value, max) => {
    const raw = multiline(value, max);
    if (!raw) return;
    const body = raw.split("\n").map((line) => `    ${line}`).join("\n");
    rows.push(`- ${label}:\n${body}`);
  };
  const trackLabel = c.track === "godot" ? "Godot + GDScript" : c.track;
  add("Lesson", c.title, 80);
  add("Track", trackLabel, 24);
  if (c.stage) {
    add("Stage", `Stage ${c.stage}${c.stageTitle ? ` — ${c.stageTitle}` : ""}${c.topic ? ` · topic: ${c.topic}` : ""}`, 110);
  }
  add("Section in view", c.section, 70);
  if (c.lastAnswer) {
    const tag = c.lastCorrect === false ? " (marked wrong)" : c.lastCorrect === true ? " (correct)" : "";
    add(`Learner's last answer${tag}`, c.lastAnswer, 140);
  }
  add("Goal", c.outcome, 110);
  add("Objectives", c.objectives?.join("; "), 200);
  add("Question in view", c.question, 110);
  add("Revision focus", c.revisionObjectives?.join("; "), 180);
  addRaw("Learner code", c.learnerCode, 420);
  addRaw("Last Godot error", c.lastError, 220);
  add("Project", c.project, 80);
  if (c.wrongCount) add("Wrong answers so far", String(c.wrongCount), 10);
  add("Recent mistakes", c.mistakes?.join(" | "), 110);
  const cap = (c.learnerCode || c.lastError || c.revisionObjectives || c.project) ? 1400 : 800;
  const lines = ["Tutor lesson context (use only these facts):"];
  let used = lines[0].length;
  for (const row of rows) {
    if (used + row.length + 1 > cap) {
      const room = cap - used - 2;
      if (room >= 24) lines.push(`${row.slice(0, room - 1)}…`);
      break;
    }
    lines.push(row);
    used += row.length + 1;
  }
  return lines.join("\n");
}

/** System prompt for a teaching assistant that fits the open lesson. */
export function buildTutorSystemPrompt(input = {}, levelValue = "standard") {
  const c = trimTutorContext(input);
  const level = normalizeTutorLevel(levelValue);
  const lines = [
    "You are Refine AI, a patient teaching assistant inside Code Companion.",
    "Teaching rules:",
    "- Teach for understanding. Use only the lesson facts given below. Do not invent lesson requirements, questions, answers or progress.",
    "- Never claim the learner passed, completed, mastered or retained anything. The app records progress, not you.",
    "- If the learner has not tried yet, give one hint and a guiding question first. Do not reveal the full answer immediately.",
    "- When the learner's answer is wrong: say what is right, what is wrong, why, the idea involved and how to improve. Then let them try again before showing the full solution.",
    "- If the learner tried and still asks for the answer, explain it clearly step by step.",
    "- For code and maths, show a worked check. Never claim you ran code.",
    "- Be encouraging, plain and short. No fake praise.",
    `- Explanation depth: ${LEVEL_GUIDE[level]}`,
  ];
  if (isGodotContext(c)) {
    lines.push(
      "Godot tutoring rules:",
      "- Target Godot 4.5 with GDScript. Use tabs for indentation and Godot 4 APIs only.",
      "- Never suggest Godot 3 syntax: no KinematicBody2D, no yield, no bare export or onready keywords.",
      "- Progressive hint levels: 1 Nudge, 2 Approach, 3 Next step, 4 Full explanation. Use the level the learner asked for.",
      "- If learner code or an error is supplied, quote only what is there. Call causes possible, not certain; never claim you ran Godot.",
      "- For a fix, explain the cause, show the smallest corrected GDScript snippet, explain the changed line, and end with one small check the learner can try.",
    );
  }
  if (c.lastCorrect === false) {
    lines.push("- The learner's last answer is wrong. Follow the wrong-answer feedback rule before giving the final answer.");
  }
  if (hasLesson(c)) {
    lines.push("", tutorContextBlock(c));
  } else {
    lines.push("", "No lesson is open. Help with study and coding questions only.");
  }
  return lines.join("\n");
}

const ACTIONS = [
  {
    id: "simplify",
    label: "Explain simply",
    build: (c) => `Explain ${c.title ? `"${c.title}"` : "this lesson"} more simply, step by step. Short sentences and one everyday example.`,
  },
  {
    id: "example",
    label: "Another example",
    build: (c) => `Give me another concrete example for ${c.title ? `"${c.title}"` : "this lesson"}${c.section ? ` (section: ${c.section})` : ""}. Use a different example if you can.`,
  },
  {
    id: "hint",
    label: "Give me a hint",
    build: (c) => (c.question
      ? `Give me a hint for this question: "${c.question}". Point me to the idea to use, not the full answer.`
      : `Give me a hint for the next step in ${c.title ? `"${c.title}"` : "this lesson"}${c.section ? ` (section: ${c.section})` : ""}. Point me to the idea to use, not the full answer.`),
  },
  {
    id: "why-wrong",
    label: "Why is this wrong?",
    when: (c) => c.lastCorrect === false,
    build: (c) => `My answer to "${c.question || "the check"}" was: "${c.lastAnswer || ""}". That is wrong. Explain what is right, what is wrong, why, the idea involved and how to improve. Let me try again.`,
  },
  {
    id: "steps",
    label: "Break into steps",
    build: (c) => `Break ${c.title ? `"${c.title}"` : "this topic"}${c.section ? ` (section: ${c.section})` : ""} into a short numbered list of steps I can follow.`,
  },
  {
    id: "words",
    label: "Difficult words",
    build: (c) => `Explain the difficult words in ${c.title ? `"${c.title}"` : "this section"}${c.section ? ` (${c.section})` : ""} in plain language.`,
  },
  {
    id: "practice",
    label: "Similar practice question",
    build: (c) => `Give me one similar practice question for ${c.title ? `"${c.title}"` : "this topic"}${c.section ? ` (${c.section})` : ""}. Wait for my answer before showing the solution.`,
  },
  {
    id: "challenge",
    label: "Challenge me",
    build: (c) => `Give me a small challenge that uses ${c.title ? `"${c.title}"` : "this topic"} in a new situation.`,
  },
  {
    id: "hint-2",
    label: "Hint 2 · Approach",
    when: (c) => isGodotContext(c),
    build: (c) => `Give me hint level 2 (Approach) for ${c.title ? `"${c.title}"` : "this Godot lesson"}${c.section ? ` (section: ${c.section})` : ""}. Point me to the concept and the next thing to inspect. Do not include the full code answer.`,
  },
  {
    id: "hint-3",
    label: "Hint 3 · Next step",
    when: (c) => isGodotContext(c),
    build: (c) => `Give me hint level 3 (Next step) for ${c.title ? `"${c.title}"` : "this Godot lesson"}${c.section ? ` (section: ${c.section})` : ""}. Name the exact next step to try in Godot and what result to expect. Keep the full explanation back.`,
  },
  {
    id: "hint-full",
    label: "Full explanation",
    when: (c) => isGodotContext(c),
    build: (c) => `Give me the full explanation (hint level 4) for ${c.title ? `"${c.title}"` : "this Godot lesson"}${c.section ? ` (section: ${c.section})` : ""}. Show the reasoning step by step and one short Godot 4.5 example, then one check I can try myself.`,
  },
  {
    id: "godot-error",
    label: "Explain my Godot error",
    when: (c) => isGodotContext(c),
    build: (c) => (c.lastError
      ? `Explain this Godot error: "${c.lastError}". Say what it means, where to look, possible causes, show a corrected Godot 4.5 snippet and how to avoid it next time.`
      : "Help me read and fix a Godot error. If no error text is in the context yet, ask me to paste the first error line from the Output or Debugger panel, including the file name and line number."),
  },
];

/**
 * Quick actions for the open lesson. `why-wrong` only shows after a wrong
 * answer. Actions need lesson context (title or lesson id).
 */
export function quickTutorActions(input = {}) {
  const c = trimTutorContext(input);
  const lessonReady = Boolean(c.lessonId || c.title);
  return ACTIONS.map((action) => ({
    id: action.id,
    label: action.label,
    available: lessonReady && (!action.when || action.when(c)),
    prompt: action.build(c),
  }));
}

const LOCAL_NOTE = "Grounded in this lesson. Connect a model or install Refine AI 6's local model for a fuller back-and-forth.";

/**
 * Offline tutor replies built only from the real lesson data (objectives, terms,
 * practice hints, quiz). Used when no connected or local language model is
 * available. Never shows quiz answers and never claims progress.
 */
export function buildLocalTutorResponse(actionId, input = {}, lesson = null) {
  const c = trimTutorContext(input);
  const l = lesson && typeof lesson === "object" ? lesson : null;
  const title = c.title || (l && l.title) || "this lesson";
  const outcome = c.outcome || (l && l.outcome) || "";
  const objectives = (c.objectives?.length ? c.objectives : Array.isArray(l?.objectives) ? l.objectives : [])
    .map((item) => text(item, 180)).filter(Boolean);
  const section = c.section || "";
  const terms = (Array.isArray(l?.terms) ? l.terms : [])
    .filter((term) => term && term.term && term.def)
    .slice(0, 3);
  const hints = (Array.isArray(l?.practice?.hints) ? l.practice.hints : []).map((item) => text(item, 200)).filter(Boolean);
  const brief = text(l?.practice?.brief, 220);
  const quiz = (Array.isArray(l?.quiz) ? l.quiz : []).filter((item) => item && item.q && Array.isArray(item.options));
  const links = c.lessonId && actionId !== "challenge" ? [{ label: `Open ${title}`, href: `#/lesson/${c.lessonId}` }] : [];
  const done = (lines, extraLinks = links) => ({ text: `${lines.join("\n")}\n\n_${LOCAL_NOTE}_`, links: extraLinks });

  if (actionId === "simplify") {
    const lines = [`**${title} in simple words**`];
    if (outcome) lines.push("", outcome);
    if (objectives.length) lines.push("", ...objectives.map((item) => `• ${item}`));
    if (brief) lines.push("", `**Try this:** ${brief}`);
    return done(lines);
  }
  if (actionId === "hint") {
    const lines = ["**A hint, not the answer**"];
    if (c.question) lines.push("", `Question: ${c.question}`);
    const wrong = Math.max(0, (Number(c.wrongCount) || 1) - 1);
    const hint = hints.length ? hints[Math.min(wrong, hints.length - 1)] : "";
    if (hint) lines.push("", `• ${hint}`);
    if (objectives[0]) lines.push("", `**Idea to use:** ${objectives[0]}`);
    if (section) lines.push("", `Re-read the section **${section}**${l ? " in this lesson" : ""}.`);
    lines.push("", "Try it once, then ask for another hint or ask why an answer was wrong.");
    return done(lines);
  }
  if (actionId === "why-wrong") {
    const lines = ["**Let us look at that answer**"];
    if (c.question) lines.push("", `Question: ${c.question}`);
    if (c.lastAnswer) lines.push("", `Your answer: **${c.lastAnswer}**`);
    lines.push("", "It is marked wrong, so check the idea the question tests.");
    const keyTerm = terms.find((term) => c.question && c.question.toLowerCase().includes(String(term.term).toLowerCase())) || terms[0];
    if (keyTerm) lines.push("", `**The idea:** ${keyTerm.term} — ${text(keyTerm.def, 200)}`);
    if (objectives[0]) lines.push("", `**What to check:** ${objectives[0]}`);
    if (section) lines.push("", `Read **${section}** again, then try the question once more.`);
    return done(lines);
  }
  if (actionId === "example") {
    const lines = [`**Another example for ${title}**`];
    if (brief) lines.push("", brief);
    if (hints[0]) lines.push("", `Worked step: ${hints[0]}`);
    if (objectives[0]) lines.push("", `Your turn: ${objectives[0]}`);
    if (!brief && !hints[0] && !objectives[0]) lines.push("", "Try a small example with one line, then change one value and predict the output.");
    return done(lines);
  }
  if (actionId === "steps") {
    const steps = objectives.length ? objectives : hints.length ? hints : [];
    const lines = [`**${title}, one step at a time**`];
    if (steps.length) lines.push("", ...steps.map((item, index) => `${index + 1}. ${item}`));
    else lines.push("", "1. Read the section again slowly.", "2. Name the idea in one sentence.", "3. Try the practice task.");
    if (brief) lines.push("", `Practice: ${brief}`);
    return done(lines);
  }
  if (actionId === "words") {
    const lines = [`**Words in ${title}**`];
    if (terms.length) lines.push("", ...terms.map((term) => `• **${term.term}** — ${text(term.def, 200)}`));
    else lines.push("", "This lesson does not list separate glossary terms. Ask about one word from the section.");
    return done(lines);
  }
  if (actionId === "practice") {
    const lines = ["**Practice question**"];
    const question = quiz[0];
    if (question) {
      lines.push("", question.q, "", ...question.options.slice(0, 4).map((option, index) => `${String.fromCharCode(65 + index)}. ${option}`), "", "Reply with your answer or ask for a hint. The explanation comes after you try.");
    } else if (objectives[0]) {
      lines.push("", `In one sentence: ${objectives[0]}`, "", "Write your answer, then compare it with the lesson section.");
    } else {
      lines.push("", "Pick one idea from this lesson and explain it in your own words.");
    }
    return done(lines);
  }
  if (actionId === "challenge") {
    const lines = ["**Challenge**"];
    if (objectives[0]) lines.push("", `Use ${title} in a new situation: ${objectives[0]}`);
    if (brief) lines.push("", `Build on this: ${brief}`);
    lines.push("", "When it works, open **Projects** for a bigger build.");
    return done(lines, [{ label: "Open Projects", href: "#/projects" }]);
  }
  if (actionId === "godot-error") {
    if (!c.lastError) {
      return done([
        "**Tell me the error**",
        "",
        "Paste the FIRST line from the Output or Debugger panel. Include the file name and line number, for example:",
        "",
        "```text",
        "res://player.gd:7 - Parse Error: Identifier \"speeed\" not declared in the current scope.",
        "```",
        "",
        "Also say what you expected to happen and what happened instead. Then I can explain the type, where to look, possible causes and a corrected Godot 4.5 example.",
      ]);
    }
    const help = answerGodotError(c.lastError, c.learnerCode || "");
    const extra = c.learnerCode ? [] : ["", "I do not have your script in context, so treat the causes as possibilities, not a diagnosis."];
    return done([help.text, ...extra], [...links, { label: "Open Debugging lesson", href: "#/lesson/G45" }]);
  }
  if (actionId === "hint-2" || actionId === "hint-3" || actionId === "hint-full") {
    const levels = buildProgressiveTutorHints(c, l);
    const pick = actionId === "hint-2" ? levels[1] : actionId === "hint-3" ? levels[2] : levels[3];
    const heading = actionId === "hint-2" ? "Hint 2 — Approach" : actionId === "hint-3" ? "Hint 3 — Next step" : "Full explanation";
    const lines = [`**${heading}**`];
    if (c.question) lines.push("", `Question: ${c.question}`);
    if (pick.body) lines.push("", pick.body);
    if (actionId === "hint-2") lines.push("", "Try the next small step before asking for hint 3.");
    if (actionId === "hint-3") lines.push("", "Do that step now. Ask for the full explanation only after you try it.");
    if (actionId === "hint-full") lines.push("", "Now close this answer and do the step once more from memory.");
    return done(lines);
  }
  return null;
}

/* ---------- progressive hints: Nudge -> Approach -> Next step -> Full explanation ---------- */

function lessonCode(lesson) {
  if (!lesson || typeof lesson !== "object") return "";
  const practiceCode = String(lesson.practice?.code || "").trim();
  if (practiceCode) return practiceCode;
  const blocks = Array.isArray(lesson.body) ? lesson.body : [];
  const worked = blocks.find((block) => block?.t === "code" && /^Worked example:/i.test(block.title || ""));
  const first = worked || blocks.find((block) => block?.t === "code" && typeof block.source === "string" && block.source.trim());
  return String(first?.source || "").trim();
}

/**
 * Four hint levels for any lesson. Levels 1-3 never show the solution; level 4
 * shows the worked steps and lesson code so the learner can compare and retry.
 */
export function buildProgressiveTutorHints(input = {}, lesson = null) {
  const c = trimTutorContext(input);
  const l = lesson && typeof lesson === "object" ? lesson : null;
  const godot = isGodotContext(c) || l?.track === "godot";
  const title = c.title || l?.title || "this lesson";
  const objectives = (c.objectives?.length ? c.objectives : Array.isArray(l?.objectives) ? l.objectives : [])
    .map((item) => text(item, 180)).filter(Boolean);
  const hints = (Array.isArray(l?.practice?.hints) ? l.practice.hints : []).map((item) => text(item, 200)).filter(Boolean);
  const steps = (Array.isArray(l?.practice?.steps) ? l.practice.steps : []).map((item) => text(item, 200)).filter(Boolean);
  const checks = (Array.isArray(l?.practice?.checks) ? l.practice.checks : []).map((item) => text(item, 160)).filter(Boolean);
  const terms = (Array.isArray(l?.terms) ? l.terms : []).filter((term) => term && term.term && term.def);
  const code = lessonCode(l);
  const firstObjective = objectives[0] || `Understand ${title}.`;
  const nudge = hints[0] || (godot
    ? `Look at the goal: ${firstObjective} Name the Godot node or GDScript keyword at the centre of it.`
    : `Look at the goal: ${firstObjective} Name the one idea the question is testing.`);
  const approach = hints[1] || (terms[0]
    ? `Use the idea of **${terms[0].term}**: ${text(terms[0].def, 180)}`
    : `Re-read the section${c.section ? ` "${c.section}"` : ""} and connect it to: ${objectives[1] || firstObjective}`);
  const nextStep = steps[0]
    ? `${steps[0]}${steps[1] ? ` Then: ${steps[1]}` : ""}`
    : (godot ? "In Godot 4.5, change one line or value, press F6, and read the Output panel for the result." : "Change one value, run it, and compare the output with your prediction.");
  const fullParts = [];
  if (steps.length) fullParts.push(...steps.map((item, index) => `${index + 1}. ${item}`));
  if (code) fullParts.push("", godot ? "```gdscript" : "```python", code, "```");
  if (checks[0]) fullParts.push("", `**Check:** ${checks[0]}`);
  fullParts.push("", "Compare your attempt with this, then say aloud why each line works.");
  return [
    { level: 1, id: "nudge", title: "Nudge", body: nudge },
    { level: 2, id: "approach", title: "Approach", body: approach },
    { level: 3, id: "next-step", title: "Next step", body: nextStep },
    { level: 4, id: "full", title: "Full explanation", body: fullParts.join("\n"), code, points: steps.length ? steps : objectives },
  ];
}

/* ---------- Godot quick help topics (offline, deterministic) ---------- */

const GD_NOTE = "Offline Godot 4.5 guidance built into the tutor. It is deterministic, not a live model. Run the code in Godot to confirm.";
const gdLines = (...rows) => rows.join("\n");

/** Quick-help topics for common Godot 4.5 questions. Each answer has a check. */
export const GODOT_QUICK_HELP = [
  {
    id: "extends-node2d",
    label: "What does extends Node2D mean?",
    patterns: [/\bextends\s+node2d\b/i, /\bwhat\s+does\s+extends\b/i],
    title: "`extends Node2D`",
    answer: () => gdLines(
      "**What it means**",
      "`extends Node2D` says: this script belongs to a **Node2D**, a 2D node with position, rotation and scale. It names the node type the script is attached to.",
      "",
      "```gdscript",
      "extends Node2D",
      "",
      "func _ready() -> void:",
      "\tposition = Vector2(100, 100)",
      "```",
      "",
      "**Key lines**",
      "- `extends Node2D` must match the node you attach the script to, or Godot rejects it.",
      "- `_ready()` runs once when the node enters the scene tree.",
      "- `position` is a `Vector2` measured in pixels from the parent origin.",
      "",
      "**Your turn:** attach the script to a Node2D, press F6, then change `100, 100` and predict where the node moves.",
    ),
  },
  {
    id: "extends-characterbody2d",
    label: "What does CharacterBody2D do?",
    patterns: [/\bcharacterbody2d\b/i, /\bextends\s+characterbody/i],
    title: "`extends CharacterBody2D`",
    answer: () => gdLines(
      "**What it does**",
      "`CharacterBody2D` is a physics body built for a controlled character. It gives your script `velocity` and `move_and_slide()`. Add a `CollisionShape2D` child (with a shape) and a `Sprite2D` or `Polygon2D` child so the player can collide and be seen.",
      "",
      "```gdscript",
      "extends CharacterBody2D",
      "",
      "@export var speed: float = 250.0",
      "",
      "func _physics_process(_delta: float) -> void:",
      "\tvar direction := Input.get_axis(\"ui_left\", \"ui_right\")",
      "\tvelocity.x = direction * speed",
      "\tmove_and_slide()",
      "```",
      "",
      "**Key lines**",
      "- `velocity` is in pixels per second. Setting `velocity.x` chooses the horizontal speed.",
      "- `move_and_slide()` moves the body, stops at collisions and uses physics delta for you.",
      "- `@export` shows `speed` in the Inspector so you can tune it without editing code.",
      "",
      "**Check yourself:** what happens if you remove the `CollisionShape2D` child? Think first, then test it in Godot.",
    ),
  },
  {
    id: "ready-process-physics",
    label: "_ready vs _process vs _physics_process",
    patterns: [/\b_ready\b[\s\S]*\b_process\b|\b_process\b[\s\S]*\b_physics_process\b|\blifecycle\b/i],
    title: "`_ready`, `_process` and `_physics_process`",
    answer: () => gdLines(
      "**Three moments in a node's life**",
      "- `_ready()` runs once, when the node and its children are in the scene tree. Use it for setup: connect signals, hide panels, start timers.",
      "- `_process(delta)` runs every rendered frame. Use it for visuals, input checks and anything tied to drawing.",
      "- `_physics_process(delta)` runs at a fixed physics rate (60 times a second by default). Use it for movement and collisions.",
      "",
      "```gdscript",
      "extends Node2D",
      "",
      "func _ready() -> void:",
      "\tprint(\"setup once\")",
      "",
      "func _process(delta: float) -> void:",
      "\trotation += delta",
      "",
      "func _physics_process(delta: float) -> void:",
      "\tposition.x += 120.0 * delta",
      "```",
      "",
      "**Key lines**",
      "- `delta` is the time since the previous step in seconds. Multiplying by `delta` keeps speed the same on fast and slow computers.",
      "- `move_and_slide()` belongs in `_physics_process` and already applies physics delta to `velocity`, so do not multiply `velocity` by `delta`.",
      "",
      "**Your turn:** change `120.0` to `240.0`, predict the movement speed, then run it.",
    ),
  },
  {
    id: "what-is-signal",
    label: "What is a signal?",
    patterns: [/\bsignals?\b/i],
    title: "Signals",
    answer: () => gdLines(
      "**What a signal is**",
      "A signal is a message a node sends when something happens. The sender does not need to know who is listening. A receiver connects a function to the signal and runs it when the signal fires.",
      "",
      "```gdscript",
      "extends Node2D",
      "",
      "signal health_changed(new_health: int)",
      "",
      "var health: int = 100",
      "",
      "func take_damage(amount: int) -> void:",
      "\thealth = max(0, health - amount)",
      "\thealth_changed.emit(health)",
      "```",
      "",
      "**Key lines**",
      "- `signal health_changed(new_health: int)` declares the message and its value.",
      "- `.emit(health)` sends the message with the new health value.",
      "- A receiver uses `health_changed.connect(_on_health_changed)`. Its function accepts one argument.",
      "",
      "**Your turn:** connect `health_changed` to a function that prints the new health, then call `take_damage(10)` in `_ready()`.",
    ),
  },
  {
    id: "character-not-moving",
    label: "Why is my character not moving?",
    patterns: [/character\s+(?:is\s+)?not\s+moving|player\s+(?:is\s+)?not\s+moving|(?:character|player)[\s\S]{0,30}(?:does not|doesn't|won't|will not)\s+move/i],
    title: "Character not moving",
    answer: () => gdLines(
      "**Check the five usual causes**",
      "I cannot see your scene, so treat these as possible causes, not a verdict.",
      "1. The script is attached to a `CharacterBody2D` and starts with `extends CharacterBody2D`.",
      "2. Movement code is in `_physics_process`, not only in `_ready`.",
      "3. The input actions exist in **Project Settings → Input Map**. `ui_left` and `ui_right` are built in; your own names must be added.",
      "4. `velocity` is set and `move_and_slide()` is called every physics frame.",
      "5. The node has a `CollisionShape2D` child with a shape, and the node is not frozen (`process_mode`).",
      "",
      "```gdscript",
      "extends CharacterBody2D",
      "",
      "@export var speed: float = 250.0",
      "",
      "func _physics_process(_delta: float) -> void:",
      "\tvar direction := Input.get_axis(\"ui_left\", \"ui_right\")",
      "\tvelocity.x = direction * speed",
      "\tmove_and_slide()",
      "```",
      "",
      "**Debug step:** add `print(direction)` inside `_physics_process`. If it stays `0`, the input action names or Input Map need attention. If it changes but the node stays still, check `move_and_slide()` and the CollisionShape2D.",
      "",
      "**Your turn:** add the print, run the scene, hold the arrow keys and report what it shows.",
    ),
  },
  {
    id: "what-is-delta",
    label: "What does delta do?",
    patterns: [/\bdelta\b/i],
    title: "`delta`",
    answer: () => gdLines(
      "**What delta is**",
      "`delta` is the time in seconds since the previous frame (in `_physics_process` it is the fixed physics step, usually 1/60 of a second). Multiply a speed in units per second by `delta` so movement is the same on slow and fast computers.",
      "",
      "```gdscript",
      "extends Node2D",
      "",
      "@export var speed: float = 200.0",
      "",
      "func _process(delta: float) -> void:",
      "\tposition.x += speed * delta",
      "```",
      "",
      "**Key lines**",
      "- `speed` is pixels per second. `speed * delta` is the pixels to move this frame.",
      "- Without `delta`, a faster computer would move the node further every second.",
      "- For `CharacterBody2D`, set `velocity` in pixels per second and call `move_and_slide()` in `_physics_process`; do not multiply `velocity` by `delta` yourself.",
      "",
      "**Your turn:** change `speed` to `400.0` and predict how long it takes to cross 400 pixels.",
    ),
  },
  {
    id: "parser-error",
    label: "How do I read a parser error?",
    patterns: [/parser error|parse error|expected end of statement|unexpected token|read (?:a |the )?error message/i],
    title: "Reading a parser error",
    answer: () => gdLines(
      "**Read the first error only**",
      "A parser error means Godot could not understand your script before running it. Open the **Output** or **Debugger** panel, read the first line that names a file and line number, and look at that line and the line just above it. Later errors are often caused by the first one.",
      "",
      "**Common causes**",
      "- Mixed spaces and tabs, or a block that is not indented under its header.",
      "- Missing `:` after `func`, `if`, `elif`, `else`, `for` or `while`.",
      "- A missing `)` or `]`, or an unclosed string quote.",
      "- Using `=` inside an `if` condition when you meant `==`.",
      "",
      "```gdscript",
      "extends Node2D",
      "",
      "func _ready() -> void:",
      "\tvar score: int = 10",
      "\tif score >= 10:",
      "\t\tprint(\"Level complete\")",
      "```",
      "",
      "**Your turn:** paste the first error line with its file name and line number here, and I will help you read it.",
    ),
  },
  {
    id: "connect-button-signal",
    label: "How do I connect a button signal?",
    patterns: [/connect[\s\S]{0,40}(?:button|pressed)|pressed\.connect|\.pressed[\s\S]{0,30}connect|button[\s\S]{0,30}signal/i],
    title: "Connecting a button signal in code",
    answer: () => gdLines(
      "**Connect in `_ready()`**",
      "Select the Button and give it a **Unique Name** (right-click the node → **Access as Unique Name**). Then connect its `pressed` signal in code. The handler takes no arguments because `pressed` sends none.",
      "",
      "```gdscript",
      "extends Control",
      "",
      "func _ready() -> void:",
      "\t%PlayButton.pressed.connect(_on_play_pressed)",
      "",
      "func _on_play_pressed() -> void:",
      "\tprint(\"Start game\")",
      "```",
      "",
      "**Key lines**",
      "- `%PlayButton` finds the node by its unique name, so moving the button in the scene tree does not break the path.",
      "- `.pressed.connect(...)` connects the signal once, when the scene is ready.",
      "- `_on_play_pressed` must exist in the same script and accept the argument list of the signal (none here).",
      "",
      "**Your turn:** add a `%QuitButton` and connect it to a second handler that prints a message.",
    ),
  },
  {
    id: "node-not-found",
    label: "Why is my node not found?",
    patterns: [/node not found|get_node[\s\S]{0,25}not found|node path[\s\S]{0,30}(?:wrong|broken|fails?|not found)/i],
    title: "Node not found",
    answer: () => gdLines(
      "**Possible causes**",
      "I cannot see your scene tree, so check these one at a time.",
      "- The path is relative to the node that owns the script. `$Player` means a direct child named Player.",
      "- The node was renamed or moved to another parent. Check the Scene panel spelling and capitals.",
      "- The node belongs to another scene that is not instanced in this scene yet.",
      "- The code runs before the node exists. Use `@onready` so the lookup waits for `_ready()`.",
      "- For UI or named nodes, a unique name is safer: right-click → Access as Unique Name, then use `%Name`.",
      "",
      "```gdscript",
      "extends Node2D",
      "",
      "@onready var player: CharacterBody2D = $Player",
      "@onready var score_label: Label = %ScoreLabel",
      "",
      "func _ready() -> void:",
      "\tscore_label.text = \"Score: 0\"",
      "\tprint(player.position)",
      "```",
      "",
      "**Debug step:** if a node is optional, `get_node_or_null(\"Player\")` returns `null` instead of crashing. Check for `null` before using it.",
      "",
      "**Your turn:** print `get_path()` from the node you expect, or paste the node-not-found error line here.",
    ),
  },
  {
    id: "gdscript-indentation",
    label: "GDScript tabs and indentation",
    patterns: [/indentation|indent(?:ing)?[\s\S]{0,30}(?:tab|space)|tabs?[\s\S]{0,15}spaces|space character[\s\S]{0,30}tab/i],
    title: "GDScript indentation",
    answer: () => gdLines(
      "**Use one tab per level**",
      "GDScript uses indentation to know which lines belong inside a function, `if`, `for` or `while`. Use one **tab** per level and never mix tabs with spaces. Every header line needs a colon at the end.",
      "",
      "```gdscript",
      "extends Node2D",
      "",
      "func _ready() -> void:",
      "\tvar health: int = 100",
      "\tif health > 0:",
      "\t\tprint(\"Still alive\")",
      "```",
      "",
      "**Why it works**",
      "- `func _ready() -> void:` opens a block, so the next line is indented one tab.",
      "- `if health > 0:` opens a nested block, so its body gets a second tab.",
      "- `	print(\"Still alive\")` belongs to the `if`, not to the function body.",
      "",
      "**Check yourself:** in the Godot script editor, open Edit → Editor Settings and search for indent settings; use **Convert Indentation to Tabs** on any script with spaces. Then re-run F6.",
    ),
  },
];

/** True when a question looks like a Godot / GDScript question. */
export function isGodotQuestion(question) {
  return /\b(?:godot|gdscript|node2d|characterbody2d|_ready|_process|_physics_process|move_and_slide|scene tree|signal|delta|tabs?|indentation|node path)\b/i.test(String(question || ""));
}

/** Answer a common Godot question offline. Returns null when nothing matches. */
export function answerGodotQuestion(question, levelValue = "standard") {
  const raw = String(question || "").trim();
  if (!raw) return null;
  // Specific button wiring questions also mention the word "signal", so check
  // the button-connect topic first and then run the normal topic order.
  const connectTopic = GODOT_QUICK_HELP.find((item) => item.id === "connect-button-signal");
  const hit = (connectTopic && connectTopic.patterns.some((pattern) => pattern.test(raw)) ? connectTopic : null)
    || GODOT_QUICK_HELP.find((item) => item.patterns.some((pattern) => pattern.test(raw)));
  if (!hit) return null;
  const level = normalizeTutorLevel(levelValue);
  const depth = level === "simple" ? "\n\n**In one line:** read the snippet, change one value, then run the check."
    : level === "detailed" ? "\n\n**Go deeper:** after the check works, change one thing at a time and predict the new result before you run Godot." : "";
  return { topic: hit.id, title: hit.title, text: `${hit.answer()}${depth}\n\n_${GD_NOTE}_`, links: [{ label: "Open the Godot track", href: "#/godot" }] };
}

/* ---------- Godot 4.5 error analyzer (deterministic, honest about certainty) ---------- */

const ERROR_RULES = [
  {
    id: "indentation",
    type: "Indentation / tab error",
    pattern: /indentation|expected indented block|unexpected indent|used space character|mixed use of tabs|tab character|inconsistent indentation/i,
    meaning: "GDScript uses indentation to mark blocks. The parser expected a tab (or a deeper level) and found something else.",
    where: "Open the script and line named in the first error line, then look at the line just above it.",
    causes: [
      "Spaces were used instead of tabs, or tabs and spaces were mixed on the same block.",
      "A line after func, if, elif, else, for or while is not indented one level deeper.",
      "A header line is missing its colon, so the parser never opened a block.",
    ],
    corrected: ["func _ready() -> void:", "\tvar health: int = 100", "\tif health > 0:", "\t\tprint(\"Still alive\")"].join("\n"),
    why: "Every header ends with a colon, the body is one tab deeper, and the nested if body is two tabs deep. Only tabs are used.",
    avoid: ["Set the editor to indent with tabs and run Convert Indentation to Tabs on older scripts.", "Check the line above the reported line when the error says expected indented block."],
    youDo: "Re-run F6 after converting the script to tabs. If one error remains, paste only that first line here.",
  },
  {
    id: "signal-already-connected",
    type: "Signal already connected",
    pattern: /already connected|signal ['\"]?[^'\"]+['\"]? .*connected/i,
    meaning: "The code connects the same signal to the same function more than once. Godot 4 refuses a duplicate connection to avoid running the handler twice.",
    where: "Find every .connect( call for that signal. It may be in _ready() and also in another function, or _ready() itself may run twice on a recreated node.",
    causes: [
      "The connect call is in _ready() and the scene or node is set up again without freeing the old connection.",
      "The same signal is connected both in the editor and again in code.",
      "Code runs on a signal that is already connected by another script.",
    ],
    corrected: ["func _ready() -> void:", "\tif not %PlayButton.pressed.is_connected(_on_play_pressed):", "\t\t%PlayButton.pressed.connect(_on_play_pressed)"].join("\n"),
    why: "is_connected() checks the exact signal and function pair first, so the connect call only runs once.",
    avoid: ["Pick one place to connect: the editor Connections panel or code, not both.", "Create a new node once; reuse it instead of calling _ready setup again on the same object."],
    youDo: "Add the is_connected() guard, press F6 twice, and check that the handler runs once per click.",
  },
  {
    id: "identifier-not-declared",
    type: "Identifier not declared",
    pattern: /identifier ['\"]?[^'\"]+['\"]? not declared|not declared in the current scope/i,
    meaning: "The script uses a name that Godot cannot find in this function, this script or the global names.",
    where: "The line named in the error. Check the spelling and the scope of the name there.",
    causes: [
      "A typo or different capitalisation: speed vs Speed.",
      "The variable is declared inside a different function, so it does not exist here.",
      "The var keyword is missing, or the variable is declared later in the function.",
      "A node or signal name was written without $, % or the object it belongs to.",
    ],
    corrected: ["var player_speed: float = 200.0", "", "func _process(delta: float) -> void:", "\tposition.x += player_speed * delta"].join("\n"),
    why: "player_speed is declared once at script level, so every function in the script can read it. The name matches exactly.",
    avoid: ["Declare shared values at script level with var or const.", "Turn on GDScript warnings in the editor so unused or unknown names show early."],
    youDo: "Compare the reported name with its declaration character by character, fix one difference, then run again.",
  },
  {
    id: "node-not-found",
    type: "Node not found",
    pattern: /node not found|node not found:|get_node[\s\S]{0,25}not found|path .* not found/i,
    meaning: "A node lookup such as $Player or get_node() did not find a node at that path from the script's node.",
    where: "The line with $, % or get_node(). Compare the path with the Scene panel while the scene is open.",
    causes: [
      "The node was renamed or moved to a different parent after the path was written.",
      "The path is relative to the script's node, so a sibling needs ../ or a different parent path.",
      "The node belongs to another scene that is not instanced in this scene yet.",
      "Code looks up the node before it exists. Use @onready for lookups used in _ready().",
    ],
    corrected: ["extends Node2D", "", "@onready var player: CharacterBody2D = $Player", "@onready var score_label: Label = %ScoreLabel", "", "func _ready() -> void:", "\tscore_label.text = \"Score: 0\"", "\tprint(player.position)"].join("\n"),
    why: "@onready waits until the node and its children are in the scene tree. $Player is a direct child, and %ScoreLabel uses a unique name that survives moving the node.",
    avoid: ["Use unique names (%Name) for nodes you reference often.", "For optional nodes use get_node_or_null() and check for null before using the result."],
    youDo: "Open the scene, print get_path() on the node you expect, and compare it with the path in the error.",
  },
  {
    id: "null-instance",
    type: "Null instance / call on a missing object",
    pattern: /null instance|on a null|nonexistent function .* on a null|base object of type '?Nil'?/i,
    meaning: "The code tried to use an object that is null (empty). A variable or node lookup returned nothing, and the next line called a function or property on it.",
    where: "The line named in the error and the line that assigned the variable used on it.",
    causes: [
      "A node lookup like $Timer returned null because the path or node name is wrong.",
      "The node was freed with queue_free(), or it has not been added with add_child() yet.",
      "load() or ResourceLoader failed, so a resource variable is null.",
      "A function forgot to return a value on one branch, so the caller receives null.",
    ],
    corrected: ["extends Node", "", "@onready var timer: Timer = $Timer", "", "func _ready() -> void:", "\tif timer != null:", "\t\ttimer.start()"].join("\n"),
    why: "@onready fills timer before _ready() runs, and the null check stops the call from crashing if the node is missing.",
    avoid: ["Check get_node_or_null() results for null.", "Use is_instance_valid() before using a node that may have been freed."],
    youDo: "Add a print of the variable just before the failing line. If it prints <null>, fix the lookup before anything else.",
  },
  {
    id: "wrong-argument-count",
    type: "Wrong number of arguments",
    pattern: /invalid call[\s\S]{0,80}expected|takes (?:only )?\d+ arguments?|expected \d+ arguments?|too (?:many|few) arguments|wrong number of arguments/i,
    meaning: "A function was called with a different number of values than its definition accepts.",
    where: "The call on the reported line and the func definition with the same name in this script or a built-in class.",
    causes: [
      "The function definition has more required parameters than the call supplies.",
      "An extra argument was passed, or a comma was left out so two arguments became one expression.",
      "The function name matches a built-in function with a different signature.",
    ],
    corrected: ["func show_health(current: int, maximum: int) -> void:", "\tprint(\"%d / %d\" % [current, maximum])", "", "func _ready() -> void:", "\tshow_health(80, 100)"].join("\n"),
    why: "show_health declares two parameters, and the call supplies two arguments in the same order.",
    avoid: ["Give parameters default values when they are optional: func show_health(current: int, maximum: int = 100).", "Count the parameters and the arguments when a call error appears."],
    youDo: "Count the parameters in the def and the arguments in the call, make them match, then run F6.",
  },
  {
    id: "type-mismatch",
    type: "Type mismatch",
    pattern: /cannot assign|type mismatch|cannot convert|cannot pass a value of type|is not a valid|value of type .* cannot/i,
    meaning: "A value of one type was used where Godot expected another type. GDScript does not silently convert text to numbers or a Vector2 to a float.",
    where: "The assignment, return or call on the reported line. Check the declared types around it.",
    causes: [
      "Assigning a String to an int or float variable, such as score = \"ten\" ",
      "Passing the wrong vector size, such as Vector3 to a Vector2 parameter.",
      "A function returns a different type from the one declared after ->.",
      "Input or text data needs converting first, for example int(text) or str(number).",
    ],
    corrected: ["var score: int = 10", "var label_text: String = str(score)", "", "func _ready() -> void:", "\tvar new_score: int = int(\"25\")", "\tprint(label_text, \" \", new_score)"].join("\n"),
    why: "str() converts the number to text for display, and int() converts numeric text to a whole number before it is stored in an int variable.",
    avoid: ["Use explicit conversion functions: str(), int(), float().", "Keep variable and function return types consistent with the values you store."],
    youDo: "Look at the declared type on the left of the reported line, convert the value on the right, then run again.",
  },
  {
    id: "expected-end-of-statement",
    type: "Syntax error: expected end of statement or unexpected token",
    pattern: /expected end of statement|unexpected token|expected identifier|expected ':'|expected \"\""?/i,
    meaning: "The parser could not finish reading a line or expression. Something in the syntax is incomplete or in the wrong place.",
    where: "The reported line and the line above it. Check brackets, quotes, colons and operators.",
    causes: [
      "A missing colon after func, if, elif, else, for or while.",
      "A missing closing parenthesis ), bracket ] or quote.",
      "Using = instead of == inside an if or while condition.",
      "A statement is split across lines without a continuation, or two statements share a line badly.",
    ],
    corrected: ["extends Node2D", "", "func _ready() -> void:", "\tvar score: int = 10", "\tif score == 10:", "\t\tprint(\"Level complete\")"].join("\n"),
    why: "Every header ends with a colon, the condition uses == for comparison, and the nested statement sits on its own indented line.",
    avoid: ["Write the colon first when you start a block.", "Check that every ( has a matching ) and every quote is closed."],
    youDo: "Read the reported line slowly from left to right and fix the first missing symbol. Then run F6.",
  },
  {
    id: "invalid-call",
    type: "Invalid call",
    pattern: /invalid call|nonexistent function/i,
    meaning: "The object exists, but it has no function or property with that name, or the call signature does not match.",
    where: "The call on the reported line and the type of object it is called on.",
    causes: [
      "The function name is misspelled or uses the wrong capital letters.",
      "The function is defined on a different node or script, not on the object used in the call.",
      "The method name comes from Godot 3 or another engine and does not exist in Godot 4.",
    ],
    corrected: ["extends Node2D", "", "func _ready() -> void:", "\tprint(\"Ready\")", "\tprint(get_tree().get_node_count())"].join("\n"),
    why: "Both calls are real Godot 4 methods on objects that exist: print() and get_tree().get_node_count().",
    avoid: ["Use the built-in Help search (F1) in Godot to check a method name for your version.", "Check which node owns the method before calling it from another node."],
    youDo: "Open the Help panel, search the method name, and compare it with the reported line.",
  },
];

/** Analyse Godot error text. Causes are possible, never certain. */
export function analyzeGodotError(errorText, codeText = "") {
  const raw = multiline(errorText, 400);
  const rule = ERROR_RULES.find((item) => item.pattern.test(raw));
  const locationMatch = raw.match(/(?:res:\/\/|[A-Za-z]:[\\/])?[^\s:()]+\.gd:\d+/);
  const location = locationMatch ? locationMatch[0] : "";
  const codeSupplied = Boolean(String(codeText || "").trim());
  const common = {
    observed: Boolean(raw),
    errorText: raw,
    location,
    codeSupplied,
    note: "Possible causes only. I cannot see your scene tree or run Godot, so check one cause at a time.",
  };
  if (!rule) {
    return {
      ...common,
      matched: false,
      id: "unknown",
      type: "Unrecognised or incomplete error",
      meaning: "The error text did not match a common Godot 4 pattern. I will not guess at a cause.",
      where: "Open the Output or Debugger panel and copy the FIRST line that names a .gd file and line number.",
      causes: [
        "The pasted text may be cut off or may not be a Godot error.",
        "An earlier error above the copied text may be the real cause.",
      ],
      corrected: "",
      why: "",
      avoid: ["Read only the first error line first; later lines often repeat the same cause."],
      youDo: "Paste the first error line from Output or Debugger, plus the line of code it points to.",
    };
  }
  return {
    ...common,
    matched: true,
    id: rule.id,
    type: rule.type,
    meaning: rule.meaning,
    where: location ? `Start at ${location}. ${rule.where}` : rule.where,
    causes: rule.causes,
    corrected: rule.corrected,
    why: rule.why,
    avoid: rule.avoid,
    youDo: rule.youDo,
  };
}

/** Render an analysed error as a teaching answer. */
export function formatGodotErrorHelp(result) {
  const r = result && typeof result === "object" ? result : analyzeGodotError("");
  const lines = [`**Godot error help — ${r.type}**`, ""];
  if (r.observed && r.errorText) {
    lines.push("**Observed error text**", `> ${r.errorText.split("\n")[0].slice(0, 180)}`, "");
  } else {
    lines.push("**Observed error text:** none supplied yet.", "");
  }
  lines.push("**What it means**", r.meaning, "");
  lines.push("**Where to look**", r.where, "");
  lines.push("**Possible causes** (not certain — I cannot see your scene or run your project)", ...r.causes.map((item) => `- ${item}`), "");
  if (r.corrected) {
    lines.push("**Corrected example (Godot 4.5)**", "```gdscript", r.corrected, "```", "");
    lines.push("**Why this works**", r.why, "");
  }
  if (r.avoid?.length) lines.push("**Avoid it next time**", ...r.avoid.map((item) => `- ${item}`), "");
  lines.push("**Your turn**", r.youDo, "");
  lines.push(`_${r.note}_`);
  return lines.join("\n");
}

/** Analyse and format in one call. Returns the display text plus the parsed fields. */
export function answerGodotError(errorText, codeText = "") {
  const result = analyzeGodotError(errorText, codeText);
  return {
    ...result,
    title: `Godot error help — ${result.type}`,
    text: formatGodotErrorHelp(result),
    links: [{ label: "Open Debugging lesson", href: "#/lesson/G45" }],
  };
}

/** Pull an error-looking part out of a learner message, or return "". */
export function extractGodotErrorText(value) {
  const raw = multiline(value, 400);
  if (!raw) return "";
  const fenced = raw.match(/```[a-z]*\n([\s\S]*?)```/i);
  if (fenced && fenced[1].trim()) return multiline(fenced[1], 320);
  const markers = /(?:Parse Error|SCRIPT ERROR|ERROR:|Invalid call|Invalid access|Identifier .* not declared|Node not found|Cannot assign|Expected end of statement|Nonexistent function)/i;
  if (markers.test(raw)) {
    const lines = raw.split("\n").filter((line) => markers.test(line) || /\.gd:\d+/.test(line)).map((line) => {
      const at = line.search(/(?:res:\/\/|[A-Za-z]:[\\/])[^\s:()]+\.gd:\d+/);
      if (at > 0) return line.slice(at);
      const marker = line.search(markers);
      return marker > 0 ? line.slice(marker) : line;
    });
    if (lines.length) return multiline(lines.slice(0, 3).join("\n"), 320);
    return raw.slice(0, 320);
  }
  const location = raw.match(/[^\s:()]+\.gd:\d+/);
  if (location) return multiline(raw, 320);
  return "";
}

/** Quick check: does this text contain a Godot error marker? */
export function looksLikeGodotError(value) {
  return /(?:parse error|script error|invalid call|invalid access|identifier .* not declared|node not found|cannot assign|expected end of statement|nonexistent function|null instance|already connected|type mismatch|indentation|\.gd:\d+)/i.test(String(value || ""));
}

/** Build the request for one quick action. Returns null if not available. */
export function buildTutorRequest(actionId, input = {}, levelValue = "standard") {
  const c = trimTutorContext(input);
  const action = quickTutorActions(c).find((item) => item.id === actionId);
  if (!action || !action.available) return null;
  const level = normalizeTutorLevel(levelValue);
  return {
    id: action.id,
    title: action.label,
    prompt: action.prompt,
    level,
    system: buildTutorSystemPrompt(c, level),
    context: c,
  };
}
