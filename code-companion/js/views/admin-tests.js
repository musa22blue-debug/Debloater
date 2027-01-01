// Code Companion — Admin → Tests: piracy detection tests.
// Each test runs a simulated pirated build against the app's own pure detectors, using
// only in-memory copies: no file, licence, account or vault on this PC is changed.
// When a detector catches a test, the case is saved on this PC, an audit entry is
// written (desktop shell), and the hidden detection page opens for that case.
import { invoke } from "../cc/bridge.js";
import { getSession } from "../cc/auth.js";
import { verifyDevice } from "../cc/startup-core.js";
import {
  PIRACY_SCENARIOS, clearPiracyCases, createPiracyCase, readPiracyCases, runPiracyScenario, savePiracyCase,
} from "../cc/piracy-core.js";
import { copyText, esc, icon, toast } from "../util.js";

const STATUS_TEXT = { idle: "Not run", running: "Running…", caught: "Caught", missed: "Not caught" };
const EMPTY_CASES = `<div class="ad-empty">${icon("shield")}<b>No cases yet</b><p>Run a test above. A caught test writes a case file and opens the detection page.</p></div>`;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function when(iso) {
  const date = new Date(iso || "");
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function ago(iso) {
  const date = new Date(iso || "");
  if (Number.isNaN(date.getTime())) return "";
  const sec = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));
  if (sec < 60) return "just now";
  if (sec < 3600) return `${Math.floor(sec / 60)} min ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)} h ago`;
  return `${Math.floor(sec / 86400)} d ago`;
}

function flagPill(severity) {
  return severity === "flag"
    ? `<span class="pill">Logged flag</span>`
    : `<span class="pill warn">Blocks Refine AI</span>`;
}

function rowHtml(scenario) {
  return `<article class="pt-row" data-piracy-scenario="${esc(scenario.id)}" data-status="idle">
        <span class="pt-row-ico" aria-hidden="true">${icon("bug")}</span>
        <div class="pt-row-main">
          <div class="pt-row-title"><b>${esc(scenario.label)}</b><span class="pill plain">${esc(scenario.detector)}</span>${flagPill(scenario.severity)}</div>
          <small class="pt-row-summary">${esc(scenario.summary)}</small>
          <small class="pt-row-detail" data-piracy-detail hidden></small>
        </div>
        <span class="pt-row-status" data-piracy-status>Not run</span>
        <button class="btn secondary sm" type="button" data-piracy-run="${esc(scenario.id)}" aria-label="Run ${esc(scenario.label)} test">${icon("play")} Run</button>
      </article>`;
}

// Plain-text case report for copying into a message or a local note.
function caseReport(record) {
  const id = String(record.id || "");
  const name = String(record.name || "Unknown");
  const username = String(record.username || "");
  const role = record.role === "owner" ? "Owner" : "Learner";
  const pc = String(record.device || [record.platform, record.arch].filter(Boolean).join(" · ") || "—");
  const build = `Code Companion ${record.appVersion || ""}${record.codename ? ` "${record.codename}"` : ""}`.trim();
  return [
    "Code Companion — simulated piracy test case",
    `Case: ${id}`,
    `Result: ${record.caught === true ? "Caught (simulated test)" : "Not caught"}`,
    `Detected: ${record.at || "—"}`,
    `Person: ${name}${username ? ` (@${username})` : ""} · ${role}`,
    `Account ID: ${record.accountId || "—"}`,
    `Test: ${record.testLabel || record.testId || "—"} (${record.testId || "test"})`,
    `Detector: ${record.detector || "—"}`,
    `Evidence: ${record.detail || "—"}`,
    `This PC: ${pc}`,
    `Build: ${build}`,
    `Audit log entry: ${record.auditLogged === true ? "written as piracy.detected" : "not written on this PC"}`,
  ].join("\n");
}

function caseHtml(record) {
  const id = String(record.id || "");
  const name = String(record.name || "Unknown");
  const username = String(record.username || "");
  const meta = [record.testLabel || record.testId || "Test", record.detector, ago(record.at) || when(record.at)].filter(Boolean).join(" · ");
  return `<a class="pt-case" href="#/detected?case=${encodeURIComponent(id)}" data-piracy-case="${esc(id)}">
      <span class="pt-case-id">${esc(id)}</span>
      <span class="pt-case-main"><b>${esc(name)}${username ? ` <em>@${esc(username)}</em>` : ""}</b><small>${esc(meta)}</small></span>
      <span class="pill bad">Caught</span>
      <span class="pt-case-open">Open case ${icon("arrow")}</span>
    </a>`;
}

function scenarios() {
  return Array.isArray(PIRACY_SCENARIOS) ? PIRACY_SCENARIOS : [];
}

function panelHtml() {
  return `<div class="pt-root" data-piracy-tests>
    <section class="ad-panel card pt-panel">
      <div class="ad-panel-head pt-head">
        <div>
          <div class="eyebrow">Tests</div>
          <h2>Piracy detection tests</h2>
          <p>Run a simulated pirated build against the app's own detectors. Each test changes only an in-memory copy: no file, licence or account on this PC is touched. When a detector catches a test, the hidden detection page opens and the case is logged.</p>
        </div>
        <div class="row pt-actions">
          <span class="pill plain pt-summary" data-piracy-summary aria-live="polite">0 caught · 0 missed</span>
          <button class="btn primary sm" type="button" data-piracy-run-all>${icon("play")} Run all tests</button>
        </div>
      </div>
      <div class="pt-stats" data-piracy-stats>
        <div class="pt-stat"><span>Cases saved</span><b data-pt-stat="cases">0</b><em>on this PC</em></div>
        <div class="pt-stat"><span>In audit log</span><b data-pt-stat="logged">0</b><em>piracy.detected</em></div>
        <div class="pt-stat"><span>Last detection</span><b data-pt-stat="last">—</b><em>newest case first</em></div>
        <div class="pt-stat"><span>Scenarios</span><b>${scenarios().length}</b><em>all in-memory</em></div>
      </div>
      <div class="pt-list" data-piracy-list>${scenarios().map(rowHtml).join("")}</div>
      <div class="ad-foot-note">${icon("lock")} Case files and audit entries stay on this PC. Nothing is sent over the internet. These tests simulate piracy against in-memory copies only; they never change app files, licences or accounts.</div>
    </section>
    <section class="ad-panel card pt-cases-panel">
      <div class="ad-panel-head">
        <div>
          <div class="eyebrow">Case files</div>
          <h2>Recent detections</h2>
          <p>Every caught run writes a case file on this PC and adds a <code>piracy.detected</code> entry to the audit log.</p>
        </div>
        <div class="row pt-cases-actions">
          <button class="btn secondary sm" type="button" data-piracy-copy title="Copy a plain-text report of the newest case">${icon("copy")} Copy latest case</button>
          <button class="btn ghost sm" type="button" data-piracy-clear>${icon("trash")} Clear cases</button>
        </div>
      </div>
      <div class="pt-cases" data-piracy-cases></div>
    </section>
  </div>`;
}

/**
 * Draw and wire the Admin → Tests tab inside `host`.
 * host: the admin tab body element. token/user: the signed-in owner session.
 */
export function mountAdminTests(host, { token = "", user = null } = {}) {
  if (!host) return undefined;
  host.innerHTML = panelHtml();
  const root = host.querySelector("[data-piracy-tests]");
  if (!root) return undefined;

  const state = { busy: false, summary: { caught: 0, missed: 0 } };

  const summaryEl = root.querySelector("[data-piracy-summary]");
  const runAllBtn = root.querySelector("[data-piracy-run-all]");
  const setSummary = () => { if (summaryEl) summaryEl.textContent = `${state.summary.caught} caught · ${state.summary.missed} missed`; };

  const setBusy = (busy) => {
    root.classList.toggle("is-busy", busy);
    root.querySelectorAll("[data-piracy-run], [data-piracy-run-all]").forEach((button) => { button.disabled = busy; });
  };
  const finishRun = () => { state.busy = false; setBusy(false); };

  const rowFor = (id) => Array.from(root.querySelectorAll("[data-piracy-scenario]")).find((row) => row.dataset.piracyScenario === id) || null;
  const setRow = (id, status, detail = "") => {
    const row = rowFor(id);
    if (!row) return;
    row.dataset.status = status;
    const label = row.querySelector("[data-piracy-status]");
    if (label) label.textContent = STATUS_TEXT[status] || status;
    const line = row.querySelector("[data-piracy-detail]");
    if (line) {
      line.textContent = detail;
      line.hidden = !detail;
    }
  };

  const drawCases = () => {
    const list = root.querySelector("[data-piracy-cases]");
    if (!list) return;
    const cases = readPiracyCases();
    list.innerHTML = cases.length ? cases.map(caseHtml).join("") : EMPTY_CASES;
    const setStat = (key, value) => {
      const node = root.querySelector(`[data-pt-stat="${key}"]`);
      if (node) node.textContent = value;
    };
    setStat("cases", String(cases.length));
    setStat("logged", String(cases.filter((record) => record.auditLogged === true).length));
    setStat("last", cases.length ? (ago(cases[0].at) || when(cases[0].at)) : "—");
    const copyBtn = root.querySelector("[data-piracy-copy]");
    if (copyBtn) copyBtn.disabled = cases.length === 0;
  };

  const currentUser = () => user || getSession()?.user || {};
  const currentDevice = () => {
    const nav = typeof navigator !== "undefined" ? navigator : {};
    return verifyDevice(null, { cores: nav.hardwareConcurrency, memoryGb: nav.deviceMemory, platform: nav.platform });
  };

  const runScenario = (id) => {
    try {
      return runPiracyScenario(id);
    } catch {
      return null;
    }
  };

  // Save the case file, try to add the audit entry (the desktop shell writes it), and
  // redraw the recent list. A browser tab has no audit command; the case file still stays.
  const recordCase = async (result) => {
    let record = null;
    try {
      record = createPiracyCase({ result, user: currentUser(), device: currentDevice() });
      if (record) savePiracyCase(record);
    } catch {
      record = null;
    }
    if (!record) return null;
    drawCases();
    const username = record.username ? ` (@${record.username})` : "";
    const detail = `case=${record.id} test=${result.id} name="${record.name}"${username} detector=${result.detector} - ${result.detail}`;
    try {
      await invoke("audit_log", { token: token || getSession()?.token || "", event: "piracy.detected", detail, ok: true });
      // Only claim the audit entry once the shell accepted it, then save that fact.
      record.auditLogged = true;
      savePiracyCase(record);
      drawCases();
    } catch {
      /* no desktop shell, or the session ended: the case file stays on this PC */
    }
    return record;
  };

  const goToCase = (record, delay) => {
    window.setTimeout(() => {
      if (root.isConnected) window.location.hash = `#/detected?case=${encodeURIComponent(record.id)}`;
    }, delay);
  };

  const runOne = async (id) => {
    if (state.busy) return;
    state.busy = true;
    setBusy(true);
    setRow(id, "running", "");
    await pause(40);
    const result = runScenario(id);
    if (!root.isConnected) return;
    if (!result) {
      finishRun();
      setRow(id, "idle", "");
      toast("The test could not run.", { kind: "warn" });
      return;
    }
    if (!result.caught) {
      state.summary.missed += 1;
      setSummary();
      setRow(id, "missed", result.detail || "No detector fired for this test.");
      finishRun();
      toast("Not caught. Check this detector before you trust it.", { kind: "warn" });
      return;
    }
    state.summary.caught += 1;
    setSummary();
    setRow(id, "caught", result.detail || "The detector caught this test.");
    const record = await recordCase(result);
    if (!root.isConnected) return;
    finishRun();
    if (record) {
      goToCase(record, 350);
    } else {
      toast("The detector caught it, but the case file could not be saved.", { kind: "warn" });
    }
  };

  const runAll = async () => {
    if (state.busy) return;
    state.busy = true;
    setBusy(true);
    state.summary = { caught: 0, missed: 0 };
    setSummary();
    let firstCaught = null;
    let ran = 0;
    for (const scenario of scenarios()) {
      if (!root.isConnected) return;
      setRow(scenario.id, "running", "");
      await pause(30);
      const result = runScenario(scenario.id);
      if (!root.isConnected) return;
      ran += 1;
      if (!result || !result.caught) {
        state.summary.missed += 1;
        setSummary();
        setRow(scenario.id, "missed", result?.detail || "The test could not run.");
        await pause(60);
        continue;
      }
      state.summary.caught += 1;
      setSummary();
      setRow(scenario.id, "caught", result.detail || "The detector caught this test.");
      const record = await recordCase(result);
      if (record && !firstCaught) firstCaught = record;
      await pause(60);
    }
    if (!root.isConnected) return;
    finishRun();
    if (firstCaught) {
      toast(`Piracy detected in ${state.summary.caught} of ${ran} tests. Case ${firstCaught.id} logged.`, { kind: "bad" });
      goToCase(firstCaught, 500);
    } else {
      toast("No detector fired. Check the tests before you trust them.", { kind: "warn" });
    }
  };

  root.querySelectorAll("[data-piracy-run]").forEach((button) => {
    button.addEventListener("click", () => { runOne(button.dataset.piracyRun); });
  });
  runAllBtn?.addEventListener("click", () => { runAll(); });
  root.querySelector("[data-piracy-copy]")?.addEventListener("click", async () => {
    const latest = readPiracyCases()[0];
    if (!latest) { toast("No saved case to copy yet.", { kind: "warn" }); return; }
    const ok = await copyText(caseReport(latest));
    toast(ok ? `Copied case ${latest.id}` : "Could not copy the case report.", { kind: ok ? "good" : "warn" });
  });
  root.querySelector("[data-piracy-clear]")?.addEventListener("click", () => {
    if (state.busy) return;
    clearPiracyCases();
    drawCases();
    toast("Cases cleared", { kind: "" });
  });

  drawCases();
  return undefined;
}
