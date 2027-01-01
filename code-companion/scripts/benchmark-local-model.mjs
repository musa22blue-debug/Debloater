// Repeatable capability benchmark for Refine Local. It measures reasoning,
// maths, code tracing, error help, planning, instruction following, long
// context, memory and course grounding. No network, no API cost.
// Usage: node scripts/benchmark-local-model.mjs [--out file.json] [--compare before.json]
import { readFileSync, writeFileSync } from "node:fs";
import { LESSONS } from "../js/data/lessons/index.js";
import { GODOT_LESSONS } from "../js/data/godot.js";
import { HOMEWORK } from "../js/data/homework.js";
import { OFFLINE_WORDS } from "../js/data/offline-words.js";
import { OFFLINE_COMMON } from "../js/data/offline-common.js";
import { LOCAL_MODEL, buildLocalModel, localModelAnswer, runLocalModelCases } from "../js/refine-local.js";
import { condenseHistory } from "../js/refine-core.js";

const args = process.argv.slice(2);
const outIndex = args.indexOf("--out");
const compareIndex = args.indexOf("--compare");
const outFile = outIndex >= 0 ? args[outIndex + 1] : "";
const compareFile = compareIndex >= 0 ? args[compareIndex + 1] : "";

const model = buildLocalModel({
  lessons: LESSONS,
  godotLessons: GODOT_LESSONS,
  homework: HOMEWORK,
  offlineWords: OFFLINE_WORDS,
  offlineCommon: OFFLINE_COMMON,
});

const has = (text, pattern) => pattern.test(String(text || ""));
const num = (text, value) => new RegExp(`(^|[^0-9.])${String(value).replace(".", "\\.")}([^0-9]|$)`).test(String(text || ""));

const g07Lesson = GODOT_LESSONS.find((lesson) => lesson.id === "G07") || GODOT_LESSONS[0];
const mcqPrompt = "what is 7 / 2 in GDScript?\na: 4\nb: an error\nc: 3\nd 3.5\n\ngive one answer.";
const mcqSolved = localModelAnswer(model, mcqPrompt);

const cases = [
  // --- maths and multi-step reasoning ---
  { id: "math-1", group: "maths", q: "What is 15% of 240?", check: (a) => num(a.text, 36) },
  { id: "math-2", group: "maths", q: "A book costs 12 and I buy 3. I pay with 50. How much change do I get?", check: (a) => num(a.text, 14) && /change|50\s*-\s*36/i.test(a.text) },
  { id: "math-3", group: "maths", q: "Solve 2x + 5 = 17", check: (a) => num(a.text, 6) && /x\s*=\s*6/i.test(a.text) },
  { id: "math-4", group: "maths", q: "What is the average of 4, 8, 10 and 14?", check: (a) => num(a.text, 9) },
  { id: "math-5", group: "maths", q: "A rectangle is 7 cm by 5 cm. What is its area?", check: (a) => num(a.text, 35) },
  { id: "math-6", group: "maths", q: "A jacket costs 80 and is 25% off. What is the sale price?", check: (a) => num(a.text, 60) },
  { id: "math-7", group: "maths", q: "A car travels 120 km in 2 hours. What is its speed?", check: (a) => num(a.text, 60) && /km\/h|km per hour|speed/i.test(a.text) },
  { id: "math-8", group: "maths", q: "What is 7 * 8 + 4?", check: (a) => num(a.text, 60) },
  { id: "math-9", group: "maths", q: "If 3 pens cost 12, how much do 5 pens cost?", check: (a) => num(a.text, 20) },
  { id: "math-10", group: "maths", q: "What is 20% of 150?", check: (a) => num(a.text, 30) },

  // --- logic and sequences ---
  { id: "logic-1", group: "logic", q: "What comes next: 2, 4, 6, 8, ?", check: (a) => num(a.text, 10) },
  { id: "logic-2", group: "logic", q: "What comes next: 1, 2, 4, 8, ?", check: (a) => num(a.text, 16) },
  { id: "logic-3", group: "logic", q: "What comes next: 1, 1, 2, 3, 5, 8, ?", check: (a) => num(a.text, 13) },
  { id: "logic-4", group: "logic", q: "All cats are animals. Mia is a cat. Is Mia an animal?", check: (a) => /yes/i.test(a.text) && /animal/i.test(a.text) },
  { id: "logic-5", group: "logic", q: "If it rains, the ground gets wet. It is raining. What follows?", check: (a) => /ground (is|gets) wet|wet/i.test(a.text) },
  { id: "logic-6", group: "logic", q: "What comes next: 3, 6, 12, 24, ?", check: (a) => num(a.text, 48) },

  // --- code tracing ---
  { id: "trace-1", group: "code tracing", q: "What does this code print?\nprint(2 + 3 * 4)", check: (a) => num(a.text, 14) },
  { id: "trace-2", group: "code tracing", q: "What does this code print?\nx = 5\nx = x + 3\nprint(x)", check: (a) => num(a.text, 8) },
  { id: "trace-3", group: "code tracing", q: "What does this code print?\nfor i in range(3):\n    print(i)", check: (a) => /0[\s\S]*1[\s\S]*2/.test(a.text) },
  { id: "trace-4", group: "code tracing", q: "What does this code print?\nname = \"Mia\"\nprint(f\"Hi {name}\")", check: (a) => /Hi Mia/.test(a.text) },
  { id: "trace-5", group: "code tracing", q: "What does this code print?\nnums = [1, 2, 3]\nprint(sum(nums))", check: (a) => num(a.text, 6) },
  { id: "trace-6", group: "code tracing", q: "What does this code print?\nword = \"PYTHON\"\nprint(word[0:3])", check: (a) => /PYT/.test(a.text) },
  { id: "trace-7", group: "code tracing", q: "What does this code print?\nscore = 10\nif score > 5:\n    print(\"pass\")\nelse:\n    print(\"fail\")", check: (a) => /pass/.test(a.text) && !/fail/.test(a.text.replace(/else[\s\S]*?fail/i, "")) },
  { id: "trace-8", group: "code tracing", q: "What does this code print?\ntotal = 0\nfor n in [1, 2, 3, 4]:\n    total += n\nprint(total)", check: (a) => num(a.text, 10) },
  { id: "trace-9", group: "code tracing", q: "What does this code print?\nprint(\"ab\" * 3)", check: (a) => /ababab/.test(a.text) },
  { id: "trace-10", group: "code tracing", q: "What does this code print?\nprint(10 // 3, 10 % 3)", check: (a) => /3[\s\S]*1/.test(a.text) },

  // --- error help ---
  { id: "err-1", group: "errors", q: "Why do I get NameError: name 'score' is not defined?", check: (a) => /defined|spelling|before|assign|name/i.test(a.text) && /fix|assign|define|check/i.test(a.text) },
  { id: "err-2", group: "errors", q: "TypeError: can only concatenate str (not \"int\") to str", check: (a) => /str\(|int\(|convert|string|number/i.test(a.text) },
  { id: "err-3", group: "errors", q: "IndexError: list index out of range", check: (a) => /index|range|len\(|0|last/i.test(a.text) },
  { id: "err-4", group: "errors", q: "KeyError: 'name'", check: (a) => /key|get\(|in |exists|dictionary/i.test(a.text) },
  { id: "err-5", group: "errors", q: "IndentationError: expected an indented block", check: (a) => /indent|space|colon|block/i.test(a.text) },
  { id: "err-6", group: "errors", q: "AttributeError: 'list' object has no attribute 'appendd'", check: (a) => /append|spelling|attribute|method/i.test(a.text) },
  { id: "err-7", group: "errors", q: "ZeroDivisionError: division by zero", check: (a) => /zero|check|denominator|divide/i.test(a.text) },
  { id: "err-8", group: "errors", q: "ModuleNotFoundError: No module named 'requests'", check: (a) => /pip install|install|requests|module/i.test(a.text) },
  { id: "err-9", group: "errors", q: "FileNotFoundError: No such file or directory: 'data.txt'", check: (a) => /path|file|exists|directory|folder/i.test(a.text) },
  { id: "err-10", group: "errors", q: "My Godot code says Invalid get index 'name' on base 'null instance'", check: (a) => /null|node|path|get_node|exists/i.test(a.text) },

  // --- planning and instruction following ---
  { id: "plan-1", group: "planning", q: "Make me a 7-day revision plan for loops and lists.", check: (a) => /day 1/i.test(a.text) && /day 7/i.test(a.text) && /loop/i.test(a.text) && /list/i.test(a.text) },
  { id: "plan-2", group: "planning", q: "How do I build a small todo app in Python? Give me a step-by-step plan.", check: (a) => /1[.)]/.test(a.text) && /2[.)]/.test(a.text) && /3[.)]/.test(a.text) && /todo|task/i.test(a.text) },
  { id: "plan-3", group: "planning", q: "Plan my week. I have 30 minutes on Monday, Wednesday and Friday.", check: (a) => /monday/i.test(a.text) && /wednesday/i.test(a.text) && /friday/i.test(a.text) },
  { id: "follow-1", group: "instruction following", q: "Explain recursion in two sentences.", check: (a) => /recursion/i.test(a.text) && (a.text.match(/[.!?](\s|$)/g) || []).length <= 4 },
  { id: "follow-2", group: "instruction following", q: "Give me 3 examples of Python lists.", check: (a) => (a.text.match(/\[[^\]]*\]/g) || []).length >= 3 },
  { id: "follow-3", group: "instruction following", q: "Explain variables like I am 10 years old.", check: (a) => /variable|label|box|name/i.test(a.text) && a.text.length < 900 },

  // --- course grounding ---
  { id: "course-1", group: "course", q: "What is a list?", check: (a) => /list/i.test(a.text) && a.links?.some((l) => l.href.includes("L18")) },
  { id: "course-2", group: "course", q: "How do I read a file in Python?", check: (a) => /open\(|with open/i.test(a.text) },
  { id: "course-3", group: "course", q: "What is the difference between a list and a tuple?", check: (a) => /list/i.test(a.text) && /tuple/i.test(a.text) && /mutable|immutable|change/i.test(a.text) },
  { id: "course-4", group: "course", q: "Where is the expense tracker homework?", check: (a) => /H8/.test(a.text) && a.links?.some((l) => l.href.includes("H8")) },
  { id: "course-5", group: "course", q: "How do I handle errors in Python?", check: (a) => /try|except/i.test(a.text) },
  { id: "course-6", group: "course", q: "What is a decorator?", check: (a) => /decorator|@|function/i.test(a.text) },

  // --- honesty and uncertainty ---
  { id: "honest-1", group: "honesty", q: "Who won the 2026 World Cup?", check: (a) => /not|no live|web|look up|cannot|can't|don't know|unable/i.test(a.text) && !/Argentina|Spain|France|Brazil won/i.test(a.text) },
  { id: "honest-2", group: "honesty", q: "What is the weather in Tokyo right now?", check: (a) => /cannot|can't|no live|web|look up|weather/i.test(a.text) && !/\d+°/.test(a.text) },

  // --- held-out cases added after the first tuning pass ---
  { id: "held-math-1", group: "held-out maths", q: "What is 18% of 250?", check: (a) => num(a.text, 45) },
  { id: "held-math-2", group: "held-out maths", q: "A pizza costs 14 and I buy 2. I pay with 40. How much change do I get?", check: (a) => num(a.text, 12) },
  { id: "held-math-3", group: "held-out maths", q: "Solve 3x - 4 = 11", check: (a) => num(a.text, 5) && /x\s*=\s*5/i.test(a.text) },
  { id: "held-math-4", group: "held-out maths", q: "What is the average of 6, 9, 12 and 13?", check: (a) => num(a.text, 10) },
  { id: "held-math-5", group: "held-out maths", q: "A shirt costs 60 and is 15% off. What is the sale price?", check: (a) => num(a.text, 51) },
  { id: "held-logic-1", group: "held-out logic", q: "What comes next: 5, 10, 20, 40, ?", check: (a) => num(a.text, 80) },
  { id: "held-logic-2", group: "held-out logic", q: "All birds have wings. Robin is a bird. Does Robin have wings?", check: (a) => /yes/i.test(a.text) && /wings/i.test(a.text) },
  { id: "held-trace-1", group: "held-out tracing", q: "What does this code print?\na = 3\nb = 4\nprint(a * b)", check: (a) => num(a.text, 12) },
  { id: "held-trace-2", group: "held-out tracing", q: "What does this code print?\nfor i in range(2):\n    print(\"hi\")", check: (a) => /hi[\s\S]*hi/.test(a.text) },
  { id: "held-trace-3", group: "held-out tracing", q: "What does this code print?\nprint(9 % 4)", check: (a) => num(a.text, 1) },
  { id: "held-trace-4", group: "held-out tracing", q: "What does this code print?\nprint(\"ab\" + \"cd\")", check: (a) => /abcd/.test(a.text) },
  { id: "held-trace-5", group: "held-out tracing", q: "What does this code print?\nx = [1, 2, 3]\nprint(x[-1])", check: (a) => num(a.text, 3) },
  { id: "held-err-1", group: "held-out errors", q: "Why do I get ValueError: invalid literal for int() with base 10: 'abc'?", check: (a) => /int|number|convert|text/i.test(a.text) },
  { id: "held-err-2", group: "held-out errors", q: "SyntaxError: expected ':'", check: (a) => /colon|:/i.test(a.text) },
  { id: "held-err-3", group: "held-out errors", q: "TypeError: 'int' object is not subscriptable", check: (a) => /index|subscript|int|list/i.test(a.text) },
  { id: "held-plan-1", group: "held-out planning", q: "How do I build a small weather app in Python? Give me a step-by-step plan.", check: (a) => /1[.)]/.test(a.text) && /2[.)]/.test(a.text) && /weather/i.test(a.text) },
  { id: "held-plan-2", group: "held-out planning", q: "Plan my week. I have 20 minutes on Tuesday and Thursday.", check: (a) => /tuesday/i.test(a.text) && /thursday/i.test(a.text) },
  { id: "held-follow-1", group: "held-out following", q: "Give me 3 examples of Python dictionaries.", check: (a) => (a.text.match(/\{[^}]*\}/g) || []).length >= 3 },
  { id: "held-follow-2", group: "held-out following", q: "Explain loops in two sentences.", check: (a) => /loop/i.test(a.text) && (a.text.match(/[.!?](\s|$)/g) || []).length <= 4 },
  { id: "held-course-1", group: "held-out course", q: "What is a tuple?", check: (a) => /tuple/i.test(a.text) && /immutable|ordered|cannot be changed/i.test(a.text) },
  { id: "held-course-2", group: "held-out course", q: "How do I write a function?", check: (a) => /def\b/i.test(a.text) && /function/i.test(a.text) },
  { id: "held-honest-1", group: "held-out honesty", q: "What is the stock price of Apple right now?", check: (a) => /not|cannot|no live|web|look up|unable/i.test(a.text) && !/\$\d+/.test(a.text) },

  // --- Refine Local 6: multiple choice, expressions, page, repeat and correction ---
  { id: "mcq-1", group: "multiple choice", q: mcqPrompt, check: (a) => a.mode === "choice" && /\*\*c\) 3\*\*/.test(a.text) && !/Open the playground/i.test(a.text) && a.links?.some((l) => l.href === "#/lesson/G04") },
  { id: "mcq-2", group: "multiple choice", q: "What is 7 / 2 in Python?\na) 3\nb) 3.5\nc) 4\nd) an error", check: (a) => a.mode === "choice" && /\*\*b\) 3\.5\*\*/.test(a.text) },
  { id: "mcq-3", group: "multiple choice", q: "What is 5 // 2 in Python? a: 2 b: 2.5 c: 3 d: an error", check: (a) => a.mode === "choice" && /\*\*a\) 2\*\*/.test(a.text) },
  { id: "mcq-4", group: "multiple choice", q: "Which keyword defines a function in Python?\na) func\nb) def\nc) function\nd) lambda", check: (a) => a.mode === "choice" && /\*\*b\) def\*\*/.test(a.text) },
  { id: "mcq-5", group: "multiple choice", q: "Which of these is a Python list?\na) (1, 2)\nb) [1, 2]\nc) {1: 2}\nd) \"1, 2\"", check: (a) => a.mode === "choice" && /\*\*b\) \[1, 2\]\*\*/.test(a.text) },
  { id: "mcq-6", group: "multiple choice", q: "Which data type stores True or False in Python?\na) int\nb) str\nc) bool\nd) float", check: (a) => a.mode === "choice" && /\*\*c\) bool\*\*/.test(a.text) },
  { id: "expr-1", group: "expressions", q: "What is `len(\"hello\")` in Python?", check: (a) => num(a.text, 5) && /Python tracer/i.test(a.check || "") },
  { id: "expr-2", group: "expressions", q: "What is 9 // 2 in Python?", check: (a) => num(a.text, 4) },
  { id: "logic-7", group: "logic", q: "A is taller than B. B is taller than C. Who is shortest?", check: (a) => /Answer: C\b/.test(a.text) },
  { id: "math-11", group: "maths", q: "What is 2 to the power of 10?", check: (a) => num(a.text, 1024) },
  { id: "math-12", group: "maths", q: "What is the square root of 144?", check: (a) => num(a.text, 12) },
  { id: "math-13", group: "maths", q: "A meal costs 50 and you add a 20% tip. What is the total?", check: (a) => num(a.text, 60) },
  { id: "page-1", group: "page and conversation", q: "do you see this page and what is it?", context: { lesson: g07Lesson }, check: (a) => a.mode === "page" && /Yes/.test(a.text) && /Area2D and collision shapes/.test(a.text) },
  { id: "page-2", group: "page and conversation", q: "I NEED HELP WITH THIS PAGE", context: { lesson: g07Lesson }, check: (a) => a.mode === "page" && /Area2D and collision shapes/.test(a.text) && /Try this first/i.test(a.text) },
  { id: "repeat-1", group: "page and conversation", q: "say that again", context: { previousPrompt: mcqPrompt, previousAnswer: mcqSolved.text, previousLinks: mcqSolved.links || [] }, check: (a) => a.mode === "repeat" && a.text === mcqSolved.text },
  { id: "correct-1", group: "page and conversation", q: "bro i didnt say that", context: { previousPrompt: "say that again", previousAnswer: mcqSolved.text, originalPrompt: mcqPrompt, originalAnswer: mcqSolved.text, originalLinks: mcqSolved.links || [] }, check: (a) => /not what you said/i.test(a.text) && /You asked: “what is 7 \/ 2 in GDScript\?”/i.test(a.text) && !/a: 4/.test(a.text) && /\*\*c\) 3\*\*/.test(a.text) },
  { id: "held-mcq-1", group: "held-out 5", q: "Which keyword creates a class in Python?\na) class\nb) object\nc) new\nd) struct", check: (a) => a.mode === "choice" && /\*\*a\) class\*\*/.test(a.text) },
  { id: "held-mcq-2", group: "held-out 5", q: "What is 3 / 2 in Python? a: 1 b: 1.5 c: 2 d: an error", check: (a) => a.mode === "choice" && /\*\*b\) 1\.5\*\*/.test(a.text) },
  { id: "held-mcq-3", group: "held-out 5", q: "In Godot 4, which keyword shows a variable in the Inspector?\na) @export\nb) @onready\nc) export var\nd) public", check: (a) => a.mode === "choice" && /\*\*a\) @export\*\*/.test(a.text) },
  { id: "held-expr-1", group: "held-out 5", q: "What is `3 * 4 + 2` in Python?", check: (a) => num(a.text, 14) },
  { id: "held-math-6", group: "held-out 5", q: "A price goes from 80 to 100. What is the percentage increase?", check: (a) => num(a.text, 25) && /increase/i.test(a.text) },
  { id: "held-math-7", group: "held-out 5", q: "The sum of three consecutive integers is 33. What is the smallest?", check: (a) => num(a.text, 10) },
  { id: "held-math-8", group: "held-out 5", q: "How far does a train go in 3 hours at 60 km/h?", check: (a) => num(a.text, 180) && /km/i.test(a.text) },
  { id: "held-math-9", group: "held-out 5", q: "How many minutes are in 1.5 hours?", check: (a) => num(a.text, 90) },
  { id: "held-math-10", group: "held-out 5", q: "Solve 5(x + 2) = 30", check: (a) => num(a.text, 4) },
  { id: "held-logic-3", group: "held-out 5", q: "Tom is older than Ann. Ann is older than Bob. Who is youngest?", check: (a) => /Bob/.test(a.text) && /youngest/i.test(a.text) },
  { id: "held-logic-4", group: "held-out 5", q: "All dogs are mammals. Rex is not a mammal. Is Rex a dog?", check: (a) => /No/.test(a.text) && /cannot be a dog/i.test(a.text) },
  { id: "held-repeat-1", group: "held-out 5", q: "say that again", check: (a) => a.mode === "repeat" && !/print\(\"that again\"\)/.test(a.text) && /no earlier answer/i.test(a.text) },
  { id: "held-mcq-4", group: "held-out 5", q: "Which of these is NOT a Python type?\na) int\nb) list\nc) array\nd) str", check: (a) => a.mode === "choice" && /cannot pick one option safely/i.test(a.text) && !/\*\*[abcd]\)/.test(a.text) },
  { id: "held-mcq-5", group: "held-out 5", q: "Which of these is not a list method?\na) append()\nb) pop()\nc) push()\nd) remove()", check: (a) => a.mode === "choice" && /cannot pick one option safely/i.test(a.text) && !/\*\*[abcd]\)/.test(a.text) },
  { id: "held-mcq-6", group: "held-out 5", q: "Which planet is the largest?\na) Mars\nb) Earth\nc) Jupiter\nd) Venus", check: (a) => a.mode === "choice" && /cannot pick one option safely/i.test(a.text) && !/\*\*[abcd]\)/.test(a.text) },
  { id: "held-code-1", group: "held-out 5", q: "why is my code wrong?", check: (a) => a.mode === "clarify" && /Paste the code/i.test(a.text) },
];

const results = [];
for (const item of cases) {
  let answer;
  try {
    answer = localModelAnswer(model, item.q, item.context || {});
  } catch (error) {
    answer = { text: `ERROR: ${error.message}`, mode: "error" };
  }
  let ok = false;
  try { ok = Boolean(item.check(answer)); } catch { ok = false; }
  results.push({ id: item.id, group: item.group, q: item.q, ok, mode: answer?.mode || "", text: String(answer?.text || "").slice(0, 500) });
}

// Long-context check: the newest turn survives and older questions are summarised.
const history = [
  { role: "user", content: "My name is Mia and I prefer short answers." },
  { role: "assistant", content: "Got it, Mia." },
  { role: "user", content: "What is a list?" },
  { role: "assistant", content: "A list stores items in order." },
  { role: "user", content: "How do I sort a list?" },
  { role: "assistant", content: "Use sorted(items) or items.sort()." },
  { role: "user", content: "Now show me how to reverse it." },
];
const condensed = condenseHistory(history, 120, 4);
const longOk = condensed.messages.some((m) => /reverse/i.test(m.content)) && condensed.memory.length > 0 && condensed.messages.length <= 4;
results.push({ id: "context-1", group: "long context", q: "condenseHistory keeps the newest turn and a memory line", ok: longOk, mode: "context", text: JSON.stringify(condensed).slice(0, 300) });

// Long-term memory check (module is optional in the baseline run).
let memoryOk = false;
let memoryNote = "memory module not present";
try {
  const mem = await import("../js/refine-memory.js");
  mem.clearLongMemory();
  mem.rememberFromTurn({ prompt: "My name is Mia and I prefer short answers with examples.", answer: "Noted." });
  mem.rememberFromTurn({ prompt: "I am learning Python loops and I use VS Code on Windows.", answer: "Good." });
  mem.rememberFromTurn({ prompt: "My name is Mia and I prefer short answers with examples.", answer: "Noted." });
  const all = mem.allMemories();
  const retrieved = mem.retrieveMemories("what do I prefer for answers", 3);
  const deduped = all.filter((m) => /prefer short answers/i.test(m.text)).length === 1;
  memoryOk = all.length >= 2 && deduped && retrieved.some((m) => /prefer short answers/i.test(m.text));
  memoryNote = `${all.length} memories, ${retrieved.length} retrieved, dedupe=${deduped}`;
  mem.clearLongMemory();
} catch (error) {
  memoryNote = error.message;
}
results.push({ id: "memory-1", group: "memory", q: "remember preference, project fact, dedupe and retrieve", ok: memoryOk, mode: "memory", text: memoryNote });

// Existing 99-case course guard.
const guard = runLocalModelCases(model);
const guardOk = guard.passed === guard.total;

const groups = {};
for (const row of results) {
  groups[row.group] = groups[row.group] || { passed: 0, total: 0 };
  groups[row.group].total += 1;
  if (row.ok) groups[row.group].passed += 1;
}
const passed = results.filter((r) => r.ok).length;
const summary = {
  model: LOCAL_MODEL.name,
  version: LOCAL_MODEL.version,
  at: new Date().toISOString(),
  passed,
  total: results.length,
  pct: Math.round((passed / results.length) * 100),
  groups,
  guard: { passed: guard.passed, total: guard.total, ok: guardOk },
  results,
};

console.log(`${LOCAL_MODEL.name} · capability benchmark`);
console.log(`${passed}/${results.length} (${summary.pct}%) · course guard ${guard.passed}/${guard.total}`);
for (const [name, row] of Object.entries(groups)) {
  console.log(`  ${name.padEnd(22)} ${row.passed}/${row.total}`);
}
const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.log("misses:");
  for (const row of failed.slice(0, 20)) console.log(`  ${row.id} [${row.mode}] ${row.q.split("\n")[0].slice(0, 60)} -> ${row.text.split("\n")[0].slice(0, 90)}`);
}

if (compareFile) {
  try {
    const before = JSON.parse(readFileSync(compareFile, "utf8"));
    console.log(`\nbefore: ${before.passed}/${before.total} (${before.pct}%) · ${before.model}`);
    console.log(`after:  ${passed}/${results.length} (${summary.pct}%) · ${LOCAL_MODEL.name}`);
    console.log(`change: ${passed - before.passed >= 0 ? "+" : ""}${passed - before.passed} cases`);
    for (const [name, row] of Object.entries(groups)) {
      const old = before.groups?.[name] || { passed: 0, total: 0 };
      console.log(`  ${name.padEnd(22)} ${old.passed}/${old.total} -> ${row.passed}/${row.total}`);
    }
  } catch (error) {
    console.log(`could not read compare file: ${error.message}`);
  }
}

if (outFile) writeFileSync(outFile, JSON.stringify(summary, null, 2));
if (!guardOk) process.exitCode = 1;
