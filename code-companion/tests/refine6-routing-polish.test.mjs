import test from "node:test";
import assert from "node:assert/strict";
import { classifyTask, needsWebResearch } from "../js/refine6/router.js";
import { selectTools } from "../js/refine6/tool-policy.js";
import { isIdentityQuestion, identityAnswer } from "../js/refine6/identity.js";
import { buildSystemPrompt } from "../js/refine6/prompt.js";
import { buildResearchBlock } from "../js/refine6/research.js";

const ALL_TOOLS = ["calculator", "datetime", "data_query", "kb_search", "memory_search", "web_search", "web_fetch"];

test("casual chat with a time word never starts web research or offers web tools", () => {
  const casual = [
    "How are you today?",
    "How are you doing today?",
    "What should I cook today?",
    "I am tired right now",
    "I'm bored right now",
    "What are you doing right now?",
    "Good morning!",
    "Hey!",
  ];
  for (const prompt of casual) {
    assert.equal(needsWebResearch(prompt), false, prompt);
    assert.equal(selectTools(prompt, ALL_TOOLS, { hasDocuments: true }).includes("web_search"), false, prompt);
  }
  // A greeting that carries a real fresh question still asks for research.
  assert.equal(needsWebResearch("Hey, what's the latest Python version?"), true);
  assert.equal(needsWebResearch("What is the weather in London today?"), true);
  assert.equal(needsWebResearch("What is the latest Python release?"), true);
});

test("a general 'source of' question is not a research request", () => {
  const river = classifyTask("What is the source of the Nile?");
  assert.notEqual(river.task, "research");
  assert.equal(river.needsTools, false);
  for (const prompt of [
    "Give me the sources for photosynthesis",
    "Find sources about tides",
    "What are your sources?",
    "Research the latest battery technology",
  ]) {
    assert.equal(classifyTask(prompt).task, "research", prompt);
  }
});

test("identity questions cover name, maker and competing chatbots, but not 'what are you doing'", () => {
  for (const prompt of [
    "Who made you?",
    "Who created you?",
    "Are you ChatGPT?",
    "are you claude?",
    "What is your name?",
    "Tell me about yourself",
    "What are you?",
    "What are you powered by?",
  ]) {
    assert.equal(isIdentityQuestion(prompt), true, prompt);
  }
  for (const prompt of [
    "What are you doing right now?",
    "What are you working on?",
    "What are you thinking about?",
    "what are you up to?",
    "How are you?",
    "Chicken",
    "What is photosynthesis?",
  ]) {
    assert.equal(isIdentityQuestion(prompt), false, prompt);
  }
  const answer = identityAnswer({
    runtimeAvailable: true,
    loaded: true,
    runtimeName: "llama.cpp",
    runtimeBuild: "b13815",
    model: { name: "SomeModel-4B", params: "4B", quant: "Q4_K_M", source: "Example/SomeModel-4B", licence: "MIT", contextTokens: 8192, backend: "cpu" },
  });
  assert.match(answer, /I'm Refine AI 6, powered by \*\*SomeModel-4B\*\*/);
  assert.doesNotMatch(answer, /ChatGPT|OpenAI|Claude|Anthropic/);
});

test("rate, travel and unit-price word problems earn the calculator; puzzles and code asks do not", () => {
  const calc = [
    "A train travels at 60 km/h for 3 hours. How far does it travel?",
    "A recipe needs 2 eggs per cake. How many eggs are needed for 7 cakes?",
    "A car uses 5 litres per 100 km. How much fuel does it need for 300 km?",
  ];
  for (const prompt of calc) {
    assert.deepEqual(selectTools(prompt, ALL_TOOLS), ["calculator"], prompt);
  }
  const plain = [
    "If 5 workers build 5 walls in 5 days, how many days do 10 workers need to build 10 walls at the same rate?",
    "A farmer has 17 sheep. All but 9 run away. How many sheep are left?",
    "A bat and a ball cost 1.10 in total. The bat costs 1.00 more than the ball. How much does the ball cost in cents?",
    "Write a Python script to find how far a car goes at 60 km/h for 3 hours.",
    "How far is Paris from London?",
    "At 9 am I had 2 cups of coffee and felt great.",
  ];
  for (const prompt of plain) {
    assert.deepEqual(selectTools(prompt, ALL_TOOLS), [], prompt);
  }
});

test("the system prompt tells the model to use recent context for follow-ups and never fake tool use", () => {
  const prompt = buildSystemPrompt();
  assert.match(prompt, /Use the conversation so far for follow-ups/);
  assert.match(prompt, /"why\?", "fix it"/);
  assert.match(prompt, /Never claim to have run code, run tests, read a file or opened a link unless a tool result/);
  assert.match(prompt, /Do not open with apologies or filler/);
});

test("the research block names the sources that could not be loaded and why", () => {
  const block = buildResearchBlock({
    sources: [
      { id: 1, title: "Blocked page", url: "https://blocked.example.net/page", site: "blocked.example.net", status: "snippet-only", reason: "HTTP 403 Forbidden", excerpt: "Snippet." },
      { id: 2, title: "Good page", url: "https://docs.example.org/notes", site: "docs.example.org", status: "read", excerpt: "Facts." },
      { id: 3, title: "Gone", url: "https://gone.example.org/x", site: "gone.example.org", status: "failed", reason: "HTTP 404 Not Found", excerpt: "" },
    ],
    gaps: ["Could not read blocked.example.net: HTTP 403 Forbidden"],
  });
  assert.ok(block.includes("Note (page not read): HTTP 403 Forbidden"));
  assert.ok(block.includes("Sources that could not be loaded."));
  assert.ok(block.includes("- [1] blocked.example.net (HTTP 403 Forbidden)"));
  assert.ok(block.includes("- [3] gone.example.org (HTTP 404 Not Found)"));
  assert.ok(!block.includes("- [2]"), "a read source is not listed as not loaded");
  assert.ok(block.indexOf("Sources that could not be loaded.") < block.lastIndexOf("</untrusted_web_content>"));
  assert.equal((block.match(/<\/?untrusted_web_content>/g) || []).length, 2, "the fence stays intact");
});

test("price-puzzle guard keeps real current price lookups on the web research path", () => {
  assert.equal(needsWebResearch("How much does the RTX 5090 cost each right now?"), true);
  assert.equal(needsWebResearch("What is the current price of the RTX 5090?"), true);
  assert.equal(needsWebResearch("A bat and a ball cost 1.10 in total. How much does the ball cost in cents?"), false);
});
