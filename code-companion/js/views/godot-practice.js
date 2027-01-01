// Godot practice happens in the real editor, so this view gives exact steps,
// copy-ready GDScript and a visible self-check list. It never pretends to run.
// Independent exercises are self-checked: choice questions give real feedback;
// open tasks can reveal a sample answer for comparison.
import { copyText, esc, highlight, icon, md, toast, celebrate } from "../util.js";
import { godotMarks, toggleGodotMark, resetGodotMarks, setJourneyPractice } from "../state.js";
import { GODOT_LINKS, GODOT_VERSION } from "../data/godot.js";

const EXERCISE_LABELS = {
  predict: "Predict the output",
  identify: "Identify",
  complete: "Complete the code",
  debug: "Find the bug",
  modify: "Modify",
  explain: "Explain",
  create: "Create",
};

function exerciseLabel(type) {
  return EXERCISE_LABELS[type] || "Your turn";
}

function exercisesHtml(lesson) {
  const exercises = Array.isArray(lesson.exercises) ? lesson.exercises : [];
  if (!exercises.length) return "";
  return `
    <div class="gd-exercises" data-gd-exercises>
      <div class="gd-exercises-head">
        <span class="eyebrow">${icon("sparkle")} Practice · your turn</span>
        <h3 id="gdExercisesTitle">Independent practice</h3>
        <p>Try each one yourself before you ask for help. Choice questions give feedback at once. Open tasks reveal a sample answer so you can compare your own work.</p>
      </div>
      <ol class="gd-ex-list">
        ${exercises.map((item, index) => {
          const type = String(item.type || "").toLowerCase();
          const hasChoices = Array.isArray(item.options) && item.options.length > 0;
          const promptId = `gdExPrompt-${index}`;
          return `<li class="gd-ex" data-gd-ex="${index}" data-ex-type="${esc(type)}">
            <div class="gd-ex-top">
              <span class="gd-ex-type">${esc(exerciseLabel(type))}</span>
              <span class="gd-ex-status" data-gd-ex-status aria-live="polite">Not answered</span>
            </div>
            <p class="gd-ex-prompt" id="${promptId}">${md(item.prompt || "")}</p>
            ${hasChoices
              ? `<div class="gd-ex-opts" role="group" aria-labelledby="${promptId}">
                  ${item.options.map((option, optionIndex) => `<button class="gd-ex-opt" type="button" data-gd-ex-opt="${optionIndex}">${md(option)}</button>`).join("")}
                </div>
                <div class="gd-ex-actions">
                  <button class="link-btn" type="button" data-gd-ex-reset hidden>${icon("refresh")} Try again</button>
                </div>`
              : `<label class="gd-ex-label" for="gdExInput-${index}">Your answer</label>
                <textarea class="gd-ex-input" id="gdExInput-${index}" data-gd-ex-input rows="3" placeholder="Write your answer here first. Then reveal the sample and compare."></textarea>
                <div class="gd-ex-actions">
                  <button class="btn secondary sm" type="button" data-gd-ex-reveal>${icon("book")} Reveal sample answer</button>
                  <label class="gd-ex-self"><input type="checkbox" data-gd-ex-self /> <span>I wrote my answer and compared it</span></label>
                </div>
                <div class="gd-ex-sample" data-gd-ex-sample hidden><b>Sample answer</b><p>${md(item.sample || "")}</p></div>`}
            <div class="gd-ex-feedback" data-gd-ex-feedback role="status" hidden></div>
          </li>`;
        }).join("")}
      </ol>
      <p class="tiny gd-ex-note">These exercises are checked by you, not by a fake compiler. Nothing here marks the lesson complete.</p>
    </div>`;
}

export function godotPracticeHtml(lesson) {
  const practice = lesson.practice;
  const marks = godotMarks(lesson.id, practice.checks.length);
  const done = marks.filter(Boolean).length;
  const pct = practice.checks.length ? Math.round((done / practice.checks.length) * 100) : 0;
  return `
    <section class="practice gd-practice cl27-gd ${done === practice.checks.length ? "is-done" : ""}" aria-labelledby="practiceTitle">
      <div class="practice-head">
        <div class="practice-head-top">
          <div class="eyebrow">Practice · in Godot</div>
          <button class="btn secondary sm practice-help" type="button" data-open-help="hints" title="Progressive hints and help for this practice" aria-haspopup="dialog">${icon("help")} Help with this practice</button>
        </div>
        <h3 id="practiceTitle">${esc(practice.title || "Build it in Godot")}</h3>
        <p>${md(practice.brief)}</p>
        <div class="gd-banner">
          ${icon("info")}
          <span>This app runs Python, not GDScript. Godot runs your game on your computer. Copy the code below, paste it into the script, and press <b>F6</b>. Tick each check when you see it work.</span>
        </div>
      </div>
      <div class="practice-body">
        <ol class="gd-steps">
          ${practice.steps.map((step) => `<li>${md(step)}</li>`).join("")}
        </ol>
        ${practice.code ? `<div class="gd-code">
          <div class="gd-code-head">
            <span class="file">${esc(practice.fileName || "player.gd")}</span>
            <span class="pill plain">GDScript</span>
            <button class="code-btn" type="button" data-copy-gd>${icon("copy")} Copy code</button>
          </div>
          <pre class="code-body"><code>${highlight(practice.code, "gdscript")}</code></pre>
          <div class="gd-code-foot">
            <span>${icon("info")} Paste it into the script in Godot. Keep the indentation.</span>
            <span class="pill plain">F6 to run</span>
          </div>
        </div>` : ""}
        ${practice.outcome ? `<div class="gd-outcome"><b>${icon("target")} What you should see</b><span>${md(practice.outcome)}</span></div>` : ""}
        <div class="gd-checks" data-gd-checks>
          <div class="gd-checks-head">
            <b>${icon("check")} Check yourself</b>
            <span class="gd-check-meter"><span class="gd-check-bar" aria-hidden="true"><i data-gd-bar style="width:${pct}%"></i></span><span class="tiny" data-gd-count aria-live="polite">${done} of ${practice.checks.length} done</span></span>
          </div>
          ${practice.checks.map((check, index) => `<label class="gd-check ${marks[index] ? "on" : ""}">
            <input type="checkbox" data-gd-mark="${index}" ${marks[index] ? "checked" : ""} />
            <span>${md(check)}</span>
          </label>`).join("")}
          <div class="gd-check-foot">
            <span class="tiny" data-gd-note>${done === practice.checks.length ? "All checks done. Mark the lesson complete below." : "Tick a box only after you see it in the running game."}</span>
            <button class="link-btn" type="button" data-gd-reset>Reset ticks</button>
          </div>
        </div>
        ${practice.hints?.length ? `<div class="hint-list" style="margin-top:12px">${practice.hints.map((hint, i) => `<details class="hint-item"><summary>${icon("chevron")} Stuck? Hint ${i + 1}</summary><p>${md(hint)}</p></details>`).join("")}</div>` : ""}
        ${exercisesHtml(lesson)}
        <div class="row" style="margin-top:14px;gap:10px;flex-wrap:wrap">
          <a class="btn secondary sm" href="${GODOT_LINKS.download}" target="_blank" rel="noopener">${icon("download")} Download Godot</a>
          <a class="btn ghost sm" href="${GODOT_LINKS.firstGame}" target="_blank" rel="noopener">${icon("book")} Official first game</a>
          <span class="tiny">Godot ${GODOT_VERSION} · free · 100 MB · no account</span>
        </div>
      </div>
    </section>`;
}

export function wireGodotPractice(root, lesson) {
  const checks = lesson.practice.checks;
  const boxes = Array.from(root.querySelectorAll("[data-gd-mark]"));
  const countEl = root.querySelector("[data-gd-count]");
  const noteEl = root.querySelector("[data-gd-note]");
  const barEl = root.querySelector("[data-gd-bar]");
  const sectionEl = root.querySelector(".gd-practice");
  const celebrateOnce = { done: false };

  function paint() {
    const done = boxes.filter((box) => box.checked).length;
    // Godot practice is done in the real editor, so the checked list is the
    // evidence. Keep the lesson journey flag in step, including when a box is
    // unticked or the checks are reset.
    if (checks.length > 0) setJourneyPractice(lesson.id, done === checks.length);
    root.dispatchEvent(new CustomEvent("gd-practice-sync", { bubbles: true }));
    if (countEl) countEl.textContent = `${done} of ${checks.length} done`;
    if (barEl) barEl.style.width = `${checks.length ? Math.round((done / checks.length) * 100) : 0}%`;
    sectionEl?.classList.toggle("is-done", boxes.length > 0 && done === checks.length);
    boxes.forEach((box) => box.closest(".gd-check")?.classList.toggle("on", box.checked));
    if (noteEl) {
      noteEl.textContent = checks.length > 0 && done === checks.length
        ? "All checks done. Mark the lesson complete below."
        : "Tick a box only after you see it in the running game.";
    }
    if (checks.length > 0 && done === checks.length && !celebrateOnce.done) {
      celebrateOnce.done = true;
      celebrate(10);
      toast("Every check is done. That is a real, running scene.", { kind: "good", title: "Practice done." });
    }
    if (checks.length === 0 || done < checks.length) celebrateOnce.done = false;
  }

  // Repair the journey flag for saved work from before ticks synced to it.
  if (checks.length > 0 && boxes.length && boxes.every((box) => box.checked)) {
    setJourneyPractice(lesson.id, true);
  }

  boxes.forEach((box) => {
    box.addEventListener("change", () => {
      toggleGodotMark(lesson.id, Number(box.dataset.gdMark));
      paint();
    });
  });

  root.querySelector("[data-gd-reset]")?.addEventListener("click", () => {
    resetGodotMarks(lesson.id);
    boxes.forEach((box) => { box.checked = false; });
    paint();
    toast("Practice checks reset", { kind: "" });
  });

  root.querySelector("[data-copy-gd]")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    const ok = await copyText(lesson.practice.code);
    if (ok && button) {
      const original = button.innerHTML;
      button.innerHTML = `${icon("check")} Copied`;
      button.classList.add("is-copied");
      window.setTimeout(() => {
        if (!button.isConnected) return;
        button.innerHTML = original;
        button.classList.remove("is-copied");
      }, 1600);
    }
    toast(ok ? "Code copied — paste it into Godot" : "Could not copy", { kind: ok ? "good" : "bad" });
  });

  /* ---------- independent exercises (self-checked) ---------- */
  const exercises = Array.isArray(lesson.exercises) ? lesson.exercises : [];
  exercises.forEach((item, index) => {
    const card = root.querySelector(`[data-gd-ex="${index}"]`);
    if (!card) return;
    const status = card.querySelector("[data-gd-ex-status]");
    const feedback = card.querySelector("[data-gd-ex-feedback]");
    const setStatus = (text, state) => {
      if (status) status.textContent = text;
      card.dataset.exState = state || "";
    };
    const showFeedback = (text, kind) => {
      if (!feedback) return;
      feedback.hidden = false;
      feedback.className = `gd-ex-feedback is-${kind}`;
      feedback.innerHTML = `<b>${icon(kind === "good" ? "check" : "info")} ${kind === "good" ? "Correct." : kind === "warn" ? "Not yet." : "Compare your answer."}</b><p>${md(text || "")}</p>`;
    };

    const choices = Array.from(card.querySelectorAll("[data-gd-ex-opt]"));
    if (choices.length) {
      const reset = card.querySelector("[data-gd-ex-reset]");
      choices.forEach((button) => {
        button.addEventListener("click", () => {
          const picked = Number(button.dataset.gdExOpt);
          const correct = picked === item.answer;
          choices.forEach((other) => {
            other.classList.remove("is-picked", "is-correct", "is-wrong");
            other.removeAttribute("aria-pressed");
          });
          button.classList.add("is-picked", correct ? "is-correct" : "is-wrong");
          button.setAttribute("aria-pressed", "true");
          if (correct) {
            setStatus("Correct", "done");
            card.classList.add("is-correct");
            showFeedback(item.why, "good");
            if (reset) reset.hidden = false;
            choices.forEach((other) => { other.disabled = true; });
          } else {
            setStatus("Not yet — try again", "try");
            card.classList.remove("is-correct");
            showFeedback("That choice does not match yet. Read the question again and pick another answer.", "warn");
            if (reset) reset.hidden = false;
          }
        });
      });
      reset?.addEventListener("click", () => {
        choices.forEach((other) => {
          other.disabled = false;
          other.classList.remove("is-picked", "is-correct", "is-wrong");
          other.removeAttribute("aria-pressed");
        });
        card.classList.remove("is-correct");
        setStatus("Not answered", "");
        if (feedback) feedback.hidden = true;
        reset.hidden = true;
      });
      return;
    }

    const reveal = card.querySelector("[data-gd-ex-reveal]");
    const sample = card.querySelector("[data-gd-ex-sample]");
    const self = card.querySelector("[data-gd-ex-self]");
    reveal?.addEventListener("click", () => {
      if (!sample) return;
      sample.hidden = false;
      reveal.hidden = true;
      setStatus("Sample shown — compare your answer", "try");
      showFeedback("Compare your answer with the sample. If you missed something, change your answer, then tick the self-check.", "info");
    });
    self?.addEventListener("change", () => {
      if (self.checked) {
        setStatus("Checked yourself", "done");
        card.classList.add("is-correct");
      } else {
        setStatus(sample && !sample.hidden ? "Sample shown — compare your answer" : "Not answered", sample && !sample.hidden ? "try" : "");
        card.classList.remove("is-correct");
      }
    });
  });

  paint();
}
