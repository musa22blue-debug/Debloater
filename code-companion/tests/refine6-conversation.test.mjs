import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { classifyConversation, generalFallback } from "../js/refine6/conversation.js";
import { buildSystemPrompt } from "../js/refine6/prompt.js";
import { redactSecrets } from "../js/refine6/studio-helpers.js";

test("general conversation is never routed to course retrieval", () => {
  const cases = [
    ["Hey!", "greeting"],
    ["hello there", "greeting"],
    ["Thanks!", "thanks"],
    ["Bye", "farewell"],
    ["Chicken", "word_query"],
    ["Bomboclat", "word_query"],
    ["Refine AI", "identity"],
    ["What model are you?", "identity"],
    ["No, what's your model, Refine AI?", "identity"],
    ["Help me with this script", "code_help_request"],
    ["Can you calculate this?", "calculation_request"],
    ["I don't understand", "confusion"],
    ["What is photosynthesis?", "general_question"],
    ["What is a chicken?", "general_question"],
    ["Who painted the Mona Lisa?", "general_question"],
  ];
  for (const [prompt, intent] of cases) {
    const info = classifyConversation(prompt);
    assert.equal(info.intent, intent, prompt);
    if (intent !== "confusion") assert.equal(info.allowCourse, false, `${prompt} must not search courses`);
  }
});

test("specialised requests keep course and model routing", () => {
  for (const prompt of [
    "How do I write hi in Godot?",
    "Explain Python lists in lesson 3",
    "Search my notes for loops",
    "What is the latest Python release?",
    "Python",
    "Godot",
  ]) {
    const info = classifyConversation(prompt);
    assert.equal(info.intent, "standard", prompt);
    assert.equal(info.allowCourse, true, prompt);
    assert.equal(info.allowResearch, true, prompt);
  }
  for (const prompt of ["What is 15% of 240?", "What is 12 * 8?", "What is the average of 4, 8 and 12?"]) {
    const info = classifyConversation(prompt);
    assert.equal(info.intent, "math", prompt);
    assert.equal(info.allowCourse, false, prompt);
    assert.equal(info.wantsModel, true, prompt);
  }
  assert.notEqual(classifyConversation("Help me with this script", { hasCode: true }).intent, "code_help_request", "code already in the editor is reviewed, not asked for again");
  assert.equal(classifyConversation("", {}).intent, "empty");
  assert.equal(classifyConversation("Can you calculate 15% of 240?").intent, "math", "a maths question skips course retrieval but keeps calculation");
  assert.equal(classifyConversation("What is 15% of 240?").intent, "math");
  assert.equal(classifyConversation("What is 15% of 240?").allowCourse, false);
  assert.equal(classifyConversation("What is 15% of 240?").allowResearch, false);
  assert.equal(classifyConversation("", { hasImage: true }).intent, "empty");
  assert.equal(classifyConversation("What is this?", { hasImage: true }).intent, "image");
  assert.equal(classifyConversation("Hey!", { hasImage: true }).intent, "image", "an attached image makes the turn an image request");
});

test("natural replies and honest fallbacks", () => {
  const hey = classifyConversation("Hey!");
  assert.match(hey.reply, /how can I help/i);
  assert.equal(hey.wantsModel, false);
  assert.doesNotMatch(hey.reply, /course lesson/i);
  assert.match(classifyConversation("Help me with this script").reply, /paste the script/i);
  assert.match(classifyConversation("Can you calculate this?").reply, /numbers or the expression/i);
  const word = classifyConversation("Chicken");
  assert.match(word.reply, /single word/i);
  assert.equal(word.wantsModel, true, "a model can answer a word better than the offline fallback");
  assert.equal(classifyConversation("What is photosynthesis?").allowResearch, true);
  assert.equal(classifyConversation("Chicken").allowResearch, false);
  assert.equal(classifyConversation("Python").intent, "standard", "a topic word keeps course and model routing");
  assert.equal(classifyConversation("What is photosynthesis?").general, true);
  assert.equal(classifyConversation("Explain Python lists").general, false);
  assert.equal(classifyConversation("I don't understand").general, true, "confusion is general talk with context");
  assert.equal(classifyConversation("I don't understand").allowCourse, true, "confusion keeps the current context");
  assert.doesNotMatch(generalFallback(), /Models tab/, "the install hint is added once by the caller, not in the fallback");
});

test("the studio and side panel use the conversation router", () => {
  const studio = readFileSync(new URL("../js/refine6/studio.js", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../js/refine.js", import.meta.url), "utf8");
  assert.match(studio, /from "\.\/conversation\.js"/);
  assert.match(studio, /settings\.assistantMode === "study" && conversation\.allowCourse/);
  assert.match(studio, /settings\.autoResearch && conversation\.allowResearch/);
  assert.match(studio, /if \(quickReply\)/);
  assert.match(panel, /from "\.\/refine6\/conversation\.js"/);
  assert.match(panel, /const conv = classifyConversation\(prompt/);
  assert.match(panel, /"greeting", "thanks", "farewell", "calculation_request", "code_help_request"/);
});

test("the system prompt carries honest source and puzzle guidance", () => {
  const prompt = buildSystemPrompt();
  assert.match(prompt, /If a source is marked as failed or could not be loaded/);
  assert.match(prompt, /never guess its contents/i);
  assert.match(prompt, /word problems and puzzles/i);
  assert.match(prompt, /output per worker per period/i);
  assert.match(buildSystemPrompt({ toolsEnabled: ["calculator"] }), /word problems and puzzles/i);
});

test("error notices redact API-key-like tokens and leave plain text alone", () => {
  const key = "sk-proj-abcdef1234567890ABCDEF";
  const openai = redactSecrets(`Incorrect API key provided: ${key}. Check your settings.`);
  assert.doesNotMatch(openai, /abcdef1234567890/);
  assert.match(openai, /sk-…\[redacted\]/);
  assert.match(openai, /Incorrect API key provided/);
  const bearer = redactSecrets("Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig");
  assert.doesNotMatch(bearer, /eyJhbGciOiJIUzI1NiJ9/);
  assert.match(bearer, /Bearer \[redacted\]/);
  assert.doesNotMatch(redactSecrets("api_key=supersecret123"), /supersecret123/);
  assert.doesNotMatch(redactSecrets("token: abcdef123456"), /abcdef123456/);
  assert.doesNotMatch(redactSecrets("AIzaSyA1234567890abcdefghijklmnop"), /SyA1234567890/);
  assert.doesNotMatch(redactSecrets("hf_abcdefghijklmnop"), /abcdefghijklmnop/);
  assert.equal(redactSecrets("HTTP 403 Forbidden: access denied"), "HTTP 403 Forbidden: access denied");
  assert.equal(redactSecrets("The token limit is 8192 tokens."), "The token limit is 8192 tokens.");
});
