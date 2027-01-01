// Code Companion — pure core for Admin → Tests: simulated piracy detection tests.
// Every test feeds an in-memory fake into the app's own pure detectors: a patched file
// hash, an empty manifest, a forged desktop shell, a preview hook, a swapped licence key,
// a forged owner approval and a tampered startup report. Nothing on this PC is changed:
// no real file, licence record, approval, account or browser storage is read or written
// by a test. Case files are kept separately under PIRACY_CASES_KEY when the caller saves
// a caught result.
import { APP_CODENAME, APP_VERSION } from "./gate-core.js";
import { BUILD_INTEGRITY } from "./build-integrity.js";
import { auditLicenceStore, evaluateIntegrity, evaluateShell, evaluateShellContext, expectedShell, tamperReason } from "./startup-core.js";
import { LICENCE_GRANTS_KEY, LICENCE_RECORD_PREFIX, createLicenceRecord, generateLicenceKey } from "./licence-core.js";

export const PIRACY_CASES_KEY = "code-companion.piracy.cases";
export const PIRACY_CASE_LIMIT = 25;
const DETAIL_LIMIT = 300;
const CASE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const PIRACY_SCENARIOS = [
  {
    id: "cracked-file",
    label: "Cracked app file",
    summary: "A patched js/app.js with a different hash, like a modified copy of the app.",
    detector: "App files",
    severity: "block",
  },
  {
    id: "wiped-manifest",
    label: "Wiped build manifest",
    summary: "An empty manifest, like a build that removed the file check.",
    detector: "App files",
    severity: "block",
  },
  {
    id: "forged-shell",
    label: "Forged desktop shell",
    summary: "A shell that reports the wrong version and codename.",
    detector: "Desktop shell",
    severity: "block",
  },
  {
    id: "preview-hook",
    label: "Preview hook in the real shell",
    summary: "A debug preview hook attached inside the real desktop shell.",
    detector: "Desktop shell",
    severity: "block",
  },
  {
    id: "swapped-key",
    label: "Swapped licence key",
    summary: "A licence record whose key was replaced by hand while the old key id stayed.",
    detector: "Licence data",
    severity: "flag",
  },
  {
    id: "forged-approval",
    label: "Forged owner approval",
    summary: "A hand-written approval entry with missing details.",
    detector: "Licence data",
    severity: "flag",
  },
  {
    id: "unlock-bypass",
    label: "Forced Refine AI unlock",
    summary: "A tampered startup report pushed into the Refine AI lock.",
    detector: "Refine AI lock",
    severity: "block",
  },
];

/* ---------- small helpers ---------- */

function clip(value, max) {
  return String(value == null ? "" : value).replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);
}

/** Tiny in-memory Storage stand-in for the licence store audit. */
function memoryStorage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return {
    get length() { return map.size; },
    key(index) { return [...map.keys()][index] ?? null; },
    getItem(name) { return map.has(name) ? map.get(name) : null; },
    setItem(name, value) { map.set(name, String(value)); },
    removeItem(name) { map.delete(name); },
  };
}

function shellExpected(ctx = {}) {
  return {
    ...expectedShell(),
    ...(ctx && typeof ctx.expected === "object" && ctx.expected ? ctx.expected : {}),
  };
}

function manifestFiles() {
  return BUILD_INTEGRITY && typeof BUILD_INTEGRITY === "object" && BUILD_INTEGRITY.files && typeof BUILD_INTEGRITY.files === "object"
    ? BUILD_INTEGRITY.files
    : {};
}

/* ---------- scenarios (fake inputs -> real detectors) ---------- */

function crackedFile() {
  const files = manifestFiles();
  const names = Object.keys(files);
  const target = names.includes("js/app.js") ? "js/app.js" : (names[0] || "js/app.js");
  const actual = { ...files, [target]: "0".repeat(64) };
  const result = evaluateIntegrity(BUILD_INTEGRITY, actual);
  const caught = result.status === "fail" && Array.isArray(result.mismatched) && result.mismatched.includes(target);
  return {
    caught,
    detail: result.detail,
    checks: [{ name: "App files", status: result.status, detail: result.detail }],
  };
}

function wipedManifest() {
  const result = evaluateIntegrity({ files: {} }, {});
  const caught = result.status === "fail" && /missing or empty/i.test(String(result.detail || ""));
  return {
    caught,
    detail: result.detail,
    checks: [{ name: "App files", status: result.status, detail: result.detail }],
  };
}

function forgedShell(ctx) {
  const expected = shellExpected(ctx);
  const info = {
    name: expected.name,
    identifier: "com.codecompanion.app",
    version: "9.9.9",
    codename: "Larch",
    profile: "release",
  };
  const result = evaluateShell(info, expected);
  const caught = result.status === "fail" && Array.isArray(result.problems) && result.problems.includes("version");
  return {
    caught,
    detail: result.detail,
    checks: [{ name: "Desktop shell", status: result.status, detail: result.detail }],
  };
}

function previewHook(ctx) {
  const expected = shellExpected(ctx);
  const info = {
    name: expected.name,
    identifier: expected.identifier,
    version: expected.version,
    codename: expected.codename,
    profile: "release",
  };
  // Only the real shell can carry a preview hook: the browser preview is marked with a shim.
  const result = evaluateShellContext(info, expected, { isTauri: true, previewHook: true });
  const caught = result.status === "fail" && Array.isArray(result.problems) && result.problems.includes("preview-hook");
  return {
    caught,
    detail: result.detail,
    checks: [{ name: "Desktop shell", status: result.status, detail: result.detail }],
  };
}

function swappedKey() {
  const account = { id: "acc_pirate", username: "pirate", displayName: "Pirate Copy", role: "learner" };
  const now = Date.parse("2026-12-31T12:00:00.000Z");
  const record = createLicenceRecord(account, { key: generateLicenceKey(), now });
  if (!record) return { caught: false, detail: "The fake licence record could not be built.", checks: [] };
  let otherKey = generateLicenceKey();
  let guard = 0;
  while (otherKey === record.key && guard < 5) {
    otherKey = generateLicenceKey();
    guard += 1;
  }
  // Replace the key by hand but keep the old keyId, like a cracked licence file.
  const tampered = { ...record, key: otherKey };
  const store = memoryStorage({
    [`${LICENCE_RECORD_PREFIX}${encodeURIComponent(account.id)}`]: JSON.stringify(tampered),
  });
  const out = auditLicenceStore(store);
  const caught = out.tampered > 0;
  return {
    caught,
    detail: out.detail,
    checks: [{ name: "Licence data", status: out.status, detail: out.detail }],
  };
}

function forgedApproval() {
  const store = memoryStorage({
    [LICENCE_GRANTS_KEY]: JSON.stringify({ acc_fake: { at: "", by: "" } }),
  });
  const out = auditLicenceStore(store);
  const caught = out.tampered > 0;
  return {
    caught,
    detail: out.detail,
    checks: [{ name: "Licence data", status: out.status, detail: out.detail }],
  };
}

function unlockBypass() {
  const count = Object.keys(manifestFiles()).length || 1;
  const report = {
    steps: [
      {
        id: "integrity",
        label: "App files",
        status: "fail",
        detail: `1 of ${count} app files differ from the build manifest (js/app.js).`,
      },
    ],
  };
  const reason = tamperReason(report);
  const caught = reason.length > 0;
  const detail = `Refine AI stays locked: ${reason}`;
  return {
    caught,
    detail,
    checks: [{ name: "Refine AI lock", status: caught ? "fail" : "ok", detail }],
  };
}

const RUNNERS = {
  "cracked-file": crackedFile,
  "wiped-manifest": wipedManifest,
  "forged-shell": forgedShell,
  "preview-hook": previewHook,
  "swapped-key": swappedKey,
  "forged-approval": forgedApproval,
  "unlock-bypass": unlockBypass,
};

/**
 * Run one simulated piracy test. Caught means the app's own detector flagged the fake.
 * Never throws and never touches real files, accounts or storage.
 */
export function runPiracyScenario(id, ctx = {}) {
  const meta = PIRACY_SCENARIOS.find((scenario) => scenario.id === id);
  if (!meta) {
    return {
      id: String(id == null ? "" : id),
      label: String(id == null ? "Unknown" : id),
      summary: "",
      detector: "",
      severity: "flag",
      caught: false,
      detail: "Unknown test.",
      checks: [],
    };
  }
  try {
    const out = RUNNERS[id](ctx || {}) || {};
    const caught = out.caught === true;
    const detail = clip(out.detail, DETAIL_LIMIT);
    const checks = Array.isArray(out.checks)
      ? out.checks.map((check) => ({
        name: clip(check && check.name, 40),
        status: clip(check && check.status, 12) || "ok",
        detail: clip(check && check.detail, DETAIL_LIMIT),
      }))
      : [];
    return { ...meta, caught, detail, checks };
  } catch (error) {
    const message = clip(error && error.message ? error.message : error, 200) || "unknown error";
    return { ...meta, caught: false, detail: `The test could not run: ${message}`, checks: [] };
  }
}

/* ---------- case files ---------- */

function newPiracyCaseId(random = Math.random) {
  let body = "";
  for (let i = 0; i < 6; i += 1) {
    const roll = Number(random());
    const value = Number.isFinite(roll) ? roll : 0;
    const index = Math.min(CASE_ALPHABET.length - 1, Math.max(0, Math.floor(Math.abs(value) * CASE_ALPHABET.length)));
    body += CASE_ALPHABET[index];
  }
  return `CC-${body}`;
}

/** Turn a caught test result and the signed-in person into a case record. */
export function createPiracyCase({ result, user, device, now = Date.now(), id } = {}) {
  const res = result && typeof result === "object" ? result : {};
  const u = user && typeof user === "object" ? user : {};
  const d = device && typeof device === "object" ? device : {};
  const stamp = Number(now);
  const cores = Number(d.cores);
  const memoryGb = Number(d.memoryGb);
  const role = u.role === "owner" ? "owner" : "learner";
  return {
    id: clip(id, 24) || newPiracyCaseId(),
    at: new Date(Number.isFinite(stamp) ? stamp : Date.now()).toISOString(),
    simulated: true,
    auditLogged: false,
    testId: clip(res.id, 40),
    testLabel: clip(res.label || res.id, 60),
    severity: res.severity === "block" ? "block" : "flag",
    detector: clip(res.detector, 40),
    caught: res.caught === true,
    detail: clip(res.detail, DETAIL_LIMIT),
    name: clip(u.displayName || u.username || "Unknown", 60) || "Unknown",
    username: clip(u.username, 24),
    accountId: clip(u.id, 64),
    role,
    platform: clip(d.platform || "unknown", 40) || "unknown",
    arch: clip(d.arch, 24),
    cores: Number.isFinite(cores) && cores > 0 ? cores : 0,
    memoryGb: Number.isFinite(memoryGb) && memoryGb > 0 ? memoryGb : 0,
    device: clip(d.detail, 160),
    appVersion: APP_VERSION,
    codename: APP_CODENAME,
  };
}

function pickStorage(storage) {
  if (storage !== undefined) return storage;
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

/** Read saved case files, newest first. Returns [] when storage is missing or damaged. */
export function readPiracyCases(storage) {
  const store = pickStorage(storage);
  if (!store || typeof store.getItem !== "function") return [];
  try {
    const raw = store.getItem(PIRACY_CASES_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter((item) => item && typeof item === "object" && !Array.isArray(item));
  } catch {
    return [];
  }
}

/** Save a case file (newest first, at most PIRACY_CASE_LIMIT). Returns the record or null. */
export function savePiracyCase(record, storage) {
  if (!record || typeof record !== "object" || Array.isArray(record)) return null;
  const store = pickStorage(storage);
  if (!store || typeof store.setItem !== "function") return null;
  try {
    const existing = readPiracyCases(store).filter((item) => item.id !== record.id);
    const next = [record, ...existing].slice(0, PIRACY_CASE_LIMIT);
    store.setItem(PIRACY_CASES_KEY, JSON.stringify(next));
    return record;
  } catch {
    return null;
  }
}

/** Find one saved case file by its id, or null. */
export function findPiracyCase(id, storage) {
  if (typeof id !== "string" || !id) return null;
  return readPiracyCases(storage).find((item) => item.id === id) || null;
}

/** Remove every saved case file. Returns true when the storage accepted the removal. */
export function clearPiracyCases(storage) {
  const store = pickStorage(storage);
  if (!store || typeof store.removeItem !== "function") return false;
  try {
    store.removeItem(PIRACY_CASES_KEY);
    return true;
  } catch {
    return false;
  }
}
