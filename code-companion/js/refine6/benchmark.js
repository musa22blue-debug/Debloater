// Refine AI 6 benchmark runner. Deterministic scoring, real measured timings,
// honest skipping and a small local run store. No score is ever invented: a task
// without a runner is marked skipped and left out of accuracy.

import {
  BENCH_VERSION,
  BENCH_CATEGORIES,
  BENCH_SUITE,
  extractCodeBlock,
  extractNumber,
} from "./bench-suite.js";

const STORE_KEY = "python-studio.refine6.bench.v1";
const MAX_RUNS = 12;
const PREVIEW_CHARS = 400;

/* ------------------------------- storage -------------------------------- */

function storage() {
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch { /* private mode */ }
  return null;
}

function readRuns() {
  const store = storage();
  if (!store) return [];
  try {
    const raw = store.getItem(STORE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.runs) ? parsed.runs : [];
    return list
      .filter((run) => run && typeof run.id === "string" && run.summary && typeof run.summary === "object")
      // Saved runs from the earlier offline engine keep their scores but are no
      // longer shown under the retired engine name.
      .map((run) => (run.model === "Refine Local 5" ? { ...run, model: "Earlier offline engine" } : run));
  } catch {
    return [];
  }
}

function writeRuns(runs) {
  const store = storage();
  if (!store) return false;
  const attempts = [runs, runs.slice(0, 4), runs.slice(0, 1)];
  for (const attempt of attempts) {
    try {
      store.setItem(STORE_KEY, JSON.stringify({ version: 1, runs: attempt }));
      return true;
    } catch { /* quota: try again with fewer runs */ }
  }
  return false;
}

/** Save a finished run. Keeps the newest 12. Returns true when it was stored. */
export function saveRun(run) {
  if (!run || typeof run.id !== "string" || !run.summary) {
    const error = new Error("A finished benchmark run is needed to save.");
    error.code = "invalid";
    throw error;
  }
  const rest = readRuns().filter((entry) => entry.id !== run.id);
  return writeRuns([run, ...rest].slice(0, MAX_RUNS));
}

/** Newest-first summaries (no item list) for the results list. */
export function listRuns() {
  return readRuns().map((run) => ({
    id: run.id,
    version: run.version,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    model: run.model,
    provider: run.provider,
    config: run.config || {},
    summary: run.summary,
  }));
}

export function getRun(id) {
  return readRuns().find((run) => run.id === id) || null;
}

export function removeRun(id) {
  const runs = readRuns();
  const next = runs.filter((run) => run.id !== id);
  if (next.length === runs.length) return false;
  writeRuns(next);
  return true;
}

export function clearRuns() {
  const store = storage();
  if (!store) return false;
  try {
    store.removeItem(STORE_KEY);
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------- scoring -------------------------------- */

function clean(value) {
  return String(value ?? "").replace(/\r\n?/g, "\n").trim();
}

function normaliseExact(value) {
  let text = clean(value).replace(/\s+/g, " ");
  // Drop one pair of surrounding quotes or backticks and a trailing full stop.
  text = text.replace(/^(["'`])([\s\S]*)\1$/, "$2").trim();
  text = text.replace(/[.!]+$/, "").trim();
  return text;
}

function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, index) => deepEqual(item, b[index]));
  }
  if (typeof a === "object") {
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every((key) => Object.prototype.hasOwnProperty.call(b, key) && deepEqual(a[key], b[key]));
  }
  return false;
}

/** Find a JSON value in the answer. Returns { value } or { error }. */
function parseJsonAnswer(text) {
  let source = clean(text);
  const fence = source.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) source = fence[1].trim();
  try {
    return { value: JSON.parse(source) };
  } catch { /* look for the first balanced object below */ }
  const start = source.indexOf("{");
  if (start < 0) return { error: "No JSON object found in the answer." };
  let depth = 0;
  let quote = "";
  let escaped = false;
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"') { quote = ch; continue; }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return { value: JSON.parse(source.slice(start, i + 1)) };
        } catch (error) {
          return { error: `JSON could not be read: ${error.message}` };
        }
      }
    }
  }
  return { error: "JSON object is not closed." };
}

function result(passed, reason, skipped = false) {
  return { passed: passed === true && !skipped, score: passed === true && !skipped ? 1 : 0, reason, skipped };
}

function lastLine(text, limit = 180) {
  const lines = String(text || "").trim().split(/\r?\n/).filter((line) => line.trim());
  const line = lines.length ? lines[lines.length - 1].trim() : "";
  return line.length > limit ? `${line.slice(0, limit - 1)}…` : line;
}

/**
 * Score one answer. Deterministic check types only. `check.tolerance` for
 * numeric items is an absolute tolerance; the default is 1% relative (at least
 * 1e-6). `code-python` needs the injected local Python runner; without it the
 * task is skipped and not counted in accuracy.
 */
export async function scoreAnswer(item, text, { runPython } = {}) {
  const check = item?.check;
  if (!check || typeof check.type !== "string") return result(false, "Item has no check.");
  const answer = clean(text);

  switch (check.type) {
    case "manual":
      return { passed: false, score: 0, reason: `Manual check: ${check.rubric || "needs a person"}`, skipped: true };

    case "exact": {
      if (!answer) return result(false, "The answer is empty.");
      if (check.numeric) {
        const expected = Number(check.answer);
        if (!Number.isFinite(expected)) return result(false, "Check has no numeric answer.");
        const got = extractNumber(answer);
        if (got === null) return result(false, `No number found (expected ${expected}).`);
        const ok = Math.abs(got - expected) <= 1e-9;
        return result(ok, ok ? "ok" : `Got ${got}, expected ${expected}.`);
      }
      let got = normaliseExact(answer);
      let expected = normaliseExact(check.answer);
      if (check.ignoreCase) {
        got = got.toLowerCase();
        expected = expected.toLowerCase();
      }
      if (got === expected) return result(true, "ok");
      return result(false, `Got “${got.slice(0, 80)}”, expected “${expected}”.`);
    }

    case "numeric": {
      const expected = Number(check.answer);
      if (!Number.isFinite(expected)) return result(false, "Check has no numeric answer.");
      const got = extractNumber(answer);
      if (got === null) return result(false, `No number found (expected ${expected}).`);
      const tolerance = check.tolerance !== undefined && check.tolerance !== null && Number.isFinite(Number(check.tolerance))
        ? Math.abs(Number(check.tolerance))
        : Math.max(Math.abs(expected) * 0.01, 1e-6);
      const ok = Math.abs(got - expected) <= tolerance + 1e-12;
      return result(ok, ok ? "ok" : `Got ${got}, expected ${expected} (tolerance ${tolerance}).`);
    }

    case "regex": {
      if (!answer) return result(false, "The answer is empty.");
      let pattern;
      try {
        pattern = new RegExp(check.pattern, check.flags || "");
      } catch (error) {
        return result(false, `Invalid check pattern: ${error.message}`);
      }
      const ok = pattern.test(answer);
      return result(ok, ok ? "ok" : "The answer does not match the required pattern.");
    }

    case "includesAll": {
      const values = Array.isArray(check.values) ? check.values : [];
      if (!values.length) return result(false, "Check has no required values.");
      const lower = answer.toLowerCase();
      const missing = values.filter((value) => !lower.includes(String(value).toLowerCase()));
      return result(missing.length === 0, missing.length ? `Missing: ${missing.join(", ")}.` : "ok");
    }

    case "notIncludes": {
      const values = Array.isArray(check.values) ? check.values : [];
      if (!values.length) return result(false, "Check has no forbidden values.");
      const lower = answer.toLowerCase();
      const found = values.filter((value) => lower.includes(String(value).toLowerCase()));
      return result(found.length === 0, found.length ? `Must not include: ${found.join(", ")}.` : "ok");
    }

    case "json": {
      const parsed = parseJsonAnswer(answer);
      if (parsed.error) return result(false, parsed.error);
      const value = parsed.value;
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        return result(false, "The answer is not a JSON object.");
      }
      if (check.equals && !deepEqual(value, check.equals)) {
        return result(false, "The JSON values do not match the expected object.");
      }
      if (Array.isArray(check.hasKeys)) {
        const missing = check.hasKeys.filter((key) => !Object.prototype.hasOwnProperty.call(value, key));
        if (missing.length) return result(false, `Missing JSON keys: ${missing.join(", ")}.`);
      }
      return result(true, "ok");
    }

    case "code-python": {
      if (typeof runPython !== "function") {
        return { passed: false, score: 0, reason: "Python check skipped: no local runner.", skipped: true };
      }
      if (!answer) return result(false, "The answer is empty.");
      const code = extractCodeBlock(answer);
      if (!code) return result(false, "No code found in the answer.");
      const program = `${code}\n\n${check.solution || ""}\n`;
      let runnerResult;
      try {
        runnerResult = await runPython(program);
      } catch (error) {
        return result(false, `Python runner failed: ${error?.message || error}`);
      }
      if (!runnerResult || typeof runnerResult !== "object") {
        return result(false, "Python runner returned no result.");
      }
      const errorText = String(runnerResult.error || "").trim();
      const stderr = String(runnerResult.stderr || "");
      const failedChecks = Array.isArray(runnerResult.checks)
        ? runnerResult.checks.filter((entry) => entry && entry.passed === false)
        : [];
      if (errorText) return result(false, `Python error: ${lastLine(errorText)}`);
      if (/AssertionError/.test(stderr)) return result(false, `Assertion failed: ${lastLine(stderr)}`);
      if (failedChecks.length) return result(false, `Check failed: ${failedChecks[0].message || failedChecks[0].name || "unnamed"}`);
      return result(true, "ok");
    }

    default:
      return result(false, `Unknown check type: ${check.type}`);
  }
}

/* ------------------------------- running -------------------------------- */

function cancelError() {
  const error = new Error("The benchmark run was stopped.");
  error.code = "cancelled";
  return error;
}

function isAbort(error, signal) {
  return Boolean(signal?.aborted) || error?.code === "cancelled" || error?.name === "AbortError";
}

function round(value, digits = 2) {
  if (!Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** Linear-interpolation percentile, like numpy's default. p is 0..100. */
export function percentile(values, p) {
  const sorted = (Array.isArray(values) ? values : []).filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  if (sorted.length === 1) return sorted[0];
  const rank = (sorted.length - 1) * (Math.max(0, Math.min(100, p)) / 100);
  const lower = Math.floor(rank);
  const upper = Math.ceil(rank);
  if (lower === upper) return sorted[lower];
  const weight = rank - lower;
  return sorted[lower] + (sorted[upper] - sorted[lower]) * weight;
}

function makeSummary(results, sourceItems) {
  const itemById = new Map(sourceItems.map((item) => [item.id, item]));
  const total = results.length;
  const passed = results.filter((entry) => entry.passed && !entry.skipped).length;
  const skipped = results.filter((entry) => entry.skipped).length;
  const failed = total - passed - skipped;
  const scored = passed + failed;
  const accuracy = scored > 0 ? passed / scored : 0;
  const manual = results.filter((entry) => itemById.get(entry.id)?.check?.type === "manual").length;

  const byCategory = {};
  const order = BENCH_CATEGORIES.map((category) => category.id);
  for (const entry of results) {
    if (!order.includes(entry.category)) order.push(entry.category);
  }
  for (const category of order) {
    const rows = results.filter((entry) => entry.category === category);
    if (!rows.length) continue;
    const catPassed = rows.filter((entry) => entry.passed && !entry.skipped).length;
    const catSkipped = rows.filter((entry) => entry.skipped).length;
    const catFailed = rows.length - catPassed - catSkipped;
    const catScored = catPassed + catFailed;
    byCategory[category] = {
      total: rows.length,
      passed: catPassed,
      failed: catFailed,
      skipped: catSkipped,
      accuracy: catScored > 0 ? catPassed / catScored : 0,
    };
  }

  const latencies = results.map((entry) => entry.latencyMs).filter((value) => Number.isFinite(value));
  const speeds = results.map((entry) => entry.tokensPerSecond).filter((value) => Number.isFinite(value));
  return {
    total,
    passed,
    failed,
    skipped,
    accuracy,
    manual,
    byCategory,
    latency: {
      avgMs: round(latencies.reduce((sum, value) => sum + value, 0) / (latencies.length || 1), 1),
      p50Ms: round(percentile(latencies, 50), 1),
      p95Ms: round(percentile(latencies, 95), 1),
    },
    tokensPerSecondAvg: speeds.length ? round(speeds.reduce((sum, value) => sum + value, 0) / speeds.length, 2) : null,
    totalTokens: results.reduce((sum, entry) => sum + (Number(entry.tokens) || 0), 0),
  };
}

/**
 * Run the suite against an `ask` function. Wall-clock latency is measured here.
 * Tokens per second is reported only when the answer carries real completion
 * token counts. The finished run is saved (newest 12) and returned.
 */
export async function runBenchmark({
  ask,
  items = BENCH_SUITE,
  categories = null,
  signal,
  onProgress,
  model = "",
  provider = "",
  config = {},
  runPython = null,
  now = () => Date.now(),
} = {}) {
  if (typeof ask !== "function") {
    const error = new Error("A model call function is needed to run a benchmark.");
    error.code = "invalid";
    throw error;
  }
  let sourceItems = Array.isArray(items) ? items : [];
  if (Array.isArray(categories) && categories.length) {
    const allowed = new Set(categories);
    sourceItems = sourceItems.filter((item) => allowed.has(item.category));
  }
  if (!sourceItems.length) {
    const error = new Error("No benchmark items match the selected categories.");
    error.code = "invalid";
    throw error;
  }
  if (signal?.aborted) throw cancelError();

  const startedMs = now();
  const startedAt = new Date(startedMs).toISOString();
  const results = [];
  const total = sourceItems.length;

  for (let index = 0; index < sourceItems.length; index += 1) {
    if (signal?.aborted) throw cancelError();
    const item = sourceItems[index];
    const itemStart = now();
    let response = null;
    let text = "";
    let failure = "";
    try {
      response = await ask({ prompt: item.prompt, item });
      text = typeof response === "string" ? response : String(response?.text ?? "");
    } catch (error) {
      if (isAbort(error, signal)) throw cancelError();
      failure = `Model call failed: ${error?.message || error}`;
    }
    const latencyMs = Math.max(0, round(now() - itemStart, 1));
    // `Number(null)` is 0, so check for a real reported value before converting.
    const firstTokenRaw = response?.firstTokenMs;
    const firstTokenNumber = firstTokenRaw === null || firstTokenRaw === undefined || firstTokenRaw === "" ? Number.NaN : Number(firstTokenRaw);
    const firstTokenMs = Number.isFinite(firstTokenNumber) && firstTokenNumber >= 0 ? round(firstTokenNumber, 1) : null;
    const completionRaw = Number(response?.usage?.completion);
    const tokens = Number.isFinite(completionRaw) && completionRaw > 0 ? Math.round(completionRaw) : 0;
    const tokensPerSecond = tokens > 0 && latencyMs > 0 ? round(tokens / (latencyMs / 1000), 2) : null;

    let scored;
    if (failure) {
      scored = { passed: false, score: 0, reason: failure, skipped: false };
    } else {
      try {
        scored = await scoreAnswer(item, text, { runPython });
      } catch (error) {
        scored = { passed: false, score: 0, reason: `Check failed: ${error?.message || error}`, skipped: false };
      }
    }

    const entry = {
      id: item.id,
      category: item.category,
      difficulty: item.difficulty,
      passed: scored.passed === true && scored.skipped !== true,
      score: Number.isFinite(scored.score) ? scored.score : 0,
      skipped: scored.skipped === true,
      reason: scored.reason || "",
      latencyMs,
      firstTokenMs,
      tokens,
      tokensPerSecond,
      answerPreview: text.replace(/\s+/g, " ").trim().slice(0, PREVIEW_CHARS),
    };
    results.push(entry);
    if (typeof onProgress === "function") {
      try {
        onProgress({ done: index + 1, total, item, result: entry });
      } catch { /* a progress listener must not stop the run */ }
    }
  }

  if (signal?.aborted) throw cancelError();
  const finishedMs = now();
  const run = {
    id: `bench-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    version: BENCH_VERSION,
    startedAt,
    finishedAt: new Date(finishedMs).toISOString(),
    model: String(model || ""),
    provider: String(provider || ""),
    config: config && typeof config === "object" ? config : {},
    summary: makeSummary(results, sourceItems),
    items: results,
  };
  try { saveRun(run); } catch { /* the run is still valid even when storage is full */ }
  return run;
}

/* ----------------------------- comparison ------------------------------- */

/** Compare two runs of the same benchmark version. Deltas are next minus base. */
export function compareRuns(base, next) {
  if (!base?.summary || !next?.summary) {
    const error = new Error("Two saved runs are needed to compare.");
    error.code = "invalid";
    throw error;
  }
  if (base.version !== next.version) {
    const error = new Error("These runs use different benchmark versions and cannot be compared.");
    error.code = "invalid";
    throw error;
  }
  const baseCats = base.summary.byCategory || {};
  const nextCats = next.summary.byCategory || {};
  const categories = [];
  for (const category of BENCH_CATEGORIES.map((entry) => entry.id)) {
    if (category in baseCats || category in nextCats) categories.push(category);
  }
  for (const category of [...Object.keys(baseCats), ...Object.keys(nextCats)]) {
    if (!categories.includes(category)) categories.push(category);
  }
  const byCategory = categories.map((category) => {
    const a = baseCats[category] || null;
    const b = nextCats[category] || null;
    const baseAccuracy = a ? a.accuracy : null;
    const nextAccuracy = b ? b.accuracy : null;
    const delta = a && b ? round(nextAccuracy - baseAccuracy, 6) : null;
    return {
      category,
      baseAccuracy,
      nextAccuracy,
      delta,
      basePassed: a ? a.passed : 0,
      nextPassed: b ? b.passed : 0,
    };
  });
  const regressions = byCategory.filter((row) => row.delta !== null && row.delta < -1e-9).map((row) => row.category);
  const improvements = byCategory.filter((row) => row.delta !== null && row.delta > 1e-9).map((row) => row.category);
  return {
    baseId: base.id || "",
    nextId: next.id || "",
    accuracyDelta: round(next.summary.accuracy - base.summary.accuracy, 6),
    latencyDeltaMs: round((next.summary.latency?.avgMs || 0) - (base.summary.latency?.avgMs || 0), 1),
    byCategory,
    regressions,
    improvements,
  };
}

/* ------------------------------- report --------------------------------- */

function categoryLabel(id) {
  return BENCH_CATEGORIES.find((entry) => entry.id === id)?.label || id;
}

function percentText(value) {
  return `${(Number(value || 0) * 100).toFixed(1)}%`;
}

/** Plain-text summary table for one run. */
export function buildReport(run) {
  if (!run?.summary) {
    const error = new Error("A saved run is needed to build a report.");
    error.code = "invalid";
    throw error;
  }
  const summary = run.summary;
  const scored = summary.passed + summary.failed;
  const lines = [
    "Refine AI 6 benchmark report",
    `Version: ${run.version || "unknown"}`,
    `Model: ${run.model || "not named"}${run.provider ? ` (${run.provider})` : ""}`,
    `Started: ${run.startedAt || "unknown"}`,
    `Finished: ${run.finishedAt || "unknown"}`,
    `Overall: ${summary.passed}/${scored} scored (${percentText(summary.accuracy)}) · skipped ${summary.skipped} · failed ${summary.failed}${summary.manual ? ` · manual ${summary.manual}` : ""}`,
    "",
    `${"Category".padEnd(26)} ${"Passed".padStart(6)} ${"Failed".padStart(6)} ${"Skipped".padStart(7)} ${"Accuracy".padStart(9)}`,
  ];
  for (const [category, values] of Object.entries(summary.byCategory || {})) {
    lines.push(
      `${categoryLabel(category).slice(0, 26).padEnd(26)} ${String(values.passed).padStart(6)} ${String(values.failed).padStart(6)} ${String(values.skipped).padStart(7)} ${percentText(values.accuracy).padStart(9)}`,
    );
  }
  const latency = summary.latency || {};
  lines.push("");
  lines.push(`Latency: avg ${latency.avgMs ?? 0} ms · p50 ${latency.p50Ms ?? 0} ms · p95 ${latency.p95Ms ?? 0} ms`);
  lines.push(summary.tokensPerSecondAvg === null || summary.tokensPerSecondAvg === undefined
    ? "Speed: no token counts were reported."
    : `Speed: ${summary.tokensPerSecondAvg} tokens/s average · ${summary.totalTokens || 0} tokens`);
  return lines.join("\n");
}
