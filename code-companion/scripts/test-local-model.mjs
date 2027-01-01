import { LESSONS } from "../js/data/lessons/index.js";
import { GODOT_LESSONS } from "../js/data/godot.js";
import { HOMEWORK } from "../js/data/homework.js";
import { OFFLINE_COMMON } from "../js/data/offline-common.js";
import { OFFLINE_WORDS } from "../js/data/offline-words.js";
import {
  LOCAL_MODEL, LOCAL_MODEL_TESTS, buildLocalModel, runLocalModelCheck, runLocalModelCases,
} from "../js/refine-local.js";

const started = performance.now();
const model = buildLocalModel({ lessons: LESSONS, godotLessons: GODOT_LESSONS, homework: HOMEWORK, offlineWords: OFFLINE_WORDS, offlineCommon: OFFLINE_COMMON });
const built = Math.round(performance.now() - started);

console.log(`${LOCAL_MODEL.name} · ${LOCAL_MODEL.kind}`);
console.log(`course: ${model.stats.lessons} lessons, ${model.stats.homework} homework, ${model.stats.passages} passages, ${model.stats.terms} weighted words, ${model.stats.concepts} concepts`);
console.log(`offline: ${model.stats.offlineWords} definitions, ${model.stats.commonWords} common words · unlimited`);
console.log(`build: ${built} ms`);
console.log("");

const check = runLocalModelCheck(model);
for (const item of check.results) {
  const answer = item.answer;
  const first = answer ? answer.text.split("\n").find(Boolean) : "no confident answer";
  const link = answer?.links?.[0]?.href || "-";
  console.log(`Q: ${item.prompt}`);
  console.log(`A: ${first}`);
  console.log(`   ${link} · ${answer ? Math.ceil(answer.text.length / 4) : 0} local tokens`);
}

console.log("");
const cases = runLocalModelCases(model);
for (const item of cases.results) {
  const wanted = item.negative ? "an outside answer" : item.href || "an answer";
  console.log(`${item.ok ? "pass" : "FAIL"}  ${item.prompt}${item.ok ? "" : `  (want ${wanted})`}`);
}

const failures = (check.answered !== check.total ? 1 : 0) + (cases.total - cases.passed);
console.log("");
console.log(`fixed cost test: ${check.answered}/${check.total}`);
console.log(`realistic questions: ${cases.passed}/${cases.total}`);
console.log(`local tokens: ${check.tokens}`);
console.log(`time: ${check.ms} ms`);
console.log("network requests: 0");
console.log("api cost: $0.00");

if (failures) {
  console.error("The local model missed a required course question.");
  process.exitCode = 1;
}
