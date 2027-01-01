// Code Companion — Refine AI licence core.
// Pure helpers with no DOM or storage access, so Node can test this file directly.
// The licence key is an in-app gate: it stops casual bypass, ties use to one
// account and leaves an audit trail. It is not a remote licence server.

export const LICENCE_TERMS_VERSION = "1.0";
export const LICENCE_PREFIX = "CCAI";
export const LICENCE_COOLDOWN_DAYS = 7;
export const LICENCE_COOLDOWN_MS = LICENCE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
export const LICENCE_KEY_PATTERN = /^CCAI(?:-[0-9A-HJKMNP-TV-Z]{4}){4}$/;
export const LICENCE_RECORD_PREFIX = "code-companion.licence.v1.";
export const LICENCE_GRANTS_KEY = "code-companion.licence.grants.v1";
export const LICENCE_SUPPORT_KEY = "code-companion.licence.support.v1";
export const SUPPORT_EVIDENCE_MIN = 10;
export const SUPPORT_EVIDENCE_MAX = 600;
export const SUPPORT_REASONS = [
  { id: "lost-key", label: "I lost my key" },
  { id: "forgot-key", label: "I forgot my key" },
  { id: "invalid-key", label: "My key does not unlock Refine AI" },
  { id: "other", label: "Something else" },
];

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const HISTORY_LIMIT = 20;
const DETAIL_LIMIT = 300;
const ROLE_LABEL = { owner: "owner", learner: "learner" };

/* ---------- small helpers ---------- */

function clip(value, max) {
  return String(value == null ? "" : value).replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);
}

function isoOrNull(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function isoFrom(value) {
  const ms = Number(value);
  return new Date(Number.isFinite(ms) ? ms : Date.now()).toISOString();
}

function randomBytes(count) {
  const out = new Uint8Array(count);
  const webCrypto = typeof globalThis !== "undefined" ? globalThis.crypto : null;
  if (webCrypto && typeof webCrypto.getRandomValues === "function") {
    webCrypto.getRandomValues(out);
    return out;
  }
  for (let i = 0; i < count; i += 1) out[i] = Math.floor(Math.random() * 256);
  return out;
}

function hex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/* ---------- keys ---------- */

/** Make a fresh licence key: CCAI-XXXX-XXXX-XXXX-XXXX (Crockford base32, no I/L/O/U). */
export function generateLicenceKey(random = randomBytes) {
  const bytes = typeof random === "function" ? random(16) : randomBytes(16);
  const groups = [];
  for (let g = 0; g < 4; g += 1) {
    let group = "";
    for (let i = 0; i < 4; i += 1) group += CROCKFORD[(Number(bytes[g * 4 + i]) || 0) & 31];
    groups.push(group);
  }
  return `${LICENCE_PREFIX}-${groups.join("-")}`;
}

function keyBody(raw) {
  let text = String(raw == null ? "" : raw).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (text.startsWith(LICENCE_PREFIX)) text = text.slice(LICENCE_PREFIX.length);
  text = text.replace(/[ILOU]/g, (ch) => ({ I: "1", L: "1", O: "0", U: "V" }[ch] || ch));
  return text;
}

/** Format a typed or pasted key in the standard shape (never adds or invents characters). */
export function normalizeLicenceKey(raw) {
  const body = keyBody(raw).slice(0, 16);
  if (!body) return "";
  const groups = body.match(/.{1,4}/g) || [];
  return `${LICENCE_PREFIX}-${groups.join("-")}`;
}

/** True only for a complete key: prefix plus 16 valid characters. */
export function licenceKeyValid(raw) {
  const body = keyBody(raw);
  return body.length === 16 && /^[0-9A-HJKMNP-TV-Z]{16}$/.test(body);
}

/** Last four characters of a key, safe to show in lists and audit details. */
export function licenceKeyId(key) {
  const body = keyBody(key);
  return body.length >= 4 ? body.slice(-4) : "";
}

/** Safe display form for a key: the prefix, hidden groups and the last four characters. */
export function maskLicenceKey(key) {
  const clean = normalizeLicenceKey(key);
  if (!licenceKeyValid(clean)) return `${LICENCE_PREFIX}-••••-••••-••••-••••`;
  return `${LICENCE_PREFIX}-••••-••••-••••-${licenceKeyId(clean)}`;
}

function constantTimeEqual(a, b) {
  const left = String(a);
  const right = String(b);
  let diff = left.length ^ right.length;
  const len = Math.max(left.length, right.length);
  for (let i = 0; i < len; i += 1) diff |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  return diff === 0;
}

/* ---------- account and record ---------- */

export function accountSnapshot(account) {
  if (!account || typeof account !== "object") return null;
  const id = clip(account.id, 64);
  const username = clip(account.username, 24);
  const displayName = clip(account.displayName, 40) || username;
  if (!id || !username) return null;
  return { id, username, displayName, role: account.role === "owner" ? "owner" : "learner" };
}

function normalizeHistory(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      if (!entry || typeof entry !== "object") return null;
      const action = clip(entry.action, 20);
      const at = isoOrNull(entry.at);
      if (!action || !at) return null;
      return { action, keyId: clip(entry.keyId, 4), at };
    })
    .filter(Boolean)
    .slice(-HISTORY_LIMIT);
}

/** Check an unknown object from storage and return a clean record, or null. */
export function normalizeLicenceRecord(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (!licenceKeyValid(raw.key)) return null;
  const key = normalizeLicenceKey(raw.key);
  const agreedAt = isoOrNull(raw.agreedAt);
  const renewedAt = isoOrNull(raw.renewedAt) || isoOrNull(raw.issuedAt) || agreedAt;
  if (!agreedAt || !renewedAt) return null;
  const account = accountSnapshot(raw.account);
  const unlocked = raw.unlocked === true;
  return {
    v: 1,
    termsVersion: clip(raw.termsVersion, 12) || LICENCE_TERMS_VERSION,
    agreedAt,
    account,
    key,
    keyId: licenceKeyId(key),
    issuedAt: isoOrNull(raw.issuedAt) || renewedAt,
    renewedAt,
    unlocked,
    unlockedAt: unlocked ? isoOrNull(raw.unlockedAt) : null,
    history: normalizeHistory(raw.history),
  };
}

/** First key: created when the account accepts the safety agreement. */
export function createLicenceRecord(account, { now = Date.now(), key = generateLicenceKey() } = {}) {
  const snap = accountSnapshot(account);
  if (!snap || !licenceKeyValid(key)) return null;
  const at = isoFrom(now);
  const cleanKey = normalizeLicenceKey(key);
  const keyId = licenceKeyId(cleanKey);
  return {
    v: 1,
    termsVersion: LICENCE_TERMS_VERSION,
    agreedAt: at,
    account: snap,
    key: cleanKey,
    keyId,
    issuedAt: at,
    renewedAt: at,
    unlocked: false,
    unlockedAt: null,
    history: [{ action: "issued", keyId, at }],
  };
}

/* ---------- owner approvals (skip the cooldown once) ---------- */

/** Check one stored owner approval; returns a clean grant or null. */
export function normalizeGrant(raw) {
  if (!raw || typeof raw !== "object") return null;
  const at = isoOrNull(raw.at);
  const by = clip(raw.by, 24);
  if (!at || !by) return null;
  return { at, by, requestId: clip(raw.requestId, 64) };
}

/** Clean a whole approvals map; unknown or damaged entries are dropped. */
export function normalizeGrants(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out = {};
  for (const [accountId, grant] of Object.entries(raw)) {
    const id = clip(accountId, 64);
    const clean = normalizeGrant(grant);
    if (id && clean) out[id] = clean;
  }
  return out;
}

/* ---------- cooldown ---------- */

/**
 * One-week cooldown, counted from the last key creation (first key or renewal).
 * `waived` marks a one-time support approval by the owner that skips the wait.
 */
export function cooldownInfo(record, now = Date.now(), { waived = false } = {}) {
  const rec = normalizeLicenceRecord(record);
  if (!rec) return { active: false, remainingMs: 0, nextAt: "", canCreate: true, waived: false };
  if (waived === true) return { active: false, remainingMs: 0, nextAt: "", canCreate: true, waived: true };
  const anchor = Date.parse(rec.renewedAt || rec.issuedAt || rec.agreedAt || "");
  if (!Number.isFinite(anchor)) return { active: false, remainingMs: 0, nextAt: "", canCreate: true, waived: false };
  const end = anchor + LICENCE_COOLDOWN_MS;
  const remainingMs = Math.max(0, end - Number(now || 0));
  return {
    active: remainingMs > 0,
    remainingMs,
    nextAt: new Date(end).toISOString(),
    canCreate: remainingMs <= 0,
    waived: false,
  };
}

/** Human wording for a cooldown length, for example "6 days, 4 hours". */
export function formatCooldown(ms) {
  const total = Math.max(0, Math.ceil(Number(ms || 0) / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.max(1, Math.ceil((total % 3600) / 60));
  if (days > 0) return `${days} day${days === 1 ? "" : "s"}${hours ? `, ${hours} hour${hours === 1 ? "" : "s"}` : ""}`;
  if (hours > 0) return `${hours} hour${hours === 1 ? "" : "s"}`;
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

export function formatLicenceDate(value, locale) {
  const ms = typeof value === "number" ? value : Date.parse(value || "");
  if (!Number.isFinite(ms)) return "—";
  try {
    return new Date(ms).toLocaleDateString(locale || undefined, { year: "numeric", month: "short", day: "numeric" });
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

/* ---------- unlock and renewal ---------- */

/** Check an entered key against the account's current key. */
export function verifyLicenceKey(record, input) {
  const rec = normalizeLicenceRecord(record);
  if (!rec) return { ok: false, reason: "no-key" };
  const text = String(input == null ? "" : input).trim();
  if (!text) return { ok: false, reason: "empty" };
  if (!licenceKeyValid(text)) return { ok: false, reason: "format" };
  const key = normalizeLicenceKey(text);
  if (!constantTimeEqual(key, rec.key)) return { ok: false, reason: "mismatch" };
  return { ok: true, reason: "ok", keyId: rec.keyId };
}

/** Enter the right key: mark the account as unlocked in Refine AI on this PC. */
export function unlockLicence(record, input, now = Date.now()) {
  const rec = normalizeLicenceRecord(record);
  const check = verifyLicenceKey(rec, input);
  if (!check.ok) return check;
  return {
    ok: true,
    reason: "ok",
    record: { ...rec, unlocked: true, unlockedAt: isoFrom(now) },
  };
}

export function isLicenceUnlocked(record) {
  const rec = normalizeLicenceRecord(record);
  return Boolean(rec && rec.unlocked === true);
}

/**
 * Replace the key with a new one after the cooldown. The old key stops working
 * and Refine AI locks again until the new key is entered.
 */
export function regenerateLicence(record, account, { now = Date.now(), key = generateLicenceKey(), allowEarly = false } = {}) {
  const rec = normalizeLicenceRecord(record);
  if (!rec) return { ok: false, reason: "no-key" };
  const cd = cooldownInfo(rec, now);
  if (cd.active && allowEarly !== true) return { ok: false, reason: "cooldown", remainingMs: cd.remainingMs, nextAt: cd.nextAt };
  if (!licenceKeyValid(key)) return { ok: false, reason: "bad-key" };
  const fresh = normalizeLicenceKey(key);
  if (constantTimeEqual(fresh, rec.key)) return { ok: false, reason: "same-key" };
  const at = isoFrom(now);
  const snap = accountSnapshot(account) || rec.account;
  const keyId = licenceKeyId(fresh);
  const history = [...rec.history, { action: "renewed", keyId, at }].slice(-HISTORY_LIMIT);
  return {
    ok: true,
    record: {
      ...rec,
      account: snap,
      key: fresh,
      keyId,
      renewedAt: at,
      unlocked: false,
      unlockedAt: null,
      history,
    },
  };
}

/* ---------- audit details ---------- */

function who(record) {
  const snap = record?.account;
  if (!snap) return "unknown account";
  return `${snap.displayName} (@${snap.username}, ${ROLE_LABEL[snap.role] || "learner"})`;
}

export function licenceAuditEvent(action) {
  return { agree: "licence.agree", renew: "licence.renew", unlock: "licence.unlock", support: "licence.support" }[action] || "licence.activity";
}

/** Audit text for the activity log. It never contains the full key, only its last four characters. */
export function licenceAuditDetail(action, record, extra = {}) {
  const snap = record?.account || accountSnapshot(extra.account) || null;
  const rec = record ? { ...record, account: snap } : null;
  const keyId = rec?.keyId || "";
  let text = "";
  if (action === "agree") text = `Terms v${rec?.termsVersion || LICENCE_TERMS_VERSION} accepted; key ending ${keyId} issued for ${who(rec)}`;
  else if (action === "renew") text = `New key ending ${keyId} created for ${who(rec)}; old key ending ${extra.previousKeyId || "?"} retired, Refine AI locked again`;
  else if (action === "unlock") text = `Refine AI unlocked with key ending ${keyId} by ${who(rec)}`;
  else if (action === "support") {
    const reason = supportReasonLabel(extra.reason) || "Other";
    text = `Support message (${reason}) from ${who(rec)}: ${cleanSupportEvidence(extra.evidence).slice(0, SUPPORT_EVIDENCE_MAX)}`;
  } else text = clip(extra.detail, DETAIL_LIMIT);
  return clip(String(text).replace(/CCAI(?:[-\s]?[0-9A-Z]{4}){4}/gi, "[key hidden]"), DETAIL_LIMIT);
}

/* ---------- support requests ---------- */

export function cleanSupportEvidence(text) {
  return String(text == null ? "" : text).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
}

export function supportReasonLabel(id) {
  return SUPPORT_REASONS.find((entry) => entry.id === id)?.label || "";
}

/** Validate the support form and build a request that the owner reads in Admin → Support. */
export function createSupportRequest(input, account, record, { now = Date.now(), id } = {}) {
  const snap = accountSnapshot(account);
  if (!snap) return { ok: false, reason: "account", message: "Sign in to send a support message." };
  const reason = clip(input?.reason, 24);
  if (!supportReasonLabel(reason)) return { ok: false, reason: "reason", message: "Choose a reason." };
  const evidence = cleanSupportEvidence(input?.evidence).slice(0, SUPPORT_EVIDENCE_MAX);
  if (evidence.length < SUPPORT_EVIDENCE_MIN) {
    return { ok: false, reason: "evidence", message: `Add a short message with evidence (at least ${SUPPORT_EVIDENCE_MIN} characters).` };
  }
  const at = isoFrom(now);
  const cleanId = clip(id, 64) || `sup-${Number(now).toString(36)}-${hex(randomBytes(4))}`;
  return {
    ok: true,
    request: {
      id: cleanId,
      at,
      accountId: snap.id,
      username: snap.username,
      displayName: snap.displayName,
      role: snap.role,
      keyId: clip(record?.keyId, 4),
      reason,
      evidence,
      status: "open",
    },
  };
}

export function normalizeSupportStatus(status) {
  return status === "resolved" ? "resolved" : "open";
}

export function normalizeSupportRequest(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = clip(raw.id, 64);
  const at = isoOrNull(raw.at);
  const accountId = clip(raw.accountId, 64);
  const username = clip(raw.username, 24);
  const reason = clip(raw.reason, 24);
  if (!id || !at || !accountId || !username) return null;
  const evidence = cleanSupportEvidence(raw.evidence).slice(0, SUPPORT_EVIDENCE_MAX);
  if (!evidence) return null;
  return {
    id,
    at,
    accountId,
    username,
    displayName: clip(raw.displayName, 40) || username,
    role: raw.role === "owner" ? "owner" : "learner",
    keyId: clip(raw.keyId, 4),
    reason: supportReasonLabel(reason) ? reason : "other",
    evidence,
    status: normalizeSupportStatus(raw.status),
  };
}
