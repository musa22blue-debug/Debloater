import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  APP_NAME, APP_VERSION, APP_CODENAME, AVATAR_COLORS, VIBE_PRESETS, GOAL_CHOICES, DAILY_GOALS,
  STEP_TITLES, STEP_COUNT, USERNAME_RE, RECOVERY_RE, COMMON_PASSWORDS, PASSWORD_SCORE_LABELS,
  normalizeUsername, usernameIssue, displayNameIssue, cleanDisplayName,
  passwordChecks, passwordIssue, passwordScore,
  normalizeRecoveryCode, recoveryCodeValid, randomRecoveryCode,
  initials, avatarColorFor, memberSince, roleLabel, greetName, formatCountdown, loginError,
  buildPersonalization, presetById, goalLabel, sanitizeNotes, metaLine, buildDialogModel,
} from "../js/cc/gate-core.js";
import * as authModule from "../js/cc/auth.js";
import * as updaterModule from "../js/cc/updater.js";
import { formatBytes } from "../js/cc/bridge.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

/* ---------------- constants ---------------- */

test("app identity constants match the v1 contract", () => {
  assert.equal(APP_NAME, "Code Companion");
  assert.equal(APP_VERSION, "2.9.0");
  assert.equal(APP_CODENAME, "Jasper");
  assert.equal(STEP_TITLES.length, STEP_COUNT);
  assert.deepEqual(DAILY_GOALS, [10, 20, 30, 45]);
  assert.equal(VIBE_PRESETS.length, 8);
  assert.deepEqual(VIBE_PRESETS.map((v) => v.id), ["studio", "midnight", "paper", "neon", "ocean", "sakura", "forest", "ember"]);
  for (const preset of VIBE_PRESETS) assert.equal(preset.swatches.length, 3, `${preset.id} has three swatches`);
  assert.deepEqual(GOAL_CHOICES.map((g) => g.id), ["python", "godot", "interview", "explore"]);
  assert.ok(AVATAR_COLORS.includes("violet") && AVATAR_COLORS.includes("ink"));
  assert.ok(COMMON_PASSWORDS.includes("password"));
  assert.ok(USERNAME_RE.test("jordan"));
  assert.ok(RECOVERY_RE.test("CC-ABCD-EFGH-JKMN"));
  assert.deepEqual(PASSWORD_SCORE_LABELS, ["", "Weak", "Okay", "Good", "Strong"]);
});

/* ---------------- usernames & names ---------------- */

test("normalizeUsername trims and lowercases", () => {
  assert.equal(normalizeUsername("  Jordan.Lee "), "jordan.lee");
  assert.equal(normalizeUsername(null), "");
  assert.equal(normalizeUsername(undefined), "");
});

test("usernameIssue explains each rule", () => {
  assert.equal(usernameIssue(""), "Pick a username.");
  assert.match(usernameIssue("ab"), /at least 3/);
  assert.match(usernameIssue("a".repeat(25)), /24 characters or fewer/);
  assert.match(usernameIssue("Bad Name"), /lowercase letters/);
  assert.match(usernameIssue("-jordan"), /start with a letter or number/);
  assert.equal(usernameIssue("jordan"), null);
  assert.equal(usernameIssue("  Jordan_22 "), null);
  assert.equal(usernameIssue("a".repeat(24)), null);
  assert.equal(usernameIssue("a.b-c_d"), null);
});

test("display names are cleaned and validated", () => {
  assert.match(displayNameIssue(""), /name/);
  assert.match(displayNameIssue("   "), /name/);
  assert.match(displayNameIssue("x".repeat(41)), /40 characters or fewer/);
  assert.equal(displayNameIssue("  Jordan  "), null);
  assert.equal(cleanDisplayName("  Jor\u0000dan\u001f  "), "Jordan");
  assert.equal(cleanDisplayName("x".repeat(60)).length, 40);
  assert.equal(cleanDisplayName(null), "");
});

/* ---------------- passwords ---------------- */

test("passwordChecks mirrors the Rust rules", () => {
  assert.deepEqual(passwordChecks(""), { length: false, letter: false, number: false, notCommon: false, noUsername: true, ok: false });
  const short = passwordChecks("abc1");
  assert.equal(short.length, false);
  assert.equal(short.ok, false);
  const noNumber = passwordChecks("abcdefghij");
  assert.equal(noNumber.number, false);
  const noLetter = passwordChecks("1234567890");
  assert.equal(noLetter.letter, false);
  const common = passwordChecks("password12");
  assert.equal(common.notCommon, false);
  const withUser = passwordChecks("jordan-2026-x", { username: "Jordan" });
  assert.equal(withUser.noUsername, false);
  const good = passwordChecks("Maple-River-42", { username: "jordan" });
  assert.equal(good.ok, true);
  assert.equal(passwordChecks("a".repeat(129)).length, false);
});

test("passwordIssue names the first real problem", () => {
  assert.equal(passwordIssue(""), "Choose a password.");
  assert.match(passwordIssue("abc1"), /at least 10/);
  assert.match(passwordIssue("a".repeat(129)), /128 characters or fewer/);
  assert.match(passwordIssue("abcdefghij"), /one letter|one number/);
  assert.match(passwordIssue("abcdefghij"), /one number/);
  assert.match(passwordIssue("1234567890"), /one letter/);
  assert.match(passwordIssue("password12"), /too common/);
  assert.match(passwordIssue("myuser-is-here9", { username: "myuser" }), /username/);
  assert.equal(passwordIssue("Maple-River-42", { username: "jordan" }), null);
});

test("passwordScore runs from weak to strong", () => {
  assert.equal(passwordScore(""), 0);
  assert.equal(passwordScore("abc"), 1);
  assert.equal(passwordScore("abcdefghij"), 2);
  assert.equal(passwordScore("mapleriver42"), 3);
  assert.equal(passwordScore("MapleRiver42"), 4);
  assert.equal(passwordScore("Maple-River-42"), 4);
  assert.equal(passwordScore("password12"), 2);
});

/* ---------------- recovery codes ---------------- */

test("normalizeRecoveryCode formats typing and fixes ambiguous letters", () => {
  assert.equal(normalizeRecoveryCode(""), "");
  assert.equal(normalizeRecoveryCode("cc abcdefghjkmn"), "CC-ABCD-EFGH-JKMN");
  assert.equal(normalizeRecoveryCode("abcdefghjkmn"), "CC-ABCD-EFGH-JKMN");
  assert.equal(normalizeRecoveryCode("cc-ilou"), "CC-110V");
  assert.equal(normalizeRecoveryCode("cc-0o1l"), "CC-0011");
  assert.equal(normalizeRecoveryCode("CC-ABCD-EFGH-JKMN-EXTRA"), "CC-ABCD-EFGH-JKMN");
});

test("recovery code validation accepts only the Crockford shape", () => {
  assert.equal(recoveryCodeValid("CC-ABCD-EFGH-JKMN"), true);
  assert.equal(recoveryCodeValid(" cc-abcd-efgh-jkmn "), true);
  assert.equal(recoveryCodeValid("CC-ABCD-EFGH-JKM"), false);
  assert.equal(recoveryCodeValid("CC-ABCD-EFGH-JKMI"), false);
  assert.equal(recoveryCodeValid(""), false);
  assert.equal(recoveryCodeValid(null), false);
});

test("randomRecoveryCode makes unique codes in the shared alphabet", () => {
  assert.equal(randomRecoveryCode(() => 0), "CC-0000-0000-0000");
  const seen = new Set();
  for (let i = 0; i < 200; i += 1) {
    const code = randomRecoveryCode();
    assert.match(code, /^CC(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
    seen.add(code);
  }
  assert.equal(seen.size, 200);
});

/* ---------------- accounts ---------------- */

test("initials and avatar colours are stable and safe", () => {
  assert.equal(initials("Jordan Lee"), "JL");
  assert.equal(initials("jordan"), "JO");
  assert.equal(initials("  "), "?");
  assert.equal(initials(null), "?");
  assert.equal(avatarColorFor({ avatarColor: "teal" }), "teal");
  const fallback = avatarColorFor({ avatarColor: "nope", username: "jordan" });
  assert.ok(AVATAR_COLORS.includes(fallback));
  assert.notEqual(fallback, "ink");
  assert.equal(avatarColorFor({ username: "jordan" }), fallback);
  assert.equal(avatarColorFor(null), "rose");
  assert.equal(avatarColorFor(null), avatarColorFor({ avatarColor: "nope" }));
  assert.equal(roleLabel({ role: "owner" }), "Owner");
  assert.equal(roleLabel({ role: "learner" }), "Learner");
  assert.equal(roleLabel(null), "Learner");
});

test("greetName and memberSince format gently", () => {
  assert.equal(greetName("Jordan Lee"), "Jordan");
  assert.equal(greetName(""), "there");
  assert.equal(greetName("x".repeat(40)).length, 24);
  assert.match(memberSince("2026-12-26T10:00:00Z"), /2026/);
  assert.equal(memberSince("not a date"), "");
  assert.equal(memberSince(""), "");
});

/* ---------------- sign-in helpers ---------------- */

test("formatCountdown shows m:ss and rounds up", () => {
  assert.equal(formatCountdown(0), "0:00");
  assert.equal(formatCountdown(-500), "0:00");
  assert.equal(formatCountdown(250), "0:01");
  assert.equal(formatCountdown(1000), "0:01");
  assert.equal(formatCountdown(59000), "0:59");
  assert.equal(formatCountdown(61000), "1:01");
  assert.equal(formatCountdown(900000), "15:00");
});

test("loginError maps every Rust auth code to honest copy", () => {
  const locked = loginError({ code: "LOCKED", waitMs: 45000 });
  assert.equal(locked.lockMs, 45000);
  assert.match(locked.text, /locked/);
  assert.equal(loginError({ code: "LOCKED", waitMs: 10 }).lockMs, 1000);
  assert.equal(loginError({ code: "LOCKED" }).lockMs, 60000);
  const bad = loginError({ code: "INVALID_CREDENTIALS", attemptsLeft: 2 });
  assert.match(bad.text, /do not match/);
  assert.match(bad.text, /2 tries left/);
  assert.equal(loginError({ code: "INVALID_CREDENTIALS", attemptsLeft: 1 }).text.includes("1 try left"), true);
  assert.equal(loginError({ code: "INVALID_CREDENTIALS", attemptsLeft: 0 }).text.includes("left before"), false);
  assert.match(loginError({ code: "INVALID_CREDENTIALS" }, { context: "change" }).text, /current password/);
  assert.match(loginError({ code: "BAD_RECOVERY_CODE" }).text, /recovery code/);
  assert.match(loginError({ code: "USER_EXISTS" }).text, /already taken/);
  assert.match(loginError({ code: "FORBIDDEN" }).text, /owner/);
  assert.match(loginError({ code: "UNAUTHENTICATED" }).text, /session ended/);
  assert.match(loginError({ code: "NO_DESKTOP" }).text, /desktop app/);
  assert.equal(loginError({ code: "WEAK_PASSWORD", message: "Use a longer password." }).text, "Use a longer password.");
  assert.equal(loginError({ code: "VALIDATION", message: "Pick a username." }).text, "Pick a username.");
  assert.equal(loginError({ code: "VALIDATION" }).text, "Check the highlighted fields and try again.");
  assert.equal(loginError({ code: "IO" }).text, "Code Companion could not save that. Try again.");
  assert.equal(loginError(null).text, "Something went wrong. Try again.");
  assert.equal(loginError({ code: "WEIRD", message: "Nope." }).text, "Nope.");
});

/* ---------------- personalization ---------------- */

test("buildPersonalization keeps only real choices and safe defaults", () => {
  const full = buildPersonalization({ preset: "neon", goals: ["python", "godot", "python", "nope"], dailyGoal: 30 });
  assert.deepEqual(full, { preset: "neon", goals: ["python", "godot"], dailyGoal: 30 });
  assert.deepEqual(buildPersonalization({}), { preset: "studio", goals: [], dailyGoal: 20 });
  assert.deepEqual(buildPersonalization({ preset: "bogus", goals: "python", dailyGoal: 17 }), { preset: "studio", goals: [], dailyGoal: 20 });
  assert.equal(presetById("paper").name, "Paper");
  assert.equal(presetById("bogus").id, "studio");
  assert.equal(goalLabel("godot"), "Godot games");
  assert.equal(goalLabel("bogus"), "");
});

/* ---------------- update notes & meta ---------------- */

test("formatBytes gives compact human sizes", () => {
  assert.equal(formatBytes(0), "");
  assert.equal(formatBytes(-4), "");
  assert.equal(formatBytes(NaN), "");
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2048), "2 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5.0 MB");
  assert.equal(formatBytes(83 * 1024 * 1024), "83 MB");
  assert.equal(formatBytes(2.5 * 1024 * 1024 * 1024), "2.50 GB");
});

test("sanitizeNotes drops junk, cleans control characters and bounds the list", () => {
  assert.deepEqual(sanitizeNotes(null), []);
  assert.deepEqual(sanitizeNotes("note"), []);
  assert.deepEqual(sanitizeNotes([42, null, { a: 1 }, "  "]), []);
  assert.deepEqual(sanitizeNotes(["  One\t two\nthree  ", "Four"]), ["One two three", "Four"]);
  const long = "y".repeat(900);
  const cleaned = sanitizeNotes([long])[0];
  assert.equal(cleaned.length, 500);
  assert.ok(cleaned.endsWith("..."));
  const many = sanitizeNotes(Array.from({ length: 20 }, (_, i) => `Note ${i}`));
  assert.equal(many.length, 12);
});

test("metaLine joins codename, date and size like the update window", () => {
  assert.equal(
    metaLine({ codename: "Willow", published: "2026-12-26", sizeBytes: 83 * 1024 * 1024 }),
    "\u201CWillow\u201D \u00B7 Published 2026-12-26 \u00B7 83 MB",
  );
  assert.equal(metaLine({ published: "2026-12-26" }), "Published 2026-12-26");
  assert.equal(metaLine({ codename: "Quill" }), "\u201CQuill\u201D");
  assert.equal(metaLine({}), "");
  assert.equal(metaLine(null), "");
});

/* ---------------- update dialog view-model ---------------- */

const STATE = {
  current: { version: "1.0.0", codename: "Quill", published: "2026-12-26", notes: ["First release.", "No chess."] },
  channel: "stable",
  feedUrl: "https://updates.example.test/latest.json",
  defaultFeedUrl: "https://updates.example.test/latest.json",
  autoCheck: true,
  skippedVersion: null,
  lastCheck: null,
};
const LATEST = {
  version: "1.1.0",
  codename: "Ember",
  published: "2027-01-10",
  sizeBytes: 20 * 1024 * 1024,
  notes: ["Faster checks.", "  Better\tnotes  "],
  downloadUrl: "https://updates.example.test/code-companion-1.1.0.zip",
  sha256: "a".repeat(64),
  url: "https://updates.example.test/releases",
};
const AVAILABLE = { status: "available", checkedAt: "2026-12-26T12:00:00Z", currentVersion: "1.0.0", channel: "stable", latest: LATEST, error: null };

test("dialog model: update available for the owner", () => {
  const model = buildDialogModel(STATE, AVAILABLE, { isOwner: true });
  assert.equal(model.mode, "available");
  assert.equal(model.eyebrow, "SOFTWARE UPDATE");
  assert.equal(model.title, "Code Companion 1.1.0");
  assert.equal(model.versionText, "Version 1.1.0");
  assert.equal(model.metaLine, "\u201CEmber\u201D \u00B7 Published 2027-01-10 \u00B7 20 MB");
  assert.equal(model.notesHeading, "WHAT'S NEW");
  assert.deepEqual(model.notes, ["Faster checks.", "Better notes"]);
  assert.equal(model.url, "https://updates.example.test/releases");
  assert.equal(model.primaryAction, "update");
  assert.equal(model.primaryLabel, "Update now");
  assert.equal(model.canInstall, true);
  assert.equal(model.canSkip, true);
  assert.equal(model.showClose, true);
  assert.equal(model.status.kind, "info");
  assert.match(model.status.text, /1\.1\.0/);
  assert.equal(model.release.downloadUrl, LATEST.downloadUrl);
});

test("dialog model: update available for a learner is read-only", () => {
  const model = buildDialogModel(STATE, AVAILABLE, { isOwner: false });
  assert.equal(model.mode, "available");
  assert.equal(model.primaryAction, "close");
  assert.equal(model.primaryLabel, "Close");
  assert.equal(model.canInstall, false);
  assert.equal(model.canSkip, false);
  assert.equal(model.showClose, false);
  assert.equal(model.status.kind, "info");
  assert.match(model.status.text, /owner/i);
  assert.equal(model.isOwner, false);
});

test("dialog model: up to date shows current notes and Check again", () => {
  const upToDate = { status: "up_to_date", checkedAt: "2026-12-26T12:00:00Z", currentVersion: "1.0.0", channel: "stable", latest: null, error: null };
  const model = buildDialogModel(STATE, upToDate, { isOwner: true });
  assert.equal(model.mode, "uptodate");
  assert.equal(model.title, "Code Companion 1.0.0");
  assert.equal(model.versionText, "Version 1.0.0");
  assert.equal(model.metaLine, "\u201CQuill\u201D \u00B7 Published 2026-12-26");
  assert.deepEqual(model.notes, ["First release.", "No chess."]);
  assert.equal(model.primaryAction, "check");
  assert.equal(model.primaryLabel, "Check again");
  assert.equal(model.canInstall, false);
  assert.equal(model.canSkip, false);
  assert.deepEqual(model.status, { kind: "ok", text: "You have the newest version." });
  assert.equal(buildDialogModel(STATE, null).status.text, "You have the newest version.");
});

test("dialog model: just checked and skipped versions", () => {
  const upToDate = { status: "up_to_date", latest: null, error: null };
  const just = buildDialogModel(STATE, upToDate, { justChecked: true });
  assert.equal(just.status.text, "Checked just now \u2014 still up to date.");
  const skippedCheck = { status: "up_to_date", latest: null, error: null, skipped: true };
  const skipped = buildDialogModel(STATE, skippedCheck, { isOwner: true, justChecked: true });
  assert.equal(skipped.mode, "uptodate");
  assert.match(skipped.status.text, /skipped/);
  assert.equal(skipped.primaryLabel, "Check again");
});

test("dialog model: errors stay honest and keep the current release card", () => {
  const failed = buildDialogModel(STATE, { status: "error", latest: null, error: "Could not reach the update server." }, { isOwner: true });
  assert.equal(failed.mode, "error");
  assert.equal(failed.title, "Code Companion 1.0.0");
  assert.deepEqual(failed.status, { kind: "error", text: "Could not reach the update server." });
  assert.equal(failed.primaryLabel, "Check again");
  const quiet = buildDialogModel(STATE, { status: "error", latest: null, error: "" });
  assert.equal(quiet.status.text, "Could not reach the update server. Check your connection.");
});

test("dialog model: release-notes mode reads the current version", () => {
  const notes = buildDialogModel(STATE, AVAILABLE, { isOwner: true, mode: "notes" });
  assert.equal(notes.mode, "notes");
  assert.equal(notes.title, "Code Companion 1.0.0");
  assert.deepEqual(notes.notes, ["First release.", "No chess."]);
  assert.equal(notes.primaryAction, "check");
  assert.equal(notes.primaryLabel, "Check again");
  assert.equal(notes.status.kind, "ok");
  assert.match(notes.status.text, /release notes/);
});

test("dialog model: empty state and unsafe links are handled", () => {
  const empty = buildDialogModel(null, null);
  assert.equal(empty.title, "Code Companion");
  assert.equal(empty.versionText, "Version");
  assert.equal(empty.metaLine, "");
  assert.deepEqual(empty.notes, []);
  assert.equal(empty.url, null);
  const hostile = buildDialogModel(STATE, {
    status: "available",
    latest: { ...LATEST, downloadUrl: "javascript:alert(1)", url: "http://updates.example.test/notes" },
  }, { isOwner: true });
  assert.equal(hostile.release.downloadUrl, null);
  assert.equal(hostile.url, "http://updates.example.test/notes");
});

/* ---------------- module surface ---------------- */

test("auth.js exports the gate API and starts signed out", () => {
  for (const name of ["initAuth", "getSession", "isOwner", "lockApp", "signOut", "openAccountModal", "closeAccountModal", "refreshAccountChrome", "onAuthChange"]) {
    assert.equal(typeof authModule[name], "function", `auth.js must export ${name}`);
  }
  assert.equal(authModule.getSession(), null);
  assert.equal(authModule.isOwner(), false);
  assert.equal(typeof authModule.onAuthChange(() => {}), "function");
});

test("updater.js exports the update API and holds no state before init", () => {
  for (const name of ["initUpdater", "checkNow", "openUpdateDialog", "openWhatsNew", "getUpdateState", "onUpdateChange"]) {
    assert.equal(typeof updaterModule[name], "function", `updater.js must export ${name}`);
  }
  assert.equal(updaterModule.getUpdateState(), null);
  assert.equal(typeof updaterModule.onUpdateChange(() => {}), "function");
});

test("the update window uses its own cc-uw namespace and never collides with the admin cc-upd view", () => {
  const updaterSrc = read("js/cc/updater.js");
  const adminCss = read("assets/cc-admin.css");
  assert.ok(adminCss.includes(".cc-upd {"), "admin updates tab owns the .cc-upd namespace");
  assert.ok(!/cc-upd(?![\w-])/.test(updaterSrc), "the dialog must not use the admin .cc-upd root class");
  assert.ok(updaterSrc.includes('class="cc-uw"'), "the dialog root is .cc-uw");
  assert.ok(updaterSrc.includes("cc-uw-overlay"), "the dialog overlay is .cc-uw-overlay");
  assert.ok(updaterSrc.includes("cc-uw-btn"));
  assert.ok(updaterSrc.includes("cc-uw-notes"));
});

test("the shell hook for the gate's Check for updates link is wired in auth.js", () => {
  const authSrc = read("js/cc/auth.js");
  assert.ok(authSrc.includes("__ccCheckUpdates"), "auth.js calls window.__ccCheckUpdates for the footer link");
  assert.ok(authSrc.includes('ensureHost("ccGate"'), "auth.js mounts the gate into #ccGate");
  assert.ok(authSrc.includes("cc-locked"));
  assert.ok(authSrc.includes("account_change_password"));
  assert.ok(authSrc.includes("auth_recover"));
});

/* ---------------- stylesheet smoke checks ---------------- */

test("assets/cc-gate.css exists and covers every gate, account and update-window part", () => {
  const cssPath = join(ROOT, "assets", "cc-gate.css");
  assert.ok(existsSync(cssPath), "assets/cc-gate.css must exist");
  const css = read("assets/cc-gate.css");
  const required = [
    ".cc-gate", ".cc-story", ".cc-story-title", ".cc-panel", ".cc-panel-foot",
    ".cc-h1", ".cc-kicker", ".cc-sub", ".cc-btn.primary", ".cc-btn.secondary", ".cc-btn.ghost",
    ".cc-btn.sm", ".cc-btn.lg", ".cc-btn.block", ".cc-btn:disabled",
    ".cc-input", ".cc-lead", ".cc-reveal", ".cc-caps", ".cc-error", ".cc-error.is-note",
    ".cc-note.is-owner", ".cc-strength", ".cc-rules", ".cc-check-box", ".cc-codebox",
    ".cc-accounts", ".cc-account", ".cc-account.is-selected", ".cc-identity", ".cc-avatar",
    ".cc-role.is-owner", ".cc-swatch", ".cc-swatches",
    ".cc-wizard", ".cc-stepbar", ".cc-steps", ".cc-step-count", ".cc-step", ".cc-step-inner",
    ".cc-features", ".cc-feature", ".cc-feature-ico.f-violet", ".cc-vibes", ".cc-vibe",
    ".cc-chips", ".cc-chip", ".cc-seg", ".cc-seg-btn", ".cc-summary", ".cc-ready-avatar",
    ".cc-loading-card", ".cc-fatal-card", ".cc-modal-overlay", ".cc-acct", ".cc-acct-head",
    ".cc-acct-sec", ".cc-acct-foot", ".cc-iconbtn",
    ".cc-uw-overlay", ".cc-uw", ".cc-uw-head", ".cc-uw-eyebrow", ".cc-uw-title", ".cc-uw-x",
    ".cc-uw-rule", ".cc-uw-body", ".cc-uw-hero", ".cc-uw-icon", ".cc-uw-icon-badge",
    ".cc-uw-version", ".cc-uw-meta", ".cc-uw-badges", ".cc-uw-badge", ".cc-uw-status",
    ".cc-uw-whats", ".cc-uw-notes", ".cc-uw-more", ".cc-uw-progress", ".cc-uw-pcheck",
    ".cc-uw-foot", ".cc-uw-btn", ".cc-uw-btn.primary", ".cc-uw-btn.is-text", ".cc-spin",
    '[data-theme="dark"]', 'html[data-motion="off"]', "prefers-reduced-motion",
    "@keyframes ccSpin", "@keyframes ccStepIn", "@keyframes ccShake",
  ];
  const missing = required.filter((sel) => !css.includes(sel));
  assert.deepEqual(missing, [], `missing selectors: ${missing.join(", ")}`);
  assert.equal((css.match(/\{/g) || []).length, (css.match(/\}/g) || []).length, "CSS braces are balanced");
});

test("every class the gate and update window render exists in cc-gate.css", () => {
  const css = read("assets/cc-gate.css");
  const src = read("js/cc/auth.js") + "\n" + read("js/cc/updater.js");
  const classes = new Set();
  // One class attribute, allowing ${...} expressions (with quotes and braces) inside it.
  const attr = /class="((?:[^"$]|\$(?!\{)|\$\{(?:[^{}]|\{[^{}]*\})*\})*)"/g;
  for (const match of src.matchAll(attr)) {
    const raw = match[1];
    for (const expr of raw.matchAll(/\$\{((?:[^{}]|\{[^{}]*\})*)\}/g)) {
      for (const literal of expr[1].matchAll(/"([^"]+)"|'([^']+)'/g)) {
        for (const cls of (literal[1] || literal[2] || "").split(/\s+/)) if (cls.startsWith("cc-")) classes.add(cls);
      }
    }
    const plain = raw.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, " ");
    for (const cls of plain.split(/\s+/)) if (cls.startsWith("cc-") && !cls.endsWith("-")) classes.add(cls);
  }
  for (const match of src.matchAll(/classList\.(?:add|toggle|remove)\(\s*["']([a-z0-9-]+)/g)) classes.add(match[1]);
  const ignored = new Set(["cc-locked"]);
  const missing = [...classes].filter((cls) => !ignored.has(cls) && !new RegExp(`\\.${cls.replace(/[-]/g, "\\-")}(?![\\w-])`).test(css));
  assert.deepEqual(missing.sort(), [], `classes rendered by JS without styles: ${missing.join(", ")}`);
});

test("the stylesheet keeps the gate above the app, below toasts, and scrolls tall steps", () => {
  const css = read("assets/cc-gate.css");
  const hostZ = /#ccGate\.cc-gate-host\s*\{[^}]*z-index:\s*(\d+)/.exec(css);
  const modalZ = /\.cc-modal-overlay\s*\{[^}]*z-index:\s*(\d+)/.exec(css);
  const updateZ = /\.cc-uw-overlay\s*\{[^}]*z-index:\s*(\d+)/.exec(css);
  assert.ok(hostZ && modalZ && updateZ, "z-index declarations exist");
  assert.ok(Number(hostZ[1]) < Number(modalZ[1]) && Number(modalZ[1]) < Number(updateZ[1]), "gate < account menu < update window");
  assert.ok(Number(updateZ[1]) < 9995, "the update window stays under the toast layer");
  assert.ok(/\.cc-panel\s*\{[^}]*overflow-y:\s*auto/.test(css), "the form panel scrolls when a step is taller than the window");
});
