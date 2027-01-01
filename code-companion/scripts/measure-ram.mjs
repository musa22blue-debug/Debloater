// Memory lifecycle measurement for the built-in Refine AI 6 engine.
//
// Starts the bundled llama.cpp worker with the same flags the app uses, then
// records real Windows memory numbers at each lifecycle state:
//   before start · model loaded · during generation · after generation ·
//   after unload (worker stopped)
// For every state it reports system available RAM, the worker's working set,
// private bytes and peak working set (when the worker is running). Values are
// read from the OS (GlobalMemoryStatusEx via Node os.freemem and
// Get-Process via PowerShell). Nothing here is estimated.
//
// Usage:
//   npm run measure:ram
//   REFINE_RAM_OUT=path/to/ram.json npm run measure:ram
//   REFINE_RAM_PROMPT="..." REFINE_RAM_TOKENS=260 npm run measure:ram
import { spawn, spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { availableParallelism, freemem, homedir, totalmem } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MODEL_CATALOG } from "../js/refine6/local-engine.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CATALOG = MODEL_CATALOG[0];
const MB = 1024 * 1024;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const round = (value) => Math.round(value);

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

function systemMem() {
  return { totalMb: round(totalmem() / MB), availableMb: round(freemem() / MB) };
}

// Working set, private bytes and peak working set of one process, from Windows.
function processMem(pid) {
  if (process.platform !== "win32") return null;
  const script = `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p) { '{0} {1} {2}' -f $p.WorkingSet64, $p.PrivateMemorySize64, $p.PeakWorkingSet64 }`;
  const out = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
    encoding: "utf8", windowsHide: true, timeout: 10000,
  });
  const parts = String(out.stdout || "").trim().split(/\s+/).map(Number);
  if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return {
    workingSetMb: round(parts[0] / MB),
    privateMb: round(parts[1] / MB),
    peakWorkingSetMb: round(parts[2] / MB),
  };
}

async function waitHealthy(endpoint, key, timeoutMs = 180000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(`${endpoint}/health`, { headers: { Authorization: `Bearer ${key}` } });
      if (response.ok) return Date.now() - started;
    } catch { /* still starting */ }
    await sleep(250);
  }
  throw new Error("The local worker did not become healthy.");
}

async function generate(endpoint, key, modelAlias, prompt, maxTokens) {
  const started = Date.now();
  let firstTokenMs = null;
  let text = "";
  let timings = null;
  const response = await fetch(`${endpoint}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify({
      model: modelAlias,
      messages: [{ role: "user", content: prompt }],
      max_tokens: maxTokens,
      temperature: 0.4,
      stream: true,
      chat_template_kwargs: { enable_thinking: false },
    }),
  });
  if (!response.ok || !response.body) throw new Error(`The worker answered HTTP ${response.status}.`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let index;
    while ((index = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload || payload === "[DONE]") continue;
      let chunk;
      try { chunk = JSON.parse(payload); } catch { continue; }
      const content = chunk?.choices?.[0]?.delta?.content;
      if (content) {
        if (firstTokenMs === null) firstTokenMs = Date.now() - started;
        text += content;
      }
      if (chunk?.timings) timings = chunk.timings;
    }
  }
  return { firstTokenMs, elapsedMs: Date.now() - started, chars: text.length, timings };
}

const modelPath = findModelPath();
if (!modelPath) {
  console.error(`The model ${CATALOG.file} is not installed. Download it in Refine AI 6 → Models first.`);
  process.exit(1);
}
const runtime = runtimePath();
if (!runtime) {
  console.error("The bundled llama.cpp worker was not found.");
  process.exit(1);
}

const port = await freePort();
const apiKey = `ramcheck-${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
const modelAlias = CATALOG.file.replace(/\.gguf$/i, "");
const endpoint = `http://127.0.0.1:${port}/v1`;
const threads = availableParallelism();
const contextTokens = 8192;
const maxTokens = Math.max(32, Number(process.env.REFINE_RAM_TOKENS) || 260);
const prompt = process.env.REFINE_RAM_PROMPT
  || "Write a clear 220-word explanation of how a for loop works in Python, with a short code example and a note on when to use it.";

const args = [
  "-m", modelPath, "--host", "127.0.0.1", "--port", String(port), "--api-key", apiKey,
  "--alias", modelAlias, "-c", String(contextTokens), "-ngl", "0", "--jinja", "--no-webui",
  "--reasoning-budget", "768", "-t", String(threads),
];

const before = systemMem();
const startedAt = Date.now();
const child = spawn(runtime, args, { stdio: ["ignore", "ignore", "ignore"], windowsHide: true });
let exitInfo = null;
child.on("exit", (code, signal) => { exitInfo = { code, signal, at: Date.now() }; });

const states = {};
const finish = (code) => {
  try { if (!exitInfo) child.kill(); } catch { /* already gone */ }
  process.exit(code);
};

try {
  const loadMs = await waitHealthy(endpoint, apiKey);
  const afterLoad = systemMem();
  const loadedMem = processMem(child.pid);
  states.before = { system: before, worker: null };
  states.loaded = { system: afterLoad, worker: loadedMem, loadMs };

  // Sample the worker while it generates to capture the peak working set.
  let duringPeak = { workingSetMb: 0, privateMb: 0, peakWorkingSetMb: 0 };
  let duringMinAvailable = systemMem().availableMb;
  let sampling = true;
  const sample = () => {
    if (!sampling) return;
    const mem = processMem(child.pid);
    if (mem) {
      duringPeak = {
        workingSetMb: Math.max(duringPeak.workingSetMb, mem.workingSetMb),
        privateMb: Math.max(duringPeak.privateMb, mem.privateMb),
        peakWorkingSetMb: Math.max(duringPeak.peakWorkingSetMb, mem.peakWorkingSetMb),
      };
    }
    duringMinAvailable = Math.min(duringMinAvailable, systemMem().availableMb);
  };
  sample();
  const timer = setInterval(sample, 1200);
  let generation;
  try {
    generation = await generate(endpoint, apiKey, modelAlias, prompt, maxTokens);
  } finally {
    sampling = false;
    clearInterval(timer);
  }
  const afterGen = systemMem();
  const genMem = processMem(child.pid);
  states.generating = {
    workerPeak: duringPeak,
    minSystemAvailableMb: duringMinAvailable,
    firstTokenMs: generation.firstTokenMs,
    elapsedMs: generation.elapsedMs,
    generatedTokens: generation.timings ? generation.timings.predicted_n : null,
    predictedPerSecond: generation.timings ? Math.round(generation.timings.predicted_per_second * 100) / 100 : null,
    promptTokens: generation.timings ? generation.timings.prompt_n : null,
    promptPerSecond: generation.timings ? Math.round(generation.timings.prompt_per_second * 100) / 100 : null,
  };
  states.afterGeneration = { system: afterGen, worker: genMem };

  // Unload: stop the worker and confirm the process and its port are gone.
  const unloadStarted = Date.now();
  const exited = new Promise((done) => {
    if (exitInfo) done();
    else child.once("exit", () => done());
  });
  child.kill();
  await Promise.race([exited, sleep(10000)]);
  await sleep(1200);
  const afterUnload = systemMem();
  const stillThere = processMem(child.pid);
  states.afterUnload = {
    system: afterUnload,
    workerRunning: Boolean(stillThere),
    unloadMs: Date.now() - unloadStarted,
    systemAvailableRecoveredMb: afterUnload.availableMb - afterLoad.availableMb,
  };
  states.generation = generation;
  states.model = { file: CATALOG.file, contextTokens, threads, maxTokens, promptChars: prompt.length };
  states.finishedAt = new Date().toISOString();

  const mb = (value) => (value === null || value === undefined ? "n/a" : `${value.toLocaleString("en-US")} MB`);
  console.log(`Model: ${CATALOG.file} · context ${contextTokens} · ${threads} threads · CPU (-ngl 0) · Windows ${process.platform}`);
  console.log("");
  console.log(`| State | System available | Worker working set | Worker private | Worker peak working set |`);
  console.log(`| --- | ---: | ---: | ---: | ---: |`);
  const row = (label, state, worker) => console.log(`| ${label} | ${mb(state.availableMb)} | ${mb(worker?.workingSetMb)} | ${mb(worker?.privateMb)} | ${mb(worker?.peakWorkingSetMb)} |`);
  row("Before start", before, null);
  row("Model loaded", afterLoad, loadedMem);
  row("During generation (peak)", { availableMb: duringMinAvailable }, duringPeak);
  row("After generation", afterGen, genMem);
  row("After unload (worker stopped)", afterUnload, null);
  console.log("");
  console.log(`System total: ${mb(before.totalMb)}. Load time to /health OK: ${loadMs} ms.`);
  console.log(`Generation: first token ${generation.firstTokenMs} ms, ${generation.timings ? generation.timings.predicted_n : "?"} tokens in ${generation.elapsedMs} ms, ${generation.timings ? Math.round(generation.timings.predicted_per_second * 100) / 100 : "?"} tokens/s; prompt ${generation.timings ? generation.timings.prompt_n : "?"} tokens at ${generation.timings ? Math.round(generation.timings.prompt_per_second * 100) / 100 : "?"} tokens/s.`);
  console.log(`After unload: worker running = ${states.afterUnload.workerRunning}; available RAM recovered vs loaded = ${states.afterUnload.systemAvailableRecoveredMb >= 0 ? "+" : ""}${states.afterUnload.systemAvailableRecoveredMb} MB; unload took ${states.afterUnload.unloadMs} ms.`);
  if (process.env.REFINE_RAM_OUT) {
    writeFileSync(process.env.REFINE_RAM_OUT, JSON.stringify(states, null, 2));
    console.log(`Saved raw measurements to ${process.env.REFINE_RAM_OUT}.`);
  }
  finish(0);
} catch (error) {
  console.error(`RAM measurement failed: ${error && error.message ? error.message : error}`);
  try { if (!exitInfo) child.kill(); } catch { /* already gone */ }
  process.exit(1);
}
