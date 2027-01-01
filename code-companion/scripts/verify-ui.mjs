// Headless UI check for the lesson assistant and offline Python flows.
// Usage: npm run test:ui            (source files)
//        npm run test:ui -- --dist  (the built dist/ copy)
// Set EDGE_PATH to choose a Chromium browser.
// Starts a local static server for the app, opens it in headless Edge/Chrome
// through the DevTools protocol, signs in with a test shim, and drives the real
// page: quick checks, worked solution, editor resize, bundled Pyodide practice,
// guide annotations, read-aloud controls, diagram stepper and a 390 px layout.
// No outside network is used. The browser profile lives in the system temp folder.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { LESSONS } from "../js/data/lessons/index.js";
import { GODOT_LESSONS } from "../js/data/godot.js";
import { videosForLesson } from "../js/data/lesson-videos.js";
import { PROJECTS } from "../js/learning/projects-data.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const USE_DIST = process.argv.includes("--dist");
const SHOTS_DIR = process.env.REFINE_UI_SHOTS ? resolve(process.env.REFINE_UI_SHOTS) : "";
const SERVE_ROOT = USE_DIST ? join(ROOT, "dist") : ROOT;
const L01 = LESSONS.find((lesson) => lesson.id === "L01");
const LESSON_SOLUTION = L01.practice.solution;
const OUTPUT_LINES = [...LESSON_SOLUTION.matchAll(/print\("([^"]+)"\)/g)].map((match) => match[1]);
const QUIZ_ANSWER = L01.quiz[0].options[L01.quiz[0].answer];
const MINI_CHECK = (L01.body || []).find((block) => block.t === "check" && Array.isArray(block.options) && block.options.length >= 2);
const MINI_ANSWER = MINI_CHECK ? MINI_CHECK.options[MINI_CHECK.answer] : "";
const normText = (value) => String(value || "").replace(/\s+/g, " ").trim();
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".zip": "application/zip",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
};
const PYODIDE_FILES = ["pyodide.js", "pyodide.asm.js", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"];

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
    candidates.push(
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    );
  } else {
    const names = ["microsoft-edge", "microsoft-edge-stable", "google-chrome", "google-chrome-stable", "chromium", "chromium-browser"];
    for (const dir of (process.env.PATH || "").split(delimiter)) {
      if (!dir) continue;
      for (const name of names) candidates.push(join(dir, name));
    }
    for (const name of names) candidates.push(`/usr/bin/${name}`);
  }
  return candidates.find((candidate) => existsSync(candidate)) || "";
}

function startServer(root, onServe) {
  const server = createServer((request, response) => {
    try {
      const url = new URL(request.url || "/", "http://127.0.0.1");
      const pathname = decodeURIComponent(url.pathname);
      if (typeof onServe === "function") onServe(pathname);
      let name = pathname;
      if (name === "/favicon.ico" && !existsSync(join(root, "favicon.ico"))) {
        response.writeHead(204);
        response.end();
        return;
      }
      if (name.endsWith("/")) name += "index.html";
      const file = resolve(root, `.${name}`);
      if (file !== root && !file.startsWith(root + sep)) {
        response.writeHead(403);
        response.end("Forbidden");
        return;
      }
      if (!existsSync(file) || !statSync(file).isFile()) {
        response.writeHead(404);
        response.end("Not found");
        return;
      }
      response.writeHead(200, {
        "content-type": MIME[extname(file).toLowerCase()] || "application/octet-stream",
        "cache-control": "no-store",
      });
      response.end(readFileSync(file));
    } catch {
      response.writeHead(500);
      response.end("Server error");
    }
  });
  return new Promise((resolveServer, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolveServer(server));
  });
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
  try {
    rmSync(browser.profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 80 });
  } catch { /* temp cleanup is best effort */ }
}

async function launchBrowser(executable) {
  const profile = mkdtempSync(join(tmpdir(), "code-companion-verify-ui-"));
  const args = [
    "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--disable-background-networking", "--disable-sync", "--mute-audio",
    // Block every host except the loopback server, so worker fetches cannot hide a CDN request.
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
    const reason = launchError?.message || stderr.trim().slice(0, 200);
    throw new Error(`headless browser did not open a debugging port${reason ? `: ${reason}` : ""}`);
  }
  let page = null;
  for (let attempt = 0; attempt < 100 && !page; attempt += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      page = list.find((item) => item.type === "page" && item.webSocketDebuggerUrl);
    } catch { /* browser still starting */ }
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
    const rejectPending = (message) => {
      for (const job of pending.values()) job.reject(new Error(message));
      pending.clear();
    };
    const send = (method, params = {}) => new Promise((resolveSend, rejectSend) => {
      if (ws.readyState !== 1) {
        rejectSend(new Error("headless browser connection is not open"));
        return;
      }
      const id = ++nextId;
      const timer = setTimeout(() => {
        pending.delete(id);
        rejectSend(new Error(`CDP command timed out: ${method}`));
      }, 15000);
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
      rejectPending("headless browser connection closed");
    };
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id && pending.has(message.id)) {
        const job = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) job.reject(new Error(JSON.stringify(message.error)));
        else job.resolve(message.result);
      } else {
        events.push(message);
      }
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

async function waitFor(client, expression, timeout = 7000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      if (await evaluate(client, expression)) return;
    } catch { /* page still loading */ }
    await sleep(80);
  }
  throw new Error(`page check timed out: ${expression.replace(/\s+/g, " ").slice(0, 140)}`);
}

function errorsSince(events, start) {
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

// Runs in the page before any app script: a marked desktop shim for accounts
// and updates, plus a recording speech engine so read-aloud is deterministic.
const INIT_SCRIPT = `(() => {
  const account = {
    id: "acc_owner",
    username: "owner",
    displayName: "Owner",
    role: "owner",
    avatarColor: "violet",
    createdAt: "2026-12-29T10:00:00.000Z",
    lockRemainingMs: 0,
  };
  const updateState = {
    current: { version: "2.9.0", codename: "Jasper", published: "2026-12-31", notes: ["Preview build."] },
    channel: "stable",
    feedUrl: "",
    defaultFeedUrl: "",
    autoCheck: false,
    skippedVersion: null,
    lastCheck: null,
  };
  window.__CC_PREVIEW_CALLS__ = [];
  window.__CC_PREVIEW_REMOTE_IMAGES__ = [];
  window.__CC_PREVIEW_AUDIT__ = [];
  const observer = new MutationObserver(() => {
    document.querySelectorAll("img[src^='http']").forEach((img) => window.__CC_PREVIEW_REMOTE_IMAGES__.push(img.getAttribute("src")));
  });
  try { observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] }); } catch (err) { /* audit checks keep running */ }
  window.__CC_DEV_PREVIEW__ = {
    invoke: async (command, args) => {
      window.__CC_PREVIEW_CALLS__.push(command);
      if (command === "audit_log") {
        window.__CC_PREVIEW_AUDIT__.push(args && args.req ? args.req : null);
        return true;
      }
      if (command === "auth_status") return { hasAccounts: true, accounts: [account] };
      if (command === "auth_login") return { token: "preview-token", user: account };
      if (command === "auth_logout") return true;
      if (command === "session_user") return account;
      if (command === "app_info") return {
        name: "Code Companion", version: "2.9.0", codename: "Jasper", identifier: "com.codecompanion.app",
        platform: "windows-x64", arch: "x86_64", dataDir: "C:\\\\preview", tauriVersion: "2.13.0",
        profile: "release", launchedAt: "2026-12-29T10:00:00.000Z",
      };
      if (command === "update_state") return updateState;
      if (command === "update_check") return { status: "up_to_date", checkedAt: "2026-12-29T10:00:00.000Z", currentVersion: "2.9.0", channel: "stable", latest: null, error: null };
      if (command === "whats_new_mark_seen") return true;
      if (command === "security_last") return null;
      if (command === "owner_list_accounts") return [account];
      if (command === "audit_list") return [
        { event: "sign_in", detail: "Owner signed in", ts: "2026-12-29T10:00:00.000Z" },
        { event: "backup", detail: "Vault backup created", ts: "2026-12-29T09:00:00.000Z" },
      ];
      if (command === "owner_data_summary") return {
        dataDir: "C:/preview/data", vaultBytes: 24576, auditEntries: 2, accounts: 1, owners: 1, learners: 0,
        backups: [{ createdAt: "2026-12-29T09:00:00.000Z", sizeBytes: 24576 }], updateCacheBytes: 0,
      };
      return null;
    },
  };
  const speech = { paused: false, speaking: false, spoken: [], cancelled: 0, pauseCalls: 0, resumeCalls: 0, current: null };
  window.__CC_PREVIEW_SPEECH__ = speech;
  class FakeUtterance {
    constructor(text) {
      this.text = String(text);
      this.lang = "";
      this.rate = 1;
      this.onend = null;
      this.onerror = null;
    }
  }
  const synth = {
    get paused() { return speech.paused; },
    get speaking() { return speech.speaking; },
    speak(utterance) {
      speech.spoken.push(String(utterance && utterance.text || ""));
      speech.current = utterance || null;
      speech.speaking = true;
    },
    cancel() {
      speech.cancelled += 1;
      speech.speaking = false;
      speech.paused = false;
      speech.current = null;
    },
    pause() {
      speech.pauseCalls += 1;
      speech.paused = true;
    },
    resume() {
      speech.resumeCalls += 1;
      speech.paused = false;
    },
    getVoices() { return []; },
    addEventListener() {},
    removeEventListener() {},
  };
  try {
    Object.defineProperty(window, "speechSynthesis", { configurable: true, get: () => synth });
    Object.defineProperty(window, "SpeechSynthesisUtterance", { configurable: true, writable: true, value: FakeUtterance });
  } catch (err) { /* the speech checks will report it */ }
})();`;

export async function runUiChecks() {
  const executable = findBrowser();
  if (!executable) throw new Error("headless Edge or Chrome not found; set EDGE_PATH to a browser path");
  if (typeof WebSocket === "undefined") throw new Error("this Node version has no WebSocket");

  if (USE_DIST && !existsSync(join(SERVE_ROOT, "index.html"))) {
    throw new Error("dist/index.html is missing; run npm run app:build first");
  }
  const served = [];
  const server = await startServer(SERVE_ROOT, (pathname) => served.push(pathname));
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser = null;
  let client = null;
  let passed = 0;
  const expect = (condition, label) => {
    if (!condition) throw new Error(label);
    passed += 1;
  };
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

  try {
    browser = await launchBrowser(executable);
    client = await connect(browser.pageUrl);
    await client.send("Page.enable");
    await client.send("Runtime.enable");
    await client.send("Log.enable");
    await client.send("Network.enable");
    await client.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await client.send("Page.addScriptToEvaluateOnNewDocument", { source: INIT_SCRIPT });

    /* 1. Sign in through the account gate with the shim. */
    await client.send("Page.navigate", { url: `${base}/index.html#/lesson/L01` });
    await waitFor(client, `document.querySelectorAll("#bootChecks .boot-check").length >= 5`, 8000);
    const bootRows = await evaluate(client, `(() => {
      const rows = [...document.querySelectorAll("#bootChecks .boot-check")];
      const bar = document.getElementById("bootBarFill");
      return {
        count: rows.length,
        ids: rows.map((row) => row.dataset.bootStep),
        statuses: rows.map((row) => row.dataset.status),
        summary: (document.getElementById("bootSummary")?.innerText || "").trim(),
        barWidth: bar ? bar.style.width : "",
        bootPresent: Boolean(document.getElementById("boot")),
      };
    })()`);
    expect(bootRows.count === 5 && ["integrity", "shell", "licence", "vault", "device"].every((id) => bootRows.ids.includes(id)) && bootRows.bootPresent, `the loading screen lists the five launch checks (got ${JSON.stringify(bootRows.ids)})`);
    await shot("boot-loading");
    await waitFor(client, `Boolean(document.getElementById("ccLoginPass")) && Boolean(document.getElementById("ccLoginForm"))`, 15000);
    const gate = await evaluate(client, `(() => ({
      title: document.getElementById("ccGateTitle")?.innerText || "",
      version: document.querySelector(".cc-tb-tag")?.innerText || "",
      pass: Boolean(document.getElementById("ccLoginPass")),
    }))()`);
    expect(gate.pass && /unlock/i.test(gate.title), `the account gate asks for the password (got ${JSON.stringify(gate.title)})`);
    await evaluate(client, `(() => {
      const input = document.getElementById("ccLoginPass");
      input.value = "Preview-Pass-123";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      document.getElementById("ccLoginSubmit")?.click();
    })()`);
    await waitFor(client, `document.documentElement.dataset.authed === "1" && location.hash === "#/lesson/L01" && Boolean(document.querySelector(".lesson-outcome")) && document.getElementById("ccGate")?.hidden === true && (!document.getElementById("boot") || document.getElementById("boot").classList.contains("gone") || !document.getElementById("boot").isConnected)`, 12000);
    const opened = await evaluate(client, `(() => {
      const boot = document.getElementById("boot");
      return {
        hash: location.hash,
        version: document.querySelector(".cc-tb-tag")?.innerText || "",
        bootGone: !boot || boot.classList.contains("gone") || !boot.isConnected,
        outcome: (document.querySelector(".lesson-outcome")?.innerText || "").trim().slice(0, 90),
        title: window.__CC_DEV_PREVIEW__ ? "shim" : "",
        bodyLocked: document.body.classList.contains("cc-locked"),
      };
    })()`);
    expect(opened.hash === "#/lesson/L01" && opened.bootGone && !opened.bodyLocked, `the gate unlocks into lesson L01 (got ${opened.hash})`);
    expect(opened.version.includes("v2.9.0") && opened.outcome.includes("You can"), `lesson L01 shows version 2.9.0 and its outcome (${opened.version} · ${opened.outcome})`);
    await shot("lesson-L01");

    /* 1b. Launch system check: five local checks ran while the loading screen showed. */
    const startup = await evaluate(client, `(() => {
      const rep = window.__ccStartupReport || null;
      if (!rep) return null;
      return {
        ok: rep.ok, warns: rep.warns, fails: rep.fails, summary: rep.summary,
        device: rep.device?.detail || "", durationMs: rep.durationMs,
        steps: rep.steps.map((step) => ({ id: step.id, status: step.status, detail: step.detail })),
      };
    })()`);
    expect(Boolean(startup) && startup.ok === true && startup.fails === 0 && startup.steps.length === 5 && startup.steps.every((step) => step.status === "ok"), `the launch system check passed all five checks (got ${JSON.stringify(startup && startup.steps)})`);
    expect(/windows x64/.test(startup.device) && /x86_64/.test(startup.device), `the launch check reports this PC (got ${JSON.stringify(startup && startup.device)})`);
    expect(/release build/.test(startup.steps.find((step) => step.id === "shell")?.detail || "") && /app files match the build manifest/.test(startup.steps.find((step) => step.id === "integrity")?.detail || "") && /accounts? in the vault/.test(startup.steps.find((step) => step.id === "vault")?.detail || ""), `the shell, app-file and vault checks describe what they verified (got ${JSON.stringify(startup.steps.map((step) => step.detail))})`);
    expect(/All checks passed/.test(startup.summary) && startup.durationMs >= 80, `the check gives a plain summary and respects the short paint delay (got ${JSON.stringify(startup.summary)})`);

    /* 2. Quick checks: wrong then right, with focus moved to the explanation. */
    const quickCount = await evaluate(client, `document.querySelectorAll("[data-lcheck]").length`);
    expect(quickCount >= 2, `lesson L01 shows at least two quick checks (got ${quickCount})`);
    const quickWrong = await evaluate(client, `(() => {
      const box = document.querySelectorAll("[data-lcheck]")[0];
      const opts = [...box.querySelectorAll("[data-lcheck-opt]")];
      const right = Number(opts[0].dataset.lcheckAnswer);
      const wrong = opts.find((button) => Number(button.dataset.lcheckOpt) !== right);
      wrong.click();
      const why = box.querySelector(".lcheck-why");
      return {
        wrongMarked: wrong.classList.contains("wrong"),
        rightMarked: opts[right].classList.contains("right"),
        allDisabled: opts.every((button) => button.disabled),
        classes: box.className,
        whyHidden: why.hidden,
        whyText: (why.innerText || "").trim(),
        focusOnWhy: document.activeElement === why,
      };
    })()`);
    expect(quickWrong.wrongMarked && quickWrong.rightMarked && quickWrong.allDisabled && /is-wrong/.test(quickWrong.classes), "a wrong quick-check answer marks the pick and shows the right option");
    expect(!quickWrong.whyHidden && quickWrong.whyText.startsWith("Not quite.") && quickWrong.whyText.length > 30, `a wrong quick-check answer explains why (got ${JSON.stringify(quickWrong.whyText.slice(0, 60))})`);
    expect(quickWrong.focusOnWhy, "focus moves to the quick-check explanation after a wrong answer");
    const quickRight = await evaluate(client, `(() => {
      const box = document.querySelectorAll("[data-lcheck]")[1];
      const opts = [...box.querySelectorAll("[data-lcheck-opt]")];
      const right = Number(opts[0].dataset.lcheckAnswer);
      opts[right].click();
      const why = box.querySelector(".lcheck-why");
      return {
        classes: box.className,
        whyHidden: why.hidden,
        whyText: (why.innerText || "").trim(),
        focusOnWhy: document.activeElement === why,
      };
    })()`);
    expect(/is-right/.test(quickRight.classes) && !quickRight.whyHidden && quickRight.whyText.startsWith("Correct."), `a correct quick-check answer confirms and explains (got ${JSON.stringify(quickRight.whyText.slice(0, 60))})`);
    expect(quickRight.focusOnWhy, "focus moves to the quick-check explanation after a correct answer");

    /* 3. Worked solution: locked until every hint is open, then reveal and fill. */
    await evaluate(client, `document.querySelector(".practice [data-open-help='hints']")?.click()`);
    await waitFor(client, `Boolean(document.querySelector(".lh-root [data-lh-dialog]")) && Boolean(document.querySelector(".lh-solution"))`, 8000);
    const solutionGate = await evaluate(client, `(() => ({
      locked: document.querySelector(".lh-solution")?.classList.contains("locked"),
      unlockButtons: document.querySelectorAll("[data-lh-unlock]").length,
      hasReveal: Boolean(document.querySelector("[data-lh-solution]")),
    }))()`);
    expect(solutionGate.locked && solutionGate.unlockButtons === 1 && !solutionGate.hasReveal, "the worked solution stays locked until all hints are open");
    for (let i = 0; i < 3; i += 1) {
      const step = await evaluate(client, `(() => {
        const button = document.querySelector("[data-lh-unlock]");
        if (!button) return { clicked: false };
        const want = Number(button.dataset.lhUnlock);
        button.click();
        const hints = [...document.querySelectorAll(".lh-hint")];
        const heading = hints[want]?.querySelector("h3");
        return {
          clicked: true,
          open: hints[want]?.classList.contains("open"),
          openCount: hints.filter((hint) => hint.classList.contains("open")).length,
          focusOnHeading: Boolean(heading && document.activeElement === heading),
          focusText: (document.activeElement?.innerText || "").trim().slice(0, 70),
        };
      })()`);
      expect(step.clicked && step.open && step.openCount === i + 2, `hint ${i + 2} unlocks in order (got ${step.openCount} open)`);
      expect(step.focusOnHeading, `focus moves to the new hint heading (got ${JSON.stringify(step.focusText)})`);
    }
    const revealed = await evaluate(client, `(() => {
      const button = document.querySelector("[data-lh-solution]");
      const before = (button?.innerText || "").trim();
      button?.click();
      const again = document.querySelector("[data-lh-solution]");
      return {
        before,
        hasBody: Boolean(document.querySelector(".lh-solution-body")),
        code: document.querySelector(".lh-solution-code")?.innerText || "",
        focusOnToggle: document.activeElement === again,
        label: (again?.innerText || "").trim(),
        expanded: again?.getAttribute("aria-expanded") || "",
        hasFill: Boolean(document.querySelector("[data-lh-fill]")),
        hasCopy: Boolean(document.querySelector("[data-lh-copy-solution]")),
      };
    })()`);
    expect(/reveal worked solution/i.test(revealed.before) && revealed.hasBody && revealed.expanded === "true", "Reveal worked solution opens the code after all hints");
    expect(OUTPUT_LINES.slice(1).every((line) => revealed.code.includes(`print("${line}")`)), "the worked solution shows the lesson practice code");
    expect(revealed.focusOnToggle && /hide solution/i.test(revealed.label), "focus returns to the solution toggle after revealing");
    expect(revealed.hasFill && revealed.hasCopy, "the worked solution offers Put it in the editor and Copy");
    await evaluate(client, `document.querySelector("[data-lh-fill]")?.click()`);
    await waitFor(client, `!document.querySelector(".lh-root") && document.querySelector("#practiceEditor textarea")?.value.includes(${JSON.stringify(OUTPUT_LINES[1])})`, 8000);
    await sleep(450);
    const filled = await evaluate(client, `(() => ({
      value: document.querySelector("#practiceEditor textarea")?.value || "",
      focused: document.activeElement === document.querySelector("#practiceEditor textarea"),
      toast: document.getElementById("toasts")?.innerText || "",
      errorHidden: document.getElementById("practiceError")?.hidden !== false,
    }))()`);
    expect(filled.value === LESSON_SOLUTION, `Put it in the editor loads the worked solution (got ${JSON.stringify(filled.value.slice(0, 60))})`);
    expect(filled.focused && filled.errorHidden, "Put it in the editor focuses the practice editor and clears errors");
    expect(/Worked solution loaded/.test(filled.toast), "Put it in the editor confirms with a toast");

    /* 4. Resizable practice editor (keyboard) and output panel. */
    const resized = await evaluate(client, `(() => {
      const resizer = document.querySelector(".practice [data-resizer]");
      const shell = document.querySelector(".practice .editor-shell");
      if (!resizer || !shell) return null;
      resizer.focus();
      const height = Math.round(shell.getBoundingClientRect().height);
      resizer.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
      const grown = Math.round(shell.getBoundingClientRect().height);
      const stored = Number(localStorage.getItem("python-studio.editorHeight"));
      const valueNow = Number(resizer.getAttribute("aria-valuenow"));
      resizer.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
      const restored = Math.round(shell.getBoundingClientRect().height);
      return {
        role: resizer.getAttribute("role"),
        orientation: resizer.getAttribute("aria-orientation"),
        height, grown, stored, valueNow, restored,
        tabindex: resizer.getAttribute("tabindex"),
      };
    })()`);
    expect(resized && resized.role === "separator" && resized.orientation === "horizontal" && resized.tabindex === "0", "the practice editor has a keyboard resize handle");
    expect(resized.grown === resized.height + 20 && resized.stored === resized.grown && resized.valueNow === resized.grown, `Arrow Down grows the editor by 20 px and saves the height (${resized.height} -> ${resized.grown}, saved ${resized.stored})`);
    expect(resized.restored === 230, `double-click restores the default editor height (got ${resized.restored})`);
    const outputStyle = await evaluate(client, `(() => {
      const out = document.getElementById("practiceOut");
      return out ? { resize: getComputedStyle(out).resize, minHeight: getComputedStyle(out).minHeight } : null;
    })()`);
    expect(outputStyle?.resize === "vertical", `the practice output panel can be resized vertically (got ${outputStyle?.resize})`);

    /* 5. Real offline Python: run the practice with the bundled Pyodide. */
    await evaluate(client, `document.querySelector(".practice [data-run]")?.click()`);
    await waitFor(client, `(() => {
      const rows = [...document.querySelectorAll("#checkList [data-check]")];
      return rows.length >= 2 && rows.every((row) => row.classList.contains("pass") || row.classList.contains("fail"));
    })()`, 90000);
    const practiceRun = await evaluate(client, `(() => {
      const rows = [...document.querySelectorAll("#checkList [data-check]")];
      return {
        passed: rows.filter((row) => row.classList.contains("pass")).length,
        total: rows.length,
        failed: rows.filter((row) => row.classList.contains("fail")).map((row) => row.innerText.trim()),
        out: document.getElementById("practiceOut")?.innerText || "",
        outHidden: document.getElementById("practiceOut")?.hidden,
        errorHidden: document.getElementById("practiceError")?.hidden !== false,
      };
    })()`);
    expect(practiceRun.failed.length === 0 && practiceRun.passed === practiceRun.total && practiceRun.total >= 2, `bundled Python passes every practice check (${practiceRun.passed}/${practiceRun.total}${practiceRun.failed.length ? `; failed: ${practiceRun.failed.join(" | ")}` : ""})`);
    expect(!practiceRun.outHidden && OUTPUT_LINES.every((line) => practiceRun.out.includes(line)) && practiceRun.errorHidden, `practice output shows the real Python result (got ${JSON.stringify(practiceRun.out.slice(0, 80))})`);
    const localPyodide = PYODIDE_FILES.filter((file) => served.some((path) => path.endsWith(`/assets/pyodide/${file}`)));
    expect(localPyodide.length === PYODIDE_FILES.length, `all five Pyodide files came from the local bundle (got ${localPyodide.join(", ") || "none"})`);
    await shot("lesson-practice");

    /* 6. Guide annotations: label, token underline, arrow and live updates. */
    await evaluate(client, `document.getElementById("lessonHelpBtn")?.click()`);
    await waitFor(client, `Boolean(document.querySelector(".lh-root [data-lh-dialog]")) && Boolean(document.querySelector(".lh-annot.on")) && (document.querySelector("[data-lh-label]")?.innerText || "").startsWith("1.")`, 12000);
    const guideOne = await evaluate(client, `(() => {
      const label = document.querySelector("[data-lh-label]");
      const box = document.querySelector(".lh-annot-box");
      const target = document.querySelector(".lesson-outcome");
      const boxRect = box?.getBoundingClientRect();
      const targetRect = target?.getBoundingClientRect();
      return {
        label: (label?.innerText || "").trim(),
        labelHidden: Boolean(label?.hidden),
        marker: (document.querySelector(".lh-annot-marker")?.innerText || "").trim(),
        count: (document.querySelector("[data-lh-count]")?.innerText || "").trim(),
        nearTarget: Boolean(boxRect && targetRect && Math.abs(boxRect.left - (targetRect.left - 6)) <= 3 && Math.abs(boxRect.width - (targetRect.width + 12)) <= 3),
      };
    })()`);
    expect(guideOne.label.startsWith("1. ") && !guideOne.labelHidden && guideOne.marker === "1", `guide step 1 shows a numbered label next to the target (${guideOne.label})`);
    expect(/^Step 1 of \d+/.test(guideOne.count) && guideOne.nearTarget, `the annotation box sits on the real page target (${guideOne.count})`);
    await shot("lesson-guide");
    const stepsSeen = [];
    for (let i = 0; i < 8; i += 1) {
      const moved = await evaluate(client, `(() => {
        const next = document.querySelector("[data-lh-next]");
        if (!next) return false;
        next.click();
        return true;
      })()`);
      if (!moved) break;
      await sleep(520);
      stepsSeen.push(await evaluate(client, `(() => {
        const box = document.querySelector(".lh-annot-box");
        const underline = document.querySelector("[data-lh-underline]");
        const link = document.querySelector("[data-lh-link]");
        const path = document.querySelector(".lh-annot-path");
        const label = document.querySelector("[data-lh-label]");
        return {
          count: (document.querySelector("[data-lh-count]")?.innerText || "").trim(),
          label: (label?.innerText || "").trim(),
          hasToken: Boolean(box?.classList.contains("has-token")),
          underlineShown: Boolean(underline && !underline.hidden),
          linkShown: Boolean(link && !link.hidden),
          path: path?.getAttribute("d") || "",
          annotOn: Boolean(document.querySelector(".lh-annot")?.classList.contains("on")),
        };
      })()`));
      if (!stepsSeen[stepsSeen.length - 1].annotOn) break;
    }
    expect(stepsSeen.length >= 3 && stepsSeen[0].label.startsWith("2. ") && stepsSeen[0].label !== guideOne.label && stepsSeen[0].count.startsWith("Step 2 of"), `Next updates the callout label and step count (got ${JSON.stringify(stepsSeen[0]?.label)} · ${JSON.stringify(stepsSeen[0]?.count)})`);
    const tokenStep = stepsSeen.find((step) => step.hasToken && step.underlineShown);
    expect(Boolean(tokenStep), `a code-token step underlines the exact token (labels: ${stepsSeen.map((step) => step.label).join(" | ")})`);
    const arrowStep = stepsSeen.find((step) => step.linkShown && step.path.startsWith("M "));
    expect(Boolean(arrowStep), "the guide draws a dashed arrow from the panel to the target");

    /* 7. Read-aloud: play, pause, resume, replay and stop. */
    const speakStart = await evaluate(client, `(() => {
      const button = document.querySelector("[data-lh-speak='guide']");
      if (!button) return null;
      const supported = !button.disabled;
      button.click();
      const pause = document.querySelector("[data-lh-pause='guide']");
      const replay = document.querySelector("[data-lh-replay='guide']");
      return {
        supported,
        spoken: window.__CC_PREVIEW_SPEECH__.spoken.length,
        last: window.__CC_PREVIEW_SPEECH__.spoken.at(-1) || "",
        speakingClass: button.classList.contains("speaking"),
        pressed: button.getAttribute("aria-pressed"),
        pauseShown: Boolean(pause && !pause.hidden),
        replayShown: Boolean(replay && !replay.hidden),
      };
    })()`);
    expect(speakStart?.supported && speakStart.spoken === 1 && speakStart.last.length > 20 && speakStart.speakingClass && speakStart.pressed === "true", "Read aloud starts and marks the button as speaking");
    expect(speakStart.pauseShown && speakStart.replayShown, "Pause and Replay appear while reading aloud");
    const speechPaused = await evaluate(client, `(() => {
      const pause = document.querySelector("[data-lh-pause='guide']");
      pause.click();
      const speech = window.__CC_PREVIEW_SPEECH__;
      return { paused: speech.paused, pauseCalls: speech.pauseCalls, label: (pause.innerText || "").trim(), pressed: pause.getAttribute("aria-pressed") };
    })()`);
    expect(speechPaused.paused && speechPaused.pauseCalls === 1 && /resume/i.test(speechPaused.label) && speechPaused.pressed === "true", "Pause pauses speech and changes the button to Resume");
    const speechResumed = await evaluate(client, `(() => {
      const pause = document.querySelector("[data-lh-pause='guide']");
      pause.click();
      const speech = window.__CC_PREVIEW_SPEECH__;
      return { paused: speech.paused, resumeCalls: speech.resumeCalls, label: (pause.innerText || "").trim(), pressed: pause.getAttribute("aria-pressed") };
    })()`);
    expect(!speechResumed.paused && speechResumed.resumeCalls === 1 && /pause/i.test(speechResumed.label) && speechResumed.pressed === "false", "Resume continues speech and changes the button back to Pause");
    const speechReplay = await evaluate(client, `(() => {
      const speech = window.__CC_PREVIEW_SPEECH__;
      const before = { spoken: speech.spoken.length, cancelled: speech.cancelled };
      document.querySelector("[data-lh-replay='guide']").click();
      return {
        spokenAdded: speech.spoken.length - before.spoken,
        cancelledAdded: speech.cancelled - before.cancelled,
        speaking: Boolean(document.querySelector("[data-lh-speak='guide']")?.classList.contains("speaking")),
      };
    })()`);
    expect(speechReplay.cancelledAdded >= 1 && speechReplay.spokenAdded === 1 && speechReplay.speaking, "Replay stops the current voice and reads the step again");
    const speechStopped = await evaluate(client, `(() => {
      document.querySelector("[data-lh-speak='guide']").click();
      return {
        speaking: Boolean(document.querySelector("[data-lh-speak='guide']")?.classList.contains("speaking")),
        pauseShown: !document.querySelector("[data-lh-pause='guide']")?.hidden,
        label: (document.querySelector("[data-lh-speak='guide']")?.innerText || "").trim(),
      };
    })()`);
    expect(!speechStopped.speaking && !speechStopped.pauseShown && /read aloud/i.test(speechStopped.label), "Stop ends speech and hides Pause");

    /* 8. Diagram stepper: one part at a time, readable detail, show all. */
    await evaluate(client, `document.querySelector("[data-lh-mode='diagram']")?.click()`);
    await waitFor(client, `Boolean(document.querySelector(".lh-dgm-steps")) && document.querySelectorAll(".lh-diagram .dgm-card").length >= 2`, 6000);
    const diagramZero = await evaluate(client, `(() => {
      const cards = [...document.querySelectorAll(".lh-diagram .dgm-card")];
      return {
        cards: cards.length,
        count: (document.querySelector("[data-lh-dgm-count]")?.innerText || "").trim(),
        detail: (document.querySelector("[data-lh-dgm-detail]")?.innerText || "").trim(),
        labelled: cards.filter((card) => card.hasAttribute("aria-label")).length,
        roles: cards.every((card) => card.getAttribute("role") === "button" && card.getAttribute("tabindex") === "0" && card.getAttribute("aria-pressed") === "false"),
        prevDisabled: Boolean(document.querySelector("[data-lh-dgm-prev]")?.disabled),
        nextDisabled: Boolean(document.querySelector("[data-lh-dgm-next]")?.disabled),
        allHidden: Boolean(document.querySelector("[data-lh-dgm-all]")?.hidden),
      };
    })()`);
    expect(diagramZero.cards >= 2 && diagramZero.count === `All ${diagramZero.cards} parts`, `the diagram stepper starts in show-all mode (${diagramZero.count})`);
    expect(diagramZero.roles && diagramZero.labelled === 0, "diagram cards are focusable buttons with their original text labels");
    expect(diagramZero.prevDisabled && !diagramZero.nextDisabled && diagramZero.allHidden && diagramZero.detail.length > 10, "the stepper shows guidance and valid buttons before the first part");
    const diagramOne = await evaluate(client, `(() => {
      document.querySelector("[data-lh-dgm-next]").click();
      const cards = [...document.querySelectorAll(".lh-diagram .dgm-card")];
      return {
        count: (document.querySelector("[data-lh-dgm-count]")?.innerText || "").trim(),
        detail: (document.querySelector("[data-lh-dgm-detail]")?.innerText || "").trim(),
        focusIdx: cards.findIndex((card) => card.classList.contains("lh-dgm-focus")),
        dimCount: cards.filter((card) => card.classList.contains("lh-dgm-dim")).length,
        pressed: cards.map((card) => card.getAttribute("aria-pressed")),
        prevDisabled: Boolean(document.querySelector("[data-lh-dgm-prev]")?.disabled),
        allHidden: Boolean(document.querySelector("[data-lh-dgm-all]")?.hidden),
      };
    })()`);
    expect(diagramOne.focusIdx === 0 && diagramOne.dimCount === diagramZero.cards - 1 && diagramOne.count === `Part 1 of ${diagramZero.cards}`, `Next focuses the first diagram part and dims the rest (${diagramOne.count})`);
    expect(diagramOne.detail.length > 15 && diagramOne.detail !== diagramZero.detail && diagramOne.pressed[0] === "true", `the stepper reads the focused part as plain text (${JSON.stringify(diagramOne.detail.slice(0, 70))})`);
    expect(diagramOne.prevDisabled && !diagramOne.allHidden, "Previous stays disabled on the first part and Show all appears");
    await shot("lesson-diagram");
    const diagramTwo = await evaluate(client, `(() => {
      document.querySelector("[data-lh-dgm-next]").click();
      const cards = [...document.querySelectorAll(".lh-diagram .dgm-card")];
      return {
        count: (document.querySelector("[data-lh-dgm-count]")?.innerText || "").trim(),
        focusIdx: cards.findIndex((card) => card.classList.contains("lh-dgm-focus")),
        prevDisabled: Boolean(document.querySelector("[data-lh-dgm-prev]")?.disabled),
      };
    })()`);
    expect(diagramTwo.focusIdx === 1 && diagramTwo.count === `Part 2 of ${diagramZero.cards}` && !diagramTwo.prevDisabled, `Next advances to the second part and enables Previous (${diagramTwo.count})`);
    const diagramAll = await evaluate(client, `(() => {
      document.querySelector("[data-lh-dgm-all]").click();
      const cards = [...document.querySelectorAll(".lh-diagram .dgm-card")];
      const afterAll = {
        count: (document.querySelector("[data-lh-dgm-count]")?.innerText || "").trim(),
        dim: cards.filter((card) => card.classList.contains("lh-dgm-dim")).length,
        focus: cards.filter((card) => card.classList.contains("lh-dgm-focus")).length,
      };
      cards[1].dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
      return {
        afterAll,
        afterKey: {
          count: (document.querySelector("[data-lh-dgm-count]")?.innerText || "").trim(),
          focusIdx: cards.findIndex((card) => card.classList.contains("lh-dgm-focus")),
        },
      };
    })()`);
    expect(diagramAll.afterAll.count === `All ${diagramZero.cards} parts` && diagramAll.afterAll.dim === 0 && diagramAll.afterAll.focus === 0, "Show all restores every diagram part");
    expect(diagramAll.afterKey.focusIdx === 1 && diagramAll.afterKey.count === `Part 2 of ${diagramZero.cards}`, "Enter on a diagram card focuses that part");

    /* 9. Explain mode read-aloud and clean close. */
    await evaluate(client, `document.querySelector("[data-lh-mode='explain']")?.click()`);
    await waitFor(client, `Boolean(document.querySelector("[data-lh-speak='explain']")) && Boolean(document.querySelector(".lh-explain-grid"))`, 4000);
    const explainSpeak = await evaluate(client, `(() => {
      const button = document.querySelector("[data-lh-speak='explain']");
      const speech = window.__CC_PREVIEW_SPEECH__;
      const before = speech.spoken.length;
      button.click();
      const added = speech.spoken.length - before;
      const pauseShown = !document.querySelector("[data-lh-pause='explain']")?.hidden;
      const text = speech.spoken.at(-1) || "";
      button.click();
      return {
        added,
        pauseShown,
        text,
        stopped: !button.classList.contains("speaking"),
        pauseHidden: document.querySelector("[data-lh-pause='explain']")?.hidden === true,
      };
    })()`);
    expect(explainSpeak.added === 1 && explainSpeak.pauseShown && /Why it matters/.test(explainSpeak.text), "Explain mode reads the lesson summary aloud");
    expect(explainSpeak.stopped && explainSpeak.pauseHidden, "Explain mode stops reading aloud cleanly");
    await evaluate(client, `document.querySelector("[data-lh-close]")?.click()`);
    await waitFor(client, `!document.querySelector(".lh-root")`, 4000);
    const afterClose = await evaluate(client, `document.activeElement?.id || ""`);
    expect(afterClose === "lessonHelpBtn", `closing the assistant returns focus to Help me (got ${JSON.stringify(afterClose)})`);

    /* 10. Phone width: no horizontal overflow, assistant fits. */
    await client.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await sleep(450);
    const mobilePage = await evaluate(client, `Math.max(0, document.documentElement.scrollWidth - innerWidth)`);
    expect(mobilePage <= 1, `the lesson page has no horizontal overflow at 390 px (got ${mobilePage}px)`);
    await evaluate(client, `document.getElementById("lessonHelpBtn")?.click()`);
    await waitFor(client, `Boolean(document.querySelector(".lh-root [data-lh-dialog]"))`, 6000);
    await sleep(600);
    const mobileGuide = await evaluate(client, `(() => {
      const dialog = document.querySelector(".lh-root [data-lh-dialog]");
      const rect = dialog?.getBoundingClientRect();
      return {
        rect: rect ? { left: Math.round(rect.left), right: Math.round(rect.right), top: Math.round(rect.top), bottom: Math.round(rect.bottom) } : null,
        fits: Boolean(rect && rect.left >= -1 && rect.right <= innerWidth + 1),
        overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      };
    })()`);
    expect(mobileGuide.fits && mobileGuide.overflow <= 1, `the assistant guide fits a 390 px screen (${JSON.stringify(mobileGuide.rect)}, overflow ${mobileGuide.overflow}px)`);
    await shot("lesson-guide-phone");
    await evaluate(client, `document.querySelector("[data-lh-mode='hints']")?.click()`);
    await sleep(350);
    const mobileHints = await evaluate(client, `(() => {
      const dialog = document.querySelector(".lh-root [data-lh-dialog]");
      const rect = dialog?.getBoundingClientRect();
      const body = document.querySelector("[data-lh-body]");
      return {
        rect: rect ? { left: Math.round(rect.left), right: Math.round(rect.right) } : null,
        fits: Boolean(rect && rect.left >= -1 && rect.right <= innerWidth + 1),
        bodyOverflow: body ? Math.max(0, body.scrollWidth - body.clientWidth) : 0,
        overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      };
    })()`);
    expect(mobileHints.fits && mobileHints.bodyOverflow <= 1 && mobileHints.overflow <= 1, `the assistant panel fits a 390 px screen (${JSON.stringify(mobileHints)})`);
    await evaluate(client, `document.querySelector("[data-lh-close]")?.click()`);
    await sleep(250);
    await client.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

    /* 10b. Every route: renders, keeps nav state, fits, and has named controls. */
    const routes = [
      ["home", "#/home", "home"],
      ["course", "#/course", "course"],
      ["projects", "#/projects", "projects"],
      ["godot", "#/godot", "godot"],
      ["playground", "#/playground", "playground"],
      ["arcade", "#/arcade", "arcade"],
      ["revision", "#/revision", "revision"],
      ["timetable", "#/timetable", "timetable"],
      ["progress", "#/progress", "progress"],
      ["settings", "#/settings", "settings"],
      ["licence", "#/licence", "settings"],
      ["help", "#/help", "help"],
      ["admin", "#/admin", "admin"],
      ["lesson", "#/lesson/L01", "course"],
    ];
    const audit = async (hash) => {
      await evaluate(client, `location.hash = ${JSON.stringify(hash)}`);
      await waitFor(client, `location.hash === ${JSON.stringify(hash)} && document.querySelector("#view")?.classList.contains("page-enter") && document.querySelector("#view")?.innerText.trim().length > 40`, 8000);
      await sleep(320);
      return evaluate(client, `(() => {
        const view = document.querySelector("#view");
        const nav = document.querySelector("[data-nav].active");
        const ids = {};
        document.querySelectorAll("[id]").forEach((el) => { ids[el.id] = (ids[el.id] || 0) + 1; });
        const dupIds = Object.keys(ids).filter((id) => ids[id] > 1);
        const unnamed = [...document.querySelectorAll("button, a[href], [role=button]")]
          .filter((el) => el.getClientRects().length && !((el.getAttribute("aria-label") || "").trim() || el.innerText.trim() || (el.getAttribute("title") || "").trim() || el.querySelector("img[alt]:not([alt=])")))
          .map((el) => el.outerHTML.slice(0, 90));
        const noAlt = [...document.querySelectorAll("img")].filter((img) => img.getClientRects().length && !img.hasAttribute("alt")).length;
        return {
          heading: (view.querySelector("h1")?.innerText || "").trim().slice(0, 80),
          chars: view.innerText.trim().length,
          activeNav: nav?.dataset.nav || "",
          overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
          dupIds, unnamed, noAlt,
          adminError: Boolean(document.querySelector(".ad-error-panel")),
          adminPanels: document.querySelectorAll(".ad-panel, .ad-stat").length,
        };
      })()`);
    };
    for (const [name, hash, nav] of routes) {
      const row = await audit(hash);
      expect(row.heading.length > 2 && row.chars > 80, `${name}: renders content (got ${JSON.stringify(row.heading)} / ${row.chars} chars)`);
      expect(row.activeNav === nav, `${name}: marks the right navigation item (got ${row.activeNav}, want ${nav})`);
      expect(row.overflow <= 1, `${name}: no horizontal overflow at 1280 px (got ${row.overflow}px)`);
      expect(row.dupIds.length === 0, `${name}: no duplicate element ids (got ${row.dupIds.slice(0, 4).join(", ")})`);
      expect(row.unnamed.length === 0, `${name}: every visible button and link has a name (got ${row.unnamed.slice(0, 2).join(" | ")})`);
      expect(row.noAlt === 0, `${name}: every visible image has an alt attribute (got ${row.noAlt})`);
      expect(!row.adminError, `${name}: no admin error panel is shown`);
      if (name === "admin") expect(row.adminPanels >= 3, `admin: overview cards render from the shim data (got ${row.adminPanels})`);
      await shot(`route-${name}`);
    }
    await client.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    for (const [name, hash] of routes) {
      const row = await audit(hash);
      expect(row.overflow <= 1, `${name}: no horizontal overflow at 390 px (got ${row.overflow}px)`);
    }
    await client.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await evaluate(client, `location.hash = "#/lesson/L01"`);
    await waitFor(client, `Boolean(document.querySelector(".lesson-outcome"))`, 8000);

    /* 10c. Learning aids: Explain quick check, quiz review and teach-back help. */
    const openExplain = async () => {
      await evaluate(client, `document.getElementById("lessonHelpBtn")?.click()`);
      await waitFor(client, `Boolean(document.querySelector(".lh-root [data-lh-dialog]"))`, 8000);
      await evaluate(client, `document.querySelector("[data-lh-mode='explain']")?.click()`);
      await waitFor(client, `Boolean(document.querySelector(".lh-mini-check")) && document.querySelectorAll("[data-lh-mini-opt]").length >= 2`, 6000);
    };
    await openExplain();
    const miniWrong = await evaluate(client, `(() => {
      const want = ${JSON.stringify(normText(MINI_ANSWER))};
      const norm = (value) => String(value || "").replace(/\\s+/g, " ").trim();
      const box = document.querySelector(".lh-mini-check");
      const opts = [...box.querySelectorAll("[data-lh-mini-opt]")];
      const right = opts.find((option) => norm(option.textContent) === want);
      const wrong = opts.find((option) => option !== right);
      if (!right || !wrong) return { found: false, texts: opts.map((option) => norm(option.textContent)) };
      wrong.click();
      const feedback = box.querySelector("[data-lh-mini-feedback]");
      return {
        found: true,
        wrongMarked: wrong.classList.contains("wrong"),
        rightMarked: right.classList.contains("correct"),
        allDisabled: opts.every((option) => option.disabled),
        feedbackClass: feedback.className,
        feedbackHidden: feedback.hidden,
        feedbackText: (feedback.innerText || "").trim(),
        jump: (feedback.querySelector("[data-lh-jump='guide']")?.innerText || "").trim(),
      };
    })()`);
    expect(miniWrong.found, `Explain quick check shows the lesson's understanding question (got ${JSON.stringify((miniWrong.texts || []).slice(0, 3))})`);
    expect(miniWrong.wrongMarked && miniWrong.rightMarked && miniWrong.allDisabled, "a wrong Explain quick-check answer marks the pick, shows the right option and locks the choices");
    expect(!miniWrong.feedbackHidden && /warn/.test(miniWrong.feedbackClass) && miniWrong.feedbackText.startsWith("Not quite.") && miniWrong.feedbackText.length > 25, `Explain quick check explains a wrong answer (got ${JSON.stringify(miniWrong.feedbackText.slice(0, 60))})`);
    expect(/Walk through it/.test(miniWrong.jump), "the quick-check feedback offers the guided walkthrough");
    await evaluate(client, `document.querySelector(".lh-mini-check [data-lh-jump='guide']")?.click()`);
    await waitFor(client, `document.querySelector("[data-lh-mode='guide']")?.getAttribute("aria-selected") === "true" && !document.querySelector(".lh-mini-check")`, 5000);
    expect(true, "the quick-check jump switches the assistant to the guided walkthrough");
    await evaluate(client, `document.querySelector("[data-lh-close]")?.click()`);
    await waitFor(client, `!document.querySelector(".lh-root")`, 4000);
    await openExplain();
    const miniRight = await evaluate(client, `(() => {
      const want = ${JSON.stringify(normText(MINI_ANSWER))};
      const norm = (value) => String(value || "").replace(/\\s+/g, " ").trim();
      const box = document.querySelector(".lh-mini-check");
      const opts = [...box.querySelectorAll("[data-lh-mini-opt]")];
      const right = opts.find((option) => norm(option.textContent) === want);
      if (!right) return { found: false };
      right.click();
      const feedback = box.querySelector("[data-lh-mini-feedback]");
      return {
        found: true,
        rightMarked: right.classList.contains("correct"),
        allDisabled: opts.every((option) => option.disabled),
        feedbackClass: feedback.className,
        feedbackHidden: feedback.hidden,
        feedbackText: (feedback.innerText || "").trim(),
      };
    })()`);
    expect(miniRight.found && miniRight.rightMarked && miniRight.allDisabled, "a correct Explain quick-check answer marks the right option and locks the choices");
    expect(!miniRight.feedbackHidden && /good/.test(miniRight.feedbackClass) && miniRight.feedbackText.startsWith("Correct."), `Explain quick check confirms a correct answer (got ${JSON.stringify(miniRight.feedbackText.slice(0, 60))})`);
    await evaluate(client, `document.querySelector("[data-lh-close]")?.click()`);
    await waitFor(client, `!document.querySelector(".lh-root")`, 4000);

    const quizWrong = await evaluate(client, `(() => {
      const want = ${JSON.stringify(normText(QUIZ_ANSWER))};
      const norm = (value) => String(value || "").replace(/\\s+/g, " ").trim();
      const group = document.querySelector("[data-question='0']");
      const opts = [...group.querySelectorAll(".quiz-opt")];
      const answer = opts.find((option) => norm(option.querySelector("span:last-child")?.textContent) === want);
      const wrong = opts.find((option) => option !== answer);
      if (!answer || !wrong) return { found: false, texts: opts.map((option) => norm(option.textContent)) };
      wrong.click();
      return {
        found: true,
        wrongMarked: wrong.classList.contains("wrong"),
        answerMarked: answer.classList.contains("correct"),
        optionsDisabled: opts.every((option) => option.disabled),
        explainText: (group.querySelector("[data-explain]")?.innerText || "").trim(),
      };
    })()`);
    expect(quizWrong.found, `the lesson quiz shows the L01 question options (got ${JSON.stringify((quizWrong.texts || []).slice(0, 2))})`);
    expect(quizWrong.wrongMarked && quizWrong.answerMarked && quizWrong.optionsDisabled && quizWrong.explainText.startsWith("Not quite."), "a wrong quiz answer marks both options and explains the fix");
    await waitFor(client, `!document.getElementById("quizReview")?.hidden && /Review your last mistakes/.test(document.getElementById("quizReview")?.innerText || "")`, 6000);
    const review = await evaluate(client, `(() => {
      const box = document.getElementById("quizReview");
      return {
        text: (box.innerText || "").trim(),
        items: box.querySelectorAll(".qr-item").length,
        coach: Boolean(document.querySelector(".tool-overlay .rev-coach")),
        quizRetryShown: !document.getElementById("quizRetry")?.hidden,
      };
    })()`);
    expect(review.items === 1 && /Review your last mistakes/.test(review.text) && /1 question to look at again/.test(review.text), `the quiz lists the missed question under Review your last mistakes (got ${JSON.stringify(review.text.slice(0, 90))})`);
    const quizWhyStart = normText(L01.quiz[0].why).slice(0, 24);
    expect(review.text.includes("Correct answer:") && review.text.includes(normText(QUIZ_ANSWER)) && review.text.includes(quizWhyStart), "the review shows the correct answer and the reason");
    expect(review.coach && review.quizRetryShown, "the check analysis opens and Try again is offered after a missed quiz");
    await evaluate(client, `document.querySelector(".tool-overlay [data-close]")?.click()`);
    await waitFor(client, `!document.querySelector(".tool-overlay")`, 4000);
    await evaluate(client, `document.getElementById("quizRetry")?.click()`);
    const retryEnabled = await evaluate(client, `[...document.querySelectorAll("[data-question='0'] .quiz-opt")].every((option) => !option.disabled)`);
    expect(retryEnabled, "Try again unlocks the quiz options");
    const quizRight = await evaluate(client, `(() => {
      const want = ${JSON.stringify(normText(QUIZ_ANSWER))};
      const norm = (value) => String(value || "").replace(/\\s+/g, " ").trim();
      const group = document.querySelector("[data-question='0']");
      const opts = [...group.querySelectorAll(".quiz-opt")];
      const answer = opts.find((option) => norm(option.querySelector("span:last-child")?.textContent) === want);
      if (!answer) return { found: false };
      answer.click();
      return {
        found: true,
        answerMarked: answer.classList.contains("correct"),
        explainText: (group.querySelector("[data-explain]")?.innerText || "").trim(),
      };
    })()`);
    expect(quizRight.found && quizRight.answerMarked && quizRight.explainText.startsWith("Correct."), "a correct retry answer shows the correct explanation");
    await waitFor(client, `document.getElementById("quizReview")?.hidden === true && !document.querySelector("#quizReview .qr-item")`, 6000);
    expect(true, "a perfect check clears the review list");
    await evaluate(client, `document.querySelector(".tool-overlay [data-close]")?.click()`);
    await waitFor(client, `!document.querySelector(".tool-overlay")`, 4000);

    const teachWeak = await evaluate(client, `(() => {
      const input = document.getElementById("teachBackInput");
      input.value = "It is nice.";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      document.getElementById("teachBackCheck")?.click();
      const feedback = document.getElementById("teachBackFeedback");
      const button = feedback?.querySelector("[data-teach-explain]");
      return {
        hidden: feedback?.hidden,
        feedbackClass: feedback?.className || "",
        feedbackText: (feedback?.innerText || "").trim(),
        buttonText: (button?.innerText || "").trim(),
        scorePill: (document.getElementById("tbScore")?.innerText || "").trim(),
      };
    })()`);
    expect(!teachWeak.hidden && /warn/.test(teachWeak.feedbackClass) && /%/.test(teachWeak.feedbackText) && teachWeak.buttonText === "Read the simple explanation", `a weak teach-back answer offers the simple explanation (got ${JSON.stringify(teachWeak.feedbackText.slice(0, 70))} / ${JSON.stringify(teachWeak.buttonText)})`);
    await evaluate(client, `document.querySelector("[data-teach-explain]")?.click()`);
    await waitFor(client, `Boolean(document.querySelector(".lh-root [data-lh-dialog]")) && Boolean(document.querySelector(".lh-explain-grid")) && document.querySelector("[data-lh-mode='explain']")?.getAttribute("aria-selected") === "true"`, 8000);
    const teachExplain = await evaluate(client, `Boolean(document.querySelector(".lh-mini-check"))`);
    expect(teachExplain, "Read the simple explanation opens Explain mode with the quick check");
    await evaluate(client, `document.querySelector("[data-lh-close]")?.click()`);
    await waitFor(client, `!document.querySelector(".lh-root")`, 4000);

    /* 10d. Sidebar collapse handle: tall centred pill with its own side chevron. */
    await evaluate(client, `location.hash = "#/home"`);
    await waitFor(client, `location.hash === "#/home" && document.querySelector("#view")?.classList.contains("page-enter")`, 8000);
    await sleep(500);
    const handle = await evaluate(client, `(() => {
      const toggle = document.getElementById("sidebarToggle");
      const side = document.getElementById("sidebar");
      const arrow = toggle?.querySelector(".sb-arrow");
      const use = arrow?.querySelector("use");
      const tr = toggle ? toggle.getBoundingClientRect() : null;
      const sr = side ? side.getBoundingClientRect() : null;
      const style = toggle ? getComputedStyle(toggle) : null;
      const arrowStyle = arrow ? getComputedStyle(arrow) : null;
      return {
        rect: tr ? { x: tr.left, y: tr.top, w: tr.width, h: tr.height, cx: tr.left + tr.width / 2, cy: tr.top + tr.height / 2 } : null,
        sideRight: sr ? sr.right : 0,
        sideMid: sr ? sr.top + sr.height / 2 : 0,
        radius: style ? parseFloat(style.borderTopLeftRadius) : 0,
        border: style ? style.borderTopWidth : "",
        shadow: style ? style.boxShadow : "",
        display: style ? style.display : "",
        href: use?.getAttribute("href") || use?.getAttribute("xlink:href") || "",
        arrowTransform: arrowStyle ? arrowStyle.transform : "",
        arrowW: arrow ? arrow.getBoundingClientRect().width : 0,
        arrowH: arrow ? arrow.getBoundingClientRect().height : 0,
        compact: document.getElementById("app")?.classList.contains("sb-compact"),
        symbolExists: Boolean(document.getElementById("i-side-chevron")),
      };
    })()`);
    expect(handle.display !== "none" && handle.symbolExists && handle.href === "#i-side-chevron", `the sidebar handle uses its own side-chevron symbol (got ${JSON.stringify({ display: handle.display, href: handle.href, symbol: handle.symbolExists })})`);
    expect(handle.rect && Math.abs(handle.rect.w - 32) <= 2 && Math.abs(handle.rect.h - 78) <= 3 && handle.radius >= handle.rect.w / 2 - 1, `the sidebar handle is a tall pill (got ${JSON.stringify(handle.rect)})`);
    expect(handle.rect && Math.abs(handle.rect.cx - handle.sideRight) <= 1.5, `the handle is centred on the sidebar edge (handle cx ${handle.rect?.cx}, sidebar right ${handle.sideRight})`);
    expect(handle.rect && Math.abs(handle.rect.cy - handle.sideMid) <= 4, `the handle sits at the vertical middle of the sidebar (handle cy ${handle.rect?.cy}, sidebar mid ${handle.sideMid})`);
    expect(/inset/.test(handle.shadow) && (handle.shadow.match(/,/g) || []).length >= 2 && parseFloat(handle.border) >= 1, `the handle has a thin border, a soft shadow and a highlight (got ${JSON.stringify(handle.shadow.slice(0, 100))})`);
    expect(!handle.compact && (handle.arrowTransform === "none" || handle.arrowTransform === "matrix(1, 0, 0, 1, 0, 0)"), `the arrow points left (collapse) while the sidebar is open (got ${JSON.stringify(handle.arrowTransform)})`);
    expect(handle.arrowW >= 10 && handle.arrowW <= 13.5 && Math.abs(handle.arrowW - handle.arrowH) <= 0.6, `the sidebar arrow is small and square, 13 px (got ${handle.arrowW} × ${handle.arrowH})`);
    await shot("sidebar-handle-expanded");
    await click("#sidebarToggle");
    await waitFor(client, `document.getElementById("app")?.classList.contains("sb-compact")`, 4000);
    await sleep(480);
    const collapsed = await evaluate(client, `(() => {
      const toggle = document.getElementById("sidebarToggle");
      const arrow = toggle?.querySelector(".sb-arrow");
      const tr = toggle?.getBoundingClientRect();
      const sr = document.getElementById("sidebar")?.getBoundingClientRect();
      return {
        label: toggle?.getAttribute("aria-label") || "",
        expanded: toggle?.getAttribute("aria-expanded") || "",
        cx: tr ? tr.left + tr.width / 2 : 0,
        sideRight: sr ? sr.right : 0,
        w: tr ? tr.width : 0,
        transform: arrow ? getComputedStyle(arrow).transform : "",
        persist: localStorage.getItem("code-companion.sidebarCompact"),
      };
    })()`);
    expect(/expand/i.test(collapsed.label) && collapsed.expanded === "false" && collapsed.persist === "1", `collapsing the sidebar updates the handle label and saves the state (got ${JSON.stringify(collapsed.label)})`);
    expect(Math.abs(collapsed.cx - collapsed.sideRight) <= 1.5 && Math.abs(collapsed.w - 32) <= 2, `the handle stays on the narrow sidebar edge when collapsed (cx ${collapsed.cx}, right ${collapsed.sideRight})`);
    expect(collapsed.transform.startsWith("matrix(-1") || collapsed.transform.startsWith("matrix(-0.999"), `the arrow turns to point right (expand) when collapsed (got ${JSON.stringify(collapsed.transform)})`);
    await shot("sidebar-handle-collapsed");
    await click("#sidebarToggle");
    await waitFor(client, `!document.getElementById("app")?.classList.contains("sb-compact")`, 4000);
    await sleep(480);
    expect(true, "the handle expands the sidebar again");

    /* 10e. Admin → Support tab and empty state. */
    await evaluate(client, `location.hash = "#/admin/support"`);
    await waitFor(client, `location.hash === "#/admin/support" && Boolean(document.querySelector("[data-admin-tab='support'].is-active")) && Boolean(document.querySelector(".ad-panel"))`, 9000);
    const supportEmpty = await evaluate(client, `(() => ({
      tab: (document.querySelector("[data-admin-tab='support']")?.innerText || "").trim(),
      tabs: document.querySelectorAll("[data-admin-tab]").length,
      text: (document.querySelector(".ad-panel")?.innerText || "").replace(/\\s+/g, " ").trim(),
      empty: Boolean(document.querySelector(".ad-empty")),
    }))()`);
    expect(supportEmpty.tab === "Support" && supportEmpty.tabs >= 8, `Admin has a Support tab (got ${JSON.stringify({ tab: supportEmpty.tab, tabs: supportEmpty.tabs })})`);
    expect(supportEmpty.empty && /No support requests/.test(supportEmpty.text), `Admin → Support shows an empty state before any message is sent (got ${JSON.stringify(supportEmpty.text.slice(0, 80))})`);
    await shot("admin-support-empty");

    /* 10f. Admin → Tests tab: simulated piracy tests, the hidden detection page, case files and audit logging. */
    await evaluate(client, `localStorage.removeItem("code-companion.piracy.cases"); window.__CC_PREVIEW_AUDIT__ = [];`);
    await evaluate(client, `location.hash = "#/admin/tests"`);
    await waitFor(client, `location.hash === "#/admin/tests" && Boolean(document.querySelector("[data-admin-tab='tests'].is-active")) && Boolean(document.querySelector("[data-piracy-tests]"))`, 9000);
    const testsTab = await evaluate(client, `(() => {
      const root = document.querySelector("[data-piracy-tests]");
      const rows = [...document.querySelectorAll("[data-piracy-scenario]")];
      return {
        tab: (document.querySelector("[data-admin-tab='tests']")?.innerText || "").trim(),
        tabs: document.querySelectorAll("[data-admin-tab]").length,
        rows: rows.length,
        ids: rows.map((row) => row.dataset.piracyScenario),
        statuses: rows.map((row) => row.dataset.status),
        summary: (root?.querySelector("[data-piracy-summary]")?.innerText || "").trim(),
        runAll: Boolean(root?.querySelector("[data-piracy-run-all]")),
        empty: Boolean(root?.querySelector("[data-piracy-cases] .ad-empty")),
        text: (root?.innerText || "").replace(/\\s+/g, " "),
      };
    })()`);
    expect(testsTab.tab === "Tests" && testsTab.tabs >= 8, `Admin has a Tests tab (got ${JSON.stringify({ tab: testsTab.tab, tabs: testsTab.tabs })})`);
    expect(testsTab.rows === 7 && ["cracked-file", "wiped-manifest", "forged-shell", "preview-hook", "swapped-key", "forged-approval", "unlock-bypass"].every((id) => testsTab.ids.includes(id)) && testsTab.statuses.every((status) => status === "idle"), `Admin → Tests lists seven simulated piracy tests, all not run yet (got ${JSON.stringify(testsTab.ids)})`);
    expect(/^0 caught/.test(testsTab.summary) && testsTab.runAll && testsTab.empty && /in-memory copy/.test(testsTab.text), `Admin → Tests starts clean with an honest note and a Run all button (got ${JSON.stringify(testsTab.summary)})`);
    await shot("admin-tests");

    await click("[data-piracy-run='cracked-file']");
    await waitFor(client, `document.querySelector("[data-piracy-scenario='cracked-file']")?.dataset.status === "caught"`, 6000);
    const caughtRow = await evaluate(client, `(() => {
      const row = document.querySelector("[data-piracy-scenario='cracked-file']");
      return {
        status: row?.dataset.status,
        label: (row?.querySelector("[data-piracy-status]")?.innerText || "").trim(),
        detail: (row?.querySelector("[data-piracy-detail]")?.innerText || "").trim(),
        hidden: Boolean(row?.querySelector("[data-piracy-detail]")?.hidden),
        summary: (document.querySelector("[data-piracy-summary]")?.innerText || "").trim(),
      };
    })()`);
    expect(caughtRow.status === "caught" && caughtRow.label.toLowerCase() === "caught" && !caughtRow.hidden && /app files differ from the build manifest/.test(caughtRow.detail) && /^1 caught/.test(caughtRow.summary), `the cracked app file test is caught by the app-file detector (got ${JSON.stringify(caughtRow)})`);
    await waitFor(client, `location.hash.startsWith("#/detected?case=") && Boolean(document.querySelector("[data-detected-page]"))`, 6000);
    await sleep(420);
    const detected = await evaluate(client, `(() => {
      const page = document.querySelector("[data-detected-page]");
      const text = (page?.innerText || "").replace(/\\s+/g, " ");
      const links = [...(page?.querySelectorAll(".pd-actions a") || [])].map((a) => a.getAttribute("href"));
      const ids = {};
      document.querySelectorAll("[id]").forEach((el) => { ids[el.id] = (ids[el.id] || 0) + 1; });
      const unnamed = [...document.querySelectorAll("#view button, #view a[href]")]
        .filter((el) => el.getClientRects().length && !((el.getAttribute("aria-label") || "").trim() || el.innerText.trim() || (el.getAttribute("title") || "").trim()))
        .map((el) => el.outerHTML.slice(0, 80));
      return {
        hash: location.hash,
        caseId: page?.dataset.caseId || "",
        name: (page?.querySelector("[data-detected-name]")?.innerText || "").trim(),
        text,
        links,
        overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
        dupIds: Object.keys(ids).filter((id) => ids[id] > 1),
        unnamed,
      };
    })()`);
    const caseId = detected.caseId;
    expect(/^CC-[A-Z0-9]{6}$/.test(caseId) && detected.hash === "#/detected?case=" + caseId, `a caught test opens the hidden detection page with its case id (got ${JSON.stringify({ caseId, hash: detected.hash })})`);
    expect(detected.name === "Owner" && /You have been detected/i.test(detected.text) && /Piracy detected/i.test(detected.text) && /@owner/.test(detected.text) && /Simulated piracy test/i.test(detected.text), `the detection page names the signed-in person and states the detection (got ${JSON.stringify(detected.text.slice(0, 140))})`);
    expect(/App files/i.test(detected.text) && /app files differ from the build manifest/i.test(detected.text) && /Cracked app file/i.test(detected.text) && /piracy\.detected/i.test(detected.text) && /Nothing was sent over the internet/i.test(detected.text), `the detection page shows the detector evidence and that the case was logged locally (got ${JSON.stringify(detected.text.slice(0, 240))})`);
    expect(["#/admin/tests", "#/admin/activity", "#/home"].every((href) => detected.links.includes(href)), `the detection page links back to Tests, Activity and Home (got ${detected.links.join(", ")})`);
    expect(detected.dupIds.length === 0 && detected.unnamed.length === 0 && detected.overflow <= 1, `the detection page has clean markup at 1280 px (dups ${detected.dupIds.join(",")}, unnamed ${detected.unnamed.length}, overflow ${detected.overflow})`);
    await shot("detected-page");
    const savedCase = await evaluate(client, `(() => { try { return JSON.parse(localStorage.getItem("code-companion.piracy.cases") || "null"); } catch { return null; } })()`);
    expect(Array.isArray(savedCase) && savedCase.length === 1 && savedCase[0].id === caseId && savedCase[0].simulated === true && savedCase[0].name === "Owner" && savedCase[0].username === "owner" && savedCase[0].testId === "cracked-file" && savedCase[0].appVersion === "2.9.0", `the caught test saves a case file on this PC (got ${JSON.stringify(savedCase && savedCase[0])})`);
    const auditAfterOne = await evaluate(client, `window.__CC_PREVIEW_AUDIT__ || []`);
    expect(auditAfterOne.length === 1 && auditAfterOne[0]?.event === "piracy.detected" && auditAfterOne[0]?.token === "preview-token" && auditAfterOne[0]?.ok === true && String(auditAfterOne[0]?.detail || "").includes(caseId), `the caught case is written to the audit log with the case id (got ${JSON.stringify(auditAfterOne[0])})`);

    /* 10f-2. Recent cases, Run all tests, and the redirect to the first new case. */
    await evaluate(client, `location.hash = "#/admin/tests"`);
    await waitFor(client, `location.hash === "#/admin/tests" && Boolean(document.querySelector("[data-piracy-case]"))`, 9000);
    const casesList = await evaluate(client, `(() => ({
      count: document.querySelectorAll("[data-piracy-case]").length,
      href: document.querySelector("[data-piracy-case]")?.getAttribute("href") || "",
      text: (document.querySelector("[data-piracy-case]")?.innerText || "").replace(/\\s+/g, " ").trim(),
    }))()`);
    expect(casesList.count === 1 && casesList.href === "#/detected?case=" + caseId && /Owner/.test(casesList.text) && casesList.text.includes(caseId), `Admin → Tests lists the saved case and links to it (got ${JSON.stringify(casesList)})`);
    await click("[data-piracy-run-all]");
    await waitFor(client, `location.hash.startsWith("#/detected?case=") && Boolean(document.querySelector("[data-detected-page]"))`, 12000);
    await sleep(420);
    const afterAll = await evaluate(client, `(() => {
      let cases = [];
      try { cases = JSON.parse(localStorage.getItem("code-companion.piracy.cases") || "[]"); } catch { cases = []; }
      if (!Array.isArray(cases)) cases = [];
      const page = document.querySelector("[data-detected-page]");
      return {
        hash: location.hash,
        caseId: page?.dataset.caseId || "",
        count: cases.length,
        firstId: cases[0]?.id || "",
        firstTest: cases[0]?.testId || "",
        crackedId: cases.find((item) => item.testId === "cracked-file")?.id || "",
        tests: [...new Set(cases.slice(0, 7).map((item) => item.testId))],
        audits: (window.__CC_PREVIEW_AUDIT__ || []).filter((entry) => entry && entry.event === "piracy.detected").length,
        name: (page?.querySelector("[data-detected-name]")?.innerText || "").trim(),
      };
    })()`);
    expect(afterAll.count === 8 && ["cracked-file", "wiped-manifest", "forged-shell", "preview-hook", "swapped-key", "forged-approval", "unlock-bypass"].every((id) => afterAll.tests.includes(id)), `Run all tests catches all seven simulated pirates and keeps the earlier case (got ${JSON.stringify({ count: afterAll.count, tests: afterAll.tests })})`);
    expect(afterAll.audits === 8 && afterAll.firstTest === "unlock-bypass" && afterAll.crackedId && afterAll.crackedId !== caseId && afterAll.caseId === afterAll.crackedId && afterAll.hash === "#/detected?case=" + afterAll.caseId && afterAll.name === "Owner", `Run all logs every caught case and opens the first new detection (got ${JSON.stringify({ audits: afterAll.audits, firstTest: afterAll.firstTest, caseId: afterAll.caseId, crackedId: afterAll.crackedId })})`);

    /* 10f-3. The hidden page stays hidden without a valid caught case. */
    await evaluate(client, `location.hash = "#/detected"`);
    await waitFor(client, `location.hash === "#/home" && !document.querySelector("[data-detected-page]") && document.querySelector("#view")?.innerText.trim().length > 40`, 8000);
    const guardNoCase = await evaluate(client, `(() => ({ hash: location.hash, detected: Boolean(document.querySelector("[data-detected-page]")), home: Boolean(document.querySelector("[data-nav='home']")?.classList.contains("active")) }))()`);
    expect(guardNoCase.hash === "#/home" && !guardNoCase.detected && guardNoCase.home, `visiting #/detected without a case goes Home (got ${JSON.stringify(guardNoCase)})`);
    await evaluate(client, `location.hash = "#/detected?case=CC-ZZZZZZ"`);
    await sleep(350);
    await waitFor(client, `location.hash === "#/home" && !document.querySelector("[data-detected-page]") && document.querySelector("#view")?.innerText.trim().length > 40`, 8000);
    const guardFakeCase = await evaluate(client, `(() => ({ hash: location.hash, detected: Boolean(document.querySelector("[data-detected-page]")), home: Boolean(document.querySelector("[data-nav='home']")?.classList.contains("active")) }))()`);
    expect(guardFakeCase.hash === "#/home" && !guardFakeCase.detected && guardFakeCase.home, `visiting #/detected with an unknown case goes Home (got ${JSON.stringify(guardFakeCase)})`);

    /* 10f-4. The detection page fits a 390 px screen. */
    await client.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await evaluate(client, `location.hash = ${JSON.stringify("#/detected?case=" + afterAll.firstId)}`);
    await waitFor(client, `location.hash.startsWith("#/detected?case=") && Boolean(document.querySelector("[data-detected-page]"))`, 8000);
    await sleep(450);
    const mobileDetected = await evaluate(client, `(() => {
      const page = document.querySelector("[data-detected-page]");
      const card = page?.querySelector(".pd-card")?.getBoundingClientRect();
      return {
        overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
        fits: Boolean(card && card.left >= -1 && card.right <= innerWidth + 1),
        rect: card ? { left: Math.round(card.left), right: Math.round(card.right) } : null,
        name: (page?.querySelector("[data-detected-name]")?.innerText || "").trim(),
      };
    })()`);
    expect(mobileDetected.overflow <= 1 && mobileDetected.fits && mobileDetected.name === "Owner", `the detection page fits a 390 px screen (${JSON.stringify(mobileDetected)})`);
    await shot("detected-page-phone");
    await client.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

    /* 10f-5. Clear cases removes the saved case files. */
    await evaluate(client, `location.hash = "#/admin/tests"`);
    await waitFor(client, `location.hash === "#/admin/tests" && Boolean(document.querySelector("[data-piracy-tests]")) && Boolean(document.querySelector("[data-piracy-case]"))`, 9000);
    await click("[data-piracy-clear]");
    await waitFor(client, `Boolean(document.querySelector("[data-piracy-cases] .ad-empty"))`, 4000);
    const cleared = await evaluate(client, `(() => ({ stored: localStorage.getItem("code-companion.piracy.cases"), empty: Boolean(document.querySelector("[data-piracy-cases] .ad-empty")), cases: document.querySelectorAll("[data-piracy-case]").length }))()`);
    expect(cleared.stored === null && cleared.empty && cleared.cases === 0, `Clear cases removes the saved case files (got ${JSON.stringify(cleared)})`);

    /* 10g. Eight vibes, the System check card and the licence key Hide/Show switch. */
    await evaluate(client, `location.hash = "#/settings"`);
    await waitFor(client, `location.hash === "#/settings" && document.querySelectorAll("[data-vibe]").length >= 8 && Boolean(document.querySelector("#set-check .syscheck-row"))`, 9000);
    const vibes = await evaluate(client, `(() => [...document.querySelectorAll("[data-vibe]")].map((button) => button.dataset.vibe))()`);
    expect(vibes.length === 8 && ["studio", "midnight", "paper", "neon", "ocean", "sakura", "forest", "ember"].every((id) => vibes.includes(id)), `Settings shows eight vibes (got ${vibes.join(",")})`);
    await click('[data-vibe="ocean"]');
    await waitFor(client, `document.querySelector('[data-vibe="ocean"]')?.classList.contains("active")`, 5000);
    await sleep(120);
    const ocean = await evaluate(client, `(() => {
      const saved = JSON.parse(localStorage.getItem("code-companion.v1") || "{}").settings || {};
      return { vibe: saved.vibe, theme: document.documentElement.dataset.theme, bg: document.documentElement.dataset.bg, accent: document.documentElement.dataset.accent, font: document.documentElement.dataset.font, active: document.querySelector('[data-vibe="ocean"]')?.classList.contains("active") };
    })()`);
    expect(ocean.active && ocean.theme === "dark" && ocean.bg === "tide" && ocean.accent === "cyan" && ocean.font === "clean", `picking the Ocean vibe applies its theme, background, accent and typeface (got ${JSON.stringify(ocean)})`);
    await evaluate(client, `document.getElementById("set-check")?.scrollIntoView({ block: "center" })`);
    await sleep(300);
    await shot("settings-system-check");
    const sysCard = await evaluate(client, `(() => {
      const card = document.getElementById("set-check");
      return {
        rows: card ? card.querySelectorAll(".syscheck-row").length : 0,
        statuses: card ? [...card.querySelectorAll(".syscheck-row")].map((row) => row.dataset.status) : [],
        summary: (card?.querySelector("[data-syscheck-summary]")?.innerText || "").trim(),
        run: Boolean(card?.querySelector("[data-startup-run]")),
        text: (card?.innerText || "").replace(/\\s+/g, " "),
        navHasCheck: [...document.querySelectorAll(".settings-nav [data-jump]")].some((button) => button.dataset.jump === "set-check"),
      };
    })()`);
    expect(sysCard.rows === 5 && sysCard.statuses.every((status) => status === "ok") && sysCard.run && sysCard.navHasCheck, `Settings has a System check card with five passed checks (got ${JSON.stringify({ rows: sysCard.rows, statuses: sysCard.statuses, run: sysCard.run })})`);
    expect(/build manifest/.test(sysCard.text) && /Refine AI stays locked/.test(sysCard.text) && /no network calls/.test(sysCard.text), "the System check card explains what it verifies and what a failed check does");
    await click("[data-startup-run]");
    await waitFor(client, `(() => { const button = document.querySelector("[data-startup-run]"); const summary = document.querySelector("[data-syscheck-summary]"); return Boolean(button) && !button.disabled && /All checks passed/.test(summary?.innerText || ""); })()`, 9000);
    const rerun = await evaluate(client, `(() => ({ rows: document.querySelectorAll("#set-check .syscheck-row").length, statuses: [...document.querySelectorAll("#set-check .syscheck-row")].map((row) => row.dataset.status), summary: (document.querySelector("#set-check [data-syscheck-summary]")?.innerText || "").trim() }))()`);
    expect(rerun.rows === 5 && rerun.statuses.every((status) => status === "ok") && /All checks passed/.test(rerun.summary), `Run check again re-runs the launch check (got ${JSON.stringify(rerun.summary)})`);
    await click('[data-vibe="studio"]');
    await waitFor(client, `document.querySelector('[data-vibe="studio"]')?.classList.contains("active")`, 5000);
    await evaluate(client, `location.hash = "#/lesson/L01"`);
    await waitFor(client, `location.hash === "#/lesson/L01" && Boolean(document.querySelector(".lesson-outcome"))`, 8000);

    /* 10h. 2.9.0 polish interactions: course search, revision filter, help tools, admin filters/search and copy-case state. */
    await evaluate(client, `location.hash = "#/course"`);
    await waitFor(client, `location.hash === "#/course" && Boolean(document.querySelector("#courseSearch"))`, 6000);
    await evaluate(client, `(() => { const input = document.querySelector("#courseSearch"); input.value = "loops"; input.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await sleep(160);
    const courseSearch = await evaluate(client, `(() => ({ line: (document.querySelector("#courseResultLine")?.innerText || "").replace(/\\s+/g, " "), cards: document.querySelectorAll(".lesson-list > *").length, clear: Boolean(document.querySelector("#courseClear")) && !document.querySelector("#courseClear").hidden }))()`);
    expect(/Showing/i.test(courseSearch.line) && courseSearch.cards > 0 && courseSearch.cards < 44 && courseSearch.clear, `Course search filters lessons and shows a result line (got ${JSON.stringify(courseSearch)})`);
    await evaluate(client, `(() => { const input = document.querySelector("#courseSearch"); input.value = "zzzznotalesson"; input.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await sleep(120);
    const courseEmpty = await evaluate(client, `Boolean(document.querySelector("#view .cl-empty"))`);
    expect(courseEmpty, "Course search shows an empty state when nothing matches");
    await evaluate(client, `(() => { const input = document.querySelector("#courseSearch"); input.value = ""; input.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await sleep(120);

    await evaluate(client, `location.hash = "#/revision"`);
    await waitFor(client, `location.hash === "#/revision" && document.querySelectorAll("[data-hw-status]").length >= 3 && Boolean(document.querySelector(".hw-grid"))`, 6000);
    const hwAll = await evaluate(client, `document.querySelectorAll(".hw-grid .hw-card").length`);
    await evaluate(client, `document.querySelector('[data-hw-status="passed"]').click()`);
    await sleep(180);
    const hwPassed = await evaluate(client, `(() => ({ cards: document.querySelectorAll(".hw-grid .hw-card").length, empty: Boolean(document.querySelector("#view .cl-empty")) }))()`);
    expect(hwAll > 0 && hwPassed.cards === 0 && hwPassed.empty, `Revision status filter shows the honest empty state for Passed with no passes (got ${JSON.stringify({ hwAll, hwPassed })})`);
    await evaluate(client, `document.querySelector('[data-hw-status="all"]').click()`);
    await sleep(150);
    const hwBack = await evaluate(client, `document.querySelectorAll(".hw-grid .hw-card").length`);
    expect(hwBack === hwAll, `Revision All filter restores every assignment (got ${hwBack} of ${hwAll})`);

    await evaluate(client, `location.hash = "#/help"`);
    await waitFor(client, `location.hash === "#/help" && Boolean(document.querySelector("#glossarySearch")) && document.querySelectorAll("details.hint-item").length > 0`, 6000);
    await evaluate(client, `document.querySelector('[data-faq="open"]').click()`);
    await sleep(80);
    const faqOpen = await evaluate(client, `(() => ({ total: document.querySelectorAll("details.hint-item").length, open: document.querySelectorAll("details.hint-item[open]").length }))()`);
    expect(faqOpen.total > 0 && faqOpen.open === faqOpen.total, `Help Expand all opens every FAQ (got ${JSON.stringify(faqOpen)})`);
    await evaluate(client, `document.querySelector('[data-faq="close"]').click()`);
    await sleep(80);
    const faqClosed = await evaluate(client, `document.querySelectorAll("details.hint-item[open]").length`);
    expect(faqClosed === 0, `Help Collapse all closes every FAQ (got ${faqClosed})`);
    await evaluate(client, `(() => { const input = document.querySelector("#glossarySearch"); input.value = "loop"; input.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await sleep(120);
    const glos = await evaluate(client, `(() => ({ count: (document.querySelector("#glossaryCount")?.innerText || "").trim(), shown: [...document.querySelectorAll("#glossaryList [data-term]")].filter((row) => !row.hidden).length }))()`);
    expect(/of \d+ terms/.test(glos.count) && glos.shown > 0, `Help glossary filter updates the live count (got ${JSON.stringify(glos)})`);
    await evaluate(client, `(() => { const input = document.querySelector("#glossarySearch"); input.value = ""; input.dispatchEvent(new Event("input", { bubbles: true })); })()`);

    await evaluate(client, `location.hash = "#/admin/activity"`);
    await waitFor(client, `location.hash === "#/admin/activity" && Boolean(document.querySelector("[data-audit-filter]")) && document.querySelectorAll("[data-audit-list] [data-search]").length > 0`, 7000);
    const actAll = await evaluate(client, `(() => ({ rows: document.querySelectorAll("[data-audit-list] [data-search]").length, tones: document.querySelectorAll("[data-audit-tone]").length, count: (document.querySelector("[data-audit-count]")?.innerText || "") }))()`);
    expect(actAll.rows > 0 && actAll.tones === 4 && /Showing \d+ of \d+/.test(actAll.count), `Admin Activity shows tone chips and a live count (got ${JSON.stringify(actAll)})`);
    await evaluate(client, `(() => { const input = document.querySelector("[data-audit-filter]"); input.value = "zzzznoevent"; input.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await sleep(120);
    const actEmpty = await evaluate(client, `(() => ({ visible: [...document.querySelectorAll("[data-audit-list] [data-search]")].filter((row) => !row.hidden).length, emptyShown: Boolean(document.querySelector("[data-audit-empty]")) && !document.querySelector("[data-audit-empty]").hidden, copyDisabled: Boolean(document.querySelector("[data-audit-copy]")?.disabled) }))()`);
    expect(actEmpty.visible === 0 && actEmpty.emptyShown && actEmpty.copyDisabled, `Admin Activity search shows the empty state and disables Copy shown (got ${JSON.stringify(actEmpty)})`);
    await evaluate(client, `(() => { const input = document.querySelector("[data-audit-filter]"); input.value = ""; input.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await sleep(100);
    await evaluate(client, `document.querySelector('[data-audit-tone="bad"]')?.click()`);
    await sleep(100);
    const actBad = await evaluate(client, `(() => ({ active: document.querySelector('[data-audit-tone="bad"]')?.classList.contains("is-active"), all: document.querySelectorAll("[data-audit-list] [data-search]").length, visible: [...document.querySelectorAll("[data-audit-list] [data-search]")].filter((row) => !row.hidden).length }))()`);
    expect(actBad.active && actBad.visible <= actBad.all, `Admin Activity tone filter narrows the list (got ${JSON.stringify(actBad)})`);

    await evaluate(client, `location.hash = "#/admin/people"`);
    await waitFor(client, `location.hash === "#/admin/people" && Boolean(document.querySelector("[data-person-filter]")) && document.querySelectorAll("tr[data-person]").length > 0`, 7000);
    await evaluate(client, `(() => { const input = document.querySelector("[data-person-filter]"); input.value = "zzzznoperson"; input.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await sleep(120);
    const peopleEmpty = await evaluate(client, `(() => ({ shown: [...document.querySelectorAll("tr[data-person]")].filter((row) => !row.hidden).length, emptyShown: Boolean(document.querySelector("[data-person-empty]")) && !document.querySelector("[data-person-empty]").hidden, count: (document.querySelector("[data-person-count]")?.innerText || "").trim() }))()`);
    expect(peopleEmpty.shown === 0 && peopleEmpty.emptyShown && /^Showing 0 of \d+/.test(peopleEmpty.count), `Admin People search shows the empty state and count (got ${JSON.stringify(peopleEmpty)})`);
    await evaluate(client, `(() => { const input = document.querySelector("[data-person-filter]"); input.value = "owner"; input.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await sleep(120);
    const peopleOwner = await evaluate(client, `[...document.querySelectorAll("tr[data-person]")].filter((row) => !row.hidden).length`);
    expect(peopleOwner >= 1, `Admin People search finds the owner account (got ${peopleOwner})`);
    await evaluate(client, `(() => { const input = document.querySelector("[data-person-filter]"); input.value = ""; input.dispatchEvent(new Event("input", { bubbles: true })); })()`);

    await evaluate(client, `location.hash = "#/admin/tests"`);
    await waitFor(client, `location.hash === "#/admin/tests" && Boolean(document.querySelector("[data-admin-tab='tests'].is-active")) && Boolean(document.querySelector("[data-piracy-copy]"))`, 7000);
    const testsExtra = await evaluate(client, `(() => ({ copyDisabled: Boolean(document.querySelector("[data-piracy-copy]")?.disabled), labels: [...document.querySelectorAll("[data-piracy-run]")].map((button) => button.getAttribute("aria-label") || "") }))()`);
    expect(testsExtra.copyDisabled && testsExtra.labels.length === 7 && testsExtra.labels.every((label) => /^Run .+ test$/.test(label)), `Tests tab disables Copy latest case without saved cases and gives each Run button a unique name (got ${JSON.stringify(testsExtra)})`);

    /* 10m. Godot lesson flow: real practice ticks, exercises, video fallback and journey sync. */
    const g20 = GODOT_LESSONS.find((lesson) => lesson.id === "G20");
    const g20Picks = videosForLesson("G20");
    const g20Primary = g20Picks[0] || null;
    const g20Alt = g20Picks[1] || null;
    const choiceExerciseIndex = g20.exercises.findIndex((item) => Array.isArray(item.options) && item.options.length > 0);
    const openExerciseIndex = g20.exercises.findIndex((item) => Array.isArray(item.options) && item.options.length === 0);
    expect(Boolean(g20 && g20Primary && g20.exercises.length >= 6 && choiceExerciseIndex >= 0 && openExerciseIndex >= 0), "G20 fixture has exercises and a primary video");
    await evaluate(client, `location.hash = "#/lesson/G20"`);
    await waitFor(client, `location.hash === "#/lesson/G20" && Boolean(document.querySelector(".gd-practice")) && Boolean(document.querySelector("[data-gd-video-panel]")) && document.querySelectorAll("[data-gd-ex]").length >= ${g20.exercises.length}`, 10000);
    const g20View = await evaluate(client, `(() => {
      const panel = document.querySelector("[data-gd-video-panel]");
      const links = panel ? [...panel.querySelectorAll("a[href]")].map((a) => a.getAttribute("href") || "") : [];
      return {
        hash: location.hash,
        title: (document.querySelector(".lesson-title")?.innerText || document.querySelector("#view h1")?.innerText || "").trim(),
        outcome: (document.querySelector(".lesson-outcome")?.innerText || "").trim(),
        exercises: document.querySelectorAll("[data-gd-ex]").length,
        creates: document.querySelectorAll('[data-gd-ex][data-ex-type="create"]').length,
        videoName: (panel?.querySelector(".gd-video-name")?.innerText || "").trim(),
        panelText: panel ? panel.innerText : "",
        links,
        loadButton: Boolean(panel?.querySelector("[data-gd-video-load]")),
        fallbackBox: Boolean(panel?.querySelector("[data-gd-video-fallback]")),
        originalHref: panel?.querySelector(".gd-video-original")?.getAttribute("href") || "",
        checks: document.querySelectorAll("[data-gd-mark]").length,
      };
    })()`);
    expect(g20View.hash === "#/lesson/G20" && /understanding variables/i.test(g20View.title) && /You can /.test(g20View.outcome), `Godot lesson G20 renders its title and outcome (got ${JSON.stringify({ title: g20View.title, outcome: g20View.outcome.slice(0, 40) })})`);
    expect(g20View.exercises === g20.exercises.length && g20View.creates >= 1, `Godot lesson G20 shows every exercise, including a create task (got ${g20View.exercises} cards, ${g20View.creates} create)`);
    expect(g20View.checks === g20.practice.checks.length && g20View.checks >= 3, `Godot lesson G20 shows its practice checks (got ${g20View.checks})`);
    const primaryBits = [g20Primary.title, g20Primary.channel, g20Primary.duration].filter(Boolean);
    expect(Boolean(g20View.loadButton && g20View.fallbackBox && g20View.originalHref === g20Primary.url), `Godot video panel has the primary embed, load button and original link (got ${g20View.originalHref})`);
    expect(g20View.videoName.includes(g20Primary.title) && primaryBits.every((bit) => g20View.panelText.includes(bit)), `Godot video panel shows the primary title, channel and duration (got ${JSON.stringify(g20View.videoName)})`);
    expect(Boolean(g20Alt && g20View.links.includes(g20Alt.url) && g20View.panelText.includes(g20Alt.title)), "Godot video panel lists the alternate pick with its own YouTube link");
    await shot("lesson-G20-godot");

    const choiceAnswer = g20.exercises[choiceExerciseIndex].answer;
    const choiceClicked = await click(`[data-gd-ex="${choiceExerciseIndex}"] [data-gd-ex-opt="${choiceAnswer}"]`);
    await waitFor(client, `document.querySelector('[data-gd-ex="${choiceExerciseIndex}"]')?.dataset.exState === "done" && document.querySelector('[data-gd-ex="${choiceExerciseIndex}"] [data-gd-ex-feedback]')?.hidden === false`, 5000);
    const choiceState = await evaluate(client, `(() => {
      const card = document.querySelector('[data-gd-ex="${choiceExerciseIndex}"]');
      return {
        status: (card?.querySelector("[data-gd-ex-status]")?.innerText || "").trim(),
        feedback: (card?.querySelector("[data-gd-ex-feedback]")?.innerText || "").trim(),
        picked: card?.querySelector('[data-gd-ex-opt="${choiceAnswer}"]')?.classList.contains("is-correct") || false,
      };
    })()`);
    expect(choiceClicked && choiceState.status === "Correct" && choiceState.picked && /Correct\./i.test(choiceState.feedback), `a correct Godot choice exercise gives real feedback (got ${JSON.stringify(choiceState)})`);
    const openClicked = await click(`[data-gd-ex="${openExerciseIndex}"] [data-gd-ex-reveal]`);
    await waitFor(client, `document.querySelector('[data-gd-ex="${openExerciseIndex}"] [data-gd-ex-sample]')?.hidden === false`, 4000);
    const openState = await evaluate(client, `(() => {
      const card = document.querySelector('[data-gd-ex="${openExerciseIndex}"]');
      return {
        status: (card?.querySelector("[data-gd-ex-status]")?.innerText || "").trim(),
        sample: (card?.querySelector("[data-gd-ex-sample]")?.innerText || "").trim(),
        revealHidden: Boolean(card?.querySelector("[data-gd-ex-reveal]")?.hidden),
      };
    })()`);
    expect(openClicked && openState.revealHidden && openState.sample.length > 12 && /Sample shown/i.test(openState.status), `an open Godot exercise reveals its sample answer (got ${JSON.stringify({ status: openState.status, sample: openState.sample.slice(0, 50) })})`);
    const tickedPractice = await evaluate(client, `(() => {
      const boxes = [...document.querySelectorAll("[data-gd-mark]")];
      boxes.forEach((box) => { if (!box.checked) box.click(); });
      return { total: boxes.length, checked: boxes.filter((box) => box.checked).length };
    })()`);
    expect(tickedPractice.total === g20.practice.checks.length && tickedPractice.checked === tickedPractice.total, `all G20 practice checks tick (got ${JSON.stringify(tickedPractice)})`);
    await waitFor(client, `(() => {
      const count = document.querySelector("[data-gd-count]")?.textContent || "";
      return count.includes("${tickedPractice.total} of ${tickedPractice.total}") && document.querySelector(".gd-practice")?.classList.contains("is-done") && document.querySelector('.fc-row[data-fc="practice"]')?.classList.contains("done") && document.querySelector('[data-journey="practice"]')?.classList.contains("done");
    })()`, 6000);
    const practiceUi = await evaluate(client, `(() => ({
      count: (document.querySelector("[data-gd-count]")?.textContent || "").trim(),
      fc: document.querySelector('.fc-row[data-fc="practice"]')?.classList.contains("done") || false,
      fcRun: document.querySelector('.fc-row[data-fc="run"]')?.classList.contains("done") || false,
      journey: document.querySelector('[data-journey="practice"]')?.classList.contains("done") || false,
    }))()`);
    expect(practiceUi.fc && practiceUi.journey && practiceUi.fcRun, `Godot practice ticks update the finish checklist and journey step (got ${JSON.stringify(practiceUi)})`);

    const storedG20Check = `(() => {
      const find = (value, depth = 0) => {
        if (!value || typeof value !== "object" || depth > 6) return null;
        if (value.godotSteps && value.journey) return { godotSteps: value.godotSteps, journey: value.journey };
        for (const child of Object.values(value)) {
          const hit = find(child, depth + 1);
          if (hit) return hit;
        }
        return null;
      };
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        let parsed = null;
        try { parsed = JSON.parse(localStorage.getItem(key) || "null"); } catch { /* not JSON */ }
        const hit = parsed ? find(parsed) : null;
        if (hit) {
          const stepsDone = Array.isArray(hit.godotSteps.G20) && hit.godotSteps.G20.length >= ${g20.practice.checks.length} && hit.godotSteps.G20.slice(0, ${g20.practice.checks.length}).every(Boolean);
          const journeyDone = hit.journey.G20?.practice === true;
          if (stepsDone && journeyDone) return { key, stepsDone, journeyDone };
          return null;
        }
      }
      return null;
    })()`;
    try { await waitFor(client, storedG20Check, 5000); } catch { /* read the result below for the failure message */ }
    const storedG20 = await evaluate(client, storedG20Check);
    expect(Boolean(storedG20 && storedG20.stepsDone && storedG20.journeyDone), `Godot practice ticks and journey progress are saved in localStorage (got ${JSON.stringify(storedG20)})`);
    await evaluate(client, `location.hash = "#/godot"`);
    await waitFor(client, `location.hash === "#/godot" && Boolean(document.querySelector("#view")?.innerText.trim().length > 80)`, 8000);
    await evaluate(client, `location.hash = "#/lesson/G20"`);
    await waitFor(client, `location.hash === "#/lesson/G20" && Boolean(document.querySelector(".gd-practice")) && document.querySelectorAll("[data-gd-mark]").length === ${g20.practice.checks.length}`, 9000);
    const persisted = await evaluate(client, `(() => ({
      checked: document.querySelectorAll("[data-gd-mark]:checked").length,
      total: document.querySelectorAll("[data-gd-mark]").length,
      done: document.querySelector(".gd-practice")?.classList.contains("is-done") || false,
      count: (document.querySelector("[data-gd-count]")?.textContent || "").trim(),
      fc: document.querySelector('.fc-row[data-fc="practice"]')?.classList.contains("done") || false,
      journey: document.querySelector('[data-journey="practice"]')?.classList.contains("done") || false,
    }))()`);
    expect(persisted.checked === persisted.total && persisted.done && persisted.fc && persisted.journey, `Godot practice progress survives leaving and reopening the lesson (got ${JSON.stringify(persisted)})`);
    const offlineClicked = await evaluate(client, `(() => {
      Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
      const button = document.querySelector("[data-gd-video-load]");
      if (!button) return false;
      button.click();
      return true;
    })()`);
    await waitFor(client, `(() => {
      const fallback = document.querySelector("[data-gd-video-fallback]");
      const stage = document.querySelector("[data-gd-video-stage]");
      const message = document.querySelector("[data-gd-video-msg]");
      return Boolean(fallback) && !fallback.hidden && Boolean(message) && /offline/i.test(message.textContent || "") && (!stage || stage.hidden) && !document.querySelector(".gd-video-frame");
    })()`, 5000);
    const offlineVideo = await evaluate(client, `(() => {
      const fallback = document.querySelector("[data-gd-video-fallback]");
      const message = document.querySelector("[data-gd-video-msg]");
      const original = document.querySelector(".gd-video-original")?.getAttribute("href") || "";
      delete navigator.onLine;
      return {
        message: (message?.textContent || "").trim(),
        fallbackVisible: Boolean(fallback) && !fallback.hidden,
        frame: Boolean(document.querySelector(".gd-video-frame")),
        original,
      };
    })()`);
    expect(offlineClicked && offlineVideo.fallbackVisible && /offline/i.test(offlineVideo.message) && !offlineVideo.frame && offlineVideo.original === g20Primary.url, `an offline video load shows the honest fallback and original link (got ${JSON.stringify(offlineVideo)})`);

    /* 10n. Godot project flow: real files, pack download, static checks and completion gating. */
    const statsProject = PROJECTS.find((project) => project.id === "g-player-stats");
    expect(Boolean(statsProject && statsProject.files.length >= 3 && (statsProject.staticChecks || []).length >= 3), "g-player-stats fixture has files and static checks");
    await evaluate(client, `localStorage.removeItem("code-companion.projects.v1"); location.hash = "#/home"`);
    await waitFor(client, `location.hash === "#/home" && Boolean(document.querySelector("#view")?.innerText.trim().length > 40)`, 8000);
    await evaluate(client, `location.hash = "#/projects"`);
    await waitFor(client, `location.hash === "#/projects" && Boolean(document.querySelector('[data-action="open"][data-id="g-player-stats"]'))`, 9000);
    await click('[data-action="open"][data-id="g-player-stats"]');
    await waitFor(client, `Boolean(document.querySelector('[data-project="g-player-stats"]')) && Boolean(document.querySelector("#projGodotCode")) && Boolean(document.querySelector("#projGodotCheckBtn"))`, 9000);
    const projectView = await evaluate(client, `(() => {
      const files = [...document.querySelectorAll(".proj-godot-files details summary")].map((el) => el.textContent.trim());
      const firstCode = document.querySelector(".proj-godot-files details pre")?.innerText || "";
      const notices = [...document.querySelectorAll(".proj-notice")].map((el) => el.innerText).join(" ");
      return {
        id: document.querySelector("[data-project]")?.getAttribute("data-project") || "",
        files,
        firstCode,
        notices,
        packButton: Boolean(document.querySelector('[data-action="download-pack"]')),
        checkButton: Boolean(document.querySelector("#projGodotCheckBtn")),
        milestones: document.querySelectorAll("[data-milestone]").length,
      };
    })()`);
    expect(projectView.id === "g-player-stats" && statsProject.files.every((file) => projectView.files.includes(file.path)), `Godot project workspace lists its real files (got ${JSON.stringify(projectView.files)})`);
    expect(/config_version=5/.test(projectView.firstCode) && /\[application\]/.test(projectView.firstCode), "Godot project workspace shows a real project.godot file");
    expect(/Godot runs on your PC, not in this workspace/i.test(projectView.notices) && projectView.checkButton && projectView.packButton, `Godot workspace explains the engine limit and shows its check and pack controls (got ${JSON.stringify(projectView.notices.slice(0, 80))})`);
    expect(projectView.milestones >= 3, `Godot project workspace shows its milestones (got ${projectView.milestones})`);
    const pack = await evaluate(client, `(() => {
      let captured = null;
      const original = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (this.download) { captured = { href: String(this.getAttribute("href") || this.href || ""), download: this.download }; return; }
        return original.apply(this, arguments);
      };
      try { document.querySelector('[data-action="download-pack"]')?.click(); } finally { HTMLAnchorElement.prototype.click = original; }
      return captured;
    })()`);
    expect(Boolean(pack && /^(blob:|data:)/.test(pack.href) && /\.zip$/i.test(pack.download)), `Godot project pack builds a local ZIP download (got ${JSON.stringify(pack)})`);

    const failCode = "extends Node\n\n# This copy is too short for the project checks.\n";
    await evaluate(client, `(() => {
      const el = document.querySelector("#projGodotCode");
      el.value = ${JSON.stringify(failCode)};
      el.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    const tickedMilestones = await evaluate(client, `(() => {
      for (let round = 0; round < 10; round += 1) {
        const next = [...document.querySelectorAll("[data-milestone]:not([disabled])")].find((box) => !box.checked);
        if (!next) break;
        next.click();
      }
      return {
        total: document.querySelectorAll("[data-milestone]").length,
        enabled: document.querySelectorAll("[data-milestone]:not([disabled])").length,
        uncheckedEnabled: document.querySelectorAll("[data-milestone]:not([disabled]):not(:checked)").length,
      };
    })()`);
    expect(tickedMilestones.total >= 3 && tickedMilestones.enabled >= 1 && tickedMilestones.uncheckedEnabled === 0, `Godot project milestones can be ticked (got ${JSON.stringify(tickedMilestones)})`);
    await click("#projGodotCheckBtn");
    await waitFor(client, `(() => {
      const host = document.querySelector("#projGodotCheck");
      return Boolean(host?.querySelector(".proj-check-summary.is-bad")) && host.querySelectorAll(".proj-test.is-fail").length >= 1;
    })()`, 6000);
    const failedCheck = await evaluate(client, `(() => ({
      summary: (document.querySelector("#projGodotCheck .proj-check-summary")?.innerText || "").trim(),
      failRows: document.querySelectorAll("#projGodotCheck .proj-test.is-fail").length,
      passRows: document.querySelectorAll("#projGodotCheck .proj-test.is-pass").length,
      bannerHidden: document.querySelector("[data-proj-done-banner]")?.hidden !== false,
      status: (document.querySelector("[data-proj-status]")?.textContent || "").trim(),
    }))()`);
    expect(failedCheck.failRows >= 1 && failedCheck.passRows < statsProject.staticChecks.length && failedCheck.bannerHidden && !/completed/i.test(failedCheck.status) && new RegExp(`of ${statsProject.staticChecks.length} static checks passed`, "i").test(failedCheck.summary), `failed Godot static checks do not complete the project, even with all milestones ticked (got ${JSON.stringify(failedCheck)})`);
    const ctxStaticFail = await evaluate(client, `(async () => await import("./js/learning/tutor-context.js").then((mod) => mod.getTutorContext()))()`);
    expect(String(ctxStaticFail.lastError || "").startsWith("Static check report (not Godot output):") && String(ctxStaticFail.learnerCode || "").includes("too short"), `a failed static check sends a labelled failure report and edited code to tutor context (got ${JSON.stringify({ error: String(ctxStaticFail.lastError || "").slice(0, 60), code: (ctxStaticFail.learnerCode || "").slice(0, 40) })})`);
    await evaluate(client, `(() => {
      const el = document.querySelector("#projGodotCode");
      el.value = ${JSON.stringify(statsProject.exampleCode)};
      el.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    await click("#projGodotCheckBtn");
    await waitFor(client, `(() => {
      const rows = [...document.querySelectorAll("#projGodotCheck .proj-test")];
      return rows.length === ${statsProject.staticChecks.length} && rows.every((row) => row.classList.contains("is-pass")) && Boolean(document.querySelector("#projGodotCheck .proj-check-summary.is-ok"));
    })()`, 6000);
    const passedCheck = await evaluate(client, `(() => ({
      summary: (document.querySelector("#projGodotCheck .proj-check-summary")?.innerText || "").trim(),
      checkedMilestones: document.querySelectorAll("[data-milestone]:checked").length,
      totalMilestones: document.querySelectorAll("[data-milestone]").length,
      bannerHidden: document.querySelector("[data-proj-done-banner]")?.hidden !== false,
      bannerText: (document.querySelector("[data-proj-done-banner]")?.innerText || "").trim(),
      status: (document.querySelector("[data-proj-status]")?.textContent || "").trim(),
    }))()`);
    expect(new RegExp(`(?:${statsProject.staticChecks.length} of ${statsProject.staticChecks.length} static checks passed|All ${statsProject.staticChecks.length} checks passed)`, "i").test(passedCheck.summary) && passedCheck.checkedMilestones === passedCheck.totalMilestones, `passing Godot example code satisfies all static checks and milestones (got ${JSON.stringify(passedCheck)})`);
    expect(!passedCheck.bannerHidden && /completed/i.test(passedCheck.status), `a complete Godot project shows its completion banner and status (got ${JSON.stringify({ status: passedCheck.status, banner: passedCheck.bannerText.slice(0, 50) })})`);
    await evaluate(client, `(() => {
      const el = document.querySelector("#projGodotCode");
      el.value = ${JSON.stringify(failCode + "\n# edited after passing\n")};
      el.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    await waitFor(client, `(() => {
      const note = document.querySelector("#projGodotCheck .proj-check-note");
      return Boolean(note) && /Code changed/i.test(note.innerText || "") && document.querySelector("[data-proj-done-banner]")?.hidden !== false;
    })()`, 5000);
    const staleCheck = await evaluate(client, `(() => ({
      note: (document.querySelector("#projGodotCheck .proj-check-note")?.innerText || "").trim(),
      bannerHidden: document.querySelector("[data-proj-done-banner]")?.hidden !== false,
      status: (document.querySelector("[data-proj-status]")?.textContent || "").trim(),
    }))()`);
    expect(staleCheck.bannerHidden && !/completed/i.test(staleCheck.status) && /Code changed/i.test(staleCheck.note), `editing passed Godot code invalidates completion until it is checked again (got ${JSON.stringify(staleCheck)})`);

    const errorBoxPresent = await evaluate(client, `Boolean(document.querySelector("#projGodotError"))`);
    expect(errorBoxPresent, "Godot project workspace offers an optional error message box for the tutor");
    const pastedError = "res://player.gd:5 - Parse Error: Expected end of statement";
    await evaluate(client, `(() => {
      const el = document.querySelector("#projGodotError");
      el.value = ${JSON.stringify(pastedError)};
      el.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    const ctxWithError = await evaluate(client, `(async () => await import("./js/learning/tutor-context.js").then((mod) => mod.getTutorContext()))()`);
    expect(ctxWithError.project === "g-player-stats" && ctxWithError.section === "Godot project workspace", `Godot project context keeps its honest project label (got ${JSON.stringify({ project: ctxWithError.project, section: ctxWithError.section })})`);
    expect(String(ctxWithError.lastError || "").includes(pastedError) && /edited after passing/.test(String(ctxWithError.learnerCode || "")), `Godot project context carries pasted error and edited learner code (got ${JSON.stringify({ error: ctxWithError.lastError, code: (ctxWithError.learnerCode || "").slice(0, 60) })})`);
    await evaluate(client, `(() => {
      const el = document.querySelector("#projGodotError");
      el.value = "";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    const ctxClearedError = await evaluate(client, `(async () => await import("./js/learning/tutor-context.js").then((mod) => mod.getTutorContext()))()`);
    expect(ctxClearedError.lastError === undefined, `clearing the Godot error box removes stale lastError from tutor context (got ${JSON.stringify(ctxClearedError.lastError)})`);
    await evaluate(client, `(() => {
      const el = document.querySelector("#projGodotCode");
      el.value = ${JSON.stringify(statsProject.starterCode)};
      el.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    const ctxResetCode = await evaluate(client, `(async () => await import("./js/learning/tutor-context.js").then((mod) => mod.getTutorContext()))()`);
    expect(ctxResetCode.learnerCode === undefined, `restoring the starter copy removes stale learnerCode from tutor context (got ${JSON.stringify((ctxResetCode.learnerCode || "").slice(0, 60))})`);

    /* 11. Network isolation and console health. */
    const requests = client.events
      .filter((event) => event.method === "Network.requestWillBeSent")
      .map((event) => event.params?.request?.url || "")
      .filter(Boolean);
    const external = [...new Set(requests.filter((url) => !url.startsWith(base) && !/^(data|blob|about|devtools):/.test(url)))];
    expect(external.length === 0, `no external network requests were made (got ${external.slice(0, 3).join(", ")})`);
    expect(!requests.some((url) => /jsdelivr|cdn\./i.test(url)), "no CDN requests were made");
    const remoteImages = await evaluate(client, `[...new Set(window.__CC_PREVIEW_REMOTE_IMAGES__ || [])]`);
    expect(remoteImages.length === 0, `no page requested a remote image without a click (got ${remoteImages.slice(0, 3).join(", ")})`);
    const errors = errorsSince(client.events, 0);
    expect(errors.length === 0, `console errors: ${errors.slice(0, 2).join(" | ")}`);

    return {
      browser: /msedge/i.test(executable) ? "Edge" : "Chrome",
      passed,
      practice: `${practiceRun.passed}/${practiceRun.total}`,
      pyodide: `${localPyodide.length}/${PYODIDE_FILES.length}`,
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
  runUiChecks().then((result) => {
    console.log(`UI checks passed: ${result.passed}/${result.passed} (${result.browser}, headless, ${USE_DIST ? "dist/" : "source files"})`);
    console.log(`offline Python practice: ${result.practice} checks, bundled Pyodide files served locally: ${result.pyodide}`);
    console.log(`console errors: ${result.consoleErrors}, external requests: ${result.external}`);
  }).catch((error) => {
    console.error(`UI check failed: ${error.message}`);
    process.exitCode = 1;
  });
}
