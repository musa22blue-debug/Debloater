// Shared lesson context for the Refine AI tutor. Lesson views write to it; the
// assistant reads it so its answers fit the page the learner is looking at.
// Pure in-memory data: nothing here is saved or sent anywhere by itself.

let context = {};
const listeners = new Set();

function notify() {
  for (const listener of [...listeners]) {
    try { listener(getTutorContext()); } catch { /* listener error */ }
  }
}

export function setTutorContext(patch = {}) {
  if (!patch || typeof patch !== "object") return;
  context = { ...context, ...patch };
  notify();
}

export function getTutorContext() {
  return { ...context };
}

export function replaceTutorContext(next = {}) {
  context = next && typeof next === "object" ? { ...next } : {};
  notify();
}

export function clearTutorContext() {
  context = {};
  notify();
}

/** Listen for context changes (section, quiz answer, lesson change). */
export function subscribeTutorContext(listener) {
  if (typeof listener !== "function") return () => {};
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function clip(value, max) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

/**
 * Build a compact tutor context from a real lesson object plus optional live
 * learner signals. Only an allowlist of fields is copied: lesson bodies, quiz
 * answers, full chat history, profiles and saved progress are never included.
 * This builder is pure and testable without a browser.
 */
export function buildTutorContext(lesson, extra = {}) {
  const live = extra && typeof extra === "object" ? extra : {};
  const out = {};
  const source = lesson && typeof lesson === "object" ? lesson : {};

  const id = clip(source.id || source.lessonId, 40);
  if (id) out.lessonId = id;
  const title = clip(source.title, 120);
  if (title) out.title = title;
  const track = clip(source.track || (/^G\d+$/.test(id) ? "godot" : ""), 20);
  if (track) out.track = track;
  if (source.track === "godot" || track === "godot") {
    if (Number.isFinite(Number(source.stage))) out.stage = Number(source.stage);
    const stageTitle = clip(source.stageTitle, 80);
    if (stageTitle) out.stageTitle = stageTitle;
    const topic = clip(source.topic, 40);
    if (topic) out.topic = topic;
    // New lessons list revision objectives. Older lessons fall back to their
    // first objectives, which is the same material revision asks them to recall.
    const revisionSource = Array.isArray(source.revisionObjectives) && source.revisionObjectives.length
      ? source.revisionObjectives
      : (Array.isArray(source.objectives) ? source.objectives : []);
    const revisionObjectives = revisionSource.map((item) => clip(item, 140)).filter(Boolean).slice(0, 4);
    if (revisionObjectives.length) out.revisionObjectives = revisionObjectives;
  }
  const outcome = clip(source.outcome, 220);
  if (outcome) out.outcome = outcome;
  const objectives = Array.isArray(source.objectives)
    ? source.objectives.map((item) => clip(item, 160)).filter(Boolean).slice(0, 4)
    : [];
  if (objectives.length) out.objectives = objectives;

  // Live signals explicitly supplied by the page (section, quiz answer, code, error, project).
  const section = clip(live.section, 120);
  if (section) out.section = section;
  const question = clip(live.question, 220);
  if (question) out.question = question;
  const lastAnswer = clip(live.lastAnswer, 260);
  if (lastAnswer) out.lastAnswer = lastAnswer;
  if (live.lastCorrect === true || live.lastCorrect === false) out.lastCorrect = live.lastCorrect;
  const wrongCount = Number(live.wrongCount);
  if (Number.isFinite(wrongCount) && wrongCount > 0) out.wrongCount = Math.min(99, Math.floor(wrongCount));
  const lastError = String(live.lastError ?? "").replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 320);
  if (lastError) out.lastError = lastError;
  const learnerCode = String(live.learnerCode ?? "").replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 700);
  if (learnerCode) out.learnerCode = learnerCode;
  const project = clip(live.project, 100);
  if (project) out.project = project;
  const mistakes = Array.isArray(live.mistakes) ? live.mistakes.slice(-5).map((item) => clip(item, 180)).filter(Boolean) : [];
  if (mistakes.length) out.mistakes = mistakes;
  return out;
}

/**
 * Build the tutor context for a Godot project workspace. `project` is the real
 * project record; `lesson` is its linked Godot lesson when available. `live`
 * carries only what the learner actually supplied: saved GDScript code and/or
 * an error message from Godot or from the static checker. Returns null for
 * Python projects so their existing context flow is untouched.
 */
export function buildGodotProjectTutorContext(project, lesson = null, live = {}) {
  if (!project || typeof project !== "object" || project.runnable !== false) return null;
  const firstLesson = Array.isArray(project.lessonIds) && project.lessonIds.length ? project.lessonIds[0] : "";
  const source = lesson && typeof lesson === "object"
    ? { ...lesson, track: "godot" }
    : { lessonId: firstLesson, title: project.title, track: "godot", outcome: project.summary || project.why || "" };
  const signals = live && typeof live === "object" ? live : {};
  const out = buildTutorContext(source, {
    section: "Godot project workspace",
    project: project.id,
    ...signals,
  });
  if (!out.lessonId && firstLesson) out.lessonId = clip(firstLesson, 40);
  if (!out.title) out.title = clip(project.title, 120);
  out.track = "godot";
  return out;
}
