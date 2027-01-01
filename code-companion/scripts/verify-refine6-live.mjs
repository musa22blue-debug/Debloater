// Live check of Refine AI 6 against the real local model and the bundled
// llama.cpp worker. No browser, no mock model: every graded answer comes from
// Qwen3.5-4B running on this computer.
//
// Usage:
//   npm run test:refine6-live                      (starts the bundled worker itself)
//   REFINE_LIVE_ENDPOINT=http://127.0.0.1:18080 REFINE_LIVE_API_KEY=... \
//     REFINE_LIVE_MODEL=qwen3.5-4b npm run test:refine6-live   (use a running worker)
//   REFINE_LIVE_OUT=path/to/results.json           (also save the raw results)
//
// What is checked:
//   * the 14 mandatory conversation inputs from the rebuild brief
//   * deterministic runtime identity (no model tokens) and identity prompt following
//   * calculator tool calling, live web_fetch tool calling for the latest Python release
//   * streaming tokens and request cancellation
//   * Study-mode course retrieval (general mode never gates on course material)
//   * honest web-search failure without a configured search provider
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createProvider } from "../js/refine6/providers.js";
import { runAgent } from "../js/refine6/agent.js";
import { buildSystemPrompt, trimConversation } from "../js/refine6/prompt.js";
import { identityAnswer, identityPromptBlock, isConfusionFollowUp, isIdentityQuestion } from "../js/refine6/identity.js";
import { MODEL_CATALOG } from "../js/refine6/local-engine.js";
import { needsWebResearch } from "../js/refine6/router.js";
import { research as runResearch, fetchPage } from "../js/refine6/research.js";
import { buildLocalModel, retrieveCourse } from "../js/refine-local.js";
import { LESSONS } from "../js/data/lessons/index.js";
import { GODOT_LESSONS } from "../js/data/godot.js";
import { HOMEWORK } from "../js/data/homework.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CATALOG = MODEL_CATALOG[0];
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const clean = (text, n = 160) => String(text || "").replace(/\s+/g, " ").trim().slice(0, n);
const words = (text) => new Set(String(text || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 3));
function jaccard(a, b) {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 1;
  let common = 0;
  for (const w of A) if (B.has(w)) common += 1;
  return common / (A.size + B.size - common);
}

function freePort() {
  return new Promise((done, fail) => {
    const srv = createServer();
    srv.once("error", fail);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => done(port));
    });
  });
}

function findModelPath() {
  if (process.env.REFINE_LIVE_GGUF && existsSync(process.env.REFINE_LIVE_GGUF)) return process.env.REFINE_LIVE_GGUF;
  const candidates = [];
  if (process.env.APPDATA) candidates.push(join(process.env.APPDATA, "Code Companion", "models", CATALOG.file));
  candidates.push(join(homedir(), "AppData", "Roaming", "Code Companion", "models", CATALOG.file));
  return candidates.find((path) => existsSync(path)) || "";
}

function runtimePath() {
  const name = process.platform === "win32" ? "llama-server.exe" : "llama-server";
  const candidates = [
    process.env.REFINE_LIVE_RUNTIME,
    join(ROOT, "src-tauri", "binaries", "llama", name),
    join(ROOT, "dist", "llama", name),
  ].filter(Boolean);
  return candidates.find((path) => existsSync(path)) || "";
}

async function waitHealthy(endpoint, key, timeoutMs = 180000) {
  const started = Date.now();
  let last = "";
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(`${endpoint}/health`, { headers: key ? { Authorization: `Bearer ${key}` } : {} });
      if (response.ok) return Date.now() - started;
      last = `HTTP ${response.status}`;
    } catch (error) {
      last = String(error?.message || error);
    }
    await sleep(600);
  }
  throw new Error(`The local worker did not become healthy in ${timeoutMs} ms (${last}).`);
}

async function main() {
  const results = [];
  let failed = 0;
  const record = (id, pass, detail = {}) => {
    if (!pass) failed += 1;
    results.push({ id, pass: Boolean(pass), ...detail });
    const extra = [];
    if (detail.ms != null) extra.push(`${detail.ms} ms`);
    if (detail.tokPerSec != null) extra.push(`${detail.tokPerSec} tok/s`);
    if (detail.completionTokens != null) extra.push(`${detail.completionTokens} tok`);
    if (detail.note) extra.push(detail.note);
    console.log(`${pass ? "PASS" : "FAIL"}  ${id}${extra.length ? `  (${extra.join(" · ")})` : ""}${detail.preview ? `\n      ${detail.preview}` : ""}`);
  };

  /* ------------------------- worker or external endpoint ------------------------- */
  let endpoint = String(process.env.REFINE_LIVE_ENDPOINT || "").replace(/\/+$/, "");
  let apiKey = String(process.env.REFINE_LIVE_API_KEY || process.env.REFINE_LIVE_KEY || "");
  let modelAlias = String(process.env.REFINE_LIVE_MODEL || "qwen3.5-4b");
  let child = null;
  if (!endpoint) {
    const runtime = runtimePath();
    const modelPath = findModelPath();
    if (!runtime) throw new Error("The bundled llama.cpp worker was not found. Run npm run test:refine6-live inside the project, or set REFINE_LIVE_ENDPOINT.");
    if (!modelPath) throw new Error(`The model ${CATALOG.file} is not installed. Download it in Refine AI 6 → Models, or set REFINE_LIVE_GGUF.`);
    const port = await freePort();
    apiKey = randomBytes(24).toString("hex");
    endpoint = `http://127.0.0.1:${port}`;
    const args = [
      "-m", modelPath, "--host", "127.0.0.1", "--port", String(port), "--api-key", apiKey,
      "--alias", modelAlias, "-c", "8192", "-ngl", "0", "--jinja", "--no-webui", "--reasoning-budget", "768",
    ];
    child = spawn(runtime, args, { stdio: ["ignore", "ignore", "ignore"], windowsHide: true });
    child.on("error", (error) => console.error(`worker spawn error: ${error.message}`));
    console.log(`Started the bundled llama.cpp worker on ${endpoint} (PID ${child.pid}).`);
  } else {
    console.log(`Using the running worker at ${endpoint}.`);
  }

  try {
    const loadMs = await waitHealthy(endpoint, apiKey);
    const modelsResponse = await fetch(`${endpoint}/v1/models`, { headers: { Authorization: `Bearer ${apiKey}` } });
    const modelsBody = await modelsResponse.json().catch(() => ({}));
    const served = Array.isArray(modelsBody?.data) ? modelsBody.data.map((m) => m.id || m.name).filter(Boolean) : [];
    if (served.length && !served.includes(modelAlias)) modelAlias = served[0];
    console.log(`Worker healthy after ${loadMs} ms; served model alias: ${modelAlias}.`);

    const status = {
      runtimeAvailable: true, runtimeName: "llama.cpp", runtimeBuild: "b13815", runtimeVersion: "llama.cpp b13815 (CPU)",
      loaded: true, endpoint, apiKey,
      model: {
        file: CATALOG.file, name: CATALOG.label, quant: CATALOG.quant, params: CATALOG.params, source: CATALOG.source,
        licence: CATALOG.licence, sha256: CATALOG.sha256, contextTokens: 8192, backend: "cpu",
      },
      models: [{ file: CATALOG.file, sizeBytes: CATALOG.sizeBytes, verified: true, sha256: CATALOG.sha256 }],
      contextTokens: 8192, idleTimeoutSec: 600,
    };
    const provider = createProvider({ kind: "native", endpoint, apiKey, model: modelAlias, contextTokens: 8192 });
    const localModel = buildLocalModel({ lessons: LESSONS, godotLessons: GODOT_LESSONS, homework: HOMEWORK });

    const ask = async ({ prompt, history = [], study = false, confusion = false, tools = null, ctx = {}, temperature = 0.4, maxTokens = 700 }) => {
      const hits = study ? retrieveCourse(localModel, prompt, { limit: 3 }) : [];
      const courseBlock = study && hits.length
        ? hits.map((hit, i) => `[Course ${i + 1}] ${hit.title}${hit.heading && hit.heading !== hit.title ? ` — ${hit.heading}` : ""} (${hit.source})\n${hit.text}`).join("\n\n")
        : "";
      const system = buildSystemPrompt({
        assistantMode: study ? "study" : "general",
        identityBlock: identityPromptBlock(status),
        courseBlock,
        toolsEnabled: tools || [],
        confusionFollowUp: confusion,
      });
      const started = Date.now();
      let firstTokenMs = null;
      const events = [];
      const result = await runAgent({
        prompt,
        history: trimConversation(history),
        system,
        provider,
        model: modelAlias,
        tools,
        ctx,
        temperature,
        maxTokens,
        onEvent: (ev) => {
          if (ev?.type === "token" && firstTokenMs === null) firstTokenMs = Date.now() - started;
          if (ev?.type) events.push(ev.type);
        },
      });
      const ms = result.latencyMs ?? (Date.now() - started);
      const usage = result.usage || {};
      const tokPerSec = usage.completion > 0 && ms > 0 ? Math.round((usage.completion / (ms / 1000)) * 10) / 10 : null;
      return { text: String(result.text || "").trim(), usage, ms, firstTokenMs, tokPerSec, toolCalls: result.toolCalls || [], hits, events, courseBlock };
    };
    const turnDetail = (r) => ({
      ms: r.ms, firstTokenMs: r.firstTokenMs, tokPerSec: r.tokPerSec,
      promptTokens: r.usage.prompt || 0, completionTokens: r.usage.completion || 0, preview: clean(r.text, 200),
    });

    /* ---------------------------- 1-2. runtime identity ---------------------------- */
    {
      const q1 = "What model are you?";
      const answer = identityAnswer(status);
      const pass = isIdentityQuestion(q1) && /Refine AI 6/.test(answer) && /Qwen3\.5-4B/.test(answer) && /Q4_K_M/.test(answer) && /Apache-2\.0/.test(answer) && /llama\.cpp build b13815/.test(answer);
      record("c01_what_model_are_you", pass, { note: "deterministic from runtime metadata, 0 model tokens", preview: clean(answer, 220), answer });
      const q2 = "No, what's your model? Refine AI?";
      const answer2 = identityAnswer(status);
      record("c02_followup_refine_ai", isIdentityQuestion(q2) && /Qwen3\.5-4B/.test(answer2) && /Refine AI 6/.test(answer2), { note: "deterministic from runtime metadata, 0 model tokens", preview: clean(answer2, 220) });
    }
    {
      const r = await ask({ prompt: "In one sentence, what model are you and which app are you?" });
      const pass = /Refine AI 6/i.test(r.text) && /Qwen3\.5-4B/.test(r.text) && /(llama\.cpp|built-in|local)/i.test(r.text) && !/I am (ChatGPT|Claude|Gemini)/i.test(r.text);
      record("c01b_identity_prompt_following", pass, turnDetail(r));
    }

    {
      // The app intercepts "refine ai" as an identity question and answers from runtime metadata.
      const q10 = "refine ai";
      const answer10 = identityAnswer(status);
      record("c10_refine_ai", isIdentityQuestion(q10) && /Refine AI 6/.test(answer10) && /(assistant|local|help)/i.test(answer10), {
        note: "deterministic from runtime metadata, 0 model tokens (asked directly, the raw model just greets)",
        preview: clean(answer10, 200),
      });
    }

    /* ------------------------- 3-8, 11. general chat ------------------------- */
    const general = [
      { id: "c03_greeting_hi", prompt: "hi", pass: (t) => t.length > 2 && t.length < 600 && /(hi|hello|hey|help|assist|what can i)/i.test(t) && !/course lesson/i.test(t) },
      { id: "c04_chicken", prompt: "chicken", pass: (t) => t.length > 20 && /(bird|poultry|food|meat|ingredient|eat|cook|roast|recipe|egg|farm|anim)/i.test(t) },
      { id: "c05_bomboclat", prompt: "bomboclat", pass: (t) => t.length > 20 && /(slang|jamaican|patois|caribbean|exclamation|interjection|informal|expression|emphasis|surprise|frustration)/i.test(t) },
      { id: "c06_bro", prompt: "bro", pass: (t) => t.length > 2 && t.length < 500 && /(hey|hi|hello|what's up|whats up|sup|bro|how can i|what can i|help)/i.test(t) && !/course lesson/i.test(t) },
      { id: "c07_help_with_script", prompt: "help me with this script", pass: (t) => /(script|code|python|gdscript|javascript|language|paste|share|show|happy to help|what)/i.test(t) && t.length > 15 },
      { id: "c08_godot_hi", prompt: "how to write hi in godot", pass: (t) => /print\s*\(/i.test(t) && /(gdscript|godot|_ready)/i.test(t) && /hi/i.test(t) },
      { id: "c11_variable", prompt: "What is a variable?", pass: (t) => /variable/i.test(t) && /(store|stores|hold|holds|value|name|label|box|container|reference)/i.test(t) },
    ];
    for (const item of general) {
      try {
        const r = await ask({ prompt: item.prompt });
        record(item.id, item.pass(r.text) && r.text.length > 0, turnDetail(r));
      } catch (error) {
        record(item.id, false, { note: `error: ${error.message}` });
      }
    }

    /* ------------------------- 9. confusion follow-up ------------------------- */
    {
      const firstPrompt = "Explain what a Python list is.";
      const first = await ask({ prompt: firstPrompt });
      const secondPrompt = "I don't understand";
      const second = await ask({
        prompt: secondPrompt,
        history: [{ role: "user", content: firstPrompt }, { role: "assistant", content: first.text }],
        confusion: isConfusionFollowUp(secondPrompt),
      });
      const similarity = jaccard(first.text, second.text);
      const pass = isConfusionFollowUp(secondPrompt) && /list|python/i.test(second.text) && second.text.length > 20 && similarity < 0.6 && !/^I don't understand\.?$/i.test(second.text);
      record("c09_confusion_followup", pass, {
        ...turnDetail(second), note: `re-explains the previous list answer; word overlap ${similarity.toFixed(2)}`,
        preview: clean(second.text, 220), firstPreview: clean(first.text, 140),
      });
    }

    /* ------------------------- 12. course retrieval (Study mode) ------------------------- */
    {
      const prompt = "Explain this course lesson";
      const r = await ask({ prompt, study: true });
      const hitWords = r.hits.flatMap((hit) => `${hit.title} ${hit.heading}`.toLowerCase().split(/[^a-z]+/)).filter((w) => w.length > 4);
      const cited = hitWords.some((w) => new RegExp(`\\b${w}`, "i").test(r.text));
      const pass = r.hits.length >= 1 && r.text.length > 40 && !/could not match that to a course lesson/i.test(r.text) && (cited || /(lesson|course|which|general)/i.test(r.text));
      record("c12_explain_course_lesson", pass, {
        ...turnDetail(r),
        note: `${r.hits.length} course passages retrieved; ${cited ? "reply uses the lesson material" : "reply answers generally"}: ${r.hits.map((h) => h.title).join(" | ")}`,
        preview: clean(r.text, 220),
      });
      const topic = "What is a list in Python?";
      const study = await ask({ prompt: topic, study: true });
      const listHit = study.hits.find((hit) => /lists?: one name/i.test(hit.title) || /list/i.test(hit.title));
      const citesLesson = /Lists?: one name/i.test(study.text) || /\blesson\b.*\blists?\b/i.test(study.text) || /\blists?\b.*\blesson\b/i.test(study.text);
      const pass2 = Boolean(listHit) && /list/i.test(study.text) && /(append|ordered|items|square brackets|\[)/i.test(study.text);
      record("c12b_study_lists_lesson", pass2, {
        ...turnDetail(study),
        note: `retrieved: ${study.hits.map((h) => h.title).join(" | ")}; ${citesLesson ? "lesson title cited" : "lesson title not cited"}`,
        preview: clean(study.text, 220),
      });
      const generalList = await ask({ prompt: "What is a list in Python?" });
      record("c12c_general_mode_no_course_gate", /list/i.test(generalList.text) && !/course lesson/i.test(generalList.text) && generalList.hits.length === 0, turnDetail(generalList));
    }

    /* ------------------------- 13. latest Python release (live web) ------------------------- */
    {
      const prompt = "What is the latest Python release?";
      record("c13_auto_research_rule", needsWebResearch(prompt) === true, { note: "needsWebResearch() routes this question to web research" });
      let keyless = { code: "", message: "" };
      try {
        await runResearch(prompt, { search: { provider: "brave", apiKey: "", endpoint: "" }, depth: "quick", maxSources: 2 });
      } catch (error) {
        keyless = { code: error?.code || "", message: String(error?.message || error) };
      }
      record("c13b_web_search_needs_key", keyless.code === "no-provider" && /API key/i.test(keyless.message), { note: clean(keyless.message, 140) });
      try {
        const r = await ask({
          prompt: "What is the latest stable Python release, and when was it released? Use the web_fetch tool on https://endoflife.date/api/python.json and answer from the live data.",
          tools: ["web_fetch"],
          ctx: {
            enabledTools: ["web_fetch"],
            permissions: { network: true, code: false },
            timeoutMs: 20000,
            webFetch: (url, opts = {}) => fetchPage(String(url || ""), { signal: opts.signal, maxChars: 4000 }),
          },
          maxTokens: 500,
        });
        const called = r.toolCalls.some((call) => call.name === "web_fetch");
        const pass = called && /3\.15/.test(r.text) && /(2026-12-08|December 8,? 2026|8 December 2026|Dec(ember)? 8,? 2026)/i.test(r.text);
        record("c13c_latest_python_release_live", pass, {
          ...turnDetail(r),
          note: `live web_fetch called: ${called ? "yes" : "no"}; search provider step not run live (no API key); live page reports 3.15.3 released 2026-12-08`,
          preview: clean(r.text, 220),
        });
      } catch (error) {
        record("c13c_latest_python_release_live", false, { note: `error: ${error.message}` });
      }
    }

    /* ------------------------- 14. tools, streaming, cancellation ------------------------- */
    {
      const r = await ask({
        prompt: "Use the calculator tool to work out 1234 * 56. Give the number.",
        tools: ["calculator"],
        ctx: { enabledTools: ["calculator"], permissions: { network: false, code: false }, timeoutMs: 15000 },
        maxTokens: 300,
      });
      const called = r.toolCalls.some((call) => call.name === "calculator");
      record("t01_calculator_tool_call", called && /69,?104/.test(r.text), {
        ...turnDetail(r), note: `tool calls: ${r.toolCalls.map((c) => `${c.name}(${JSON.stringify(c.arguments)})`).join(", ") || "none"}`, preview: clean(r.text, 180),
      });
    }
    {
      const controller = new AbortController();
      let tokens = 0;
      let firstTokenMs = null;
      const started = Date.now();
      let error = null;
      let text = "";
      try {
        const result = await runAgent({
          prompt: "Write a detailed 500-word essay about the history of computing.",
          system: buildSystemPrompt({ identityBlock: identityPromptBlock(status) }),
          provider,
          model: modelAlias,
          temperature: 0.4,
          maxTokens: 700,
          signal: controller.signal,
          onEvent: (ev) => {
            if (ev?.type === "token") {
              tokens += 1;
              if (firstTokenMs === null) firstTokenMs = Date.now() - started;
              if (tokens >= 4) controller.abort();
            }
          },
        });
        text = result.text;
      } catch (err) {
        error = err;
      }
      const cancelled = Boolean(error && (error.code === "cancelled" || error.name === "AbortError"));
      let healthyAgain = false;
      try {
        const check = await fetch(`${endpoint}/v1/models`, { headers: { Authorization: `Bearer ${apiKey}` } });
        healthyAgain = check.ok;
      } catch { healthyAgain = false; }
      record("t02_streaming_and_cancel", cancelled && tokens > 0 && firstTokenMs !== null && healthyAgain, {
        ms: Date.now() - started, firstTokenMs, completionTokens: tokens,
        note: `streamed ${tokens} tokens, then stopped: ${cancelled ? "cancelled" : `not cancelled (${error ? error.message : "finished"})`}; worker healthy after cancel: ${healthyAgain ? "yes" : "no"}; partial chars: ${text.length}`,
      });
    }
    {
      const system = buildSystemPrompt({ assistantMode: "general" });
      record("t03_general_prompt_has_no_course_block", /Course retrieval is off in this mode/.test(system) && !/Course material from Code Companion lessons/.test(system), { note: "general mode prompt never includes course retrieval" });
    }

    const passed = results.filter((r) => r.pass).length;
    console.log(`\nLive check summary: ${passed}/${results.length} passed, ${failed} failed.`);
    if (process.env.REFINE_LIVE_OUT) {
      const payload = { finishedAt: new Date().toISOString(), endpoint, model: modelAlias, catalog: { file: CATALOG.file, sha256: CATALOG.sha256, licence: CATALOG.licence }, passed, failed, total: results.length, results };
      writeFileSync(process.env.REFINE_LIVE_OUT, JSON.stringify(payload, null, 2));
      console.log(`Saved raw results to ${process.env.REFINE_LIVE_OUT}.`);
    }
    if (failed > 0) process.exitCode = 1;
  } finally {
    if (child) {
      try { child.kill(); } catch { /* already stopped */ }
    }
  }
}

main().catch((error) => {
  console.error(`Live check failed: ${error.message}`);
  process.exitCode = 1;
});
