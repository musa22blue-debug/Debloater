// Code Companion — Settings → System check card: shows the last launch report and
// lets the user run the local check again. The runner lives in js/cc/startup.js.
import { runStartupChecks, startupReport } from "../cc/startup.js";
import { STARTUP_STEPS } from "../cc/startup-core.js";
import { copyText, esc, icon, toast } from "../util.js";

const STEP_ICON = { ok: "check", warn: "alert", fail: "x", info: "info", pending: "clock" };

function rowsHtml(rep) {
  const steps = rep?.steps?.length ? rep.steps : STARTUP_STEPS.map((step) => ({ ...step, status: "pending", detail: "Not run yet." }));
  return steps.map((step) => `
    <div class="syscheck-row" data-syscheck-step="${esc(step.id)}" data-status="${esc(step.status)}">
      <span class="syscheck-ico" aria-hidden="true">${icon(STEP_ICON[step.status] || "info")}</span>
      <span class="syscheck-copy"><b>${esc(step.label)}</b><small>${esc(step.detail || "")}</small></span>
    </div>`).join("");
}

function reportLine(rep) {
  if (!rep) return "The check has not run yet in this window.";
  if (rep.fails) return `Security check found ${rep.fails} problem${rep.fails === 1 ? "" : "s"}`;
  if (rep.warns) return `Ready, with ${rep.warns} note${rep.warns === 1 ? "" : "s"}`;
  return "All checks passed";
}

function reportSummary(rep) {
  return `${reportLine(rep)}. Checked ${new Date(rep.checkedAt).toLocaleTimeString()} in ${Math.max(1, rep.durationMs)} ms.`;
}

function reportText(rep) {
  const lines = ["Code Companion system check", rep ? reportSummary(rep) : reportLine(null)];
  const steps = rep?.steps?.length ? rep.steps : STARTUP_STEPS;
  steps.forEach((step) => {
    lines.push(`[${step.status || "pending"}] ${step.label}: ${step.detail || "Not run yet."}`);
  });
  return lines.join("\n");
}

export function systemCheckHtml() {
  const rep = startupReport();
  return `
    <div class="syscheck" data-system-check>
      <div class="syscheck-list" data-syscheck-rows>${rowsHtml(rep)}</div>
      <p class="pref-note" data-syscheck-summary>${esc(rep ? reportSummary(rep) : reportLine(null))}</p>
      <div class="row syscheck-actions">
        <button class="btn secondary sm" type="button" data-startup-run>${icon("refresh")} Run check again</button>
        <button class="btn ghost sm" type="button" data-syscheck-copy>${icon("copy")} Copy report</button>
        <a class="btn ghost sm" href="#/licence">${icon("key")} Refine AI licence</a>
      </div>
    </div>`;
}

/** Wire the Run check again button inside the Settings → System check card. */
export function bindSystemCheck(root) {
  root?.querySelector?.("[data-syscheck-copy]")?.addEventListener("click", async () => {
    const ok = await copyText(reportText(startupReport()));
    toast(ok ? "System check report copied" : "Could not copy the report.", { kind: ok ? "good" : "warn" });
  });
  const button = root?.querySelector?.("[data-startup-run]");
  if (!button) return;
  button.addEventListener("click", async () => {
    if (button.disabled) return;
    button.disabled = true;
    const old = button.innerHTML;
    button.textContent = "Checking…";
    try {
      const next = await runStartupChecks({ paint: false });
      const host = root.querySelector("[data-system-check]");
      const rows = host?.querySelector("[data-syscheck-rows]");
      const summary = host?.querySelector("[data-syscheck-summary]");
      if (rows) rows.innerHTML = rowsHtml(next);
      if (summary) summary.textContent = reportSummary(next);
      if (next.ok) toast("System check passed", { kind: "good" });
      else toast("The system check found a problem. Refine AI stays locked.", { kind: "bad" });
    } catch {
      toast("The system check could not run.", { kind: "warn" });
    } finally {
      button.disabled = false;
      button.innerHTML = old;
    }
  });
}
