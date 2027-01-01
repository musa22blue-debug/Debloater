import test from "node:test";
import assert from "node:assert/strict";

import {
  LAB_CATEGORIES, RUN_LINES, KNOWN_CATEGORIES, categoryCounts, clampScore, computeScore, errorCopy,
  filterResults, formatDuration, formatWhen, normalizeReport, reportFilename, revealDelay, scanLine,
  scoreBand, scoreTone, statusIcon, statusLabel, statusTone, summarizeReport,
} from "../js/views/hacklab-core.js";
import { soundGain } from "../js/sound.js";
import {
  CHANNELS, channelLabel, checkBanner, downloadModel, downloadSteps, errorAdvice, formatPublished,
  formatSize, formatWhen as formatUpdWhen, installPathFor, prefsPatch, releaseMeta, validateFeedUrl,
} from "../js/views/updatecenter-core.js";

/* ---------------- Security Lab core ---------------- */

test("scoreBand and clampScore map scores to honest bands", () => {
  assert.deepEqual(scoreBand(100), { id: "high", label: "Hardened", tone: "good" });
  assert.deepEqual(scoreBand(90), { id: "high", label: "Hardened", tone: "good" });
  assert.deepEqual(scoreBand(89), { id: "mid", label: "Solid", tone: "warn" });
  assert.deepEqual(scoreBand(70), { id: "mid", label: "Solid", tone: "warn" });
  assert.deepEqual(scoreBand(69), { id: "low", label: "Needs work", tone: "bad" });
  assert.deepEqual(scoreBand(0), { id: "low", label: "Needs work", tone: "bad" });
  assert.equal(scoreTone(95), "good");
  assert.equal(scoreTone(75), "warn");
  assert.equal(scoreTone(10), "bad");
  assert.equal(clampScore(-5), 0);
  assert.equal(clampScore(150), 100);
  assert.equal(clampScore(87.6), 88);
  assert.equal(clampScore("not a number"), 0);
  assert.equal(clampScore(undefined), 0);
});

test("computeScore weights severity and gives warnings half credit", () => {
  assert.equal(computeScore([]), 0);
  assert.equal(computeScore([
    { severity: "high", status: "pass" },
    { severity: "high", status: "warn" },
  ]), 75);
  assert.equal(computeScore([
    { severity: "critical", status: "pass" },
    { severity: "critical", status: "fail" },
  ]), 50);
  const allPass = [
    { severity: "critical", status: "pass" },
    { severity: "high", status: "pass" },
    { severity: "medium", status: "pass" },
    { severity: "low", status: "pass" },
  ];
  assert.equal(computeScore(allPass), 100);
});

test("status helpers label pass, warn and fail", () => {
  assert.equal(statusLabel("pass"), "Pass");
  assert.equal(statusLabel("warn"), "Warning");
  assert.equal(statusLabel("fail"), "Fail");
  assert.equal(statusLabel("something-else"), "Fail");
  assert.equal(statusIcon("pass"), "check");
  assert.equal(statusIcon("warn"), "alert");
  assert.equal(statusIcon("fail"), "x");
  assert.equal(statusTone("pass"), "good");
  assert.equal(statusTone("warn"), "warn");
  assert.equal(statusTone("fail"), "bad");
});

test("normalizeReport keeps real results and recomputes missing counts", () => {
  const raw = {
    runId: "run-1",
    startedAt: "2026-12-26T10:00:00.000Z",
    finishedAt: "2026-12-26T10:00:02.000Z",
    durationMs: 2050,
    results: [
      { id: "password-hashing", name: "Password hashing", category: "auth", severity: "critical", status: "pass", summary: "ok", detail: "d", evidence: ["line 1", ""], durationMs: 12 },
      { id: "vault-tamper", name: "Vault tamper", category: "vault", severity: "high", status: "pass", summary: "ok", detail: "d", durationMs: 4 },
      { id: "weird", name: "Weird", category: "session", severity: "unknown-sev", status: "mystery", summary: "s", detail: "d" },
    ],
  };
  const report = normalizeReport(raw);
  assert.equal(report.runId, "run-1");
  assert.equal(report.passed, 2);
  assert.equal(report.failed, 1, "an unknown status must fail closed, never pass");
  assert.equal(report.warned, 0);
  assert.equal(report.score, computeScore(report.results), "missing score is computed from results");
  assert.equal(report.results[0].evidence.length, 1, "empty evidence lines are dropped");
  assert.equal(report.results[2].severity, "medium", "unknown severity falls back to medium");
  assert.equal(report.results[2].status, "fail");
  assert.equal(report.durationMs, 2050);
});

test("normalizeReport clamps and keeps a backend score when present", () => {
  const report = normalizeReport({ score: 150, results: [] });
  assert.equal(report.score, 100);
  assert.equal(summarizeReport(report), "No checks have run yet.");
  const empty = normalizeReport(null);
  assert.equal(empty.passed, 0);
  assert.equal(empty.score, 0);
  assert.deepEqual(empty.results, []);
});

test("category counts, filters and chip metadata cover every known category", () => {
  const results = normalizeReport({
    results: [
      { id: "a", category: "auth", status: "pass", severity: "critical" },
      { id: "b", category: "auth", status: "warn", severity: "high" },
      { id: "c", category: "vault", status: "pass", severity: "high" },
      { id: "d", category: "update", status: "fail", severity: "critical" },
      { id: "e", category: "session", status: "pass", severity: "medium" },
    ],
  }).results;
  const counts = categoryCounts(results);
  assert.equal(counts.all, 5);
  assert.equal(counts.auth, 2);
  assert.equal(counts.vault, 1);
  assert.equal(counts.update, 1);
  assert.equal(counts.session, 1);
  assert.equal(counts.input, 0, "a category with no results still reports zero");
  for (const id of KNOWN_CATEGORIES) assert.ok(id in counts);
  assert.equal(filterResults(results, "all").length, 5);
  assert.notEqual(filterResults(results, "all"), results, "filterResults returns a copy");
  assert.deepEqual(filterResults(results, "auth").map((r) => r.id), ["a", "b"]);
  assert.deepEqual(filterResults(results, "input"), []);
  const ids = LAB_CATEGORIES.map((c) => c.id);
  assert.deepEqual(ids, ["all", ...KNOWN_CATEGORIES]);
});

test("summarizeReport uses correct singular and plural grammar", () => {
  const mk = (passed, warned, failed) => ({
    passed, warned, failed,
    results: [
      ...Array.from({ length: passed }, () => ({ status: "pass" })),
      ...Array.from({ length: warned }, () => ({ status: "warn" })),
      ...Array.from({ length: failed }, () => ({ status: "fail" })),
    ],
  });
  assert.equal(summarizeReport(mk(1, 0, 0)), "1 of 1 check passed");
  assert.equal(summarizeReport(mk(12, 0, 0)), "12 of 12 checks passed");
  assert.equal(summarizeReport(mk(10, 1, 1)), "10 of 12 checks passed, 1 warning, 1 failed");
  assert.equal(summarizeReport(mk(9, 2, 1)), "9 of 12 checks passed, 2 warnings, 1 failed");
  assert.equal(summarizeReport(mk(11, 0, 1)), "11 of 12 checks passed, 1 failed");
});

test("formatDuration and formatWhen are readable and safe", () => {
  assert.equal(formatDuration(0), "0 ms");
  assert.equal(formatDuration(820), "820 ms");
  assert.equal(formatDuration(999), "999 ms");
  assert.equal(formatDuration(1000), "1.0 s");
  assert.equal(formatDuration(1540), "1.5 s");
  assert.equal(formatDuration(61000), "1m 01s");
  assert.equal(formatDuration(-3), "0 ms");
  assert.equal(formatDuration("nope"), "0 ms");
  assert.equal(formatWhen(null), "—");
  assert.equal(formatWhen("not a date"), "—");
  assert.match(formatWhen("2026-12-26T10:00:00.000Z"), /\bDec\b/);
  assert.match(formatWhen("2026-12-26T10:00:00.000Z"), /\d{1,2}:\d{2}/);
  assert.doesNotMatch(formatWhen("2026-12-26T10:00:00.000Z"), /NaN|Invalid/);
});

test("reveal order is staggered and capped", () => {
  assert.equal(revealDelay(0), 0);
  assert.equal(revealDelay(1), 70);
  assert.equal(revealDelay(3), 210);
  assert.equal(revealDelay(10), 700);
  assert.equal(revealDelay(40), 700);
  assert.equal(revealDelay(-2), 0);
  assert.equal(revealDelay("x"), 0);
});

test("scanLine cycles through the real category lines", () => {
  assert.equal(RUN_LINES.length, 5);
  assert.match(scanLine(0), /^Running auth checks/);
  assert.equal(scanLine(RUN_LINES.length), scanLine(0));
  assert.equal(scanLine(-1), RUN_LINES[RUN_LINES.length - 1]);
  assert.ok(RUN_LINES.every((line) => !/\b(pass|passed|fail|failed)\b/i.test(line)), "scan lines never claim a result");
});

test("errorCopy maps invoke errors to friendly, honest guidance", () => {
  const unauth = errorCopy({ code: "UNAUTHENTICATED", message: "x" });
  assert.equal(unauth.account, true);
  assert.match(unauth.title, /session/i);
  assert.equal(errorCopy({ code: "FORBIDDEN" }).account, true);
  assert.match(errorCopy({ code: "FORBIDDEN" }).title, /owner/i);
  const desk = errorCopy({ code: "NO_DESKTOP", message: "needs the app" });
  assert.equal(desk.account, false);
  assert.match(desk.text, /desktop app/i);
  const other = errorCopy({ code: "IO", message: "Disk is busy." });
  assert.equal(other.text, "Disk is busy.");
  const blank = errorCopy(null);
  assert.match(blank.text, /Nothing was changed/);
});

test("reportFilename is a safe timestamped json name", () => {
  const local = new Date(2026, 11, 26, 15, 42, 9);
  const name = reportFilename({ finishedAt: local.toISOString() });
  assert.equal(name, "code-companion-security-20261226-1542.json");
  assert.match(reportFilename(null), /^code-companion-security-\d{8}-\d{4}\.json$/);
});

/* ---------------- Updates core ---------------- */

test("validateFeedUrl allows https anywhere and http only on localhost", () => {
  const https = validateFeedUrl("https://updates.example.com/latest.json");
  assert.equal(https.ok, true);
  assert.equal(https.value, "https://updates.example.com/latest.json");
  assert.equal(validateFeedUrl("  https://updates.example.com/latest.json  ").ok, true);
  assert.equal(validateFeedUrl("http://127.0.0.1:8080/latest.json").ok, true);
  assert.equal(validateFeedUrl("http://localhost:3000/latest.json").ok, true);
  assert.equal(validateFeedUrl("http://example.com/latest.json").ok, false);
  assert.match(validateFeedUrl("http://example.com/latest.json").message, /https/);
  assert.equal(validateFeedUrl("ftp://example.com/latest.json").ok, false);
  assert.equal(validateFeedUrl("javascript:alert(1)").ok, false);
  assert.equal(validateFeedUrl("").ok, false);
  assert.equal(validateFeedUrl("   ").ok, false);
  assert.equal(validateFeedUrl("not a url").ok, false);
  assert.equal(validateFeedUrl("https://").ok, false);
  assert.equal(validateFeedUrl("https://example.com/latest.json").ok, true);
});

test("formatSize and formatPublished are compact and deterministic", () => {
  assert.equal(formatSize(0), "");
  assert.equal(formatSize(-4), "");
  assert.equal(formatSize(undefined), "");
  assert.equal(formatSize(512), "512 B");
  assert.equal(formatSize(2048), "2 KB");
  assert.equal(formatSize(12.5 * 1024 * 1024), "12.5 MB");
  assert.equal(formatSize(42 * 1024 * 1024), "42 MB");
  assert.equal(formatSize(12345678), "11.8 MB");
  assert.equal(formatSize(1.5 * 1024 * 1024 * 1024), "1.50 GB");
  assert.equal(formatPublished("2027-01-10"), "Jan 10, 2027");
  assert.equal(formatPublished("2027-01-10T08:00:00Z"), "Jan 10, 2027");
  assert.equal(formatPublished("soon"), "soon");
  assert.equal(formatPublished(""), "");
  assert.equal(formatPublished(null), "");
  assert.equal(formatUpdWhen(""), "");
  assert.equal(formatUpdWhen("not a date"), "");
  assert.match(formatUpdWhen("2026-12-26T10:00:00.000Z"), /\bDec\b/);
  assert.match(formatUpdWhen("2026-12-26T10:00:00.000Z"), /\d{1,2}:\d{2}/);
  assert.doesNotMatch(formatUpdWhen("2026-12-26T10:00:00.000Z"), /NaN|Invalid/);
});

test("releaseMeta drops missing parts instead of printing empty separators", () => {
  assert.equal(
    releaseMeta({ codename: "Ember", published: "2027-01-10", sizeBytes: 42 * 1024 * 1024 }),
    "\"Ember\" · Published 2027-01-10 · 42 MB",
  );
  assert.equal(releaseMeta({ codename: "Ember", published: "2027-01-10" }), "\"Ember\" · Published 2027-01-10");
  assert.equal(releaseMeta({ version: "1.0.0" }), "");
  assert.equal(releaseMeta(null), "");
});

test("checkBanner reflects available, up to date, skipped and error results", () => {
  assert.equal(checkBanner(null), null);
  assert.equal(checkBanner({ status: "weird" }), null);

  const available = checkBanner({
    status: "available",
    latest: { version: "1.1.0", codename: "Ember", published: "2027-01-10", sizeBytes: 42 * 1024 * 1024, notes: [] },
  });
  assert.equal(available.tone, "info");
  assert.equal(available.title, "Version 1.1.0 is available");
  assert.match(available.text, /"Ember"/);
  assert.match(available.text, /42 MB/);
  assert.match(available.text, /Published 2027-01-10/);

  const current = checkBanner({ status: "up_to_date", checkedAt: "2026-12-26T10:00:00Z", currentVersion: "1.0.0" }, { currentVersion: "1.0.0", channel: "stable" });
  assert.equal(current.tone, "good");
  assert.equal(current.title, "You are on the latest version");
  assert.match(current.text, /Code Companion 1\.0\.0/);
  assert.match(current.text, /stable release/);

  const skipped = checkBanner({ status: "up_to_date", skipped: true, latest: { version: "1.1.0" } });
  assert.equal(skipped.tone, "info");
  assert.equal(skipped.title, "Version 1.1.0 is skipped");
  assert.match(skipped.text, /ignore this version/i);

  const offline = checkBanner({ status: "error", error: null, errorCode: "NETWORK" });
  assert.equal(offline.tone, "bad");
  assert.equal(offline.title, "Could not reach the update server");
  assert.ok(offline.text.length > 10);

  const bad = checkBanner({ status: "error", error: "Feed sent invalid JSON.", errorCode: "BAD_FEED" });
  assert.equal(bad.tone, "bad");
  assert.equal(bad.title, "Could not check for updates");
  assert.equal(bad.text, "Feed sent invalid JSON.");
});

test("prefsPatch sends only changed fields and validates the feed address", () => {
  const state = {
    feedUrl: "https://updates.example.com/latest.json",
    channel: "stable",
    autoCheck: true,
    defaultFeedUrl: "https://updates.example.com/latest.json",
  };

  const same = prefsPatch(state, { feedUrl: state.feedUrl, channel: "stable", autoCheck: true });
  assert.deepEqual(same, { patch: {}, error: null });

  const channel = prefsPatch(state, { feedUrl: state.feedUrl, channel: "beta", autoCheck: true });
  assert.deepEqual(channel, { patch: { channel: "beta" }, error: null });

  const auto = prefsPatch(state, { feedUrl: state.feedUrl, channel: "stable", autoCheck: false });
  assert.deepEqual(auto, { patch: { autoCheck: false }, error: null });

  const unchangedAuto = prefsPatch(state, { feedUrl: state.feedUrl, channel: "stable" });
  assert.deepEqual(unchangedAuto, { patch: {}, error: null }, "an omitted autoCheck means unchanged");

  const badFeed = prefsPatch(state, { feedUrl: "http://example.com/latest.json", channel: "beta", autoCheck: true });
  assert.equal(badFeed.error !== null, true);
  assert.match(badFeed.error, /https/i);
  assert.deepEqual(badFeed.patch, { channel: "beta" }, "a bad address blocks only the feed field");

  const newFeed = prefsPatch(state, { feedUrl: "https://cdn.example.com/feed.json", channel: "stable", autoCheck: true });
  assert.equal(newFeed.error, null);
  assert.equal(newFeed.patch.feedUrl, "https://cdn.example.com/feed.json");

  const padded = prefsPatch(state, { feedUrl: `  ${state.feedUrl}  `, channel: "stable", autoCheck: true });
  assert.deepEqual(padded, { patch: {}, error: null });

  const local = prefsPatch({ ...state, feedUrl: "" }, { feedUrl: "http://127.0.0.1:9000/latest.json", channel: "stable", autoCheck: true });
  assert.equal(local.error, null);
  assert.equal(local.patch.feedUrl, "http://127.0.0.1:9000/latest.json");
});

test("downloadSteps walks download, SHA-256 and install honestly", () => {
  const states = (dl) => downloadSteps(dl).map((s) => s.state);
  assert.deepEqual(states({ stage: "idle" }), ["todo", "todo", "todo"]);
  assert.deepEqual(states({ stage: "downloading" }), ["active", "todo", "todo"]);
  assert.deepEqual(states({ stage: "staged" }), ["done", "done", "todo"]);
  assert.deepEqual(states({ stage: "installer" }), ["done", "done", "todo"]);
  assert.deepEqual(states({ stage: "installing" }), ["done", "done", "active"]);
  assert.deepEqual(states({ stage: "error" }), ["todo", "todo", "todo"]);
  assert.deepEqual(downloadSteps({ stage: "staged" }).map((s) => s.label), ["Download", "SHA-256", "Install"]);
});

test("downloadModel describes each real stage without fake progress", () => {
  assert.equal(downloadModel({ stage: "idle" }), null);

  const downloading = downloadModel({ stage: "downloading" });
  assert.equal(downloading.tone, "info");
  assert.equal(downloading.spin, true);
  assert.equal(downloading.action, null);
  assert.match(downloading.title, /Downloading/);
  assert.ok(!/%/.test(downloading.title + downloading.text), "no invented percentage");

  const staged = downloadModel({ stage: "staged", result: { fileName: "code-companion-1.1.0.zip", staged: { dir: "C:/x/staging" } } });
  assert.equal(staged.tone, "good");
  assert.equal(staged.action, "restart");
  assert.match(staged.text, /code-companion-1\.1\.0\.zip/);
  assert.match(staged.text, /SHA-256/);

  const installer = downloadModel({ stage: "installer", result: { fileName: "CodeCompanionSetup.exe" } });
  assert.equal(installer.action, "installer");
  assert.match(installer.text, /CodeCompanionSetup\.exe/);

  const file = downloadModel({ stage: "file", result: { fileName: "update.bin" } });
  assert.equal(file.action, null);
  assert.equal(file.tone, "good");

  const installing = downloadModel({ stage: "installing", installer: false });
  assert.equal(installing.spin, true);
  assert.match(installing.title, /Restarting/);
  const installerRunning = downloadModel({ stage: "installing", installer: true });
  assert.match(installerRunning.title, /installer/);

  const mismatch = downloadModel({ stage: "error", error: { code: "HASH_MISMATCH" }, retry: "download" });
  assert.equal(mismatch.tone, "bad");
  assert.equal(mismatch.action, "retry-download");
  assert.match(mismatch.text, /SHA-256/);
  assert.match(mismatch.text, /Nothing was installed/);

  const installFail = downloadModel({ stage: "error", error: { code: "IO" }, retry: "install", title: "The update could not be installed" });
  assert.equal(installFail.title, "The update could not be installed");
  assert.equal(installFail.action, "retry-download");
});

test("errorAdvice covers the documented error codes", () => {
  assert.match(errorAdvice({ code: "HASH_MISMATCH" }), /deleted/i);
  assert.match(errorAdvice({ code: "NETWORK" }), /connection/i);
  assert.match(errorAdvice({ code: "TOO_LARGE" }), /512 MB/);
  assert.match(errorAdvice({ code: "UNSAFE_PATH" }), /updates folder/i);
  assert.match(errorAdvice({ code: "FORBIDDEN" }), /owner/i);
  assert.match(errorAdvice({ code: "UNAUTHENTICATED" }), /session/i);
  assert.match(errorAdvice({ code: "NO_DESKTOP" }), /desktop app/i);
  assert.equal(errorAdvice({ code: "WHATEVER", message: "Disk full." }), "Disk full.");
  assert.match(errorAdvice(null), /Nothing was installed/);
});

test("installPathFor prefers the staged folder and falls back to the archive path", () => {
  assert.equal(installPathFor({ path: "C:/updates/pkg.zip", staged: { dir: "C:/updates/staging-pkg" } }), "C:/updates/staging-pkg");
  assert.equal(installPathFor({ path: "C:/updates/setup.exe", staged: null }), "C:/updates/setup.exe");
  assert.equal(installPathFor(null), "");
  assert.equal(installPathFor({}), "");
});

test("channel labels and channel list are complete", () => {
  assert.deepEqual(CHANNELS.map((c) => c.id), ["stable", "beta"]);
  assert.equal(channelLabel("stable"), "Stable");
  assert.equal(channelLabel("beta"), "Beta");
  assert.equal(channelLabel("nightly"), "Nightly");
  assert.equal(channelLabel(undefined), "Stable");
});

test("every bridge invoke() call passes a plain request object (no { req } double wrap)", async () => {
  const { readFileSync, readdirSync, statSync } = await import("node:fs");
  const { join, dirname, sep } = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "js");
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name.endsWith(".js")) files.push(full);
    }
  };
  walk(root);
  const offenders = [];
  for (const file of files) {
    if (file.endsWith(`${sep}cc${sep}bridge.js`)) continue;
    const source = readFileSync(file, "utf8");
    if (/\{\s*req\s*:/.test(source)) offenders.push(file.slice(root.length + 1));
  }
  assert.deepEqual(offenders, [], "bridge.invoke adds the { req } wrapper itself; passing { req: ... } double-wraps it");
});

test("sound volume uses one smooth, bounded master curve", () => {
  assert.equal(soundGain(0), 0);
  assert.ok(Math.abs(soundGain(1) - 0.9) < 1e-9, "full volume tops out at 0.9, far below clipping");
  let prev = 0;
  for (const v of [0.05, 0.1, 0.25, 0.6, 0.75, 1]) {
    const g = soundGain(v);
    assert.ok(g > prev, `gain rises at ${v}`);
    assert.ok(g <= 0.9, `gain stays bounded at ${v}`);
    prev = g;
  }
  // Tap voice peak is 0.3 before the master gain; the master is applied once.
  assert.ok(Math.abs(0.3 * soundGain(0.6) - 0.1133) < 0.002, "default tap peak is about 0.11");
  assert.ok(Math.abs(0.3 * soundGain(1) - 0.27) < 1e-9, "full-volume tap peak is 0.27");
  assert.equal(soundGain(Number.NaN), 0);
  assert.equal(soundGain(5), 0.9);
  assert.equal(soundGain(-1), 0);
});
