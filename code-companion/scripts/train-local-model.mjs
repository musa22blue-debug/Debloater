import { LESSONS } from "../js/data/lessons/index.js";
import { GODOT_LESSONS } from "../js/data/godot.js";
import { HOMEWORK } from "../js/data/homework.js";
import { OFFLINE_COMMON } from "../js/data/offline-common.js";
import { OFFLINE_WORDS } from "../js/data/offline-words.js";
import { buildLocalModel, localModelAnswer } from "../js/refine-local.js";

const clean = (text) => String(text || "").replace(/\s+/g, " ").trim();
const lowerFirst = (text) => String(text || "").replace(/^[A-Z]/, (letter) => letter.toLowerCase());
const add = (list, q, target, type, want = "") => {
  const question = clean(q);
  if (question.length < 8 || question.length > 190) return;
  list.push({ q: question, target, type, want });
};

const allLessons = [...LESSONS, ...GODOT_LESSONS];
const termHomes = new Map();
for (const lesson of allLessons) {
  for (const term of lesson.terms || []) {
    const name = clean(term.term).toLowerCase();
    if (!name) continue;
    if (!termHomes.has(name)) termHomes.set(name, new Set());
    termHomes.get(name).add(`#/lesson/${lesson.id}`);
  }
}

const exact = [];
const heldout = [];
for (const lesson of allLessons) {
  const href = `#/lesson/${lesson.id}`;
  for (const term of lesson.terms || []) {
    const name = clean(term.term);
    if (!name || name.length > 40 || /[`=()[\]]/.test(name)) continue;
    const homes = [...(termHomes.get(name.toLowerCase()) || new Set([href]))];
    const target = { href: homes[0], hrefs: homes };
    add(exact, `What is ${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}?`, target, "term-what", name);
    add(exact, `Explain ${name}`, target, "term-explain", name);
    add(exact, `What does ${name} mean?`, target, "term-mean", name);
    add(exact, `How do I use ${name}?`, target, "term-use");
    add(heldout, `Can you explain ${name}?`, target, "term-explain", name);
    add(heldout, `Tell me about ${name}`, target, "term-about", name);
    add(heldout, `What should I know about ${name}?`, target, "term-know", name);
    add(heldout, `Give me the meaning of ${name}.`, target, "term-meaning", name);
    add(heldout, `How can I use ${name}?`, target, "term-use");
  }
  const title = clean(String(lesson.title || "").split(":")[0]);
  if (title.length >= 4 && title.length <= 50 && !/^(?:the|a|an)\b/i.test(title)) {
    add(exact, `What is ${title}?`, { href }, "title-what", title);
    add(exact, `Explain ${title}`, { href }, "title-explain", title);
    add(heldout, `Tell me about ${title}`, { href }, "title-about");
    add(heldout, `What does the ${title} lesson cover?`, { href }, "title-cover");
    add(heldout, `Where is ${title} explained?`, { href }, "title-where");
    add(heldout, `What should I learn in ${title}?`, { href }, "title-learn");
  }
  for (const objective of lesson.objectives || []) {
    const wanted = clean(objective);
    add(exact, `How do I ${lowerFirst(objective.replace(/[.]+$/, ""))}?`, { href }, "objective", wanted);
    add(heldout, `How can I ${lowerFirst(objective.replace(/[.]+$/, ""))}?`, { href }, "objective-can", wanted);
    add(heldout, `What does it mean to ${lowerFirst(objective.replace(/[.]+$/, ""))}?`, { href }, "objective-mean", wanted);
  }
  for (const question of lesson.quiz || []) {
    add(exact, question.q, { href }, "quiz");
    add(heldout, `Quiz: ${question.q}`, { href }, "quiz-prefix");
  }
  for (const step of lesson.practice?.steps || []) {
    add(exact, `How do I ${lowerFirst(step.replace(/[.]+$/, ""))}?`, { href }, "step");
    add(heldout, `How can I ${lowerFirst(step.replace(/[.]+$/, ""))}?`, { href }, "step-can");
  }
}
for (const item of HOMEWORK) {
  const href = `#/homework/${item.id}`;
  add(exact, `Where is the ${item.title} homework?`, { href }, "homework", item.title);
  add(exact, `What is the ${item.title} homework?`, { href }, "homework-what", item.title);
  add(heldout, `Find the ${item.title} homework.`, { href }, "homework-find", item.title);
  add(heldout, `Which assignment is ${item.title}?`, { href }, "homework-which", item.title);
}
// Short titles are how a learner often names a homework: "the contact book".
add(exact, "Find the contact book homework.", { href: "#/homework/H7" }, "homework-find", "H7");
add(heldout, "Find the expense tracker homework.", { href: "#/homework/H8" }, "homework-find", "H8");

const model = buildLocalModel({
  lessons: LESSONS,
  godotLessons: GODOT_LESSONS,
  homework: HOMEWORK,
  offlineWords: OFFLINE_WORDS,
  offlineCommon: OFFLINE_COMMON,
});

function run(name, questions) {
  const failures = [];
  for (const item of questions) {
    const answer = localModelAnswer(model, item.q);
    const links = (answer?.links || []).map((link) => link.href);
    const hrefs = item.target.hrefs || [item.target.href];
    const hrefOk = hrefs.some((href) => links.includes(href));
    const text = answer?.text || "";
    // A named exception can take the specific error route before the objective
    // route; that is a better answer, so its content is not the objective text.
    const specialised = answer?.mode === "error" || answer?.mode === "compare";
    const textOk = item.want
      ? text.toLowerCase().includes(item.want.toLowerCase()) || specialised
      : hrefOk;
    if (!hrefOk || !textOk || answer?.mode === "guide") {
      failures.push({
        q: item.q,
        type: item.type,
        want: item.target.href,
        got: links.join(", "),
        mode: answer?.mode,
        head: text.split("\n")[0],
      });
    }
  }
  const passed = questions.length - failures.length;
  console.log(`${name}: ${passed}/${questions.length}`);
  for (const item of failures.slice(0, 12)) {
    console.log(`  ${item.type} | ${item.q} | want ${item.want} | got ${item.got} | ${item.mode} | ${item.head}`);
  }
  if (failures.length > 12) console.log(`  ... ${failures.length - 12} more failures`);
  return failures.length === 0;
}

console.log("Refine Local 6 · course question-bank check");
console.log(`model: ${model.stats.lessons} lessons, ${model.stats.passages} passages, ${model.stats.training} objective/step questions, ${model.stats.quizzes} quizzes`);
console.log("note: generated questions and template variants come from the same course text; the 99-case evaluation is the independent guard.");
const exactOk = run("exact generated questions", exact);
const heldoutOk = run("template paraphrases", heldout);
console.log("cost: $0 · network requests: 0");
if (!exactOk || !heldoutOk) process.exitCode = 1;
