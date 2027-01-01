// Code Companion — boot system check: runs on every launch, paints the loading screen and
// keeps the last report for Settings → System check. It uses only local data.
import { invoke, isTauri } from "./bridge.js";
import { BUILD_INTEGRITY } from "./build-integrity.js";
import {
  STARTUP_STEPS, auditLicenceStore, collectActualHashes, evaluateIntegrity, evaluateShellContext, expectedShell, hex,
  startupVerdict, tamperReason, verifyDevice,
} from "./startup-core.js";
import { esc } from "../util.js";

const MIN_BOOT_PAINT_MS = 90;

let report = null;
let inflight = null;

export function startupReport() {
  return report;
}

export function startupTamperReason() {
  return tamperReason(report);
}

async function sha256Hex(buffer) {
  if (typeof crypto === "undefined" || !crypto.subtle || typeof crypto.subtle.digest !== "function") return "";
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return hex(new Uint8Array(digest));
}

/**
 * Ask the desktop shell for SHA-256 of the embedded app files. The web view can normalise
 * HTML a page fetches (Windows WebView2 returns the live, re-serialised index.html), so in
 * the shell the Rust side is the source of truth. Returns null outside the shell.
 */
async function shellFileHashes(paths) {
  if (!isTauri()) return null;
  try {
    const rows = await invoke("startup_hashes", { paths });
    if (!Array.isArray(rows)) return null;
    const out = {};
    for (const row of rows) {
      if (row && typeof row.path === "string" && typeof row.sha256 === "string" && /^[0-9a-f]{64}$/i.test(row.sha256)) {
        out[row.path] = row.sha256.toLowerCase();
      }
    }
    return out;
  } catch {
    return null;
  }
}

async function checkIntegrity() {
  const files = BUILD_INTEGRITY?.files && typeof BUILD_INTEGRITY.files === "object" ? BUILD_INTEGRITY.files : {};
  const paths = Object.keys(files);
  if (!paths.length) return evaluateIntegrity(BUILD_INTEGRITY, {});
  try {
    const fromShell = await shellFileHashes(paths);
    const inShell = isTauri();
    const canHash = typeof crypto !== "undefined" && Boolean(crypto.subtle) && typeof crypto.subtle.digest === "function";
    if (!fromShell && !canHash) {
      return { status: "warn", detail: "The app files could not be checked: secure hashing is not available." };
    }
    const actual = await collectActualHashes(files, {
      inShell,
      fromShell,
      canHash,
      fetchHash: async (path) => {
        const response = await fetch(`./${path}`, { cache: "no-store" });
        return response.ok ? await sha256Hex(await response.arrayBuffer()) : null;
      },
    });
    return evaluateIntegrity(BUILD_INTEGRITY, actual);
  } catch {
    return { status: "warn", detail: "The app files could not be checked on this device." };
  }
}

async function checkShell(state) {
  let info = null;
  try { info = await invoke("app_info"); } catch { info = null; }
  state.shellInfo = info || null;
  // A preview debug hook must never be attached to the real desktop shell.
  const hooked = typeof window !== "undefined" && Boolean(window.__CC_DEV_PREVIEW__);
  return evaluateShellContext(info, expectedShell(), { isTauri: isTauri(), previewHook: hooked });
}

async function checkVault() {
  try {
    const status = await invoke("auth_status");
    const count = Array.isArray(status?.accounts) ? status.accounts.length : 0;
    return { status: "ok", detail: `${count} account${count === 1 ? "" : "s"} in the vault on this PC.` };
  } catch {
    return { status: "info", detail: "The local vault is not connected in this mode." };
  }
}

function checkDevice(state) {
  const nav = typeof navigator !== "undefined" ? navigator : {};
  const device = verifyDevice(state.shellInfo, { cores: nav.hardwareConcurrency, memoryGb: nav.deviceMemory, platform: nav.platform });
  state.device = device;
  return { status: "ok", detail: device.detail };
}

async function runCheck(id, state) {
  if (id === "integrity") return checkIntegrity();
  if (id === "shell") return checkShell(state);
  if (id === "licence") return auditLicenceStore(typeof window !== "undefined" ? window.localStorage : null);
  if (id === "vault") return checkVault();
  if (id === "device") return checkDevice(state);
  return { status: "info", detail: "" };
}

const BOOT_TAG = { pending: "…", ok: "OK", warn: "Note", fail: "Problem", info: "Info" };

function paintBoot(steps) {
  if (typeof document === "undefined") return;
  const host = document.getElementById("bootChecks");
  const bar = document.getElementById("bootBarFill");
  const done = steps.filter((step) => step.status !== "pending").length;
  if (bar) bar.style.width = `${Math.round((done / Math.max(1, steps.length)) * 100)}%`;
  const summary = document.getElementById("bootSummary");
  if (summary && done < steps.length) summary.textContent = `Running local checks… ${done} of ${steps.length}`;
  if (!host) return;
  host.innerHTML = steps.map((step) => `
    <div class="boot-check" data-boot-step="${esc(step.id)}" data-status="${esc(step.status)}">
      <span class="boot-check-dot" aria-hidden="true"></span>
      <span class="boot-check-copy"><span class="boot-check-title">${esc(step.label)}</span><small>${esc(step.detail || (step.status === "pending" ? "Checking…" : ""))}</small></span>
      <span class="boot-check-tag">${esc(BOOT_TAG[step.status] || "")}</span>
    </div>`).join("");
}

function paintSummary(next) {
  if (typeof document === "undefined") return;
  const summary = document.getElementById("bootSummary");
  if (summary) summary.textContent = next.summary;
  const message = document.getElementById("bootMsg");
  if (message) {
    message.textContent = next.ok
      ? (next.warns ? "Ready, with a note. Opening your study desk…" : "All checks passed. Opening your study desk…")
      : "A security check needs your attention.";
  }
}

async function execute(paint) {
  const started = Date.now();
  const steps = STARTUP_STEPS.map((step) => ({ ...step, status: "pending", detail: "" }));
  const state = {};
  if (paint) paintBoot(steps);
  for (let i = 0; i < steps.length; i += 1) {
    const result = await runCheck(steps[i].id, state).catch(() => ({ status: "warn", detail: "This check could not run." }));
    steps[i].status = result.status || "warn";
    steps[i].detail = result.detail || "";
    if (paint) {
      paintBoot(steps);
      if (i === 0) await new Promise((done) => window.setTimeout(done, MIN_BOOT_PAINT_MS));
    }
  }
  const verdict = startupVerdict(steps);
  const next = {
    ok: verdict.ok,
    warns: verdict.warns,
    fails: verdict.fails,
    passed: verdict.passed,
    summary: verdict.summary,
    steps: steps.map(({ id, label, status, detail }) => ({ id, label, status, detail })),
    device: state.device || null,
    checkedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
  };
  report = next;
  if (typeof window !== "undefined") {
    try { window.__ccStartupReport = next; } catch { /* read-only window */ }
  }
  if (paint) paintSummary(next);
  return next;
}

/**
 * Run the launch check. With paint (default) it fills the loading screen rows as it goes.
 * While a run is in flight, other callers share it instead of starting a second run, so
 * a slow check can never overwrite a newer report. Result: startupReport() and
 * window.__ccStartupReport.
 */
export function runStartupChecks({ paint = true } = {}) {
  if (inflight) return inflight;
  inflight = execute(paint).finally(() => { inflight = null; });
  return inflight;
}
