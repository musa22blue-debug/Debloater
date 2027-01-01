import test from "node:test";
import assert from "node:assert/strict";
import {
  PIRACY_CASES_KEY, PIRACY_CASE_LIMIT, PIRACY_SCENARIOS, clearPiracyCases, createPiracyCase, findPiracyCase,
  readPiracyCases, runPiracyScenario, savePiracyCase,
} from "../js/cc/piracy-core.js";
import { APP_CODENAME, APP_VERSION } from "../js/cc/gate-core.js";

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

const EXPECTED_SCENARIOS = [
  ["cracked-file", "Cracked app file", "App files", "block"],
  ["wiped-manifest", "Wiped build manifest", "App files", "block"],
  ["forged-shell", "Forged desktop shell", "Desktop shell", "block"],
  ["preview-hook", "Preview hook in the real shell", "Desktop shell", "block"],
  ["swapped-key", "Swapped licence key", "Licence data", "flag"],
  ["forged-approval", "Forged owner approval", "Licence data", "flag"],
  ["unlock-bypass", "Forced Refine AI unlock", "Refine AI lock", "block"],
];

test("piracy scenario list matches the documented order, detectors and severities", () => {
  assert.deepEqual(
    PIRACY_SCENARIOS.map((scenario) => [scenario.id, scenario.label, scenario.detector, scenario.severity]),
    EXPECTED_SCENARIOS,
  );
  assert.equal(new Set(PIRACY_SCENARIOS.map((scenario) => scenario.id)).size, PIRACY_SCENARIOS.length);
  for (const scenario of PIRACY_SCENARIOS) {
    assert.ok(scenario.summary.length > 20, `${scenario.id} has a summary`);
  }
});

test("every simulated pirated build is caught by the app's own detectors", () => {
  const expectations = {
    "cracked-file": /differ from the build manifest \(js\/app\.js\)/,
    "wiped-manifest": /missing or empty/i,
    "forged-shell": /does not match this build/,
    "preview-hook": /preview debug hook/,
    "swapped-key": /licence entry looks changed or damaged/,
    "forged-approval": /licence entry looks changed or damaged/,
    "unlock-bypass": /Refine AI stays locked: 1 of \d+ app files differ/,
  };
  for (const meta of PIRACY_SCENARIOS) {
    const result = runPiracyScenario(meta.id);
    assert.equal(result.id, meta.id);
    assert.equal(result.label, meta.label);
    assert.equal(result.detector, meta.detector);
    assert.equal(result.severity, meta.severity);
    assert.equal(result.caught, true, `${meta.id} is caught`);
    assert.match(result.detail, expectations[meta.id], `${meta.id} detail`);
    assert.ok(Array.isArray(result.checks) && result.checks.length >= 1, `${meta.id} reports what the detector said`);
    for (const check of result.checks) {
      assert.ok(check.name && check.status && check.detail, `${meta.id} check is complete`);
    }
  }
});

test("the forged shell test names the wrong shell fields", () => {
  const result = runPiracyScenario("forged-shell");
  assert.match(result.detail, /version/);
  assert.match(result.detail, /codename/);
});

test("the caught app-file test reports one changed file and its name", () => {
  const result = runPiracyScenario("cracked-file");
  assert.match(result.detail, /^1 of \d+ app files differ/);
  assert.equal(result.checks[0].status, "fail");
});

test("piracy scenarios never read or write the browser's real local storage", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const touched = [];
  const trap = {
    get length() { touched.push("length"); return 0; },
    key() { touched.push("key"); return null; },
    getItem() { touched.push("getItem"); return null; },
    setItem() { touched.push("setItem"); },
    removeItem() { touched.push("removeItem"); },
  };
  Object.defineProperty(globalThis, "localStorage", { value: trap, configurable: true, writable: true });
  try {
    for (const meta of PIRACY_SCENARIOS) {
      const result = runPiracyScenario(meta.id);
      assert.equal(result.caught, true, `${meta.id} is caught without real storage`);
    }
    assert.deepEqual(touched, []);
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  }
});

test("unknown scenarios and broken context fail safely", () => {
  const unknown = runPiracyScenario("no-such-test");
  assert.equal(unknown.caught, false);
  assert.equal(unknown.detail, "Unknown test.");
  assert.deepEqual(unknown.checks, []);
  assert.equal(unknown.severity, "flag");
  assert.equal(runPiracyScenario(undefined).caught, false);
  // A null context must not crash a scenario.
  assert.equal(runPiracyScenario("forged-shell", null).caught, true);
});

test("createPiracyCase copies the caught result and the person into a case record", () => {
  const result = runPiracyScenario("cracked-file");
  const user = { id: "acc_owner", username: "owner", displayName: "Owner Person", role: "owner" };
  const device = { platform: "windows x64", arch: "x86_64", cores: 12, memoryGb: 16, detail: "windows x64 · x86_64 · 12 logical cores" };
  const now = Date.parse("2026-12-31T20:00:00.000Z");
  const record = createPiracyCase({ result, user, device, now, id: "CC-ABC234" });
  assert.equal(record.id, "CC-ABC234");
  assert.equal(record.at, "2026-12-31T20:00:00.000Z");
  assert.equal(record.simulated, true);
  assert.equal(record.testId, "cracked-file");
  assert.equal(record.testLabel, "Cracked app file");
  assert.equal(record.severity, "block");
  assert.equal(record.detector, "App files");
  assert.equal(record.caught, true);
  assert.equal(record.detail, result.detail);
  assert.equal(record.name, "Owner Person");
  assert.equal(record.username, "owner");
  assert.equal(record.accountId, "acc_owner");
  assert.equal(record.role, "owner");
  assert.equal(record.platform, "windows x64");
  assert.equal(record.arch, "x86_64");
  assert.equal(record.cores, 12);
  assert.equal(record.memoryGb, 16);
  assert.equal(record.device, "windows x64 · x86_64 · 12 logical cores");
  assert.equal(record.appVersion, APP_VERSION);
  assert.equal(record.codename, APP_CODENAME);
});

test("createPiracyCase fills safe defaults and makes readable case ids", () => {
  const bare = createPiracyCase();
  assert.match(bare.id, /^CC-[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(bare.simulated, true);
  assert.equal(bare.caught, false);
  assert.equal(bare.name, "Unknown");
  assert.equal(bare.role, "learner");
  assert.equal(bare.username, "");
  assert.equal(bare.platform, "unknown");
  assert.equal(bare.cores, 0);
  assert.equal(bare.memoryGb, 0);
  assert.ok(Number.isFinite(Date.parse(bare.at)));
  const ids = new Set(Array.from({ length: 12 }, () => createPiracyCase().id));
  assert.ok(ids.size > 6, "generated case ids vary");

  const long = createPiracyCase({
    result: { id: "x", label: "y", detail: "d".repeat(900), caught: true },
    user: { username: "only-name" },
    device: { cores: "many", memoryGb: -3 },
  });
  assert.equal(long.name, "only-name");
  assert.equal(long.detail.length, 300);
  assert.equal(long.cores, 0);
  assert.equal(long.memoryGb, 0);
  assert.equal(long.severity, "flag");
});

test("case files save newest first, can be found and can be cleared", () => {
  const storage = memoryStorage();
  const first = createPiracyCase({ id: "CC-AAAAAA", now: 1000 });
  const second = createPiracyCase({ id: "CC-BBBBBB", now: 2000 });
  const third = createPiracyCase({ id: "CC-CCCCCC", now: 3000 });
  assert.equal(savePiracyCase(first, storage), first);
  assert.equal(savePiracyCase(second, storage), second);
  assert.equal(savePiracyCase(third, storage), third);
  assert.deepEqual(readPiracyCases(storage).map((item) => item.id), ["CC-CCCCCC", "CC-BBBBBB", "CC-AAAAAA"]);
  assert.equal(findPiracyCase("CC-BBBBBB", storage)?.at, second.at);
  assert.equal(findPiracyCase("CC-MISSING", storage), null);
  assert.equal(findPiracyCase("", storage), null);
  const stored = JSON.parse(storage.getItem(PIRACY_CASES_KEY));
  assert.equal(stored.length, 3);
  assert.equal(stored[0].simulated, true);

  // Saving the same id again replaces the old copy and moves it to the front.
  const updated = { ...first, name: "Updated" };
  savePiracyCase(updated, storage);
  assert.deepEqual(readPiracyCases(storage).map((item) => item.id), ["CC-AAAAAA", "CC-CCCCCC", "CC-BBBBBB"]);
  assert.equal(readPiracyCases(storage).filter((item) => item.id === "CC-AAAAAA").length, 1);

  assert.equal(clearPiracyCases(storage), true);
  assert.deepEqual(readPiracyCases(storage), []);
  assert.equal(storage.getItem(PIRACY_CASES_KEY), null);
});

test("saved case files are capped at 25 and newest win", () => {
  const storage = memoryStorage();
  for (let i = 0; i < 30; i += 1) {
    savePiracyCase(createPiracyCase({ id: `CC-TEST${String(i).padStart(2, "0")}`, now: 1000 + i }), storage);
  }
  const list = readPiracyCases(storage);
  assert.equal(list.length, PIRACY_CASE_LIMIT);
  assert.equal(list[0].id, "CC-TEST29");
  assert.equal(list.at(-1).id, "CC-TEST05");
});

test("damaged or missing storage never breaks the case list", () => {
  const broken = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
  assert.deepEqual(readPiracyCases(broken), []);
  assert.equal(savePiracyCase(createPiracyCase(), broken), null);
  assert.equal(clearPiracyCases(broken), false);
  assert.deepEqual(readPiracyCases(memoryStorage({ [PIRACY_CASES_KEY]: "{not json" })), []);
  assert.deepEqual(readPiracyCases(memoryStorage({ [PIRACY_CASES_KEY]: JSON.stringify({ a: 1 }) })), []);
  assert.deepEqual(readPiracyCases(memoryStorage({ [PIRACY_CASES_KEY]: JSON.stringify([null, 5, "x", [], { id: "CC-OK" }, { id: "CC-OK2" }]) })).map((item) => item.id), ["CC-OK", "CC-OK2"]);
  assert.equal(savePiracyCase(null, memoryStorage()), null);
  assert.equal(savePiracyCase([], memoryStorage()), null);
  assert.deepEqual(readPiracyCases(null), []);
  assert.deepEqual(readPiracyCases(), []);
  assert.equal(savePiracyCase(createPiracyCase()), null);
  assert.equal(clearPiracyCases(), false);
  assert.equal(findPiracyCase("CC-AAAAAA"), null);
});
