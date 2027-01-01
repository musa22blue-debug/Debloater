// Daily 3: a short review set on the Home page, with a focused modal.
import { buildDailyDrill } from "./data/drills.js";
import { ALL_LESSON_BY_ID } from "./data/tracks.js";
import { s, drillRecord, recordDrill } from "./state.js";
import { openRevisionCoach, recordAttempt } from "./revision.js";
import { dayKey, esc, icon, md, toast, trap, celebrate } from "./util.js";

function completedIds() {
  return Object.keys(s.completed || {});
}

function activeTrack() {
  const plan = s.timetable?.track;
  if (plan === "godot" || plan === "python") return plan;
  return ALL_LESSON_BY_ID.get(s.lastLesson)?.track === "godot" ? "godot" : "python";
}

function todayQuestions() {
  return buildDailyDrill(completedIds(), dayKey(), activeTrack());
}

function cardHtml() {
  const record = drillRecord();
  const questions = todayQuestions();
  const warmup = questions[0]?.warmup;
  const trackLabel = activeTrack() === "godot" ? "Godot" : "Python";
  if (record) {
    return `
      <div class="dd-kicker"><span class="eyebrow">Daily 3</span><span class="pill good">${icon("check")} done today</span></div>
      <div class="dd-score"><b>${record.correct}<small> / ${record.total}</small></b><span>correct</span></div>
      <p class="dd-copy">The set is complete. A new set arrives tomorrow.</p>
      <a class="dd-link" href="#/course">Open the course ${icon("arrow")}</a>`;
  }
  return `
    <div class="dd-kicker"><span class="eyebrow">Daily 3</span><span class="pill ${warmup ? "" : "accent"}">${warmup ? "warm-up" : "review"}</span></div>
    <b class="dd-title">Three quick questions.</b>
    <p class="dd-copy">${warmup ? `A gentle ${trackLabel} warm-up. No score pressure.` : "Recall what you learned, then get on with your day."} About three minutes.</p>
    <div class="dd-dots" aria-hidden="true"><i></i><i></i><i></i></div>
    <button class="btn primary sm" type="button" data-dd-start>${icon("play")} Start Daily 3</button>
    <span class="tiny dd-reward">+2 XP per correct answer · once a day</span>`;
}

export function mountDrill(host, onChange = () => {}) {
  if (!host) return;
  const paint = () => {
    host.innerHTML = cardHtml();
    host.querySelector("[data-dd-start]")?.addEventListener("click", () => openDrill(() => { paint(); onChange(); }));
  };
  paint();
}

export function openDrill(onClose = () => {}) {
  const questions = todayQuestions();
  const host = document.getElementById("modalRoot");
  if (!host || !questions.length) return;
  const overlay = document.createElement("div");
  overlay.className = "overlay drill-overlay";
  overlay.innerHTML = `
    <div class="modal glass-strong drill-modal" role="dialog" aria-modal="true" aria-labelledby="drillTitle">
      <div class="drill-head">
        <div class="drill-dots" data-drill-dots aria-hidden="true"></div>
        <button class="icon-btn" type="button" data-drill-close aria-label="Close Daily 3">${icon("x")}</button>
      </div>
      <div class="modal-head drill-title">
        <div><div class="eyebrow">Daily 3</div><h2 id="drillTitle">A three-minute warm-up</h2></div>
      </div>
      <div class="modal-body" data-drill-body></div>
    </div>`;
  host.appendChild(overlay);
  const body = overlay.querySelector("[data-drill-body]");
  const dotsHost = overlay.querySelector("[data-drill-dots]");
  const paintDots = (active) => {
    if (!dotsHost) return;
    dotsHost.innerHTML = questions.map((_, dot) => `<i class="${dot < active ? "done" : dot === active ? "active" : ""}"></i>`).join("");
  };
  const untrap = trap(overlay);
  const answers = [];
  let index = 0;
  let finished = false;

  let closed = false;
  let coachTimer = 0;
  const onKey = (event) => { if (event.key === "Escape") close(); };
  const close = () => {
    if (closed) return;
    closed = true;
    if (coachTimer) window.clearTimeout(coachTimer);
    untrap();
    document.removeEventListener("keydown", onKey);
    overlay.remove();
    document.body.style.overflow = "";
    onClose();
  };

  overlay.querySelector("[data-drill-close]").addEventListener("click", close);
  overlay.addEventListener("click", (event) => { if (event.target === overlay) close(); });
  document.addEventListener("keydown", onKey);
  document.body.style.overflow = "hidden";

  function paintQuestion() {
    const question = questions[index];
    const answered = answers[index];
    paintDots(index);
    body.innerHTML = `
      <div class="drill-progress">
        <span>Question ${index + 1} of ${questions.length}</span>
        <span class="tiny">${question.track === "godot" ? "Godot" : "Python"} · ${question.lessonLabel}</span>
      </div>
      <p class="drill-question">${md(question.question)}</p>
      <div class="drill-options">
        ${question.options.map((option, optionIndex) => {
          const state = answered ? (optionIndex === question.answer ? "correct" : optionIndex === answered.choice ? "wrong" : "muted") : "";
          return `<button class="drill-opt ${state}" type="button" data-drill-option="${optionIndex}" ${answered ? "disabled" : ""}>
            <span class="letter">${String.fromCharCode(65 + optionIndex)}</span>
            <span>${md(option)}</span>
          </button>`;
        }).join("")}
      </div>
      <div class="drill-feedback" ${answered ? "" : "hidden"}>
        <b>${answered?.correct ? "Correct." : "Not quite."}</b> ${md(question.why)}
      </div>
      <div class="drill-foot">
        <span class="tiny">${question.lessonTitle}</span>
        ${answered ? `<button class="btn primary sm" type="button" data-drill-next>${index === questions.length - 1 ? "See my score" : "Next question"} ${icon("arrow")}</button>` : `<span class="tiny">Choose one answer.</span>`}
      </div>`;
    body.querySelectorAll("[data-drill-option]").forEach((button) => {
      button.addEventListener("click", () => {
        if (answers[index]) return;
        const choice = Number(button.dataset.drillOption);
        answers[index] = { choice, correct: choice === question.answer };
        paintQuestion();
      });
    });
    body.querySelector("[data-drill-next]")?.addEventListener("click", () => {
      if (index < questions.length - 1) {
        index += 1;
        paintQuestion();
        return;
      }
      finish();
    });
  }

  function finish() {
    if (finished) return;
    finished = true;
    const correct = answers.filter((answer) => answer?.correct).length;
    const result = recordDrill(correct, questions.length);
    celebrate(correct >= 2 ? 14 : 6);
    if (result.gained) toast(`Daily 3 complete · +${result.gained} XP`, { kind: "good", title: "Reps add up." });
    const missed = questions.filter((_, questionIndex) => !answers[questionIndex]?.correct);
    // Refine Local 6 analyses each question against its own lesson quiz. Record
    // one attempt per lesson with that lesson's real score, then open the coach
    // for the first missed lesson without recording a second time.
    const byLesson = new Map();
    questions.forEach((question, questionIndex) => {
      const lesson = ALL_LESSON_BY_ID.get(question.lessonId);
      if (!lesson) return;
      const quizIndex = (lesson.quiz || []).findIndex((quiz) => quiz.q === question.question);
      const ok = Boolean(answers[questionIndex]?.correct);
      const row = byLesson.get(question.lessonId) || { correct: 0, total: 0, wrong: [], lesson };
      row.total += 1;
      if (ok) row.correct += 1;
      else if (quizIndex >= 0) row.wrong.push(quizIndex);
      byLesson.set(question.lessonId, row);
    });
    for (const [lessonId, row] of byLesson) {
      recordAttempt(lessonId, row.correct, row.total, row.wrong, "drill");
    }
    const focusLessonId = missed[0]?.lessonId || questions[0]?.lessonId;
    const focusRow = focusLessonId ? byLesson.get(focusLessonId) : null;
    const openCoach = () => {
      if (closed) return;
      close();
      if (focusLessonId && focusRow) {
        openRevisionCoach({ lessonId: focusLessonId, correct: focusRow.correct, total: focusRow.total, wrong: focusRow.wrong, source: "drill", record: false });
      }
    };
    paintDots(questions.length);
    body.innerHTML = `
      <div class="drill-result">
        <span class="drill-result-ico">${icon(correct === questions.length ? "trophy" : "sparkle")}</span>
        <div>
          <div class="eyebrow">Set complete</div>
          <h3>${correct} of ${questions.length} correct.</h3>
          <p>${correct === questions.length ? "Clean sweep. Refine AI 6 is checking what to review next." : "Mistakes are the useful part. Refine AI 6 is building your revision plan."} ${questions[0]?.warmup ? "This is a warm-up set, so no pressure on the score." : ""}</p>
        </div>
      </div>
                ${missed.length ? `<div class="drill-missed">${missed.map((question) => `<a href="#/lesson/${question.lessonId}" data-drill-close-link>${icon("book")} <span><b>${esc(question.lessonTitle)}</b><small>${question.track === "godot" ? "Godot" : "Python"} · ${question.lessonLabel}</small></span></a>`).join("")}</div>` : ""}
      <div class="drill-foot">
        <span class="pill good">${icon("check")} ${result.gained ? `+${result.gained} XP` : result.already ? "Already counted today" : "Practice counted"}</span>
        <button class="btn primary sm" type="button" data-drill-coach>${icon("sparkle")} Refine my revision</button>
        <button class="btn secondary sm" type="button" data-drill-done>Close</button>
      </div>`;
    body.querySelector("[data-drill-done]").addEventListener("click", close);
    body.querySelector("[data-drill-coach]")?.addEventListener("click", openCoach);
    body.querySelectorAll("[data-drill-close-link]").forEach((link) => link.addEventListener("click", () => close()));
    coachTimer = window.setTimeout(openCoach, 900);
  }

  paintQuestion();
}
