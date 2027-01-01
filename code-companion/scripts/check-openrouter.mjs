#!/usr/bin/env node
// A short, real OpenRouter check for cost and cached tokens.
//
//   OPENROUTER_API_KEY=sk-or-... npm run test:openrouter
//   OPENROUTER_API_KEY=sk-or-... npm run test:openrouter -- --twice
//   OPENROUTER_API_KEY=sk-or-... npm run test:openrouter -- --cache
//
// --twice sends the same request twice. --cache adds a long stable prefix so a
// provider that supports prompt caching can report cached tokens. A short
// prompt often reports 0 cached tokens; that is a real result, not a failure.

const key = String(process.env.OPENROUTER_API_KEY || "").trim();
const model = String(process.env.OPENROUTER_MODEL || "openai/gpt-4o-mini").trim();
const prompt = String(process.env.OPENROUTER_PROMPT || "In one sentence, what is a Python loop?").trim();
const twice = process.argv.includes("--twice") || process.argv.includes("--cache");
const cacheProbe = process.argv.includes("--cache");

if (!key) {
  console.error("Missing OPENROUTER_API_KEY.");
  console.error("Create a key at https://openrouter.ai/keys, then run:");
  console.error("  OPENROUTER_API_KEY=sk-or-... npm run test:openrouter");
  process.exit(2);
}

const SYSTEM = `You are Refine AI, a calm study copilot in Code Companion.
Reply briefly and start with the answer. Use British spelling.`;

// A stable prefix above the usual 1,024-token cache minimum. Used only with
// --cache, because it costs more on the first call.
const CACHE_CONTEXT = cacheProbe
  ? `Reference notes for this cache check:\n${Array.from({ length: 70 }, (_, index) => `Note ${index + 1}: a loop repeats a block of code, a list keeps order, and a function returns a value.`).join("\n")}`
  : "";

function money(value) {
  if (value === null || value === undefined) return "not reported";
  const n = Number(value);
  if (!Number.isFinite(n)) return "not reported";
  if (n === 0) return "$0";
  if (n < 0.00001) return "<$0.00001";
  return `$${n.toFixed(6).replace(/0+$/, "").replace(/\.$/, "")}`;
}

async function call(label) {
  const messages = [];
  if (CACHE_CONTEXT) messages.push({ role: "system", content: CACHE_CONTEXT });
  messages.push({ role: "system", content: SYSTEM }, { role: "user", content: prompt });
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "http://127.0.0.1:4174",
      "X-Title": "Code Companion usage check",
    },
    body: JSON.stringify({ model, messages, max_tokens: 80, temperature: 0 }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error?.message || `HTTP ${response.status}`);
  const usage = data?.usage || {};
  const cached = Number(usage.prompt_tokens_details?.cached_tokens) || 0;
  const write = Number(usage.prompt_tokens_details?.cache_write_tokens) || 0;
  const text = Array.isArray(data?.choices?.[0]?.message?.content)
    ? data.choices[0].message.content.map((part) => part?.text || "").join("")
    : String(data?.choices?.[0]?.message?.content || "");
  console.log(`${label} input ${usage.prompt_tokens ?? "?"} · cached ${cached} · cache write ${write} · output ${usage.completion_tokens ?? "?"} · cost ${money(usage.cost)}`);
  if (text) console.log(`  answer: ${text.replace(/\s+/g, " ").slice(0, 180)}`);
  return { cached, cost: usage.cost };
}

try {
  console.log(`OpenRouter usage check · ${model}${cacheProbe ? " · long cache probe" : ""}`);
  const first = await call("call 1:");
  if (twice) {
    const second = await call("call 2:");
    console.log(`cache change: ${first.cached} → ${second.cached} cached tokens`);
  }
  console.log("Done. Cost is the real OpenRouter usage.cost value in USD credits.");
  if (!cacheProbe) console.log("Tip: a short prompt may report 0 cached tokens. Use --cache to test a long prefix.");
} catch (error) {
  console.error(`OpenRouter check failed: ${error.message}`);
  process.exit(1);
}
