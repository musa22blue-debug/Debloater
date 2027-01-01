// Real lesson mastery from real activity. Every step maps to something the
// learner actually did: read the prose, finished the practice, passed every
// check question, explained the idea back, and marked the lesson complete.
// No step is set by simply opening the page.
import { s, isDone, journeyFor, practiceCode } from "./state.js";
import { explanationFor } from "./revision.js";

export const MASTERY_STEPS = [
  { key: "read", label: "Read the idea" },
  { key: "practice", label: "Finished the practice" },
  { key: "check", label: "Passed the check" },
  { key: "recall", label: "Explained it back" },
  { key: "complete", label: "Marked complete" },
];

export const RECALL_PASS_SCORE = 60;

export function lessonSignals(lesson) {
  const id = lesson.id;
  const journey = journeyFor(id);
  const quiz = s.quiz?.[id] || null;
  const explanation = explanationFor(id);
  const practiceDraft = s.practice?.[id];
  const starter = lesson.practice?.starter || "";
  const draftChanged = typeof practiceDraft === "string" && practiceDraft.trim() !== starter.trim();
  const bookmarked = (s.bookmarks || []).includes(id);
  const noted = Boolean(String(s.notes?.[id] || "").trim());
  const steps = {
    read: Boolean(journey.read),
    practice: Boolean(journey.practice),
    check: Boolean(quiz && quiz.total && quiz.correct === quiz.total),
    recall: Boolean(explanation && explanation.score >= RECALL_PASS_SCORE),
    complete: isDone(id),
  };
  const started = Boolean(
    steps.read || steps.practice || quiz || explanation || draftChanged ||
    noted || bookmarked || steps.complete || practiceCode(id, "") !== "",
  );
  const needsReview = Boolean(quiz && quiz.total && quiz.correct < quiz.total);
  const doneCount = MASTERY_STEPS.filter((step) => steps[step.key]).length;
  const pct = Math.round((doneCount / MASTERY_STEPS.length) * 100);
  let state = "new";
  if (steps.complete) state = "done";
  else if (needsReview) state = "revise";
  else if (started) state = "progress";
  return {
    id,
    steps,
    stepList: MASTERY_STEPS.map((step) => ({ key: step.key, label: step.label, done: Boolean(steps[step.key]) })),
    doneCount,
    total: MASTERY_STEPS.length,
    pct,
    started,
    needsReview,
    quiz,
    explanation,
    bookmarked,
    state,
  };
}

const STATE_COPY = {
  done: { label: "Completed", icon: "check" },
  revise: { label: "Needs revision", icon: "refresh" },
  progress: { label: "In progress", icon: "clock" },
  new: { label: "Not started", icon: "book" },
};

export function stateCopy(state) {
  return STATE_COPY[state] || STATE_COPY.new;
}

// Short sentence describing the next real step for a lesson.
export function nextStepHint(lesson, signals = lessonSignals(lesson)) {
  if (signals.state === "done") return "Done. Revisit the quiz or explain it again to keep it strong.";
  if (signals.needsReview) return "The check was not fully correct. Reread the idea and try the check again.";
  if (!signals.steps.read) return "Start by reading the idea and the visual model.";
  if (!signals.steps.practice) return "Next: finish the practice until every check passes.";
  if (!signals.steps.check) return "Next: pass the check question.";
  if (!signals.steps.recall) return "Next: explain the idea back in your own words.";
  return "Next: mark the lesson complete.";
}

export function masterySummary(lessons) {
  const counts = { done: 0, revise: 0, progress: 0, new: 0 };
  let review = 0;
  let pctSum = 0;
  for (const lesson of lessons) {
    const signals = lessonSignals(lesson);
    counts[signals.state] += 1;
    if (signals.needsReview) review += 1;
    pctSum += signals.pct;
  }
  return {
    counts,
    review,
    total: lessons.length,
    avgPct: lessons.length ? Math.round(pctSum / lessons.length) : 0,
  };
}
