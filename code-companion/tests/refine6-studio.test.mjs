import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  SETTINGS_KEY, DEFAULT_STUDIO_SETTINGS, normalizeSettings, loadStudioSettings, saveStudioSettings,
} from "../js/refine6/settings.js";
import {
  STUDIO_TABS, tabList, formatMs, formatBytesUi, percent, truncate, safeJson, sourceBadge,
  providerReady, providerSummary, embeddingPlan, citationNumbers, validCitations, countBy, clampNumber,
  defaultToolArgs, packageLabel, NO_MODEL_LABEL, EXTERNAL_PROVIDER_LABEL, OFFLINE_ENGINE_LABEL, OFFLINE_FALLBACK_LABEL,
} from "../js/refine6/studio-helpers.js";

const store = new Map();
globalThis.localStorage = {
  get length() { return store.size; },
  key(index) { return [...store.keys()][index] ?? null; },
  getItem(key) { return store.has(key) ? store.get(key) : null; },
  setItem(key, value) { store.set(String(key), String(value)); },
  removeItem(key) { store.delete(key); },
  clear() { store.clear(); },
};

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("studio settings round-trip through localStorage and normalise bad input", () => {
  store.clear();
  assert.deepEqual(loadStudioSettings(), JSON.parse(JSON.stringify(DEFAULT_STUDIO_SETTINGS)));
  const saved = saveStudioSettings({
    provider: { kind: "openai", endpoint: "  https://api.openai.com/v1  ", apiKey: "sk-test", model: "gpt-4.1-mini" },
    mode: "manual",
    thinking: true,
    useWeb: true,
    research: { provider: "tavily", apiKey: "tvly-x", endpoint: "", depth: "deep", maxSources: 99 },
    tools: { python: true, web_search: true, unknown: true },
    kbEmbeddings: true,
  });
  assert.equal(saved.provider.endpoint, "https://api.openai.com/v1");
  assert.equal(saved.research.maxSources, 10, "max sources are clamped to the safe range");
  assert.equal(saved.tools.python, true);
  assert.equal(saved.tools.calculator, true, "missing switches keep their default");
  assert.equal("unknown" in saved.tools, false, "unknown tools are dropped");
  const loaded = loadStudioSettings();
  assert.deepEqual(loaded, saved);
  assert.equal(JSON.parse(store.get(SETTINGS_KEY)).provider.kind, "openai");
  assert.equal(saved.engine, "native", "the built-in engine is the default answer engine");
  assert.equal(saved.assistantMode, "general", "general chat is the default assistant mode");
  const migrated = normalizeSettings({
    engine: "provider",
    assistantMode: "study",
    provider: { kind: "retired-engine", endpoint: "http://localhost:19999/v1", apiKey: "old-key", model: "old-model" },
  });
  assert.equal(migrated.engine, "provider");
  assert.equal(migrated.assistantMode, "study");
  assert.equal(migrated.provider.kind, "custom", "a removed provider kind falls back to a blank custom API");
  assert.equal(migrated.provider.endpoint, "", "the removed endpoint is cleared so nothing calls it");
  assert.equal(migrated.provider.model, "");
  assert.equal(migrated.provider.apiKey, "");
});

test("damaged settings JSON falls back to defaults instead of throwing", () => {
  store.clear();
  store.set(SETTINGS_KEY, "{not json");
  assert.deepEqual(loadStudioSettings(), JSON.parse(JSON.stringify(DEFAULT_STUDIO_SETTINGS)));
  const weird = normalizeSettings({ mode: "nonsense", provider: { kind: "evil", endpoint: 7, model: null }, research: { depth: "infinite" } });
  assert.equal(weird.mode, "auto");
  assert.equal(weird.provider.kind, "custom", "an unknown provider kind becomes a blank custom API");
  assert.equal(weird.provider.endpoint, "");
  assert.equal(weird.research.depth, "standard");
});

test("provider helpers report readiness honestly", () => {
  const local = { provider: { kind: "llamacpp", endpoint: "http://localhost:8080/v1", apiKey: "", model: "qwen3.5-4b" } };
  assert.equal(providerReady(local), true, "a local runtime needs no key");
  assert.match(providerSummary(local).label, /qwen3\.5-4b · llama\.cpp/);
  assert.equal(providerReady({ provider: { kind: "openai", endpoint: "https://api.openai.com/v1", apiKey: "", model: "gpt-4.1-mini" } }), false, "a cloud endpoint needs a key");
  assert.equal(providerReady({ provider: { kind: "openai", endpoint: "ftp://x", apiKey: "k", model: "m" } }), false);
  const blank = providerSummary({ provider: { kind: "custom", endpoint: "", apiKey: "", model: "" } });
  assert.equal(blank.ready, false);
  assert.equal(blank.label, EXTERNAL_PROVIDER_LABEL);
  assert.equal(EXTERNAL_PROVIDER_LABEL, "Refine AI 6 · no external provider configured");
  assert.equal(NO_MODEL_LABEL, "Refine AI 6 · no model loaded");
  assert.equal(OFFLINE_ENGINE_LABEL, NO_MODEL_LABEL, "old label names are honest no-model aliases");
  assert.equal(OFFLINE_FALLBACK_LABEL, NO_MODEL_LABEL);
  assert.ok(!/Refine Local 6 engine|Refine Local 5|Refine AI 5/.test(blank.label + NO_MODEL_LABEL), "the retired rule-engine labels are gone");
  const autoNoModel = { mode: "auto", provider: { kind: "llamacpp", endpoint: "http://localhost:8080/v1", apiKey: "", model: "" } };
  assert.equal(providerReady(autoNoModel), false, "auto mode still needs a discovered model");
  assert.equal(providerReady(autoNoModel, { discovered: 2 }), true, "auto mode can pick a discovered model");
  assert.equal(providerReady({ mode: "manual", provider: { kind: "llamacpp", endpoint: "http://localhost:8080/v1", apiKey: "", model: "" } }), false, "manual mode needs a typed model");
  assert.equal(providerReady({ mode: "manual", provider: { kind: "custom", endpoint: "http://127.0.0.1:9000/v1", apiKey: "", model: "local-model" } }), true, "a custom loopback server needs no key");
  assert.match(providerSummary(autoNoModel, { discovered: 2 }).label, /Auto route · llama\.cpp/);
});

test("embeddingPlan never asks a chat-only model to embed when capabilities are known", () => {
  const base = { mode: "manual", provider: { kind: "lmstudio", endpoint: "http://localhost:1234/v1", apiKey: "", model: "qwen2.5-7b-instruct" } };
  const chatOnly = [{ id: "qwen2.5-7b-instruct", capabilities: { completion: true, embedding: false } }];
  const noEmbedding = embeddingPlan(base, { discovered: chatOnly });
  assert.equal(noEmbedding.supported, false, "a chat-only LM Studio model is not used for embeddings");
  assert.match(noEmbedding.reason, /qwen2\.5-7b-instruct does not report embedding support/);
  const embedRow = { id: "text-embedding-nomic-embed-text-v1.5", capabilities: { completion: false, embedding: true } };
  const separate = embeddingPlan(base, { discovered: [...chatOnly, embedRow] });
  assert.deepEqual(separate, { supported: true, model: "text-embedding-nomic-embed-text-v1.5", reason: "separate" }, "a discovered embedding model is used on its own");
  const same = embeddingPlan({ ...base, provider: { ...base.provider, model: embedRow.id } }, { discovered: [...chatOnly, embedRow] });
  assert.deepEqual(same, { supported: true, model: embedRow.id, reason: "" });
  const auto = embeddingPlan({ mode: "auto", provider: { ...base.provider, model: "" } }, { discovered: chatOnly });
  assert.equal(auto.supported, false, "auto mode with only chat models stays keyword-only");
  assert.equal(embeddingPlan({ mode: "auto", provider: { ...base.provider, model: "" } }, {}).supported, false, "no model and no discovery means no embeddings");
  assert.equal(embeddingPlan(base, {}).supported, true, "before discovery the typed model is tried best effort");
  const native = embeddingPlan({ provider: { kind: "native", endpoint: "http://127.0.0.1:5555/v1", apiKey: "k", model: "qwen3.5-4b" } }, {});
  assert.equal(native.supported, false, "the built-in engine has no embedding route yet");
  assert.match(native.reason, /no embedding route/i);
  const openrouter = embeddingPlan({ provider: { kind: "openrouter", endpoint: "https://openrouter.ai/api/v1", apiKey: "k", model: "m" } }, {});
  assert.equal(openrouter.supported, false, "OpenRouter has no embedding route");
  const cloud = embeddingPlan({ provider: { kind: "openai", endpoint: "https://api.openai.com/v1", apiKey: "k", model: "gpt-4.1-mini" } }, { discovered: [{ id: "gpt-4.1-mini", capabilities: { completion: true, embedding: false } }] });
  assert.equal(cloud.supported, true, "cloud model lists do not report capabilities, so the typed model is best effort");
  assert.equal(cloud.reason, "best-effort");
});

test("studio helpers format values, citations and tool defaults", () => {
  assert.equal(STUDIO_TABS.length, 8);
  assert.deepEqual(STUDIO_TABS.map((tab) => tab.id), ["chat", "models", "knowledge", "research", "tools", "memory", "train", "bench"]);
  const copy = tabList();
  copy[0].label = "Changed";
  assert.equal(STUDIO_TABS[0].label, "Chat", "tabList returns copies");
  assert.equal(formatMs(512), "512 ms");
  assert.equal(formatMs(2400), "2.40 s");
  assert.equal(formatMs(Number.NaN), "—");
  assert.equal(formatBytesUi(10438821), "10.0 MB");
  assert.equal(formatBytesUi(0), "0 B");
  assert.equal(percent(5, 20), 25);
  assert.equal(percent(1, 0), 0);
  assert.equal(truncate("one two three four five six", 14), "one two three…");
  assert.deepEqual(safeJson('{"a":1}'), { ok: true, value: { a: 1 }, error: "" });
  assert.equal(safeJson("{bad").ok, false);
  assert.equal(sourceBadge("read").tone, "good");
  assert.equal(sourceBadge("snippet-only").label, "snippet only");
  assert.equal(sourceBadge("failed").tone, "bad");
  assert.deepEqual(citationNumbers("Fact [2]. More [1] and again [2]."), [2, 1]);
  assert.deepEqual(validCitations("Fact [1] and [4].", 2), { cited: [1], invalid: [4] });
  assert.deepEqual(countBy([{ k: "a" }, { k: "b" }, { k: "a" }], (item) => item.k), { a: 2, b: 1 });
  assert.equal(clampNumber("12", 1, 10, 5), 10);
  assert.equal(clampNumber("x", 1, 10, 5), 5);
  for (const tool of ["calculator", "datetime", "kb_search", "memory_search", "web_search", "web_fetch", "data_query", "python"]) {
    assert.equal(typeof defaultToolArgs(tool), "object", `${tool} has starter arguments`);
  }
  assert.equal(packageLabel(null), "not installed");
  assert.equal(packageLabel("2.3.0"), "2.3.0");
});

test("studio source wires every contract module, tab and accessibility piece", () => {
  const source = read("js/refine6/studio.js");
  for (const name of ["openStudio", "closeStudio"]) {
    assert.match(source, new RegExp(`export function ${name}`), `${name} is exported`);
  }
  for (const file of ["providers.js", "router.js", "hardware.js", "kb.js", "kb-parse.js", "research.js", "tools.js", "agent.js", "memory.js", "context.js", "training.js", "bench-suite.js", "benchmark.js", "settings.js", "local-engine.js", "native-service.js", "identity.js", "prompt.js"]) {
    assert.ok(source.includes(`from "./${file}"`), `studio imports ${file}`);
  }
  for (const tab of ["chat", "models", "knowledge", "research", "tools", "memory", "train", "bench"]) {
    assert.ok(source.includes(`data-panel="${"${tab}"}"`) || source.includes(`id="r6-tab-`), "tab panels exist");
    assert.ok(source.includes(`case "${tab}":`), `renderTab handles ${tab}`);
    assert.ok(source.includes("r6-tab-"), "tab buttons use stable ids");
  }
  assert.ok(source.includes('role="dialog"') && source.includes('aria-modal="true"'), "studio is an accessible dialog");
  assert.ok(source.includes("trap(shell)"), "focus is trapped");
  assert.ok(source.includes("S.untrap?.()") && source.includes("lastFocus.focus"), "focus is restored on close");
  assert.ok(source.includes('role="tablist"') && source.includes("aria-selected"), "tabs expose semantics");
  assert.ok(source.includes("ArrowRight") && source.includes("ArrowLeft"), "tabs support arrow keys");
  assert.ok(source.includes('role="progressbar"'), "progress bars are real progress bars");
  assert.ok(source.includes("aria-live"), "status updates are announced");
  assert.ok(!/\son(click|change|input|submit)\s*=\s*["']/i.test(source), "no inline event handlers in studio markup");
  for (const fn of ["actBenchView", "compareBench", "actBenchExport", "actBenchReport", "actBenchRemove", "actBenchClear"]) {
    assert.match(source, new RegExp(`(async )?function ${fn}\\(`), `${fn} exists`);
  }
  assert.ok(source.includes("selectedCats: new Set(BENCH_CATEGORIES"), "benchmark category selection is kept across renders");
  assert.ok(source.includes("bench.saveRun(run)") && source.includes("bench.getRun(") && source.includes("bench.compareRuns("), "saved runs are real");
  assert.ok(source.includes("trainJobHtml") && source.includes("trainer status file"), "training progress comes from the job status");
  assert.ok(/untrusted/i.test(read("js/refine6/prompt.js")), "untrusted content wording is present in the system prompt");
  for (const token of ["knowledgePrompt", "memoryPrompt", "runResearch", "buildResearchBlock", "runAgent", "parseBareToolCallText", "executeTool", "probeTraining", "startTraining", "runBenchmark"]) {
    assert.ok(source.includes(token), `studio calls ${token}`);
  }
});

test("studio files, entry button and stylesheet are wired into the app", () => {
  const html = read("index.html");
  assert.ok(html.includes('href="./assets/refine6.css"'), "refine6.css is linked");
  assert.ok(html.includes("Refine AI 6"), "the sidebar names Refine AI 6");
  const refine = read("js/refine.js");
  assert.ok(refine.includes("data-refine-studio"), "the Refine panel has a studio button");
  assert.ok(refine.includes('import("./refine6/studio.js")'), "the studio loads on demand");
  const css = read("assets/refine6.css");
  assert.ok(css.includes(".r6-overlay") && css.includes(".r6-shell"), "studio overlay styles exist");
  assert.ok(css.includes("prefers-reduced-motion"), "reduced motion is respected");
  assert.ok(css.includes('[data-theme="dark"]') || css.includes("var(--ink)"), "styles follow the theme tokens");
  assert.ok(css.includes("@media (max-width: 760px)") || css.includes("@media (max-width: 720px)"), "mobile layout rules exist");
});
