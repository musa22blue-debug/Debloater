// Code Companion — auto-updater dialog. Checks the update feed on launch,
// shows the "Software update" window (Close / Check again / Update now) and
// runs the real download → verify → install flow in the Rust shell.
import { invoke, openExternal } from "./bridge.js";
import { esc, icon, trap, toast } from "../util.js";
import { buildDialogModel, downloadErrorText, installErrorText } from "./gate-core.js";

let state = null;
let dialog = null;
let markedSeen = new Set();
const listeners = new Set();

const PENCIL_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L18.6 9.4a2.2 2.2 0 0 0-3.1-3.1L4.9 16.9 4 20z"/><path d="m13.8 7.2 3 3"/><path d="m4.9 16.9 2.1 2.1"/></svg>`;
const SPARK_SVG = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10.6 3.1 12.4 8l4.9 1.8-4.9 1.8-1.8 4.9-1.8-4.9L3.9 9.8 8.8 8z"/><path d="m18.3 13.4.9 2.3 2.3.9-2.3.9-.9 2.3-.9-2.3-2.3-.9 2.3-.9z" opacity=".82"/></svg>`;
const SHIELD_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 4.5 6v5.5c0 4.6 3.1 8 7.5 9.5 4.4-1.5 7.5-4.9 7.5-9.5V6z"/><path d="m8.8 12 2.2 2.2 4.2-4.4"/></svg>`;
const X_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>`;
const SPIN = `<span class="cc-spin" aria-hidden="true"></span>`;

function emit() {
  for (const fn of listeners) {
    try { fn(state); } catch { /* listeners must not break updates */ }
  }
}

function ensureUpdateRoot() {
  let host = document.getElementById("updateRoot");
  if (!host) {
    host = document.createElement("div");
    host.id = "updateRoot";
    document.body.appendChild(host);
  }
  return host;
}

function emptyCheck(message) {
  return {
    status: "error",
    checkedAt: new Date().toISOString(),
    currentVersion: (state && state.current && state.current.version) || "",
    channel: (state && state.channel) || "stable",
    latest: null,
    error: message || "Could not reach the update server. Check your connection.",
    errorCode: "NETWORK",
  };
}

/* ---------- exports ---------- */

export function getUpdateState() {
  return state;
}

/** Download the release into the updates folder and check its SHA-256 in the Rust shell. */
export async function downloadRelease(token, release) {
  const req = { token, url: release.downloadUrl, sha256: release.sha256 };
  if (release.sizeBytes > 0) req.sizeBytes = release.sizeBytes;
  return invoke("update_download", req);
}

/** Start the verified update (file swap helper or installer) through the Rust shell. */
export function installRelease(token, path) {
  return invoke("update_install", { token, path });
}

export function onUpdateChange(fn) {
  if (typeof fn !== "function") return () => {};
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function checkNow({ force = true } = {}) {
  try {
    const check = await invoke("update_check", { force: !!force });
    if (state) state = { ...state, lastCheck: check };
    emit();
    return check;
  } catch (error) {
    const fallback = emptyCheck(error && error.code === "NO_DESKTOP" ? "Updates need the Code Companion desktop app." : (error && error.message));
    emit();
    return fallback;
  }
}

export async function initUpdater() {
  try {
    state = await invoke("update_state");
    emit();
  } catch (error) {
    if (!error || error.code !== "NO_DESKTOP") console.warn("Code Companion update state:", (error && error.message) || error);
    return null;
  }
  if (!state || !state.autoCheck) return state;
  try {
    const check = await checkNow({ force: false });
    if (check && check.status === "available") await openUpdateDialog({ check });
  } catch (error) {
    console.warn("Code Companion update check:", (error && error.message) || error);
  }
  return state;
}

export async function openUpdateDialog({ check = null, mode = null } = {}) {
  try {
    if (!state) state = await invoke("update_state");
  } catch { /* the dialog still explains what went wrong from the check */ }
  let owner = false;
  try {
    const auth = await import("./auth.js");
    owner = typeof auth.isOwner === "function" && auth.isOwner();
  } catch { owner = false; }
  const useCheck = check || (state && state.lastCheck) || null;
  const d = {
    check: useCheck,
    mode: mode || null,
    isOwner: owner,
    ui: "idle",
    error: "",
    notice: "",
    download: null,
    justChecked: false,
    model: null,
  };
  showDialog(d);
  return d;
}

export async function openWhatsNew() {
  try {
    if (!state) state = await invoke("update_state");
  } catch { /* buildDialogModel falls back to an empty current release */ }
  await openUpdateDialog({ check: null, mode: "notes" });
}

/* ---------- dialog rendering ---------- */

function showDialog(d) {
  closeDialog(true);
  const host = ensureUpdateRoot();
  const overlay = document.createElement("div");
  overlay.className = "cc-uw-overlay";
  overlay.dataset.ccUpdate = "1";
  overlay.innerHTML = `<div class="cc-uw" role="dialog" aria-modal="true" aria-labelledby="ccUpdTitle" tabindex="-1"></div>`;
  host.appendChild(overlay);
  const card = overlay.querySelector(".cc-uw");
  d.overlay = overlay;
  d.card = card;
  d.returnFocus = document.activeElement && typeof document.activeElement.focus === "function" ? document.activeElement : null;
  d.untrap = trap(card);
  d.onKey = (event) => {
    if (dialog === d && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeDialog();
    }
  };
  document.addEventListener("keydown", d.onKey, true);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) { closeDialog(); return; }
    const btn = event.target.closest("[data-act]");
    if (!btn || btn.disabled) return;
    onAction(btn.dataset.act);
  });
  dialog = d;
  renderDialog(true);
  if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(() => overlay.classList.add("is-open"));
  else overlay.classList.add("is-open");
  markSeenIfNeeded();
}

function closeDialog(silent = false) {
  const d = dialog;
  if (!d) return;
  dialog = null;
  try { if (typeof d.untrap === "function") d.untrap(); } catch { /* ignore */ }
  document.removeEventListener("keydown", d.onKey, true);
  if (d.overlay) d.overlay.remove();
  if (!silent && d.returnFocus && d.returnFocus.isConnected) {
    try { d.returnFocus.focus({ preventScroll: true }); } catch { /* ignore */ }
  }
}

function progressHtml(d) {
  if (d.ui === "downloading") {
    return `<div class="cc-uw-progress" role="status">${SPIN}<div><b>Downloading and checking the file…</b><span>The update is verified with SHA-256 before it can be installed.</span></div></div>`;
  }
  if (d.ui === "ready") {
    const extra = d.download && d.download.isInstaller
      ? "The installer has been downloaded and checked."
      : "Code Companion will close, swap in the new version and restart.";
    return `<div class="cc-uw-progress is-ok" role="status"><span class="cc-uw-pcheck">${icon("check")}</span><div><b>Update verified and ready.</b><span>${esc(extra)}</span></div></div>`;
  }
  if (d.ui === "installing" || d.ui === "installed") {
    const installer = !!(d.download && d.download.isInstaller);
    const title = installer ? "Opening the installer…" : "Restarting Code Companion…";
    const text = installer
      ? "Code Companion closes now. The setup window opens and installs the new version."
      : "The window closes for a moment and reopens on the new version.";
    return `<div class="cc-uw-progress" role="status">${SPIN}<div><b>${title}</b><span>${text}</span></div></div>`;
  }
  return "";
}

function footerHtml(d, model) {
  const skip = model.canSkip && d.ui === "idle"
    ? `<button class="cc-uw-btn is-text" type="button" data-act="skip">Skip this version</button>`
    : "";
  if (d.ui === "downloading") {
    return `${skip}<button class="cc-uw-btn" type="button" data-act="close">Close</button><button class="cc-uw-btn primary" type="button" disabled>${SPIN} Update now</button>`;
  }
  if (d.ui === "ready") {
    const label = d.download && d.download.isInstaller ? "Open installer" : "Restart &amp; install";
    return `<button class="cc-uw-btn" type="button" data-act="close">Later</button><button class="cc-uw-btn primary" type="button" data-act="install" data-autofocus>${icon("download")} ${label}</button>`;
  }
  if (d.ui === "installing" || d.ui === "installed") {
    const label = d.download && d.download.isInstaller ? "Opening…" : "Restarting…";
    return `<button class="cc-uw-btn primary" type="button" disabled>${SPIN} ${label}</button>`;
  }
  if (d.ui === "checking") {
    return `<button class="cc-uw-btn" type="button" data-act="close">Close</button><button class="cc-uw-btn primary" type="button" disabled>${SPIN} Checking…</button>`;
  }
  if (d.ui === "update_error") {
    return `${skip}<button class="cc-uw-btn" type="button" data-act="close">Close</button><button class="cc-uw-btn primary" type="button" data-act="update" data-autofocus>${icon("download")} Try again</button>`;
  }
  if (model.primaryAction === "update") {
    return `${skip}<button class="cc-uw-btn" type="button" data-act="close">Close</button><button class="cc-uw-btn primary" type="button" data-act="update" data-autofocus>${icon("download")} ${esc(model.primaryLabel)}</button>`;
  }
  if (model.primaryAction === "close") {
    return `<button class="cc-uw-btn primary" type="button" data-act="close" data-autofocus>${esc(model.primaryLabel)}</button>`;
  }
  return `<button class="cc-uw-btn" type="button" data-act="close">Close</button><button class="cc-uw-btn primary" type="button" data-act="check" data-autofocus>${icon("refresh")} ${esc(model.primaryLabel)}</button>`;
}

function renderDialog(initial = false) {
  const d = dialog;
  if (!d) return;
  const activeAct = !initial && d.card.contains(document.activeElement) && document.activeElement.dataset
    ? document.activeElement.dataset.act || ""
    : "";
  const model = buildDialogModel(state || {}, d.check, { isOwner: d.isOwner, mode: d.mode, justChecked: d.justChecked });
  d.model = model;
  let status = { ...model.status };
  if (d.ui === "update_error" && d.error) status = { kind: "error", text: d.error };
  else if (d.ui === "installed" && d.notice) status = { kind: "ok", text: d.notice };
  const busy = d.ui === "downloading" || d.ui === "installing" || d.ui === "installed" || d.ui === "checking";
  const statusIcon = status.kind === "error" ? "alert" : status.kind === "info" ? "download" : "check";
  d.card.setAttribute("aria-busy", String(busy));
  d.card.innerHTML = `
    <header class="cc-uw-head">
      <div class="cc-uw-head-copy">
        <div class="cc-uw-eyebrow">${esc(model.eyebrow)}</div>
        <h2 class="cc-uw-title" id="ccUpdTitle">${esc(model.title)}</h2>
      </div>
      <button class="cc-uw-x" type="button" data-act="close" aria-label="Close update window">${X_SVG}</button>
    </header>
    <div class="cc-uw-rule" aria-hidden="true"></div>
    <div class="cc-uw-body">
      <div class="cc-uw-hero">
        <div class="cc-uw-icon">
          <img src="./assets/brand/icon.svg" alt="" width="60" height="60" />
          <span class="cc-uw-icon-badge" aria-hidden="true">${PENCIL_SVG}</span>
        </div>
        <div class="cc-uw-hero-copy">
          <b class="cc-uw-version">${esc(model.versionText)}</b>
          ${model.metaLine ? `<span class="cc-uw-meta">${esc(model.metaLine)}</span>` : ""}
        </div>
        <div class="cc-uw-badges" aria-hidden="true">
          <span class="cc-uw-badge b-amber">${PENCIL_SVG}</span>
          <span class="cc-uw-badge b-teal">${SPARK_SVG}</span>
          <span class="cc-uw-badge b-blue">${SHIELD_SVG}</span>
        </div>
      </div>
      ${status.text ? `<div class="cc-uw-status is-${status.kind}" role="status">${icon(statusIcon)}<span>${esc(status.text)}</span></div>` : ""}
      <div class="cc-uw-whats">${esc(model.notesHeading)}</div>
      ${model.notes.length
        ? `<ul class="cc-uw-notes">${model.notes.map((note) => `<li><i aria-hidden="true"></i><span>${esc(note)}</span></li>`).join("")}</ul>`
        : `<p class="cc-uw-empty">No release notes were included with this version.</p>`}
      ${model.url ? `<button class="cc-uw-more" type="button" data-act="open-url">Full release notes ${icon("external")}</button>` : ""}
      ${progressHtml(d)}
    </div>
    <footer class="cc-uw-foot">${footerHtml(d, model)}</footer>`;

  let target = null;
  if (activeAct) target = d.card.querySelector(`[data-act="${activeAct}"]:not([disabled])`);
  if (!target) target = d.card.querySelector("[data-autofocus]:not([disabled])");
  if (!target) target = d.card.querySelector('[data-act="close"]:not([disabled])');
  window.setTimeout(() => {
    if (dialog !== d || !d.card.isConnected) return;
    (target || d.card).focus({ preventScroll: true });
  }, 30);
}

async function markSeenIfNeeded() {
  const version = state && state.current && state.current.version;
  if (!version || markedSeen.has(version)) return;
  let sess = null;
  try {
    const auth = await import("./auth.js");
    sess = auth.getSession();
  } catch { sess = null; }
  if (!sess || !sess.token) return;
  markedSeen.add(version);
  invoke("whats_new_mark_seen", { token: sess.token, version }).catch(() => { markedSeen.delete(version); });
}

/* ---------- actions ---------- */

async function onAction(act) {
  if (act === "close") { closeDialog(); return; }
  if (act === "check") { await runCheck(); return; }
  if (act === "update") { await startUpdate(); return; }
  if (act === "install") { await installUpdate(); return; }
  if (act === "skip") { await skipVersion(); return; }
  if (act === "open-url") {
    const url = dialog && dialog.model && dialog.model.url;
    if (url) openExternal(url).catch(() => {});
  }
}

async function currentToken() {
  try {
    const auth = await import("./auth.js");
    const sess = auth.getSession();
    return sess && sess.token ? sess.token : "";
  } catch { return ""; }
}

async function runCheck() {
  const d = dialog;
  if (!d || d.ui === "checking") return;
  d.ui = "checking";
  d.error = "";
  d.notice = "";
  d.justChecked = false;
  renderDialog();
  const check = await checkNow({ force: true });
  if (dialog !== d) return;
  d.check = check;
  d.mode = null;
  d.ui = "idle";
  d.justChecked = check.status === "up_to_date";
  renderDialog();
  markSeenIfNeeded();
}

async function startUpdate() {
  const d = dialog;
  if (!d || d.ui === "downloading") return;
  const model = buildDialogModel(state || {}, d.check, { isOwner: d.isOwner, mode: d.mode });
  const release = model.release;
  const token = await currentToken();
  if (dialog !== d) return;
  if (!token) {
    d.ui = "update_error";
    d.error = "Sign in as the owner to install updates.";
    renderDialog();
    return;
  }
  if (!release.downloadUrl || !release.sha256) {
    d.ui = "update_error";
    d.error = "This release does not include a download link and checksum yet.";
    renderDialog();
    return;
  }
  d.ui = "downloading";
  d.error = "";
  d.notice = "";
  renderDialog();
  try {
    const result = await downloadRelease(token, release);
    if (dialog !== d) return;
    d.download = result;
    d.ui = "ready";
    renderDialog();
  } catch (error) {
    if (dialog !== d) return;
    d.ui = "update_error";
    d.error = downloadErrorText(error);
    renderDialog();
  }
}

async function installUpdate() {
  const d = dialog;
  if (!d || !d.download || d.ui === "installing") return;
  const token = await currentToken();
  if (dialog !== d) return;
  if (!token) {
    d.ui = "update_error";
    d.error = "Sign in again to install the update.";
    renderDialog();
    return;
  }
  d.ui = "installing";
  d.error = "";
  renderDialog();
  try {
    await installRelease(token, d.download.path);
    if (dialog !== d) return;
    d.ui = "installed";
    d.notice = d.download && d.download.isInstaller
      ? "The installer is starting. Follow its steps to finish, then Code Companion opens on the new version."
      : "Update started. Code Companion will close and reopen on the new version.";
    renderDialog();
  } catch (error) {
    if (dialog !== d) return;
    d.ui = "update_error";
    d.error = installErrorText(error);
    renderDialog();
  }
}

async function skipVersion() {
  const d = dialog;
  if (!d) return;
  const model = buildDialogModel(state || {}, d.check, { isOwner: d.isOwner, mode: d.mode });
  const version = model.release.version;
  if (!version) return;
  const token = await currentToken();
  if (dialog !== d) return;
  if (!token) {
    d.ui = "update_error";
    d.error = "Sign in again to skip this version.";
    renderDialog();
    return;
  }
  try {
    state = await invoke("update_set_prefs", { token, skippedVersion: version });
    emit();
    closeDialog();
    toast(`Version ${version} skipped. You can install it later from Updates.`, { kind: "info" });
  } catch (error) {
    if (dialog !== d) return;
    d.ui = "update_error";
    d.error = (error && error.message) || "Could not save that choice. Try again.";
    renderDialog();
  }
}
