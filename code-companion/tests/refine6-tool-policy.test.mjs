import test from "node:test";
import assert from "node:assert/strict";
import { selectTools } from "../js/refine6/tool-policy.js";
import {
  BENCH_VERSION, BENCH_TOOLS, BENCH_MIN_MAX_TOKENS, BENCH_SYSTEM, BENCH_SUITE,
  benchToolsFor, benchMaxTokens, benchThinking, benchSystemFor, REASONING_BUDGET_TOKENS,
} from "../js/refine6/bench-suite.js";
import { buildSystemPrompt } from "../js/refine6/prompt.js";
import { createProvider } from "../js/refine6/providers.js";

const STUDIO_TOOLS = ["calculator", "datetime", "kb_search", "memory_search", "data_query"];

test("ordinary chat gets no tools even when tools are enabled", () => {
  const prompts = [
    "hi",
    "What is a variable?",
    "Explain recursion simply.",
    "Write a Python function add(a, b) that returns the sum of a and b.",
    "Which planet is known as the Red Planet?",
    "A bat and a ball cost 1.10 in total. The bat costs 1.00 more than the ball. How much does the ball cost in cents?",
    "A farmer has 17 sheep. All but 9 run away. How many sheep are left?",
    "Return a JSON object only with keys name and age for a person called Ada who is 36 years old.",
  ];
  for (const prompt of prompts) {
    assert.deepEqual(selectTools(prompt, STUDIO_TOOLS, { hasDocuments: true }), [], prompt);
  }
});

test("explicit tool requests select the named tool", () => {
  assert.deepEqual(selectTools("Use the calculator tool to compute 17 * 23. Reply with the number only.", BENCH_TOOLS), ["calculator"]);
  assert.deepEqual(selectTools("Use the calculator tool to compute sqrt(144) + 2**3. Reply with the number only.", BENCH_TOOLS), ["calculator"]);
  assert.deepEqual(selectTools("Use the datetime tool to find the number of whole days between 2026-01-01 and 2026-01-31. Reply with the number only.", BENCH_TOOLS), ["datetime"]);
  assert.deepEqual(
    selectTools("Use the data_query tool on this CSV:\nitem,price\napple,2\npear,3\nplum,5\nWhat is the sum of the price column? Reply with the number only.", BENCH_TOOLS),
    ["data_query"],
  );
  assert.deepEqual(selectTools("Use the calculator tool to compute 2 + 2", []), [], "a disabled tool is never offered");
  assert.deepEqual(selectTools("Use the calculator tool", STUDIO_TOOLS), ["calculator"]);
  assert.deepEqual(selectTools("Please call datetime without mentioning a date", STUDIO_TOOLS), ["datetime"], "an explicit tool name alone is enough");
});

test("clear arithmetic and date questions select only what they need", () => {
  assert.deepEqual(selectTools("What is 17 * 23? Reply with the number only.", BENCH_TOOLS), ["calculator"]);
  assert.deepEqual(selectTools("What is 15% of 240? Reply with the number only.", BENCH_TOOLS), ["calculator"]);
  assert.deepEqual(selectTools("A shirt costs 40 dollars and is discounted by 25%. What is the sale price in dollars?", BENCH_TOOLS), ["calculator"]);
  assert.deepEqual(selectTools("What is the average of 4, 8, 15, 16, 23 and 42?", BENCH_TOOLS), ["calculator"]);
  assert.deepEqual(selectTools("What does print(7 // 2) output in Python 3?", BENCH_TOOLS), [], "Python floor division is not a calculator request");
  assert.deepEqual(selectTools("What is the greatest common divisor of 36 and 48?", BENCH_TOOLS), []);
  assert.deepEqual(selectTools("What is today's date?", STUDIO_TOOLS), ["datetime"]);
  assert.deepEqual(selectTools("Add 10 days to 2026-01-01", BENCH_TOOLS), ["datetime"], "a date question does not also load the calculator");
  assert.deepEqual(selectTools("If today is Wednesday, what day of the week is it 10 days from today?", BENCH_TOOLS), ["datetime"], "weekday arithmetic uses the weekday action");
  assert.deepEqual(selectTools("Meet me on Monday, it has been 3 days.", BENCH_TOOLS), [], "a weekday and a count alone are not a date question");
  assert.deepEqual(selectTools("What day is it 3 days after Friday?", STUDIO_TOOLS), ["datetime"]);
});

test("knowledge base, memory and web tools follow their own cues", () => {
  assert.deepEqual(selectTools("Search my notes for loops", ["kb_search", "memory_search"], { hasDocuments: true }), ["kb_search"]);
  assert.deepEqual(selectTools("Search my notes for loops", ["kb_search"], { hasDocuments: false }), [], "no documents means no document search");
  assert.deepEqual(selectTools("What do you remember about my project?", ["kb_search", "memory_search"], { hasDocuments: true }), ["memory_search"]);
  assert.deepEqual(selectTools("What is the latest Python release?", ["web_search", "web_fetch"]), ["web_search"]);
  assert.deepEqual(selectTools("Read https://example.com/page for me", ["web_fetch"]), ["web_fetch"]);
  assert.deepEqual(selectTools("Run this Python code: print(2+2)", ["python"]), ["python"]);
});

test("benchmark items get tools only when they need them and keep a realistic budget", () => {
  assert.equal(BENCH_VERSION, "refine6-4");
  assert.equal(BENCH_MIN_MAX_TOKENS, 300);
  const byId = Object.fromEntries(BENCH_SUITE.map((item) => [item.id, item]));
  assert.deepEqual(benchToolsFor(byId["tool-01"]), ["calculator"]);
  assert.deepEqual(benchToolsFor(byId["tool-02"]), ["calculator"]);
  assert.deepEqual(benchToolsFor(byId["tool-03"]), ["datetime"]);
  assert.deepEqual(benchToolsFor(byId["tool-04"]), ["data_query"]);
  assert.deepEqual(benchToolsFor(byId["tool-05"]), ["calculator"], "the python tool is not enabled; the arithmetic earns the calculator");
  assert.deepEqual(benchToolsFor(byId["tool-06"]), [], "kb_search is not enabled for the benchmark");
  assert.deepEqual(benchToolsFor(byId["rea-04"]), ["datetime"], "weekday arithmetic gets the datetime tool");
  assert.deepEqual(benchToolsFor(byId["res-04"]), ["calculator"], "the annual-plan comparison is a multi-step money calculation");
  assert.deepEqual(benchToolsFor(byId["rea-03"]), [], "the bat-and-ball puzzle stays a reasoning task");
  for (const id of ["gen-01", "rea-02", "rea-03", "rea-05", "rea-07", "math-08", "math-09", "prog-01", "inst-05", "rel-01", "mem-02"]) {
    assert.deepEqual(benchToolsFor(byId[id]), [], `${id} is answered without tools`);
  }
  for (const item of BENCH_SUITE) {
    assert.ok(benchMaxTokens(item) >= 300, `${item.id} has at least 300 tokens`);
    assert.ok(benchMaxTokens(item) <= REASONING_BUDGET_TOKENS + 112, `${item.id} stays inside the thinking cap`);
    if (!benchThinking(item)) assert.ok(benchMaxTokens(item) <= 600, `${item.id} stays inside the 600 token cap`);
  }
  assert.equal(benchMaxTokens({ maxTokens: 10 }), 300);
  assert.equal(benchMaxTokens({ maxTokens: 220 }), 300);
  assert.equal(benchMaxTokens({ maxTokens: 900 }), 600);
  assert.equal(benchMaxTokens(undefined), 420);
  // Thinking items get the 768-token budget plus answer room, never less than
  // the thought itself: a 256 budget cut rea-07 off mid-sentence in the 2.6.2
  // run, and 512 cut the longest hard maths thought off mid-check.
  assert.equal(REASONING_BUDGET_TOKENS, 768);
  assert.ok(benchMaxTokens({ category: "reasoning", difficulty: "hard", maxTokens: 20 }) >= REASONING_BUDGET_TOKENS + 40, "reasoning items can finish a full thought and answer");
  assert.ok(benchMaxTokens({ category: "math", difficulty: "hard", maxTokens: 20 }) >= REASONING_BUDGET_TOKENS + 40, "hard maths word problems can finish a full thought and answer");
  assert.equal(benchThinking({ category: "reasoning" }), true);
  assert.equal(benchThinking({ category: "math", difficulty: "hard" }), true);
  assert.equal(benchThinking({ category: "math", difficulty: "easy" }), false);
  assert.equal(benchThinking({ category: "general" }), false);
  assert.equal(benchMaxTokens({ category: "general", maxTokens: 20 }), 300, "non-thinking items keep their small cap");
  const thinkingItems = BENCH_SUITE.filter((item) => benchThinking(item));
  assert.ok(thinkingItems.length >= 5 && thinkingItems.every((item) => benchMaxTokens(item) === REASONING_BUDGET_TOKENS + 112), "every thinking item has room for the full thought and answer");
  // Tool guidance is only placed in the prompt when that item is offered a tool.
  assert.match(benchSystemFor(byId["rea-04"]), /datetime tool actions now, add, diff and weekday/, "weekday items get the datetime guidance");
  assert.match(benchSystemFor(byId["res-04"]), /data_query/, "items with tools get the shared tool guidance");
  // res-02 asks for the year its grader requires, so a correct answer names it.
  assert.match(byId["res-02"].prompt, /in what year was it released\?/);
  assert.deepEqual(byId["res-02"].check.values, ["[1]", "[2]", "2025", "v3"]);
  for (const id of ["rea-07", "math-09", "rea-03"]) {
    const plainPrompt = benchSystemFor(byId[id]);
    assert.doesNotMatch(plainPrompt, /calculator|data_query|datetime/, `${id} is not told about tools it is not offered`);
    assert.doesNotMatch(plainPrompt, /\btools?\b/i, `${id} prompt has no tool wording at all`);
    assert.match(plainPrompt, /start your reply with the answer/, `${id} keeps the format guidance`);
  }
});

test("everyday questions about calculating, time, dates and percentages get no tools", () => {
  const plain = [
    "Write a Python script to calculate the sum of two numbers.",
    "Explain how to calculate a percentage.",
    "What is the current time complexity of merge sort?",
    "What is the time complexity of merge sort?",
    "What is the date of the Battle of Hastings?",
    "I got 50% on my test, is that good?",
    "Tell me about time zones.",
  ];
  for (const prompt of plain) {
    assert.deepEqual(selectTools(prompt, STUDIO_TOOLS, { hasDocuments: true }), [], prompt);
  }
  assert.deepEqual(selectTools("What's the current time?", STUDIO_TOOLS), ["datetime"]);
  assert.deepEqual(selectTools("What is the date?", STUDIO_TOOLS), ["datetime"]);
  assert.deepEqual(selectTools("What's the date today?", STUDIO_TOOLS), ["datetime"]);
  assert.deepEqual(selectTools("Tell me the current time", STUDIO_TOOLS), ["datetime"]);
  assert.deepEqual(selectTools("What is 25% off 80?", BENCH_TOOLS), ["calculator"]);
});

test("multi-step money problems earn the calculator, reasoning puzzles do not", () => {
  const res04 = BENCH_SUITE.find((item) => item.id === "res-04").prompt;
  assert.deepEqual(selectTools(res04, BENCH_TOOLS), ["calculator"]);
  assert.deepEqual(selectTools("A pair of shoes costs $80 and is on sale for $60. How much do you save?", STUDIO_TOOLS), ["calculator"]);
  assert.deepEqual(selectTools("Plan A costs 30 dollars per month and plan B costs 300 dollars per year. How much does plan B save per year?", STUDIO_TOOLS), ["calculator"]);
  for (const plain of [
    "What is a good price for a laptop?",
    "How do you save money?",
    "The shop is cheaper than the market.",
    "A bat and a ball cost $1.10 in total. The bat costs $1.00 more than the ball. How much does the ball cost in cents?",
    "A farmer has 17 sheep. All but 9 run away. How many sheep are left?",
  ]) {
    assert.deepEqual(selectTools(plain, BENCH_TOOLS), [], plain);
  }
});

test("the native provider sends enable_thinking false unless the request enables it", async () => {
  const bodies = [];
  const fetchImpl = async (url, init) => {
    bodies.push(JSON.parse(init.body));
    return {
      ok: true,
      status: 200,
      json: async () => ({
        model: "qwen3.5-4b",
        choices: [{ message: { role: "assistant", content: "ok" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 3, completion_tokens: 1, total_tokens: 4 },
      }),
    };
  };
  const native = createProvider({ kind: "native", endpoint: "http://127.0.0.1:18080/v1", apiKey: "k", model: "m" }, { fetchImpl });
  await native.chat({ messages: [{ role: "user", content: "hi" }], stream: false });
  assert.equal(bodies[0].chat_template_kwargs.enable_thinking, false, "direct native calls do not think by default");
  await native.chat({ messages: [{ role: "user", content: "hi" }], stream: false, options: { chat_template_kwargs: { enable_thinking: true } } });
  assert.equal(bodies[1].chat_template_kwargs.enable_thinking, true, "a request can still enable thinking");
  const external = createProvider({ kind: "openai", endpoint: "https://api.openai.com/v1", apiKey: "k", model: "m" }, { fetchImpl });
  await external.chat({ messages: [{ role: "user", content: "hi" }], stream: false });
  assert.equal(bodies[2].chat_template_kwargs, undefined, "external providers never get llama.cpp template arguments");
});

test("prompts forbid narration and give the answer first", () => {
  const prompt = buildSystemPrompt();
  assert.match(prompt, /Never narrate or explain your reasoning/);
  assert.match(prompt, /Start your reply with the answer/);
  assert.match(prompt, /no preamble, no label, no quotes/);
  assert.match(prompt, /Use a tool only when the question needs one or the user asks for it/);
  const withTools = buildSystemPrompt({ toolsEnabled: ["calculator"] });
  assert.match(withTools, /If an enabled tool is not needed for this question, answer directly without calling it/);
  assert.match(BENCH_SYSTEM, /Never narrate your reasoning/);
  assert.match(BENCH_SYSTEM, /start your reply with the answer/);
});
