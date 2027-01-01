// Real benchmark of Refine AI 6 on the built-in engine (Qwen3.5-4B through
// the bundled llama.cpp worker). Runs the same 59-item suite, agent loop and
// deterministic graders as the studio's Bench tab, with the bundled Python
// engine for the code questions.
//
// Usage:
//   npm run bench:refine6-native                       (starts the bundled worker)
//   REFINE_LIVE_ENDPOINT=http://127.0.0.1:18080 REFINE_LIVE_API_KEY=... \
//     REFINE_LIVE_MODEL=qwen3.5-4b npm run bench:refine6-native
//   REFINE_BENCH_OUT=path/to/run.json REFINE_BENCH_LIMIT=10 \
//     npm run bench:refine6-native                    (limit for a quick run)
//   REFINE_BENCH_IDS=rea-04,res-04 npm run bench:refine6-native
//                                                     (only the named items)
// Reasoning items and hard maths word problems run with the model's thinking
// mode on (the worker is started with --reasoning-budget 768 and thinking
// items get 880 output tokens, so the thought can finish and still answer).
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createProvider } from "../js/refine6/providers.js";
import { runAgent } from "../js/refine6/agent.js";
import { MODEL_CATALOG } from "../js/refine6/local-engine.js";
import { BENCH_VERSION, BENCH_CATEGORIES, BENCH_SUITE, BENCH_TOOLS, benchMaxTokens, benchThinking, benchToolsFor, benchSystemFor } from "../js/refine6/bench-suite.js";
import { runBenchmark, buildReport } from "../js/refine6/benchmark.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CATALOG = MODEL_CATALOG[0];
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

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
  return [process.env.REFINE_LIVE_RUNTIME, join(ROOT, "src-tauri", "binaries", "llama", name), join(ROOT, "dist", "llama", name)]
    .filter(Boolean)
    .find((path) => existsSync(path)) || "";
}

async function waitHealthy(endpoint, key, timeoutMs = 180000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(`${endpoint}/health`, { headers: key ? { Authorization: `Bearer ${key}` } : {} });
      if (response.ok) return Date.now() - started;
    } catch { /* still starting */ }
    await sleep(600);
  }
  throw new Error("The local worker did not become healthy.");
}

function runPythonLocal(code, timeout = 15000) {
  return new Promise((done) => {
    const dir = mkdtempSync(join(tmpdir(), "refine-bench-"));
    const file = join(dir, "answer.py");
    writeFileSync(file, String(code || ""), "utf8");
    const py = process.env.REFINE_PYTHON || (process.platform === "win32" ? "python" : "python3");
    const proc = spawn(py, [file], {
      cwd: dir, stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
      env: { ...process.env, PYTHONIOENCODING: "utf-8", PYTHONDONTWRITEBYTECODE: "1" },
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; try { proc.kill(); } catch { /* already gone */ } }, timeout);
    proc.stdout.on("data", (chunk) => { stdout += String(chunk); });
    proc.stderr.on("data", (chunk) => { stderr += String(chunk); });
    proc.on("error", (error) => {
      clearTimeout(timer);
      rmSync(dir, { recursive: true, force: true });
      done({ stdout, stderr, error: error.message });
    });
    proc.on("close", (codeNum) => {
      clearTimeout(timer);
      rmSync(dir, { recursive: true, force: true });
      done({ stdout, stderr, error: timedOut ? "Python timed out." : codeNum === 0 ? "" : "Python error" });
    });
  });
}

async function main() {
  let endpoint = String(process.env.REFINE_LIVE_ENDPOINT || "").replace(/\/+$/, "");
  let apiKey = String(process.env.REFINE_LIVE_API_KEY || process.env.REFINE_LIVE_KEY || "");
  let modelAlias = String(process.env.REFINE_LIVE_MODEL || "qwen3.5-4b");
  let child = null;
  if (!endpoint) {
    const runtime = runtimePath();
    const modelPath = findModelPath();
    if (!runtime) throw new Error("The bundled llama.cpp worker was not found. Set REFINE_LIVE_ENDPOINT or run inside the project.");
    if (!modelPath) throw new Error(`The model ${CATALOG.file} is not installed.`);
    const port = await freePort();
    apiKey = randomBytes(24).toString("hex");
    endpoint = `http://127.0.0.1:${port}`;
    const args = [
      "-m", modelPath, "--host", "127.0.0.1", "--port", String(port), "--api-key", apiKey,
      "--alias", modelAlias, "-c", "8192", "-ngl", "0", "--jinja", "--no-webui", "--reasoning-budget", "768",
    ];
    child = spawn(runtime, args, { stdio: ["ignore", "ignore", "ignore"], windowsHide: true });
    console.log(`Started the bundled llama.cpp worker on ${endpoint} (PID ${child.pid}).`);
  }

  try {
    const loadMs = await waitHealthy(endpoint, apiKey);
    console.log(`Worker healthy after ${loadMs} ms.`);
    const provider = createProvider({ kind: "native", endpoint, apiKey, model: modelAlias, contextTokens: 8192 });

    let callIndex = 0;
    const ask = async ({ prompt, item }) => {
      const startedAt = Date.now();
      let firstTokenMs = null;
      const itemTools = benchToolsFor(item);
      const toolCtx = { enabledTools: itemTools, permissions: { network: false, code: false }, timeoutMs: 15000 };
      const result = await runAgent({
        prompt,
        history: [],
        system: benchSystemFor(item),
        provider,
        model: modelAlias,
        tools: itemTools.length ? itemTools : null,
        ctx: toolCtx,
        temperature: 0.2,
        maxTokens: benchMaxTokens(item),
        // The built-in model can reason before it answers. Enable that mode
        // for reasoning items and hard maths word problems, where the answer
        // cannot come from the calculator alone. Other items stay fast.
        thinking: benchThinking(item),
        onEvent: (ev) => {
          if (ev?.type === "token" && firstTokenMs == null) firstTokenMs = Date.now() - startedAt;
        },
      });
      callIndex += 1;
      return {
        text: String((result && result.text) || ""),
        usage: (result && result.usage) || null,
        firstTokenMs,
        latencyMs: result && result.latencyMs != null ? result.latencyMs : Date.now() - startedAt,
        toolCalls: (result && result.toolCalls) || [],
      };
    };

    const limit = Number(process.env.REFINE_BENCH_LIMIT) || 0;
    const only = String(process.env.REFINE_BENCH_IDS || "").split(",").map((id) => id.trim()).filter(Boolean);
    const items = only.length
      ? BENCH_SUITE.filter((item) => only.includes(item.id))
      : (limit > 0 ? BENCH_SUITE.slice(0, limit) : BENCH_SUITE);
    if (only.length && !items.length) throw new Error(`No benchmark items match REFINE_BENCH_IDS=${only.join(",")}.`);
    const categories = Array.from(new Set(items.map((item) => item.category)));
    console.log(`Running ${items.length} benchmark items across ${categories.length} categories on ${CATALOG.label} (${CATALOG.quant}) via llama.cpp.\n`);

    const run = await runBenchmark({
      ask,
      items,
      categories,
      model: `${CATALOG.label} · llama.cpp`,
      provider: "built-in-llama-cpp",
      config: { temperature: 0.2, tools: BENCH_TOOLS, toolPolicy: "auto", benchVersion: BENCH_VERSION },
      runPython: runPythonLocal,
      onProgress: ({ done, total, item, result }) => {
        const status = result.skipped ? "SKIP" : result.passed ? "PASS" : "FAIL";
        const preview = String((result && (result.answerPreview || result.answer)) || "").replace(/\s+/g, " ").slice(0, 80);
        console.log(`[${String(done).padStart(2, "0")}/${total}] ${status} ${item.id} (${item.category}${item.difficulty ? `, ${item.difficulty}` : ""})${result.skipped ? ` skipped: ${result.reason || ""}` : ` · ${preview}`}`);
      },
    });

    const summary = run.summary || {};
    console.log("\n" + "=".repeat(72));
    console.log(buildReport(run));
    console.log("=".repeat(72));
    console.log(`\nSummary: ${summary.passed}/${(summary.passed || 0) + (summary.failed || 0)} scored passed (${Math.round((summary.accuracy || 0) * 1000) / 10}%), skipped ${summary.skipped || 0}, total items ${summary.total || items.length}.`);
    console.log(`Latency average ${summary.latency && summary.latency.avgMs} ms, throughput ${summary.tokensPerSecondAvg} tok/s, total tokens ${summary.totalTokens}.`);
    const failedItems = (run.items || []).filter((row) => !row.passed && !row.skipped);
    if (failedItems.length) {
      console.log(`\nFailed items (${failedItems.length}):`);
      for (const row of failedItems) console.log(`- ${row.id} (${row.category}): ${row.reason || "wrong answer"} | answer: ${String(row.answerPreview || "").replace(/\s+/g, " ").slice(0, 140)}`);
    }
    if (process.env.REFINE_BENCH_OUT) {
      writeFileSync(process.env.REFINE_BENCH_OUT, JSON.stringify(run, null, 2));
      console.log(`\nSaved the full run to ${process.env.REFINE_BENCH_OUT}.`);
    }
  } finally {
    if (child) {
      try { child.kill(); } catch { /* already stopped */ }
    }
  }
}

main().catch((error) => {
  console.error(`Benchmark failed: ${error.message}`);
  process.exitCode = 1;
});
