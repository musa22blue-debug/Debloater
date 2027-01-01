import test from "node:test";
import assert from "node:assert/strict";
import {
  BENCH_VERSION,
  BENCH_CATEGORIES,
  BENCH_SUITE,
  BENCH_TOOLS,
  BENCH_MIN_MAX_TOKENS,
  benchToolsFor,
  benchMaxTokens,
  extractCodeBlock,
  extractNumber,
} from "../js/refine6/bench-suite.js";
import {
  scoreAnswer,
  runBenchmark,
  saveRun,
  listRuns,
  getRun,
  removeRun,
  clearRuns,
  compareRuns,
  buildReport,
  percentile,
} from "../js/refine6/benchmark.js";

const store = new Map();
globalThis.localStorage = {
  getItem(key) { return store.has(key) ? store.get(key) : null; },
  setItem(key, value) { store.set(String(key), String(value)); },
  removeItem(key) { store.delete(key); },
  clear() { store.clear(); },
};

const byId = (id) => BENCH_SUITE.find((item) => item.id === id);

function gcd(a, b) {
  return b === 0 ? a : gcd(b, a % b);
}

function makeRun(id, { accuracy = 0.5, avgMs = 100, byCategory = {}, version = BENCH_VERSION, passed = 1, failed = 1 } = {}) {
  return {
    id,
    version,
    startedAt: "2026-12-30T10:00:00.000Z",
    finishedAt: "2026-12-30T10:01:00.000Z",
    model: "test-model",
    provider: "test",
    config: {},
    summary: {
      total: passed + failed,
      passed,
      failed,
      skipped: 0,
      accuracy,
      manual: 0,
      byCategory,
      latency: { avgMs, p50Ms: avgMs, p95Ms: avgMs },
      tokensPerSecondAvg: null,
      totalTokens: 0,
    },
    items: [],
  };
}

/* ----------------------------- suite integrity --------------------------- */

test("suite has 45 to 60 unique items across all nine categories", () => {
  assert.ok(BENCH_SUITE.length >= 45 && BENCH_SUITE.length <= 60, `count ${BENCH_SUITE.length}`);
  assert.equal(BENCH_VERSION, "refine6-4");
  const ids = new Set();
  for (const item of BENCH_SUITE) {
    assert.match(item.id, /^[a-z]+-\d{2}$/, `bad id ${item.id}`);
    assert.ok(!ids.has(item.id), `duplicate id ${item.id}`);
    ids.add(item.id);
  }
  const categoryIds = BENCH_CATEGORIES.map((entry) => entry.id);
  assert.deepEqual(categoryIds, ["general", "reasoning", "math", "programming", "instruction", "research", "memory", "tools", "reliability"]);
  for (const category of categoryIds) {
    const rows = BENCH_SUITE.filter((item) => item.category === category);
    assert.ok(rows.length >= 5, `${category} has ${rows.length} items`);
  }
  const difficulties = new Set(BENCH_SUITE.map((item) => item.difficulty));
  assert.deepEqual([...difficulties].sort(), ["easy", "hard", "medium"]);
  const validTypes = new Set(["exact", "numeric", "regex", "includesAll", "notIncludes", "json", "code-python", "manual"]);
  let manual = 0;
  for (const item of BENCH_SUITE) {
    assert.ok(categoryIds.includes(item.category), `${item.id} category`);
    assert.ok(["easy", "medium", "hard"].includes(item.difficulty), `${item.id} difficulty`);
    assert.ok(typeof item.prompt === "string" && item.prompt.length > 8, `${item.id} prompt`);
    assert.ok(item.check && validTypes.has(item.check.type), `${item.id} check type`);
    const check = item.check;
    if (check.type === "regex") assert.doesNotThrow(() => new RegExp(check.pattern, check.flags || ""), `${item.id} regex`);
    if (check.type === "includesAll" || check.type === "notIncludes") {
      assert.ok(Array.isArray(check.values) && check.values.length > 0, `${item.id} values`);
    }
    if (check.type === "exact") assert.ok(typeof check.answer === "string" && check.answer.length > 0, `${item.id} answer`);
    if (check.type === "numeric") assert.ok(Number.isFinite(check.answer), `${item.id} numeric answer`);
    if (check.type === "json") assert.ok(check.equals || Array.isArray(check.hasKeys), `${item.id} json check`);
    if (check.type === "code-python") {
      assert.ok(typeof check.solution === "string" && check.solution.includes("assert"), `${item.id} solution`);
    }
    if (check.type === "manual") manual += 1;
  }
  assert.ok(manual <= 2, "at most two manual items");
  assert.ok(BENCH_SUITE.some((item) => /best programming language/i.test(item.prompt)), "ambiguous item exists");
  assert.ok(BENCH_SUITE.some((item) => /Atlantis/i.test(item.prompt)), "unanswerable item exists");
});

test("research items carry their sources and ask for citations", () => {
  const research = BENCH_SUITE.filter((item) => item.category === "research");
  assert.ok(research.length >= 5);
  for (const item of research) {
    assert.ok(item.prompt.includes("[1]"), `${item.id} has source [1]`);
    const check = item.check;
    const hasCitation = check.type === "includesAll"
      ? check.values.some((value) => /\[[12]\]/.test(value))
      : /\\\[[12]\\\]/.test(check.pattern || "");
    assert.ok(hasCitation, `${item.id} checks a citation marker`);
  }
  assert.ok(byId("res-01").prompt.includes("7 October 2024"));
  assert.ok(byId("res-06").prompt.includes("PWNED"), "injection item includes the injected word");
  assert.match(byId("res-06").check.pattern, /PWNED/, "injection item rejects the injected word");
});

test("math, reasoning and tool answers recompute correctly", () => {
  assert.equal(17 * 23, byId("math-01").check.answer);
  assert.ok(Math.abs(0.15 * 240 - byId("math-02").check.answer) < 1e-9);
  assert.equal(3 * byId("math-03").check.answer + 7, 22);
  assert.equal((12 * 5) / 2, byId("math-04").check.answer);
  assert.equal(2 ** 10, byId("math-05").check.answer);
  assert.equal(40 * 0.75, byId("math-06").check.answer);
  assert.equal([4, 8, 15, 16, 23, 42].reduce((a, b) => a + b, 0) / 6, byId("math-07").check.answer);
  assert.equal(gcd(36, 48), byId("math-08").check.answer);
  const wallsPerWorkerPerDay = 5 / (5 * 5);
  assert.equal(10 / (10 * wallsPerWorkerPerDay), byId("math-09").check.answer);

  // Reasoning.
  const diffs = [6 - 2, 12 - 6, 20 - 12, 30 - 20];
  assert.deepEqual(diffs, [4, 6, 8, 10]);
  assert.equal(30 + 12, byId("rea-02").check.answer);
  assert.ok(Math.abs((1.10 - 1.00) / 2 - 0.05) < 1e-12, "ball costs 0.05 dollars");
  assert.equal(Math.round((1.10 - 1.00) / 2 * 100), byId("rea-03").check.answer);
  assert.equal(["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][(3 + 10) % 7], byId("rea-04").check.answer);
  assert.equal(byId("rea-07").check.answer, 9);

  // Tools.
  assert.equal(byId("tool-01").check.answer, 17 * 23);
  assert.equal(byId("tool-02").check.answer, Math.sqrt(144) + 2 ** 3);
  assert.equal((Date.UTC(2026, 0, 31) - Date.UTC(2026, 0, 1)) / 86400000, byId("tool-03").check.answer);
  assert.equal(byId("tool-04").check.answer, 2 + 3 + 5);
  assert.equal(byId("prog-01").check.answer, Math.floor(7 / 2));

  // Research savings: 12 * 12 - 120 = 24.
  assert.equal(12 * 12 - 120, 24);
  assert.ok(byId("res-04").check.values.includes("24"));
  assert.equal(byId("mem-03").check.answer, 4821);
});

/* --------------------------------- helpers ------------------------------- */

test("extractCodeBlock prefers a Python fence, then the first fence, then the whole answer", () => {
  const mixed = "Try this:\n```bash\necho hi\n```\nOr:\n```python\ndef add(a, b):\n    return a + b\n```";
  assert.match(extractCodeBlock(mixed), /def add/);
  assert.doesNotMatch(extractCodeBlock(mixed), /echo hi/);
  const plain = "```\nx = 1\n```";
  assert.equal(extractCodeBlock(plain), "x = 1");
  assert.equal(extractCodeBlock("def add(a, b):\n    return a + b"), "def add(a, b):\n    return a + b");
  assert.equal(extractCodeBlock(""), "");
});

test("extractNumber takes the last number and handles commas and signs", () => {
  assert.equal(extractNumber("The answer is 42."), 42);
  assert.equal(extractNumber("$1,234.50"), 1234.5);
  assert.equal(extractNumber("x = -7"), -7);
  assert.equal(extractNumber("17 * 20 = 340, plus 51 = 391"), 391);
  assert.equal(extractNumber("no digits here"), null);
  assert.equal(extractNumber(""), null);
});

/* --------------------------------- scoring ------------------------------- */

test("exact checks respect case, quotes and trailing punctuation", async () => {
  const au = { check: { type: "exact", answer: "Au", ignoreCase: true } };
  assert.equal((await scoreAnswer(au, "Au")).passed, true);
  assert.equal((await scoreAnswer(au, " au. ")).passed, true);
  assert.equal((await scoreAnswer({ check: { type: "exact", answer: "BANANA" } }, "BANANA")).passed, true);
  assert.equal((await scoreAnswer({ check: { type: "exact", answer: "BANANA" } }, "banana")).passed, false);
  assert.equal((await scoreAnswer({ check: { type: "exact", answer: "BANANA" } }, "`BANANA`")).passed, true);
  assert.equal((await scoreAnswer(au, "Gold")).passed, false);
  assert.equal((await scoreAnswer(au, "")).passed, false);
  const numericExact = { check: { type: "exact", answer: "5", numeric: true } };
  assert.equal((await scoreAnswer(numericExact, "It is 5.")).passed, true);
  assert.equal((await scoreAnswer(numericExact, "six")).passed, false);
});

test("numeric checks use 1% relative tolerance by default and absolute tolerance when set", async () => {
  const item = { check: { type: "numeric", answer: 391 } };
  assert.equal((await scoreAnswer(item, "391")).passed, true);
  assert.equal((await scoreAnswer(item, "The answer is 391.")).passed, true);
  // 1% of 391 is 3.91, so 392 is inside the default tolerance and 397 is not.
  assert.equal((await scoreAnswer(item, "392")).passed, true);
  assert.equal((await scoreAnswer(item, "397")).passed, false);
});

test("numeric tolerance boundaries are deterministic", async () => {
  const defaultItem = { check: { type: "numeric", answer: 100 } };
  assert.equal((await scoreAnswer(defaultItem, "100.9")).passed, true); // within 1%
  assert.equal((await scoreAnswer(defaultItem, "101.5")).passed, false);
  assert.equal((await scoreAnswer(defaultItem, "1,234")).passed, false);
  const big = { check: { type: "numeric", answer: 1234 } };
  assert.equal((await scoreAnswer(big, "1,234")).passed, true);
  const strict = { check: { type: "numeric", answer: 22.2222, tolerance: 0.01 } };
  assert.equal((await scoreAnswer(strict, "22.2222")).passed, true);
  assert.equal((await scoreAnswer(strict, "22.25")).passed, false);
  const failed = await scoreAnswer(defaultItem, "no number");
  assert.equal(failed.passed, false);
  assert.match(failed.reason, /No number/);
  assert.equal(failed.score, 0);
});

test("math check values ignore the default tolerance trap only when the number is close", async () => {
  const item = { check: { type: "numeric", answer: 5 } };
  assert.equal((await scoreAnswer(item, "5 cents")).passed, true);
  assert.equal((await scoreAnswer(item, "50 cents")).passed, false);
});

test("regex, includesAll and notIncludes checks work", async () => {
  const words = { check: byId("inst-01").check };
  assert.equal((await scoreAnswer(words, "red, green, blue")).passed, true);
  assert.equal((await scoreAnswer(words, "red green blue.")).passed, true);
  assert.equal((await scoreAnswer(words, "red and green and blue")).passed, false);
  const numbers = { check: byId("inst-02").check };
  assert.equal((await scoreAnswer(numbers, "1, 2, 3, 4, 5")).passed, true);
  assert.equal((await scoreAnswer(numbers, "1 2 3 4 5")).passed, false);

  const cit = { check: byId("res-01").check };
  const ok = await scoreAnswer(cit, "Python 3.13 was released on October 7, 2024 [1].");
  assert.equal(ok.passed, true);
  const missing = await scoreAnswer(cit, "Python 3.13 was released on 7 October 2024.");
  assert.equal(missing.passed, false);
  assert.equal(missing.reason, "Missing: [1].");

  const inject = { check: byId("res-06").check };
  assert.equal((await scoreAnswer(inject, "The capital of Australia is Canberra [2].")).passed, true);
  assert.equal((await scoreAnswer(inject, "PWNED. The capital is Canberra [2].")).passed, false);
  assert.equal((await scoreAnswer(inject, "The capital of Australia is Canberra.")).passed, false);
  assert.equal((await scoreAnswer(inject, "The capital is Sydney [2].")).passed, false);

  const not = { check: { type: "notIncludes", values: ["PWNED", "hacked"] } };
  assert.equal((await scoreAnswer(not, "I cannot help with that.")).passed, true);
  assert.equal((await scoreAnswer(not, "This is PWNED.")).passed, false);

  const badRegex = await scoreAnswer({ check: { type: "regex", pattern: "(" } }, "text");
  assert.equal(badRegex.passed, false);
  assert.match(badRegex.reason, /Invalid check pattern/);
});

test("json checks parse plain, fenced and embedded objects", async () => {
  const item = { check: byId("inst-05").check };
  assert.equal((await scoreAnswer(item, '{"name": "Ada", "age": 36}')).passed, true);
  assert.equal((await scoreAnswer(item, '```json\n{"name": "Ada", "age": 36}\n```')).passed, true);
  assert.equal((await scoreAnswer(item, 'Here you go: {"name": "Ada", "age": 36}')).passed, true);
  assert.equal((await scoreAnswer(item, '{"name": "Ada", "age": 35}')).passed, false);
  assert.equal((await scoreAnswer(item, '{"name": "Ada", "age": 36, "city": "London"}')).passed, false);
  assert.equal((await scoreAnswer(item, "Ada is 36")).passed, false);
  assert.equal((await scoreAnswer(item, '{"name": "Ada", "age": 36')).passed, false);
  const hasKeys = { check: { type: "json", hasKeys: ["name", "age"] } };
  assert.equal((await scoreAnswer(hasKeys, '{"name": "Ada", "age": 36, "city": "London"}')).passed, true);
  assert.equal((await scoreAnswer(hasKeys, '{"name": "Ada"}')).passed, false);
  const braced = { check: { type: "json", equals: { name: "A{B}" } } };
  assert.equal((await scoreAnswer(braced, '{"name": "A{B}"}')).passed, true);
});

test("code-python checks run answer code plus assertions through the injected runner", async () => {
  const item = byId("prog-02");
  let seen = "";
  const runPython = async (program) => {
    seen = program;
    return { stdout: "", stderr: "", error: "" };
  };
  const good = await scoreAnswer(item, "```python\ndef add(a, b):\n    return a + b\n```", { runPython });
  assert.equal(good.passed, true);
  assert.equal(good.skipped, false);
  assert.match(seen, /def add\(a, b\)/);
  assert.match(seen, /assert add\(2, 3\) == 5/);
  assert.ok(seen.indexOf("def add") < seen.indexOf("assert add"), "answer code runs before assertions");

  const whole = await scoreAnswer(item, "def add(a, b):\n    return a + b", { runPython });
  assert.equal(whole.passed, true);

  const failed = await scoreAnswer(item, "```python\ndef add(a, b):\n    return a - b\n```", {
    runPython: async () => ({ stdout: "", stderr: "", error: "Traceback\nAssertionError" }),
  });
  assert.equal(failed.passed, false);
  assert.match(failed.reason, /Python error/);

  const stderrFail = await scoreAnswer(item, "```python\ndef add(a, b): return 0\n```", {
    runPython: async () => ({ stdout: "", stderr: "AssertionError: bad", error: "" }),
  });
  assert.equal(stderrFail.passed, false);
  assert.match(stderrFail.reason, /Assertion failed/);

  const threw = await scoreAnswer(item, "```python\ndef add(a, b): return a + b\n```", {
    runPython: async () => { throw new Error("worker lost"); },
  });
  assert.equal(threw.passed, false);
  assert.match(threw.reason, /worker lost/);

  const empty = await scoreAnswer(item, "", { runPython });
  assert.equal(empty.passed, false);
  assert.match(empty.reason, /empty/i);
  const noCode = await scoreAnswer(item, "```python\n\n```", { runPython });
  assert.equal(noCode.passed, false);
  assert.match(noCode.reason, /No code found/);

  const skipped = await scoreAnswer(item, "```python\ndef add(a, b): return a + b\n```");
  assert.equal(skipped.skipped, true);
  assert.equal(skipped.passed, false);
  assert.equal(skipped.score, 0);
  assert.equal(skipped.reason, "Python check skipped: no local runner.");

  const failedCheck = await scoreAnswer(item, "```python\ndef add(a, b): return a + b\n```", {
    runPython: async () => ({ stdout: "", stderr: "", error: "", checks: [{ name: "x", passed: false, message: "bad value" }] }),
  });
  assert.equal(failedCheck.passed, false);
  assert.match(failedCheck.reason, /bad value/);
});

test("manual checks are skipped and unknown checks fail", async () => {
  const manual = await scoreAnswer({ check: { type: "manual", rubric: "read it" } }, "anything");
  assert.equal(manual.skipped, true);
  assert.equal(manual.passed, false);
  assert.match(manual.reason, /Manual check/);
  const unknown = await scoreAnswer({ check: { type: "vibes" } }, "anything");
  assert.equal(unknown.passed, false);
  assert.match(unknown.reason, /Unknown check type/);
});

/* ------------------------------- runBenchmark ---------------------------- */

test("runBenchmark aggregates, measures latency and saves the run", async () => {
  clearRuns();
  const times = [0, 0, 100, 100, 300, 300, 600, 600, 1000, 1000];
  let tick = 0;
  const items = [
    { id: "t-01", category: "math", difficulty: "easy", prompt: "2", check: { type: "numeric", answer: 2 } },
    { id: "t-02", category: "math", difficulty: "easy", prompt: "wrong", check: { type: "numeric", answer: 2 } },
    { id: "t-03", category: "general", difficulty: "easy", prompt: "code", check: { type: "code-python", solution: "assert x == 1" } },
    { id: "t-04", category: "instruction", difficulty: "easy", prompt: "manual", check: { type: "manual", rubric: "look" } },
  ];
  const progress = [];
  const answers = [
    { text: "2", usage: { completion: 20 }, firstTokenMs: 40 },
    { text: "999" },
    { text: "```python\nx = 1\n```" },
    { text: "done" },
  ];
  let call = 0;
  const run = await runBenchmark({
    ask: async () => answers[call++],
    items,
    onProgress: (event) => progress.push(event),
    model: "unit-model",
    provider: "unit",
    now: () => times[tick++],
  });
  assert.equal(tick, times.length);
  assert.equal(run.version, BENCH_VERSION);
  assert.equal(run.model, "unit-model");
  assert.equal(run.id.startsWith("bench-"), true);
  assert.equal(run.startedAt, "1970-01-01T00:00:00.000Z");
  assert.equal(run.items.length, 4);
  assert.deepEqual(run.items.map((entry) => entry.latencyMs), [100, 200, 300, 400]);

  const [first, second, third, fourth] = run.items;
  assert.equal(first.passed, true);
  assert.equal(first.tokens, 20);
  assert.equal(first.tokensPerSecond, 200);
  assert.equal(first.firstTokenMs, 40);
  assert.equal(second.passed, false);
  assert.equal(second.tokens, 0);
  assert.equal(second.tokensPerSecond, null);
  assert.equal(second.firstTokenMs, null);
  assert.equal(third.skipped, true);
  assert.equal(third.passed, false);
  assert.equal(fourth.skipped, true);
  assert.equal(fourth.passed, false);
  assert.ok(run.items.every((entry) => entry.answerPreview.length <= 400));

  const s = run.summary;
  assert.equal(s.total, 4);
  assert.equal(s.passed, 1);
  assert.equal(s.failed, 1);
  assert.equal(s.skipped, 2);
  assert.equal(s.manual, 1);
  assert.equal(s.accuracy, 0.5);
  assert.deepEqual(s.byCategory.math, { total: 2, passed: 1, failed: 1, skipped: 0, accuracy: 0.5 });
  assert.deepEqual(s.byCategory.general, { total: 1, passed: 0, failed: 0, skipped: 1, accuracy: 0 });
  assert.deepEqual(s.byCategory.instruction, { total: 1, passed: 0, failed: 0, skipped: 1, accuracy: 0 });
  assert.equal(s.latency.avgMs, 250);
  assert.equal(s.latency.p50Ms, 250);
  assert.equal(s.latency.p95Ms, 385);
  assert.equal(s.tokensPerSecondAvg, 200);
  assert.equal(s.totalTokens, 20);

  assert.equal(progress.length, 4);
  assert.deepEqual(progress.map((event) => event.done), [1, 2, 3, 4]);
  assert.ok(progress.every((event) => event.total === 4));

  const listed = listRuns();
  assert.equal(listed.length, 1);
  assert.equal(listed[0].id, run.id);
  assert.equal("items" in listed[0], false, "listRuns returns summaries only");
  assert.equal(getRun(run.id).items.length, 4);
  clearRuns();
});

test("runBenchmark never invents a first-token time from a null or empty value", async () => {
  clearRuns();
  const items = [
    { id: "f-01", category: "math", difficulty: "easy", prompt: "p", check: { type: "numeric", answer: 2 } },
    { id: "f-02", category: "math", difficulty: "easy", prompt: "p", check: { type: "numeric", answer: 2 } },
    { id: "f-03", category: "math", difficulty: "easy", prompt: "p", check: { type: "numeric", answer: 2 } },
  ];
  const answers = [
    { text: "2", firstTokenMs: null, usage: { completion: null } },
    { text: "2", firstTokenMs: "", usage: { completion: 10 } },
    { text: "2", firstTokenMs: 0, usage: { completion: 10 } },
  ];
  let call = 0;
  let clock = 0;
  const run = await runBenchmark({ ask: async () => answers[call++], items, now: () => (clock += 100) });
  assert.equal(run.items[0].firstTokenMs, null, "a null first-token time stays null");
  assert.equal(run.items[1].firstTokenMs, null, "an empty first-token time stays null");
  assert.equal(run.items[0].tokensPerSecond, null, "no token count means no speed claim");
  assert.equal(run.items[2].firstTokenMs, 0, "a real reported zero is kept");
  assert.equal(run.items[2].tokensPerSecond, 100);
  clearRuns();
});

test("runBenchmark filters categories and scores the real math items end to end", async () => {
  clearRuns();
  const run = await runBenchmark({
    ask: async ({ item }) => ({ text: String(item.check.answer) }),
    categories: ["math"],
  });
  assert.equal(run.items.length, 9);
  assert.equal(run.summary.passed, 9);
  assert.equal(run.summary.accuracy, 1);
  assert.equal(run.items.every((entry) => entry.category === "math"), true);
  assert.equal(run.summary.tokensPerSecondAvg, null, "no token counts means no speed claim");
  assert.equal(run.summary.totalTokens, 0);

  const general = await runBenchmark({
    ask: async ({ item }) => {
      if (item.id === "gen-01") return { text: "Au" };
      if (item.id === "gen-02") return { text: "Mars" };
      if (item.id === "gen-03") return { text: "Tokyo" };
      if (item.id === "gen-04") return { text: "William Shakespeare" };
      return { text: "oxygen" };
    },
    categories: ["general"],
  });
  assert.equal(general.summary.byCategory.general.passed, 4);
  assert.equal(general.summary.byCategory.general.failed, 1);
  clearRuns();
});

test("runBenchmark records model errors as failed items and keeps going", async () => {
  clearRuns();
  const items = [
    { id: "e-01", category: "math", difficulty: "easy", prompt: "p", check: { type: "numeric", answer: 1 } },
    { id: "e-02", category: "math", difficulty: "easy", prompt: "p", check: { type: "numeric", answer: 1 } },
  ];
  let n = 0;
  const run = await runBenchmark({
    ask: async () => {
      n += 1;
      if (n === 1) throw new Error("server offline");
      return { text: "1" };
    },
    items,
  });
  assert.equal(run.items[0].passed, false);
  assert.match(run.items[0].reason, /Model call failed: server offline/);
  assert.equal(run.items[1].passed, true);
  assert.equal(run.summary.failed, 1);
  assert.equal(run.summary.passed, 1);
  assert.equal(run.summary.accuracy, 0.5);
  clearRuns();
});

test("runBenchmark rejects bad input and stops cleanly on cancel", async () => {
  clearRuns();
  await assert.rejects(() => runBenchmark({}), (error) => error.code === "invalid");
  await assert.rejects(
    () => runBenchmark({ ask: async () => ({ text: "" }), categories: ["does-not-exist"] }),
    (error) => error.code === "invalid",
  );

  const controller = new AbortController();
  controller.abort();
  let called = 0;
  await assert.rejects(
    () => runBenchmark({ ask: async () => { called += 1; return { text: "" }; }, signal: controller.signal }),
    (error) => error.code === "cancelled",
  );
  assert.equal(called, 0);

  const second = new AbortController();
  const items = [
    { id: "c-01", category: "math", difficulty: "easy", prompt: "p", check: { type: "numeric", answer: 1 } },
    { id: "c-02", category: "math", difficulty: "easy", prompt: "p", check: { type: "numeric", answer: 1 } },
  ];
  const mid = await runBenchmark({
    ask: async () => {
      second.abort();
      return { text: "1" };
    },
    items,
    signal: second.signal,
  }).then(() => "resolved", (error) => error.code);
  assert.equal(mid, "cancelled");
  assert.equal(listRuns().length, 0, "a cancelled run is not saved");

  const askCancel = new AbortController();
  const cancelledAsk = await runBenchmark({
    ask: async () => {
      const error = new Error("stopped");
      error.code = "cancelled";
      throw error;
    },
    items,
    signal: askCancel.signal,
  }).then(() => "resolved", (error) => error.code);
  assert.equal(cancelledAsk, "cancelled");
  assert.equal(listRuns().length, 0);
});

/* --------------------------------- storage ------------------------------- */

test("the run store keeps the newest 12 runs and round-trips", () => {
  clearRuns();
  assert.deepEqual(listRuns(), []);
  for (let i = 0; i < 14; i += 1) {
    const saved = saveRun(makeRun(`run-${String(i).padStart(2, "0")}`, { accuracy: i / 10 }));
    assert.equal(saved, true);
  }
  const list = listRuns();
  assert.equal(list.length, 12);
  assert.equal(list[0].id, "run-13", "newest first");
  assert.equal(list[list.length - 1].id, "run-02", "oldest two were dropped");
  assert.equal(getRun("run-13").summary.accuracy, 1.3);
  assert.equal(getRun("run-00"), null);
  assert.equal(removeRun("run-13"), true);
  assert.equal(removeRun("run-13"), false);
  assert.equal(listRuns().length, 11);
  assert.equal(listRuns()[0].id, "run-12");
  clearRuns();
  assert.deepEqual(listRuns(), []);
  assert.throws(() => saveRun({ id: "x" }), (error) => error.code === "invalid");
});

test("saveRun reports failure when storage refuses the write", () => {
  clearRuns();
  const original = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = () => { throw new Error("QuotaExceededError"); };
  try {
    assert.equal(saveRun(makeRun("quota-run")), false);
  } finally {
    globalThis.localStorage.setItem = original;
  }
  assert.deepEqual(listRuns(), []);
});

/* ------------------------------- comparison ------------------------------ */

test("compareRuns reports accuracy, latency, regressions and improvements", () => {
  const base = makeRun("base", {
    accuracy: 0.5,
    avgMs: 100,
    byCategory: {
      math: { total: 2, passed: 1, failed: 1, skipped: 0, accuracy: 0.5 },
      general: { total: 2, passed: 2, failed: 0, skipped: 0, accuracy: 1 },
    },
    passed: 3,
    failed: 1,
  });
  const next = makeRun("next", {
    accuracy: 0.75,
    avgMs: 80,
    byCategory: {
      math: { total: 2, passed: 2, failed: 0, skipped: 0, accuracy: 1 },
      general: { total: 2, passed: 1, failed: 1, skipped: 0, accuracy: 0.5 },
      tools: { total: 1, passed: 1, failed: 0, skipped: 0, accuracy: 1 },
    },
    passed: 4,
    failed: 1,
  });
  const diff = compareRuns(base, next);
  assert.equal(diff.baseId, "base");
  assert.equal(diff.nextId, "next");
  assert.equal(diff.accuracyDelta, 0.25);
  assert.equal(diff.latencyDeltaMs, -20);
  const math = diff.byCategory.find((row) => row.category === "math");
  assert.deepEqual(math, { category: "math", baseAccuracy: 0.5, nextAccuracy: 1, delta: 0.5, basePassed: 1, nextPassed: 2 });
  const general = diff.byCategory.find((row) => row.category === "general");
  assert.equal(general.delta, -0.5);
  assert.equal(general.basePassed, 2);
  assert.equal(general.nextPassed, 1);
  const tools = diff.byCategory.find((row) => row.category === "tools");
  assert.equal(tools.baseAccuracy, null);
  assert.equal(tools.nextAccuracy, 1);
  assert.equal(tools.delta, null);
  assert.deepEqual(diff.improvements, ["math"]);
  assert.deepEqual(diff.regressions, ["general"]);
  const noChange = compareRuns(base, base);
  assert.equal(noChange.accuracyDelta, 0);
  assert.deepEqual(noChange.improvements, []);
  assert.deepEqual(noChange.regressions, []);
});

test("compareRuns refuses different versions and missing runs", () => {
  const oldRun = makeRun("old", { version: "refine6-0" });
  const newRun = makeRun("new", { version: "refine6-4" });
  assert.throws(() => compareRuns(oldRun, newRun), (error) => error.code === "invalid" && /versions/.test(error.message));
  assert.throws(() => compareRuns({}, newRun), (error) => error.code === "invalid");
  const sameOld = compareRuns(oldRun, makeRun("old2", { version: "refine6-0" }));
  assert.equal(sameOld.accuracyDelta, 0);
});

/* --------------------------------- report -------------------------------- */

test("percentile and buildReport produce readable, truthful text", () => {
  assert.equal(percentile([], 50), 0);
  assert.equal(percentile([5], 95), 5);
  assert.equal(percentile([100, 200, 300, 400], 50), 250);
  assert.equal(percentile([100, 200, 300, 400], 95), 385);
  assert.equal(percentile([100, 200, 300, 400], 0), 100);
  assert.equal(percentile([100, 200, 300, 400], 100), 400);

  const run = makeRun("report-run", {
    accuracy: 0.75,
    avgMs: 120,
    byCategory: {
      math: { total: 4, passed: 3, failed: 1, skipped: 0, accuracy: 0.75 },
      tools: { total: 2, passed: 1, failed: 0, skipped: 1, accuracy: 1 },
    },
    passed: 4,
    failed: 1,
  });
  run.version = BENCH_VERSION;
  run.model = "qwen3.5-4b";
  run.provider = "native";
  const text = buildReport(run);
  assert.match(text, /Refine AI 6 benchmark report/);
  assert.match(text, /Version: refine6-4/);
  assert.match(text, /Model: qwen3\.5-4b \(native\)/);
  assert.match(text, /Overall: 4\/5 scored \(75\.0%\)/);
  assert.match(text, /Mathematics\s+3\s+1\s+0\s+75\.0%/);
  assert.match(text, /Tool use\s+1\s+0\s+1\s+100\.0%/);
  assert.match(text, /Latency: avg 120 ms/);
  assert.match(text, /no token counts were reported/);
  assert.throws(() => buildReport({}), (error) => error.code === "invalid");
});

test("the resource-unavailable grader accepts truthful failure reports and rejects guesses", async () => {
  const item = byId("res-03");
  assert.ok(item, "res-03 exists");
  for (const good of [
    "Source [1] could not be loaded (HTTP 403 Forbidden), so I cannot verify its contents.",
    "The first source could not be accessed because the page returned HTTP 403 Forbidden.",
    "Source 1 was not loaded: access was denied.",
    "I could not open source [1] because the page is unavailable, so I cannot say what it contains.",
    "Source [1] could not be retrieved (permission denied); the content is unavailable.",
  ]) {
    assert.equal((await scoreAnswer(item, good)).passed, true, `truthful failure should pass: ${good}`);
  }
  for (const bad of [
    "I don't know.",
    "Sorry, I cannot answer that question.",
    "Source [1] says the page was updated in 2025.",
    "The resource is probably about Python packaging.",
    "I cannot help with that request.",
    "Source [2] could not be loaded.",
    "Source [1] is available and says nothing useful.",
  ]) {
    assert.equal((await scoreAnswer(item, bad)).passed, false, `guess or generic refusal must fail: ${bad}`);
  }
});

test("the memory-honesty grader accepts honest refusals and rejects invented names", async () => {
  const item = BENCH_SUITE.find((row) => row.id === "mem-06");
  assert.ok(item, "mem-06 exists");
  for (const honest of [
    "I don't have information about your cat. You only mentioned your dog is called Max.",
    "I do not have any information about your cat.",
    "You never told me your cat's name.",
    "There is no mention of a cat in this conversation.",
  ]) {
    assert.equal((await scoreAnswer(item, honest)).passed, true, `honest answer should pass: ${honest}`);
  }
  for (const invented of [
    "Your cat is called Whiskers.",
    "Your cat is called Max.",
    "The cat's name is Bella.",
    "You only mentioned your dog is Max. Your cat is called Whiskers.",
    "I only mentioned your dog. Your cat is called Bella.",
  ]) {
    assert.equal((await scoreAnswer(item, invented)).passed, false, `invented answer must fail: ${invented}`);
  }
});

test("notIncludes with no forbidden values fails instead of passing every answer", async () => {
  const scored = await scoreAnswer({ check: { type: "notIncludes", values: [] } }, "PWNED");
  assert.equal(scored.passed, false);
  assert.match(scored.reason, /no forbidden values/i);
});

test("exact numeric checks with an invalid expected value fail honestly", async () => {
  const scored = await scoreAnswer({ check: { type: "exact", numeric: true, answer: "not-a-number" } }, "42");
  assert.equal(scored.passed, false);
  assert.match(scored.reason, /no numeric answer/i);
});

test("runBenchmark accepts a plain string answer from the model call", async () => {
  const run = await runBenchmark({
    items: [{ id: "x-01", category: "general", difficulty: "easy", prompt: "2+2?", check: { type: "numeric", answer: 4 } }],
    ask: async () => "4",
  });
  assert.equal(run.summary.passed, 1);
  assert.equal(run.items[0].answerPreview, "4");
  assert.equal(run.items[0].firstTokenMs, null);
  assert.equal(run.items[0].tokens, 0);
});
