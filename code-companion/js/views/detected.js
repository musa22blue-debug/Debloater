// Code Companion — hidden detection page. It is not in any menu or route list.
// It opens only when a simulated piracy test in Admin → Tests is caught and writes
// a case file. A direct visit without a valid caught case lands on Home.
import { getSession, isOwner } from "../cc/auth.js";
import { APP_CODENAME, APP_VERSION } from "../cc/gate-core.js";
import { findPiracyCase } from "../cc/piracy-core.js";
import { copyText, esc, icon, toast } from "../util.js";

function formatWhen(iso) {
  const date = new Date(iso || "");
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
}

export function render(root, params = {}) {
  const session = getSession();
  const record = params.case ? findPiracyCase(params.case) : null;
  // Keep the page secret: no owner session, no case, or a case that was not caught goes Home.
  // Changing the hash lets the router draw Home with the right nav item, title and crumbs.
  if (!session || !isOwner() || !record || record.caught !== true) {
    root.innerHTML = "";
    window.location.hash = "#/home";
    return undefined;
  }

  const id = String(record.id || "CC-000000");
  const name = String(record.name || session.user?.displayName || "Unknown");
  const username = String(record.username || session.user?.username || "");
  const accountId = String(record.accountId || "—");
  const role = record.role === "owner" ? "Owner" : "Learner";
  const detector = String(record.detector || "Integrity");
  const testLabel = String(record.testLabel || "Simulated test");
  const detail = String(record.detail || "The detector reported a problem.");
  const device = String(record.device || [record.platform, record.arch].filter(Boolean).join(" · ") || "—");
  const build = `Code Companion ${APP_VERSION} “${APP_CODENAME}”`;
  const severity = record.severity === "block" ? "Refine AI blocked" : "Licence flag";
  const pageTitle = "You have been detected — Code Companion";
  document.title = pageTitle;
  const caseReport = [
    "Code Companion — piracy detection case (simulated test)",
    `Case: ${id}`,
    `Person: ${name}${username ? ` (@${username})` : ""} · ${role}`,
    `Account ID: ${accountId}`,
    `Detected: ${formatWhen(record.at)}`,
    `Test: ${testLabel}`,
    `Detector: ${detector}`,
    `Evidence: ${detail}`,
    `This PC: ${device}`,
    `Build: ${build}`,
    `Audit log entry: ${record.auditLogged === true ? "written as piracy.detected" : "not written on this PC"}`,
  ].join("\n");
  const loggedLine = record.auditLogged === true
    ? `This case has been logged on this PC as <b>${esc(id)}</b> and in the audit log as <code>piracy.detected</code>. Nothing was sent over the internet.`
    : `This case has been saved on this PC as <b>${esc(id)}</b>. The audit log entry <code>piracy.detected</code> is written by the desktop app. Nothing was sent over the internet.`;

  root.innerHTML = `
    <div class="pd-root" data-detected-page data-case-id="${esc(id)}" role="alert" aria-labelledby="pdTitle">
      <div class="pd-bg" aria-hidden="true"></div>
      <div class="pd-card">
        <div class="pd-top">
          <span class="pd-brand">${icon("shield")} Code Companion · integrity response</span>
          <span class="pd-sim">Simulated piracy test</span>
        </div>
        <div class="pd-sigil" aria-hidden="true">${icon("alert")}</div>
        <div class="eyebrow pd-eyebrow">Piracy detected</div>
        <h1 class="pd-title" id="pdTitle">You have been detected.</h1>
        <p class="pd-lead"><b data-detected-name>${esc(name)}</b> <span class="pd-handle">@${esc(username)}</span> — this copy of Code Companion was flagged by the <b>${esc(detector)}</b> check on this PC.</p>
        <div class="pd-scan" aria-hidden="true"><span></span></div>
        <dl class="pd-grid">
          <div><dt>Name</dt><dd data-detected-field="name">${esc(name)}</dd></div>
          <div><dt>Username</dt><dd>@${esc(username)}</dd></div>
          <div><dt>Account ID</dt><dd>${esc(accountId)}</dd></div>
          <div><dt>Role</dt><dd>${esc(role)}</dd></div>
          <div><dt>Case</dt><dd class="pd-caseid">${esc(id)}</dd></div>
          <div><dt>Detected at</dt><dd>${esc(formatWhen(record.at))}</dd></div>
          <div><dt>This PC</dt><dd>${esc(device)}</dd></div>
          <div><dt>Build</dt><dd>${esc(build)}</dd></div>
        </dl>
        <div class="pd-evidence">
          <small>What the detector saw · ${esc(testLabel)}</small>
          <p>${esc(detail)}</p>
        </div>
        <p class="pd-logged">${icon("lock")} ${loggedLine}</p>
        <p class="pd-note">This page comes from a simulation started in Admin → Tests. No file, licence or account was changed. The real launch check blocks Refine AI when app files or the desktop shell do not match this build.</p>
        <div class="row pd-actions">
          <a class="btn primary" href="#/admin/tests">${icon("arrow-left")} Back to Tests</a>
          <a class="btn secondary" href="#/admin/activity">${icon("clock")} Open Activity</a>
          <a class="btn ghost" href="#/home">${icon("home")} Home</a>
          <button class="btn ghost" type="button" data-copy-case>${icon("copy")} Copy case</button>
        </div>
        <div class="pd-foot">Case ${esc(id)} · ${esc(record.testId || "test")} · ${esc(severity)}</div>
      </div>
    </div>`;

  root.querySelector("[data-copy-case]")?.addEventListener("click", async () => {
    const ok = await copyText(caseReport);
    toast(ok ? `Copied case ${id}` : "Could not copy the case. Select the text and copy it.", { kind: ok ? "good" : "warn" });
  });

  return () => {
    if (document.title === pageTitle) document.title = "Code Companion";
  };
}
