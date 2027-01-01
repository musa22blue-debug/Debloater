import test from "node:test";
import assert from "node:assert/strict";
import {
  LICENCE_GRANTS_KEY, LICENCE_STORE_PREFIX, LICENCE_SUPPORT_KEY, STARTUP_STEPS, auditLicenceStore, collectActualHashes,
  evaluateIntegrity, evaluateShell, evaluateShellContext, expectedShell, hex, startupVerdict, tamperReason, verifyDevice,
} from "../js/cc/startup-core.js";
import { createLicenceRecord, createSupportRequest } from "../js/cc/licence-core.js";

const ACCOUNT = { id: "acc_owner", username: "owner", displayName: "Owner", role: "owner" };
const KEY = "CCAI-7K3M-9QX2-VB4N-H5T6";
const T0 = Date.parse("2026-12-31T12:00:00.000Z");

function memoryStorage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return {
    get length() { return map.size; },
    key(index) { return [...map.keys()][index] ?? null; },
    getItem(name) { return map.has(name) ? map.get(name) : null; },
    setItem(name, value) { map.set(name, String(value)); },
  };
}

const MANIFEST = { algorithm: "SHA-256", files: { "index.html": "aa11", "js/app.js": "BB22" } };

test("startup steps cover app files, shell, licence data, vault and this PC", () => {
  assert.deepEqual(STARTUP_STEPS.map((step) => step.id), ["integrity", "shell", "licence", "vault", "device"]);
  assert.ok(STARTUP_STEPS.every((step) => step.label && step.label.length > 2));
});

test("hex turns bytes into lower-case hex", () => {
  assert.equal(hex(new Uint8Array([0, 15, 255])), "000fff");
  assert.equal(hex(new Uint8Array([1, 2, 16]).buffer), "010210");
  assert.equal(hex(new Uint8Array([])), "");
});

test("integrity check passes when every hashed app file matches the manifest", () => {
  const ok = evaluateIntegrity(MANIFEST, { "index.html": "aa11", "js/app.js": "bb22" });
  assert.equal(ok.status, "ok");
  assert.equal(ok.checked, 2);
  assert.deepEqual(ok.mismatched, []);
  assert.match(ok.detail, /2 app files match the build manifest/);
});

test("integrity check fails when a readable file changed and warns when a file cannot be read", () => {
  const changed = evaluateIntegrity(MANIFEST, { "index.html": "aa11", "js/app.js": "dead" });
  assert.equal(changed.status, "fail");
  assert.deepEqual(changed.mismatched, ["js/app.js"]);
  assert.match(changed.detail, /1 of 2 app files differ/);
  // The failure names the file(s) that differ, so the user and the owner can see which one.
  assert.match(changed.detail, /\(js\/app\.js\)\.$/);
  // One changed file plus one unreadable file is still a failure, never hidden by the warning.
  const mixed = evaluateIntegrity(MANIFEST, { "index.html": "ff00", "js/app.js": null });
  assert.equal(mixed.status, "fail");
  assert.deepEqual(mixed.mismatched, ["index.html"]);
  assert.deepEqual(mixed.unreadable, ["js/app.js"]);
  assert.match(mixed.detail, /\(index\.html\)\.$/);
  const unreadable = evaluateIntegrity(MANIFEST, { "index.html": "aa11", "js/app.js": null });
  assert.equal(unreadable.status, "warn");
  assert.match(unreadable.detail, /1 of 2 app files could not be read/);
  assert.equal(unreadable.checked, 1);
  const noneReadable = evaluateIntegrity(MANIFEST, {});
  assert.equal(noneReadable.status, "warn");
  assert.deepEqual(noneReadable.unreadable, ["index.html", "js/app.js"]);
});

test("integrity detail lists the first two changed files and counts the rest", () => {
  const manifest = { files: { "a.js": "1", "b.js": "2", "c.js": "3", "d.js": "4", "e.js": "5" } };
  const three = evaluateIntegrity(manifest, { "a.js": "x", "b.js": "x", "c.js": "x", "d.js": "4", "e.js": "5" });
  assert.equal(three.status, "fail");
  assert.equal(three.detail, "3 of 5 app files differ from the build manifest (a.js, b.js and 1 more).");
  const four = evaluateIntegrity(manifest, { "a.js": "x", "b.js": "x", "c.js": "x", "d.js": "x", "e.js": "5" });
  assert.equal(four.detail, "4 of 5 app files differ from the build manifest (a.js, b.js and 2 more).");
  const one = evaluateIntegrity(manifest, { "a.js": "x", "b.js": "2", "c.js": "3", "d.js": "4", "e.js": "5" });
  assert.equal(one.detail, "1 of 5 app files differ from the build manifest (a.js).");
});

test("integrity check fails closed when the build manifest is missing or empty", () => {
  for (const manifest of [null, undefined, {}, { files: {} }, { files: [] }]) {
    const result = evaluateIntegrity(manifest, {});
    assert.equal(result.status, "fail");
    assert.match(result.detail, /missing or empty/);
    assert.deepEqual(result.mismatched, []);
  }
});

test("shell check accepts the expected shell and flags a mismatched one", () => {
  const expected = { name: "Code Companion", version: "2.9.0", codename: "Jasper", identifier: "com.codecompanion.app" };
  const info = { name: "Code Companion", version: "2.9.0", codename: "Jasper", identifier: "com.codecompanion.app", profile: "release" };
  const ok = evaluateShell(info, expected);
  assert.equal(ok.status, "ok");
  assert.deepEqual(ok.problems, []);
  assert.match(ok.detail, /Code Companion 2\.9\.0 “Jasper” · release build/);
  assert.match(evaluateShell({ ...info, profile: "debug" }, expected).detail, /development build/);

  const wrongVersion = evaluateShell({ ...info, version: "2.6.0" }, expected);
  assert.equal(wrongVersion.status, "fail");
  assert.deepEqual(wrongVersion.problems, ["version"]);
  const wrongShell = evaluateShell({ ...info, name: "Other App", identifier: "com.other.app", version: "1.0.0", codename: "Other" }, expected);
  assert.equal(wrongShell.status, "fail");
  assert.deepEqual(wrongShell.problems, ["name", "identifier", "version", "codename"]);
  const wrongCodename = evaluateShell({ ...info, codename: "Larch" }, expected);
  assert.equal(wrongCodename.status, "fail");
  assert.deepEqual(wrongCodename.problems, ["codename"]);
  const preview = evaluateShell(null, expected);
  assert.equal(preview.status, "info");
  assert.match(preview.detail, /browser preview/);
});

test("shell context fails when a preview debug hook is attached to the real desktop shell", () => {
  const expected = { name: "Code Companion", version: "2.9.0", codename: "Jasper", identifier: "com.codecompanion.app" };
  const info = { name: "Code Companion", version: "2.9.0", codename: "Jasper", identifier: "com.codecompanion.app", profile: "release" };
  // A) No hook: same result as evaluateShell.
  assert.deepEqual(evaluateShellContext(info, expected, { isTauri: true, previewHook: false }), evaluateShell(info, expected));
  assert.equal(evaluateShellContext(info, expected).status, "ok");
  // B) Real shell plus a preview debug hook is a failure, even with matching shell info.
  const hooked = evaluateShellContext(info, expected, { isTauri: true, previewHook: true });
  assert.equal(hooked.status, "fail");
  assert.deepEqual(hooked.problems, ["preview-hook"]);
  assert.equal(hooked.detail, "A preview debug hook is attached to the desktop app.");
  // C) A browser preview normally runs the preview shim, so the hook alone is not a failure.
  const browser = evaluateShellContext(info, expected, { isTauri: false, previewHook: true });
  assert.equal(browser.status, "ok");
  // D) The hook is a failure even when the shell did not report its info.
  const noInfo = evaluateShellContext(null, expected, { isTauri: true, previewHook: true });
  assert.equal(noInfo.status, "fail");
  assert.deepEqual(noInfo.problems, ["preview-hook"]);
});

test("licence store audit counts clean records, approvals and support messages", () => {
  const record = createLicenceRecord(ACCOUNT, { now: T0, key: KEY });
  const request = createSupportRequest({ reason: "lost-key", evidence: "I lost my key on Monday morning." }, ACCOUNT, record, { now: T0, id: "sup-1" }).request;
  const storage = memoryStorage({
    [`${LICENCE_STORE_PREFIX}${ACCOUNT.id}`]: JSON.stringify(record),
    [LICENCE_GRANTS_KEY]: JSON.stringify({ acc_owner: { at: new Date(T0).toISOString(), by: "owner", requestId: "sup-1" } }),
    [LICENCE_SUPPORT_KEY]: JSON.stringify([request]),
    "code-companion.v1": "{}",
  });
  const report = auditLicenceStore(storage);
  assert.equal(report.status, "ok");
  assert.equal(report.tampered, 0);
  assert.equal(report.records, 1);
  assert.equal(report.grants, 1);
  assert.equal(report.requests, 1);
  assert.match(report.detail, /Licence data is intact \(1 key record, 1 approval, 1 support message\)/);
});

test("licence store audit reports an empty PC as clean", () => {
  const report = auditLicenceStore(memoryStorage());
  assert.equal(report.status, "ok");
  assert.equal(report.tampered, 0);
  assert.equal(report.detail, "No licence data on this PC yet.");
});

test("licence store audit flags changed records, swapped keys with a stale key id and damaged inbox data", () => {
  const record = createLicenceRecord(ACCOUNT, { now: T0, key: KEY });
  const wrongAccount = memoryStorage({ [`${LICENCE_STORE_PREFIX}acc_other`]: JSON.stringify(record) });
  assert.equal(auditLicenceStore(wrongAccount).tampered, 1);

  const brokenRecord = memoryStorage({ [`${LICENCE_STORE_PREFIX}acc_owner`]: JSON.stringify({ ...record, key: "CCAI-2222", agreedAt: "never" }) });
  assert.equal(auditLicenceStore(brokenRecord).tampered, 1);
  assert.equal(auditLicenceStore(brokenRecord).records, 0);

  // A valid-looking key swapped into the record, while the stored keyId still names the old key.
  const swapped = memoryStorage({ [`${LICENCE_STORE_PREFIX}acc_owner`]: JSON.stringify({ ...record, key: "CCAI-2C8D-5F6G-8H9J-3K4M" }) });
  assert.equal(auditLicenceStore(swapped).tampered, 1);
  assert.equal(auditLicenceStore(swapped).records, 0);
  const swappedAndRekeyed = memoryStorage({ [`${LICENCE_STORE_PREFIX}acc_owner`]: JSON.stringify({ ...record, key: "CCAI-2C8D-5F6G-8H9J-3K4M", keyId: "3K4M" }) });
  assert.equal(auditLicenceStore(swappedAndRekeyed).records, 1);

  const badJson = memoryStorage({ [`${LICENCE_STORE_PREFIX}acc_owner`]: "{not json" });
  assert.equal(auditLicenceStore(badJson).tampered, 1);

  const badGrants = memoryStorage({ [LICENCE_GRANTS_KEY]: "{oops" });
  assert.equal(auditLicenceStore(badGrants).status, "warn");
  assert.equal(auditLicenceStore(badGrants).tampered, 1);

  const arrayGrants = memoryStorage({ [LICENCE_GRANTS_KEY]: "[]" });
  assert.equal(auditLicenceStore(arrayGrants).tampered, 1);

  const badGrantEntry = memoryStorage({ [LICENCE_GRANTS_KEY]: JSON.stringify({ acc_owner: { at: "not a date", by: "" } }) });
  assert.equal(auditLicenceStore(badGrantEntry).tampered, 1);

  const badSupport = memoryStorage({ [LICENCE_SUPPORT_KEY]: JSON.stringify([{ id: "x" }, "nope"]) });
  const badSupportReport = auditLicenceStore(badSupport);
  assert.equal(badSupportReport.tampered, 2);
  assert.equal(badSupportReport.requests, 0);
  assert.match(badSupportReport.detail, /2 licence entries look changed or damaged/);

  const noStorage = auditLicenceStore(null);
  assert.equal(noStorage.status, "warn");
  assert.match(noStorage.detail, /not available/);
});

test("device summary reports platform, architecture, cores and memory", () => {
  const full = verifyDevice({ platform: "windows-x64", arch: "x86_64" }, { cores: 8, memoryGb: 16 });
  assert.equal(full.platform, "windows x64");
  assert.equal(full.arch, "x86_64");
  assert.equal(full.cores, 8);
  assert.equal(full.memoryGb, 16);
  assert.equal(full.detail, "windows x64 · x86_64 · 8 logical cores · about 16 GB RAM");
  const bare = verifyDevice(null, {});
  assert.equal(bare.detail, "unknown · unknown");
  assert.equal(bare.cores, 0);
  const navOnly = verifyDevice(null, { platform: "Win32", cores: 4, memoryGb: 8 });
  assert.equal(navOnly.platform, "Win32");
  assert.equal(navOnly.detail, "Win32 · unknown · 4 logical cores · about 8 GB RAM");
});

test("verdict passes only when no check failed, and names the tamper reason", () => {
  const ok = startupVerdict([{ id: "a", status: "ok" }, { id: "b", status: "info" }]);
  assert.equal(ok.ok, true);
  assert.equal(ok.fails, 0);
  assert.equal(ok.warns, 0);
  assert.equal(ok.passed, 1);
  assert.match(ok.summary, /All checks passed/);

  const warned = startupVerdict([{ id: "a", status: "ok" }, { id: "b", status: "warn" }]);
  assert.equal(warned.ok, true);
  assert.equal(warned.warns, 1);
  assert.match(warned.summary, /with 1 note/);

  const failed = startupVerdict([
    { id: "integrity", status: "fail", detail: "2 of 10 app files differ from the build manifest." },
    { id: "shell", status: "ok" },
  ]);
  assert.equal(failed.ok, false);
  assert.equal(failed.fails, 1);
  assert.match(failed.summary, /found 1 problem/);
  assert.equal(tamperReason({ steps: [{ id: "integrity", status: "fail", detail: "2 of 10 app files differ from the build manifest." }] }), "2 of 10 app files differ from the build manifest.");
  assert.equal(tamperReason({ steps: [{ id: "shell", status: "ok" }] }), "");
  assert.equal(tamperReason(null), "");
  assert.equal(startupVerdict([]).ok, true);
});

test("expectedShell describes this build and matches the manifest gate", () => {
  assert.deepEqual(expectedShell(), {
    name: "Code Companion",
    identifier: "com.codecompanion.app",
    version: "2.9.0",
    codename: "Jasper",
  });
});

test("collectActualHashes uses shell hashes in the desktop shell, skips HTML there, and catches a changed script", async () => {
  const good = "a".repeat(64);
  const files = { "js/app.js": good, "index.html": "c".repeat(64) };
  const fetched = [];
  const actual = await collectActualHashes(files, {
    inShell: true,
    fromShell: { "js/app.js": good, "index.html": good },
    fetchHash: async (path) => { fetched.push(path); return good; },
  });
  assert.equal(actual["js/app.js"], good);
  assert.equal(actual["index.html"], null);
  assert.deepEqual(fetched, []);
  assert.equal(evaluateIntegrity({ files }, actual).status, "warn");
  const tampered = evaluateIntegrity({ files }, { ...actual, "js/app.js": "f".repeat(64) });
  assert.equal(tampered.status, "fail");
  assert.match(tampered.detail, /1 of 2 app files differ from the build manifest \(js\/app\.js\)/);
});

test("collectActualHashes falls back to fetch for scripts when the shell call fails, and HTML stays a note", async () => {
  const files = { "js/app.js": "b".repeat(64), "index.html": "c".repeat(64) };
  const fetched = [];
  const actual = await collectActualHashes(files, {
    inShell: true,
    fromShell: null,
    fetchHash: async (path) => { fetched.push(path); return "B".repeat(64); },
  });
  assert.equal(actual["js/app.js"], "b".repeat(64));
  assert.equal(actual["index.html"], null);
  assert.deepEqual(fetched, ["js/app.js"]);
  const report = evaluateIntegrity({ files }, actual);
  assert.equal(report.status, "warn");
  assert.deepEqual(report.unreadable, ["index.html"]);
});

test("collectActualHashes hashes every file in a browser tab and tolerates a failed fetch", async () => {
  const files = { "index.html": "c".repeat(64), "js/app.js": "b".repeat(64), "js/x.js": "d".repeat(64) };
  const actual = await collectActualHashes(files, {
    inShell: false,
    fromShell: null,
    fetchHash: async (path) => {
      if (path === "js/x.js") throw new Error("boom");
      return path === "index.html" ? "C".repeat(64) : "b".repeat(64);
    },
  });
  assert.equal(actual["index.html"], "c".repeat(64));
  assert.equal(actual["js/app.js"], "b".repeat(64));
  assert.equal(actual["js/x.js"], null);
  const report = evaluateIntegrity({ files }, actual);
  assert.equal(report.status, "warn");
  assert.deepEqual(report.unreadable, ["js/x.js"]);
});
