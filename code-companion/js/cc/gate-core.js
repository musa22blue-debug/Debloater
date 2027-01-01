// Code Companion — pure helpers for the account gate, onboarding and update dialog.
// No DOM access here, so Node can import and test this file directly.
import { formatBytes } from "./bridge.js";

export const APP_NAME = "Code Companion";
export const APP_VERSION = "2.9.0";
export const APP_CODENAME = "Jasper";

export const AVATAR_COLORS = ["violet", "teal", "amber", "rose", "sky", "lime", "ink"];

export const USERNAME_RE = /^[a-z0-9][a-z0-9_.-]{2,23}$/;
export const RECOVERY_RE = /^CC(-[0-9A-HJKMNP-TV-Z]{4}){3}$/;
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export const COMMON_PASSWORDS = [
  "password", "password1", "password12", "password123", "password1234", "passw0rd", "p@ssw0rd", "p@ssword",
  "1234567890", "123456789", "12345678", "12345678910", "0123456789", "1111111111", "0000000000",
  "qwerty1234", "qwertyuiop", "qwerty12345", "1q2w3e4r5t", "1qaz2wsx3edc", "zaq12wsx", "asdfghjkl1",
  "iloveyou1", "iloveyou12", "welcome123", "letmein123", "admin12345", "administrator", "abc1234567",
  "monkey1234", "dragon1234", "sunshine12", "princess12", "football12", "baseball12", "superman12",
  "trustno1234", "changeme123", "computer12", "internet12", "freedom123", "whatever12", "starwars12",
];

export const VIBE_PRESETS = [
  {
    id: "studio", name: "Studio", blurb: "Warm paper, violet ink, serif headings.",
    theme: "light", accent: "violet", background: "aurora", fontStyle: "editorial",
    swatches: ["#f4f0e6", "#5b4bdd", "#ef9327"],
  },
  {
    id: "midnight", name: "Midnight", blurb: "Deep navy, sea-glass teal, clean type.",
    theme: "dark", accent: "cyan", background: "aurora", fontStyle: "clean",
    swatches: ["#0d1022", "#5fd8c2", "#7c6bff"],
  },
  {
    id: "paper", name: "Paper", blurb: "Sun-baked cream, amber ink, bookish serif.",
    theme: "light", accent: "amber", background: "dune", fontStyle: "literary",
    swatches: ["#f4ecdc", "#b86f05", "#c8553d"],
  },
  {
    id: "neon", name: "Neon", blurb: "Plum dusk, rose glow, technical mono.",
    theme: "dark", accent: "rose", background: "dusk", fontStyle: "technical",
    swatches: ["#140f26", "#df3f7c", "#5fdbe8"],
  },
  {
    id: "ocean", name: "Ocean", blurb: "Deep tide blue, sea-glass teal, clean type.",
    theme: "dark", accent: "cyan", background: "tide", fontStyle: "clean",
    swatches: ["#071b28", "#5fd8c2", "#3b82d6"],
  },
  {
    id: "sakura", name: "Sakura", blurb: "Blossom pink, plum ink, soft serif headings.",
    theme: "light", accent: "rose", background: "bloom", fontStyle: "editorial",
    swatches: ["#fbf1f5", "#c94f86", "#7c5cd6"],
  },
  {
    id: "forest", name: "Forest", blurb: "Pine shade, moss green, bookish serif.",
    theme: "dark", accent: "mint", background: "mint", fontStyle: "literary",
    swatches: ["#0e1a15", "#58c9a4", "#d9c27a"],
  },
  {
    id: "ember", name: "Ember", blurb: "Campfire night, ember orange, technical mono.",
    theme: "dark", accent: "peach", background: "ember", fontStyle: "technical",
    swatches: ["#1a1110", "#f08a4b", "#ffd28a"],
  },
];

export const GOAL_CHOICES = [
  { id: "python", label: "Python path", icon: "book" },
  { id: "godot", label: "Godot games", icon: "cube" },
  { id: "interview", label: "Interview prep", icon: "target" },
  { id: "explore", label: "Just exploring", icon: "rocket" },
];

export const DAILY_GOALS = [10, 20, 30, 45];

export const STEP_TITLES = ["Welcome", "Account", "Recovery", "Style", "Ready"];
export const STEP_COUNT = STEP_TITLES.length;

/* ---------- usernames & names ---------- */

export function normalizeUsername(value) {
  return String(value == null ? "" : value).trim().toLowerCase();
}

export function usernameIssue(value) {
  const name = normalizeUsername(value);
  if (!name) return "Pick a username.";
  if (name.length < 3) return "Use at least 3 characters.";
  if (name.length > 24) return "Use 24 characters or fewer.";
  if (!USERNAME_RE.test(name)) return "Use lowercase letters, numbers, dots, dashes or underscores, and start with a letter or number.";
  return null;
}

export function displayNameIssue(value) {
  const name = String(value == null ? "" : value).replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!name) return "Add the name you want to see in the app.";
  if (name.length > 40) return "Use 40 characters or fewer.";
  return null;
}

export function cleanDisplayName(value) {
  return String(value == null ? "" : value).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 40);
}

/* ---------- passwords ---------- */

/** Rule-by-rule check that mirrors the Rust validator (Rust stays authoritative). */
export function passwordChecks(password, { username = "" } = {}) {
  const value = String(password == null ? "" : password);
  const lower = value.toLowerCase();
  const user = normalizeUsername(username);
  const checks = {
    length: value.length >= 10 && value.length <= 128,
    letter: /[A-Za-z]/.test(value),
    number: /\d/.test(value),
    notCommon: value.length > 0 && !COMMON_PASSWORDS.includes(lower) && !COMMON_PASSWORDS.includes(lower.replace(/[0-9!@#$%^&*._-]+$/, "")),
    noUsername: !(user.length >= 3 && lower.includes(user)),
  };
  checks.ok = checks.length && checks.letter && checks.number && checks.notCommon && checks.noUsername;
  return checks;
}

/** First problem with a password, or null when it passes every rule. */
export function passwordIssue(password, opts = {}) {
  const value = String(password == null ? "" : password);
  if (!value) return "Choose a password.";
  const checks = passwordChecks(value, opts);
  if (checks.ok) return null;
  if (!checks.length) return value.length > 128 ? "Use 128 characters or fewer." : "Use at least 10 characters.";
  if (!checks.letter) return "Add at least one letter.";
  if (!checks.number) return "Add at least one number.";
  if (!checks.notCommon) return "That password is too common. Pick something less guessable.";
  if (!checks.noUsername) return "Do not include your username in the password.";
  return "Choose a stronger password.";
}

/** 0 (empty) to 4 (strong). */
export function passwordScore(password, opts = {}) {
  const value = String(password == null ? "" : password);
  if (!value) return 0;
  const checks = passwordChecks(value, opts);
  const met = [checks.length, checks.letter, checks.number].filter(Boolean).length;
  if (!checks.ok) return met <= 1 ? 1 : 2;
  const bonus = value.length >= 14 || /[^A-Za-z0-9]/.test(value) || (/[a-z]/.test(value) && /[A-Z]/.test(value));
  return bonus ? 4 : 3;
}

export const PASSWORD_SCORE_LABELS = ["", "Weak", "Okay", "Good", "Strong"];

/* ---------- recovery codes ---------- */

/** Format any typed value into the CC-XXXX-XXXX-XXXX shape (best effort while typing). */
export function normalizeRecoveryCode(raw) {
  let text = String(raw == null ? "" : raw).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (text.startsWith("CC")) text = text.slice(2);
  text = text.replace(/[ILOU]/g, (ch) => ({ I: "1", L: "1", O: "0", U: "V" }[ch] || ch));
  const groups = [];
  for (let i = 0; i < text.length && i < 12; i += 4) groups.push(text.slice(i, i + 4));
  return groups.length ? `CC-${groups.join("-")}` : "";
}

export function recoveryCodeValid(raw) {
  return RECOVERY_RE.test(String(raw == null ? "" : raw).trim().toUpperCase());
}

/** A fresh random code for preview/tests (same alphabet as the Rust generator). */
export function randomRecoveryCode(random = Math.random) {
  let out = "";
  for (let i = 0; i < 12; i += 1) out += CROCKFORD[Math.floor(random() * CROCKFORD.length) % CROCKFORD.length];
  return `CC-${out.slice(0, 4)}-${out.slice(4, 8)}-${out.slice(8, 12)}`;
}

/* ---------- accounts ---------- */

export function initials(name) {
  const parts = String(name == null ? "" : name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function avatarColorFor(account) {
  const wanted = account && account.avatarColor;
  if (AVATAR_COLORS.includes(wanted)) return wanted;
  const seed = String((account && (account.username || account.displayName || account.id)) || "cc");
  let sum = 0;
  for (let i = 0; i < seed.length; i += 1) sum = (sum + seed.charCodeAt(i) * (i + 3)) % 9973;
  return AVATAR_COLORS[sum % (AVATAR_COLORS.length - 1)];
}

export function memberSince(iso) {
  const date = new Date(iso || "");
  if (Number.isNaN(date.getTime())) return "";
  try {
    return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  } catch {
    return "";
  }
}

export function roleLabel(account) {
  return account && account.role === "owner" ? "Owner" : "Learner";
}

export function greetName(displayName) {
  const first = String(displayName == null ? "" : displayName).trim().split(/\s+/)[0] || "";
  return first.slice(0, 24) || "there";
}

/* ---------- sign-in errors & countdown ---------- */

/** "0:47" style countdown from milliseconds. */
export function formatCountdown(ms) {
  const total = Math.max(0, Math.ceil(Number(ms || 0) / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** Turn a Rust auth error into a friendly line for the sign-in / recovery form. */
export function loginError(error, { context = "login" } = {}) {
  const code = error && error.code;
  const message = error && error.message ? String(error.message) : "";
  if (code === "LOCKED") {
    const lockMs = Math.max(1000, Number(error.waitMs) || 60000);
    return { text: "Too many tries. Sign-in is locked for a moment.", lockMs };
  }
  if (code === "INVALID_CREDENTIALS") {
    if (context === "change") return { text: "Your current password is not right.", lockMs: 0 };
    const left = Number.isFinite(Number(error.attemptsLeft)) ? Number(error.attemptsLeft) : null;
    const tail = left && left > 0 ? ` ${left} ${left === 1 ? "try" : "tries"} left before a short lock.` : "";
    return { text: `That username and password do not match.${tail}`, lockMs: 0 };
  }
  if (code === "BAD_RECOVERY_CODE") return { text: "That recovery code is not right. Check it and try again.", lockMs: 0 };
  if (code === "WEAK_PASSWORD") return { text: message || "Choose a stronger password.", lockMs: 0 };
  if (code === "USER_EXISTS") return { text: "That username is already taken on this PC. Try another.", lockMs: 0 };
  if (code === "FORBIDDEN") return { text: "Only the owner of this PC can do that.", lockMs: 0 };
  if (code === "UNAUTHENTICATED") return { text: "Your session ended. Sign in again.", lockMs: 0 };
  if (code === "NO_DESKTOP") return { text: "This needs the Code Companion desktop app.", lockMs: 0 };
  if (code === "VALIDATION") return { text: message || "Check the highlighted fields and try again.", lockMs: 0 };
  if (code === "IO") return { text: "Code Companion could not save that. Try again.", lockMs: 0 };
  return { text: message || "Something went wrong. Try again.", lockMs: 0 };
}

/* ---------- personalization ---------- */

export function buildPersonalization({ preset, goals, dailyGoal } = {}) {
  const vibe = VIBE_PRESETS.some((item) => item.id === preset) ? preset : VIBE_PRESETS[0].id;
  const allowedGoals = GOAL_CHOICES.map((item) => item.id);
  const list = Array.isArray(goals) ? goals.filter((id, index) => allowedGoals.includes(id) && goals.indexOf(id) === index) : [];
  const minutes = Number(dailyGoal);
  return {
    preset: vibe,
    goals: list,
    dailyGoal: DAILY_GOALS.includes(minutes) ? minutes : 20,
  };
}

export function presetById(id) {
  return VIBE_PRESETS.find((item) => item.id === id) || VIBE_PRESETS[0];
}

export function goalLabel(id) {
  return (GOAL_CHOICES.find((item) => item.id === id) || {}).label || "";
}

/* ---------- update dialog model ---------- */

/** Clean feed notes for display: strings only, no control characters, bounded. */
export function sanitizeNotes(notes) {
  if (!Array.isArray(notes)) return [];
  const out = [];
  for (const raw of notes) {
    if (typeof raw !== "string") continue;
    const text = raw.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
    if (!text) continue;
    out.push(text.length > 500 ? `${text.slice(0, 497)}...` : text);
    if (out.length >= 12) break;
  }
  return out;
}

function safeHttpUrl(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
  } catch {
    return null;
  }
}

function releaseOf(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const size = Number(source.sizeBytes);
  return {
    version: String(source.version || "").trim(),
    codename: String(source.codename || "").trim(),
    published: String(source.published || "").trim(),
    sizeBytes: Number.isFinite(size) && size > 0 ? size : 0,
    notes: sanitizeNotes(source.notes),
    downloadUrl: safeHttpUrl(source.downloadUrl),
    sha256: typeof source.sha256 === "string" ? source.sha256.trim().toLowerCase() : "",
    minVersion: String(source.minVersion || "").trim(),
    url: safeHttpUrl(source.url),
  };
}

export function metaLine(release) {
  const rel = release || {};
  const parts = [];
  if (rel.codename) parts.push(`\u201C${rel.codename}\u201D`);
  if (rel.published) parts.push(`Published ${rel.published}`);
  const size = rel.sizeBytes ? formatBytes(rel.sizeBytes) : "";
  if (size) parts.push(size);
  return parts.join(" \u00B7 ");
}

/**
 * Everything the update dialog needs to draw itself. Pure: give it `update_state`
 * and an optional `update_check`, and it returns titles, meta, notes, status and
 * which buttons to show.
 */
export function buildDialogModel(state, check, { isOwner = false, mode = null, justChecked = false } = {}) {
  const current = releaseOf((state && state.current) || {});
  const checked = check && typeof check === "object" ? check : null;
  const latest = checked && checked.latest ? releaseOf(checked.latest) : null;
  const checkStatus = checked ? checked.status : null;

  let dialogMode = "uptodate";
  let release = current;
  let status = { kind: "ok", text: "You have the newest version." };
  let primaryAction = "check";
  let primaryLabel = "Check again";
  let showClose = true;
  let canSkip = false;
  let canInstall = false;

  if (mode === "notes") {
    dialogMode = "notes";
    release = current;
    status = { kind: "ok", text: "These are the release notes for the version you are running." };
  } else if (checkStatus === "available" && latest && latest.version) {
    dialogMode = "available";
    release = latest;
    canInstall = !!isOwner;
    canSkip = !!isOwner;
    if (isOwner) {
      status = { kind: "info", text: `Version ${latest.version} is ready. Download it here, verify it, then install.` };
      primaryAction = "update";
      primaryLabel = "Update now";
      showClose = true;
    } else {
      status = { kind: "info", text: `Version ${latest.version} is available. The owner of this PC can install updates.` };
      primaryAction = "close";
      primaryLabel = "Close";
      showClose = false;
    }
  } else if (checkStatus === "error") {
    dialogMode = "error";
    release = current;
    status = { kind: "error", text: (checked && checked.error) || "Could not reach the update server. Check your connection." };
  } else if (checked && checked.skipped) {
    dialogMode = "uptodate";
    release = current;
    status = { kind: "ok", text: "You skipped this version. The owner can still install it from the Updates tab." };
  } else if (justChecked && checked) {
    dialogMode = "uptodate";
    release = current;
    status = { kind: "ok", text: "Checked just now \u2014 still up to date." };
  }

  return {
    mode: dialogMode,
    eyebrow: "SOFTWARE UPDATE",
    title: release.version ? `${APP_NAME} ${release.version}` : APP_NAME,
    versionText: release.version ? `Version ${release.version}` : "Version",
    metaLine: metaLine(release),
    notesHeading: "WHAT'S NEW",
    notes: release.notes,
    url: release.url,
    release,
    status,
    primaryAction,
    primaryLabel,
    showClose,
    canSkip,
    canInstall,
    isOwner: !!isOwner,
  };
}

/* ---------- update error copy (shared by the update dialog and the Updates tab) ---------- */

export function downloadErrorText(error) {
  const code = error && error.code;
  const message = error && error.message ? String(error.message) : "";
  if (code === "HASH_MISMATCH") return "The update file did not match the SHA-256 fingerprint, so it was deleted. Nothing was installed.";
  if (code === "TOO_LARGE") return "The update file is larger than the 512 MB limit, so it was stopped. Nothing was installed.";
  if (code === "NETWORK") return "Could not reach the update server. Check your connection and try again.";
  if (code === "FORBIDDEN") return "Only the owner account can download and install updates.";
  if (code === "UNAUTHENTICATED" || code === "SESSION_EXPIRED") return "Your session has ended. Lock the app and sign in again.";
  if (code === "BAD_FEED" || code === "UNSAFE_PATH") return message || "This update package cannot be used. Nothing was installed.";
  return message || "The update could not be downloaded. Try again.";
}

export function installErrorText(error) {
  const code = error && error.code;
  const message = error && error.message ? String(error.message) : "";
  if (code === "FORBIDDEN") return "Only the owner account can install updates.";
  if (code === "UNAUTHENTICATED" || code === "SESSION_EXPIRED") return "Your session has ended. Lock the app and sign in again.";
  if (code === "UNSAFE_PATH") return "Only files inside the updates folder can be installed. Nothing was started.";
  return message || "The update could not be started. Try again.";
}
