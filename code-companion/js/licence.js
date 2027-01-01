// Code Companion — Refine AI licence browser layer.
// One licence record per account in localStorage on this PC, the key gate,
// audit events for the activity log, and the shared support inbox.
import { getSession } from "./cc/auth.js";
import { invoke } from "./cc/bridge.js";
import { confirmDialog, copyText, esc, icon, toast, trap } from "./util.js";
import {
  LICENCE_GRANTS_KEY as GRANT_KEY, LICENCE_RECORD_PREFIX as STORE_PREFIX, LICENCE_SUPPORT_KEY as SUPPORT_KEY,
  cooldownInfo, createLicenceRecord, createSupportRequest, formatCooldown, formatLicenceDate, isLicenceUnlocked,
  licenceAuditDetail, licenceAuditEvent, maskLicenceKey, normalizeGrants, normalizeLicenceRecord, normalizeSupportRequest,
  normalizeSupportStatus, regenerateLicence, unlockLicence,
} from "./cc/licence-core.js";
import { startupTamperReason } from "./cc/startup.js";

const SUPPORT_LIMIT = 100;
const CHANGE_EVENT = "cc-licence-change";

/* ---------- licence storage ---------- */

function storeKey(accountId) {
  return `${STORE_PREFIX}${encodeURIComponent(String(accountId || ""))}`;
}

export function readLicenceRecord(accountId) {
  if (!accountId) return null;
  try {
    const raw = localStorage.getItem(storeKey(accountId));
    return raw ? normalizeLicenceRecord(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function writeLicenceRecord(accountId, record) {
  if (!accountId) return false;
  try {
    if (record) localStorage.setItem(storeKey(accountId), JSON.stringify(record));
    else localStorage.removeItem(storeKey(accountId));
    return true;
  } catch {
    return false;
  }
}

export function currentAccount() {
  return getSession()?.user || null;
}

export function currentLicence() {
  const user = currentAccount();
  return user ? readLicenceRecord(user.id) : null;
}

/** True only when the signed-in account has a key, entered it for this PC, and the launch check passed. */
export function refineLicenceUnlocked() {
  if (startupTamperReason()) return false;
  return isLicenceUnlocked(currentLicence());
}

/* ---------- key display (plain key text, one cell per group) ---------- */

/** Inner HTML for a licence key: the prefix and each group are separate tinted cells. */
export function licenceKeyCells(key) {
  return String(key == null ? "" : key)
    .split("-")
    .map((part, index) => `<span class="lic-cell${index === 0 ? " lic-cell-brand" : ""}">${esc(part)}</span>`)
    .join(`<span class="lic-dash">-</span>`);
}

/** The shared key plate used on the licence page and in Settings → API. */
export function licenceKeyHtml(key, { big = false } = {}) {
  return `<code class="lic-key${big ? " lic-key-big" : ""}" id="licenceKeyText" data-licence-key>${licenceKeyCells(key)}</code>`;
}

/** Hide/Show switch for a key plate: masked by default shows only the last four characters. */
export function wireLicenceKeyToggle(host) {
  const button = host?.querySelector?.("[data-licence-mask]");
  const keyEl = host?.querySelector?.("#licenceKeyText");
  if (!button || !keyEl) return;
  button.addEventListener("click", () => {
    const record = currentLicence();
    if (!record) return;
    const hide = button.getAttribute("aria-pressed") !== "true";
    button.setAttribute("aria-pressed", String(hide));
    button.setAttribute("aria-label", hide ? "Show the full licence key" : "Hide the licence key");
    button.innerHTML = `${icon("eye")} ${hide ? "Show" : "Hide"}`;
    keyEl.innerHTML = licenceKeyCells(hide ? maskLicenceKey(record.key) : record.key);
  });
}

/* ---------- owner approval to skip the cooldown once ---------- */

function readGrants() {
  try {
    const raw = localStorage.getItem(GRANT_KEY);
    return raw ? normalizeGrants(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

function writeGrants(map) {
  try {
    localStorage.setItem(GRANT_KEY, JSON.stringify(map));
    return true;
  } catch {
    return false;
  }
}

// An approval only counts when the owner gave it after the account's last key was made.
function grantFor(accountId, record) {
  if (!accountId || !record) return null;
  const grant = readGrants()[accountId];
  if (!grant || typeof grant !== "object") return null;
  const approved = Date.parse(grant.at || "");
  const created = Date.parse(record.renewedAt || record.issuedAt || "");
  return Number.isFinite(approved) && Number.isFinite(created) && approved >= created ? grant : null;
}

/** Cooldown for a record, with a one-time support approval applied when the owner gave one. */
export function currentCooldown(record = currentLicence()) {
  const user = currentAccount();
  const waiver = user ? grantFor(user.id, record) : null;
  return cooldownInfo(record, Date.now(), { waived: Boolean(waiver) });
}

export function notifyLicenceChange() {
  try { window.dispatchEvent(new Event(CHANGE_EVENT)); } catch { /* no window */ }
}

/* ---------- activity log ---------- */

async function writeAudit(action, record, extra = {}) {
  const session = getSession();
  if (!session?.token) return false;
  try {
    await invoke("audit_log", {
      token: session.token,
      event: licenceAuditEvent(action),
      detail: licenceAuditDetail(action, record, extra),
      ok: true,
    });
    return true;
  } catch {
    return false;
  }
}

/* ---------- agreement and keys ---------- */

/**
 * Press Agree: create the account's first key and log the agreement.
 * Agreeing again on the same PC returns the existing key unchanged.
 */
export function acceptLicenceAgreement(now = Date.now()) {
  const user = currentAccount();
  if (!user) return { ok: false, reason: "no-account", message: "Sign in to create a licence key." };
  const existing = readLicenceRecord(user.id);
  if (existing) return { ok: true, existing: true, record: existing };
  const record = createLicenceRecord(user, { now });
  if (!record) return { ok: false, reason: "bad-account", message: "The licence key could not be created for this account." };
  if (!writeLicenceRecord(user.id, record)) {
    return { ok: false, reason: "storage", message: "The licence key could not be saved on this PC." };
  }
  writeAudit("agree", record);
  notifyLicenceChange();
  return { ok: true, existing: false, record };
}

/**
 * Create a new key after the one-week cooldown. The old key stops working on
 * this PC, Refine AI locks again, and the audit log records the change.
 */
export function regenerateLicenceKey(now = Date.now()) {
  const user = currentAccount();
  if (!user) return { ok: false, reason: "no-account", message: "Sign in to create a licence key." };
  const existing = readLicenceRecord(user.id);
  if (!existing) return { ok: false, reason: "no-key", message: "Agree to the terms first to create a licence key." };
  const approvedEarly = Boolean(grantFor(user.id, existing));
  const result = regenerateLicence(existing, user, { now, allowEarly: approvedEarly });
  if (!result.ok) {
    if (result.reason === "cooldown") {
      return {
        ok: false,
        reason: "cooldown",
        remainingMs: result.remainingMs,
        nextAt: result.nextAt,
        message: `A new key can be created in ${formatCooldown(result.remainingMs)}.`,
      };
    }
    return { ok: false, reason: result.reason, message: "A new licence key could not be created." };
  }
  if (!writeLicenceRecord(user.id, result.record)) {
    return { ok: false, reason: "storage", message: "The new licence key could not be saved on this PC." };
  }
  if (approvedEarly) {
    const grants = readGrants();
    delete grants[user.id];
    writeGrants(grants);
  }
  writeAudit("renew", result.record, { previousKeyId: existing.keyId });
  notifyLicenceChange();
  // An AI surface that was open with the old key must not stay open.
  import("./refine.js").then((mod) => { try { mod.closeRefine?.(); } catch { /* not open */ } }).catch(() => {});
  import("./refine6/studio.js").then((mod) => { try { mod.closeStudio?.(); } catch { /* not open */ } }).catch(() => {});
  return { ok: true, record: result.record, previousKeyId: existing.keyId, early: approvedEarly };
}

/**
 * Owner action from Admin → Support: allow this account to create a new key once,
 * without waiting for the one-week cooldown. The request is marked resolved.
 */
export function grantLicenceRenewal(accountId, requestId = "") {
  const user = currentAccount();
  if (!user || user.role !== "owner") return { ok: false, message: "Only the owner can allow a new key." };
  const target = readLicenceRecord(accountId);
  if (!target) return { ok: false, message: "That account has no licence key on this PC." };
  const request = requestId ? readSupportRequests().find((entry) => entry.id === requestId) : null;
  if (requestId && !request) return { ok: false, message: "That support request no longer exists." };
  const grants = readGrants();
  grants[accountId] = { at: new Date().toISOString(), by: user.username, requestId: request ? request.id : "" };
  if (!writeGrants(grants)) return { ok: false, message: "The approval could not be saved on this PC." };
  if (request) setSupportStatus(request.id, "resolved");
  notifyLicenceChange();
  return { ok: true, username: target.account?.username || request?.username || "" };
}

/** Remove one account's licence record, support approval and support messages (account deletion). */
export function forgetLicenceForAccount(accountId) {
  if (!accountId) return false;
  let removed = false;
  if (writeLicenceRecord(accountId, null)) removed = true;
  const grants = readGrants();
  if (grants[accountId]) {
    delete grants[accountId];
    writeGrants(grants);
    removed = true;
  }
  const requests = readSupportRequests();
  const mine = requests.filter((entry) => entry.accountId === accountId);
  if (mine.length) {
    writeSupportRequests(requests.filter((entry) => entry.accountId !== accountId));
    removed = true;
  }
  if (removed) notifyLicenceChange();
  return removed;
}

/* ---------- key gate ---------- */

let gateClose = null;

/** Close the licence gate if it is open (used when the app locks). */
export function closeLicenceGate() {
  if (gateClose) gateClose();
}

/**
 * Ask for the signed-in account's licence key before Refine AI opens.
 * Calls onUnlock() only after the right key is entered for this account.
 */
export function openLicenceGate({ onUnlock = () => {}, reason = "" } = {}) {
  if (refineLicenceUnlocked()) {
    onUnlock();
    return null;
  }
  const host = document.getElementById("modalRoot");
  if (!host) return null;
  const existingGate = host.querySelector("[data-licence-gate]");
  if (existingGate) {
    existingGate.querySelector("#licenceGateInput")?.focus();
    return null;
  }
  const user = currentAccount();
  if (!user) {
    toast("Sign in to use Refine AI.", { kind: "bad" });
    return null;
  }
  const record = readLicenceRecord(user.id);
  const displayName = user.displayName || user.username;
  const heading = reason === "studio" ? "Unlock the Refine AI studio" : "Enter your licence key";
  const tamper = startupTamperReason();
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const wrap = document.createElement("div");
  wrap.className = "overlay licence-gate";
  wrap.setAttribute("data-licence-gate", "");
  wrap.innerHTML = `
    <div class="modal glass-strong licence-dialog" role="dialog" aria-modal="true" aria-labelledby="licenceGateTitle">
      <div class="modal-head">
        <div class="lic-gate-title">
          <span class="lic-badge" aria-hidden="true">${icon("key")}</span>
          <div><div class="eyebrow">Refine AI licence</div><h2 id="licenceGateTitle">${esc(heading)}</h2></div>
        </div>
        <button class="icon-btn" type="button" data-licence-gate-close aria-label="Close">${icon("x")}</button>
      </div>
      <div class="modal-body">
        <p class="lic-gate-sub">Refine AI needs the licence key for <b>${esc(displayName)}</b> <span class="lic-handle">@${esc(user.username)}</span> before it can open on this PC.</p>
        <form id="licenceGateForm" class="lic-gate-form" novalidate>
          <label class="set-label" for="licenceGateInput">Licence key</label>
          <input class="input lic-gate-input" id="licenceGateInput" name="licenceKey" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="CCAI-XXXX-XXXX-XXXX-XXXX" aria-describedby="licenceGateHint licenceGateError" />
          <p class="tiny" id="licenceGateHint">${record
            ? `The key for this account ends in <b>${esc(record.keyId)}</b>. You can also find it in <a href="#/settings" data-licence-gate-settings>Settings → API</a>.`
            : "This account has no licence key yet. Create one on the licence page first."}</p>
          ${tamper ? `<p class="lic-field-error" data-licence-gate-tamper role="alert">${icon("alert")} Security check: ${esc(tamper)} Reinstall Code Companion from the official release to use Refine AI.</p>` : ""}
          <p class="lic-field-error" id="licenceGateError" role="alert" hidden></p>
          <div class="lic-gate-actions">
            <button class="btn primary" id="licenceGateSubmit" type="submit">${icon("lock")} Unlock Refine AI</button>
            <button class="btn secondary" id="licenceGateGetKey" type="button">${icon("key")} Get a licence key</button>
          </div>
        </form>
        <p class="tiny lic-gate-note">Your key is stored on this PC for this account only. If you lost it, create a new key on the licence page (one-week cooldown) or send a support message with evidence.</p>
      </div>
    </div>`;
  host.appendChild(wrap);
  const untrap = trap(wrap);
  const input = wrap.querySelector("#licenceGateInput");
  const error = wrap.querySelector("#licenceGateError");
  const form = wrap.querySelector("#licenceGateForm");

  const close = () => {
    if (!wrap.isConnected) return;
    try { untrap(); } catch { /* already gone */ }
    wrap.remove();
    document.removeEventListener("keydown", onKey, true);
    if (gateClose === close) gateClose = null;
    if (previousFocus && previousFocus.isConnected && !document.body.classList.contains("cc-locked")) {
      try { previousFocus.focus({ preventScroll: true }); } catch { /* focus stays */ }
    }
  };
  gateClose = close;
  const onKey = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      // The gate sits above the refine panel: Escape closes only the gate.
      event.stopImmediatePropagation();
      close();
    }
  };
  const goToLicence = () => {
    close();
    const target = "#/licence";
    if (window.location.hash === target) window.dispatchEvent(new Event("hashchange"));
    else window.location.hash = target;
  };
  const showError = (message) => {
    if (error) { error.textContent = message; error.hidden = false; }
    input?.classList.add("is-invalid");
    input?.setAttribute("aria-invalid", "true");
    input?.focus();
    input?.select?.();
  };

  document.addEventListener("keydown", onKey, true);
  wrap.addEventListener("click", (event) => { if (event.target === wrap) close(); });
  wrap.querySelector("[data-licence-gate-close]")?.addEventListener("click", close);
  wrap.querySelector("#licenceGateGetKey")?.addEventListener("click", goToLicence);
  wrap.querySelector("[data-licence-gate-settings]")?.addEventListener("click", () => close());
  input?.addEventListener("input", () => {
    input.classList.remove("is-invalid");
    input.removeAttribute("aria-invalid");
    if (error) error.hidden = true;
  });
  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    const blocked = startupTamperReason();
    if (blocked) {
      showError(`Security check: ${blocked} Reinstall Code Companion from the official release to use Refine AI.`);
      return;
    }
    const latest = readLicenceRecord(user.id);
    if (!latest) {
      showError("This account has no licence key yet. Press “Get a licence key” and agree to the terms first.");
      return;
    }
    const check = unlockLicence(latest, input?.value, Date.now());
    if (!check.ok) {
      if (check.reason === "empty") showError("Enter your licence key.");
      else if (check.reason === "format") showError("A licence key looks like CCAI-XXXX-XXXX-XXXX-XXXX with 16 letters and numbers.");
      else showError(`That key does not match the licence key for @${user.username}. Find your key in Settings → API.`);
      return;
    }
    if (!writeLicenceRecord(user.id, check.record)) {
      showError("The licence could not be saved on this PC.");
      return;
    }
    writeAudit("unlock", check.record);
    notifyLicenceChange();
    close();
    toast("Refine AI unlocked for this account", { kind: "good" });
    onUnlock();
  });
  window.setTimeout(() => input?.focus(), 40);
  return close;
}

/* ---------- Settings → API section ---------- */

/** Inner HTML of the API licence card inside Settings. */
export function licenceApiBodyHtml() {
  const user = currentAccount();
  if (!user) return "";
  const record = readLicenceRecord(user.id);
  if (!record) {
    return `
      <div class="lic-api-card lic-api-empty">
        <div>
          <div class="set-label">No licence key yet</div>
          <div class="set-desc">Read the safety agreement on the licence page and press <b>Agree</b> to create the key for @${esc(user.username)}.</div>
        </div>
        <a class="btn primary sm" href="#/licence">${icon("key")} Get a licence key</a>
      </div>`;
  }
  const cd = currentCooldown(record);
  const unlocked = isLicenceUnlocked(record);
  return `
    <div class="lic-api-card">
      <div class="lic-api-head">
        <div>
          <div class="set-label">Licence key</div>
          <div class="set-desc">Key ending <b>${esc(record.keyId)}</b> · created ${esc(formatLicenceDate(record.renewedAt))} · for ${esc(record.account?.displayName || user.displayName)} (@${esc(record.account?.username || user.username)})</div>
        </div>
        <span class="pill ${unlocked ? "good" : "warn"}">${icon(unlocked ? "check" : "lock")} ${unlocked ? "Unlocked in Refine AI" : "Not entered yet"}</span>
      </div>
      <div class="lic-key-row">
        ${licenceKeyHtml(record.key)}
        <div class="lic-key-btns">
          <button class="btn secondary sm" type="button" data-licence-copy>${icon("copy")} Copy</button>
          <button class="btn ghost sm" type="button" data-licence-mask aria-pressed="false" aria-label="Hide the licence key">${icon("eye")} Hide</button>
        </div>
      </div>
      <p class="pref-note">${cd.waived
        ? `Support approved a new key for this account. Create it now; the old key stops working and a new one-week cooldown starts. <a href="#/licence">Open the licence page</a>.`
        : cd.active
          ? `One-week cooldown: a new key can be created in <b>${esc(formatCooldown(cd.remainingMs))}</b> (${esc(formatLicenceDate(cd.nextAt))}). If you lost the key and cannot wait, <a href="#/licence?support=1">send a support message with evidence</a>.`
          : `You can create a new key now. A new key replaces the old key and Refine AI locks again until you enter it. You can make one new key a week. <a href="#/licence">Open the licence page</a>.`}</p>
      <div class="row lic-api-actions">
        <button class="btn secondary sm" type="button" data-licence-renew ${cd.active ? "disabled" : ""}>${icon("refresh")} Create a new key</button>
        <a class="btn ghost sm" href="#/licence?support=1">${icon("message")} Support</a>
      </div>
    </div>`;
}

function bindLicenceApiHost(host) {
  if (!host) return;
  wireLicenceKeyToggle(host);
  host.querySelector("[data-licence-copy]")?.addEventListener("click", async () => {
    const record = currentLicence();
    if (!record) return;
    const ok = await copyText(record.key);
    toast(ok ? "Licence key copied" : "Could not copy the key. Select it and copy it by hand.", { kind: ok ? "good" : "warn" });
  });
  host.querySelector("[data-licence-renew]")?.addEventListener("click", async () => {
    const record = currentLicence();
    if (!record) return;
    const cd = currentCooldown(record);
    if (cd.active) {
      toast(`A new key can be created in ${formatCooldown(cd.remainingMs)}.`, { kind: "warn" });
      return;
    }
    const yes = await confirmDialog({
      title: "Create a new licence key?",
      body: "The old key stops working on this PC and Refine AI locks again. Enter the new key the next time you open Refine AI. You can make one new key a week.",
      confirm: "Create a new key",
    });
    if (!yes) return;
    const result = regenerateLicenceKey();
    if (!result.ok) {
      toast(result.message, { kind: result.reason === "cooldown" ? "warn" : "bad" });
      return;
    }
    toast("New licence key created. Enter it to unlock Refine AI.", { kind: "good" });
  });
}

/** Replace the API licence card with fresh HTML and bind its buttons. */
export function refreshLicenceApi(root) {
  const host = root?.querySelector?.("[data-licence-api]");
  if (!host) return false;
  host.innerHTML = licenceApiBodyHtml();
  bindLicenceApiHost(host);
  return true;
}

/** Bind the API licence card and keep it fresh after Agree, unlock or renewal. */
export function wireLicenceApi(root) {
  if (!root) return;
  if (root.__licenceApiRefresh) window.removeEventListener(CHANGE_EVENT, root.__licenceApiRefresh);
  root.__licenceApiRefresh = () => { if (root.isConnected) refreshLicenceApi(root); };
  window.addEventListener(CHANGE_EVENT, root.__licenceApiRefresh);
  const host = root.querySelector("[data-licence-api]");
  if (host) bindLicenceApiHost(host);
}

/* ---------- support inbox (shared with Admin → Support) ---------- */

export function readSupportRequests() {
  try {
    const raw = localStorage.getItem(SUPPORT_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return list
      .map(normalizeSupportRequest)
      .filter(Boolean)
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  } catch {
    return [];
  }
}

function writeSupportRequests(list) {
  try {
    localStorage.setItem(SUPPORT_KEY, JSON.stringify(list.slice(0, SUPPORT_LIMIT)));
    return true;
  } catch {
    return false;
  }
}

export function ownSupportRequests(accountId) {
  if (!accountId) return [];
  return readSupportRequests().filter((entry) => entry.accountId === accountId);
}

export function sendSupportRequest(input, now = Date.now()) {
  const user = currentAccount();
  const record = currentLicence();
  const built = createSupportRequest(input, user, record, { now });
  if (!built.ok) return built;
  const next = [built.request, ...readSupportRequests().filter((entry) => entry.id !== built.request.id)];
  if (!writeSupportRequests(next)) return { ok: false, reason: "storage", message: "The support message could not be saved on this PC." };
  writeAudit("support", record || { account: user }, { reason: built.request.reason, evidence: built.request.evidence });
  return { ok: true, request: built.request };
}

export function setSupportStatus(id, status) {
  const list = readSupportRequests();
  const index = list.findIndex((entry) => entry.id === id);
  if (index < 0) return false;
  list[index] = { ...list[index], status: normalizeSupportStatus(status) };
  return writeSupportRequests(list);
}
