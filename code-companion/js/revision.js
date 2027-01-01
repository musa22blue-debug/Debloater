// Revision engine: spaced-repetition flashcards, mastery curves, quiz analysis
// and the Refine Local coach that runs after every lesson check or Daily 3.
// Everything is local, deterministic and stored in the learner's state.
import { s, save, isDone, journeyFor } from "./state.js";
import { ALL_LESSON_BY_ID } from "./data/tracks.js";
import { LESSONS, MODULES } from "./data/lessons/index.js";
import { GODOT_LESSONS } from "./data/godot.js";
import { addDays, dayKey, daysBetween, esc, icon, md, trap, celebrate, toast } from "./util.js";

const ALL_LESSONS = [...LESSONS, ...GODOT_LESSONS];
const GRADES = ["again", "hard", "good", "easy"];
const GRADE_LABEL = { again: "Again", hard: "Hard", good: "Good", easy: "Easy" };
const GRADE_HINT = { again: "Soon", hard: "1 day", good: "Growing", easy: "Longer" };

function revisionState() {
  if (!s.revision || typeof s.revision !== "object") s.revision = { cards: {}, attempts: {}, sessions: [], lastCoach: null };
  if (!s.revision.cards || typeof s.revision.cards !== "object") s.revision.cards = {};
  if (!s.revision.attempts || typeof s.revision.attempts !== "object") s.revision.attempts = {};
  if (!Array.isArray(s.revision.sessions)) s.revision.sessions = [];
  if (!s.revision.explanations || typeof s.revision.explanations !== "object") s.revision.explanations = {};
  if (!s.revision.schedule || typeof s.revision.schedule !== "object") s.revision.schedule = {};
  if (!s.revision.miniProjects || typeof s.revision.miniProjects !== "object") s.revision.miniProjects = {};
  if (!Array.isArray(s.revision.reviewSessions)) s.revision.reviewSessions = [];
  return s.revision;
}

function slug(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
}

export function cardId(lessonId, term) {
  return `${lessonId}:${slug(term)}`;
}

function plain(value) {
  return String(value || "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function today() {
  return dayKey();
}

function ensureLessonCards(lessonId, deferSave = false) {
  const lesson = ALL_LESSON_BY_ID.get(lessonId);
  if (!lesson) return [];
  const rev = revisionState();
  const ids = [];
  let changed = false;
  for (const item of lesson.terms || []) {
    if (!item?.term || !item?.def) continue;
    const id = cardId(lessonId, item.term);
    ids.push(id);
    if (!rev.cards[id]) {
      rev.cards[id] = {
        id,
        lessonId,
        front: item.term,
        back: plain(item.def),
        ease: 2.5,
        interval: 0,
        due: today(),
        reps: 0,
        lapses: 0,
        last: null,
        created: new Date().toISOString(),
      };
      changed = true;
    }
  }
  if (changed && !deferSave) save();
  return ids;
}

export function ensureAllCards() {
  const rev = revisionState();
  const before = Object.keys(rev.cards).length;
  for (const lesson of ALL_LESSONS) ensureLessonCards(lesson.id, true);
  if (Object.keys(rev.cards).length !== before) save();
  return rev.cards;
}

export function cardFor(id) {
  return revisionState().cards[id] || null;
}

export function dueCards(now = today()) {
  ensureAllCards();
  const cards = Object.values(revisionState().cards);
  return cards
    .filter((card) => card && card.due && card.due <= now)
    .sort((a, b) => String(a.due).localeCompare(String(b.due)) || (b.lapses || 0) - (a.lapses || 0));
}

export function reviewCard(id, grade) {
  const rev = revisionState();
  const card = rev.cards[id];
  if (!card || !GRADES.includes(grade)) return null;
  const reps = Number(card.reps) || 0;
  let ease = Number(card.ease) || 2.5;
  let interval = Number(card.interval) || 0;
  let lapses = Number(card.lapses) || 0;
  if (grade === "again") {
    ease = Math.max(1.3, ease - 0.2);
    interval = 0;
    lapses += 1;
  } else if (grade === "hard") {
    ease = Math.max(1.3, ease - 0.05);
    interval = Math.max(1, Math.round(Math.max(1, interval) * 1.2));
  } else if (grade === "good") {
    interval = reps === 0 ? 1 : reps === 1 ? 3 : Math.max(2, Math.round(interval * ease));
  } else {
    ease = Math.min(3.2, ease + 0.1);
    interval = reps === 0 ? 2 : Math.max(3, Math.round(interval * ease * 1.3) + 1);
  }
  card.ease = Math.round(ease * 100) / 100;
  card.interval = interval;
  card.reps = reps + 1;
  card.lapses = lapses;
  card.last = new Date().toISOString();
  card.due = addDays(today(), interval);
  rev.sessions.push({ at: new Date().toISOString(), cardId: id, grade, lessonId: card.lessonId });
  if (rev.sessions.length > 200) rev.sessions = rev.sessions.slice(-200);
  save();
  return card;
}

export function lessonCards(lessonId) {
  const ids = ensureLessonCards(lessonId);
  return ids.map((id) => revisionState().cards[id]).filter(Boolean);
}

export function cardStrength(card) {
  if (!card) return 0;
  const reps = Number(card.reps) || 0;
  const ease = Number(card.ease) || 2.5;
  const lapses = Number(card.lapses) || 0;
  if (!reps) return 0;
  return Math.max(0, Math.min(100, Math.round((Math.min(1, reps / 4) * 70) + ((ease - 1.3) / 1.9) * 30 - lapses * 8)));
}

function masteryScore(lessonId, cards) {
  const quiz = s.quiz?.[lessonId];
  const quizPct = quiz && quiz.total ? (quiz.correct / quiz.total) * 100 : 0;
  const cardsPct = cards.length ? cards.reduce((sum, card) => sum + cardStrength(card), 0) / cards.length : 0;
  const done = isDone(lessonId) ? 100 : 0;
  const journey = journeyFor(lessonId);
  const journeyPct = ["read", "practice", "check", "notes"].filter((key) => journey[key]).length * 25;
  const attempts = revisionState().attempts[lessonId];
  const attemptBoost = attempts?.best ? Math.min(100, attempts.best) : 0;
  // Quiz and cards carry the most weight: they show what is actually remembered.
  const score = quizPct * 0.34 + cardsPct * 0.3 + done * 0.16 + journeyPct * 0.1 + attemptBoost * 0.1;
  return Math.round(Math.max(0, Math.min(100, score)));
}

export function masteryForLesson(lessonId) {
  if (!ALL_LESSON_BY_ID.get(lessonId)) return 0;
  return masteryScore(lessonId, lessonCards(lessonId));
}

export function learningCurve() {
  const lessons = ALL_LESSONS.map((lesson) => {
    const quiz = s.quiz?.[lesson.id];
    const cards = lessonCards(lesson.id);
    const mastery = masteryScore(lesson.id, cards);
    const cardsPct = cards.length ? Math.round(cards.reduce((sum, card) => sum + cardStrength(card), 0) / cards.length) : 0;
    return {
      id: lesson.id,
      title: lesson.title,
      track: lesson.track || (lesson.id.startsWith("G") ? "godot" : "python"),
      mastery,
      done: isDone(lesson.id),
      quizPct: quiz && quiz.total ? Math.round((quiz.correct / quiz.total) * 100) : null,
      cardsPct,
    };
  });
  const python = lessons.filter((item) => item.track !== "godot");
  const godot = lessons.filter((item) => item.track === "godot");
  const avg = (items) => (items.length ? Math.round(items.reduce((sum, item) => sum + item.mastery, 0) / items.length) : 0);
  const modules = MODULES.map((module) => {
    const items = python.filter((item) => ALL_LESSON_BY_ID.get(item.id)?.m === module.id);
    return { id: module.id, title: module.title, mastery: avg(items), count: items.length };
  });
  const started = lessons.filter((item) => item.done || item.quizPct !== null || item.cardsPct > 0);
  return {
    lessons,
    modules,
    python: avg(python),
    godot: avg(godot),
    overall: avg(lessons),
    started: started.length,
    curve: modules.map((module) => module.mastery),
  };
}

export function weakLessons(limit = 4) {
  const curve = learningCurve();
  return curve.lessons
    .filter((item) => item.done || item.quizPct !== null || item.cardsPct > 0)
    .filter((item) => item.mastery < 85)
    .sort((a, b) => a.mastery - b.mastery)
    .slice(0, limit);
}

export function revisionPlan() {
  const due = dueCards();
  const weak = weakLessons(4);
  const curve = learningCurve();
  const nextLesson = ALL_LESSONS.find((lesson) => !isDone(lesson.id)) || ALL_LESSONS[0];
  const overview = revisionOverview(s);
  let next;
  if (overview.dueCount) {
    next = {
      kind: "revision",
      title: `Review ${overview.dueCount} revision item${overview.dueCount === 1 ? "" : "s"}`,
      why: "Scheduled from lessons you finished. A short recall session keeps the ideas fresh.",
      href: "#/revision",
      action: "revision",
    };
  } else if (overview.needsPractice.length) {
    const topic = overview.needsPractice[0];
    next = {
      kind: "lesson",
      title: `Revisit ${topic.title}`,
      why: `${topic.wrong} revision item${topic.wrong === 1 ? "" : "s"} went wrong last time. Practise it in Revision.`,
      href: "#/revision",
      action: "revision",
    };
  } else if (weak.length) {
    const lesson = ALL_LESSON_BY_ID.get(weak[0].id);
    next = {
      kind: "lesson",
      title: `Revisit ${lesson?.title || "your weakest lesson"}`,
      why: `Mastery is ${weak[0].mastery}%. A short reread plus the quiz will lift it.`,
      href: `#/lesson/${weak[0].id}`,
      action: "lesson",
    };
  } else {
    next = {
      kind: "lesson",
      title: `Continue ${nextLesson.title}`,
      why: "No cards are due and your mastery is steady. Move forward.",
      href: `#/lesson/${nextLesson.id}`,
      action: "lesson",
    };
  }
  return { due, weak, curve, next, mastery: curve.overall };
}

export function sparkline(points, { width = 220, height = 54 } = {}) {
  const values = (points || []).map((value) => Math.max(0, Math.min(100, Number(value) || 0)));
  if (!values.length) return "";
  const pad = 6;
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  const coords = values.map((value, index) => {
    const x = pad + index * step;
    const y = height - pad - (value / 100) * (height - pad * 2);
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
  });
  const line = coords.map(([x, y]) => `${x},${y}`).join(" ");
  const area = `${pad},${height - pad} ${line} ${coords[coords.length - 1][0]},${height - pad}`;
  return `<svg class="rev-spark" viewBox="0 0 ${width} ${height}" role="img" aria-label="Learning curve across modules">
    <polygon points="${area}" class="rev-spark-area"></polygon>
    <polyline points="${line}" class="rev-spark-line"></polyline>
    ${coords.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6" class="rev-spark-dot"></circle>`).join("")}
  </svg>`;
}

function keyTermsFor(lesson) {
  return (lesson.terms || []).map((item) => ({ term: item.term, def: plain(item.def) })).filter((item) => item.term);
}

function termsInText(lesson, text) {
  const lower = String(text || "").toLowerCase();
  return keyTermsFor(lesson).filter((item) => lower.includes(String(item.term).toLowerCase()));
}

export function checkExplanation(lesson, text) {
  const value = String(text || "").trim();
  const words = value.split(/\s+/).filter(Boolean);
  const terms = keyTermsFor(lesson);
  const lower = value.toLowerCase();
  const used = terms.filter((item) => lower.includes(String(item.term).toLowerCase()));
  const unsure = /\b(?:i\s+)?(?:do not|don't|dont)\s+know\b|\bnot sure\b|\bno idea\b|\bdunno\b|\bcan't remember\b|\bcannot remember\b/i.test(lower);
  const uniqueWords = new Set(lower.split(/[^a-z0-9_]+/).filter((word) => word.length >= 3));
  const objectiveWords = new Set();
  for (const line of [lesson.outcome, ...(lesson.objectives || [])]) {
    for (const word of plain(line).toLowerCase().split(/[^a-z0-9_]+/)) {
      if (word.length >= 5 && !["using", "write", "explain", "about", "their", "there", "which", "where", "after", "before", "every", "small", "simple"].includes(word)) objectiveWords.add(word);
    }
  }
  const usedObjective = [...objectiveWords].filter((word) => lower.includes(word));
  const ideaCount = used.length + Math.min(3, usedObjective.length);
  const longEnough = words.length >= 10;
  let score = Math.min(100, Math.round((Math.min(1, ideaCount / 4) * 65) + (Math.min(1, words.length / 24) * 25) + (longEnough ? 10 : 0)));
  // Repetition is not understanding, and "I don't know" is not an explanation.
  if (uniqueWords.size < 6) score = Math.min(score, 25);
  if (unsure) score = Math.min(score, 20);
  const missing = terms.filter((item) => !used.includes(item)).slice(0, 2);
  let feedback;
  if (!value) feedback = "Write one or two sentences in your own words. Explaining is how you find the gap.";
  else if (unsure) feedback = "It sounds like this idea is not clear yet. Read the lesson summary, then write one sentence about what it does and one example.";
  else if (uniqueWords.size < 6) feedback = "Add more of your own words. Repeating a term is not enough: say what it does and give one example.";
  else if (score >= 75) feedback = `Strong explanation. You used ${used.map((item) => item.term).join(", ") || "the key ideas"} correctly.`;
  else if (score >= 45) feedback = `Good start. ${missing.length ? `Add the idea of ${missing.map((item) => item.term).join(" and ")}.` : "Add one concrete example from the lesson."}`;
  else feedback = `Too short or missing the main idea. ${missing.length ? `Try using ${missing.map((item) => item.term).join(" and ")} in a full sentence.` : "Say what it does and give one example."}`;
  return { score, ok: score >= 60, feedback, used: used.map((item) => item.term), missing: missing.map((item) => item.term), words: words.length };
}

export function coachReport({ lessonId, correct, total, wrong = [], source = "lesson", record = true }) {
  const lesson = ALL_LESSON_BY_ID.get(lessonId);
  const rev = revisionState();
  const safeTotal = Math.max(1, Number(total) || 1);
  const safeCorrect = Math.max(0, Math.min(safeTotal, Number(correct) || 0));
  const pct = Math.round((safeCorrect / safeTotal) * 100);
  const now = new Date().toISOString();
  if (record) {
    const prev = rev.attempts[lessonId] || { best: 0, attempts: 0 };
    rev.attempts[lessonId] = {
      best: Math.max(Number(prev.best) || 0, pct),
      last: pct,
      attempts: (Number(prev.attempts) || 0) + 1,
      lastAt: now,
      source,
    };
  }
  const wrongItems = [];
  if (lesson) {
    for (const index of wrong) {
      const quiz = lesson.quiz?.[index];
      if (!quiz) continue;
      wrongItems.push({
        index,
        q: plain(quiz.q),
        answer: plain(quiz.options?.[quiz.answer] || ""),
        why: plain(quiz.why || ""),
      });
    }
  }
  // Keep the missed question numbers of the latest check so the lesson page
  // can show a "review your last mistakes" list until the next attempt.
  if (record) rev.attempts[lessonId].lastWrong = wrongItems.map((item) => item.index);
  const weakTerms = [];
  const seen = new Set();
  for (const item of wrongItems) {
    for (const term of termsInText(lesson, `${item.q} ${item.answer} ${item.why}`)) {
      if (seen.has(term.term)) continue;
      seen.add(term.term);
      weakTerms.push(term);
    }
  }
  if (!weakTerms.length && lesson) {
    for (const term of keyTermsFor(lesson).slice(0, 2)) weakTerms.push(term);
  }
  const cardIds = [];
  if (lesson) {
    ensureLessonCards(lessonId);
    for (const term of weakTerms) {
      const id = cardId(lessonId, term.term);
      if (rev.cards[id]) cardIds.push(id);
    }
  }
  const level = pct >= 90 ? "mastered" : pct >= 70 ? "almost" : pct >= 40 ? "building" : "needs-work";
  const headline = pct === 100
    ? "Clean sweep — that idea is locked in."
    : pct >= 70
      ? "Almost there. One small gap to close."
      : pct >= 40
        ? "The shape is there. Let's tighten the weak spot."
        : "This one needs a second pass. That is normal.";
  const diagnosis = wrongItems.length
    ? `You missed ${wrongItems.length} of ${safeTotal}. The gap is in: ${weakTerms.map((item) => item.term).join(", ") || "the ideas below"}.`
    : `You answered all ${safeTotal} correctly. The next step is to keep the terms fresh with a quick flashcard review.`;
  const plan = [];
  if (wrongItems.length) {
    plan.push("Read the explanation for each missed question.");
    plan.push(`Review the flashcard${cardIds.length === 1 ? "" : "s"} for ${weakTerms.map((item) => item.term).join(", ") || "this lesson"}.`);
    plan.push("Retry the check once. Aim for every question correct.");
  } else {
    plan.push("Do a two-minute flashcard pass to keep the terms fresh.");
    plan.push("Try the Fill the gap or Order the lines game for this lesson.");
    plan.push("Move to the next lesson while the idea is fresh.");
  }
  const report = {
    lessonId,
    lessonTitle: lesson?.title || "Lesson",
    source,
    correct: safeCorrect,
    total: safeTotal,
    pct,
    level,
    headline,
    diagnosis,
    wrongItems,
    weakTerms,
    cardIds,
    plan,
    at: now,
  };
  rev.lastCoach = report;
  save();
  return report;
}

export function recordAttempt(lessonId, correct, total, wrong = [], source = "lesson") {
  return coachReport({ lessonId, correct, total, wrong, source });
}

/**
 * Questions the learner missed in the latest recorded lesson check, with the
 * correct answer and its explanation. Empty when the last check was perfect or
 * no check was recorded yet.
 */
export function missedItems(lessonId) {
  const lesson = ALL_LESSON_BY_ID.get(lessonId);
  const record = revisionState().attempts[lessonId];
  if (!lesson || !record || !Array.isArray(record.lastWrong)) return [];
  return record.lastWrong.map((index) => {
    const quiz = lesson.quiz?.[index];
    if (!quiz) return null;
    return {
      index,
      q: plain(quiz.q),
      answer: plain(quiz.options?.[quiz.answer] || ""),
      why: plain(quiz.why || ""),
    };
  }).filter(Boolean);
}

/* ---------- modal helpers ---------- */
function modalShell({ title, subtitle, mark = "sparkle", body, trigger = null, wide = false }) {
  const host = document.getElementById("modalRoot");
  if (!host) return null;
  document.querySelectorAll(".tool-overlay").forEach((node) => node.__closeTool?.());
  const prevOverflow = document.body.style.overflow;
  const overlay = document.createElement("div");
  overlay.className = "overlay tool-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "revTitle");
  overlay.innerHTML = `
    <div class="tool-dialog glass-strong rev-dialog ${wide ? "rev-wide" : ""}" tabindex="-1">
      <div class="tool-head">
        <div class="tool-head-copy">
          <span class="tool-mark warm">${icon(mark)}</span>
          <div><h2 id="revTitle">${esc(title)}</h2><p>${esc(subtitle || "")}</p></div>
        </div>
        <button class="icon-btn" type="button" data-close aria-label="Close" title="Close (Esc)">${icon("x")}</button>
      </div>
      <div class="rev-stage">${body}</div>
    </div>`;
  host.appendChild(overlay);
  document.body.style.overflow = "hidden";
  let untrap = null;
  let closed = false;
  const dialog = overlay.querySelector(".rev-dialog");
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener("keydown", onKey, true);
    if (untrap) { untrap(); untrap = null; }
    overlay.remove();
    document.body.style.overflow = prevOverflow;
    if (trigger && document.contains(trigger)) {
      try { trigger.focus({ preventScroll: true }); } catch { trigger.focus(); }
    }
  };
  const onKey = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key !== "Tab") {
      event.stopPropagation();
    }
  };
  overlay.__closeTool = close;
  overlay.addEventListener("click", (event) => { if (event.target === overlay) close(); });
  overlay.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", close));
  document.addEventListener("keydown", onKey, true);
  untrap = trap(dialog);
  window.setTimeout(() => { if (!closed) dialog.focus({ preventScroll: true }); }, 20);
  return { overlay, dialog, close };
}

export function openFlashcards({ lessonId = null, cards = null, all = false, trigger = null, title = "Flashcards" } = {}) {
  let deck;
  if (Array.isArray(cards) && cards.length) {
    deck = cards.map((item) => (typeof item === "string" ? cardFor(item) : item)).filter(Boolean);
  } else if (all) {
    ensureAllCards();
    deck = Object.values(revisionState().cards)
      .filter(Boolean)
      .sort((a, b) => String(a.lessonId).localeCompare(String(b.lessonId)) || String(a.front).localeCompare(String(b.front)));
  } else if (lessonId) {
    deck = lessonCards(lessonId);
  } else {
    deck = dueCards();
    if (!deck.length) {
      ensureAllCards();
      const all = Object.values(revisionState().cards);
      const started = all.filter((card) => (card.reps || 0) > 0 || isDone(card.lessonId));
      deck = (started.length ? started : all).slice(0, 12);
    }
  }
  if (!deck.length) {
    toast("No flashcards yet. Finish a lesson to unlock its terms.", { kind: "" });
    return () => {};
  }
  const shell = modalShell({
    title,
    subtitle: `${deck.length} card${deck.length === 1 ? "" : "s"} · Refine Local 6 spaced review`,
    mark: "refresh",
    trigger,
    body: `
      <div class="rev-flash" data-flash>
        <div class="rev-flash-top">
          <span class="pill accent" data-card-count>1 / ${deck.length}</span>
          <span class="tiny" data-card-lesson></span>
        </div>
        <button class="rev-card" type="button" data-card aria-label="Flip flashcard">
          <span class="rev-card-face rev-card-front">
            <span class="eyebrow">Term</span>
            <b data-front></b>
            <small>Tap or press Space to reveal the meaning</small>
          </span>
          <span class="rev-card-face rev-card-back">
            <span class="eyebrow">Meaning</span>
            <span data-back></span>
            <small>How well did you know it?</small>
          </span>
        </button>
        <div class="rev-grades" data-grades hidden>
          ${GRADES.map((grade, index) => `<button class="rev-grade ${grade}" type="button" data-grade="${grade}"><b>${GRADE_LABEL[grade]}</b><small>${GRADE_HINT[grade]} · ${index + 1}</small></button>`).join("")}
        </div>
        <div class="rev-flash-foot">
          <span class="tiny" data-flash-note>Flip the card, then grade yourself honestly. The schedule adapts to you.</span>
          <button class="btn ghost sm" type="button" data-close>Done</button>
        </div>
      </div>`,
  });
  if (!shell) return () => {};
  const root = shell.overlay;
  let index = 0;
  let flipped = false;
  let reviewed = 0;
  const cardEl = root.querySelector("[data-card]");
  const frontEl = root.querySelector("[data-front]");
  const backEl = root.querySelector("[data-back]");
  const gradesEl = root.querySelector("[data-grades]");
  const countEl = root.querySelector("[data-card-count]");
  const lessonEl = root.querySelector("[data-card-lesson]");
  const noteEl = root.querySelector("[data-flash-note]");

  function paint() {
    const card = deck[index];
    if (!card) return finish();
    flipped = false;
    cardEl.classList.remove("flipped");
    gradesEl.hidden = true;
    frontEl.textContent = card.front;
    backEl.textContent = card.back;
    const lesson = ALL_LESSON_BY_ID.get(card.lessonId);
    lessonEl.textContent = lesson ? `${lesson.id} · ${lesson.title}` : "";
    countEl.textContent = `${index + 1} / ${deck.length}`;
    noteEl.textContent = `Card strength ${cardStrength(card)}%. Grade honestly — the schedule adapts.`;
    window.setTimeout(() => cardEl.focus({ preventScroll: true }), 20);
  }

  function flip() {
    if (flipped) return;
    flipped = true;
    cardEl.classList.add("flipped");
    gradesEl.hidden = false;
    root.querySelector("[data-grade='good']")?.focus({ preventScroll: true });
  }

  function grade(value) {
    if (!flipped) return;
    const card = deck[index];
    if (!card) return;
    reviewCard(card.id, value);
    reviewed += 1;
    index += 1;
    if (index >= deck.length) finish();
    else paint();
  }

  function finish() {
    root.querySelector("[data-flash]").innerHTML = `
      <div class="lg-win">
        <div class="lg-win-art">${icon("trophy")}</div>
        <div class="eyebrow">Review complete</div>
        <h3>${reviewed} card${reviewed === 1 ? "" : "s"} reviewed</h3>
        <p>Refine Local 6 scheduled each card for the best next review. Come back when cards are due again.</p>
        <div class="lg-win-actions">
          <a class="btn primary" href="#/revision" data-close>Open Revision ${icon("arrow")}</a>
          <button class="btn secondary" type="button" data-close>Done</button>
        </div>
      </div>`;
    root.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", shell.close));
    celebrate(10);
  }

  cardEl.addEventListener("click", flip);
  root.querySelectorAll("[data-grade]").forEach((button) => button.addEventListener("click", () => grade(button.dataset.grade)));
  const keyHandler = (event) => {
    if (event.key === " " || event.key === "Enter") {
      if (document.activeElement === cardEl) {
        event.preventDefault();
        flip();
      }
    }
    if (flipped && ["1", "2", "3", "4"].includes(event.key)) {
      event.preventDefault();
      grade(GRADES[Number(event.key) - 1]);
    }
  };
  root.addEventListener("keydown", keyHandler);
  paint();
  return shell.close;
}

export function openRevisionCoach({ lessonId, correct, total, wrong = [], source = "lesson", trigger = null, record = true } = {}) {
  const report = coachReport({ lessonId, correct, total, wrong, source, record });
  const lesson = ALL_LESSON_BY_ID.get(lessonId);
  const shell = modalShell({
    title: "Refine Local 6 · revision coach",
    subtitle: `${report.lessonTitle} · ${report.correct}/${report.total} correct`,
    mark: "sparkle",
    trigger,
    wide: true,
    body: `
      <div class="rev-coach">
        <div class="rev-coach-head">
          <div class="rev-ring" style="--pct:${report.pct}"><b>${report.pct}%</b><small>${esc(report.level.replace("-", " "))}</small></div>
          <div class="rev-coach-copy">
            <div class="eyebrow">${source === "drill" ? "Daily 3 analysis" : "Check analysis"}</div>
            <h3>${esc(report.headline)}</h3>
            <p>${esc(report.diagnosis)}</p>
          </div>
        </div>
        ${report.wrongItems.length ? `<div class="rev-coach-block">
          <div class="card-title">${icon("target")} What to fix first</div>
          <div class="rev-wrong-list">
            ${report.wrongItems.map((item) => `<div class="rev-wrong"><b>${esc(item.q)}</b><span>Correct: <code>${esc(item.answer)}</code></span><small>${esc(item.why)}</small></div>`).join("")}
          </div>
        </div>` : ""}
        <div class="rev-coach-grid">
          <div class="rev-coach-block">
            <div class="card-title">${icon("bulb")} Your next 3 steps</div>
            <ol class="rev-plan">${report.plan.map((step) => `<li>${esc(step)}</li>`).join("")}</ol>
          </div>
          <div class="rev-coach-block">
            <div class="card-title">${icon("refresh")} Cards to review</div>
            <div class="rev-chip-row">
              ${report.weakTerms.length ? report.weakTerms.map((term) => `<span class="rev-term-chip"><b>${esc(term.term)}</b><small>${esc(term.def)}</small></span>`).join("") : `<span class="tiny">No weak terms — keep them fresh with a quick review.</span>`}
            </div>
          </div>
        </div>
        <div class="rev-coach-actions">
          <button class="btn primary" type="button" data-review-cards>${icon("refresh")} Review these flashcards</button>
          <a class="btn secondary" href="#/revision" data-close>Open Revision</a>
          ${lesson ? `<a class="btn ghost" href="#/lesson/${lesson.id}" data-close>Back to lesson</a>` : ""}
          <button class="btn ghost" type="button" data-close>Close</button>
        </div>
      </div>`,
  });
  if (!shell) return () => {};
  shell.overlay.querySelector("[data-review-cards]")?.addEventListener("click", () => {
    const cards = report.cardIds.length ? report.cardIds : lessonCards(lessonId).map((card) => card.id);
    shell.close();
    openFlashcards({ cards, trigger, title: `Review · ${report.lessonTitle}` });
  });
  return shell.close;
}

export function saveExplanation(lessonId, text, score) {
  const rev = revisionState();
  rev.explanations[lessonId] = { text: String(text || "").slice(0, 1200), score: Number(score) || 0, at: new Date().toISOString() };
  save();
  return rev.explanations[lessonId];
}

export function explanationFor(lessonId) {
  return revisionState().explanations[lessonId] || null;
}

export function revisionSummary() {
  const plan = revisionPlan();
  return {
    // Honest count: only reviews scheduled from completed lessons (Revision 2.0).
    due: revisionOverview(s).dueCount,
    flashcards: plan.due.length,
    mastery: plan.mastery,
    weak: plan.weak,
    next: plan.next,
    curve: plan.curve.curve,
    modules: plan.curve.modules,
  };
}
/* ------------------------------------------------------------------ *
 * Revision 2.0 — spaced review generated from completed lessons.
 * Everything below is grounded in real lesson data and real learner
 * answers. It never changes lesson completion, quiz records or XP.
 * ------------------------------------------------------------------ */

export const REVISION_INTERVALS = [1, 3, 7, 16, 35];

const REV_STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "into", "are", "was", "were", "you", "your",
  "can", "will", "not", "but", "have", "has", "its", "they", "them", "their", "when", "what", "which",
  "how", "why", "than", "then", "also", "each", "one", "two", "use", "used", "using", "a", "an", "of",
  "to", "in", "on", "is", "be", "or", "as", "at", "by", "if", "so", "do", "does", "it", "we", "our",
  "out", "up", "off", "all", "any", "more", "most", "very", "just", "like", "make", "makes", "made",
  "called", "call", "same", "other", "only", "over", "under", "about", "there", "here", "these",
  "those", "because", "after", "before", "between", "through", "without", "per", "via", "while",
  "him", "her", "his", "she", "he", "who", "whom", "been", "being", "had", "should", "could", "would",
]);

const REV_TYPE_LABEL = { recall: "Recall", understanding: "Understanding", application: "Application", practical: "Practical" };

export function revisionTypeLabel(type) {
  return REV_TYPE_LABEL[type] || "Review";
}

function asObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function dayOf(value) {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return dayKey(value);
  if (typeof value === "string" && value) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return dayKey(parsed);
  }
  return today();
}

export function normalizeRevisionOutput(text) {
  return String(text == null ? "" : text)
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/^\n+|\n+$/g, "");
}

export function revisionKeywords(text, exclude = "") {
  const skip = new Set(String(exclude || "").toLowerCase().match(/[a-z0-9_]+/g) || []);
  const words = plain(text).toLowerCase().match(/[a-z_][a-z0-9_]*/g) || [];
  const seen = new Set();
  const out = [];
  for (const word of words) {
    if (word.length < 3 || REV_STOPWORDS.has(word) || skip.has(word) || seen.has(word)) continue;
    seen.add(word);
    out.push(word);
    if (out.length >= 8) break;
  }
  return out;
}

export function revisionItemId(lessonId, type, prompt) {
  const text = String(prompt || "");
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return `${lessonId}:${type}:${hash.toString(36)}`;
}

// Build revision items from the lesson's real checks, code examples, glossary
// terms and objectives. Nothing is invented.
export function buildRevisionItems(lesson) {
  if (!lesson || !lesson.id) return [];
  const lessonId = lesson.id;
  const body = Array.isArray(lesson.body) ? lesson.body : [];
  const objectives = (Array.isArray(lesson.objectives) ? lesson.objectives : []).map(plain).filter(Boolean);
  const items = [];

  const checks = body
    .filter((block) => block && block.t === "check" && block.q && Array.isArray(block.options) && block.options.length >= 2
      && Number.isInteger(block.answer) && block.answer >= 0 && block.answer < block.options.length)
    .slice(0, 2);
  for (const block of checks) {
    const prompt = plain(block.q);
    items.push({
      id: revisionItemId(lessonId, "understanding", prompt),
      lessonId,
      type: "understanding",
      kind: "choice",
      prompt,
      options: block.options.map(plain),
      correctIndex: block.answer,
      criteria: {
        keywords: revisionKeywords(block.why || ""),
        rubric: [plain(block.why || "The lesson check explains the right option.")],
      },
      source: "lesson check",
    });
  }

  const codeBlock = body.find((block) => block && block.t === "code" && typeof block.source === "string"
    && block.source.trim().length > 0 && block.source.length <= 260
    && typeof block.output === "string" && block.output.trim().length > 0);
  if (codeBlock) {
    items.push({
      id: revisionItemId(lessonId, "application", codeBlock.source),
      lessonId,
      type: "application",
      kind: "output",
      prompt: "What does this program print? Type the output exactly.",
      code: codeBlock.source,
      expectedOutput: normalizeRevisionOutput(codeBlock.output),
      criteria: {
        keywords: [],
        rubric: [codeBlock.caption ? plain(codeBlock.caption) : "The expected output is what Python really prints."],
      },
      source: "lesson code example",
    });
  }

  const termList = (Array.isArray(lesson.terms) ? lesson.terms : []).filter((item) => item && item.term && item.def);
  const termPicks = termList.slice(0, codeBlock ? 1 : 2);
  for (const entry of termPicks) {
    const answer = plain(entry.def);
    items.push({
      id: revisionItemId(lessonId, "recall", entry.term),
      lessonId,
      type: "recall",
      kind: "open",
      prompt: `In your own words, what is "${plain(entry.term)}"?`,
      criteria: {
        keywords: revisionKeywords(answer, entry.term),
        rubric: [answer.slice(0, 260)],
      },
      source: "lesson glossary",
    });
  }

  const outcome = plain(lesson.outcome || "");
  if (outcome) {
    items.push({
      id: revisionItemId(lessonId, "understanding", outcome),
      lessonId,
      type: "understanding",
      kind: "open",
      prompt: `Explain the main idea in your own words: ${outcome}`,
      criteria: {
        keywords: revisionKeywords([outcome, ...objectives].join(" ")),
        rubric: objectives.slice(0, 3).length ? objectives.slice(0, 3) : [outcome.slice(0, 260)],
      },
      source: "lesson outcome",
    });
  }

  if (objectives.length) {
    items.push({
      id: revisionItemId(lessonId, "practical", objectives[0]),
      lessonId,
      type: "practical",
      kind: "self",
      prompt: `Try it: ${objectives[0]}. Do one short example ${lesson.track === "godot" ? "in Godot on your PC, in a project or on paper" : "in the Playground, a project or on paper"}. Then tick the box.`,
      selfCheck: true,
      criteria: {
        keywords: [],
        rubric: objectives.slice(0, 3),
      },
      source: "lesson objectives",
    });
  }

  return items.slice(0, 6);
}

export function checkRevisionAnswer(item, answer) {
  if (!item || typeof item !== "object") return { correct: false, matched: [], missing: [] };
  if (item.kind === "choice") {
    const index = answer && typeof answer === "object" ? Number(answer.index) : Number(answer);
    const correct = Number.isInteger(index) && index === item.correctIndex;
    return {
      correct,
      matched: [],
      missing: [],
      expectedIndex: item.correctIndex,
      expectedText: item.options?.[item.correctIndex] || "",
      why: item.criteria?.rubric?.[0] || "",
    };
  }
  if (item.kind === "output") {
    const actual = normalizeRevisionOutput(answer);
    const expected = normalizeRevisionOutput(item.expectedOutput);
    return {
      correct: actual.length > 0 && actual === expected,
      matched: [],
      missing: [],
      expectedOutput: item.expectedOutput || "",
    };
  }
  if (item.kind === "self") {
    const did = Boolean(answer && typeof answer === "object" ? answer.selfChecked : answer);
    return { correct: did, selfCheck: true, matched: [], missing: [] };
  }
  const text = String(answer == null ? "" : answer);
  const wordSet = new Set(text.toLowerCase().match(/[a-z_][a-z0-9_]*/g) || []);
  const keywords = Array.isArray(item.criteria?.keywords) ? item.criteria.keywords : [];
  const matched = keywords.filter((word) => wordSet.has(String(word).toLowerCase()));
  const missing = keywords.filter((word) => !wordSet.has(String(word).toLowerCase()));
  const needed = keywords.length ? Math.max(1, Math.ceil(keywords.length * 0.4)) : 0;
  const correct = keywords.length ? matched.length >= needed : text.trim().length >= 8;
  return { correct, matched, missing, expectedKeywords: keywords };
}

export function scheduleLessonRevision(lessonId, { lesson = null, result = null } = {}) {
  const source = lesson || ALL_LESSON_BY_ID.get(lessonId);
  if (!source) return null;
  const rev = revisionState();
  const completed = Boolean(s.completed?.[lessonId]) || result?.completed === true;
  const existing = rev.schedule[lessonId];
  // Revision material is created when a lesson is completed, not on a first visit.
  if (!completed && !existing) return null;

  const items = buildRevisionItems(source);
  if (!items.length) return null;
  const entry = existing || {
    lessonId,
    createdAt: new Date().toISOString(),
    items: {},
    state: {},
    history: [],
    mistakes: [],
  };

  const quiz = s.quiz?.[lessonId] || result?.quiz || null;
  const quizWeak = Boolean(quiz && quiz.total && quiz.correct / quiz.total < 0.7);
  const firstDue = quizWeak ? today() : addDays(today(), 1);

  let added = 0;
  for (const item of items) {
    if (entry.items[item.id]) continue;
    entry.items[item.id] = item;
    entry.state[item.id] = {
      box: 0,
      due: firstDue,
      reviews: 0,
      correct: 0,
      wrong: 0,
      lastResult: null,
      lastReviewed: null,
      confidence: null,
    };
    added += 1;
  }
  if (Array.isArray(result?.wrong)) {
    for (const wrong of result.wrong.slice(0, 8)) {
      const label = typeof wrong === "string" ? plain(wrong) : plain(wrong?.q || wrong?.question || "");
      if (label && !entry.mistakes.includes(label.slice(0, 160))) entry.mistakes.push(label.slice(0, 160));
    }
    entry.mistakes = entry.mistakes.slice(-12);
  }
  rev.schedule[lessonId] = entry;
  if (added || result) save();
  return { lessonId, added, total: Object.keys(entry.items).length, firstDue };
}

function collectScheduledItems(state, filter = null) {
  const schedule = asObject(asObject(state?.revision).schedule);
  const out = [];
  for (const [lessonId, rawEntry] of Object.entries(schedule)) {
    const entry = asObject(rawEntry);
    const items = asObject(entry.items);
    const states = asObject(entry.state);
    const lesson = ALL_LESSON_BY_ID.get(lessonId);
    for (const [itemId, rawItem] of Object.entries(items)) {
      const itemState = asObject(states[itemId]);
      if (!rawItem || !itemState.due) continue;
      const row = { lessonId, itemId, item: rawItem, state: itemState, lesson };
      if (!filter || filter(row)) out.push(row);
    }
  }
  return out;
}

export function dueRevision(state = s, now = today()) {
  const day = dayOf(now);
  return collectScheduledItems(state, (row) => row.state.due <= day)
    .map((row) => ({ ...row, overdueDays: Math.max(0, daysBetween(row.state.due, day)) }))
    .sort((a, b) => String(a.state.due).localeCompare(String(b.state.due))
      || (Number(b.state.wrong) || 0) - (Number(a.state.wrong) || 0)
      || a.lessonId.localeCompare(b.lessonId));
}

export function upcomingRevision(state = s, now = today(), days = 7) {
  const day = dayOf(now);
  const until = addDays(day, Math.max(1, Number(days) || 7));
  return collectScheduledItems(state, (row) => row.state.due > day && row.state.due <= until)
    .sort((a, b) => String(a.state.due).localeCompare(String(b.state.due))
      || a.lessonId.localeCompare(b.lessonId));
}

export function revisionItemsForLesson(lessonId, state = s) {
  return collectScheduledItems(state, (row) => row.lessonId === lessonId)
    .sort((a, b) => String(a.state.due).localeCompare(String(b.state.due)));
}

export function gradeRevisionItem(lessonId, itemId, { correct = false, confidence = "medium" } = {}) {
  const rev = revisionState();
  const entry = rev.schedule[lessonId];
  const item = entry?.items?.[itemId];
  const itemState = entry?.state?.[itemId];
  if (!item || !itemState) return null;
  const day = today();
  const conf = ["low", "medium", "high"].includes(confidence) ? confidence : "medium";
  const wasCorrect = correct === true;
  const box = Math.max(0, Math.min(5, Number(itemState.box) || 0));
  let interval;
  if (wasCorrect) {
    if (conf === "low") {
      const nextBox = Math.min(5, Math.max(1, box));
      interval = Math.max(1, Math.round(REVISION_INTERVALS[nextBox - 1] * 0.5));
      itemState.box = nextBox;
    } else {
      const nextBox = Math.min(5, box + 1);
      interval = REVISION_INTERVALS[nextBox - 1];
      itemState.box = nextBox;
    }
    itemState.correct = (Number(itemState.correct) || 0) + 1;
    itemState.due = addDays(day, interval);
  } else {
    itemState.box = 1;
    itemState.wrong = (Number(itemState.wrong) || 0) + 1;
    itemState.due = addDays(day, 1);
    interval = 1;
  }
  itemState.reviews = (Number(itemState.reviews) || 0) + 1;
  itemState.lastResult = wasCorrect ? "correct" : "wrong";
  itemState.lastReviewed = new Date().toISOString();
  itemState.confidence = conf;
  entry.history = Array.isArray(entry.history) ? entry.history : [];
  entry.history.push({
    at: itemState.lastReviewed,
    itemId,
    correct: wasCorrect,
    confidence: conf,
    box: itemState.box,
    due: itemState.due,
  });
  if (entry.history.length > 120) entry.history = entry.history.slice(-120);
  save();
  return { ...itemState, interval };
}

export function recordRevisionSession({ results = [], startedAt = null } = {}) {
  const rev = revisionState();
  const list = (Array.isArray(results) ? results : []).filter((row) => row && typeof row === "object");
  const firstTry = list.filter((row) => !row.retry);
  if (!firstTry.length) return null;
  const record = {
    at: new Date().toISOString(),
    startedAt: typeof startedAt === "string" ? startedAt : null,
    total: firstTry.length,
    correct: firstTry.filter((row) => row.correct === true).length,
    attempts: list.length,
    lessonIds: [...new Set(list.map((row) => row.lessonId).filter(Boolean))].slice(0, 20),
    confidence: {
      low: list.filter((row) => row.confidence === "low").length,
      medium: list.filter((row) => row.confidence === "medium").length,
      high: list.filter((row) => row.confidence === "high").length,
    },
  };
  rev.reviewSessions = Array.isArray(rev.reviewSessions) ? rev.reviewSessions : [];
  rev.reviewSessions.push(record);
  if (rev.reviewSessions.length > 40) rev.reviewSessions = rev.reviewSessions.slice(-40);
  save();
  return record;
}

// Mini-projects reinforce completed lessons. Each one lists the exact lessons
// it builds on, so it only unlocks after those lessons are marked complete.
export const REVISION_MINI_PROJECTS = [
  {
    id: "mp-guess-number",
    title: "Build a number guessing game",
    track: "python",
    why: "Uses variables, input, conditions and a loop together in one small program.",
    requires: ["L05", "L11", "L12", "L14"],
    steps: [
      "Choose a secret number (or use random).",
      "Ask the player to guess with input() and convert it with int().",
      "Compare the guess using if / elif / else and print higher, lower or correct.",
      "Repeat with a while loop until the guess matches.",
      "Count the attempts and print the score.",
    ],
    rubric: ["Uses input() and int() for the guess", "Uses an if / elif / else decision", "Repeats with a loop and stops correctly", "Counts and prints the attempts"],
  },
  {
    id: "mp-shopping-total",
    title: "Shopping total calculator",
    track: "python",
    why: "Practises numbers, variables and functions on a real receipt.",
    requires: ["L05", "L06", "L25"],
    steps: [
      "Store two prices and a quantity in named variables.",
      "Write a function that returns the total for one item.",
      "Print the total formatted to two decimals.",
      "Show the price per item as well.",
      "Test it with different numbers and fix any rounding error.",
    ],
    rubric: ["Uses named variables for prices", "Wraps the calculation in a function", "Formats money to two decimals", "Runs correctly for a second set of numbers"],
  },
  {
    id: "mp-word-counter",
    title: "Word counter",
    track: "python",
    why: "Uses strings, loops and a dictionary to count words in a sentence.",
    requires: ["L08", "L15", "L22"],
    steps: [
      "Read a sentence with input().",
      "Lowercase it and split it into words.",
      "Count each word with a dictionary.",
      "Print every word with its count.",
      "Print the total number of different words.",
    ],
    rubric: ["Splits the sentence into words", "Stores counts in a dictionary", "Handles repeated words correctly", "Prints a clear total"],
  },
  {
    id: "mp-quiz-app",
    title: "Mini quiz with a score",
    track: "python",
    why: "Combines lists, loops, conditions and functions to run a tiny quiz.",
    requires: ["L12", "L15", "L18", "L25"],
    steps: [
      "Store three questions and answers in a list.",
      "Loop over the questions and ask for an answer.",
      "Check each answer with a condition and say if it is right.",
      "Keep score in a variable and show it at the end.",
      "Move the checking step into a function.",
    ],
    rubric: ["Stores questions in a list", "Loops through every question", "Checks answers and gives feedback", "Prints a final score"],
  },
  {
    id: "mp-save-notes",
    title: "Notes that survive a restart",
    track: "python",
    why: "Practises files, JSON and error handling so saved notes can be loaded again.",
    requires: ["L32", "L33", "L34"],
    steps: [
      "Ask for a note and store it in a list.",
      "Save the list to a JSON file.",
      "Load the file back in a try / except block.",
      "Print the notes that were loaded.",
      "Handle the case where the file does not exist yet.",
    ],
    rubric: ["Writes valid JSON", "Reads the file back", "Handles a missing file without crashing", "Prints the loaded notes"],
  },
  {
    id: "mp-godot-player",
    title: "Godot: make a player move",
    track: "godot",
    why: "Applies scenes, scripts, input and collisions in the Godot editor on your PC.",
    requires: ["G02", "G03", "G05", "G07"],
    steps: [
      "Create a Player scene with a sprite and a collision shape.",
      "Attach a script and read input with Input.get_vector.",
      "Move the player in _physics_process using delta.",
      "Add a floor StaticBody2D and confirm the player lands on it.",
      "Run the scene with F6 and fix anything that slides or falls through.",
    ],
    rubric: ["Player is a scene with a collision shape", "Input moves the player left, right and jumps", "Movement uses delta", "Player collides with the floor"],
  },
  {
    id: "mp-godot-health",
    title: "Godot: health counter",
    track: "godot",
    why: "Combines a variable, conditions, a signal and a Label so damage changes what the player sees.",
    requires: ["G20", "G26", "G39"],
    steps: [
      "Add `var health: int = 100` and a `signal health_changed(new_health)` to a small script.",
      "Write `func take_damage(amount: int)` that subtracts the amount and keeps health between 0 and 100 with `clamp()`.",
      "Emit `health_changed.emit(health)` whenever the value changes.",
      "Connect the signal to a Label and set its text to show the new health.",
      "Test with damage values of 10, 50 and 200 and check the label stops at 0 and 100.",
    ],
    rubric: ["Health starts at 100", "take_damage keeps health between 0 and 100", "The label updates through a signal", "All three damage tests show the right value"],
  },
  {
    id: "mp-godot-button",
    title: "Godot: interactive click counter",
    track: "godot",
    why: "Practises a real Button, connecting its pressed signal in code and updating a Label.",
    requires: ["G03", "G08", "G38"],
    steps: [
      "Create a Control scene with a Button and a Label.",
      "Attach a script with `var count: int = 0` and `@onready` references to both nodes.",
      "Connect the button's `pressed` signal to a function in `_ready()`.",
      "Increment count in the function and write it to the label with `%` formatting.",
      "Run the scene with F6 and click five times; confirm the label counts 1 to 5.",
    ],
    rubric: ["The button and label are connected by code", "Each click adds exactly one", "The label shows the real count", "No error appears in the Output panel"],
  },
  {
    id: "mp-godot-inventory",
    title: "Godot: small inventory",
    track: "godot",
    why: "Uses an Array for item names and a Dictionary for counts, two real game data structures.",
    requires: ["G28", "G29", "G20"],
    steps: [
      "Create `var inventory: Array[String] = []` in a new script.",
      "Write `func add_item(item: String)` that appends the item when it is not empty.",
      "Write `func remove_item(item: String)` that erases one match only when it exists.",
      "Keep a Dictionary of item counts and update it in both functions.",
      "Print the list and the counts in `_ready()`, then call F6 and check the output.",
    ],
    rubric: ["add_item appends valid names", "remove_item handles a missing item safely", "The dictionary counts match the array", "The printed list matches the calls in _ready()"],
  },
  {
    id: "mp-godot-enemy-status",
    title: "Godot: enemy status checker",
    track: "godot",
    why: "Applies conditions, dictionaries and enemy data to decide what an enemy should do next.",
    requires: ["G26", "G29", "G41"],
    steps: [
      "Store an enemy in a Dictionary with keys `name`, `health` and `state`.",
      "Write `func status_for(health: int) -> String` with if / elif / else returning `dead`, `hurt` or `healthy`.",
      "Write `func can_chase(enemy: Dictionary) -> bool` that is true only for a healthy enemy.",
      "Call both functions for health values 0, 25 and 80 and print the results.",
      "Run the script with F6 and check that 0 gives dead and 80 can chase.",
    ],
    rubric: ["Uses a dictionary with the three keys", "status_for returns the right text for all three values", "can_chase is true only when healthy", "The printed results match the conditions"],
  },
  {
    id: "mp-godot-collectible",
    title: "Godot: add a collectible",
    track: "godot",
    why: "Builds a working Area2D pickup that detects the player, emits a signal and disappears.",
    requires: ["G07", "G39", "G40"],
    steps: [
      "Create a Coin scene with an Area2D root, a Sprite2D and a CollisionShape2D.",
      "Add `signal collected(points: int)` and connect `body_entered` to a function in `_ready()`.",
      "In the function, check the body is the player, emit `collected.emit(10)` and call `queue_free()`.",
      "Instance the coin in a test scene and connect its signal to a score variable.",
      "Run the scene with F6, walk the player into the coin and confirm it disappears once and adds 10.",
    ],
    rubric: ["The coin is an Area2D with a collision shape", "Only the player triggers the pickup", "The signal adds exactly 10 points", "The coin is removed with queue_free"],
  },
  {
    id: "mp-godot-clock",
    title: "Godot: create a countdown timer",
    track: "godot",
    why: "Uses a Timer, the node lifecycle and a Label to build a real countdown.",
    requires: ["G10", "G30", "G38"],
    steps: [
      "Add a Timer node with wait_time 1.0 and Autostart on.",
      "Connect its `timeout` signal to a function in `_ready()`.",
      "Keep `var seconds_left: int = 10` and subtract one on each timeout.",
      "Show the value in a Label and stop the timer when it reaches 0.",
      "Run with F6 and confirm the label counts down to 0 and stops without negative numbers.",
    ],
    rubric: ["Timer fires once per second", "Label shows the remaining seconds", "Timer stops at zero", "No negative numbers appear"],
  },
];

// The Godot mini-projects, kept separate so Revision and Progress can show them
// without mixing them with Python projects.
export const GODOT_REVISION_PROJECTS = REVISION_MINI_PROJECTS.filter((project) => project.track === "godot");

export function revisionMiniProjects(state = s) {
  const completed = new Set(Object.keys(asObject(state?.completed)));
  const done = asObject(asObject(state?.revision).miniProjects);
  return REVISION_MINI_PROJECTS.map((project) => {
    const missing = project.requires.filter((id) => !completed.has(id));
    const record = asObject(done[project.id]);
    return {
      ...project,
      requiresTitles: project.requires.map((id) => ALL_LESSON_BY_ID.get(id)?.title || id),
      missing,
      missingTitles: missing.map((id) => ALL_LESSON_BY_ID.get(id)?.title || id),
      available: missing.length === 0,
      completed: Boolean(record.completedAt),
      completedAt: typeof record.completedAt === "string" ? record.completedAt : null,
      reflection: typeof record.reflection === "string" ? record.reflection : "",
    };
  });
}

export function completeMiniProject(id, { stepsChecked = 0, reflection = "" } = {}) {
  const project = REVISION_MINI_PROJECTS.find((entry) => entry.id === id);
  if (!project) return { ok: false, reason: "unknown" };
  const info = revisionMiniProjects(s).find((entry) => entry.id === id);
  if (!info?.available) return { ok: false, reason: "locked", missing: info?.missing || [] };
  if (Number(stepsChecked) < project.steps.length) return { ok: false, reason: "steps" };
  const rev = revisionState();
  rev.miniProjects[id] = {
    id,
    completedAt: new Date().toISOString(),
    steps: project.steps.length,
    reflection: String(reflection || "").trim().slice(0, 400),
  };
  save();
  return { ok: true, record: rev.miniProjects[id] };
}

export function revisionOverview(state = s, now = today()) {
  const day = dayOf(now);
  const rev = asObject(state?.revision);
  const schedule = asObject(rev.schedule);
  const due = dueRevision(state, day);
  const upcoming = upcomingRevision(state, day, 7);
  const needsPractice = [];
  const scheduled = [];
  let gradedTotal = 0;
  let gradedCorrect = 0;

  for (const [lessonId, rawEntry] of Object.entries(schedule)) {
    const entry = asObject(rawEntry);
    const items = asObject(entry.items);
    const states = asObject(entry.state);
    const lesson = ALL_LESSON_BY_ID.get(lessonId);
    const pairs = Object.entries(states).filter(([, st]) => st && Number(st.reviews) > 0);
    for (const [, st] of pairs) {
      gradedTotal += 1;
      if (st.lastResult === "correct") gradedCorrect += 1;
    }
    const wrong = pairs.filter(([, st]) => st.lastResult === "wrong");
    if (wrong.length) {
      needsPractice.push({
        lessonId,
        title: lesson?.title || lessonId,
        wrong: wrong.length,
        prompts: wrong.map(([itemId]) => items[itemId]?.prompt || "").filter(Boolean).slice(0, 2),
        lastReviewed: wrong.map(([, st]) => st.lastReviewed).filter(Boolean).sort().pop() || null,
      });
    }
    const allStates = Object.values(states).filter(Boolean);
    scheduled.push({
      lessonId,
      title: lesson?.title || lessonId,
      total: Object.keys(items).length,
      dueCount: allStates.filter((st) => st.due && st.due <= day).length,
      nextDue: allStates.map((st) => st.due).filter(Boolean).sort()[0] || null,
    });
  }
  needsPractice.sort((a, b) => b.wrong - a.wrong || a.title.localeCompare(b.title));
  scheduled.sort((a, b) => String(a.nextDue || "").localeCompare(String(b.nextDue || "")) || a.title.localeCompare(b.title));

  const mini = revisionMiniProjects(state);
  const sessions = Array.isArray(rev.reviewSessions) ? rev.reviewSessions.filter((row) => row && typeof row === "object") : [];
  return {
    day,
    due,
    dueCount: due.length,
    upcoming,
    needsPractice,
    scheduled,
    miniProjects: mini.filter((entry) => entry.available),
    miniLocked: mini.filter((entry) => !entry.available),
    reviewSessions: sessions.slice().reverse().slice(0, 4),
    sessionCount: sessions.length,
    miniDone: Object.keys(asObject(rev.miniProjects)).length,
    accuracy: gradedTotal ? Math.round((gradedCorrect / gradedTotal) * 100) : null,
    gradedTotal,
  };
}
