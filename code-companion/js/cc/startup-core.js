// Code Companion — pure helpers for the startup system check (no DOM, so Node can test them).
// The check runs on every launch and looks for tampering: app files that differ from the
// build manifest, a desktop shell that does not match this build, a debug hook inside
// the real shell, and licence data that was changed or damaged. In the desktop shell the
// raw file hashes come from the Rust side (startup_hashes), because the web view can
// re-serialise HTML that a page fetches. It is a local integrity check, not remote DRM:
// a determined attacker who edits the frontend can remove it.
import { APP_CODENAME, APP_NAME, APP_VERSION } from "./gate-core.js";
import {
  LICENCE_GRANTS_KEY, LICENCE_RECORD_PREFIX as LICENCE_STORE_PREFIX, LICENCE_SUPPORT_KEY,
  normalizeGrant, normalizeLicenceRecord, normalizeSupportRequest,
} from "./licence-core.js";

export { LICENCE_GRANTS_KEY, LICENCE_STORE_PREFIX, LICENCE_SUPPORT_KEY };

export const EXPECTED_IDENTIFIER = "com.codecompanion.app";

/** Shell identity this build expects. app_info must match it in the desktop shell. */
export function expectedShell() {
  return { name: APP_NAME, identifier: EXPECTED_IDENTIFIER, version: APP_VERSION, codename: APP_CODENAME };
}

export const STARTUP_STEPS = [
  { id: "integrity", label: "App files" },
  { id: "shell", label: "Desktop shell" },
  { id: "licence", label: "Licence data" },
  { id: "vault", label: "Local vault" },
  { id: "device", label: "This PC" },
];

/** Lower-case hex string for a byte array or ArrayBuffer. */
export function hex(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer || 0);
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}

/**
 * Gather the hash read for every manifest file. In the desktop shell the hashes come
 * from the Rust shell (startup_hashes). HTML files cannot be byte-compared there: Tauri
 * embeds them in a parsed, re-serialised form, so they count as unreadable (a note),
 * never as a mismatch. Without a shell hash (browser tab, preview, or a failed shell
 * call for scripts) the fetch fallback reads the file and hashes it with WebCrypto.
 */
export async function collectActualHashes(files, { inShell = false, fromShell = null, fetchHash = null, canHash = true } = {}) {
  const paths = files && typeof files === "object" ? Object.keys(files) : [];
  const actual = {};
  for (const path of paths) {
    if (inShell && /\.html?$/i.test(path)) {
      actual[path] = null;
      continue;
    }
    const shellHash = fromShell && typeof fromShell === "object" ? fromShell[path] : null;
    if (typeof shellHash === "string" && /^[0-9a-f]{64}$/i.test(shellHash)) {
      actual[path] = shellHash.toLowerCase();
      continue;
    }
    if (!canHash || typeof fetchHash !== "function") {
      actual[path] = null;
      continue;
    }
    try {
      const digest = await fetchHash(path);
      actual[path] = typeof digest === "string" && digest ? digest.toLowerCase() : null;
    } catch {
      actual[path] = null;
    }
  }
  return actual;
}

/**
 * Compare fetched file hashes with the build manifest attached to this build.
 * A missing or empty manifest is a failure (tamper evidence, not a silent pass).
 * A file that could not be read is only a warning; a readable file with a different
 * hash is a failure.
 */
export function evaluateIntegrity(manifest, actual) {
  const files = manifest && typeof manifest === "object" && manifest.files && typeof manifest.files === "object" ? manifest.files : null;
  const names = files ? Object.keys(files) : [];
  if (!names.length) {
    return { status: "fail", detail: "The build manifest is missing or empty.", mismatched: [], unreadable: [], checked: 0 };
  }
  const mismatched = [];
  const unreadable = [];
  for (const name of names) {
    const got = actual && typeof actual[name] === "string" ? actual[name].toLowerCase() : "";
    if (!got) unreadable.push(name);
    else if (got !== String(files[name] || "").toLowerCase()) mismatched.push(name);
  }
  if (mismatched.length) {
    const shown = mismatched.slice(0, 2).join(", ");
    const more = mismatched.length > 2 ? ` and ${mismatched.length - 2} more` : "";
    return {
      status: "fail",
      detail: `${mismatched.length} of ${names.length} app files differ from the build manifest (${shown}${more}).`,
      mismatched,
      unreadable,
      checked: names.length - unreadable.length,
    };
  }
  if (unreadable.length) {
    return {
      status: "warn",
      detail: `${unreadable.length} of ${names.length} app files could not be read; the rest match the build manifest.`,
      mismatched,
      unreadable,
      checked: names.length - unreadable.length,
    };
  }
  return { status: "ok", detail: `${names.length} app files match the build manifest.`, mismatched: [], unreadable: [], checked: names.length };
}

/** Check that the desktop shell that called us is the shell this build expects. */
export function evaluateShell(info, expected = {}) {
  if (!info || typeof info !== "object") {
    return { status: "info", detail: "No desktop shell in this browser preview.", problems: [] };
  }
  const problems = [];
  if (expected.name && info.name !== expected.name) problems.push("name");
  if (expected.identifier && info.identifier !== expected.identifier) problems.push("identifier");
  if (expected.version && info.version !== expected.version) problems.push("version");
  if (expected.codename && info.codename !== expected.codename) problems.push("codename");
  if (problems.length) {
    return { status: "fail", detail: `The desktop shell does not match this build (${problems.join(", ")}).`, problems };
  }
  const label = `${info.name || expected.name || "Code Companion"} ${info.version || expected.version || ""}${info.codename ? ` “${info.codename}”` : ""}`.trim();
  const profileNote = info.profile && info.profile !== "release" ? " · development build" : " · release build";
  return { status: "ok", detail: `${label}${profileNote}.`, problems: [] };
}

/**
 * Shell check with the context only the real desktop shell can provide: a preview debug
 * hook attached to the real shell is a failure, even when app_info looks normal.
 */
export function evaluateShellContext(info, expected = {}, context = {}) {
  if (context.isTauri && context.previewHook) {
    return { status: "fail", detail: "A preview debug hook is attached to the desktop app.", problems: ["preview-hook"] };
  }
  return evaluateShell(info, expected);
}

/** Validate every licence record, owner approval and support message stored on this PC. */
export function auditLicenceStore(storage) {
  const out = { records: 0, grants: 0, requests: 0, tampered: 0, status: "ok", detail: "" };
  if (!storage || typeof storage.getItem !== "function") {
    out.status = "warn";
    out.detail = "Local storage is not available.";
    return out;
  }
  const keys = [];
  try {
    const total = Number(storage.length || 0);
    for (let i = 0; i < total; i += 1) {
      const name = storage.key(i);
      if (typeof name === "string") keys.push(name);
    }
  } catch {
    out.status = "warn";
    out.detail = "Local storage could not be read.";
    return out;
  }
  const recordKeys = keys.filter((name) => name.startsWith(LICENCE_STORE_PREFIX));
  for (const key of recordKeys) {
    let parsed = null;
    try {
      const raw = storage.getItem(key);
      parsed = raw ? JSON.parse(raw) : null;
    } catch {
      parsed = null;
    }
    const record = normalizeLicenceRecord(parsed);
    let accountId = "";
    try { accountId = decodeURIComponent(key.slice(LICENCE_STORE_PREFIX.length)); } catch { accountId = ""; }
    // A stored keyId that no longer matches the stored key means the key was swapped by hand.
    const staleKeyId = Boolean(parsed && typeof parsed === "object" && parsed.keyId !== undefined && record && parsed.keyId !== record.keyId);
    if (!record || !accountId || record.account?.id !== accountId || staleKeyId) out.tampered += 1;
    else out.records += 1;
  }
  let grantsRaw = null;
  try { grantsRaw = storage.getItem(LICENCE_GRANTS_KEY); } catch { out.tampered += 1; }
  if (grantsRaw != null) {
    let map = null;
    try { map = JSON.parse(grantsRaw); } catch { map = null; }
    if (!map || typeof map !== "object" || Array.isArray(map)) out.tampered += 1;
    else {
      for (const [accountId, grant] of Object.entries(map)) {
        if (!accountId || !normalizeGrant(grant)) out.tampered += 1;
        else out.grants += 1;
      }
    }
  }
  let supportRaw = null;
  try { supportRaw = storage.getItem(LICENCE_SUPPORT_KEY); } catch { out.tampered += 1; }
  if (supportRaw != null) {
    let list = null;
    try { list = JSON.parse(supportRaw); } catch { list = null; }
    if (!Array.isArray(list)) out.tampered += 1;
    else {
      for (const entry of list) {
        if (normalizeSupportRequest(entry)) out.requests += 1;
        else out.tampered += 1;
      }
    }
  }
  if (out.tampered > 0) {
    out.status = "warn";
    out.detail = `${out.tampered} licence ${out.tampered === 1 ? "entry looks" : "entries look"} changed or damaged.`;
  } else {
    const bits = [];
    if (out.records) bits.push(`${out.records} key record${out.records === 1 ? "" : "s"}`);
    if (out.grants) bits.push(`${out.grants} approval${out.grants === 1 ? "" : "s"}`);
    if (out.requests) bits.push(`${out.requests} support message${out.requests === 1 ? "" : "s"}`);
    out.detail = bits.length ? `Licence data is intact (${bits.join(", ") || "empty"}).` : "No licence data on this PC yet.";
  }
  return out;
}

/** Describe this PC from the shell info and browser facts, without any network call. */
export function verifyDevice(info, nav = {}) {
  const platform = String(info?.platform || nav.platform || "unknown").replace(/-/g, " ");
  const arch = String(info?.arch || "unknown");
  const cores = Number(nav.cores);
  const memory = Number(nav.memoryGb);
  const bits = [platform, arch];
  if (Number.isFinite(cores) && cores > 0) bits.push(`${cores} logical cores`);
  if (Number.isFinite(memory) && memory > 0) bits.push(`about ${memory} GB RAM`);
  return {
    platform,
    arch,
    cores: Number.isFinite(cores) && cores > 0 ? cores : 0,
    memoryGb: Number.isFinite(memory) && memory > 0 ? memory : 0,
    detail: bits.join(" · "),
  };
}

/** Overall result: any failed check means the security check did not pass. */
export function startupVerdict(steps) {
  const list = Array.isArray(steps) ? steps : [];
  const fails = list.filter((step) => step.status === "fail").length;
  const warns = list.filter((step) => step.status === "warn").length;
  const passed = list.filter((step) => step.status === "ok").length;
  const summary = fails
    ? `Security check found ${fails} problem${fails === 1 ? "" : "s"}`
    : warns
      ? `Ready, with ${warns} note${warns === 1 ? "" : "s"}`
      : "All checks passed · opening your study desk…";
  return { ok: fails === 0, fails, warns, passed, summary };
}

/** First failed check, used to block Refine AI when the app was tampered with. */
export function tamperReason(report) {
  const bad = (report?.steps || []).find((step) => step && step.status === "fail");
  return bad ? String(bad.detail || "") : "";
}
