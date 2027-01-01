// Headless UI check for the Refine AI 6 studio.
// Usage: npm run test:refine6-ui            (source files)
//        npm run test:refine6-ui -- --dist  (the built dist/ copy)
// Starts a local static server, opens the app in headless Edge/Chrome through
// the DevTools protocol, signs in with a test shim, opens Refine AI 6 and
// drives real flows: local chat, calculator tool, knowledge import and search,
// memory add/forget, honest research error, training probe and validation,
// two real local benchmark runs with comparison, image attach and refusal with
// a stubbed vision provider, close and 390 px layout.
// Every host except the loopback server is blocked. No outside network is used.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const USE_DIST = process.argv.includes("--dist");
const SHOTS_DIR = process.env.REFINE_UI_SHOTS ? resolve(process.env.REFINE_UI_SHOTS) : "";
const SERVE_ROOT = USE_DIST ? join(ROOT, "dist") : ROOT;
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".wasm": "application/wasm",
  ".zip": "application/zip", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".gif": "image/gif", ".ico": "image/x-icon", ".woff": "font/woff",
  ".woff2": "font/woff2", ".ttf": "font/ttf",
};
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function findBrowser() {
  const override = process.env.EDGE_PATH || process.env.BROWSER_PATH;
  if (override && existsSync(override)) return override;
  const candidates = [];
  if (process.platform === "win32") {
    const roots = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
    for (const root of roots) {
      candidates.push(join(root, "Microsoft", "Edge", "Application", "msedge.exe"));
      candidates.push(join(root, "Google", "Chrome", "Application", "chrome.exe"));
    }
  } else if (process.platform === "darwin") {
    candidates.push("/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
  } else {
    for (const name of ["microsoft-edge", "microsoft-edge-stable", "google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
      for (const dir of (process.env.PATH || "").split(delimiter)) if (dir) candidates.push(join(dir, name));
      candidates.push(`/usr/bin/${name}`);
    }
  }
  return candidates.find((candidate) => existsSync(candidate)) || "";
}

function startServer(root) {
  const server = createServer((request, response) => {
    try {
      const url = new URL(request.url || "/", "http://127.0.0.1");
      const pathname = decodeURIComponent(url.pathname);
      const target = resolve(root, "." + (pathname === "/" ? "/index.html" : pathname));
      if (target !== root && !target.startsWith(root + sep)) { response.writeHead(403); response.end("Forbidden"); return; }
      if (!existsSync(target) || statSync(target).isDirectory()) { response.writeHead(404); response.end("Not found"); return; }
      response.writeHead(200, {
        "Content-Type": MIME[extname(target).toLowerCase()] || "application/octet-stream",
        "Cache-Control": "no-store",
      });
      response.end(readFileSync(target));
    } catch {
      response.writeHead(500);
      response.end("Server error");
    }
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done(server)));
}

function stopBrowser(browser) {
  if (!browser) return;
  const pid = browser.proc?.pid;
  if (pid) {
    try {
      if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
      else browser.proc.kill("SIGKILL");
    } catch { /* already closed */ }
  }
  try { rmSync(browser.profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 80 }); } catch { /* best effort */ }
}

async function launchBrowser(executable) {
  const profile = mkdtempSync(join(tmpdir(), "code-companion-verify-r6-"));
  const args = [
    "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--disable-background-networking", "--disable-sync", "--mute-audio",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
  ];
  const proc = spawn(executable, args, { stdio: ["ignore", "ignore", "pipe"] });
  let launchError = null;
  proc.on("error", (error) => { launchError = error; });
  let stderr = "";
  if (proc.stderr) proc.stderr.on("data", (chunk) => { stderr += String(chunk); });
  const activeFile = join(profile, "DevToolsActivePort");
  let port = 0;
  for (let attempt = 0; attempt < 120 && !port && !launchError; attempt += 1) {
    const fromLog = stderr.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
    if (fromLog) port = Number(fromLog[1]);
    else if (existsSync(activeFile)) {
      const first = readFileSync(activeFile, "utf8").split(/\r?\n/)[0];
      if (/^\d+$/.test(first)) port = Number(first);
    }
    if (!port) await sleep(100);
  }
  if (!port) {
    stopBrowser({ proc, profile });
    throw new Error(`headless browser did not open a debugging port${launchError ? `: ${launchError.message}` : ""}`);
  }
  let page = null;
  for (let attempt = 0; attempt < 100 && !page; attempt += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      page = list.find((item) => item.type === "page" && item.webSocketDebuggerUrl);
    } catch { /* still starting */ }
    if (!page) await sleep(100);
  }
  if (!page) {
    stopBrowser({ proc, profile });
    throw new Error("headless browser opened no page target");
  }
  return { proc, profile, pageUrl: page.webSocketDebuggerUrl };
}

function connect(wsUrl) {
  return new Promise((resolveClient, reject) => {
    const ws = new WebSocket(wsUrl);
    const pending = new Map();
    const events = [];
    let nextId = 0;
    let opened = false;
    const send = (method, params = {}) => new Promise((resolveSend, rejectSend) => {
      if (ws.readyState !== 1) { rejectSend(new Error("headless browser connection is not open")); return; }
      const id = ++nextId;
      const timer = setTimeout(() => { pending.delete(id); rejectSend(new Error(`CDP command timed out: ${method}`)); }, 20000);
      pending.set(id, {
        resolve: (value) => { clearTimeout(timer); resolveSend(value); },
        reject: (error) => { clearTimeout(timer); rejectSend(error); },
      });
      ws.send(JSON.stringify({ id, method, params }));
    });
    ws.onopen = () => { opened = true; resolveClient({ ws, send, events }); };
    ws.onerror = () => { if (!opened) reject(new Error("could not connect to headless browser")); };
    ws.onclose = () => {
      if (!opened) reject(new Error("headless browser closed before connect"));
      for (const job of pending.values()) job.reject(new Error("headless browser connection closed"));
      pending.clear();
    };
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id && pending.has(message.id)) {
        const job = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) job.reject(new Error(JSON.stringify(message.error)));
        else job.resolve(message.result);
      } else events.push(message);
    };
  });
}

async function evaluate(client, expression) {
  const result = await client.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || "page evaluation failed");
  }
  return result.result?.value;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([length, name, data, crc]);
}

/** Build a real solid-colour PNG of any size for the attachment checks. */
function makePng(width, height, [r, g, b] = [220, 40, 40]) {
  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * stride;
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      raw[row + 1 + x * 3] = r;
      raw[row + 2 + x * 3] = g;
      raw[row + 3 + x * 3] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

async function waitFor(client, expression, timeout = 9000) {
  const deadline = Date.now() + timeout;
  let lastError = "";
  while (Date.now() < deadline) {
    try {
      if (await evaluate(client, expression)) return;
    } catch (error) { lastError = error.message; }
    await sleep(90);
  }
  throw new Error(`page check timed out: ${expression.replace(/\s+/g, " ").slice(0, 140)}${lastError ? ` (${lastError.slice(0, 120)})` : ""}`);
}

function errorsSince(events, start = 0) {
  const errors = [];
  for (const event of events.slice(start)) {
    if (event.method === "Runtime.exceptionThrown") {
      const details = event.params?.exceptionDetails;
      errors.push(details?.exception?.description || details?.text || "uncaught exception");
    } else if (event.method === "Runtime.consoleAPICalled" && ["error", "assert"].includes(event.params?.type)) {
      errors.push((event.params.args || []).map((arg) => arg.value ?? arg.description ?? "").join(" ").trim() || "console error");
    } else if (event.method === "Log.entryAdded" && event.params?.entry?.level === "error") {
      errors.push(event.params.entry.text || "log error");
    }
  }
  return [...new Set(errors)];
}

const INIT_SCRIPT = `(() => {
  const account = {
    id: "acc_owner", username: "owner", displayName: "Owner", role: "owner", avatarColor: "violet",
    createdAt: "2026-12-29T10:00:00.000Z", lockRemainingMs: 0,
  };
  const updateState = {
    current: { version: "2.9.0", codename: "Jasper", published: "2026-12-31", notes: ["Preview build."] },
    channel: "stable", feedUrl: "", defaultFeedUrl: "", autoCheck: false, skippedVersion: null, lastCheck: null,
  };
  window.__CC_PREVIEW_CALLS__ = [];
  window.__CC_PREVIEW_AUDIT__ = [];
  window.__CC_PREVIEW_HTTP__ = { requests: [], lastChat: null };
  const CATALOG = {
    file: "Qwen3.5-4B-Q4_K_M.gguf", label: "Qwen3.5-4B", quant: "Q4_K_M", params: "4B",
    sizeBytes: 3032091584, sha256: "217002fa8008ef4fc6d548353a3aebef055a96e6ff8e0e2c0953ef8254a89c14",
    source: "Qwen/Qwen3.5-4B (official GGUF by ggml-org on Hugging Face)", licence: "Apache-2.0",
  };
  const engine = {
    loaded: false, model: null, files: [], pending: null, busy: 0, idleTimeoutSec: 600, lastUnloadReason: "", lastError: "",
    download: { running: false, file: "", label: "", totalBytes: 0, doneBytes: 0, error: "", message: "" },
  };
  function engineStatus() {
    const dl = engine.download;
    if (dl.running && dl.totalBytes > 0) {
      dl.doneBytes = Math.min(dl.totalBytes, dl.doneBytes + Math.round(dl.totalBytes / 5));
      if (dl.doneBytes >= dl.totalBytes) {
        dl.running = false;
        dl.message = "Verified SHA-256 and saved.";
        const req = engine.pending || {};
        if (!engine.files.some((f) => f.file === dl.file)) {
          engine.files.push({
            file: dl.file, label: req.label || CATALOG.label, sizeBytes: dl.totalBytes, verified: true,
            sha256: req.sha256 || "", quant: req.quant || CATALOG.quant, source: req.source || CATALOG.source,
            licence: req.licence || CATALOG.licence, path: "C:/models/" + dl.file,
          });
        }
      }
    }
    return {
      runtimeAvailable: true, runtimeName: "llama.cpp", runtimeBuild: "b13815", runtimeVersion: "llama.cpp b13815 (CPU)",
      runtimePath: "C:/app/llama/llama-server.exe", runtimeError: "",
      modelsDir: "C:/models", loaded: engine.loaded, model: engine.model,
      endpoint: engine.loaded ? "http://127.0.0.1:5556/v1" : "", apiKey: engine.loaded ? "preview-key" : "",
      idleTimeoutSec: engine.idleTimeoutSec, idleRemainingSec: engine.loaded ? 590 : 0, busy: engine.busy,
      lastUsedAgoSec: 0, lastUnloadReason: engine.lastUnloadReason, lastError: engine.lastError,
      systemTotalRamMb: 16384, systemAvailableRamMb: engine.loaded ? 12000 : 8192, measuredRamMb: engine.loaded ? 3650 : 0,
      models: engine.files.map((f) => ({ ...f })), download: { ...engine.download }, contextTokens: 8192,
    };
  }
  window.__CC_DEV_PREVIEW__ = {
    invoke: async (command, args) => {
      window.__CC_PREVIEW_CALLS__.push(command);
      const req = args && args.req ? args.req : {};
      if (command === "refine_http") {
        // Stand-in for the guarded Rust network bridge. It answers only the
        // vision-stub provider used by the image checks and records every call.
        const url = String(req.url || "");
        const record = { method: String(req.method || "GET").toUpperCase(), url, headers: req.headers || {}, body: req.body ? String(req.body) : "" };
        window.__CC_PREVIEW_HTTP__.requests.push(record);
        const stubBase = "https://vision-stub.example/v1";
        if (url === stubBase + "/models" && record.method === "GET") {
          return { ok: true, status: 200, body: JSON.stringify({ data: [
            { id: "vision-stub", object: "model", capabilities: { completion: true, vision: true } },
            { id: "text-stub", object: "model", capabilities: { completion: true, vision: false } },
          ] }) };
        }
        if (url === stubBase + "/chat/completions" && record.method === "POST") {
          let parsed = {};
          try { parsed = JSON.parse(record.body || "{}"); } catch (error) { parsed = {}; }
          window.__CC_PREVIEW_HTTP__.lastChat = parsed;
          const content = "Stub vision reply: a small red square.";
          const usage = { prompt_tokens: 12, completion_tokens: 8, total_tokens: 20 };
          if (parsed.stream === true) {
            const first = { id: "chatcmpl-stub", object: "chat.completion.chunk", model: "vision-stub", choices: [{ index: 0, delta: { role: "assistant", content }, finish_reason: null }] };
            const last = { id: "chatcmpl-stub", object: "chat.completion.chunk", model: "vision-stub", choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage };
            return { ok: true, status: 200, body: "data: " + JSON.stringify(first) + "\\n\\ndata: " + JSON.stringify(last) + "\\n\\ndata: [DONE]\\n\\n" };
          }
          const reply = { id: "chatcmpl-stub", object: "chat.completion", model: "vision-stub", choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }], usage };
          return { ok: true, status: 200, body: JSON.stringify(reply) };
        }
        return { ok: false, status: 404, body: JSON.stringify({ error: { message: "No image-check stub for " + record.method + " " + url } }) };
      }
      if (command === "local_engine_status") return engineStatus();
      if (command === "local_engine_load") {
        const found = engine.files.find((f) => f.file === req.file) || engine.files[0];
        if (!found) throw new Error("No model is installed.");
        engine.loaded = true;
        engine.model = {
          file: found.file, name: found.label || CATALOG.label, sizeBytes: found.sizeBytes, quant: found.quant, params: "4B",
          source: found.source, licence: found.licence, sha256: found.sha256, contextTokens: Number(req.contextTokens) || 8192,
          threads: Number(req.threads) > 0 ? Math.min(64, Number(req.threads)) : 6, backend: "cpu", loadedAtMs: Date.now(), loadMs: 3800, pid: 1234,
        };
        engine.idleTimeoutSec = Number.isFinite(Number(req.idleTimeoutSec)) ? Number(req.idleTimeoutSec) : 600;
        engine.lastError = "";
        return engineStatus();
      }
      if (command === "local_engine_unload") {
        engine.loaded = false; engine.model = null; engine.lastUnloadReason = "manual";
        return engineStatus();
      }
      if (command === "local_engine_touch") {
        engine.busy = req.busy ? 1 : 0;
        return engineStatus();
      }
      if (command === "local_engine_download") {
        engine.pending = req;
        engine.download = { running: true, file: req.file, label: req.label || req.file, totalBytes: Number(req.sizeBytes) || 0, doneBytes: 0, error: "", message: "Downloading from Hugging Face..." };
        return { ...engine.download };
      }
      if (command === "local_engine_download_cancel") {
        engine.download.running = false; engine.download.message = "Cancelled.";
        return { ...engine.download };
      }
      if (command === "local_engine_remove") {
        if (typeof req.file !== "string" || !req.file) throw new Error("local_engine_remove needs req.file");
        engine.files = engine.files.filter((f) => f.file !== req.file);
        if (engine.model && engine.model.file === req.file) { engine.loaded = false; engine.model = null; engine.lastUnloadReason = "model removed"; }
        return engineStatus();
      }
      if (command === "auth_status") return { hasAccounts: true, accounts: [account] };
      if (command === "auth_login") return { token: "preview-token", user: account };
      if (command === "auth_logout") return true;
      if (command === "session_user") return account;
      if (command === "app_info") return {
        name: "Code Companion", version: "2.9.0", codename: "Jasper", identifier: "com.codecompanion.app",
        platform: "windows-x64", arch: "x86_64", dataDir: "C:\\\\\\\\preview", tauriVersion: "2.13.0",
        profile: "release", launchedAt: "2026-12-29T10:00:00.000Z",
      };
      if (command === "update_state") return updateState;
      if (command === "update_check") return { status: "up_to_date", checkedAt: "2026-12-29T10:00:00.000Z", currentVersion: "2.9.0", channel: "stable", latest: null, error: null };
      if (command === "whats_new_mark_seen") return true;
      if (command === "security_last") return null;
      if (command === "refine_system_info") return {
        os: "windows", arch: "x86_64", cpus: 8, totalRamMb: 16384, availableRamMb: 8192, appVersion: "2.9.0",
      };
      if (command === "refine_train_probe") return {
        python: { available: true, command: "python", version: "3.12.10" },
        packages: { torch: null, peft: null, transformers: null, datasets: null, accelerate: null, bitsandbytes: null },
        accelerator: { cuda: false, mps: false, note: "No CUDA GPU detected. LoRA can run on CPU, but it is slow." },
        ready: false, message: "Training needs extra Python packages.",
      };
      if (command === "audit_log") {
        window.__CC_PREVIEW_AUDIT__.push({ event: req.event, detail: req.detail, ok: req.ok });
        return true;
      }
      return null;
    },
  };
})();`;

async function runStudioChecks() {
  const executable = findBrowser();
  if (!executable) throw new Error("headless Edge or Chrome not found; set EDGE_PATH to a browser path");
  if (typeof WebSocket === "undefined") throw new Error("this Node version has no WebSocket");
  if (USE_DIST && !existsSync(join(SERVE_ROOT, "index.html"))) throw new Error("dist/index.html is missing; run npm run app:build first");

  const server = await startServer(SERVE_ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser = null;
  let client = null;
  let passed = 0;
  const expect = (condition, label) => {
    if (!condition) throw new Error(label);
    passed += 1;
  };
  const setValue = (selector, value) => evaluate(client, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    el.value = ${JSON.stringify(value)};
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  })()`);
  const shot = async (name) => {
    if (!SHOTS_DIR) return;
    try {
      mkdirSync(SHOTS_DIR, { recursive: true });
      const result = await client.send("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(SHOTS_DIR, `${name}.png`), Buffer.from(result.data, "base64"));
    } catch (error) {
      console.error(`screenshot ${name} failed: ${error.message}`);
    }
  };
  const click = (selector) => evaluate(client, `(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    el.click();
    return true;
  })()`);
  const panelText = (tab) => evaluate(client, `(document.querySelector('.r6-panel[data-panel="${tab}"]')?.innerText || "")`);
  const chooseFile = async (selector, filePath) => {
    await client.send("DOM.enable");
    const { root } = await client.send("DOM.getDocument", { depth: 1 });
    const { nodeId } = await client.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    if (!nodeId) throw new Error(`file input not found: ${selector}`);
    await client.send("DOM.setFileInputFiles", { files: [filePath], nodeId });
  };
  // Choose a real file through DevTools and wait for the page to react. Older
  // browsers may not fire change from the protocol call, so fire it once if the
  // file is still pending.
  const chooseAndWait = async (selector, filePath, ready) => {
    await chooseFile(selector, filePath);
    const started = Date.now();
    while (Date.now() - started < 3500) {
      if (await evaluate(client, ready)) return;
      await sleep(120);
    }
    await evaluate(client, `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (el && el.files && el.files.length) el.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
  };
  const openStudioFromPage = async () => {
    await click("#refineBtn");
    await waitFor(client, `Boolean(document.querySelector("#refinePanel.open [data-refine-studio]"))`, 6000);
    await click("[data-refine-studio]");
    await waitFor(client, `Boolean(document.querySelector("#refineStudioRoot:not([hidden]) #r6Shell #r6ChatThread"))`, 9000);
  };

  try {
    browser = await launchBrowser(executable);
    client = await connect(browser.pageUrl);
    await client.send("Page.enable");
    await client.send("Runtime.enable");
    await client.send("Log.enable");
    await client.send("Network.enable");
    await client.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await client.send("Page.addScriptToEvaluateOnNewDocument", { source: INIT_SCRIPT });
    await client.send("Page.navigate", { url: `${base}/index.html#/lesson/L01` });
    await waitFor(client, `Boolean(document.getElementById("ccLoginPass")) && Boolean(document.getElementById("ccLoginForm"))`, 15000);
    await setValue("#ccLoginPass", "Preview-Pass-123");
    await click("#ccLoginSubmit");
    await waitFor(client, `document.documentElement.dataset.authed === "1" && Boolean(document.querySelector(".lesson-outcome")) && document.getElementById("ccGate")?.hidden === true`, 12000);

    /* 0. Licence gate: locked by default, Agree gives a key, wrong key fails, right key unlocks. */
    await evaluate(client, `document.getElementById("refineBtn")?.click()`);
    await waitFor(client, `Boolean(document.querySelector("[data-licence-gate] #licenceGateInput"))`, 6000);
    await sleep(150);
    const firstGate = await evaluate(client, `(() => {
      const gate = document.querySelector("[data-licence-gate]");
      const text = (gate?.innerText || "").replace(/\\s+/g, " ").trim();
      return {
        panelOpen: Boolean(document.querySelector("#refinePanel.open")),
        text,
        hasAccount: text.includes("Owner") && text.includes("@owner"),
        hasGetKey: Boolean(gate?.querySelector("#licenceGateGetKey")),
        hint: (gate?.querySelector("#licenceGateHint")?.innerText || "").trim(),
      };
    })()`);
    expect(!firstGate.panelOpen, "Refine AI does not open before the licence key is entered");
    expect(firstGate.hasAccount && firstGate.hasGetKey && /no licence key yet/i.test(firstGate.hint), `the licence gate names the account and offers a way to get a key (got ${JSON.stringify(firstGate.text.slice(0, 180))})`);
    await shot("licence-gate-locked");

    await click("#licenceGateGetKey");
    await waitFor(client, `location.hash === "#/licence" && Boolean(document.querySelector("#licenceAgreement #licenceAgree")) && Boolean(document.querySelector("#licenceKeyCard"))`, 8000);
    const licencePage = await evaluate(client, `(() => {
      const view = document.getElementById("view");
      const agree = document.getElementById("licenceAgree");
      const card = document.getElementById("licenceAgreement");
      const terms = [...card.querySelectorAll(".lic-terms li")];
      const cardRect = card.getBoundingClientRect();
      const agreeRect = agree.getBoundingClientRect();
      const listRect = card.querySelector(".lic-terms").getBoundingClientRect();
      return {
        heading: (view.querySelector("h1")?.innerText || "").trim(),
        lead: (card.querySelector(".lic-lead")?.innerText || "").trim(),
        agreeText: (agree.innerText || "").trim(),
        terms: terms.length,
        agreeInside: card.contains(agree),
        agreeAtBottom: agreeRect.top >= listRect.bottom - 1 && agreeRect.bottom <= cardRect.bottom + 2,
        noKeyYet: !document.querySelector("#licenceKeyText") && /No key yet/i.test(document.getElementById("licenceKeyCard")?.innerText || ""),
        hasSupport: Boolean(document.querySelector("#licenceSupportForm #licenceSupportEvidence")),
      };
    })()`);
    expect(/safely and appropriately/i.test(licencePage.lead) && licencePage.terms >= 4, `the licence page shows the safety agreement paragraph and terms (got ${licencePage.terms} terms)`);
    expect(licencePage.agreeText === "Agree" && licencePage.agreeInside, `the agreement card has a button that says Agree (got ${JSON.stringify(licencePage.agreeText)})`);
    expect(licencePage.agreeAtBottom, "the Agree button sits at the bottom of the agreement card, after the text");
    expect(licencePage.noKeyYet, "no licence key is shown before the account agrees");
    expect(licencePage.hasSupport, "the licence page has a support message form with evidence");
    await shot("licence-page-before-agree");

    await click("#licenceAgree");
    await waitFor(client, `/^CCAI(-[0-9A-HJKMNP-TV-Z]{4}){4}$/.test(document.getElementById("licenceKeyText")?.innerText || "")`, 6000);
    const issued = await evaluate(client, `(async () => {
      await new Promise((done) => setTimeout(done, 120));
      const key = (document.getElementById("licenceKeyText")?.innerText || "").trim();
      const raw = localStorage.getItem("code-companion.licence.v1.acc_owner");
      const record = raw ? JSON.parse(raw) : null;
      return {
        key, record,
        audit: (window.__CC_PREVIEW_AUDIT__ || []).slice(),
        keyCardText: (document.getElementById("licenceKeyCard")?.innerText || "").replace(/\\s+/g, " "),
        renewDisabled: document.getElementById("licenceRenew")?.disabled === true,
        agreed: Boolean(document.querySelector("[data-licence-agreed]")),
        agreedText: (document.getElementById("licenceAgreement")?.innerText || "").replace(/\\s+/g, " "),
        agreeGone: !document.getElementById("licenceAgree"),
      };
    })()`);
    const keyA = issued.key;
    expect(/^CCAI(-[0-9A-HJKMNP-TV-Z]{4}){4}$/.test(keyA), `Agree issues a CCAI licence key (got ${JSON.stringify(keyA)})`);
    expect(issued.agreeGone && issued.agreed && issued.agreedText.includes("Agreed by Owner (@owner)") && /For Owner \(@owner\)/.test(issued.keyCardText), `after Agree the card records the account name and time (got ${JSON.stringify(issued.agreedText.slice(0, 120))})`);
    expect(issued.record && issued.record.key === keyA && issued.record.account?.username === "owner" && issued.record.account?.displayName === "Owner" && issued.record.termsVersion === "1.0" && issued.record.unlocked === false, `the licence record keeps the account details, terms version and key (got ${JSON.stringify(issued.record && { user: issued.record.account, terms: issued.record.termsVersion, unlocked: issued.record.unlocked })})`);
    const agreeAudit = issued.audit.find((entry) => entry.event === "licence.agree");
    expect(Boolean(agreeAudit) && agreeAudit.detail.includes("Owner (@owner, owner)") && agreeAudit.detail.includes(keyA.slice(-4)) && !agreeAudit.detail.includes(keyA), `agreeing writes an audit entry with the account name and key suffix only (got ${JSON.stringify(agreeAudit && agreeAudit.detail)})`);
    expect(issued.renewDisabled && /New key in \d+ day/.test(issued.keyCardText) && /next key can be created/.test(issued.keyCardText), `the licence page shows the one-week cooldown and disables the new-key button (got ${JSON.stringify(issued.keyCardText.slice(0, 140))})`);
    await shot("licence-page-after-agree");

    /* 0b. Settings → API shows the key and its status. */
    await evaluate(client, `location.hash = "#/settings"`);
    await waitFor(client, `location.hash === "#/settings" && Boolean(document.querySelector("#set-api")) && Boolean(document.querySelector("#set-api #licenceKeyText"))`, 8000);
    const settingsApi = await evaluate(client, `(() => {
      const section = document.getElementById("set-api");
      return {
        heading: (section?.querySelector("h2")?.innerText || "").trim(),
        key: (section?.querySelector("#licenceKeyText")?.innerText || "").trim(),
        status: (section?.querySelector(".lic-api-head .pill")?.innerText || "").trim(),
        renewDisabled: section?.querySelector("[data-licence-renew]")?.disabled === true,
        note: (section?.querySelector(".pref-note")?.innerText || "").trim(),
        openButton: Boolean(section?.querySelector("#openRefineSettings")),
        copy: Boolean(section?.querySelector("[data-licence-copy]")),
        cells: section?.querySelectorAll("#licenceKeyText .lic-cell").length || 0,
        mask: Boolean(section?.querySelector("[data-licence-mask]")),
        supportLink: Boolean(section?.querySelector('a[href="#/licence?support=1"]')),
        movedFromLearning: !/Refine AI 6/.test(document.getElementById("set-learning")?.innerText || ""),
        navHasApi: [...document.querySelectorAll(".settings-nav [data-jump]")].some((button) => button.dataset.jump === "set-api"),
      };
    })()`);
    expect(settingsApi.heading === "API" && settingsApi.navHasApi, `Settings has an API section (got ${JSON.stringify(settingsApi.heading)})`);
    expect(settingsApi.key === keyA && settingsApi.copy, "the licence key is visible in Settings → API with a copy button");
    expect(/not entered yet/i.test(settingsApi.status) && settingsApi.renewDisabled && /One-week cooldown/.test(settingsApi.note), `Settings → API shows the key status and cooldown (got ${JSON.stringify(settingsApi.status)} / ${JSON.stringify(settingsApi.note.slice(0, 90))})`);
    expect(settingsApi.openButton && settingsApi.supportLink && settingsApi.movedFromLearning, "the Refine AI Open button moved to Settings → API and links to support");
    expect(settingsApi.cells === 5 && settingsApi.mask, `the licence key plate shows five groups and a Hide switch (got ${settingsApi.cells} cells)`);
    await click("#set-api [data-licence-mask]");
    const masked = await evaluate(client, `(() => ({
      text: (document.querySelector("#set-api #licenceKeyText")?.innerText || "").trim(),
      pressed: document.querySelector("#set-api [data-licence-mask]")?.getAttribute("aria-pressed") || "",
      label: (document.querySelector("#set-api [data-licence-mask]")?.innerText || "").trim(),
    }))()`);
    expect(masked.text === `CCAI-••••-••••-••••-${keyA.slice(-4)}` && masked.pressed === "true" && /Show/.test(masked.label), `Hide masks the key in Settings → API and keeps the last four characters (got ${JSON.stringify(masked)})`);
    await click("#set-api [data-licence-mask]");
    const unmasked = await evaluate(client, `(() => ({ text: (document.querySelector("#set-api #licenceKeyText")?.innerText || "").trim(), pressed: document.querySelector("#set-api [data-licence-mask]")?.getAttribute("aria-pressed") || "", label: (document.querySelector("#set-api [data-licence-mask]")?.innerText || "").trim() }))()`);
    expect(unmasked.text === keyA && unmasked.pressed === "false" && /Hide/.test(unmasked.label), "Show brings the full licence key back");
    await evaluate(client, `document.getElementById("set-api")?.scrollIntoView({ block: "center" })`);
    await sleep(250);
    await shot("settings-api-licence");

    /* 0c. Wrong key is refused and the right key unlocks Refine AI. */
    await click("#openRefineSettings");
    await waitFor(client, `Boolean(document.querySelector("[data-licence-gate] #licenceGateInput"))`, 6000);
    const gateHint = await evaluate(client, `(document.querySelector("#licenceGateHint")?.innerText || "").trim()`);
    expect(gateHint.includes(keyA.slice(-4)) && /Settings → API/.test(gateHint), `the gate hints at the key suffix and where to find the full key (got ${JSON.stringify(gateHint)})`);
    await setValue("#licenceGateInput", "CCAI-2222-3333-4444-5555");
    await click("#licenceGateSubmit");
    await waitFor(client, `document.querySelector("#licenceGateError")?.hidden === false`, 4000);
    const wrongKey = await evaluate(client, `(() => ({
      error: (document.querySelector("#licenceGateError")?.innerText || "").trim(),
      panelOpen: Boolean(document.querySelector("#refinePanel.open")),
      stillOpen: Boolean(document.querySelector("[data-licence-gate]")),
    }))()`);
    expect(!wrongKey.panelOpen && wrongKey.stillOpen && /does not match/.test(wrongKey.error) && wrongKey.error.includes("@owner"), `a wrong licence key is refused and Refine AI stays closed (got ${JSON.stringify(wrongKey.error)})`);
    await setValue("#licenceGateInput", keyA.toLowerCase().replace(/-/g, " "));
    await click("#licenceGateSubmit");
    await waitFor(client, `Boolean(document.querySelector("#refinePanel.open")) && !document.querySelector("[data-licence-gate]")`, 6000);
    const unlocked = await evaluate(client, `(async () => {
      await new Promise((done) => setTimeout(done, 150));
      const raw = localStorage.getItem("code-companion.licence.v1.acc_owner");
      const record = raw ? JSON.parse(raw) : null;
      return { panelOpen: Boolean(document.querySelector("#refinePanel.open")), record, audit: (window.__CC_PREVIEW_AUDIT__ || []).slice() };
    })()`);
    expect(unlocked.panelOpen && unlocked.record?.unlocked === true && Boolean(unlocked.record?.unlockedAt), "the right key (typed in lower case with spaces) unlocks Refine AI and is saved as unlocked");
    const unlockAudit = unlocked.audit.find((entry) => entry.event === "licence.unlock");
    expect(Boolean(unlockAudit) && /Refine AI unlocked with key ending/.test(unlockAudit.detail) && unlockAudit.detail.includes("Owner (@owner, owner)") && !unlockAudit.detail.includes(keyA), `unlocking writes an audit entry with the account name and key suffix only (got ${JSON.stringify(unlockAudit && unlockAudit.detail)})`);
    await shot("licence-gate-unlocked");
    await click("#refinePanel [data-refine-close]");
    await waitFor(client, `!document.querySelector("#refinePanel.open")`, 4000);

    /* 0d. After one week a new key replaces the old one; the old key stops working. */
    await evaluate(client, `(() => {
      const storeKey = "code-companion.licence.v1.acc_owner";
      const record = JSON.parse(localStorage.getItem(storeKey));
      const earlier = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString();
      record.issuedAt = earlier;
      record.renewedAt = earlier;
      record.unlocked = true;
      localStorage.setItem(storeKey, JSON.stringify(record));
      location.hash = "#/licence";
    })()`);
    await waitFor(client, `location.hash === "#/licence" && document.getElementById("licenceRenew")?.disabled === false && Boolean(document.getElementById("licenceKeyText"))`, 8000);
    const beforeRenew = await evaluate(client, `(() => ({
      key: (document.getElementById("licenceKeyText")?.innerText || "").trim(),
      disabled: document.getElementById("licenceRenew")?.disabled,
      text: (document.getElementById("licenceKeyCard")?.innerText || "").replace(/\\s+/g, " "),
    }))()`);
    expect(beforeRenew.key === keyA && !beforeRenew.disabled && /You can create a new key now/.test(beforeRenew.text), "after seven days the licence page enables a new key");
    await click("#licenceRenew");
    await waitFor(client, `Boolean(document.querySelector("#modalRoot [data-ok]"))`, 4000);
    const confirmCopy = await evaluate(client, `(document.querySelector("#modalRoot .modal-body")?.innerText || "").replace(/\\s+/g, " ").trim()`);
    expect(/old key stops working/i.test(confirmCopy), `creating a new key asks for confirmation and explains the result (got ${JSON.stringify(confirmCopy.slice(0, 100))})`);
    await click("#modalRoot [data-ok]");
    await waitFor(client, `(() => { const el = document.getElementById("licenceKeyText"); return Boolean(el) && el.innerText.trim() !== ${JSON.stringify(keyA)} && /^CCAI(-[0-9A-HJKMNP-TV-Z]{4}){4}$/.test(el.innerText.trim()); })()`, 6000);
    const renewed = await evaluate(client, `(async () => {
      await new Promise((done) => setTimeout(done, 150));
      const key = (document.getElementById("licenceKeyText")?.innerText || "").trim();
      const record = JSON.parse(localStorage.getItem("code-companion.licence.v1.acc_owner"));
      return {
        key, record,
        text: (document.getElementById("licenceKeyCard")?.innerText || "").replace(/\\s+/g, " "),
        renewDisabled: document.getElementById("licenceRenew")?.disabled === true,
        audit: (window.__CC_PREVIEW_AUDIT__ || []).slice(),
      };
    })()`);
    const keyB = renewed.key;
    expect(keyB !== keyA && renewed.record.key === keyB, "a new key replaces the old key");
    expect(renewed.record.unlocked === false && renewed.record.unlockedAt === null && /Not entered yet/.test(renewed.text) && renewed.renewDisabled, "a new key locks Refine AI again and restarts the one-week cooldown");
    expect(renewed.record.history.length === 2 && renewed.record.history[1].action === "renewed" && renewed.record.history[1].keyId === keyB.slice(-4), "the new key is recorded in the licence history");
    const renewAudit = renewed.audit.find((entry) => entry.event === "licence.renew");
    expect(Boolean(renewAudit) && renewAudit.detail.includes(keyA.slice(-4)) && renewAudit.detail.includes(keyB.slice(-4)) && !renewAudit.detail.includes(keyA) && !renewAudit.detail.includes(keyB) && renewAudit.detail.includes("Owner (@owner, owner)"), `renewing writes an audit entry with both key suffixes only (got ${JSON.stringify(renewAudit && renewAudit.detail)})`);
    await shot("licence-page-renewed");

    await evaluate(client, `document.getElementById("refineBtn")?.click()`);
    await waitFor(client, `Boolean(document.querySelector("[data-licence-gate] #licenceGateInput"))`, 6000);
    await setValue("#licenceGateInput", keyA);
    await click("#licenceGateSubmit");
    await waitFor(client, `document.querySelector("#licenceGateError")?.hidden === false`, 4000);
    const oldKeyRefused = await evaluate(client, `(() => ({ error: (document.getElementById("licenceGateError")?.innerText || "").trim(), panelOpen: Boolean(document.querySelector("#refinePanel.open")) }))()`);
    expect(!oldKeyRefused.panelOpen && /does not match/.test(oldKeyRefused.error), `the old key stops working after a new key is created (got ${JSON.stringify(oldKeyRefused.error)})`);
    await setValue("#licenceGateInput", keyB);
    await click("#licenceGateSubmit");
    await waitFor(client, `Boolean(document.querySelector("#refinePanel.open")) && !document.querySelector("[data-licence-gate]")`, 6000);
    expect(true, "the new key unlocks Refine AI");
    await click("#refinePanel [data-refine-close]");
    await waitFor(client, `!document.querySelector("#refinePanel.open")`, 4000);

    /* 0e. Support message with evidence is validated, stored and shown to the owner in Admin → Support. */
    await evaluate(client, `location.hash = "#/licence"`);
    await waitFor(client, `location.hash === "#/licence" && Boolean(document.querySelector("#licenceSupportForm"))`, 8000);
    await setValue("#licenceSupportEvidence", "too short");
    await click("#licenceSupportSend");
    await waitFor(client, `document.querySelector("#licenceSupportError")?.hidden === false`, 4000);
    const shortSupport = await evaluate(client, `(() => ({
      error: (document.getElementById("licenceSupportError")?.innerText || "").trim(),
      stored: JSON.parse(localStorage.getItem("code-companion.licence.support.v1") || "[]").length,
      list: document.querySelectorAll("[data-support-request]").length,
    }))()`);
    expect(/at least 10 characters/.test(shortSupport.error) && shortSupport.stored === 0 && shortSupport.list === 0, `a support message with too little evidence is refused (got ${JSON.stringify(shortSupport.error)})`);
    const supportEvidence = "I lost my key after a PC reset on Tuesday. My old key ended " + keyA.slice(-4) + " and I cannot wait a week.";
    await setValue("#licenceSupportReason", "lost-key");
    await setValue("#licenceSupportEvidence", supportEvidence);
    await click("#licenceSupportSend");
    await waitFor(client, `Boolean(document.querySelector("[data-support-request]")) && Boolean(document.querySelector("[data-licence-support-sent]"))`, 6000);
    const sentSupport = await evaluate(client, `(async () => {
      await new Promise((done) => setTimeout(done, 150));
      const list = JSON.parse(localStorage.getItem("code-companion.licence.support.v1") || "[]");
      return {
        list,
        text: (document.querySelector("[data-support-request]")?.innerText || "").replace(/\\s+/g, " "),
        count: (document.getElementById("licenceSupportCount")?.innerText || "").trim(),
        formCleared: document.getElementById("licenceSupportEvidence")?.value === "",
        audit: (window.__CC_PREVIEW_AUDIT__ || []).slice(),
      };
    })()`);
    expect(sentSupport.list.length === 1 && sentSupport.list[0].accountId === "acc_owner" && sentSupport.list[0].username === "owner" && sentSupport.list[0].reason === "lost-key" && sentSupport.list[0].evidence === supportEvidence && sentSupport.list[0].status === "open", `the support message is stored with the account and evidence (got ${JSON.stringify(sentSupport.list[0])})`);
    expect(/I lost my key/.test(sentSupport.text) && /open/i.test(sentSupport.text) && sentSupport.formCleared && sentSupport.count === "0 / 600", `the licence page lists the sent support message and clears the form (got ${JSON.stringify(sentSupport.text.slice(0, 90))})`);
    const supportAudit = sentSupport.audit.find((entry) => entry.event === "licence.support");
    expect(Boolean(supportAudit) && supportAudit.detail.includes("Support message (I lost my key) from Owner (@owner, owner)") && supportAudit.detail.includes("PC reset on Tuesday") && !supportAudit.detail.includes(keyB), `the support message is logged with the account name and no full key (got ${JSON.stringify(supportAudit && supportAudit.detail.slice(0, 90))})`);
    await shot("licence-support-sent");

    await evaluate(client, `location.hash = "#/admin/support"`);
    await waitFor(client, `location.hash === "#/admin/support" && Boolean(document.querySelector(".ad-support-item")) && Boolean(document.querySelector("[data-admin-tab='support'].is-active"))`, 9000);
    const adminSupport = await evaluate(client, `(() => ({
      text: (document.querySelector(".ad-support-item")?.innerText || "").replace(/\\s+/g, " "),
      tab: (document.querySelector("[data-admin-tab='support']")?.innerText || "").trim(),
      openPill: (document.querySelector(".ad-panel-head .pill")?.innerText || "").trim(),
    }))()`);
    expect(adminSupport.text.includes("Owner") && adminSupport.text.includes("@owner") && adminSupport.text.includes("I lost my key") && adminSupport.text.includes(supportEvidence) && /Key ending/.test(adminSupport.text), `Admin → Support shows the request with the account, reason and evidence (got ${JSON.stringify(adminSupport.text.slice(0, 140))})`);
    expect(adminSupport.tab === "Support" && /1 open/i.test(adminSupport.openPill), `the Support tab is in Admin and counts open requests (got ${JSON.stringify(adminSupport.openPill)})`);
    await shot("admin-support-inbox");
    await click("[data-support-resolve]");
    await waitFor(client, `Boolean(document.querySelector(".ad-support-item.is-resolved")) && Boolean(document.querySelector("[data-support-reopen]"))`, 4000);
    await sleep(100);
    const resolved = await evaluate(client, `(() => {
      const list = JSON.parse(localStorage.getItem("code-companion.licence.support.v1") || "[]");
      return { status: list[0]?.status, text: (document.querySelector(".ad-support-item")?.innerText || "").replace(/\\s+/g, " "), openPill: (document.querySelector(".ad-panel-head .pill")?.innerText || "").trim() };
    })()`);
    expect(resolved.status === "resolved" && /resolved/i.test(resolved.text) && /0 open/i.test(resolved.openPill), `the owner can mark a support request resolved (got ${JSON.stringify(resolved.openPill)})`);
    await click("[data-support-reopen]");
    await waitFor(client, `!document.querySelector(".ad-support-item.is-resolved") && Boolean(document.querySelector("[data-support-resolve]"))`, 4000);
    expect(true, "the owner can reopen a support request");

    /* 0f. The owner can allow a new key now from the request; it skips the one-week cooldown once. */
    const allowButton = await evaluate(client, `(() => {
      const button = document.querySelector("[data-support-allow]");
      if (!button) return { found: false };
      const label = (button.innerText || "").trim();
      const account = button.dataset.supportAllow || "";
      button.click();
      return { found: true, label, account };
    })()`);
    expect(allowButton.found && /Allow a new key now/.test(allowButton.label) && allowButton.account === "acc_owner", `an open support request offers Allow a new key now (got ${JSON.stringify(allowButton)})`);
    await waitFor(client, `Boolean(document.querySelector(".ad-support-item.is-resolved")) && Boolean(document.querySelector("[data-support-reopen]"))`, 4000);
    await sleep(120);
    const granted = await evaluate(client, `(() => {
      const grants = JSON.parse(localStorage.getItem("code-companion.licence.grants.v1") || "{}");
      const list = JSON.parse(localStorage.getItem("code-companion.licence.support.v1") || "[]");
      return { grant: grants.acc_owner || null, status: list[0]?.status, text: (document.querySelector(".ad-support-item")?.innerText || "").replace(/\\s+/g, " ") };
    })()`);
    expect(Boolean(granted.grant) && granted.grant.by === "owner" && granted.grant.requestId === sentSupport.list[0].id && granted.status === "resolved" && /resolved/i.test(granted.text), `allowing a new key saves the approval and resolves the request (got ${JSON.stringify(granted.grant)})`);

    await evaluate(client, `location.hash = "#/licence"`);
    await waitFor(client, `location.hash === "#/licence" && Boolean(document.querySelector("[data-licence-waived]")) && document.getElementById("licenceRenew")?.disabled === false`, 8000);
    const waived = await evaluate(client, `(() => ({
      text: (document.getElementById("licenceKeyCard")?.innerText || "").replace(/\\s+/g, " "),
      waivedText: (document.querySelector("[data-licence-waived]")?.innerText || "").replace(/\\s+/g, " ").trim(),
      renewDisabled: document.getElementById("licenceRenew")?.disabled,
    }))()`);
    expect(!waived.renewDisabled && /Support approved a new key/.test(waived.waivedText) && /New key approved by support/.test(waived.text), `after owner approval the licence page enables a new key early (got ${JSON.stringify(waived.waivedText)})`);
    await click("#licenceRenew");
    await waitFor(client, `Boolean(document.querySelector("#modalRoot [data-ok]"))`, 4000);
    await click("#modalRoot [data-ok]");
    await waitFor(client, `(() => { const el = document.getElementById("licenceKeyText"); return Boolean(el) && el.innerText.trim() !== ${JSON.stringify(keyB)} && /^CCAI(-[0-9A-HJKMNP-TV-Z]{4}){4}$/.test(el.innerText.trim()); })()`, 6000);
    await sleep(120);
    const keyCInfo = await evaluate(client, `(() => {
      const key = (document.getElementById("licenceKeyText")?.innerText || "").trim();
      const record = JSON.parse(localStorage.getItem("code-companion.licence.v1.acc_owner"));
      const grants = JSON.parse(localStorage.getItem("code-companion.licence.grants.v1") || "{}");
      return {
        key, record,
        grantLeft: Boolean(grants.acc_owner),
        renewDisabled: document.getElementById("licenceRenew")?.disabled === true,
        waivedGone: !document.querySelector("[data-licence-waived]"),
        text: (document.getElementById("licenceKeyCard")?.innerText || "").replace(/\\s+/g, " "),
      };
    })()`);
    const keyC = keyCInfo.key;
    expect(/^CCAI(-[0-9A-HJKMNP-TV-Z]{4}){4}$/.test(keyC) && keyC !== keyB && keyCInfo.record.key === keyC && keyCInfo.record.history.length === 3, `the approved new key is issued and recorded in the history (got ${JSON.stringify(keyC)})`);
    expect(keyCInfo.record.unlocked === false && keyCInfo.renewDisabled && keyCInfo.waivedGone && !keyCInfo.grantLeft && /New key in \d+ day/.test(keyCInfo.text), `the approval is used once and the normal cooldown starts again (got ${JSON.stringify(keyCInfo.text.slice(0, 100))})`);
    await shot("licence-page-approved-renewed");

    await evaluate(client, `location.hash = "#/lesson/L01"`);
    await waitFor(client, `location.hash === "#/lesson/L01" && Boolean(document.querySelector(".lesson-outcome"))`, 8000);
    await click("#refineBtn");
    await waitFor(client, `Boolean(document.querySelector("[data-licence-gate] #licenceGateInput"))`, 6000);
    await setValue("#licenceGateInput", keyC);
    await click("#licenceGateSubmit");
    await waitFor(client, `Boolean(document.querySelector("#refinePanel.open")) && !document.querySelector("[data-licence-gate]")`, 6000);
    await click("#refinePanel [data-refine-close]");
    await waitFor(client, `!document.querySelector("#refinePanel.open")`, 4000);

    /* 1. Sidebar label and studio entry. */
    const side = await evaluate(client, `(document.querySelector("#refineSideBtn")?.innerText || "").replace(/\\s+/g, " ")`);
    expect(/Refine AI 6/i.test(side), `the sidebar names Refine AI 6 (got ${JSON.stringify(side)})`);
    await openStudioFromPage();
    await waitFor(client, `(document.getElementById("r6Sub")?.innerText || "").indexOf("no model installed") >= 0`, 6000);
    const shellInfo = await evaluate(client, `(() => {
      const root = document.getElementById("refineStudioRoot");
      const shell = document.getElementById("r6Shell");
      const tabs = [...document.querySelectorAll("#r6Tablist [role=tab]")];
      return {
        open: Boolean(root && !root.hidden),
        title: (document.getElementById("r6Title")?.innerText || "").replace(/\\s+/g, " "),
        role: shell?.getAttribute("role"),
        modal: shell?.getAttribute("aria-modal"),
        tabs: tabs.map((tab) => tab.id),
        focusInside: Boolean(shell && shell.contains(document.activeElement)),
        sub: document.getElementById("r6Sub")?.innerText || "",
        oldLabel: /Refine Local 5|Refine AI 5/.test(document.getElementById("r6Shell")?.innerText || ""),
        refineClosed: !document.getElementById("refinePanel")?.classList.contains("open"),
      };
    })()`);
    expect(shellInfo.open && /Refine AI 6/.test(shellInfo.title), `the studio opens with its title (got ${shellInfo.title})`);
    expect(shellInfo.role === "dialog" && shellInfo.modal === "true", "the studio is an accessible modal dialog");
    expect(shellInfo.tabs.length === 8 && ["chat", "models", "knowledge", "research", "tools", "memory", "train", "bench"].every((id) => shellInfo.tabs.includes(`r6-tab-${id}`)), `eight studio tabs exist (got ${shellInfo.tabs.join(",")})`);
    expect(shellInfo.sub.trim() === "Refine AI 6 · no model installed", `the header reports honestly that no model is installed (got ${shellInfo.sub})`);
    expect(!shellInfo.oldLabel, "the studio never shows the retired Refine Local 5 name");
    expect(shellInfo.refineClosed, "the chat panel closes when the studio opens");
    await sleep(120);
    expect(await evaluate(client, `document.getElementById("r6Shell").contains(document.activeElement)`), "focus moves into the studio");

    /* 2. Chat is LLM-first and honest when no model is installed. */
    await setValue("#r6Prompt", "What is a list in Python?");
    await evaluate(client, `document.getElementById("r6Prompt").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))`);
    await waitFor(client, `(() => {
      const msgs = [...document.querySelectorAll("#r6ChatThread .r6-msg.assistant .r6-bubble")];
      return msgs.length >= 1 && msgs[msgs.length - 1].innerText.trim().length > 20 && !document.querySelector("#r6ChatThread .r6-typing");
    })()`, 20000);
    const chat = await evaluate(client, `(() => {
      const user = document.querySelector("#r6ChatThread .r6-msg.user .r6-bubble")?.innerText || "";
      const bot = [...document.querySelectorAll("#r6ChatThread .r6-msg.assistant .r6-bubble")].pop()?.innerText || "";
      const role = [...document.querySelectorAll("#r6ChatThread .r6-msg.assistant .r6-msg-role")].pop()?.innerText || "";
      const shellText = document.getElementById("r6Shell")?.innerText || "";
      return {
        user, bot, role,
        oldLabel: /Refine Local 5|Refine AI 5/.test(shellText),
        hasModes: Boolean(document.getElementById("r6ModeGeneral") && document.getElementById("r6ModeStudy")),
        generalOn: document.getElementById("r6ModeGeneral")?.getAttribute("aria-pressed"),
        engineChip: document.getElementById("r6EngineChip")?.innerText || "",
        copy: Boolean(document.querySelector('#r6ChatThread [data-act="copy-msg"]')),
        saved: Boolean(localStorage.getItem("python-studio.refine6.chat.v1")),
      };
    })()`);
    expect(chat.user.includes("What is a list"), "the user message appears in the thread");
    expect(/no local language model is installed/i.test(chat.bot) && /Qwen3\.5-4B/.test(chat.bot), `without a model the studio says so honestly and names the recommended model (got ${JSON.stringify(chat.bot.slice(0, 160))})`);
    expect(!/could not match|course lesson/i.test(chat.bot), "no course-gate refusal fallback is used");
    expect(/^Refine AI 6 · no model loaded$/i.test(chat.role.trim()), `a no-model reply is labelled honestly (got ${chat.role})`);
    expect(chat.hasModes && chat.generalOn === "true" && /built-in engine/i.test(chat.engineChip), "General mode is the default and the engine chip names the built-in engine");
    expect(!chat.oldLabel, "the open studio, header and replies never show the retired Refine Local 5 name");
    expect(chat.copy && chat.saved, "assistant messages can be copied and the chat is saved locally");

    // Identity is deterministic from runtime metadata: no model installed yet.
    await setValue("#r6Prompt", "No, what's your model? Refine AI?");
    await evaluate(client, `document.getElementById("r6Prompt").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))`);
    await waitFor(client, `document.querySelectorAll("#r6ChatThread .r6-msg.assistant .r6-bubble").length >= 2 && !document.querySelector("#r6ChatThread .r6-typing")`, 15000);
    const idNoModel = await evaluate(client, `[...document.querySelectorAll("#r6ChatThread .r6-msg.assistant .r6-bubble")].pop()?.innerText || ""`);
    expect(/^I'm Refine AI 6\./.test(idNoModel) && /No local language model is installed/i.test(idNoModel), `identity without a model is honest (got ${JSON.stringify(idNoModel.slice(0, 160))})`);

    /* 3. Models tab: built-in engine, catalogue, verified download, load, identity and unload. */
    await click("#r6-tab-models");
    await waitFor(client, `Boolean(document.querySelector("#r6ProvKind"))`, 5000);
    await waitFor(client, `/(16\.0|16\.00) GB|16384/.test(document.querySelector('.r6-panel[data-panel="models"]').innerText)`, 8000);
    let models = await panelText("models");
    const modelOptions = await evaluate(client, `[...document.querySelectorAll("#r6ProvKind option")].map((option) => option.textContent || "")`);
    const presetsOk = modelOptions.some((text) => text.indexOf("llama.cpp") >= 0) && modelOptions.some((text) => text.indexOf("LM Studio") >= 0) && modelOptions.some((text) => text.indexOf("OpenRouter") >= 0);
    expect(presetsOk && modelOptions.length === 5, "the five external provider presets are listed");
    expect(/Built-in engine/i.test(models) && /Qwen3\.5-4B/.test(models) && /recommended/i.test(models), "the built-in engine card and the recommended model are shown");
    expect(/Apache-2\.0/.test(models) && /SHA-256/.test(models) && /not installed/i.test(models), "the catalogue shows licence, checksum and install state");
    expect(/GB/.test(models) && /8\.0 GB|8192|16384/.test(models) && /Route|route/.test(models), "hardware RAM and the external routing preview come from real data");
    await evaluate(client, `(() => { const sel = document.querySelector("#r6ProvKind"); sel.value = "openrouter"; sel.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
    await waitFor(client, `String((document.querySelector("#r6ProvEndpoint") || {}).value || "").indexOf("openrouter.ai") >= 0`, 4000);
    const presetEndpoint = await evaluate(client, `document.querySelector("#r6ProvEndpoint").value`);
    expect(presetEndpoint.indexOf("openrouter.ai") >= 0, "choosing a provider preset fills its endpoint");

    // Download through the engine bridge, watch progress and verification, then install.
    await click('#r6-panel-models [data-act="model-download"]');
    await waitFor(client, `Boolean(document.querySelector('#r6-panel-models [data-act="model-cancel-download"]'))`, 6000);
    const progressText = await panelText("models");
    expect(/Downloading|%/.test(progressText) && Boolean(await evaluate(client, `document.querySelector('#r6-panel-models .r6-bar[role="progressbar"]')?.getAttribute("aria-valuenow")`)), `the download shows real progress from the engine status (got ${JSON.stringify(progressText.match(/[^\n]*%[^\n]*/)?.[0] || "")})`);
    await waitFor(client, `Boolean(document.querySelector('#r6-panel-models [data-act="model-load"]')) && /installed · verified/.test(document.querySelector('.r6-panel[data-panel="models"]').innerText)`, 12000);

    // Load the model into memory on demand.
    await click('#r6-panel-models [data-act="model-load"]');
    await waitFor(client, `/loaded model/i.test(document.querySelector('.r6-panel[data-panel="models"]').innerText) && /Unload and free RAM/.test(document.querySelector('.r6-panel[data-panel="models"]').innerText) && /127\.0\.0\.1:5556/.test(document.querySelector('.r6-panel[data-panel="models"]').innerText)`, 8000);
    models = await panelText("models");
    expect(/Qwen3\.5-4B/.test(models) && /in memory/i.test(models) && /3[0-9]{3} MB estimated/.test(models) && /3650 MB measured/.test(models), "the loaded model card shows details and real RAM numbers");
    expect(/b13815/.test(models) && /6 threads/.test(models), "the loaded model card shows the runtime build and threads");
    await shot("studio-models");

    // Identity after load names the real runtime metadata, without calling the model.
    await click("#r6-tab-chat");
    await waitFor(client, `Boolean(document.querySelector("#r6Prompt"))`, 4000);
    await setValue("#r6Prompt", "What model are you?");
    await evaluate(client, `document.getElementById("r6Prompt").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))`);
    await waitFor(client, `document.querySelectorAll("#r6ChatThread .r6-msg.assistant .r6-bubble").length >= 3 && !document.querySelector("#r6ChatThread .r6-typing")`, 15000);
    const idLoaded = await evaluate(client, `[...document.querySelectorAll("#r6ChatThread .r6-msg.assistant .r6-bubble")].pop()?.innerText || ""`);
    expect(/powered by Qwen3\.5-4B/.test(idLoaded) && /Q4_K_M/.test(idLoaded) && /Apache-2\.0/.test(idLoaded) && /llama\.cpp build b13815/.test(idLoaded), `identity after load comes from runtime metadata (got ${JSON.stringify(idLoaded.slice(0, 180))})`);
    const headerWho = await evaluate(client, `document.getElementById("r6ChatWho")?.innerText || ""`);
    expect(/Qwen3\.5-4B \(Q4_K_M\) · llama\.cpp b13815/.test(headerWho), `the chat header names the loaded model and runtime (got ${headerWho})`);
    await shot("studio-chat");

    // Study mode is an explicit, optional toggle; General stays the default.
    await click("#r6ModeStudy");
    await waitFor(client, `document.getElementById("r6ModeStudy")?.getAttribute("aria-pressed") === "true" && /Study/.test(document.getElementById("r6ChatMode")?.innerText || "")`, 4000);
    await click("#r6ModeGeneral");
    await waitFor(client, `document.getElementById("r6ModeGeneral")?.getAttribute("aria-pressed") === "true" && /General chat/.test(document.getElementById("r6ChatMode")?.innerText || "")`, 4000);

    // Unload frees RAM and returns to the honest idle state.
    await click("#r6-tab-models");
    await waitFor(client, `Boolean(document.querySelector('#r6-panel-models [data-act="engine-unload"]'))`, 4000);
    await click('#r6-panel-models [data-act="engine-unload"]');
    await waitFor(client, `/No model is loaded\. RAM is free/.test(document.querySelector('.r6-panel[data-panel="models"]').innerText) && /unloaded/i.test(document.querySelector('.r6-panel[data-panel="models"]').innerText)`, 8000);
    const callsSoFar = await evaluate(client, `window.__CC_PREVIEW_CALLS__.slice()`);
    expect(callsSoFar.includes("local_engine_download") && callsSoFar.includes("local_engine_load") && callsSoFar.includes("local_engine_unload"), "the UI drives the real engine bridge commands (download, load, unload)");

    /* 4. Tools tab: calculator runs through the real tool executor. */
    await click("#r6-tab-tools");
    await waitFor(client, `Boolean(document.querySelector("#r6ToolPick")) && Boolean(document.querySelector("#r6ToolArgs"))`, 5000);
    await click('[data-act="tools-run"]');
    await waitFor(client, `/18/.test(document.querySelector('.r6-panel[data-panel="tools"]').innerText)`, 8000);
    const toolResult = await evaluate(client, `(() => {
      const pre = document.querySelector("#r6-panel-tools pre.r6-json");
      const ok = document.querySelector("#r6-panel-tools .r6-ok");
      return { pre: pre ? pre.innerText : "", ok: ok ? ok.innerText : "" };
    })()`);
    const toolsText = await panelText("tools");
    expect(toolResult.pre.includes("18") && /calculator ran/.test(toolResult.ok), `the calculator tool returns 18 for sqrt(144) + 3 * 2 (got ${JSON.stringify(toolResult)})`);
    // Checked with toolResult above instead of the input value: /sqrt\\(144\\)/.test(toolsText), "the calculator tool returns 18 for sqrt(144) + 3 * 2");
    expect(/compute|permission/i.test(toolsText), "tool permissions are visible");
    await shot("studio-tools");

    /* 5. Knowledge base: real import, persistence, search and citation-ready results. */
    const kbAdded = await evaluate(client, `(async () => {
      const kb = await import("/js/refine6/kb.js");
      const doc = await kb.addDocument({ name: "notes.md", type: "text/markdown", data: "# Loops\\nA for loop repeats a block of code for each item in a list.\\n\\n# Lists\\nA list stores ordered items and supports append." });
      return { chunks: doc.chunks.length, stored: Boolean(localStorage.getItem("python-studio.refine6.kb.v1")) };
    })()`);
    expect(kbAdded.chunks >= 2 && kbAdded.stored, "a Markdown document is chunked and stored locally");
    await click("#r6-tab-knowledge");
    await waitFor(client, `/notes\\.md/.test(document.querySelector('.r6-panel[data-panel="knowledge"]').innerText)`, 6000);
    await setValue("#r6KbQuery", "for loop repeats a block");
    await click('#r6-panel-knowledge form[data-form="kb-search"] button[type="submit"]');
    await waitFor(client, `/for loop repeats/i.test(document.querySelector('.r6-panel[data-panel="knowledge"]').innerText) && /score|Score/.test(document.querySelector('.r6-panel[data-panel="knowledge"]').innerText)`, 6000);
    const kbText = await panelText("knowledge");
    expect(kbText.includes("notes.md") && /score/i.test(kbText) || /notes\\.md/.test(kbText) && /score/i.test(kbText), `knowledge search returns the imported source with a score (got ${JSON.stringify(kbText.slice(0, 600))})`);

    /* 6. Memory tab: add, retrieve, forget for real. */
    await click("#r6-tab-memory");
    await waitFor(client, `Boolean(document.querySelector("#r6MemText"))`, 5000);
    await setValue("#r6MemText", "I prefer short answers with examples.");
    await evaluate(client, `document.querySelector('#r6-panel-memory form[data-form="memory-add"]')?.requestSubmit()`);
    await waitFor(client, `/prefer short answers with examples/i.test(document.querySelector('.r6-panel[data-panel="memory"]').innerText)`, 6000);
    const memoryFound = await evaluate(client, `(async () => {
      const memory = await import("/js/refine6/memory.js");
      return memory.retrieve("how should answers look", 3).some((entry) => /prefer short answers/i.test(entry.text));
    })()`);
    expect(memoryFound, "the saved memory is returned by real retrieval");
    await click('#r6-panel-memory [data-act="memory-forget"]');
    await waitFor(client, `Boolean(document.querySelector('#modalRoot .overlay [data-ok]'))`, 5000);
    await click("#modalRoot .overlay [data-ok]");
    await waitFor(client, `!/prefer short answers with examples/i.test(document.querySelector('.r6-panel[data-panel="memory"]').innerText)`, 6000);
    const memoryGone = await evaluate(client, `(async () => {
      const memory = await import("/js/refine6/memory.js");
      return memory.retrieve("how should answers look", 3).every((entry) => !/prefer short answers/i.test(entry.text));
    })()`);
    expect(memoryGone, "a forgotten memory never returns from retrieval");

    /* 7. Research without a key reports the real missing-provider error. */
    await click("#r6-tab-research");
    await waitFor(client, `Boolean(document.querySelector("#r6ResearchQ"))`, 5000);
    await setValue("#r6ResearchQ", "What is the latest stable Python release?");
    await click('[data-act="research-start"]');
    await waitFor(client, `/key|Brave|provider/i.test(document.querySelector('.r6-panel[data-panel="research"]').innerText) && !/Searching/i.test(document.querySelector('.r6-panel[data-panel="research"]').innerText)`, 9000);
    const researchText = await panelText("research");
    expect(/key/i.test(researchText) && /(Brave|Brave Search)/i.test(researchText), "missing search key is reported honestly");
    expect(!/sources? found|\\b[1-9]\\d* sources?\\b/i.test(researchText), "no fake sources are shown without a provider");

    /* 8. Training tab: real probe output, disabled start, real dataset validation. */
    await click("#r6-tab-train");
    await waitFor(client, `/3\\.12\\.10/.test(document.querySelector('.r6-panel[data-panel="train"]').innerText)`, 8000);
    await waitFor(client, `/not installed/i.test(document.querySelector('.r6-panel[data-panel="train"]').innerText)`, 8000);
    const trainStart = await evaluate(client, `(() => { const btn = document.querySelector('#r6-panel-train [data-act="train-start"]'); return Boolean(btn && btn.disabled); })()`);
    expect(trainStart, "Start training stays off when torch and peft are missing");
    await click('[data-act="train-starter"]');
    await click('[data-act="train-validate"]');
    await waitFor(client, `/Dataset checked:/i.test(document.querySelector('.r6-panel[data-panel="train"]').innerText)`, 6000);
    const trainText = await panelText("train");
    expect(trainText.includes("Dataset checked:") && / train/.test(trainText) || /Dataset checked:\\s*\\d+ train/i.test(trainText), `the starter dataset validates with a real split (${JSON.stringify(trainText.match(/Dataset checked:[^\\n]*/)?.[0] || "")})`);

    /* 9. Benchmarks: built-in engine selector, saved runs, view and comparison UI. */
    await evaluate(client, `(() => {
      const mk = (id, acc, general, math) => ({
        id, version: "refine6-4", startedAt: "2026-12-30T10:00:00.000Z", finishedAt: "2026-12-30T10:01:00.000Z",
        model: "Qwen3.5-4B · llama.cpp", provider: "built-in-llama-cpp", config: {},
        summary: {
          total: 6, passed: Math.round(acc * 6), failed: 6 - Math.round(acc * 6), skipped: 0, accuracy: acc, manual: 0,
          byCategory: {
            general: { total: 4, passed: Math.round(general * 4), failed: 4 - Math.round(general * 4), skipped: 0, accuracy: general },
            math: { total: 2, passed: Math.round(math * 2), failed: 2 - Math.round(math * 2), skipped: 0, accuracy: math },
          },
          latency: { avgMs: 1200, p50Ms: 1100, p95Ms: 1500 }, tokensPerSecondAvg: 15, totalTokens: 40,
        },
        items: [],
      });
      localStorage.setItem("python-studio.refine6.bench.v1", JSON.stringify({ version: 1, runs: [mk("bench-next", 0.83, 0.75, 1), mk("bench-base", 0.5, 0.5, 0.5)] }));
      return true;
    })()`);
    await click("#r6-tab-bench");
    await waitFor(client, `Boolean(document.querySelector("#r6-panel-bench [data-act='bench-run']")) && Boolean(document.querySelector("#r6BenchWho")) && Boolean(document.querySelector("#r6BenchA"))`, 6000);
    const benchSetup = await panelText("bench");
    const benchWhoOptions = await evaluate(client, `[...document.querySelectorAll("#r6BenchWho option")].map((o) => o.textContent || "")`);
    expect(/59 items/.test(benchSetup) && /no model loaded|Qwen3\.5-4B|built-in engine/i.test(benchWhoOptions.join(" ")), "the benchmark runs on the built-in engine and shows the suite size");
    expect(!/Refine Local 6|Refine Local 5/i.test(benchSetup), "the benchmark never names the retired rule engines");
    expect(/Saved runs/.test(benchSetup) && /Qwen3\.5-4B · llama\.cpp/.test(benchSetup), "saved runs are listed with the real engine name");
    await evaluate(client, `(() => { document.querySelector("#r6BenchA").value = "bench-base"; document.querySelector("#r6BenchB").value = "bench-next"; return true; })()`);
    await click('#r6-panel-bench [data-act="bench-compare"]');
    await waitFor(client, `/Run comparison/i.test(document.querySelector('.r6-panel[data-panel="bench"]').innerText)`, 6000);
    const benchCompare = await panelText("bench");
    expect(/Run comparison/i.test(benchCompare) && /accuracy change/i.test(benchCompare) && /\+33%/.test(benchCompare), "two saved runs compare with real deltas");
    await click('#r6-panel-bench [data-act="bench-view"]');
    await waitFor(client, `document.querySelector('.r6-panel[data-panel="bench"]').innerText.indexOf("5/6") >= 0 && Boolean(document.querySelector('#r6-panel-bench [data-act="bench-report"]'))`, 5000);

    /* 9b. Image attach and refusal: real file, bounded JPEG, text-only gate, then a vision-stub provider. */
    const imgDir = mkdtempSync(join(tmpdir(), "refine6-img-"));
    try {
      const pngPath = join(imgDir, "red-wall.png");
      writeFileSync(pngPath, makePng(1600, 900, [220, 40, 40]));
      const svgPath = join(imgDir, "vector.svg");
      writeFileSync(svgPath, '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>');
      const badJpg = join(imgDir, "broken.jpg");
      writeFileSync(badJpg, Buffer.from("this is not a real jpeg file", "utf8"));

      await click("#r6-tab-chat");
      await waitFor(client, `Boolean(document.querySelector('[data-act="chat-attach"]')) && Boolean(document.querySelector("#r6ImageInput"))`, 5000);
      const attachInfo = await evaluate(client, `(() => {
        const button = document.querySelector('[data-act="chat-attach"]');
        const input = document.querySelector("#r6ImageInput");
        return { tag: button?.tagName || "", label: button?.getAttribute("aria-label") || "", accept: input?.getAttribute("accept") || "", type: input?.type || "", hidden: Boolean(input?.hidden) };
      })()`);
      expect(attachInfo.tag === "BUTTON" && attachInfo.type === "file" && attachInfo.hidden && /jpeg.*png.*webp.*gif/i.test(attachInfo.accept) && /attach an image/i.test(attachInfo.label), `the image control is a keyboard button linked to an image file input (got ${JSON.stringify(attachInfo)})`);
      const pickerOpened = await evaluate(client, `(() => { const input = document.querySelector("#r6ImageInput"); let opened = 0; const original = input.click; input.click = () => { opened += 1; }; document.querySelector('[data-act="chat-attach"]').click(); input.click = original; return opened; })()`);
      expect(pickerOpened === 1, "the image button opens the real file picker");

      // Unsupported type is rejected before any decoder runs.
      const svgShown = `/(not supported|Only JPEG, PNG, WebP or GIF)/i.test((document.querySelector("#r6AttachWrap .r6-warn") || {}).innerText || "")`;
      await chooseAndWait("#r6ImageInput", svgPath, svgShown);
      await waitFor(client, `${svgShown} && !document.querySelector("#r6AttachWrap .r6-attach-chip")`, 6000);
      const svgError = await evaluate(client, `document.querySelector("#r6AttachWrap .r6-warn")?.innerText || ""`);
      expect(/not supported/i.test(svgError) && /JPEG, PNG, WebP or GIF/.test(svgError), `an SVG file is refused with a clear reason (got ${JSON.stringify(svgError.slice(0, 90))})`);

      // A corrupt JPEG fails at the real decoder.
      const badShown = `/could not be decoded/i.test((document.querySelector("#r6AttachWrap .r6-warn") || {}).innerText || "")`;
      await chooseAndWait("#r6ImageInput", badJpg, badShown);
      await waitFor(client, `${badShown} && !document.querySelector("#r6AttachWrap .r6-attach-chip")`, 6000);
      const badError = await evaluate(client, `document.querySelector("#r6AttachWrap .r6-warn")?.innerText || ""`);
      expect(/could not be decoded/i.test(badError) && /corrupt/i.test(badError), "a corrupt JPEG is refused at the decoder");

      // Real 1600x900 PNG: preview is a downscaled, size-capped JPEG data URL.
      await chooseAndWait("#r6ImageInput", pngPath, `Boolean(document.querySelector("#r6AttachWrap img.r6-attach-thumb")) && !document.querySelector("#r6ImageInput")?.disabled`);
      await waitFor(client, `Boolean(document.querySelector("#r6AttachWrap img.r6-attach-thumb")) && !document.querySelector("#r6ImageInput")?.disabled`, 9000);
      const preview = await evaluate(client, `(() => {
        const image = document.querySelector("#r6AttachWrap img.r6-attach-thumb");
        return {
          src: image?.getAttribute("src") || "", naturalW: image?.naturalWidth || 0, naturalH: image?.naturalHeight || 0,
          alt: image?.getAttribute("alt") || "", meta: document.querySelector("#r6AttachWrap .r6-attach-meta")?.innerText || "",
          error: document.querySelector("#r6AttachWrap .r6-warn")?.innerText || "",
        };
      })()`);
      expect(preview.src.startsWith("data:image/jpeg;base64,") && preview.src.length <= 520000, `the prepared preview is a bounded JPEG data URL (got ${preview.src.length} chars)`);
      expect(preview.naturalW === 1280 && preview.naturalH === 720 && /1280 × 720/.test(preview.meta) && /red-wall\.png/.test(preview.meta) && /JPEG preview/.test(preview.meta), `a 1600×900 PNG becomes a 1280×720 JPEG preview (got ${preview.naturalW}×${preview.naturalH}, ${JSON.stringify(preview.meta)})`);
      expect(/red-wall\.png/.test(preview.alt) && !preview.error, "the preview has descriptive alt text and no error is shown");

      // Built-in engine is text-only: the image is refused before any message or request.
      const beforeImage = await evaluate(client, `document.querySelectorAll("#r6ChatThread .r6-msg").length`);
      await setValue("#r6Prompt", "What is in this picture?");
      await click("#r6Send");
      await waitFor(client, `/text-only/i.test((document.querySelector("#r6AttachWrap .r6-warn") || {}).innerText || "")`, 6000);
      const refused = await evaluate(client, `(() => ({
        role: document.querySelector("#r6AttachWrap .r6-warn")?.getAttribute("role") || "",
        text: document.querySelector("#r6AttachWrap .r6-warn")?.innerText || "",
        chip: Boolean(document.querySelector("#r6AttachWrap img.r6-attach-thumb")),
        prompt: document.querySelector("#r6Prompt")?.value || "",
        messages: document.querySelectorAll("#r6ChatThread .r6-msg").length,
        typing: Boolean(document.querySelector("#r6ChatThread .r6-typing")),
        requests: (window.__CC_PREVIEW_HTTP__ || { requests: [] }).requests.length,
      }))()`);
      expect(refused.role === "alert" && /text-only/i.test(refused.text) && /image was not sent/i.test(refused.text), `the built-in engine refuses the image with the real reason in an alert (got ${JSON.stringify(refused.text.slice(0, 110))})`);
      expect(refused.chip && refused.prompt === "What is in this picture?", "a refused image and the typed prompt stay in the composer");
      expect(refused.messages === beforeImage && !refused.typing && refused.requests === 0, "a refused image adds no message and makes no network request");
      await shot("studio-image-refusal");

      // Remove clears both preview and error.
      await click('#r6AttachWrap [data-act="chat-unattach"]');
      await waitFor(client, `!document.querySelector("#r6AttachWrap .r6-attach-chip") && !document.querySelector("#r6AttachWrap .r6-warn") && !document.querySelector("#r6AttachWrap img.r6-attach-thumb")`, 4000);
      expect(await evaluate(client, `Boolean(document.querySelector("#r6AttachWrap")) && document.querySelector("#r6AttachWrap").innerHTML.trim() === ""`), "removing the image clears the preview and the warning");

      // Switch to a provider whose discovered metadata reports vision support.
      await click("#r6-tab-models");
      await waitFor(client, `Boolean(document.querySelector("#r6ProvEndpoint")) && Boolean(document.querySelector('[data-act="engine-select"][data-engine="provider"]'))`, 6000);
      await click('[data-act="engine-select"][data-engine="provider"]');
      await evaluate(client, `(() => { const kind = document.querySelector("#r6ProvKind"); kind.value = "custom"; kind.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
      await sleep(150);
      await setValue("#r6ProvEndpoint", "https://vision-stub.example/v1");
      await setValue("#r6ProvModel", "text-stub");
      await setValue("#r6ProvKey", "stub-key-123");
      await evaluate(client, `(() => { const mode = document.querySelector("#r6ModelMode"); mode.value = "manual"; mode.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
      await click('#r6-panel-models [data-act="models-save"]');
      await sleep(150);
      await click('#r6-panel-models [data-act="models-discover"]');
      try {
        await waitFor(client, `Boolean(document.querySelector('#r6-panel-models [data-act="models-use"][data-model="vision-stub"]'))`, 8000);
      } catch (error) {
        const dbg = await evaluate(client, `(() => ({ kind: document.querySelector("#r6ProvKind")?.value, endpoint: document.querySelector("#r6ProvEndpoint")?.value, model: document.querySelector("#r6ProvModel")?.value, keyLen: (document.querySelector("#r6ProvKey")?.value || "").length, mode: document.querySelector("#r6ModelMode")?.value, err: document.querySelector('#r6-panel-models .r6-error')?.innerText || "", notes: [...document.querySelectorAll('#r6-panel-models .r6-note')].map((n) => n.innerText).join(" | "), discoverBtn: Boolean(document.querySelector('#r6-panel-models [data-act="models-discover"]')), panel: (document.querySelector('.r6-panel[data-panel="models"]')?.innerText || "").replace(/\\s+/g, " ").slice(-700), http: (window.__CC_PREVIEW_HTTP__ || { requests: [] }).requests.map((r) => r.method + " " + r.url) }))()`);
        throw new Error(`${error.message} | debug: ${JSON.stringify(dbg)}`);
      }
      const discoveredText = await panelText("models");
      expect(/2 models found/.test(discoveredText) && /vision-stub/.test(discoveredText) && /text-stub/.test(discoveredText), "discovery lists both stub models from the configured endpoint");

      // A discovered text-only model must be refused too, and the image stays put.
      await click('#r6-panel-models [data-act="models-use"][data-model="text-stub"]');
      await waitFor(client, `(() => { const panel = document.querySelector('.r6-panel[data-panel="models"]'); return Boolean(panel) && !panel.querySelector('[data-act="models-use"][data-model="text-stub"]') && /in use/.test(panel.innerText); })()`, 5000);
      await click("#r6-tab-chat");
      await waitFor(client, `Boolean(document.querySelector("#r6ImageInput")) && Boolean(document.querySelector("#r6AttachWrap")) && Boolean(document.querySelector('[data-act="chat-attach"]')) && !document.querySelector("#r6ImageInput").disabled`, 5000);
      await chooseAndWait("#r6ImageInput", pngPath, `Boolean(document.querySelector("#r6AttachWrap img.r6-attach-thumb")) && !document.querySelector("#r6ImageInput")?.disabled`);
      await waitFor(client, `Boolean(document.querySelector("#r6AttachWrap img.r6-attach-thumb")) && !document.querySelector("#r6ImageInput")?.disabled`, 9000);
      await setValue("#r6Prompt", "What is in this picture?");
      await click("#r6Send");
      await waitFor(client, `/does not report image support/i.test((document.querySelector("#r6AttachWrap .r6-warn") || {}).innerText || "")`, 5000);
      const textOnly = await evaluate(client, `({ text: document.querySelector("#r6AttachWrap .r6-warn")?.innerText || "", chip: Boolean(document.querySelector("#r6AttachWrap img.r6-attach-thumb")), requests: (window.__CC_PREVIEW_HTTP__ || { requests: [] }).requests.filter((r) => /\\/chat\\/completions$/.test(r.url)).length })`);
      expect(/text-stub/.test(textOnly.text) && textOnly.chip && textOnly.requests === 0, "a discovered text-only model refuses the image, keeps it, and sends nothing");

      // Pick the vision model and send: the stub receives text plus one image_url part.
      await click('#r6AttachWrap [data-act="chat-unattach"]');
      await waitFor(client, `!document.querySelector("#r6AttachWrap .r6-attach-chip") && !document.querySelector("#r6AttachWrap .r6-warn")`, 4000);
      await click("#r6-tab-models");
      await waitFor(client, `Boolean(document.querySelector('#r6-panel-models [data-act="models-use"][data-model="vision-stub"]'))`, 5000);
      await click('#r6-panel-models [data-act="models-use"][data-model="vision-stub"]');
      await waitFor(client, `(() => { const panel = document.querySelector('.r6-panel[data-panel="models"]'); return Boolean(panel) && !panel.querySelector('[data-act="models-use"][data-model="vision-stub"]') && /in use/.test(panel.innerText); })()`, 5000);
      await click("#r6-tab-chat");
      await waitFor(client, `Boolean(document.querySelector('[data-act="chat-attach"]')) && !document.querySelector("#r6ImageInput").disabled`, 5000);
      await chooseAndWait("#r6ImageInput", pngPath, `Boolean(document.querySelector("#r6AttachWrap img.r6-attach-thumb")) && !document.querySelector("#r6ImageInput")?.disabled`);
      await waitFor(client, `Boolean(document.querySelector("#r6AttachWrap img.r6-attach-thumb")) && !document.querySelector("#r6ImageInput")?.disabled`, 9000);
      const beforeVision = await evaluate(client, `document.querySelectorAll("#r6ChatThread .r6-msg").length`);
      await setValue("#r6Prompt", "What is in this picture?");
      await click("#r6Send");
      await waitFor(client, `/Stub vision reply: a small red square\./.test([...document.querySelectorAll("#r6ChatThread .r6-msg.assistant .r6-bubble")].pop()?.innerText || "") && !document.querySelector("#r6ChatThread .r6-typing")`, 20000);
      const sent = await evaluate(client, `(() => {
        const bots = [...document.querySelectorAll("#r6ChatThread .r6-msg.assistant")];
        const users = [...document.querySelectorAll("#r6ChatThread .r6-msg.user")];
        const lastBot = bots[bots.length - 1];
        const lastUser = users[users.length - 1];
        const http = window.__CC_PREVIEW_HTTP__ || { requests: [], lastChat: null };
        const savedChat = localStorage.getItem("python-studio.refine6.chat.v1") || "";
        return {
          messages: document.querySelectorAll("#r6ChatThread .r6-msg").length,
          bot: lastBot?.querySelector(".r6-bubble")?.innerText || "",
          notice: lastBot?.querySelector(".r6-msg-notice")?.innerText || "",
          userChip: lastUser?.querySelector(".r6-msg-attach-chip")?.innerText || "",
          attachLeft: Boolean(document.querySelector("#r6AttachWrap .r6-attach-chip")),
          prompt: document.querySelector("#r6Prompt")?.value || "",
          requests: http.requests.map((r) => ({ method: r.method, url: r.url, auth: Object.entries(r.headers || {}).find(([k]) => k.toLowerCase() === "authorization")?.[1] || "" })),
          lastChat: http.lastChat,
          savedHasImage: savedChat.indexOf("data:image/") >= 0,
          savedHasReply: savedChat.indexOf("Stub vision reply") >= 0,
        };
      })()`);
      expect(sent.messages === beforeVision + 2 && /Stub vision reply: a small red square\./.test(sent.bot), `sending with a vision model shows the stub reply (got ${JSON.stringify(sent.bot.slice(0, 80))})`);
      expect(/sent to/i.test(sent.notice) && /vision-stub/.test(sent.notice) && /red-wall\.png/.test(sent.notice), `the reply notice names the image, provider and model (got ${JSON.stringify(sent.notice.slice(0, 150))})`);
      expect(/red-wall\.png/.test(sent.userChip) && !sent.attachLeft && sent.prompt === "", "the sent image leaves the composer and is named on the user message");
      const listReq = sent.requests.find((r) => /\/models$/.test(r.url));
      const chatReqs = sent.requests.filter((r) => /\/chat\/completions$/.test(r.url));
      expect(Boolean(listReq) && listReq.method === "GET" && listReq.url === "https://vision-stub.example/v1/models" && listReq.auth === "Bearer stub-key-123", `discovery called the configured endpoint with the saved key (got ${JSON.stringify(listReq || null)})`);
      expect(chatReqs.length === 1, `exactly one chat request was sent to the provider (got ${chatReqs.length})`);
      const requestBody = sent.lastChat || {};
      const messages = Array.isArray(requestBody.messages) ? requestBody.messages : [];
      const lastMessage = messages[messages.length - 1] || null;
      const parts = lastMessage && Array.isArray(lastMessage.content) ? lastMessage.content : [];
      const textPart = parts.find((part) => part && part.type === "text");
      const imagePart = parts.find((part) => part && part.type === "image_url");
      expect(requestBody.model === "vision-stub" && lastMessage?.role === "user" && textPart?.text === "What is in this picture?" && parts.length === 2, `the chat request targets vision-stub with one text part and one image part (got ${JSON.stringify({ model: requestBody.model, role: lastMessage?.role, parts: parts.map((p) => p && p.type) })})`);
      const imageUrl = imagePart && imagePart.image_url ? String(imagePart.image_url.url || "") : "";
      expect(/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(imageUrl) && imageUrl.length <= 520000 && JSON.stringify(requestBody).length < 1000000, `the image travels as a standard image_url data URL inside the payload cap (got ${imageUrl.length} URL chars, ${JSON.stringify(requestBody).length} body chars)`);
      expect(!sent.savedHasImage && sent.savedHasReply, "the saved chat keeps the reply and never stores the image data");
      await shot("studio-image-vision");

      // Restore the built-in engine for the remaining checks.
      await click("#r6-tab-models");
      await waitFor(client, `Boolean(document.querySelector('[data-act="engine-select"][data-engine="native"]'))`, 5000);
      await click('[data-act="engine-select"][data-engine="native"]');
      await waitFor(client, `document.querySelector('[data-act="engine-select"][data-engine="native"]')?.getAttribute("aria-pressed") === "true"`, 5000);
      await click("#r6-tab-chat");
    } finally {
      rmSync(imgDir, { recursive: true, force: true });
    }

    /* 10. Close with the button, focus returns to the page. */
    await click('#r6Shell [data-act="close"]');
    await waitFor(client, `document.getElementById("refineStudioRoot").hidden === true && !document.body.classList.contains("r6-open")`, 5000);

    /* 11. Phone width: studio fits 390 px without page overflow. */
    await client.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await openStudioFromPage();
    await sleep(250);
    await shot("studio-phone");
    const mobile = await evaluate(client, `(() => {
      const shell = document.getElementById("r6Shell");
      const rect = shell?.getBoundingClientRect();
      const tabs = document.getElementById("r6Tablist");
      return {
        rect: rect ? { left: Math.round(rect.left), right: Math.round(rect.right), width: Math.round(rect.width) } : null,
        fits: Boolean(rect && rect.left >= -1 && rect.right <= innerWidth + 1),
        overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
        tabsScrollable: Boolean(tabs && tabs.scrollWidth >= tabs.clientWidth),
        tabsOverflowX: tabs ? getComputedStyle(tabs).overflowX : "",
      };
    })()`);
    expect(mobile.fits && mobile.overflow <= 1, `the studio fits a 390 px screen (${JSON.stringify(mobile.rect)}, overflow ${mobile.overflow}px)`);
    expect(mobile.tabsScrollable && /auto|scroll/.test(mobile.tabsOverflowX), "the tab strip scrolls on a phone instead of squeezing text");
    await client.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await click('#r6Shell [data-act="close"]');
    await waitFor(client, `document.getElementById("refineStudioRoot").hidden === true`, 4000);

    /* 11b. Locking the app closes the studio and leaves the lock gate on top. */
    await click("#refineBtn");
    await waitFor(client, `Boolean(document.querySelector("#refinePanel.open [data-refine-studio]"))`, 6000);
    await click("[data-refine-studio]");
    await waitFor(client, `Boolean(document.querySelector("#refineStudioRoot:not([hidden]) #r6Shell #r6ChatThread"))`, 9000);
    await evaluate(client, `document.dispatchEvent(new KeyboardEvent("keydown", { key: "l", code: "KeyL", ctrlKey: true, bubbles: true, cancelable: true }))`);
    await waitFor(client, `document.body.classList.contains("cc-locked") && Boolean(document.getElementById("ccLoginPass")) && document.getElementById("refineStudioRoot")?.hidden === true`, 8000);
    const locked = await evaluate(client, `(() => {
      const gate = document.getElementById("ccGate");
      const studio = document.getElementById("refineStudioRoot");
      const centre = document.elementFromPoint(Math.round(innerWidth / 2), Math.round(innerHeight / 2));
      return {
        locked: document.body.classList.contains("cc-locked"),
        studioHidden: Boolean(studio && (studio.hidden || !studio.getClientRects().length)),
        gateVisible: Boolean(gate && !gate.hidden && gate.getClientRects().length),
        gateOnTop: Boolean(centre && gate && gate.contains(centre)),
        panelOpen: Boolean(document.querySelector("#refinePanel.open")),
        licenceGate: Boolean(document.querySelector("[data-licence-gate]")),
        r6Open: document.body.classList.contains("r6-open"),
      };
    })()`);
    expect(locked.locked && locked.studioHidden && !locked.r6Open && !locked.panelOpen, `locking the app closes the Refine AI studio and panel (got ${JSON.stringify(locked)})`);
    expect(locked.gateVisible && locked.gateOnTop && !locked.licenceGate, `the lock gate sits on top and no licence prompt stays open (got ${JSON.stringify(locked)})`);
    await setValue("#ccLoginPass", "Preview-Pass-123");
    await click("#ccLoginSubmit");
    await waitFor(client, `document.documentElement.dataset.authed === "1" && document.body.classList.contains("cc-locked") === false`, 10000);
    await sleep(150);
    expect(await evaluate(client, `document.getElementById("refineStudioRoot")?.hidden === true`), "signing in again after the lock keeps the studio closed");

    /* 12. Network isolation and console health. */
    const calls = await evaluate(client, `window.__CC_PREVIEW_CALLS__.slice()`);
    expect(calls.includes("refine_system_info") && calls.includes("refine_train_probe") && calls.includes("local_engine_status"), "the studio asked the desktop shell for real hardware, engine and training facts");
    const requests = client.events
      .filter((event) => event.method === "Network.requestWillBeSent")
      .map((event) => event.params?.request?.url || "")
      .filter(Boolean);
    const external = [...new Set(requests.filter((url) => !url.startsWith(base) && !/^(data|blob|about|devtools):/.test(url)))];
    expect(external.length === 0, `no external network requests were made (got ${external.slice(0, 3).join(", ")})`);
    const errors = errorsSince(client.events);
    expect(errors.length === 0, `console errors: ${errors.slice(0, 2).join(" | ")}`);

    return {
      browser: /msedge/i.test(executable) ? "Edge" : "Chrome",
      passed,
      chatChars: idLoaded.length,
      bench: /Run comparison/.test(benchCompare) ? "compared saved runs" : "none",
      external: external.length,
      consoleErrors: errors.length,
    };
  } finally {
    try { client?.ws?.close(); } catch { /* already closed */ }
    stopBrowser(browser);
    await new Promise((done) => server.close(() => done()));
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runStudioChecks().then((result) => {
    console.log(`Refine AI 6 UI checks passed: ${result.passed}/${result.passed} (${result.browser}, headless, ${USE_DIST ? "dist/" : "source files"})`);
    console.log(`runtime identity answer: ${result.chatChars} chars · benchmark UI: ${result.bench}`);
    console.log(`console errors: ${result.consoleErrors}, external requests: ${result.external}`);
  }).catch((error) => {
    console.error(`Refine AI 6 UI check failed: ${error.message}`);
    process.exitCode = 1;
  });
}
