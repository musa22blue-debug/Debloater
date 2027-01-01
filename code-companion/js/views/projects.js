// Project-based learning workspace (#/projects).
// Python projects run real code in the bundled local engine and are checked by
// running real test cases against real stdout. Godot is honestly marked as a
// guided, self-checked project because Godot cannot run in this workspace.
import { runner } from "../runner.js";
import { createEditor } from "../editor.js";
import { analyzeInputCalls, inputFields, inputLines, joinInputLines } from "../playground-input.js";
import { confirmDialog, copyText, esc, icon, inputDialog, toast } from "../util.js";
import {
  PROJECTS, projectById, normalizeOutput, checkOutput, stdinFor, milestoneDone,
  projectProgress, isProjectComplete, statusLabel, hasCheckEvidence, invalidateChecks,
  staticChecksFor, checkIdsFor,
} from "../learning/projects-data.js";
import { validateGdscript, ENGINE_NOTICE } from "../learning/gdscript-static.js";
import { buildProjectZip, projectZipName } from "../learning/project-pack.js";
import { clearTutorContext, replaceTutorContext, buildGodotProjectTutorContext } from "../learning/tutor-context.js";
import { ALL_LESSON_BY_ID } from "../data/tracks.js";

const STORE_KEY = "code-companion.projects.v1";

function profileId() {
  try {
    const raw = localStorage.getItem("code-companion.lastAccount") || "";
    const clean = raw.replace(/[^a-zA-Z0-9_-]/g, "");
    if (clean) return clean;
  } catch { /* storage off */ }
  return "local";
}

function loadStore() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (parsed && typeof parsed === "object" && parsed.profiles && typeof parsed.profiles === "object") {
      return { version: 1, profiles: parsed.profiles };
    }
  } catch { /* corrupt or blocked: start fresh */ }
  return { version: 1, profiles: {} };
}

function saveStore(store) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

function nowIso() {
  return new Date().toISOString();
}

function formatDate(iso) {
  if (!iso) return "not yet";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "not yet";
  try {
    return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return String(iso).slice(0, 10);
  }
}

function firstErrorLine(error) {
  const lines = String(error || "").replace(/\r\n?/g, "\n").split("\n").map((line) => line.trim()).filter(Boolean);
  return lines.length ? lines[lines.length - 1].slice(0, 260) : "";
}

function hydrateRecord(project, raw) {
  const rawMilestones = raw && typeof raw.milestones === "object" && raw.milestones ? raw.milestones : {};
  const rawTests = raw && typeof raw.tests === "object" && raw.tests ? raw.tests : {};
  const record = {
    code: raw && typeof raw.code === "string" ? raw.code : project.starterCode,
    stdin: raw && typeof raw.stdin === "string" ? raw.stdin : "",
    godotError: raw && typeof raw.godotError === "string" ? raw.godotError : "",
    milestones: Object.fromEntries((project.milestones || []).map((m) => [m.id, rawMilestones[m.id] === true])),
    tests: Object.fromEntries(checkIdsFor(project).map((id) => [id, rawTests[id] === true])),
    lastEdited: raw && typeof raw.lastEdited === "string" ? raw.lastEdited : null,
    startedAt: raw && typeof raw.startedAt === "string" ? raw.startedAt : null,
    completedAt: raw && typeof raw.completedAt === "string" ? raw.completedAt : null,
    attempts: raw && Number.isFinite(raw.attempts) ? raw.attempts : 0,
    testedCode: raw && typeof raw.testedCode === "string" ? raw.testedCode : "",
    lintOk: raw ? raw.lintOk === true : false,
    completed: false,
  };
  record.completed = isProjectComplete(project, record);
  if (!record.completed) record.completedAt = null;
  return record;
}

export function render(root) {
  root.dataset.page = "projects";

  const ac = new AbortController();
  const store = loadStore();
  const pid = profileId();
  const records = new Map();
  let selectedId = null;
  let stageIndex = 0;
  let hintIndex = 0;
  let showExample = false;
  let editor = null;
  let unsubStatus = null;
  let alive = true;
  let running = false;
  let aborted = false;
  let runToken = 0;
  let saveTimer = null;
  let checkDetails = [];
  let lastOutput = null;
  let checkProgress = "";
  let lastStatic = null;

  function linkedLessonForProject(project) {
    const first = Array.isArray(project?.lessonIds) && project.lessonIds.length ? project.lessonIds[0] : "";
    return first ? ALL_LESSON_BY_ID.get(first) || null : null;
  }

  function staticFailureText(result, checks) {
    if (!result || result.ok) return "";
    const lines = [];
    for (const problem of result.problems || []) lines.push(String(problem));
    const passed = Array.isArray(result.passed) ? result.passed : [];
    for (const check of checks || []) {
      const row = passed.find((item) => item.id === check.id);
      if (row && row.ok) continue;
      const label = row?.label || check.label || check.id;
      const hint = row?.hint || check.hint || "pattern not found yet";
      lines.push(`${label}: ${hint}`);
    }
    return lines.join("\n");
  }

  function currentStaticResult(project, record) {
    return lastStatic && lastStatic.projectId === project.id && lastStatic.code === (record.code || "") ? lastStatic.result : null;
  }

  function projectTutorContext(project, record, result = null) {
    if (!project || project.runnable !== false) return null;
    const code = String(record?.code || "");
    const live = {};
    // Only send a saved script that differs from the starter, never an untouched
    // starter copy presented as the learner's own code.
    if (code.trim() && code !== project.starterCode) live.learnerCode = code;
    const pasted = String(record?.godotError || "").trim();
    const failure = staticFailureText(result, staticChecksFor(project));
    if (pasted) live.lastError = pasted;
    else if (failure) live.lastError = `Static check report (not Godot output):\n${failure}`;
    return buildGodotProjectTutorContext(project, linkedLessonForProject(project), live);
  }

  function pushProjectTutorContext(project, record, result = null) {
    const context = projectTutorContext(project, record, result);
    // Replace instead of merge so clearing the code or error box also clears the
    // old learnerCode/lastError from the tutor context.
    replaceTutorContext(context || {});
  }

  function profileForWrite() {
    if (!store.profiles[pid] || typeof store.profiles[pid] !== "object") store.profiles[pid] = { activeId: null, projects: {} };
    if (!store.profiles[pid].projects || typeof store.profiles[pid].projects !== "object") store.profiles[pid].projects = {};
    return store.profiles[pid];
  }

  function rawRecord(project) {
    const prof = store.profiles[pid];
    if (!prof || !prof.projects || typeof prof.projects !== "object") return null;
    return prof.projects[project.id] || null;
  }

  function loadRecord(project) {
    if (!records.has(project.id)) records.set(project.id, hydrateRecord(project, rawRecord(project)));
    return records.get(project.id);
  }

  function persist(project, record, { touch = false } = {}) {
    if (touch) {
      record.lastEdited = nowIso();
      if (!record.startedAt) record.startedAt = record.lastEdited;
    }
    record.completed = isProjectComplete(project, record);
    if (record.completed) {
      if (!record.completedAt) record.completedAt = nowIso();
    } else {
      record.completedAt = null;
    }
    const prof = profileForWrite();
    prof.projects[project.id] = { ...record };
    const saved = saveStore(store);
    if (!saved) setSaveLabel("Could not save — storage is full or off");
    return saved;
  }

  function setSaveLabel(text) {
    const el = root.querySelector("[data-proj-save]");
    if (el) el.innerHTML = `${icon(text.startsWith("Could not") ? "info" : "check")} ${esc(text)}`;
  }

  function currentProject() {
    return selectedId ? projectById(selectedId) : null;
  }

  function snapshot() {
    if (!editor) return;
    const project = currentProject();
    if (!project || project.runnable === false) return;
    const record = loadRecord(project);
    record.code = editor.getValue();
  }

  function destroyEditor() {
    if (editor) {
      try { editor.destroy(); } catch { /* already gone */ }
      editor = null;
    }
  }

  function setBusy(busy) {
    const runBtn = root.querySelector("#projRun");
    const checkBtn = root.querySelector("#projCheckBtn");
    const stopBtn = root.querySelector("#projStop");
    if (runBtn) runBtn.disabled = busy;
    if (checkBtn) checkBtn.disabled = busy;
    if (stopBtn) stopBtn.hidden = !busy;
    if (editor && typeof editor.setBusy === "function") editor.setBusy(busy);
  }

  function updateEngineUi(state, message) {
    const el = root.querySelector("[data-proj-engine]");
    if (!el) return;
    el.dataset.state = state === "error" ? "err" : (state === "running" || state === "loading") ? "busy" : state === "ready" ? "ready" : "idle";
    const label = state === "loading" ? "Starting the bundled Python engine…"
      : state === "running" ? "Running…"
        : state === "error" ? (message || "Python could not start")
          : state === "ready" ? "Python ready · runs locally"
            : "Python starts on first run";
    const text = el.querySelector("span");
    if (text) text.textContent = label;
  }

  function renderMilestones(project, record) {
    return (project.milestones || []).map((milestone) => {
      const auto = Array.isArray(milestone.tests) && milestone.tests.length > 0;
      const done = milestoneDone(project, milestone, record, record.tests);
      return `
        <label class="proj-ms${done ? " is-done" : ""}" data-ms-row="${esc(milestone.id)}">
          <input type="checkbox" data-milestone="${esc(milestone.id)}" ${done ? "checked" : ""} ${auto ? "disabled" : ""}>
          <span class="proj-ms-copy">
            <b>${esc(milestone.title)}</b>
            <small>${esc(milestone.detail)}</small>
          </span>
          <span class="proj-ms-tag">${auto ? (done ? `${icon("check")} Passed by tests` : "Checked by tests") : "Self-check"}</span>
        </label>`;
    }).join("");
  }

  function syncProgressUi() {
    const project = currentProject();
    if (!project) return;
    const record = loadRecord(project);
    const prog = projectProgress(project, record);
    root.querySelectorAll("[data-proj-bar]").forEach((el) => { el.style.width = `${prog.pct}%`; });
    root.querySelectorAll("[data-proj-pct]").forEach((el) => { el.textContent = `${prog.pct}%`; });
    root.querySelectorAll("[data-proj-status]").forEach((el) => {
      el.textContent = statusLabel(prog);
      el.dataset.state = prog.completed ? "done" : prog.started ? "progress" : "idle";
    });
    const ms = root.querySelector("#projMilestones");
    if (ms) ms.innerHTML = renderMilestones(project, record);
    const banner = root.querySelector("[data-proj-done-banner]");
    if (banner) banner.hidden = !record.completed;
    const summary = root.querySelector("[data-proj-progress-text]");
    if (summary) {
      const godotChecks = project.runnable === false ? staticChecksFor(project) : [];
      summary.textContent = project.runnable === false
        ? (godotChecks.length
          ? `${prog.testsPassed}/${prog.testsTotal} static checks · ${prog.milestonesDone}/${prog.milestonesTotal} milestones`
          : `${prog.milestonesDone}/${prog.milestonesTotal} checklist items`)
        : `${prog.testsPassed}/${prog.testsTotal} checks · ${prog.milestonesDone}/${prog.milestonesTotal} milestones`;
    }
  }

  function renderOutput(result) {
    const el = root.querySelector("#projConsole");
    const meta = root.querySelector("[data-proj-outmeta]");
    if (!el) return;
    if (!result) {
      el.innerHTML = `<div class="proj-out-placeholder">${icon("terminal")} Press Run to see what your program prints. Check my work runs the real tests and shows their output.</div>`;
      if (meta) meta.textContent = "";
      return;
    }
    const lines = [];
    let outLines = 0;
    let errLines = 0;
    if (result.stdout) {
      const rows = result.stdout.replace(/\r\n?/g, "\n").split("\n");
      if (rows[rows.length - 1] === "") rows.pop();
      outLines = rows.length;
      rows.forEach((line) => lines.push(`<div class="line">${esc(line) || "&nbsp;"}</div>`));
    }
    if (result.stderr) {
      const rows = result.stderr.replace(/\r\n?/g, "\n").split("\n").filter(Boolean);
      errLines += rows.length;
      rows.forEach((line) => lines.push(`<div class="line err">${esc(line)}</div>`));
    }
    if (result.error) {
      const rows = String(result.error).replace(/\r\n?/g, "\n").split("\n").filter(Boolean);
      errLines += rows.length;
      rows.forEach((line) => lines.push(`<div class="line err">${esc(line)}</div>`));
    }
    if (!lines.length) lines.push(`<div class="line muted">(no output — use print() to show a value)</div>`);
    el.innerHTML = lines.join("");
    el.scrollTop = el.scrollHeight;
    if (meta) {
      const parts = [`${outLines} ${outLines === 1 ? "line" : "lines"} out`];
      if (errLines) parts.push(`${errLines} ${errLines === 1 ? "line" : "lines"} err`);
      if (result.elapsed) parts.push(`${result.elapsed} ms`);
      parts.push(result.stopped ? "stopped by you" : result.timeout ? "timed out" : result.error ? "error" : "finished");
      meta.textContent = parts.join(" · ");
    }
  }

  function renderCheckPanel(note = "") {
    const host = root.querySelector("#projCheck");
    if (!host) return;
    const project = currentProject();
    if (!project || project.runnable === false) return;
    const record = loadRecord(project);
    if (running && checkProgress) {
      host.innerHTML = `<div class="proj-check-status" role="status"><span class="proj-spin" aria-hidden="true"></span>${esc(checkProgress)}</div>`;
      return;
    }
    if (!checkDetails.length) {
      const passedCount = project.tests.filter((t) => record.tests[t.id] === true).length;
      let html = "";
      if (note) html += `<div class="proj-check-note">${icon("info")} ${esc(note)}</div>`;
      if (passedCount && passedCount === project.tests.length) {
        html += `<div class="proj-check-summary is-ok">${icon("check")} <b>All ${project.tests.length} checks passed</b><span>on your last check of this code. Press Check my work to run them again.</span></div>`;
      } else if (passedCount) {
        html += `<div class="proj-check-summary">${icon("info")} <b>${passedCount} of ${project.tests.length} checks passed</b><span>on your last check of this code. Press Check my work to run them all again.</span></div>`;
      }
      html += `<ul class="proj-test-list">${project.tests.map((t) => {
        const passed = record.tests[t.id] === true;
        return `<li class="proj-test ${passed ? "is-pass" : ""}"><span class="proj-test-ico">${icon(passed ? "check" : "target")}</span><div class="proj-test-copy"><b>${esc(t.label)}</b><small>${passed ? "Passed on your last check." : "Not checked yet with your current code."}</small></div></li>`;
      }).join("")}</ul>`;
      host.innerHTML = html;
      return;
    }
    const total = project.tests.length;
    const passed = checkDetails.filter((d) => d.passed).length;
    const all = passed === total && checkDetails.length === total;
    let html = "";
    if (note) html += `<div class="proj-check-note">${icon("info")} ${esc(note)}</div>`;
    html += `<div class="proj-check-summary ${all ? "is-ok" : "is-bad"}" role="status">${icon(all ? "check" : "info")} <b>${passed} of ${total} checks passed</b><span>${all ? "Every test passed with your real output." : "Read the feedback, fix one thing, and press Check my work again."}</span></div>`;
    html += `<ul class="proj-test-list">${checkDetails.map((d) => `
      <li class="proj-test ${d.passed ? "is-pass" : "is-fail"}">
        <span class="proj-test-ico">${icon(d.passed ? "check" : "x")}</span>
        <div class="proj-test-copy">
          <b>${esc(d.label)}</b>
          ${d.passed
            ? `<small>Your output matched.</small>`
            : d.skippedTimeout
              ? `<small>Not run: an earlier test timed out. Fix the endless loop first.</small>`
              : d.stopped
                ? `<small>Stopped by you. Press Check my work to try again.</small>`
                : d.timeout
                  ? `<small>Your program ran for 8 seconds and was stopped. Check for an endless loop.</small>`
                  : `${d.error ? `<small class="proj-test-err">Error: ${esc(d.error)}</small>` : ""}
                     ${d.hint ? `<small class="proj-test-hint">${icon("bulb")} ${esc(d.hint)}</small>` : ""}
                     <details class="proj-test-out"><summary>See what your program printed</summary><pre>${esc(d.actual ? d.actual.slice(0, 600) : "(no output — the program stopped before printing anything)")}</pre></details>`}
        </div>
      </li>`).join("")}</ul>`;
    host.innerHTML = html;
  }

  function renderGodotCheck(project, record, note = "") {
    const host = root.querySelector("#projGodotCheck");
    if (!host) return;
    const checks = staticChecksFor(project);
    if (!checks.length) { host.innerHTML = ""; return; }
    const code = record.code || "";
    const currentResult = lastStatic && lastStatic.projectId === project.id && lastStatic.code === code ? lastStatic.result : null;
    const fresh = !record.testedCode || record.testedCode === code;
    const rows = currentResult
      ? currentResult.passed
      : checks.map((c) => ({ id: c.id, label: c.label, ok: fresh && record.lintOk === true && record.tests[c.id] === true, hint: c.hint || "" }));
    const passedCount = rows.filter((row) => row.ok).length;
    const problems = currentResult ? currentResult.problems : [];
    const engineNotice = currentResult ? currentResult.engineNotice : ENGINE_NOTICE;
    let html = "";
    if (note) html += `<div class="proj-check-note">${icon("info")} ${esc(note)}</div>`;
    if (currentResult) {
      const all = currentResult.ok;
      html += `<div class="proj-check-summary ${all ? "is-ok" : "is-bad"}" role="status">${icon(all ? "check" : "info")} <b>${passedCount} of ${rows.length} static checks passed</b><span>${all ? "Patterns match the task. This is still a static check — press F6 in Godot to test the real game." : "Read each hint, fix your script, paste it here and run the static check again."}</span></div>`;
    } else if (record.attempts > 0 || record.tests && Object.values(record.tests).some(Boolean)) {
      const all = fresh && record.lintOk === true && passedCount === rows.length;
      html += `<div class="proj-check-summary ${all ? "is-ok" : ""}" role="status">${icon(all ? "check" : "info")} <b>${passedCount} of ${rows.length} static checks passed on this code</b><span>${fresh ? "Press Run static check to check it again." : "Code changed since the last static check. Press Run static check."}</span></div>`;
    } else {
      html += `<div class="proj-check-summary">${icon("info")} <b>No static check yet</b><span>Paste your finished script above, then press Run static check.</span></div>`;
    }
    if (problems.length) {
      html += `<ul class="proj-test-list">${problems.map((problem) => `<li class="proj-test is-fail"><span class="proj-test-ico">${icon("x")}</span><div class="proj-test-copy"><b>Script structure</b><small>${esc(problem)}</small></div></li>`).join("")}</ul>`;
    }
    html += `<ul class="proj-test-list">${rows.map((row) => `
      <li class="proj-test ${row.ok ? "is-pass" : "is-fail"}">
        <span class="proj-test-ico">${icon(row.ok ? "check" : "x")}</span>
        <div class="proj-test-copy">
          <b>${esc(row.label)}</b>
          <small>${row.ok ? "Pattern found in your script." : esc(row.hint || "This pattern was not found yet.")}</small>
        </div>
      </li>`).join("")}</ul>`;
    html += `<div class="proj-notice" role="note"><span class="proj-notice-ico">${icon("info")}</span><div><b>Static check only</b><span>${esc(engineNotice)}</span></div></div>`;
    host.innerHTML = html;
  }

  function briefHtml(project) {
    const hintsShown = project.hints.slice(0, hintIndex);
    const allHints = hintIndex >= project.hints.length;
    const exampleLabel = project.runnable === false ? "example script" : "example solution";
    return `
      <section class="proj-block">
        <h2>What you are building</h2>
        <ul class="proj-outcomes">${project.youWillBuild.map((item) => `<li>${icon("check")} <span>${esc(item)}</span></li>`).join("")}</ul>
        <p class="proj-why">${esc(project.why)}</p>
      </section>
      <section class="proj-block">
        <h2>Before you start</h2>
        <ul class="proj-prereq">${project.prerequisites.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>
      </section>
      <section class="proj-block proj-brief-grid">
        <div><h3>How to test it</h3><p>${esc(project.howToTest)}</p></div>
        <div><h3>Success looks like</h3><p>${esc(project.success)}</p></div>
      </section>
      <section class="proj-block proj-stages">
        <div class="proj-tabs" role="tablist" aria-label="Project stages">
          ${project.stages.map((s, index) => `<button class="proj-tab${index === stageIndex ? " on" : ""}" type="button" role="tab" id="projStageTab${index}" aria-selected="${index === stageIndex}" aria-controls="projStageBody" data-action="stage" data-index="${index}">${esc(s.title)}</button>`).join("")}
        </div>
        <div class="proj-stage-body" id="projStageBody" role="tabpanel" aria-labelledby="projStageTab${stageIndex}">
          <p class="proj-stage-sum">${esc(project.stages[stageIndex].summary)}</p>
          <ol class="proj-steps">${project.stages[stageIndex].steps.map((step) => `<li>${esc(step)}</li>`).join("")}</ol>
          ${project.stages[stageIndex].kind === "observe" ? `
            <div class="proj-example">
              <div class="proj-panel-head"><b>${icon("book")} ${esc(exampleLabel)}</b><button class="btn ghost sm" type="button" data-action="copy-example">${icon("copy")} Copy</button></div>
              <pre class="proj-code"><code>${esc(project.exampleCode)}</code></pre>
            </div>` : ""}
        </div>
      </section>
      <section class="proj-block">
        <div class="proj-help-row">
          <button class="btn ghost sm" type="button" data-action="hint" ${allHints ? "disabled" : ""}>${icon("bulb")} ${allHints ? "All hints shown" : hintIndex === 0 ? "Show a hint" : `Show hint ${hintIndex + 1} of ${project.hints.length}`}</button>
          <button class="btn ghost sm" type="button" data-action="example">${icon("book")} ${showExample ? `Hide ${exampleLabel}` : `Show ${exampleLabel}`}</button>
        </div>
        ${hintsShown.length ? `<ol class="proj-hints">${hintsShown.map((h) => `<li>${esc(h)}</li>`).join("")}</ol>` : ""}
        ${showExample ? `
          <div class="proj-example">
            <p class="proj-example-note">${icon("info")} One way to solve it. Your program can be different — the checks look at what your code does, not how it is written.</p>
            <pre class="proj-code"><code>${esc(project.exampleCode)}</code></pre>
            <button class="btn ghost sm" type="button" data-action="copy-example">${icon("copy")} Copy ${esc(exampleLabel)}</button>
          </div>` : ""}
      </section>`;
  }

  function pythonWorkHtml(project, record) {
    return `
      <header class="proj-work-head">
        <div class="proj-work-id">
          <span class="studio-tab">${icon("file")} main.py</span>
          <span class="proj-work-tag">${icon("lock")} Runs locally</span>
        </div>
        <div class="proj-work-tools">
          <span class="proj-engine" data-proj-engine data-state="idle">${icon("code")}<span>Python starts on first run</span></span>
          <button class="btn sm ghost" type="button" data-action="stop" id="projStop" hidden>${icon("stop")} Stop</button>
          <button class="btn sm secondary" type="button" data-action="run" id="projRun" aria-keyshortcuts="Control+Enter">${icon("play")} Run</button>
          <button class="btn sm primary" type="button" data-action="check" id="projCheckBtn">${icon("target")} Check my work</button>
        </div>
      </header>
      <div class="proj-editor-host" id="projEditor"></div>
      <div class="proj-editor-foot">
        <span data-proj-save>${icon("check")} Saved on this device</span>
        <span class="spacer"></span>
        <button class="link-btn" type="button" data-action="reset">${icon("refresh")} Reset project</button>
      </div>
      <label class="proj-stdin-label" for="projStdin">
        <b>Input for your own runs</b>
        <small>One value per line. Check my work supplies its own test inputs.</small>
      </label>
      <textarea class="proj-stdin" id="projStdin" spellcheck="false" placeholder="One value per line">${esc(record.stdin)}</textarea>
      <div class="proj-panel">
        <div class="proj-panel-head"><b>${icon("terminal")} Output</b><span class="tiny" data-proj-outmeta></span></div>
        <div class="proj-console" id="projConsole" aria-live="polite"></div>
      </div>
      <div class="proj-panel">
        <div class="proj-panel-head"><b>${icon("target")} Checks</b><span class="tiny">${project.tests.length} real test ${project.tests.length === 1 ? "case" : "cases"} · runs your code</span></div>
        <div id="projCheck"></div>
      </div>`;
  }

  function godotWorkHtml(project, record) {
    const checks = staticChecksFor(project);
    const files = Array.isArray(project.files) ? project.files : [];
    const hasFiles = files.length > 0;
    return `
      <div class="proj-notice" role="note">
        <span class="proj-notice-ico">${icon("info")}</span>
        <div>
          <b>Godot runs on your PC, not in this workspace.</b>
          <span>${hasFiles ? "Download the real Godot 4.5 project files, open project.godot in Godot on your PC and press F6 to run it." : "This workspace cannot execute Godot. Build the scene in Godot 4 on your PC and run it with F6."}${checks.length ? " The static check below reads your text patterns only; it does not run GDScript." : " Tick each self-check milestone when you confirm it works."}</span>
        </div>
      </div>
      ${hasFiles ? `
      <div class="proj-panel">
        <div class="proj-panel-head">
          <b>${icon("folder")} Project files</b>
          <span class="tiny">${files.length} real ${files.length === 1 ? "file" : "files"} · Godot 4.5</span>
          <button class="btn sm secondary" type="button" data-action="download-pack">${icon("download")} Download project pack (.zip)</button>
        </div>
        <p class="proj-example-note">${icon("info")} Unzip the pack and open <code>project.godot</code> in Godot 4.5. Every scene and script is a real file, not a picture of one.${project.learnerFile ? ` Your task is in <code>${esc(project.learnerFile)}</code>.` : ""}</p>
        <div class="proj-godot-files">
          ${files.map((file, index) => `
            <details class="proj-file" ${index === 0 ? "open" : ""}>
              <summary>${esc(file.path)}</summary>
              <div class="proj-panel-head"><span class="tiny">${esc(file.path)}</span><button class="btn ghost sm" type="button" data-action="copy-file" data-file="${esc(file.path)}">${icon("copy")} Copy file</button></div>
              <pre class="proj-code"><code>${esc(file.content)}</code></pre>
            </details>`).join("")}
        </div>
      </div>` : ""}
      <label class="proj-stdin-label" for="projGodotCode">
        <b>Your saved script copy${project.learnerFile ? ` — ${esc(project.learnerFile)}` : ""}</b>
        <small>Saved on this device and shown in your portfolio. Write the real script inside Godot — this box keeps${checks.length ? " the copy checked below." : " a copy."}</small>
      </label>
      <textarea class="proj-code-edit" id="projGodotCode" spellcheck="false" aria-label="Your saved GDScript copy">${esc(record.code)}</textarea>
      <label class="proj-stdin-label" for="projGodotError">
        <b>Error message from Godot (optional)</b>
        <small>Paste the last red error line from Godot here. The AI tutor reads your saved script copy and this error. It stays on this device.</small>
      </label>
      <textarea class="proj-stdin" id="projGodotError" rows="2" spellcheck="false" placeholder="For example: res://player.gd:5 - Parse Error: Expected end of statement">${esc(record.godotError || "")}</textarea>
      <div class="proj-editor-foot">
        <span data-proj-save>${icon("check")} Saved on this device</span>
        <span class="spacer"></span>
        <button class="link-btn" type="button" data-action="reset">${icon("refresh")} Reset project</button>
      </div>
      ${checks.length ? `
      <div class="proj-panel">
        <div class="proj-panel-head">
          <b>${icon("target")} Static checks</b>
          <span class="tiny">${checks.length} pattern ${checks.length === 1 ? "check" : "checks"} · not Godot execution</span>
          <button class="btn sm primary" type="button" data-action="static-check" id="projGodotCheckBtn">${icon("target")} Run static check</button>
        </div>
        <div id="projGodotCheck"></div>
      </div>` : ""}
      <div class="proj-panel">
        <div class="proj-panel-head"><b>${icon("target")} Build steps</b><span class="tiny">Godot 4 · 2D scene</span></div>
        <ol class="proj-godot-steps">${project.stages[1].steps.map((step) => `<li>${esc(step)}</li>`).join("")}</ol>
      </div>`;
  }

  function paintWorkspace() {
    const project = currentProject();
    if (!project) {
      paintList();
      return;
    }
    snapshot();
    const y = window.scrollY;
    destroyEditor();
    const record = loadRecord(project);
    const prog = projectProgress(project, record);
    const isGodot = project.runnable === false;
    root.innerHTML = `
      <div class="proj27 proj-workspace" data-project="${esc(project.id)}">
        <div class="proj-topbar">
          <button class="btn ghost sm" type="button" data-action="back">${icon("arrow-left")} All projects</button>
          <span class="proj-crumb">${esc(project.subject)} · ${esc(project.level)} · ${project.minutes} min</span>
        </div>
        <header class="proj-head">
          <div class="proj-head-main">
            <span class="eyebrow">${icon(isGodot ? "cube" : "rocket")} ${isGodot ? `Godot project${project.ladder ? ` · P${project.ladder}` : ""}` : "Python project"}</span>
            <h1>${esc(project.title)}</h1>
            <p class="page-sub">${esc(project.summary)}</p>
            <div class="proj-chips">${project.skills.map((skill) => `<span class="proj-chip">${esc(skill)}</span>`).join("")}</div>
          </div>
          <div class="proj-head-progress" aria-label="Project progress">
            <div class="proj-progress-top">
              <span class="proj-status" data-proj-status data-state="${prog.completed ? "done" : prog.started ? "progress" : "idle"}">${esc(statusLabel(prog))}</span>
              <b data-proj-pct>${prog.pct}%</b>
            </div>
            <div class="proj-bar"><span data-proj-bar style="width:${prog.pct}%"></span></div>
            <small data-proj-progress-text></small>
          </div>
        </header>
        <div class="proj-complete" data-proj-done-banner ${record.completed ? "" : "hidden"}>
          <span class="proj-complete-ico">${icon("check")}</span>
          <div>
            <b>${isGodot ? (staticChecksFor(project).length ? "Static checks and checklist complete — saved to your portfolio." : "Checklist complete — saved to your portfolio.") : "Project complete — saved to your portfolio."}</b>
            <small>${isGodot ? (staticChecksFor(project).length ? "Every static pattern check passed for this code, and you confirmed the Godot steps on your PC." : "You confirmed every step of the Godot build on your PC.") : "Every real test passed for your current code and every milestone is done."}</small>
          </div>
          <button class="btn secondary sm" type="button" data-action="back">View portfolio</button>
        </div>
        <div class="proj-layout">
          <aside class="proj-brief" aria-label="Project brief">
            ${briefHtml(project)}
            <section class="proj-block">
              <div class="proj-panel-head"><b>${icon("target")} Milestones</b><span class="tiny">${prog.milestonesDone}/${prog.milestonesTotal} done</span></div>
              <div id="projMilestones">${renderMilestones(project, record)}</div>
            </section>
          </aside>
          <section class="proj-work" aria-label="Project workspace">
            ${isGodot ? godotWorkHtml(project, record) : pythonWorkHtml(project, record)}
          </section>
        </div>
      </div>`;
    if (!isGodot) {
      const host = root.querySelector("#projEditor");
      if (host) {
        editor = createEditor(host, {
          value: record.code,
          fileName: "main.py",
          label: "Project code editor",
          bare: true,
          onChange: (value) => onCodeChange(project, record, value),
          onRun: () => { runProgram(); },
        });
      }
    }
    renderOutput(lastOutput);
    renderCheckPanel();
    if (isGodot) renderGodotCheck(project, record);
    pushProjectTutorContext(project, record, currentStaticResult(project, record));
    syncProgressUi();
    updateEngineUi(runner.state, runner.lastError);
    window.scrollTo(0, y);
  }

  function portfolioHtml(entries) {
    const done = entries.filter((entry) => entry.prog.completed);
    if (!done.length) {
      return `<div class="proj-portfolio-empty">${icon("folder")} <div><b>No finished projects yet.</b><span>When you pass every check and finish the milestones, the project and your saved code appear here. Only your real work is listed.</span></div></div>`;
    }
    return done.map(({ p, rec }) => `
      <article class="proj-portfolio-card">
        <header>
          <div>
            <span class="proj-chip">${esc(p.subject)}</span>
            <h3>${esc(p.title)}</h3>
          </div>
          <button class="btn secondary sm" type="button" data-action="open" data-id="${esc(p.id)}">Open project</button>
        </header>
        <p>${esc(p.summary)}</p>
        <div class="proj-portfolio-meta">
          <span>${icon("check")} Completed ${esc(formatDate(rec.completedAt))}</span>
          <span>${icon("clock")} Last edited ${esc(formatDate(rec.lastEdited))}</span>
          <span>${icon("layers")} ${p.skills.slice(0, 4).map(esc).join(" · ")}</span>
        </div>
        <details class="proj-portfolio-code">
          <summary>View saved work</summary>
          <pre class="proj-code"><code>${esc(rec.code)}</code></pre>
        </details>
      </article>`).join("");
  }

  function paintList() {
    selectedId = null;
    clearTutorContext();
    destroyEditor();
    checkDetails = [];
    lastOutput = null;
    const entries = PROJECTS.map((p) => {
      const rec = loadRecord(p);
      return { p, rec, prog: projectProgress(p, rec) };
    });
    const doneCount = entries.filter((entry) => entry.prog.completed).length;
    const pyCount = PROJECTS.filter((p) => p.runnable !== false).length;
    const godotCount = PROJECTS.length - pyCount;

    const card = ({ p, prog, rec }) => `
      <button class="proj-card" type="button" data-action="open" data-id="${esc(p.id)}">
        <span class="proj-card-top">
          <span class="proj-kind${p.runnable === false ? " is-godot" : ""}">${icon(p.runnable === false ? "cube" : "code")} ${esc(p.subject)}</span>
          <span class="proj-meta">${p.ladder ? `P${p.ladder} · ` : ""}${esc(p.level)} · ${p.minutes} min</span>
        </span>
        <b class="proj-card-title">${esc(p.title)}</b>
        <span class="proj-card-sum">${esc(p.summary)}</span>
        <span class="proj-card-skills">${p.skills.slice(0, 4).map((skill) => `<span class="proj-chip">${esc(skill)}</span>`).join("")}</span>
        <span class="proj-card-foot">
          <span class="proj-bar"><span style="width:${prog.pct}%"></span></span>
          <span class="proj-card-status${prog.completed ? " is-done" : prog.started ? " is-progress" : ""}">
            ${prog.completed ? `${icon("check")} Completed${rec.completedAt ? ` · ${esc(formatDate(rec.completedAt))}` : ""}` : prog.started ? `${prog.pct}% · In progress` : "Not started"}
          </span>
        </span>
      </button>`;

    root.innerHTML = `
      <div class="proj27 proj-home">
        <div class="page-head studio-head">
          <div>
            <div class="eyebrow">${icon("rocket")} Learning · Projects</div>
            <h1>Build something real.</h1>
            <p class="page-sub">Turn lessons into real programs and games. Python projects run in this app. Godot projects give you real Godot 4.5 project files, a downloadable pack and honest static checks.</p>
          </div>
          <div class="page-actions">
            <span class="proj-pill">${icon("lock")} Runs locally</span>
            <span class="proj-pill">${icon("check")} ${doneCount} of ${PROJECTS.length} completed</span>
          </div>
        </div>

        <section class="proj-steps-strip" aria-label="How projects work">
          <div><b>1. Observe</b><span>Read a working example and spot how it works.</span></div>
          <div><b>2. Guided build</b><span>Follow the steps with a checklist.</span></div>
          <div><b>3. Complete the code</b><span>Fill the TODOs in the starter.</span></div>
          <div><b>4. Build it on your own</b><span>Write it again from memory and run the checks.</span></div>
          <div><b>5. Make it yours</b><span>Extend it with your own ideas.</span></div>
        </section>

        <section class="proj-section" aria-labelledby="projPythonTitle">
          <div class="proj-section-head">
            <div><h2 id="projPythonTitle">Python projects</h2><p>${pyCount} projects that run real Python in your browser. Every check runs your code with real input and compares the real output.</p></div>
          </div>
          <div class="proj-grid">${entries.filter((entry) => entry.p.runnable !== false).map(card).join("")}</div>
        </section>

        ${godotCount ? `
        <section class="proj-section" aria-labelledby="projGodotTitle">
          <div class="proj-section-head">
            <div><h2 id="projGodotTitle">Godot project ladder — P1 to P10</h2><p>Ten guided projects from first scene to independent game. Each pack holds real Godot 4.5 files you open on your PC. Static checks read your script patterns only; Godot itself runs on your PC with F6.</p></div>
          </div>
          <div class="proj-grid">${entries.filter((entry) => entry.p.runnable === false).sort((a, b) => (a.p.ladder || 99) - (b.p.ladder || 99)).map(card).join("")}</div>
        </section>` : ""}

        <section class="proj-section" aria-labelledby="projPortfolioTitle" id="portfolio">
          <div class="proj-section-head">
            <div><h2 id="projPortfolioTitle">${icon("folder")} Portfolio</h2><p>Your completed projects and saved code from this device. Nothing here is invented — it lists only work you finished.</p></div>
          </div>
          <div class="proj-portfolio">${portfolioHtml(entries)}</div>
        </section>
      </div>`;
  }

  function openProject(id) {
    const project = projectById(id);
    if (!project) return;
    selectedId = project.id;
    stageIndex = 0;
    hintIndex = 0;
    showExample = false;
    lastOutput = null;
    checkDetails = [];
    checkProgress = "";
    lastStatic = null;
    aborted = false;
    runToken += 1;
    const prof = profileForWrite();
    prof.activeId = project.id;
    saveStore(store);
    paintWorkspace();
    window.scrollTo(0, 0);
  }

  function saveNow(showToast = false) {
    clearTimeout(saveTimer);
    const project = currentProject();
    if (!project) return;
    const record = loadRecord(project);
    if (editor && project.runnable !== false) record.code = editor.getValue();
    const ok = persist(project, record);
    setSaveLabel(ok ? "Saved on this device" : "Could not save — storage is full or off");
    if (showToast) toast(ok ? "Saved on this device." : "Could not save. Storage is full or off.", { kind: ok ? "ok" : "warn" });
  }

  function saveDebounced(project, record) {
    setSaveLabel("Saving…");
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (!alive) return;
      if (editor && project.runnable !== false && project.id === selectedId) record.code = editor.getValue();
      const ok = persist(project, record, { touch: true });
      setSaveLabel(ok ? "Saved on this device" : "Could not save — storage is full or off");
    }, 450);
  }

  function onCodeChange(project, record, value) {
    record.code = value;
    record.lastEdited = nowIso();
    if (!record.startedAt) record.startedAt = record.lastEdited;
    const hadEvidence = hasCheckEvidence(record) || checkDetails.length > 0;
    if (hadEvidence) {
      Object.assign(record, invalidateChecks(record));
      checkDetails = [];
      renderCheckPanel("Code changed — press Check my work to test the new version.");
      syncProgressUi();
    }
    saveDebounced(project, record);
  }

  function renderOutputPending(label) {
    const el = root.querySelector("#projConsole");
    const meta = root.querySelector("[data-proj-outmeta]");
    if (el) el.innerHTML = `<div class="proj-out-running" role="status"><span class="proj-spin" aria-hidden="true"></span>${esc(label)}</div>`;
    if (meta) meta.textContent = "";
  }

  function stopRun() {
    if (!running) return;
    aborted = true;
    try { runner.stop(); } catch { /* runner already idle */ }
  }

  async function runProgram() {
    if (!editor || running) return;
    const project = currentProject();
    if (!project || project.runnable === false) return;
    const record = loadRecord(project);
    const code = editor.getValue();
    if (!code.trim()) {
      toast("Write some code first — even one print().", { kind: "warn" });
      editor.focus();
      return;
    }
    const stdinEl = root.querySelector("#projStdin");
    let stdinValue = stdinEl ? stdinEl.value : record.stdin;
    const calls = analyzeInputCalls(code);
    if (calls && calls.count > 0 && !stdinValue.trim()) {
      const { fields } = inputFields(code, inputLines(stdinValue), calls.count);
      const values = await inputDialog({
        title: "Input needed",
        intro: calls.count > 1
          ? `This program calls input() ${calls.count} times. Give one value for each prompt.`
          : "This program calls input(). Give one value for its prompt.",
        fields,
        confirm: "Run with input",
      });
      if (values === null || !alive) {
        toast("Run cancelled. Press Run again to enter values.", { kind: "warn" });
        return;
      }
      stdinValue = joinInputLines(values);
      record.stdin = stdinValue;
      if (stdinEl) stdinEl.value = stdinValue;
      persist(project, record, { touch: true });
    }
    running = true;
    aborted = false;
    const token = (runToken += 1);
    setBusy(true);
    renderOutputPending("Running Python…");
    record.code = code;
    record.attempts += 1;
    persist(project, record, { touch: true });
    let result = null;
    try {
      result = await runner.run({ code, stdin: stdinValue, timeout: 15000 });
    } catch (error) {
      result = { stdout: "", stderr: "", error: String(error?.message || error), elapsed: 0, timeout: false };
    }
    if (!alive || token !== runToken) return;
    running = false;
    setBusy(false);
    lastOutput = result;
    renderOutput(result);
    if (result.stopped) toast("Run stopped. Press Run when you are ready.", { kind: "warn" });
    else if (result.timeout) toast("Stopped after 15 seconds — check for an endless loop.", { kind: "warn" });
    else if (result.error && /EOFError/.test(result.error)) toast("Your program asked for more input. Add one value per line in the Input box and run again.", { kind: "warn" });
  }

  async function checkWork() {
    if (!editor || running) return;
    const project = currentProject();
    if (!project || project.runnable === false) return;
    const record = loadRecord(project);
    const code = editor.getValue();
    if (!code.trim()) {
      toast("Write some code before checking.", { kind: "warn" });
      editor.focus();
      return;
    }
    running = true;
    aborted = false;
    const token = (runToken += 1);
    setBusy(true);
    checkDetails = [];
    lastOutput = null;
    renderOutput(null);
    const details = [];
    const results = {};
    let timedOut = false;
    for (let index = 0; index < project.tests.length; index += 1) {
      if (!alive || token !== runToken) return;
      const test = project.tests[index];
      if (aborted) break;
      if (timedOut) {
        details.push({ id: test.id, label: test.label, passed: false, skippedTimeout: true, actual: "", error: "", timeout: false, stopped: false, hint: test.hint });
        continue;
      }
      checkProgress = `Checking ${index + 1} of ${project.tests.length}: ${test.label}…`;
      renderCheckPanel();
      let res = null;
      try {
        res = await runner.run({ code, stdin: stdinFor(test.inputs), timeout: 8000 });
      } catch (error) {
        res = { stdout: "", stderr: "", error: String(error?.message || error), elapsed: 0, timeout: false };
      }
      if (!alive || token !== runToken) return;
      const stopped = Boolean(res.stopped) || aborted;
      const timeout = Boolean(res.timeout);
      const ok = !stopped && !timeout && !res.error && checkOutput(res.stdout, test.expect);
      if (timeout) timedOut = true;
      details.push({
        id: test.id, label: test.label, passed: ok, stopped, timeout,
        skippedTimeout: false, actual: normalizeOutput(res.stdout), error: firstErrorLine(res.error), hint: test.hint,
      });
      if (ok) results[test.id] = true;
      if (stopped) break;
    }
    checkProgress = "";
    if (!alive || token !== runToken) return;
    running = false;
    setBusy(false);
    checkDetails = details;
    const currentCode = editor ? editor.getValue() : code;
    if (currentCode !== code) {
      Object.assign(record, invalidateChecks(record));
      persist(project, record);
      renderCheckPanel("Code changed while the check was running — press Check my work again.");
      syncProgressUi();
      return;
    }
    const wasCompleted = record.completed;
    record.code = code;
    record.tests = results;
    record.testedCode = code;
    record.attempts += 1;
    record.lastEdited = nowIso();
    if (!record.startedAt) record.startedAt = record.lastEdited;
    persist(project, record);
    renderCheckPanel();
    syncProgressUi();
    const passedCount = details.filter((d) => d.passed).length;
    if (record.completed && !wasCompleted) toast("Project complete — saved to your portfolio.", { kind: "ok" });
    else if (record.completed) toast("Every check passed. Project complete.", { kind: "ok" });
    else if (aborted) toast("Check stopped. Press Check my work to run it again.", { kind: "warn" });
    else toast(`${passedCount} of ${project.tests.length} checks passed — read the feedback and try again.`, { kind: passedCount ? "ok" : "warn" });
  }

  function onMilestoneToggle(id, checked) {
    const project = currentProject();
    if (!project) return;
    const milestone = project.milestones.find((m) => m.id === id);
    if (!milestone || (Array.isArray(milestone.tests) && milestone.tests.length)) return;
    const record = loadRecord(project);
    const wasCompleted = record.completed;
    record.milestones[id] = checked;
    if (checked) {
      record.lastEdited = nowIso();
      if (!record.startedAt) record.startedAt = record.lastEdited;
    }
    persist(project, record);
    syncProgressUi();
    if (record.completed && !wasCompleted) {
      toast(project.runnable === false ? "Checklist complete — saved to your portfolio." : "All milestones done — project added to your portfolio.", { kind: "ok" });
    }
  }

  async function resetProject() {
    const project = currentProject();
    if (!project) return;
    const ok = await confirmDialog({
      title: `Reset "${project.title}"?`,
      body: "This replaces your code and checklist with the starter again and removes your saved checks for this project.",
      confirm: "Reset project",
      danger: true,
    });
    if (!ok || !alive) return;
    const record = loadRecord(project);
    record.code = project.starterCode;
    record.stdin = "";
    record.godotError = "";
    record.milestones = {};
    record.tests = {};
    record.completed = false;
    record.completedAt = null;
    record.testedCode = "";
    record.startedAt = null;
    record.lastEdited = null;
    checkDetails = [];
    lastOutput = null;
    lastStatic = null;
    runToken += 1;
    running = false;
    persist(project, record);
    paintWorkspace();
    toast("Project reset to the starter.");
  }

  async function copyExample() {
    const project = currentProject();
    if (!project) return;
    const ok = await copyText(project.exampleCode);
    toast(ok ? "Example copied." : "Could not copy the example.", { kind: ok ? "ok" : "warn" });
  }

  async function copyProjectFile(project, path) {
    const file = (project.files || []).find((item) => item.path === path);
    if (!file) return;
    const ok = await copyText(file.content);
    toast(ok ? `${path} copied.` : "Could not copy the file.", { kind: ok ? "ok" : "warn" });
  }

  function downloadProjectPack(project) {
    if (!project || !Array.isArray(project.files) || !project.files.length) {
      toast("This project has no downloadable files yet.", { kind: "warn" });
      return;
    }
    try {
      if (typeof Blob === "undefined" || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
        toast("Download is not available here. Copy each file from the Project files panel instead.", { kind: "warn" });
        return;
      }
      const bytes = buildProjectZip(project.files);
      const blob = new Blob([bytes], { type: "application/zip" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = projectZipName(project);
      link.style.display = "none";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast(`Project pack ready: ${projectZipName(project)}`, { kind: "ok" });
    } catch (error) {
      toast("Could not build the zip. Copy each file from the Project files panel instead.", { kind: "warn" });
    }
  }

  function runStaticCheck() {
    const project = currentProject();
    if (!project || project.runnable !== false) return;
    const checks = staticChecksFor(project);
    if (!checks.length) return;
    const record = loadRecord(project);
    const codeEl = root.querySelector("#projGodotCode");
    if (codeEl) record.code = codeEl.value;
    const code = record.code || "";
    const result = validateGdscript(code, checks);
    const wasCompleted = record.completed;
    lastStatic = { projectId: project.id, code, result };
    record.tests = Object.fromEntries(checks.map((check) => {
      const row = result.passed.find((item) => item.id === check.id);
      return [check.id, Boolean(row && row.ok)];
    }));
    record.lintOk = result.ok;
    record.testedCode = code;
    record.attempts = (record.attempts || 0) + 1;
    record.lastEdited = nowIso();
    if (!record.startedAt) record.startedAt = record.lastEdited;
    persist(project, record);
    setSaveLabel("Saved on this device");
    renderGodotCheck(project, record);
    pushProjectTutorContext(project, record, result);
    syncProgressUi();
    if (record.completed && !wasCompleted) {
      toast("Static checks and checklist complete — saved to your portfolio.", { kind: "ok" });
    } else if (result.ok) {
      toast(`All ${result.total} static checks passed. Now confirm the real game in Godot with F6.`, { kind: "ok" });
    } else if (result.problems.length) {
      toast("Fix the script structure problems, then run the static check again.", { kind: "warn" });
    } else {
      toast(`${result.passedCount} of ${result.total} static checks passed — read the hints and try again.`, { kind: "warn" });
    }
  }

  function onRootClick(event) {
    const button = event.target.closest("[data-action]");
    if (!button || !root.contains(button)) return;
    const action = button.dataset.action;
    if (action === "open") openProject(button.dataset.id);
    else if (action === "back") { saveNow(); selectedId = null; paintList(); window.scrollTo(0, 0); }
    else if (action === "stage") { snapshot(); stageIndex = Number(button.dataset.index) || 0; paintWorkspace(); }
    else if (action === "hint") { snapshot(); hintIndex = Math.min(hintIndex + 1, (currentProject()?.hints.length || 0)); paintWorkspace(); }
    else if (action === "example") { snapshot(); showExample = !showExample; paintWorkspace(); }
    else if (action === "run") runProgram();
    else if (action === "check") checkWork();
    else if (action === "stop") stopRun();
    else if (action === "reset") resetProject();
    else if (action === "copy-example") copyExample();
    else if (action === "static-check") runStaticCheck();
    else if (action === "download-pack") downloadProjectPack(currentProject());
    else if (action === "copy-file") copyProjectFile(currentProject(), button.dataset.file || "");
  }

  function onRootChange(event) {
    const target = event.target;
    if (target instanceof HTMLElement && target.matches("[data-milestone]")) {
      onMilestoneToggle(target.dataset.milestone, target.checked);
    }
  }

  function onRootInput(event) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const project = currentProject();
    if (!project) return;
    const record = loadRecord(project);
    if (target.id === "projStdin") {
      record.stdin = target.value;
      saveDebounced(project, record);
    } else if (target.id === "projGodotCode") {
      record.code = target.value;
      record.lastEdited = nowIso();
      if (!record.startedAt) record.startedAt = record.lastEdited;
      const hadEvidence = hasCheckEvidence(record) || record.lintOk === true || (record.testedCode && record.testedCode !== record.code);
      if (hadEvidence) {
        Object.assign(record, invalidateChecks(record));
        lastStatic = null;
        renderGodotCheck(project, record, "Code changed — press Run static check to check the new version.");
        syncProgressUi();
      }
      pushProjectTutorContext(project, record, null);
      saveDebounced(project, record);
    } else if (target.id === "projGodotError") {
      record.godotError = target.value;
      pushProjectTutorContext(project, record, currentStaticResult(project, record));
      saveDebounced(project, record);
    }
  }

  function onPageHide() {
    if (!alive) return;
    const project = currentProject();
    if (!project) return;
    const record = loadRecord(project);
    if (editor && project.runnable !== false) record.code = editor.getValue();
    persist(project, record, { touch: true });
  }

  root.addEventListener("click", onRootClick, { signal: ac.signal });
  root.addEventListener("change", onRootChange, { signal: ac.signal });
  root.addEventListener("input", onRootInput, { signal: ac.signal });
  window.addEventListener("pagehide", onPageHide, { signal: ac.signal });

  unsubStatus = runner.onStatus((state, message) => {
    if (alive) updateEngineUi(state, message);
  });

  paintList();

  return () => {
    alive = false;
    ac.abort();
    clearTimeout(saveTimer);
    const project = currentProject();
    if (project) {
      const record = loadRecord(project);
      if (editor && project.runnable !== false) record.code = editor.getValue();
      persist(project, record, { touch: true });
    }
    runToken += 1;
    if (running) {
      try { runner.stop(); } catch { /* already idle */ }
    }
    running = false;
    destroyEditor();
    if (unsubStatus) { unsubStatus(); unsubStatus = null; }
    clearTutorContext();
    delete root.dataset.page;
  };
}
