import { downloadErrorText, installErrorText } from "../cc/gate-core.js";

// Pure, DOM-free helpers for the owner Updates view (admin "Updates" tab).

export const CHANNELS = [
  { id: "stable", label: "Stable" },
  { id: "beta", label: "Beta" },
];

export function channelLabel(id) {
  const found = CHANNELS.find((c) => c.id === id);
  if (found) return found.label;
  const value = String(id || "stable");
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Compact byte size, e.g. "42 MB". Empty string for missing or zero values. */
export function formatSize(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  if (n < 1024 * 1024 * 1024) {
    const mb = n / (1024 * 1024);
    return `${mb >= 100 ? Math.round(mb) : mb.toFixed(1).replace(/\.0$/, "")} MB`;
  }
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** "2027-01-10" → "Jan 10, 2027". Unknown formats are returned as written. */
export function formatPublished(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (!m) return raw;
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function formatWhen(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Feed addresses: https anywhere, plain http only for localhost. */
export function validateFeedUrl(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return { ok: false, message: "Enter the address of an update feed." };
  let url = null;
  try { url = new URL(raw); } catch { return { ok: false, message: "That does not look like a web address. Use https://…" }; }
  if (url.protocol === "https:") return { ok: true, value: url.href };
  const host = url.hostname.toLowerCase();
  if (url.protocol === "http:" && (host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1")) {
    return { ok: true, value: url.href };
  }
  return { ok: false, message: "Use an https:// address. http:// is allowed only for localhost." };
}

/** `"Ember" · Published 2027-01-10 · 42 MB` (missing parts are dropped). */
export function releaseMeta(release) {
  if (!release || typeof release !== "object") return "";
  const parts = [];
  if (release.codename) parts.push(`"${release.codename}"`);
  if (release.published) parts.push(`Published ${release.published}`);
  const size = formatSize(release.sizeBytes);
  if (size) parts.push(size);
  return parts.join(" · ");
}

/** Banner view-model for a check result (available / up_to_date / error). */
export function checkBanner(check, { currentVersion = "", channel = "stable" } = {}) {
  if (!check || typeof check !== "object") return null;
  const latest = check.latest && typeof check.latest === "object" ? check.latest : null;
  const version = String(latest?.version || "");
  if (check.status === "available" && latest) {
    const bits = [
      latest.codename ? `"${latest.codename}"` : "",
      latest.published ? `Published ${latest.published}` : "",
      formatSize(latest.sizeBytes),
    ].filter(Boolean);
    return {
      tone: "info",
      icon: "sparkle",
      title: `Version ${version} is available`,
      text: bits.length ? bits.join(" · ") : "A newer version is ready in the update feed.",
    };
  }
  if (check.status === "up_to_date") {
    if (check.skipped && version) {
      return {
        tone: "info",
        icon: "info",
        title: `Version ${version} is skipped`,
        text: "Launch checks will ignore this version. A newer release will still be offered.",
      };
    }
    const current = currentVersion || check.currentVersion || "";
    return {
      tone: "good",
      icon: "check",
      title: "You are on the latest version",
      text: `Code Companion ${current} is the newest ${channel} release.`.replace(/\s+/g, " ").trim(),
    };
  }
  if (check.status === "error") {
    const offline = check.errorCode === "NETWORK";
    return {
      tone: "bad",
      icon: offline ? "globe" : "alert",
      title: offline ? "Could not reach the update server" : "Could not check for updates",
      text: check.error || "The update feed could not be read. Try again in a moment.",
    };
  }
  return null;
}

/**
 * Build the smallest update_prefs patch from a form draft.
 * Returns { patch, error }. `error` is a message for the feed address field.
 */
export function prefsPatch(state, draft = {}) {
  const s = state && typeof state === "object" ? state : {};
  const patch = {};
  let error = null;
  const rawFeed = String(draft.feedUrl ?? s.feedUrl ?? "").trim();
  if (rawFeed !== String(s.feedUrl ?? "").trim()) {
    const checked = validateFeedUrl(rawFeed);
    if (!checked.ok) error = checked.message;
    else patch.feedUrl = checked.value;
  }
  if (draft.channel && draft.channel !== s.channel) patch.channel = draft.channel;
  if (draft.autoCheck !== undefined && Boolean(draft.autoCheck) !== Boolean(s.autoCheck)) {
    patch.autoCheck = Boolean(draft.autoCheck);
  }
  return { patch, error };
}

/** Extra, honest guidance for download / install errors. */
export function errorAdvice(error) {
  const code = String(error?.code || "");
  if (code === "NO_DESKTOP") return "Updates are installed by the Code Companion desktop app. This browser tab is only a preview.";
  if (code === "UNSAFE_PATH") return installErrorText(error);
  if (["HASH_MISMATCH", "NETWORK", "TOO_LARGE", "FORBIDDEN", "UNAUTHENTICATED", "SESSION_EXPIRED"].includes(code)) {
    return downloadErrorText(error);
  }
  if (code === "BAD_FEED" && !error?.message) return downloadErrorText(error);
  return error?.message ? String(error.message) : "Something went wrong. Nothing was installed.";
}

/** Which path to hand to update_install for a completed download. */
export function installPathFor(result) {
  if (!result || typeof result !== "object") return "";
  if (result.staged && result.staged.dir) return String(result.staged.dir);
  return result.path ? String(result.path) : "";
}

export function downloadSteps(dl) {
  const stage = dl?.stage || "idle";
  const done = new Set();
  let active = null;
  if (stage === "downloading") active = "download";
  else if (stage === "staged" || stage === "installer" || stage === "file") {
    done.add("download");
    done.add("verify");
  } else if (stage === "installing") {
    done.add("download");
    done.add("verify");
    active = "install";
  }
  return [
    { id: "download", label: "Download" },
    { id: "verify", label: "SHA-256" },
    { id: "install", label: "Install" },
  ].map((step) => ({
    ...step,
    state: done.has(step.id) ? "done" : active === step.id ? "active" : "todo",
  }));
}

/**
 * View-model for the download / install status panel.
 * dl = { stage, result?, error?, installer?, retry?, title? }
 * stage: idle | downloading | staged | installer | file | installing | error
 */
export function downloadModel(dl) {
  const stage = dl?.stage || "idle";
  const result = dl?.result || null;
  const fileName = result?.fileName || "The update package";
  if (stage === "downloading") {
    return {
      tone: "info",
      icon: "download",
      title: "Downloading and checking the file…",
      text: "Code Companion fetches the package, then compares its SHA-256 fingerprint with the value in the update feed. Nothing is installed until both match.",
      spin: true,
      action: null,
    };
  }
  if (stage === "staged") {
    return {
      tone: "good",
      icon: "check",
      title: "Update verified and ready",
      text: `${fileName} passed its SHA-256 check. Code Companion will close, swap its files and restart.`,
      spin: false,
      action: "restart",
    };
  }
  if (stage === "installer") {
    return {
      tone: "good",
      icon: "check",
      title: "Installer downloaded and verified",
      text: `${fileName} passed its SHA-256 check. It will open so you can finish installing.`,
      spin: false,
      action: "installer",
    };
  }
  if (stage === "file") {
    return {
      tone: "good",
      icon: "check",
      title: "Download verified",
      text: `${fileName} was saved in the updates folder. This package has no automatic installer.`,
      spin: false,
      action: null,
    };
  }
  if (stage === "installing") {
    const installer = dl?.installer === true;
    return {
      tone: "info",
      icon: "refresh",
      title: installer ? "Opening the installer…" : "Restarting Code Companion…",
      text: installer ? "The installer will open in a moment." : "The app closes for a few seconds while the update is applied, then reopens by itself.",
      spin: true,
      action: null,
    };
  }
  if (stage === "error") {
    return {
      tone: "bad",
      icon: "alert",
      title: dl?.title || "The update could not be installed",
      text: errorAdvice(dl?.error),
      spin: false,
      action: dl?.retry === "download" || dl?.retry === "install" ? "retry-download" : null,
    };
  }
  return null;
}
