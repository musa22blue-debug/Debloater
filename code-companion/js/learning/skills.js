// Skill map and cautious mastery labels computed from REAL learner evidence.
// Nothing here is saved: it reads a state object and returns a derived view.
// Pure module so Node tests can import it without a browser.
import { LESSONS } from "../data/lessons/index.js";
import { GODOT_LESSONS } from "../data/godot.js";

export const MASTERY_STATUSES = ["Not started", "Learning", "Practising", "Demonstrated", "Needs revision"];

const ALL = [...LESSONS, ...GODOT_LESSONS];
const BY_ID = new Map(ALL.map((lesson) => [lesson.id, lesson]));

// Each skill lists the real lesson ids that teach it. Prerequisites only exist
// where the lesson content genuinely builds on the earlier skill.
export const SKILL_MAP = [
  { id: "output", track: "python", group: "Python Foundations", label: "Output & running code", detail: "Run Python, print output, read errors", lessons: ["L01", "L02", "L03", "L04"], requires: [] },
  { id: "variables", track: "python", group: "Python Foundations", label: "Variables & types", detail: "Names, numbers, strings and conversions", lessons: ["L05", "L06", "L07", "L08", "L09", "L10", "L11"], requires: ["output"] },
  { id: "conditions", track: "python", group: "Python Foundations", label: "Conditions", detail: "if / elif / else and combined tests", lessons: ["L12", "L13"], requires: ["variables"] },
  { id: "loops", track: "python", group: "Python Foundations", label: "Loops", detail: "while, for, range and loop control", lessons: ["L14", "L15", "L16", "L17"], requires: ["conditions"] },
  { id: "collections", track: "python", group: "Python Foundations", label: "Lists, tuples & sets", detail: "Store and transform groups of values", lessons: ["L18", "L19", "L20", "L21", "L23", "L24"], requires: ["loops"] },
  { id: "dictionaries", track: "python", group: "Python Foundations", label: "Dictionaries", detail: "Look values up by name", lessons: ["L22"], requires: ["collections"] },
  { id: "functions", track: "python", group: "Python Foundations", label: "Functions", detail: "Parameters, returns, scope and clean signatures", lessons: ["L25", "L26", "L27", "L28", "L29", "L30"], requires: ["loops"] },
  { id: "errors", track: "python", group: "Python Foundations", label: "Errors & exceptions", detail: "Read tracebacks and handle failures", lessons: ["L31", "L32"], requires: ["functions"] },
  { id: "files", track: "python", group: "Python Foundations", label: "Files, JSON & modules", detail: "Save data, load it again, import modules", lessons: ["L33", "L34", "L35"], requires: ["errors"] },
  { id: "objects", track: "python", group: "Python Foundations", label: "Objects & classes", detail: "Classes, state, inheritance, dataclasses", lessons: ["L36", "L37", "L38", "L39", "L40"], requires: ["functions", "dictionaries"] },
  { id: "ship", track: "python", group: "Python Foundations", label: "Testing & shipping", detail: "venv, tests, debugging and the capstone", lessons: ["L41", "L42", "L43", "L44"], requires: ["files", "objects"] },
  // Godot track: one primary skill per lesson, grouped into the progress areas.
  // Groups mirror docs/GODOT_CURRICULUM.md: GDScript, Foundations, Gameplay,
  // Game Systems and Independent Project Work.
  { id: "gd-variables", track: "godot", group: "GDScript Fundamentals", label: "Variables, types & constants", detail: "Store player data, choose types and use constants for fixed rules", lessons: ["G20", "G04", "G21"], requires: [], canDo: "Create and change variables, choose types, and use constants in a real GDScript file." },
  { id: "gd-output", track: "godot", group: "GDScript Fundamentals", label: "Printing & debug output", detail: "Print values, format text and read the Output panel", lessons: ["G22"], requires: ["gd-variables"], canDo: "Print game values, spot a wrong value and fix it from the Output panel." },
  { id: "gd-functions", track: "godot", group: "GDScript Fundamentals", label: "Functions, parameters & returns", detail: "Write reusable functions, pass arguments and return results", lessons: ["G23", "G24", "G25"], requires: ["gd-variables"], canDo: "Write a function that takes a value, calculates something and returns the result." },
  { id: "gd-conditions", track: "godot", group: "GDScript Fundamentals", label: "Conditions", detail: "Make decisions with if, elif and else", lessons: ["G26"], requires: ["gd-variables"], canDo: "Make a game react differently to different values with if / elif / else." },
  { id: "gd-loops", track: "godot", group: "GDScript Fundamentals", label: "Loops", detail: "Repeat work with for and while, and stop safely", lessons: ["G27"], requires: ["gd-conditions"], canDo: "Use a loop to repeat an action and explain how it stops." },
  { id: "gd-arrays", track: "godot", group: "GDScript Fundamentals", label: "Arrays", detail: "Store ordered lists, index items and loop through them", lessons: ["G28"], requires: ["gd-loops"], canDo: "Keep an inventory list in an array and add or remove items." },
  { id: "gd-dictionaries", track: "godot", group: "GDScript Fundamentals", label: "Dictionaries", detail: "Look up game data by name with key-value pairs", lessons: ["G29"], requires: ["gd-arrays"], canDo: "Store player statistics in a dictionary and read them by key." },
  { id: "gd-editor", track: "godot", group: "Godot Foundations", label: "Editor, scenes & Inspector", detail: "Know what Godot is, navigate the editor, save a scene and set properties", lessons: ["G16", "G01", "G18", "G19", "G17"], requires: [], canDo: "Open a project, find each editor panel, build and save a scene, and change node properties.", projectIds: ["g-first-scene"] },
  { id: "gd-nodes", track: "godot", group: "Godot Foundations", label: "Nodes, scripts & lifecycle", detail: "Use the scene tree, attach scripts and understand _ready / _process", lessons: ["G02", "G03", "G30"], requires: ["gd-editor"], canDo: "Explain the scene tree, attach a script, and say when _ready and _process run.", projectIds: ["g-hello-script"] },
  { id: "gd-scenes", track: "godot", group: "Godot Foundations", label: "Instancing, node paths & signals", detail: "Reuse scenes, reach nodes safely and let nodes communicate", lessons: ["G33", "G09", "G08"], requires: ["gd-nodes", "gd-functions"], canDo: "Instance a reusable scene, find nodes reliably, and connect a signal between nodes.", projectIds: ["g-player-stats"] },
  { id: "gd-movement", track: "godot", group: "Gameplay Development", label: "Input, vectors & movement", detail: "Read input actions, use Vector2 and move a CharacterBody2D", lessons: ["G31", "G32", "G05", "G06"], requires: ["gd-nodes"], canDo: "Make a character move with input actions, gravity and move_and_slide().", projectIds: ["g-player"] },
  { id: "gd-camera", track: "godot", group: "Gameplay Development", label: "Camera2D", detail: "Follow the player with a camera and keep it inside limits", lessons: ["G37"], requires: ["gd-movement"], canDo: "Add a Camera2D that follows the player smoothly without showing outside the room." },
  { id: "gd-collectibles", track: "godot", group: "Gameplay Development", label: "Collision triggers & collectibles", detail: "Use Area2D, body_entered and queue_free for pickups", lessons: ["G07", "G40"], requires: ["gd-movement"], canDo: "Build a pickup that detects the player, emits a signal and disappears.", projectIds: ["g-coins"] },
  { id: "gd-enemies", track: "godot", group: "Gameplay Development", label: "Enemy behaviour", detail: "Give an enemy simple movement, decisions and health", lessons: ["G41"], requires: ["gd-collectibles", "gd-conditions"], canDo: "Write an enemy that patrols or chases using conditions and move_toward." },
  { id: "gd-damage", track: "godot", group: "Gameplay Development", label: "Player damage & game-over states", detail: "Handle hurt, invulnerability, death and restart cleanly", lessons: ["G42"], requires: ["gd-enemies"], canDo: "Make the player take damage, become briefly invulnerable, and trigger a game-over state." },
  { id: "gd-spawning", track: "godot", group: "Building Game Systems", label: "Timers & random spawning", detail: "Use Timer signals and random positions to spawn objects", lessons: ["G10", "G34"], requires: ["gd-nodes"], canDo: "Spawn objects on a timer at random positions inside the play area." },
  { id: "gd-animation", track: "godot", group: "Building Game Systems", label: "Sprites & animation", detail: "Display textures and play AnimatedSprite2D animations", lessons: ["G35", "G36"], requires: ["gd-nodes"], canDo: "Show a sprite, flip its facing, and play idle or run animations." },
  { id: "gd-ui", track: "godot", group: "Building Game Systems", label: "UI, buttons & HUD", detail: "Lay out Controls, labels and buttons and connect their signals", lessons: ["G38", "G11"], requires: ["gd-nodes", "gd-conditions"], canDo: "Build a clickable button and a HUD that shows real game values.", projectIds: ["g-click-counter"] },
  { id: "gd-health-score", track: "godot", group: "Building Game Systems", label: "Health, score & saved data", detail: "Track score and health with signals and remember a best score", lessons: ["G39", "G12"], requires: ["gd-ui"], canDo: "Update health and score safely, keep them in a central place, and save the best score." },
  { id: "gd-resources", track: "godot", group: "Building Game Systems", label: "Scene transitions & resources", detail: "Change scenes with a fade and share data through Resource files", lessons: ["G43", "G44"], requires: ["gd-nodes", "gd-dictionaries"], canDo: "Move between scenes cleanly and define reusable item or enemy data as a Resource." },
  { id: "gd-debugging", track: "godot", group: "Building Game Systems", label: "Debugging & troubleshooting", detail: "Read parser errors, use breakpoints and narrow down a bug", lessons: ["G45"], requires: ["gd-functions"], canDo: "Read a Godot error, find the line that causes it, and fix it with a breakpoint or print." },
  { id: "gd-polish", track: "godot", group: "Building Game Systems", label: "Polish, sound & exporting", detail: "Add tweens, feedback, sound and export a playable build", lessons: ["G13", "G14"], requires: ["gd-animation"], canDo: "Make a small game feel better with motion and sound, then export a build someone can run." },
  { id: "gd-game-capstone", track: "godot", group: "Independent Project Work", label: "Build a complete game", detail: "Plan, build, test and finish an original small game", lessons: ["G15"], requires: ["gd-ui", "gd-enemies", "gd-polish", "gd-health-score", "gd-debugging", "gd-resources"], canDo: "Finish a complete small game and prove every part works before you share it.", projectIds: ["g-complete-game", "g-mini-arcade", "g-independent", "g-enemy"] },
];

// Defensive: keep only real lesson ids, in the order written.
for (const skill of SKILL_MAP) skill.lessons = skill.lessons.filter((id) => BY_ID.has(id));

const asMap = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});
const asNum = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);

function skillProjects(skill, projectIds) {
  const wanted = Array.isArray(skill.projectIds) ? skill.projectIds : [];
  if (!wanted.length) return [];
  const done = new Set((Array.isArray(projectIds) ? projectIds : []).map(String));
  return wanted.filter((id) => done.has(id));
}

function skillEvidence(skill, state, projectIds = []) {
  const completedMap = asMap(state.completed);
  const journeyMap = asMap(state.journey);
  const quizMap = asMap(state.quiz);
  const schedule = asMap(asMap(state.revision).schedule);
  const lessons = skill.lessons.map((id) => BY_ID.get(id)).filter(Boolean);
  // Project records come from the real project workspace store (completed === true).
  const completedProjectIds = skillProjects(skill, projectIds);
  const completedProjects = completedProjectIds.length;

  let completedLessons = 0;
  let readStarted = 0;
  let practiceDone = 0;
  let quizAttempted = 0;
  let quizPctSum = 0;

  for (const lesson of lessons) {
    if (completedMap[lesson.id]) completedLessons += 1;
    const journey = asMap(journeyMap[lesson.id]);
    if (journey.read === true) readStarted += 1;
    if (journey.practice === true) practiceDone += 1;
    const quiz = quizMap[lesson.id];
    if (quiz && asNum(quiz.total) > 0) {
      quizAttempted += 1;
      quizPctSum += Math.max(0, Math.min(1, asNum(quiz.correct) / asNum(quiz.total))) * 100;
    }
  }

  let graded = 0;
  let correctReviews = 0;
  let wrongNow = 0;
  let demonstratedItems = 0;
  const demonstratedLessonIds = new Set();
  for (const lesson of lessons) {
    const entry = asMap(schedule[lesson.id]);
    const states = asMap(entry.state);
    for (const itemState of Object.values(states)) {
      const record = asMap(itemState);
      if (!asNum(record.reviews)) continue;
      graded += 1;
      if (record.lastResult === "wrong") wrongNow += 1;
      if (record.lastResult === "correct") {
        correctReviews += 1;
        if (asNum(record.box) >= 2) {
          demonstratedItems += 1;
          demonstratedLessonIds.add(lesson.id);
        }
      }
    }
  }

  const started = completedLessons > 0 || readStarted > 0 || practiceDone > 0 || quizAttempted > 0 || graded > 0 || completedProjects > 0;
  const quizBestPct = quizAttempted ? Math.round(quizPctSum / quizAttempted) : null;
  return {
    totalLessons: lessons.length,
    completedLessons,
    completedProjects,
    completedProjectIds,
    readStarted,
    practiceDone,
    quizAttempted,
    quizBestPct,
    graded,
    correctReviews,
    wrongNow,
    demonstratedItems,
    demonstratedLessons: demonstratedLessonIds.size,
    started,
  };
}

export function masteryLabelFor(evidence, totalLessons) {
  if (!evidence.started) return "Not started";
  if (evidence.wrongNow > 0) return "Needs revision";
  if (evidence.quizBestPct !== null && evidence.quizBestPct < 60) return "Needs revision";
  const needed = Math.max(1, Math.min(2, totalLessons));
  const quizAndReview = evidence.completedLessons >= needed
    && evidence.demonstratedLessons >= needed
    && evidence.quizBestPct !== null
    && evidence.quizBestPct >= 80;
  // A genuinely completed project (record from the workspace, not a click) plus
  // the related lesson work is strong evidence for a project skill. It never
  // overrides a wrong review item or a weak quiz, which return above.
  const projectEvidence = (evidence.completedProjects || 0) > 0
    && evidence.completedLessons >= needed
    && (evidence.practiceDone >= needed || evidence.correctReviews > 0);
  if (quizAndReview || projectEvidence) return "Demonstrated";
  if (evidence.quizAttempted > 0 || evidence.quizBestPct !== null || evidence.practiceDone > 0 || evidence.correctReviews > 0 || (evidence.completedProjects || 0) > 0) return "Practising";
  return "Learning";
}

// Returns every skill with a cautious mastery label. Labels are earned from
// completed lessons, quiz results and spaced revision reviews. A lesson being
// opened (or merely completed) is never enough for "Demonstrated".
export function computeSkillMastery(state = {}, options = {}) {
  const safeState = asMap(state);
  const projectIds = Array.isArray(options) ? options : asMap(options).projectIds || [];
  const base = SKILL_MAP.map((skill) => {
    const evidence = skillEvidence(skill, safeState, projectIds);
    return {
      id: skill.id,
      track: skill.track,
      group: skill.group,
      label: skill.label,
      detail: skill.detail,
      canDo: skill.canDo || "",
      requires: skill.requires.slice(),
      lessons: skill.lessons.slice(),
      projectIds: (skill.projectIds || []).slice(),
      total: evidence.totalLessons,
      completed: evidence.completedLessons,
      status: masteryLabelFor(evidence, evidence.totalLessons),
      evidence,
    };
  });
  const byId = new Map(base.map((skill) => [skill.id, skill]));
  const skills = base.map((skill) => ({
    ...skill,
    requiresLabels: skill.requires.map((id) => byId.get(id)?.label || id),
    prereqStatuses: skill.requires.map((id) => ({ id, label: byId.get(id)?.label || id, status: byId.get(id)?.status || "Not started" })),
  }));
  const summary = Object.fromEntries(MASTERY_STATUSES.map((label) => [label, 0]));
  for (const skill of skills) summary[skill.status] = (summary[skill.status] || 0) + 1;
  return { skills, summary, total: skills.length };
}

export function skillStatusForLesson(lessonId, state = {}, options = {}) {
  const skill = SKILL_MAP.find((entry) => entry.lessons.includes(lessonId));
  if (!skill) return null;
  const computed = computeSkillMastery(state, options).skills.find((entry) => entry.id === skill.id);
  return computed ? computed.status : null;
}

// Group order used by Progress: Python first, then the five Godot progress areas.
export const SKILL_GROUPS = [
  { track: "python", group: "Python Foundations" },
  { track: "godot", group: "GDScript Fundamentals" },
  { track: "godot", group: "Godot Foundations" },
  { track: "godot", group: "Gameplay Development" },
  { track: "godot", group: "Building Game Systems" },
  { track: "godot", group: "Independent Project Work" },
];

// The project ids that count as real evidence for a skill, given a project store.
export function projectEvidenceForSkill(skillId, projectIds = []) {
  const skill = SKILL_MAP.find((entry) => entry.id === skillId);
  if (!skill) return [];
  return skillProjects(skill, projectIds);
}

// Real learning history points for charts: revision reviews and quiz records
// that carry a timestamp. Days without evidence simply do not appear.
export function learningTrend(state = {}) {
  const safeState = asMap(state);
  const days = new Map();
  const dayOf = (value) => {
    const day = String(value || "").slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
  };
  const ensure = (day) => {
    if (!days.has(day)) days.set(day, { date: day, revisionCorrect: 0, revisionTotal: 0, quizPctSum: 0, quizCount: 0 });
    return days.get(day);
  };
  const schedule = asMap(asMap(safeState.revision).schedule);
  for (const entry of Object.values(schedule)) {
    const history = Array.isArray(asMap(entry).history) ? entry.history : [];
    for (const grade of history) {
      const day = dayOf(grade?.at);
      if (!day) continue;
      const row = ensure(day);
      row.revisionTotal += 1;
      if (grade.correct === true) row.revisionCorrect += 1;
    }
  }
  for (const quiz of Object.values(asMap(safeState.quiz))) {
    const record = asMap(quiz);
    const day = dayOf(record.at);
    if (!day || asNum(record.total) <= 0) continue;
    const row = ensure(day);
    row.quizCount += 1;
    row.quizPctSum += Math.max(0, Math.min(1, asNum(record.correct) / asNum(record.total))) * 100;
  }
  const list = [...days.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((row) => ({
      date: row.date,
      revisionPct: row.revisionTotal ? Math.round((row.revisionCorrect / row.revisionTotal) * 100) : null,
      revisionCount: row.revisionTotal,
      quizPct: row.quizCount ? Math.round(row.quizPctSum / row.quizCount) : null,
      quizCount: row.quizCount,
    }));
  return { days: list, hasEnough: list.length >= 2 };
}

// Reads the project workspace store defensively. Only records with completed
// true are counted as built projects. Returns ids; callers map ids to titles.
export function summariseProjectStore(raw, profileId = "local") {
  const store = asMap(typeof raw === "string" ? (() => { try { return JSON.parse(raw); } catch { return null; } })() : raw);
  const profiles = asMap(store.profiles);
  const clean = String(profileId || "").replace(/[^a-zA-Z0-9_-]/g, "") || "local";
  const profile = asMap(profiles[clean] || profiles.local);
  const projects = asMap(profile.projects);
  const ids = Object.entries(projects)
    .filter(([, record]) => asMap(record).completed === true)
    .map(([id]) => id);
  return { completed: ids.length, ids };
}
