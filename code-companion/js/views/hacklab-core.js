// Pure, DOM-free helpers for the owner Security Lab view.
// Everything here is deterministic so it can be tested in Node.

export const KNOWN_CATEGORIES = ["auth", "vault", "input", "update", "session"];

export const LAB_CATEGORIES = [
  { id: "all", label: "All checks" },
  { id: "auth", label: "Auth" },
  { id: "vault", label: "Vault" },
  { id: "input", label: "Input" },
  { id: "update", label: "Updates" },
  { id: "session", label: "Sessions" },
];

export const CATEGORY_LABELS = {
  auth: "Auth",
  vault: "Vault",
  input: "Input",
  update: "Updates",
  session: "Sessions",
};

export const SEVERITY_LABELS = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
};

const SEVERITY_WEIGHT = { critical: 4, high: 3, medium: 2, low: 1 };

// Lines shown in the scanning panel while the real suite is running. They name
// the real categories the backend tests; they never claim a result.
export const RUN_LINES = [
  "Running auth checks: hashing, policy, lockout, recovery codes",
  "Running session checks: token entropy and forged tokens",
  "Running vault checks: integrity and tamper detection",
  "Running input checks: injection and hostile strings",
  "Running update checks: file paths, hashes and feed parsing",
];

export function scanLine(index) {
  const i = Number.isFinite(Number(index)) ? Math.floor(Number(index)) : 0;
  return RUN_LINES[((i % RUN_LINES.length) + RUN_LINES.length) % RUN_LINES.length];
}

export function clampScore(score) {
  const n = Number(score);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

/** Score band for the ring and the headline label. */
export function scoreBand(score) {
  const n = clampScore(score);
  if (n >= 90) return { id: "high", label: "Hardened", tone: "good" };
  if (n >= 70) return { id: "mid", label: "Solid", tone: "warn" };
  return { id: "low", label: "Needs work", tone: "bad" };
}

export function scoreTone(score) {
  return scoreBand(score).tone;
}

export function statusTone(status) {
  if (status === "pass") return "good";
  if (status === "warn") return "warn";
  return "bad";
}

export function statusLabel(status) {
  if (status === "pass") return "Pass";
  if (status === "warn") return "Warning";
  return "Fail";
}

export function statusIcon(status) {
  if (status === "pass") return "check";
  if (status === "warn") return "alert";
  return "x";
}

export function normalizeResult(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const status = r.status === "pass" || r.status === "warn" || r.status === "fail" ? r.status : "fail";
  const severity = SEVERITY_LABELS[r.severity] ? r.severity : "medium";
  const category = KNOWN_CATEGORIES.includes(r.category) ? r.category : (r.category ? String(r.category) : "auth");
  const evidence = Array.isArray(r.evidence) ? r.evidence.map((line) => String(line)).filter(Boolean) : [];
  return {
    id: String(r.id || ""),
    name: String(r.name || "Untitled check"),
    category,
    severity,
    status,
    summary: String(r.summary || ""),
    detail: String(r.detail || ""),
    evidence,
    durationMs: Math.max(0, Number(r.durationMs) || 0),
  };
}

/** Weighted score from real results: pass = full, warn = half, fail = zero. */
export function computeScore(results) {
  const list = Array.isArray(results) ? results : [];
  let total = 0;
  let earned = 0;
  for (const r of list) {
    const w = SEVERITY_WEIGHT[r.severity] || 2;
    total += w;
    earned += w * (r.status === "pass" ? 1 : r.status === "warn" ? 0.5 : 0);
  }
  return total ? Math.round((earned / total) * 100) : 0;
}

export function normalizeReport(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const results = Array.isArray(r.results) ? r.results.map(normalizeResult) : [];
  const passed = results.filter((x) => x.status === "pass").length;
  const warned = results.filter((x) => x.status === "warn").length;
  const failed = results.filter((x) => x.status === "fail").length;
  const rawScore = Number(r.score);
  return {
    runId: String(r.runId || ""),
    startedAt: r.startedAt || null,
    finishedAt: r.finishedAt || null,
    durationMs: Math.max(0, Number(r.durationMs) || 0),
    score: r.score != null && Number.isFinite(rawScore) ? clampScore(rawScore) : computeScore(results),
    passed,
    warned,
    failed,
    results,
  };
}

export function filterResults(results, category = "all") {
  const list = Array.isArray(results) ? results : [];
  if (!category || category === "all") return list.slice();
  return list.filter((r) => r.category === category);
}

/** Counts per filter chip, including every known category (zero when empty). */
export function categoryCounts(results) {
  const list = Array.isArray(results) ? results : [];
  const counts = { all: list.length };
  for (const id of KNOWN_CATEGORIES) counts[id] = 0;
  for (const r of list) {
    const id = r.category || "auth";
    counts[id] = (counts[id] || 0) + 1;
  }
  return counts;
}

export function summarizeReport(report) {
  const results = Array.isArray(report?.results) ? report.results : [];
  const total = results.length;
  if (!total) return "No checks have run yet.";
  const passed = report.passed ?? results.filter((r) => r.status === "pass").length;
  const warned = report.warned ?? results.filter((r) => r.status === "warn").length;
  const failed = report.failed ?? results.filter((r) => r.status === "fail").length;
  let text = `${passed} of ${total} ${total === 1 ? "check" : "checks"} passed`;
  if (warned) text += `, ${warned} warning${warned === 1 ? "" : "s"}`;
  if (failed) text += `, ${failed} failed`;
  return text;
}

export function formatDuration(ms) {
  const n = Math.max(0, Number(ms) || 0);
  if (n < 1000) return `${Math.round(n)} ms`;
  if (n < 60000) return `${(n / 1000).toFixed(1)} s`;
  const m = Math.floor(n / 60000);
  const s = Math.round((n % 60000) / 1000);
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

export function formatWhen(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Delay for the staggered reveal of real results (ms). */
export function revealDelay(index, step = 70, max = 700) {
  const i = Math.max(0, Number(index) || 0);
  return Math.min(i * step, max);
}

export function reportFilename(report) {
  const when = new Date(report?.finishedAt || report?.startedAt || Date.now());
  const d = Number.isNaN(when.getTime()) ? new Date() : when;
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  return `code-companion-security-${stamp}.json`;
}

/** Friendly copy for invoke errors shown in the lab. */
export function errorCopy(error) {
  const code = String(error?.code || "");
  const message = String(error?.message || "");
  if (code === "UNAUTHENTICATED" || code === "SESSION_EXPIRED") {
    return {
      title: "Your session has ended",
      text: "For safety, owner actions need a fresh sign-in. Lock the app, sign in again, then rerun the checks.",
      account: true,
    };
  }
  if (code === "FORBIDDEN") {
    return {
      title: "Only the owner can run the Security Lab",
      text: "Sign in with the owner account to run security checks.",
      account: true,
    };
  }
  if (code === "NO_DESKTOP") {
    return {
      title: "Open the Code Companion desktop app",
      text: "The Security Lab runs real checks inside the desktop app. This browser tab is only a preview.",
      account: false,
    };
  }
  return {
    title: "The security checks could not run",
    text: message || "Something went wrong before the checks finished. Nothing was changed.",
    account: false,
  };
}
