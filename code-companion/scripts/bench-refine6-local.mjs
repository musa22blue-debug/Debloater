// Benchmark for the offline Refine Local 6 engine on the
// Refine AI 6 benchmark suite. Runs in Node on this machine. Code-execution
// checks need the bundled Python runner in the app, so they are reported as
// skipped here, never counted as passes. No network is used.
import { buildLocalModel, localModelAnswer } from "../js/refine-local.js";
import { LESSONS } from "../js/data/lessons/index.js";
import { GODOT_LESSONS } from "../js/data/godot.js";
import { HOMEWORK } from "../js/data/homework.js";
import { BENCH_VERSION, BENCH_CATEGORIES, BENCH_SUITE } from "../js/refine6/bench-suite.js";
import { runBenchmark, buildReport } from "../js/refine6/benchmark.js";

const model = buildLocalModel({ lessons: LESSONS, godotLessons: GODOT_LESSONS, homework: HOMEWORK });
const run = await runBenchmark({
  ask: ({ prompt }) => ({ text: String(localModelAnswer(model, prompt, {})?.text || "") }),
  model: "Refine Local 6",
  provider: "refine-local-6",
  config: { mode: "offline", benchVersion: BENCH_VERSION },
  modelInfo: { suiteVersion: BENCH_VERSION, categories: BENCH_CATEGORIES.length, items: BENCH_SUITE.length },
});
console.log(buildReport(run));
const skipped = run.items.filter((item) => item.skipped);
if (skipped.length) {
  console.log("");
  console.log(`Skipped here (${skipped.length}): ${skipped.map((item) => item.id).join(", ")}`);
  console.log(`Reason: ${skipped[0].reason}`);
}
const failures = run.items.filter((item) => !item.skipped && !item.passed);
if (failures.length) {
  console.log("");
  console.log(`Failed (${failures.length}):`);
  for (const item of failures.slice(0, 12)) {
    console.log(`- ${item.id} [${item.category}] ${item.reason}`);
  }
  if (failures.length > 12) console.log(`- … ${failures.length - 12} more`);
}
console.log("");
console.log(`Suite ${BENCH_VERSION} · ${run.summary.total} items · ${BENCH_CATEGORIES.length} categories · ${run.summary.skipped} skipped · scored accuracy ${(run.summary.accuracy * 100).toFixed(1)}%`);
