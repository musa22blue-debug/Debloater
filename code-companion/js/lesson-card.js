// One lesson card for the Course page and the Godot track. It shows the real
// state of the lesson from stored activity: completed, needs revision, in
// progress or not started, plus the five mastery steps and a real percentage.
import { esc, icon } from "./util.js";
import { lessonSignals, stateCopy } from "./mastery.js";

/**
 * Plain difficulty band for the course list and lesson header. It follows the
 * module order of the course, so a learner can see how far a topic goes.
 */
export function difficultyFor(lesson) {
  if (!lesson) return { label: "", key: "" };
  const isGodot = lesson.track === "godot" || /^G\d+$/.test(String(lesson.id));
  if (isGodot) {
    // Difficulty follows the six-stage curriculum (m = stage), not the G id.
    const stage = Number(lesson.m) || Number(lesson.stage) || 1;
    if (stage <= 2) return { label: "Beginner", key: "start" };
    if (stage <= 4) return { label: "Intermediate", key: "core" };
    if (stage === 5) return { label: "Advanced", key: "deep" };
    return { label: "Project", key: "deep" };
  }
  const module = Number(lesson.m) || 1;
  if (module <= 2) return { label: "Beginner", key: "start" };
  if (module <= 5) return { label: "Intermediate", key: "core" };
  if (module <= 7) return { label: "Advanced", key: "deep" };
  return { label: "Project", key: "deep" };
}

export function lessonCardHtml(lesson, { isNext = false, moduleTitle = "" } = {}) {
  const signals = lessonSignals(lesson);
  const copy = stateCopy(signals.state);
  const complete = signals.steps.complete;
  const isGodot = lesson.track === "godot" || /^G\d+/.test(String(lesson.id));
  const number = isGodot ? String(lesson.id) : String(lesson.number).padStart(2, "0");
  const eyebrow = moduleTitle ? `${isGodot ? number : `Lesson ${number}`} · ${moduleTitle}` : (isGodot ? number : `Lesson ${number}`);
  const spoken = isGodot ? `Godot lesson ${number}` : `Lesson ${lesson.number}`;
  const stateLabel = signals.state === "done" && signals.needsReview ? "Completed · check to review" : copy.label;
  const cta = signals.state === "done" ? "Revisit" : signals.state === "revise" ? "Review" : signals.state === "progress" ? "Continue" : isNext ? "Start" : "Open";
  const level = difficultyFor(lesson);
  return `<a class="lesson-row lesson-card state-${signals.state} ${complete ? "done" : ""} ${isNext ? "next" : ""} ${signals.needsReview ? "needs-review" : ""}" href="#/lesson/${esc(lesson.id)}" data-lesson-card="${esc(lesson.id)}" aria-label="${spoken}: ${esc(lesson.title)}. ${esc(stateLabel)}. Mastery ${signals.pct} percent. ${lesson.minutes} minutes. ${esc(level.label)} level.">
    <span class="lr-num">${complete ? icon("check") : number}</span>
    <span class="lr-body">
      <span class="lc-head">
        <span class="lc-eyebrow">${esc(eyebrow)}</span>
        <span class="lc-state ${signals.state}">${icon(copy.icon)} ${esc(copy.label)}</span>
      </span>
      <span class="lr-title">${esc(lesson.title)}</span>
      <span class="lr-meta">${esc(lesson.blurb)}</span>
      <span class="lc-foot">
        <span class="lc-level ${level.key}" title="Difficulty: ${esc(level.label)}">${esc(level.label)}</span>
        <span class="lr-time">${icon("clock")} ${lesson.minutes} min</span>
        <span class="lc-mastery" title="Mastery: ${signals.doneCount} of ${signals.total} steps done (${signals.pct}%)">
          <span class="lc-dots" aria-hidden="true">${signals.stepList.map((step) => `<i class="${step.done ? "on" : ""}"></i>`).join("")}</span>
          <span class="lc-pct">${signals.pct}%</span>
        </span>
        ${signals.bookmarked ? `<span class="lc-saved">${icon("bookmark")} Saved</span>` : ""}
        <span class="lc-cta">${esc(cta)} ${icon("arrow")}</span>
      </span>
    </span>
  </a>`;
}
