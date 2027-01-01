import { HOMEWORK, HOMEWORK_BY_ID } from "../data/homework.js";
import { MODULE_BY_ID } from "../data/lessons/index.js";
import { ALL_LESSON_BY_ID } from "../data/tracks.js";
import { s, homeworkRecord, restoreHomework, saveHomework, saveHomeworkDraft } from "../state.js";
import { runner } from "../runner.js";
import { createEditor } from "../editor.js";
import { createRunSession } from "../run-session.js";
import { openRefine } from "../refine.js";
import {
  revisionPlan, openFlashcards, sparkline, ensureAllCards, dueCards,
  revisionOverview, revisionItemsForLesson, checkRevisionAnswer, gradeRevisionItem,
  recordRevisionSession, completeMiniProject, revisionTypeLabel,
} from "../revision.js";
import { addDays, celebrate, confirmDialog, dayKey, esc, formatDateShort, highlight, icon, md, resultOutput, toast, trap } from "../util.js";

const listView = { status: "all" };
const HW_FILTERS = [["all", "All"], ["todo", "Not started"], ["progress", "In progress"], ["passed", "Passed"]];

function statusPill(record) {
  if (record.status === "passed") return `<span class="pill good">${icon("check")} passed</span>`;
  if (record.status === "progress") return `<span class="pill warn">in progress</span>`;
  return `<span class="pill">not started</span>`;
}

export function render(root, params = {}) {
  root.dataset.page = "revision";
  if (params.id) {
    const item = HOMEWORK_BY_ID.get(params.id);
    if (!item) {
      root.innerHTML = `<div class="empty" style="padding:80px 20px"><div class="empty-ico">${icon("clipboard")}</div><h3>Assignment not found</h3><p>Pick an assignment from the list.</p><div style="margin-top:14px"><a class="btn primary" href="#/revision">Back to Revision</a></div></div>`;
      return () => { delete root.dataset.page; };
    }
    const dispose = renderDetail(root, item);
    return () => {
      if (typeof dispose === "function") dispose();
      document.getElementById("r2Overlay")?.remove();
      delete root.dataset.page;
    };
  }
  renderList(root);
  root.dataset.page = "revision";
  return () => {
    document.getElementById("r2Overlay")?.remove();
    delete root.dataset.page;
  };
}

function renderList(root) {
  ensureAllCards();
  document.getElementById("r2Overlay")?.remove();
  const overview = revisionOverview(s);
  const plan = revisionPlan();
  const due = dueCards();
  const passed = HOMEWORK.filter((item) => homeworkRecord(item.id).status === "passed").length;
  const next = HOMEWORK.find((item) => homeworkRecord(item.id).status !== "passed") || HOMEWORK[0];
  const curve = plan.curve;
  const weak = plan.weak;
  const counts = { all: HOMEWORK.length, todo: 0, progress: 0, passed: 0 };
  HOMEWORK.forEach((item) => {
    const state = homeworkRecord(item.id).status;
    if (state === "passed") counts.passed += 1;
    else if (state === "progress") counts.progress += 1;
    else counts.todo += 1;
  });
  const visible = HOMEWORK.filter((item) => {
    if (listView.status === "all") return true;
    const state = homeworkRecord(item.id).status;
    if (listView.status === "passed") return state === "passed";
    if (listView.status === "progress") return state === "progress";
    return state !== "passed" && state !== "progress";
  });

  root.innerHTML = `
    <div class="cl27 revision27">
    <div class="page-head">
      <div>
        <div class="eyebrow">Revision</div>
        <h1>Revise smarter. Remember longer.</h1>
        <p class="page-sub">Refine AI 6 reads your checks, finds the weak spots and builds a short revision plan: flashcards, targeted rereads and real coding assignments.</p>
      </div>
      <div class="page-actions">
        ${overview.dueCount
          ? `<button class="btn primary" type="button" data-r2-start>${icon("refresh")} Review ${overview.dueCount} due item${overview.dueCount === 1 ? "" : "s"}</button>`
          : `<button class="btn primary" type="button" data-start-cards>${icon("refresh")} ${due.length ? `Browse ${due.length} flashcards` : "Open flashcards"}</button>`}
        <a class="btn secondary" href="#/revision/${next.id}">${passed === HOMEWORK.length ? "Revisit an assignment" : "Next assignment"} ${icon("arrow")}</a>
      </div>
    </div>

    ${revision2Html(overview)}

    <div class="rev-hub">
      <div class="card pad rev-smart">
        <div class="rev-smart-head">
          <div>
            <span class="eyebrow">${icon("sparkle")} Refine AI 6 · revision analysis</span>
            <h2>${esc(plan.next.title)}</h2>
            <p>${esc(plan.next.why)}</p>
          </div>
          <div class="rev-mastery"><b>${plan.mastery}%</b><small>overall mastery</small></div>
        </div>
        <div class="rev-smart-grid">
          <div class="rev-metric"><span>${icon("book")} Flashcard deck</span><b>${due.length}</b><small>terms ready to browse</small></div>
          <div class="rev-metric"><span>${icon("target")} Weak lessons</span><b>${weak.length}</b><small>below 85% mastery</small></div>
          <div class="rev-metric"><span>${icon("check")} Assignments</span><b>${passed}/${HOMEWORK.length}</b><small>checks passed</small></div>
        </div>
        <div class="rev-smart-actions">
          <button class="btn ghost sm" type="button" data-start-cards>${icon("book")} Browse flashcards</button>
          <a class="btn secondary sm" href="${plan.next.href}">${plan.next.kind === "cards" ? "Open Revision" : "Open next step"} ${icon("arrow")}</a>
          <button class="btn ghost sm" type="button" data-start-all-cards>${icon("book")} Browse all cards</button>
        </div>
      </div>

      <div class="card pad rev-curve-card">
        <div class="card-head">
          <div><div class="card-title">Learning curve</div><div class="card-sub">Average mastery across the 8 Python modules. It rises as checks and flashcards stick.</div></div>
          <span class="pill accent">${plan.mastery}%</span>
        </div>
        ${sparkline(curve.curve)}
        <div class="rev-module-bars">
          ${curve.modules.map((module) => `<div class="rev-mod-row"><span>M${module.id}</span><div class="progress slim"><i style="width:${module.mastery}%"></i></div><b>${module.mastery}%</b></div>`).join("")}
        </div>
      </div>
    </div>

    ${weak.length ? `<div class="card pad rev-weak-card">
      <div class="card-head"><div><div class="card-title">${icon("target")} Where to focus next</div><div class="card-sub">Refine AI 6 ranks these from your quiz results, flashcard strength and lesson progress.</div></div><a href="#/progress">See full progress</a></div>
      <div class="rev-weak-list">
        ${weak.map((item) => {
          const lesson = ALL_LESSON_BY_ID.get(item.id);
          if (!lesson) return "";
          return `<div class="rev-weak-row">
            <span class="pill ${item.mastery < 50 ? "warn" : "accent"}">${item.mastery}%</span>
            <div class="rev-weak-copy"><a href="#/lesson/${item.id}">${esc(lesson.title)}</a><small>${item.quizPct !== null ? `Check best ${item.quizPct}%` : "No check yet"} · Cards ${item.cardsPct}%</small></div>
            <span class="rev-weak-actions">
              <button class="btn ghost sm" type="button" data-weak-cards="${item.id}">${icon("refresh")} Cards</button>
              <a class="btn secondary sm" href="#/lesson/${item.id}">Revisit</a>
            </span>
          </div>`;
        }).join("")}
      </div>
    </div>` : ""}

    <div class="section-head"><div><h2>Revision assignments</h2><p>Real code, instant checks and a model answer. Passing saves +25 XP once.</p></div><span class="pill accent">${icon("bolt")} ${passed} of ${HOMEWORK.length} passed</span></div>
    <div class="filters hw-filters" role="group" aria-label="Filter assignments">
      ${HW_FILTERS.map(([key, label]) => `<button class="chip ${listView.status === key ? "active" : ""}" type="button" data-hw-status="${key}" aria-pressed="${listView.status === key}">${label} <b class="chip-n">${counts[key]}</b></button>`).join("")}
    </div>
    ${visible.length ? `<div class="hw-grid">
      ${visible.map((item) => {
        const record = homeworkRecord(item.id);
        const module = MODULE_BY_ID.get(item.m);
        const isNext = item.id === next.id && record.status !== "passed" && listView.status !== "passed";
        return `<a class="hw-card card ${isNext ? "next" : ""} ${record.status === "passed" ? "is-passed" : ""}" href="#/revision/${item.id}" ${isNext ? 'aria-current="step"' : ""}>
          <div class="hw-top">
            <span class="pill accent">H${item.number}</span>
            <span class="pill">${module ? `M${module.id}` : ""}</span>
            ${statusPill(record)}
          </div>
          <h3>${esc(item.title)}</h3>
          <p>${md(item.brief)}</p>
          <div class="hw-foot">
            <span>${icon("clock")} ${item.minutes} min</span>
            <span>·</span>
            <span>${item.requirements.length} requirements</span>
            <span class="spacer"></span>
            <span class="pill plain">${esc(item.difficulty)}</span>
          </div>
        </a>`;
      }).join("")}
    </div>` : `<div class="empty cl-empty"><div class="empty-ico">${icon("clipboard")}</div><h3>No assignments here</h3><p>${listView.status === "passed" ? "Pass an assignment check and it will appear here." : listView.status === "progress" ? "Start an assignment and your draft shows up here." : "Every assignment is passed or in progress. Try another filter."}</p><button class="btn secondary sm" type="button" data-hw-show-all>${icon("refresh")} Show all assignments</button></div>`}

    <div class="card pad" style="margin-top:16px">
      <div class="card-title">How to get the most from revision</div>
      <div class="outcomes" style="margin-top:12px">
        <div class="outcome"><i>${icon("check")}</i><span>Review flashcards before rereading. Trying to recall first makes the memory stronger.</span></div>
        <div class="outcome"><i>${icon("check")}</i><span>Attempt an assignment before opening the hints. Five minutes of struggle is worth more than five seconds of answer.</span></div>
        <div class="outcome"><i>${icon("check")}</i><span>When a check fails, read the message — it tells you the expected and actual value.</span></div>
        <div class="outcome"><i>${icon("check")}</i><span>After passing, open the model answer and compare. There is always something to learn from a different shape.</span></div>
      </div>
    </div>
    </div>
  `;

  root.querySelectorAll("[data-hw-status]").forEach((button) => {
    button.addEventListener("click", () => {
      listView.status = button.dataset.hwStatus;
      renderList(root);
    });
  });
  root.querySelector("[data-hw-show-all]")?.addEventListener("click", () => {
    listView.status = "all";
    renderList(root);
  });

  root.querySelectorAll("[data-start-cards]").forEach((button) => {
    button.addEventListener("click", () => openFlashcards({ trigger: button, title: due.length ? "Due flashcards" : "Flashcards" }));
  });
  root.querySelector("[data-start-all-cards]")?.addEventListener("click", (event) => {
    openFlashcards({ all: true, trigger: event.currentTarget, title: "All flashcards" });
  });
  root.querySelectorAll("[data-weak-cards]").forEach((button) => {
    button.addEventListener("click", () => openFlashcards({ lessonId: button.dataset.weakCards, trigger: button, title: "Lesson flashcards" }));
  });
  wireRevision2(root, overview);
}

function renderDetail(root, item) {
  const record = homeworkRecord(item.id);
  const module = MODULE_BY_ID.get(item.m);
  const code = record.hasDraft ? record.code : (record.code || item.starter);
  const passed = record.status === "passed";
  const lastRunPassed = !(record.checks || []).length || record.checks.every((check) => check.passed);
  const draftChanged = passed && Boolean(record.bestCode) && record.code !== record.bestCode;
  const index = HOMEWORK.findIndex((entry) => entry.id === item.id);
  const next = HOMEWORK[index + 1] || null;

  const rubricTotal = item.rubric.reduce((sum, row) => sum + Number(row.points || 0), 0);
  root.innerHTML = `
    <div class="cl27 homework27">
    <div class="lesson-top">
      <div class="lesson-kicker"><a href="#/revision">Revision</a><span>·</span><span>${module ? `Module ${module.id} — ${esc(module.title)}` : ""}</span><span>·</span><span>Assignment ${item.number} of ${HOMEWORK.length}</span></div>
      <h1 class="lesson-title">${esc(item.title)}</h1>
      <div class="row">
        <span class="pill accent">${icon("clock")} ${item.minutes} min</span>
        <span class="pill">${esc(item.difficulty)}</span>
        <span id="hwStatus">${statusPill(record)}</span>
        <span class="pill plain" id="hwAttempts" ${record.attempts ? "" : "hidden"}>${record.attempts ? `${record.attempts} attempt${record.attempts === 1 ? "" : "s"}` : ""}</span>
        <a class="chip" href="#/revision">${icon("arrow-left")} All revision</a>
      </div>
    </div>

    <div class="grid hw-detail-grid">
      <div class="stack">
        <div class="card pad">
          <div class="eyebrow">The brief</div>
          <p class="hw-brief" style="margin-top:8px">${md(item.brief)}</p>
          <h3 style="font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:var(--ink-3);margin:18px 0 9px">Requirements</h3>
          <div class="req-list">
            ${item.requirements.map((req) => `<div class="req"><i>${icon("check")}</i><span>${md(req)}</span></div>`).join("")}
          </div>
        </div>

        <div class="card pad">
          <div class="card-head">
            <div><div class="card-title">Your solution</div><div class="card-sub">Run the checks as often as you like. Passing saves +25 XP once.</div></div>
            <div class="row" style="gap:8px">
              <button class="code-btn refine-ask" type="button" id="refineHw">${icon("sparkle")} Ask Refine</button>
              <button class="code-btn" type="button" id="restoreBest" ${record.bestCode && record.bestCode !== code ? "" : "hidden"}>${icon("refresh")} Restore passing</button>
              <span class="tiny" id="hwStatusLine" aria-live="polite"></span>
            </div>
          </div>
          <div id="hwEditor"></div>
          <div class="output-label">Output</div>
          <pre class="run-out" id="hwOut" hidden></pre>
          <div class="check-list" id="hwChecks">
            ${item.checks.map((check) => `<div class="check-row" data-check><i>${icon("clock")}</i><span>${esc(check.name)}</span><span class="check-msg">not run yet</span></div>`).join("")}
          </div>
          <div class="row" style="margin-top:12px"><span class="tiny" id="hwRunner">Python loads on the first run.</span></div>
        </div>
      </div>

      <div class="stack">
        <div class="card pad">
          <div class="card-title">${icon("help")} Hints, in order</div>
          <div class="card-sub">Open one at a time. Try before you peek.</div>
          <div class="hint-list" style="margin-top:12px">
            ${item.hints.map((hint, i) => `<details class="hint-item"><summary>${icon("chevron")} Hint ${i + 1}</summary><p>${md(hint)}</p></details>`).join("")}
          </div>
        </div>
        <div class="card pad">
          <div class="card-head"><div class="card-title">${icon("target")} Marking rubric</div><span class="pill plain">${rubricTotal} pts</span></div>
          <div class="rubric" style="margin-top:10px">
            ${item.rubric.map((row) => `<div class="rubric-row"><span>${esc(row.criterion)}</span><b>${row.points}</b></div>`).join("")}
          </div>
          <p class="tiny" style="margin-top:8px">The checks are the machine-readable part. The rubric is what a human would look at.</p>
        </div>
        <div class="model-answer">
          <div class="card pad">
            <div class="card-title">${icon("code")} Model answer</div>
            <div class="card-sub">One good solution — not the only one.</div>
            <details style="margin-top:10px"><summary>${icon("chevron")} Show the model answer</summary>
              <div class="code-block" style="border-radius:0"><pre class="code-body"><code>${highlight(item.solution)}</code></pre></div>
            </details>
          </div>
        </div>
        ${next ? `<a class="btn secondary block" href="#/revision/${next.id}">Next: ${esc(next.title)} ${icon("arrow")}</a>` : `<a class="btn secondary block" href="#/revision">Back to Revision ${icon("arrow")}</a>`}
      </div>
    </div>
    </div>
  `;

  const output = root.querySelector("#hwOut");
  const statusSlot = root.querySelector("#hwStatus");
  const statusLine = root.querySelector("#hwStatusLine");
  const attemptsSlot = root.querySelector("#hwAttempts");
  const restoreButton = root.querySelector("#restoreBest");
  const runnerLine = root.querySelector("#hwRunner");
  const rows = Array.from(root.querySelectorAll("[data-check]"));

  const editor = createEditor(root.querySelector("#hwEditor"), {
    value: code,
    fileName: `${item.id.toLowerCase()}_solution.py`,
    label: `Editor for ${item.title}`,
    extraButton: `<button class="code-btn" type="button" data-reset>Reset</button>`,
    onChange: (value) => {
      saveHomeworkDraft(item.id, value);
      const now = homeworkRecord(item.id);
      const stalePass = now.status === "passed" && now.bestCode && now.code !== now.bestCode
        && (now.checks || []).every((check) => check.passed);
      if (stalePass) paintChecks([]);
      paintRestore();
      paintStatus();
    },
    onRun: runChecks,
  });
  const session = createRunSession(editor);

  root.querySelector("#refineHw")?.addEventListener("click", () => {
    openRefine({ prompt: "Review my solution for this revision assignment. Point out one thing to fix first." });
  });

  function paintChecks(checks = []) {
    rows.forEach((row, index) => {
      const check = checks[index];
      if (!check) {
        row.className = "check-row";
        row.querySelector("i").innerHTML = icon("clock");
        row.querySelector(".check-msg").textContent = "not run yet";
        return;
      }
      row.className = `check-row ${check.passed ? "pass" : "fail"}`;
      row.querySelector("i").innerHTML = icon(check.passed ? "check" : "x");
      const message = check.passed ? "passed" : ((check.message || "failed").split("\n").filter(Boolean).pop() || "failed");
      row.querySelector(".check-msg").textContent = message;
    });
  }

  function paintStatus(now = homeworkRecord(item.id)) {
    statusSlot.innerHTML = statusPill(now);
    attemptsSlot.hidden = !now.attempts;
    attemptsSlot.textContent = now.attempts ? `${now.attempts} attempt${now.attempts === 1 ? "" : "s"}` : "";
    const lastRunPassed = !(now.checks || []).length || now.checks.every((check) => check.passed);
    const draftChanged = now.status === "passed" && Boolean(now.bestCode) && now.code !== now.bestCode;
    if (now.error) {
      statusLine.textContent = now.status === "passed" ? "Passed earlier · last run crashed" : "Program raised an error — fix it and run again";
      return;
    }
    statusLine.textContent = now.status === "passed"
      ? (lastRunPassed && draftChanged ? "Passed earlier · current draft not run" : lastRunPassed ? "Passed" : "Passed earlier · last run failed")
      : "Not passed yet";
  }

  function paintRestore() {
    const best = homeworkRecord(item.id).bestCode || "";
    restoreButton.hidden = !best || best === editor.getValue();
  }

  paintStatus(record);
  paintRestore();
  paintChecks(draftChanged && lastRunPassed && !record.error ? [] : record.checks || []);

  const unsub = runner.onStatus((state, message) => {
    if (state === "loading") runnerLine.textContent = "Starting the bundled Python engine…";
    else if (state === "running") runnerLine.textContent = "Running your checks…";
    else if (state === "error") runnerLine.textContent = message || "Python could not start";
    else if (state === "idle" && message) runnerLine.textContent = message;
    else if (state === "ready") runnerLine.textContent = "Python ready · Ctrl+Enter runs";
  });

  root.querySelector("[data-reset]").addEventListener("click", async () => {
    const ok = await confirmDialog({
      title: "Reset the editor?",
      body: "Your current solution will be replaced with the starter. A passing result you already earned stays on record.",
      confirm: "Reset code",
      danger: true,
    });
    if (!ok) return;
    session.cancel();
    editor.setValue(item.starter);
    saveHomeworkDraft(item.id, item.starter);
    output.hidden = true;
    output.className = "run-out";
    output.textContent = "";
    paintChecks([]);
    paintStatus();
    paintRestore();
    toast("Starter restored", { kind: "warn" });
  });

  restoreButton.addEventListener("click", async () => {
    const best = homeworkRecord(item.id).bestCode;
    if (!best) return;
    const ok = await confirmDialog({
      title: "Restore your passing solution?",
      body: "Your current draft will be replaced with the solution that passed, and its passing checks will be restored.",
      confirm: "Restore passing",
    });
    if (!ok) return;
    session.cancel();
    const restored = restoreHomework(item.id);
    if (!restored) return;
    editor.setValue(restored.code);
    output.hidden = true;
    output.className = "run-out";
    output.textContent = "";
    paintChecks(restored.checks);
    paintStatus(restored);
    paintRestore();
    toast("Passing solution and checks restored.", { kind: "good" });
  });

  async function runChecks() {
    if (session.busy) return;
    const source = editor.getValue();
    output.hidden = false;
    output.className = "run-out loading";
    output.textContent = "Running your code and the checks…";
    rows.forEach((row) => {
      row.className = "check-row";
      row.querySelector("i").innerHTML = icon("clock");
      row.querySelector(".check-msg").textContent = "running…";
    });
    const outcome = await session.run({ code: source, checks: item.checks, timeout: 15000 });
    if (outcome.status === "busy" || outcome.status === "stale") return;
    if (outcome.status === "error") {
      output.className = "run-out err";
      output.textContent = "Python could not start. Try Run again.";
      return;
    }
    if (outcome.status === "changed") {
      output.hidden = true;
      output.className = "run-out";
      output.textContent = "";
      paintChecks([]);
      paintStatus();
      paintRestore();
      toast("Code changed while the checks were running — run again for the new version.", { kind: "warn" });
      return;
    }
    const result = outcome.result;
    const checks = result.checks || [];
    const saved = saveHomework(item.id, source, checks, { error: result.error });
    output.className = result.error ? "run-out err" : "run-out";
    output.textContent = resultOutput(result, "(no printed output — that is fine, the checks are what matter)");

    paintChecks(checks);

    const recordNow = homeworkRecord(item.id);
    paintStatus(recordNow);
    paintRestore();
    if (result.error) {
      const allPassed = checks.length > 0 && checks.every((check) => check.passed);
      toast(allPassed
        ? "The checks passed, but the program raised an error. Fix it and run again."
        : "The program raised an error. Read the traceback, fix it, then run again.", { kind: "warn" });
    } else if (saved.kept) {
      toast("This attempt did not pass. Your passing solution is kept on record.", { kind: "warn" });
    } else if (saved.passed) {
      toast(`All checks passed · +${saved.gained || 0} XP`, { kind: "good", title: "Homework done." });
      celebrate(18);
    } else if (checks.length) {
      toast(`${checks.filter((check) => check.passed).length} of ${checks.length} checks passed`, { kind: "warn" });
    }
  }

  return () => {
    session.dispose();
    unsub();
    editor.destroy();
  };
}
/* ------------------------------------------------------------------ *
 * Revision 2.0 dashboard, review session and mini-projects.
 * Uses real scheduled items from revision.js and the learner's state.
 * ------------------------------------------------------------------ */

function miniProjectHtml(mp) {
  const completedDay = mp.completedAt ? formatDateShort(String(mp.completedAt).slice(0, 10)) : "";
  return `<article class="r2-mini-card ${mp.completed ? "done" : ""}">
    <div class="r2-mini-top">
      <span class="pill ${mp.completed ? "good" : "accent"}">${mp.completed ? `${icon("check")} Done` : `${icon("rocket")} Mini-project`}</span>
      <span class="pill plain">${esc(mp.track === "godot" ? "Godot" : "Python")}</span>
    </div>
    <h3>${esc(mp.title)}</h3>
    <p>${esc(mp.why)}</p>
    ${mp.completed
      ? `<p class="tiny">Completed ${esc(completedDay)}${mp.reflection ? ` · “${esc(mp.reflection.slice(0, 140))}”` : ""}</p>`
      : `<button class="btn secondary sm" type="button" data-r2-mini-toggle="${esc(mp.id)}" aria-expanded="false">${icon("chevron")} Open steps and criteria</button>
      <div class="r2-mini-panel" data-r2-mini-panel="${esc(mp.id)}" hidden>
        <b class="tiny">Steps</b>
        <ol class="r2-steps">
          ${mp.steps.map((step, index) => `<li><label class="r2-check"><input type="checkbox" data-r2-mini-step="${esc(mp.id)}" data-step-index="${index}"> <span>${esc(step)}</span></label></li>`).join("")}
        </ol>
        <b class="tiny">Success criteria (self-check)</b>
        <ul class="r2-rubric">${mp.rubric.map((line) => `<li>${esc(line)}</li>`).join("")}</ul>
        <label class="tiny" for="r2-reflect-${esc(mp.id)}">What did you learn or find hard? (optional)</label>
        <textarea id="r2-reflect-${esc(mp.id)}" class="input r2-reflect" rows="2" maxlength="400" data-r2-mini-reflect="${esc(mp.id)}"></textarea>
        <button class="btn primary sm" type="button" data-r2-mini-done="${esc(mp.id)}">${icon("check")} Mark mini-project done</button>
      </div>`}
  </article>`;
}

function revision2Html(overview) {
  const groups = [];
  for (const row of overview.upcoming) {
    let group = groups.find((entry) => entry.date === row.state.due);
    if (!group) {
      group = { date: row.state.due, items: [] };
      groups.push(group);
    }
    group.items.push(row);
  }
  const dueMinutes = Math.max(2, Math.ceil((overview.dueCount || 0) * 0.6));
  const lastSession = overview.reviewSessions[0];
  return `<section class="r2-dash" aria-label="Spaced revision">
    <div class="section-head">
      <div>
        <h2>Revision 2.0 · spaced review</h2>
        <p>Finish a lesson and its key ideas enter this schedule: tomorrow, then a few days later, then about a week, then longer. Each answer sets the next date.</p>
      </div>
      <span class="pill accent">${icon("calendar")} ${overview.dueCount} due${overview.sessionCount ? ` · ${overview.sessionCount} session${overview.sessionCount === 1 ? "" : "s"}` : ""}</span>
    </div>
    <div class="r2-grid">
      <div class="card pad r2-due">
        <div class="r2-card-head"><b>${icon("refresh")} Due now</b><span class="tiny">${overview.scheduled.length} lesson${overview.scheduled.length === 1 ? "" : "s"} in schedule</span></div>
        <div class="r2-big"><b>${overview.dueCount}</b><span>${overview.dueCount === 1 ? "item ready" : "items ready"}</span></div>
        ${overview.dueCount
          ? `<p class="tiny">About ${dueMinutes} min. Recall first, then check. Wrong answers come back tomorrow.</p>
             <button class="btn primary sm" type="button" data-r2-start>${icon("refresh")} Start review session</button>`
          : `<p class="tiny">${overview.scheduled.length ? "Nothing due today. You can practise any lesson early from the list below." : "Complete a lesson and its revision items appear here. No revision is scheduled before you learn something."}</p>`}
        ${overview.accuracy !== null ? `<p class="tiny r2-acc">Accuracy so far: <b>${overview.accuracy}%</b> from ${overview.gradedTotal} graded review item${overview.gradedTotal === 1 ? "" : "s"}.</p>` : ""}
        ${lastSession ? `<p class="tiny r2-last">Last session: ${lastSession.correct}/${lastSession.total} correct first try · ${esc(formatDateShort(String(lastSession.at).slice(0, 10)))}</p>` : ""}
      </div>
      <div class="card pad r2-upcoming">
        <div class="r2-card-head"><b>${icon("calendar")} Upcoming (7 days)</b><span class="tiny">${overview.upcoming.length} item${overview.upcoming.length === 1 ? "" : "s"}</span></div>
        ${groups.length
          ? `<ul class="r2-list">${groups.map((group) => `<li><span class="pill plain">${esc(formatDateShort(group.date))}</span><div>${group.items.slice(0, 4).map((row) => `<a href="#/lesson/${row.lessonId}">${esc(row.lesson?.title || row.lessonId)}</a>`).join(", ")}${group.items.length > 4 ? ` <span class="tiny">+${group.items.length - 4} more</span>` : ""}</div></li>`).join("")}</ul>`
          : `<p class="tiny">No reviews scheduled in the next 7 days.</p>`}
      </div>
      <div class="card pad r2-practice">
        <div class="r2-card-head"><b>${icon("target")} Needs practice</b><span class="tiny">${overview.needsPractice.length} topic${overview.needsPractice.length === 1 ? "" : "s"}</span></div>
        ${overview.needsPractice.length
          ? `<ul class="r2-list">${overview.needsPractice.slice(0, 4).map((item) => `<li><div><a href="#/lesson/${item.lessonId}">${esc(item.title)}</a><small class="tiny">${item.wrong} item${item.wrong === 1 ? "" : "s"} wrong last time${item.prompts[0] ? ` · “${esc(item.prompts[0].slice(0, 70))}${item.prompts[0].length > 70 ? "…" : ""}”` : ""}</small></div><button class="btn ghost sm" type="button" data-r2-practise="${esc(item.lessonId)}">Practise</button></li>`).join("")}</ul>`
          : `<p class="tiny">No wrong items waiting. Missed questions will appear here so you can fix them.</p>`}
      </div>
    </div>
    ${overview.scheduled.length ? `<details class="r2-scheduled card pad">
      <summary>${icon("book")} Practice by lesson <span class="tiny">${overview.scheduled.length} lesson${overview.scheduled.length === 1 ? "" : "s"} in your revision schedule</span></summary>
      <div class="r2-lesson-list">
        ${overview.scheduled.map((row) => `<div class="r2-lesson-row">
          <div><a href="#/lesson/${row.lessonId}">${esc(row.title)}</a><small class="tiny">${row.total} item${row.total === 1 ? "" : "s"}${row.dueCount ? ` · ${row.dueCount} due` : ""}${row.nextDue ? ` · next ${esc(formatDateShort(row.nextDue))}` : ""}</small></div>
          <button class="btn ghost sm" type="button" data-r2-practise="${esc(row.lessonId)}">Practise</button>
        </div>`).join("")}
      </div>
    </details>` : ""}
    <div class="card pad r2-mini">
      <div class="r2-card-head">
        <div><b>${icon("rocket")} Revision mini-projects</b><small class="tiny">Small practical tasks that combine lessons you have finished. Self-checked against clear criteria.</small></div>
        <span class="pill">${overview.miniDone} done</span>
      </div>
      ${overview.miniProjects.length
        ? `<div class="r2-mini-grid">${overview.miniProjects.map((mp) => miniProjectHtml(mp)).join("")}</div>`
        : `<p class="tiny">No mini-project is unlocked yet. They unlock when the lessons they build on are complete.</p>`}
      ${overview.miniLocked.length ? `<details class="r2-locked">
        <summary>${icon("lock")} ${overview.miniLocked.length} mini-project${overview.miniLocked.length === 1 ? "" : "s"} waiting on lessons</summary>
        <ul class="r2-list">${overview.miniLocked.map((mp) => `<li><div><b>${esc(mp.title)}</b><small class="tiny">Finish: ${esc(mp.missingTitles.join(", ") || mp.missing.join(", "))}</small></div></li>`).join("")}</ul>
      </details>` : ""}
    </div>
  </section>`;
}

function openReviewSession({ items, title = "Revision review", trigger = null, onChanged = null } = {}) {
  document.getElementById("r2Overlay")?.remove();
  if (!Array.isArray(items) || !items.length) {
    toast("Nothing to review yet. Finish a lesson to schedule reviews.", { kind: "info" });
    return;
  }
  const queue = items.map((row) => ({ ...row, retry: false }));
  const results = [];
  const startedAt = new Date().toISOString();
  let index = 0;
  let verdict = null;
  let confidence = "medium";
  let selected = null;
  let answerDraft = "";
  let selfChecked = false;
  let untrap = null;
  let closed = false;

  const overlay = document.createElement("div");
  overlay.className = "r2-overlay";
  overlay.id = "r2Overlay";
  document.body.appendChild(overlay);
  const modalId = "r2ReviewTitle";

  function onKey(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  }
  function close({ refresh = true } = {}) {
    if (closed) return;
    closed = true;
    document.removeEventListener("keydown", onKey, true);
    if (untrap) untrap();
    overlay.remove();
    if (trigger && typeof trigger.focus === "function") {
      try { trigger.focus({ preventScroll: true }); } catch { trigger.focus(); }
    }
    if (refresh && typeof onChanged === "function") onChanged();
  }
  document.addEventListener("keydown", onKey, true);

  function current() {
    return queue[index] || null;
  }

  function retrap(modal) {
    if (untrap) untrap();
    untrap = trap(modal);
  }

  function dueLabel(row) {
    const due = s.revision?.schedule?.[row.lessonId]?.state?.[row.itemId]?.due;
    if (!due) return "scheduled";
    if (due <= dayKey()) return "today";
    if (due === addDays(dayKey(), 1)) return "tomorrow";
    return formatDateShort(due);
  }

  function feedbackHtml(row, result) {
    const { item } = row;
    if (result.correct) {
      let detail = "";
      if (item.kind === "output") detail = "<p>Your output matches what the code really prints.</p>";
      else if (item.kind === "choice") detail = `<p>${esc(result.why || "That is the right option.")}</p>`;
      else if (item.kind === "self") detail = "<p>Saved as a self-check. Only you can confirm you did the example.</p>";
      else detail = `<p>You mentioned enough key ideas: ${result.matched.length ? result.matched.map((word) => `<code>${esc(word)}</code>`).join(", ") : "clear explanation"}.</p>`;
      return `<div class="r2-feedback good" role="status">${icon("check")}<div><b>Correct.</b> ${detail}<p class="tiny">Next review: ${esc(dueLabel(row))}. Confidence: ${esc(confidence)}.</p></div></div>`;
    }
    let detail = "";
    if (item.kind === "choice") detail = `<p>The right answer is “${esc(item.options?.[result.expectedIndex] || "")}”. ${esc(result.why || "")}</p>`;
    else if (item.kind === "output") detail = `<p>Not quite. Expected output:</p><pre class="r2-code"><code>${esc(result.expectedOutput || "")}</code></pre>`;
    else if (item.kind === "self") detail = "<p>Tick the box when you have done one short example.</p>";
    else detail = `<p>Not quite yet. Key ideas to include: ${(item.criteria?.keywords || []).map((word) => `<code>${esc(word)}</code>`).join(", ") || "explain the idea in a full sentence"}.</p>${item.criteria?.rubric?.[0] ? `<p class="tiny">Idea from the lesson: ${esc(item.criteria.rubric[0])}</p>` : ""}`;
    return `<div class="r2-feedback warn" role="status">${icon("refresh")}<div><b>Not quite.</b> ${detail}<p class="tiny">This item returns tomorrow${row.retry ? ". You have already tried it twice this session." : " and comes back once more at the end of this session."}</p></div></div>`;
  }

  function paintSummary() {
    const firstTry = results.filter((row) => !row.retry);
    const correct = firstTry.filter((row) => row.correct).length;
    const retries = results.filter((row) => row.retry);
    const fixed = retries.filter((row) => row.correct).length;
    overlay.innerHTML = `<div class="r2-modal card" role="dialog" aria-modal="true" aria-labelledby="${modalId}">
      <header class="r2-head">
        <div><span class="eyebrow">${icon("refresh")} Revision review</span><h2 id="${modalId}">Session complete</h2></div>
        <button class="btn ghost sm" type="button" data-r2-close>Close</button>
      </header>
      <div class="r2-summary">
        <div class="r2-stat"><b>${correct}/${firstTry.length}</b><span>correct first try</span></div>
        <div class="r2-stat"><b>${retries.length ? `${fixed}/${retries.length}` : "0"}</b><span>fixed on retry</span></div>
        <div class="r2-stat"><b>${queue.length}</b><span>items reviewed</span></div>
      </div>
      <p class="r2-note">${icon("sparkle")} Each answer set the next review date. Correct answers move to a longer interval and wrong answers return tomorrow. Lesson completion, revision and projects are recorded separately.</p>
      <div class="r2-actions"><button class="btn primary" type="button" data-r2-close>Done</button></div>
    </div>`;
    const modal = overlay.querySelector(".r2-modal");
    retrap(modal);
    overlay.querySelectorAll("[data-r2-close]").forEach((button) => button.addEventListener("click", () => close()));
    overlay.querySelector("[data-r2-close]")?.focus();
  }

  function paintQuestion() {
    const row = current();
    if (!row) {
      paintSummary();
      return;
    }
    const { item, lesson } = row;
    const pct = Math.round((index / queue.length) * 100);
    const lessonTitle = lesson?.title || row.lessonId;
    let answerArea = "";
    if (item.kind === "choice") {
      answerArea = `<div class="r2-options" role="group" aria-label="Choose the best answer">
        ${(item.options || []).map((option, i) => `<button class="r2-option ${selected === i ? "selected" : ""}" type="button" data-r2-opt="${i}" ${verdict ? "disabled" : ""} aria-pressed="${selected === i}"><b>${String.fromCharCode(65 + i)}</b><span>${esc(option)}</span></button>`).join("")}
      </div>`;
    } else if (item.kind === "output") {
      answerArea = `<pre class="r2-code"><code>${highlight(item.code || "")}</code></pre>
        <label class="r2-label" for="r2Answer">Exact output</label>
        <textarea id="r2Answer" class="input r2-answer" rows="3" placeholder="Type what the program prints" ${verdict ? "disabled" : ""}>${esc(answerDraft)}</textarea>`;
    } else if (item.kind === "self") {
      answerArea = `<div class="r2-rubric-box"><b>Success criteria</b><ul class="r2-rubric">${(item.criteria?.rubric || []).map((line) => `<li>${esc(line)}</li>`).join("")}</ul></div>
        <label class="r2-check"><input type="checkbox" data-r2-self ${selfChecked ? "checked" : ""} ${verdict ? "disabled" : ""}> <span>I did one short example that meets these criteria.</span></label>`;
    } else {
      answerArea = `<label class="r2-label" for="r2Answer">Your answer, in your own words</label>
        <textarea id="r2Answer" class="input r2-answer" rows="4" placeholder="Try to recall it before you look anything up" ${verdict ? "disabled" : ""}>${esc(answerDraft)}</textarea>`;
    }
    overlay.innerHTML = `<div class="r2-modal card" role="dialog" aria-modal="true" aria-labelledby="${modalId}">
      <header class="r2-head">
        <div><span class="eyebrow">${icon("refresh")} ${esc(title)}</span><h2 id="${modalId}">${esc(lessonTitle)}</h2></div>
        <button class="btn ghost sm" type="button" data-r2-close aria-label="Close review">Close</button>
      </header>
      <div class="r2-progress"><div class="progress slim"><i style="width:${pct}%"></i></div><span>${index + 1} / ${queue.length}</span></div>
      <div class="r2-qmeta"><span class="pill accent">${esc(revisionTypeLabel(item.type))}</span>${row.retry ? `<span class="pill warn">Retry</span>` : ""}<span class="pill plain">${esc(item.source || "lesson")}</span></div>
      <h3 class="r2-prompt">${esc(item.prompt)}</h3>
      ${answerArea}
      <div class="r2-conf" role="group" aria-label="How confident are you?">
        <span class="tiny">How sure are you?</span>
        ${[["low", "Not sure"], ["medium", "Fairly sure"], ["high", "Very sure"]].map(([key, label]) => `<button class="chip ${confidence === key ? "active" : ""}" type="button" data-r2-conf="${key}" aria-pressed="${confidence === key}" ${verdict ? "disabled" : ""}>${label}</button>`).join("")}
      </div>
      ${verdict ? feedbackHtml(row, verdict) : ""}
      <div class="r2-actions">
        ${verdict
          ? `<button class="btn primary" type="button" data-r2-next>${index + 1 >= queue.length ? "See summary" : "Next item"} ${icon("arrow")}</button>`
          : `<button class="btn primary" type="button" data-r2-submit>${item.kind === "self" ? "Save self-check" : "Check answer"}</button>`}
      </div>
    </div>`;
    const modal = overlay.querySelector(".r2-modal");
    retrap(modal);
    overlay.querySelectorAll("[data-r2-close]").forEach((button) => button.addEventListener("click", () => close()));
    overlay.querySelectorAll("[data-r2-opt]").forEach((button) => {
      button.addEventListener("click", () => {
        if (verdict) return;
        selected = Number(button.dataset.r2Opt);
        paintQuestion();
      });
    });
    overlay.querySelectorAll("[data-r2-conf]").forEach((button) => {
      button.addEventListener("click", () => {
        if (verdict) return;
        confidence = button.dataset.r2Conf;
        paintQuestion();
      });
    });
    const textarea = overlay.querySelector("#r2Answer");
    if (textarea) {
      textarea.addEventListener("input", () => { answerDraft = textarea.value; });
      textarea.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          submit();
        }
      });
    }
    const selfBox = overlay.querySelector("[data-r2-self]");
    if (selfBox) selfBox.addEventListener("change", () => { selfChecked = selfBox.checked; });
    overlay.querySelector("[data-r2-submit]")?.addEventListener("click", submit);
    overlay.querySelector("[data-r2-next]")?.addEventListener("click", next);
    const focusTarget = overlay.querySelector("[data-r2-opt].selected")
      || overlay.querySelector("[data-r2-opt]")
      || textarea
      || selfBox
      || overlay.querySelector("[data-r2-next]")
      || overlay.querySelector("[data-r2-close]");
    focusTarget?.focus({ preventScroll: true });
  }

  function submit() {
    const row = current();
    if (!row || verdict) return;
    const { item } = row;
    let answer;
    if (item.kind === "choice") {
      if (selected === null || selected === undefined) {
        toast("Pick an option first.", { kind: "warn" });
        return;
      }
      answer = selected;
    } else if (item.kind === "output" || item.kind === "open") {
      if (!String(answerDraft).trim()) {
        toast("Write an answer first — a guess is fine.", { kind: "warn" });
        return;
      }
      answer = answerDraft;
    } else {
      if (!selfChecked) {
        toast("Tick the box when you have done one short example.", { kind: "warn" });
        return;
      }
      answer = { selfChecked: true };
    }
    const result = checkRevisionAnswer(item, answer);
    gradeRevisionItem(row.lessonId, row.itemId, { correct: result.correct, confidence });
    verdict = result;
    results.push({ lessonId: row.lessonId, itemId: row.itemId, correct: result.correct, confidence, retry: row.retry });
    paintQuestion();
  }

  function next() {
    const row = current();
    if (!row || !verdict) return;
    if (!verdict.correct && !row.retry) {
      queue.push({ ...row, retry: true });
    }
    index += 1;
    verdict = null;
    selected = null;
    answerDraft = "";
    selfChecked = false;
    confidence = "medium";
    if (index >= queue.length) {
      recordRevisionSession({ results, startedAt });
      paintSummary();
    } else {
      paintQuestion();
    }
  }

  paintQuestion();
}

function wireRevision2(root, overview, refresh) {
  const rerender = typeof refresh === "function" ? refresh : () => renderList(root);
  root.querySelectorAll("[data-r2-start]").forEach((button) => {
    button.addEventListener("click", () => {
      openReviewSession({ items: overview.due, title: "Due review", trigger: button, onChanged: rerender });
    });
  });
  root.querySelectorAll("[data-r2-practise]").forEach((button) => {
    button.addEventListener("click", () => {
      const lessonId = button.dataset.r2Practise;
      const items = revisionItemsForLesson(lessonId, s);
      const row = overview.scheduled.find((entry) => entry.lessonId === lessonId);
      openReviewSession({
        items,
        title: `Practice: ${row?.title || lessonId}`,
        trigger: button,
        onChanged: rerender,
      });
    });
  });
  root.querySelectorAll("[data-r2-mini-toggle]").forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.r2MiniToggle;
      const panel = root.querySelector(`[data-r2-mini-panel="${id}"]`);
      if (!panel) return;
      const open = panel.hidden;
      panel.hidden = !open;
      button.setAttribute("aria-expanded", String(open));
    });
  });
  root.querySelectorAll("[data-r2-mini-done]").forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.r2MiniDone;
      const panel = root.querySelector(`[data-r2-mini-panel="${id}"]`);
      const checked = panel ? panel.querySelectorAll("[data-r2-mini-step]:checked").length : 0;
      const reflection = panel?.querySelector("[data-r2-mini-reflect]")?.value || "";
      const outcome = completeMiniProject(id, { stepsChecked: checked, reflection });
      if (outcome.ok) {
        toast("Mini-project logged. It is recorded separately from lesson completion.", { kind: "good" });
        rerender();
      } else if (outcome.reason === "steps") {
        toast("Tick every step first — the mini-project needs all of them.", { kind: "warn" });
      } else if (outcome.reason === "locked") {
        toast("Finish the lessons this mini-project builds on first.", { kind: "warn" });
      } else {
        toast("That mini-project could not be saved.", { kind: "bad" });
      }
    });
  });
}
