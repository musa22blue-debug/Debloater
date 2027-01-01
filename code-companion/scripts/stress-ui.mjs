// Browser stress check: start a local static server, open the app in headless
// Edge (or Chrome), visit every main route at desktop and phone widths, and
// drive the Refine panel through real answers. No outside network.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ROUTES = [
  ["#/home", "one small lesson"],
  ["#/course", "one honest outcome"],
  ["#/lesson/L18", "one name, many values"],
  ["#/lesson/G14", "windows export"],
  ["#/playground", "try it. break it. fix it"],
  ["#/arcade", "byte arcade"],
  ["#/revision", "revise smarter"],
  ["#/homework", "revise smarter"],
  ["#/timetable", "week that finishes the course"],
  ["#/progress", "your work, in one place"],
  ["#/settings", "make it yours"],
  ["#/help", "without wasting a week"],
];
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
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

function startServer() {
  const server = createServer((request, response) => {
    try {
      const url = new URL(request.url || "/", "http://127.0.0.1");
      let name = decodeURIComponent(url.pathname);
      if (name === "/favicon.ico" && !existsSync(join(ROOT, "favicon.ico"))) {
        response.writeHead(204);
        response.end();
        return;
      }
      if (name.endsWith("/")) name += "index.html";
      const file = resolve(ROOT, `.${name}`);
      if (file !== ROOT && !file.startsWith(ROOT + sep)) {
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
    } catch {}
  }
  try {
    rmSync(browser.profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 80 });
  } catch {}
}

async function launchBrowser(executable) {
  const profile = mkdtempSync(join(tmpdir(), "code-companion-ui-"));
  const args = [
    "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
    "--disable-extensions", "--disable-background-networking", "--disable-sync", "--mute-audio",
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
    } catch {}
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
    } catch {}
    await sleep(60);
  }
  throw new Error(`page check timed out: ${expression.replace(/\s+/g, " ").slice(0, 120)}`);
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

function rgb(value) {
  const match = String(value || "").match(/rgba?\(([^)]+)\)/i);
  if (!match) return null;
  const parts = match[1].split(/[,\s/]+/).filter(Boolean).map(Number);
  if (parts.length < 3 || parts.some((part) => !Number.isFinite(part))) return null;
  return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
}

function contrastRatio(foreground, background) {
  const a = rgb(foreground);
  const b = rgb(background);
  if (!a || !b || a.a < 0.5 || b.a < 0.5) return null;
  const lum = ({ r, g, b: blue }) => {
    const channel = (value) => {
      const level = value / 255;
      return level <= 0.03928 ? level / 12.92 : ((level + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(blue);
  };
  const light = Math.max(lum(a), lum(b));
  const dark = Math.min(lum(a), lum(b));
  return (light + 0.05) / (dark + 0.05);
}

export async function runUiStress({ expect }) {
  const executable = findBrowser();
  if (!executable) throw new Error("headless Edge or Chrome not found; set EDGE_PATH to a browser path");
  if (typeof WebSocket === "undefined") throw new Error("this Node version has no WebSocket");

  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser = null;
  let client = null;
  let routesChecked = 0;
  let promptsAsked = 0;
  let consoleErrors = 0;
  let overflowIssues = 0;
  const browserName = /msedge/i.test(executable) ? "Edge" : "Chrome";

  try {
    browser = await launchBrowser(executable);
    client = await connect(browser.pageUrl);
    await client.send("Page.enable");
    await client.send("Runtime.enable");
    await client.send("Log.enable");
    // Keep Refine Local offline and deterministic: turn off the optional web look-up.
    await client.send("Page.addScriptToEvaluateOnNewDocument", {
      source: `try { localStorage.setItem("python-studio.refine.v1", JSON.stringify({ endpoint: "", model: "", key: "", thinking: false, web: false })); } catch (err) {}`,
    });

    async function openRoute(routeInfo, width, height) {
      const [route, expectedHeading] = routeInfo;
      await client.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width <= 500 });
      const start = client.events.length;
      await client.send("Page.navigate", { url: `${base}/index.html?stress=${Date.now()}${route}` });
      await waitFor(client, `(() => {
        const boot = document.getElementById("boot");
        const heading = document.querySelector("main h1, .page-head h1, h1");
        return document.readyState === "complete" && heading && heading.innerText.trim().length > 2
          && (!boot || boot.classList.contains("gone") || boot.hidden || !boot.isConnected);
      })()`);
      await sleep(90);
      const state = await evaluate(client, `(() => {
        const root = document.documentElement;
        const heading = document.querySelector("main h1, .page-head h1, h1");
        const boot = document.getElementById("boot");
        return {
          hash: location.hash,
          title: (heading?.innerText || "").trim().slice(0, 160),
          overflow: Math.max(0, root.scrollWidth - innerWidth),
          bootGone: !boot || boot.classList.contains("gone") || boot.hidden || getComputedStyle(boot).display === "none",
          contentLength: (document.body.innerText || "").trim().length,
          brokenImages: [...document.images].filter((img) => img.getAttribute("src") && img.complete && img.naturalWidth === 0).length,
        };
      })()`);
      const errors = errorsSince(client.events, start);
      routesChecked += 1;
      if (errors.length) consoleErrors += errors.length;
      if (state.overflow > 1) overflowIssues += 1;
      expect(state.hash === route, `${width}px ${route} stayed on its route (got ${state.hash})`);
      expect(state.title.length > 2, `${width}px ${route} rendered a heading`);
      expect(state.title.toLowerCase().includes(expectedHeading), `${width}px ${route} rendered the right view (got ${state.title})`);
      expect(state.contentLength > 80, `${width}px ${route} rendered content`);
      expect(state.brokenImages === 0, `${width}px ${route} has ${state.brokenImages} broken images`);
      expect(state.overflow <= 1, `${width}px ${route} has ${state.overflow}px horizontal overflow`);
      expect(state.bootGone, `${width}px ${route} removed the boot cover`);
      expect(errors.length === 0, `${width}px ${route} console errors: ${errors.slice(0, 2).join(" | ")}`);
      return state;
    }

    async function openRefine() {
      const clicked = await evaluate(client, `(() => { const button = document.getElementById("refineBtn"); if (!button) return false; button.click(); return true; })()`);
      expect(clicked === true, "Refine button exists");
      await waitFor(client, `document.querySelector(".refine-panel")?.classList.contains("open")`);
      await sleep(120);
    }

    function checkOverflow(label, answer, width) {
      const panelFits = Boolean(answer.panelRect)
        && answer.panelRect.left >= -1 && answer.panelRect.right <= width + 1;
      const pageOk = answer.docOverflow <= 1;
      const threadOk = answer.threadOverflow <= 2;
      if (!panelFits || !pageOk || !threadOk) overflowIssues += 1;
      expect(pageOk, `${label} has ${answer.docOverflow}px page overflow`);
      expect(threadOk, `${label} has ${answer.threadOverflow}px thread overflow ${JSON.stringify(answer.overflowItems || [])}`);
      expect(panelFits, `${label} panel fits the ${width}px viewport (${JSON.stringify(answer.panelRect)})`);
    }

    async function askRefine(prompt) {
      const before = await evaluate(client, `document.querySelectorAll("#refineThread .refine-msg.assistant:not(.refine-typing)").length`);
      const sent = await evaluate(client, `(() => {
        const input = document.getElementById("refineInput");
        const send = document.getElementById("refineSend");
        if (!input || !send) return false;
        input.value = ${JSON.stringify(prompt)};
        input.dispatchEvent(new Event("input", { bubbles: true }));
        if (send.disabled) return false;
        send.click();
        return true;
      })()`);
      expect(sent === true, `Refine accepts: ${prompt}`);
      await waitFor(client, `(() => {
        const panel = document.querySelector(".refine-panel");
        const replies = document.querySelectorAll("#refineThread .refine-msg.assistant:not(.refine-typing)").length;
        return replies > ${before} && panel?.getAttribute("aria-busy") === "false";
      })()`);
      await sleep(90);
      promptsAsked += 1;
      const answer = await evaluate(client, `(() => {
        const bubbles = [...document.querySelectorAll("#refineThread .refine-msg.assistant:not(.refine-typing) .refine-bubble")];
        const last = bubbles.at(-1);
        const textNode = last?.querySelector(".refine-ai-text");
        const text = textNode?.innerText || "";
        const proseNode = textNode?.cloneNode(true);
        proseNode?.querySelectorAll(".refine-code-block, pre").forEach((node) => node.remove());
        const proseText = proseNode?.innerText || "";
        const codeData = [...(last?.querySelectorAll(".refine-code-block") || [])].map((block) => {
          const code = block.querySelector("code");
          return {
            text: code?.innerText || "",
            color: code ? getComputedStyle(code).color : "",
            background: getComputedStyle(block).backgroundColor,
          };
        });
        const ol = last?.querySelector("ol");
        const links = [...(last?.querySelectorAll(".refine-links a") || [])].map((link) => ({
          href: link.getAttribute("href") || "",
          label: (link.innerText || "").trim(),
        }));
        const badLinks = [...document.querySelectorAll("#refineThread a")]
          .map((link) => link.getAttribute("href") || "")
          .filter((href) => !(href.startsWith("#/") || href.startsWith("http://") || href.startsWith("https://")));
        const panel = document.querySelector(".refine-panel");
        const rect = panel?.getBoundingClientRect();
        const thread = document.getElementById("refineThread");
        return {
          text,
          proseText,
          codeBlocks: codeData,
          olItems: ol?.querySelectorAll("li").length || 0,
          olStyle: ol ? getComputedStyle(ol).listStyleType : "",
          olDisplay: ol ? getComputedStyle(ol).display : "",
          links,
          badLinks,
          emCount: textNode?.querySelectorAll("em").length || 0,
          foot: last?.querySelector(".refine-msg-foot")?.innerText || "",
          panelRect: rect ? { left: Math.round(rect.left), right: Math.round(rect.right) } : null,
          threadOverflow: thread ? Math.max(0, thread.scrollWidth - thread.clientWidth) : 0,
          overflowItems: thread && thread.scrollWidth - thread.clientWidth > 2
            ? [...thread.querySelectorAll("*")].filter((node) => !node.closest(".refine-code") && node.getBoundingClientRect().right > thread.getBoundingClientRect().right + 1).slice(0, 4).map((node) => ({ tag: node.tagName, cls: String(node.className || "").slice(0, 40), text: (node.innerText || "").trim().slice(0, 45) }))
            : [],
          docOverflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
        };
      })()`);
      answer.codeText = answer.codeBlocks.map((item) => item.text).join(String.fromCharCode(10));
      const prose = answer.proseText || "";
      answer.rawUnderscore = prose.split(" ").flatMap((part) => part.split(String.fromCharCode(10))).some((word) => word.startsWith("_") && word.length > 1);
      answer.rawMarkdown = prose.includes("**") || prose.includes(String.fromCharCode(96));
      return answer;
    }

    // 1. Main routes at desktop and phone widths.
    for (const width of [1280, 390]) {
      for (const route of ROUTES) await openRoute(route, width, width === 390 ? 844 : 900);
    }

    await openRoute(["#/home", "one small lesson"], 1280, 900);
    const homeMissions = await evaluate(client, `(() => {
      const list = [...document.querySelectorAll(".missions .mission")];
      return { count: list.length, heading: document.querySelector(".missions h2")?.innerText || "" };
    })()`);
    expect(homeMissions.count === 4 && homeMissions.heading.includes("Lock in"), "Home shows four daily missions");

    // 2. Lesson code block text must stay readable after the CSS reset.
    await openRoute(["#/lesson/L18", "one name, many values"], 1280, 900);
    const codeBlock = await evaluate(client, `(() => {
      const code = document.querySelector(".code-body code");
      const block = code?.closest(".code-block");
      if (!code || !block) return null;
      return {
        text: code.innerText || "",
        color: getComputedStyle(code).color,
        background: getComputedStyle(block).backgroundColor,
      };
    })()`);
    expect(Boolean(codeBlock && codeBlock.text.includes("colors =")), "lesson code block shows its plain text");
    const lessonContrast = codeBlock ? contrastRatio(codeBlock.color, codeBlock.background) : null;
    expect(lessonContrast !== null && lessonContrast >= 4.5, `lesson code contrast is ${lessonContrast === null ? "unreadable" : lessonContrast.toFixed(2)}`);

    // 3. Refine panel on desktop: real answers, links, lists and code.
    const desktopStart = client.events.length;
    await openRefine();
    const generator = await askRefine("What is a generator?");
    checkOverflow("generator answer", generator, 1280);
    expect(generator.text.toLowerCase().includes("generator"), "Refine answers the generator question");
    expect(generator.codeBlocks.length >= 1 && /yield/.test(generator.codeText), "generator answer shows its code example");
    expect(generator.emCount >= 1 && generator.text.includes("Extra Python concept, offline."), "generator answer shows its offline label");
    expect(!generator.rawUnderscore && !generator.rawMarkdown, "generator answer renders markdown without raw marks");
    expect(generator.links.some((link) => link.href === "#/lesson/L24"), "generator answer links lesson L24");
    expect(generator.badLinks.length === 0, `generator answer has bad links: ${generator.badLinks.join(", ")}`);
    const generatorContrast = generator.codeBlocks[0] ? contrastRatio(generator.codeBlocks[0].color, generator.codeBlocks[0].background) : null;
    expect(generatorContrast !== null && generatorContrast >= 4.5, `generator code contrast is ${generatorContrast === null ? "unreadable" : generatorContrast.toFixed(2)}`);

    const flatten = await askRefine("How do I flatten a nested list?");
    checkOverflow("flatten recipe answer", flatten, 1280);
    expect(flatten.text.includes("Flatten a nested list") && /def flatten/.test(flatten.codeText), "flatten recipe shows its code");
    expect(flatten.links.some((link) => link.href === "#/lesson/L17"), "flatten recipe links lesson L17");
    expect(flatten.badLinks.length === 0 && !flatten.rawMarkdown && !flatten.rawUnderscore, "flatten recipe renders cleanly");

    const exportAnswer = await askRefine("How do I export a Godot game?");
    checkOverflow("export answer", exportAnswer, 1280);
    expect(exportAnswer.text.includes("Export a Godot game") && exportAnswer.text.includes("Manage Export Templates"), "export answer shows the Godot export steps");
    expect(exportAnswer.olItems >= 4 && exportAnswer.olStyle === "decimal" && exportAnswer.olDisplay !== "flex", "export steps render a numbered list");
    expect(exportAnswer.links.some((link) => link.href === "#/lesson/G14") && exportAnswer.badLinks.length === 0, "export answer links lesson G14");
    expect(!exportAnswer.rawMarkdown && !exportAnswer.rawUnderscore, "export answer renders markdown cleanly");

    const compare = await askRefine("What is the difference between a thread and async?");
    checkOverflow("comparison answer", compare, 1280);
    expect(compare.text.includes("thread vs async") && compare.links.length === 0 && compare.badLinks.length === 0, "comparison answer works without false links");
    expect(!compare.rawMarkdown && !compare.rawUnderscore, "comparison answer renders cleanly");

    const errorAnswer = await askRefine("Why do I get a NameError: name 'score' is not defined?");
    checkOverflow("error answer", errorAnswer, 1280);
    expect(errorAnswer.text.includes("NameError") && errorAnswer.text.includes("score"), "error answer names NameError and the missing name");
    expect(errorAnswer.codeBlocks.length >= 1 && errorAnswer.badLinks.length === 0, "error answer shows its fixed example and valid links");
    expect(!errorAnswer.rawMarkdown && !errorAnswer.rawUnderscore, "error answer renders cleanly");

    const outside = await askRefine("How do I fly a helicopter?");
    checkOverflow("outside question answer", outside, 1280);
    expect(outside.text.toLowerCase().includes("could not match") && outside.links.length >= 1 && outside.badLinks.length === 0, "outside question shows a clear guide with valid links");
    expect(!outside.rawMarkdown && !outside.rawUnderscore, "outside guide renders cleanly");

    const trackNote = await askRefine("What is a generator in Godot?");
    checkOverflow("track note answer", trackNote, 1280);
    expect(trackNote.text.includes("Python concept") && trackNote.text.includes("Godot track"), `a Python concept asked on the Godot track gets a clear note (got ${JSON.stringify(trackNote.text.slice(0, 160))})`);
    expect(trackNote.codeBlocks.length === 0 && trackNote.links.some((link) => link.href === "#/lesson/L24") && trackNote.badLinks.length === 0, "track note has no Python example and links the Python lesson");
    expect(!trackNote.rawMarkdown && !trackNote.rawUnderscore, "track note renders cleanly");

    const hiScript = await askRefine("make a pyhton script that prints hi");
    checkOverflow("simple print script", hiScript, 1280);
    expect(hiScript.codeText.trim() === 'print("hi")', `simple print script shows only the print line (got ${JSON.stringify(hiScript.codeText)})`);
    expect(!/input\(|Hello script|Step \{step\}|I did not run it|Run it once, then tell me/.test(hiScript.text), "simple print script has no input, loop or error boilerplate");
    expect(hiScript.text.includes("Run it in the playground to see the output."), "simple print script tells you where to run it");
    expect(hiScript.foot.includes("Checked template; not run yet") && !hiScript.foot.includes("Matched to a course lesson"), `simple print script shows the honest check chip (got ${JSON.stringify(hiScript.foot)})`);
    expect(hiScript.links.some((link) => link.href === "#/playground") && hiScript.badLinks.length === 0, "simple print script links the playground");
    expect(!hiScript.rawMarkdown && !hiScript.rawUnderscore, "simple print script renders cleanly");

    const readScript = await askRefine("make a python script to read a text file");
    checkOverflow("read file script", readScript, 1280);
    expect(/Path\("notes\.txt"\)/.test(readScript.codeText) && /if not path\.exists\(\)/.test(readScript.codeText) && /write_text/.test(readScript.codeText), `read file script guards a missing file (got ${JSON.stringify(readScript.codeText.slice(0, 180))})`);
    expect(!/Create notes.txt beside|I did not run it|Run it once, then tell me|Matched to a course lesson/.test(readScript.text + readScript.foot), "read file script has no missing-file blame or false lesson chip");
    expect(readScript.foot.includes("Checked template; not run yet"), "read file script shows the template check");
    expect(readScript.links.some((link) => link.href === "#/playground") && readScript.badLinks.length === 0, "read file script links the playground");

    const readsFile = await askRefine("write a python script that reads a file");
    checkOverflow("reads file script", readsFile, 1280);
    expect(readsFile.text.includes("Read a text file") && readsFile.codeText.includes("read_text") && readsFile.codeText.includes("if not path.exists()"), `reads a file is a read script with a guard, not a write script (got ${JSON.stringify(readsFile.codeText.slice(0, 120))})`);
    expect(!readsFile.text.includes("I did not run it") && readsFile.badLinks.length === 0, "reads a file has no boilerplate or bad links");
    const helperScript = await askRefine("help me make a python script that prints hi");
    checkOverflow("helper print script", helperScript, 1280);
    expect(helperScript.codeText.trim() === 'print("hi")' && helperScript.links.some((link) => link.href === "#/playground"), `a natural request wrapper still gets the simple script (got ${JSON.stringify(helperScript.codeText)})`);

    const addScript = await askRefine("write a python script that adds two numbers");
    checkOverflow("add two numbers script", addScript, 1280);
    expect(addScript.codeText.includes("print(a + b)") && !addScript.codeText.includes("Function:"), `add two numbers is a real script (got ${JSON.stringify(addScript.codeText)})`);
    expect(addScript.links.some((link) => link.href === "#/playground") && addScript.badLinks.length === 0, "add two numbers links the playground");

    const rangeScript = await askRefine("write a python script to print numbers 1 to 10");
    checkOverflow("number range script", rangeScript, 1280);
    expect(rangeScript.codeText.includes("range(1, 11)") && rangeScript.codeText.includes("print(number)"), `number range uses range(1, 11) (got ${JSON.stringify(rangeScript.codeText)})`);
    expect(!/I did not run it|Run it once, then tell me/.test(rangeScript.text), "number range script has no error boilerplate");

    const quiz = await askRefine("Quiz me on lists");
    checkOverflow("quiz question", quiz, 1280);
    expect(quiz.text.includes("Quick check") && quiz.text.includes("Reply") && quiz.links.some((link) => link.href === "#/lesson/L18"), "a quiz request picks the lists lesson and asks a question");
    expect(!quiz.rawMarkdown && !quiz.rawUnderscore && quiz.badLinks.length === 0, "quiz question renders cleanly");
    const quizReveal = await askRefine("answer");
    checkOverflow("quiz answer", quizReveal, 1280);
    expect(quizReveal.text.includes("The answer is"), "replying answer reveals the quiz explanation");
    expect(!quizReveal.rawMarkdown && !quizReveal.rawUnderscore, "quiz answer renders cleanly");

    await evaluate(client, `document.getElementById("refineStatus")?.click()`);
    await waitFor(client, `document.querySelector(".refine-panel")?.classList.contains("settings-open")`);
    await evaluate(client, `document.querySelector("[data-refine-local-test]")?.click()`);
    await waitFor(client, `(() => {
      const status = document.getElementById("refineTestStatus");
      return status && status.dataset.state === "ok" && status.innerText.includes("99/99");
    })()`);
    const cost = await evaluate(client, `(() => {
      const status = document.getElementById("refineTestStatus");
      const settings = document.getElementById("refineSettings");
      const panel = document.querySelector(".refine-panel");
      const rect = panel?.getBoundingClientRect();
      return {
        text: status?.innerText || "",
        state: status?.dataset.state || "",
        settingsOverflow: settings ? Math.max(0, settings.scrollWidth - settings.clientWidth) : 0,
        panelRect: rect ? { left: Math.round(rect.left), right: Math.round(rect.right) } : null,
        docOverflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      };
    })()`);
    expect(cost.text.includes("12/12 fixed") && cost.text.includes("99/99 realistic") && cost.text.toLowerCase().includes("no network"), `Refine cost test result: ${cost.text}`);
    expect(cost.state === "ok", "Refine cost test status is ok");
    if (cost.settingsOverflow > 1 || cost.docOverflow > 1) overflowIssues += 1;
    expect(cost.settingsOverflow <= 1 && cost.docOverflow <= 1, `Refine settings overflow ${cost.settingsOverflow}px / page ${cost.docOverflow}px`);
    expect(cost.panelRect && cost.panelRect.left >= -1 && cost.panelRect.right <= 1281, "Refine settings fit the desktop viewport");

    // Local-first routing: with a model configured, a clear course question still runs free on this device.
    await evaluate(client, `(() => {
      document.getElementById("refineEndpoint").value = "http://127.0.0.1:9/v1";
      document.getElementById("refineModel").value = "mock-local";
      document.getElementById("refineLocalFirstPref").checked = true;
      document.querySelector("[data-refine-save]")?.click();
    })()`);
    await waitFor(client, `!document.querySelector(".refine-panel")?.classList.contains("settings-open")`);
    const localFirstAnswer = await askRefine("What is a list?");
    checkOverflow("local-first answer", localFirstAnswer, 1280);
    expect(localFirstAnswer.text.toLowerCase().includes("mutable collection") && localFirstAnswer.foot.toLowerCase().includes("local first"), `local-first keeps a clear course question on this device (foot: ${localFirstAnswer.foot})`);
    expect(localFirstAnswer.links.some((link) => link.href === "#/lesson/L18") && localFirstAnswer.badLinks.length === 0, "local-first answer keeps its lesson link");
    const mathLocal = await askRefine("What is 2 + 2?");
    checkOverflow("local-first math answer", mathLocal, 1280);
    expect(mathLocal.text.includes("4") && mathLocal.foot.toLowerCase().includes("local first"), `local-first keeps free maths off the API (foot: ${mathLocal.foot})`);
    await evaluate(client, `document.getElementById("refineUsage")?.click()`);
    await sleep(120);
    const usageText = await evaluate(client, `document.getElementById("refineUsagePanel")?.innerText || ""`);
    expect(usageText.includes("Local-first answered") && usageText.includes("skipped 2 API calls"), `usage card shows the local-first saving (got ${JSON.stringify(usageText.slice(0, 160))})`);
    await evaluate(client, `document.getElementById("refineUsage")?.click()`);
    // Return to offline-only mode so later local answers never touch the mock endpoint.
    await evaluate(client, `(() => {
      document.getElementById("refineEndpoint").value = "";
      document.getElementById("refineModel").value = "";
      document.getElementById("refineKey").value = "";
      document.querySelector("[data-refine-save]")?.click();
    })()`);
    await waitFor(client, `!document.querySelector(".refine-panel")?.classList.contains("settings-open")`);

    // Use this code hands a Refine script to the playground; Run asks for input() values first.
    const inputScript = await askRefine("alright make a script that is userinput ok");
    checkOverflow("userinput script", inputScript, 1280);
    expect(inputScript.codeText.includes('input("Enter something: ")') && !/Step-by-step plan/.test(inputScript.text), `userinput script asks for input, not a project plan (got ${JSON.stringify(inputScript.codeText.slice(0, 120))})`);
    const useInfo = await evaluate(client, `(() => {
      const bubbles = [...document.querySelectorAll("#refineThread .refine-msg.assistant:not(.refine-typing) .refine-bubble")];
      const last = bubbles.at(-1);
      const button = last?.querySelector("[data-use-code]");
      const info = { label: (button?.innerText || "").trim(), hasButton: Boolean(button) };
      button?.click();
      return info;
    })()`);
    expect(useInfo.hasButton && /use this code/i.test(useInfo.label), `script answer has a Use this code button (got ${JSON.stringify(useInfo.label)})`);
    await waitFor(client, `location.hash === "#/playground" && Boolean(document.querySelector("#playEditor textarea")) && !document.querySelector(".refine-panel")?.classList.contains("open")`);
    await sleep(120);
    const loaded = await evaluate(client, `(() => {
      const editor = document.querySelector("#playEditor textarea");
      const stdin = document.getElementById("stdin");
      return { code: editor?.value || "", input: stdin?.value || "", overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth) };
    })()`);
    expect(loaded.code.includes('input("Enter something: ")') && loaded.input === "", `Use this code fills the playground (got ${JSON.stringify(loaded.code.slice(0, 80))})`);
    expect(loaded.overflow <= 1, `playground with loaded script has ${loaded.overflow}px overflow`);
    await evaluate(client, `document.getElementById("runCode")?.click()`);
    await waitFor(client, `Boolean(document.querySelector(".input-modal"))`);
    await waitFor(client, `document.activeElement?.matches?.(".input-modal [data-input-value]") === true`);
    const inputModal = await evaluate(client, `(() => {
      const modal = document.querySelector(".input-modal");
      const fields = [...(modal?.querySelectorAll("[data-input-value]") || [])];
      const rect = modal?.getBoundingClientRect();
      return {
        title: modal?.querySelector("h2")?.innerText || "",
        labels: fields.map((field) => field.closest(".input-field")?.innerText || ""),
        count: fields.length,
        focus: document.activeElement === fields[0],
        overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
        rect: rect ? { left: Math.round(rect.left), right: Math.round(rect.right) } : null,
      };
    })()`);
    expect(inputModal.title.includes("Input needed") && inputModal.count === 1 && /Enter something:/.test(inputModal.labels[0] || ""), `playground asks for input before running (got ${JSON.stringify(inputModal)})`);
    expect(inputModal.focus, "the first input field gets focus");
    expect(inputModal.overflow <= 1 && inputModal.rect && inputModal.rect.left >= -1 && inputModal.rect.right <= 1281, `input dialog fits the viewport (${JSON.stringify(inputModal.rect)}, overflow ${inputModal.overflow}px)`);
    await evaluate(client, `document.querySelector(".input-modal [data-x]")?.click()`);
    await waitFor(client, `!document.querySelector(".input-modal")`);
    const canceled = await evaluate(client, `({ console: document.getElementById("console")?.innerText || "", state: document.getElementById("runState")?.innerText || "" })`);
    expect(!/EOFError/.test(canceled.console) && /Run your code to see the output/.test(canceled.console), `canceling input never shows EOFError (got ${JSON.stringify(canceled.console.slice(0, 120))})`);

    // Old stdin inside the Input box must not skip the prompt for new code.
    const stalePrompt = await evaluate(client, `(() => {
      const stdin = document.getElementById("stdin");
      const area = document.querySelector("#playEditor textarea");
      stdin.value = "old";
      stdin.dispatchEvent(new Event("input", { bubbles: true }));
      area.value = 'name = input("New prompt: ")\\nprint(name)';
      area.dispatchEvent(new Event("input", { bubbles: true }));
      document.getElementById("runCode")?.click();
      return true;
    })()`);
    expect(stalePrompt, "stale input check could click Run");
    await waitFor(client, `Boolean(document.querySelector(".input-modal"))`);
    const staleDialog = await evaluate(client, `(() => {
      const field = document.querySelector(".input-modal [data-input-value]");
      return {
        label: field?.closest(".input-field")?.innerText || "",
        value: field?.value || "",
      };
    })()`);
    expect(/New prompt:/.test(staleDialog.label) && staleDialog.value === "old", `new code asks again with old input prefilled (got ${JSON.stringify(staleDialog)})`);
    await evaluate(client, `document.querySelector(".input-modal [data-x]")?.click()`);
    await waitFor(client, `!document.querySelector(".input-modal")`);

    // Use this code also works while the playground route is already open.
    await openRefine();
    const sameRouteAnswer = await askRefine("make a script that prints hi");
    const sameRouteClicked = await evaluate(client, `(() => {
      const last = [...document.querySelectorAll("#refineThread .refine-msg.assistant:not(.refine-typing) .refine-bubble")].at(-1);
      const button = last?.querySelector("[data-use-code]");
      const clicked = Boolean(button);
      button?.click();
      return clicked;
    })()`);
    expect(sameRouteClicked, "same-route answer has a Use this code button");
    await waitFor(client, `location.hash === "#/playground" && !document.querySelector(".refine-panel")?.classList.contains("open") && document.querySelector("#playEditor textarea")?.value === 'print("hi")'`);
    expect(sameRouteAnswer.codeText.trim() === 'print("hi")', "same-route script answer is the print script");

    // AI recovery: a vague creative ask gets real grid-board code; frustration gets a calm question.
    await openRefine();
    const gridAnswer = await askRefine("make a pyhton code that is like a duplicate of a grid board\nFunction: is_like_duplicate");
    checkOverflow("grid board script", gridAnswer, 1280);
    expect(gridAnswer.codeBlocks.length === 1 && gridAnswer.codeText.includes("def is_like_duplicate") && gridAnswer.codeText.includes("START = ["), `grid-board request gets a real board script (got ${JSON.stringify(gridAnswer.codeText.slice(0, 120))})`);
    expect(!/Check the input|clean starting point|Function:/.test(gridAnswer.codeText), "grid-board script is not an empty skeleton");
    expect(gridAnswer.links.some((link) => link.href === "#/playground") && gridAnswer.badLinks.length === 0, "grid-board script links the playground");
    expect(gridAnswer.foot.includes("Checked template; not run yet") && !gridAnswer.foot.includes("Matched to a course lesson"), `grid-board script keeps the honest check chip (got ${JSON.stringify(gridAnswer.foot)})`);
    const rejection = await askRefine("nooo omg");
    checkOverflow("frustration recovery", rejection, 1280);
    expect(rejection.text.includes("missed the mark") && /is_like_duplicate/.test(rejection.text), `frustration gets a calm recovery question (got ${JSON.stringify(rejection.text.slice(0, 180))})`);
    expect(!/I do not know nooo|could not match/i.test(rejection.text), "frustration is not treated as an unknown word");
    expect(rejection.codeBlocks.length === 0 && rejection.badLinks.length === 0, "frustration recovery does not repeat code or add bad links");
    const duplicatesScript = await askRefine("write a function that takes a list and returns true if it has duplicates");
    checkOverflow("duplicate check script", duplicatesScript, 1280);
    expect(duplicatesScript.codeBlocks.length === 1 && /def has_duplicates\(value\):/.test(duplicatesScript.codeText) && /seen = set\(\)/.test(duplicatesScript.codeText), "a duplicate-list function gets a real working checker");
    const vagueAnswer = await askRefine("write a function called frobnicate");
    checkOverflow("vague function question", vagueAnswer, 1280);
    expect(vagueAnswer.text.includes("frobnicate") && vagueAnswer.text.includes("do-nothing skeleton") && vagueAnswer.codeBlocks.length === 0, `a vague function ask gets one useful question and no skeleton (got ${JSON.stringify(vagueAnswer.text.slice(0, 160))})`);
    expect(vagueAnswer.links.some((link) => link.href === "#/lesson/L25") && vagueAnswer.badLinks.length === 0, "vague function question links the Functions lesson");
    expect(!vagueAnswer.rawMarkdown && !vagueAnswer.rawUnderscore, "vague function question renders cleanly");

    const desktopErrors = errorsSince(client.events, desktopStart);
    if (desktopErrors.length) consoleErrors += desktopErrors.length;
    expect(desktopErrors.length === 0, `Refine panel console errors: ${desktopErrors.slice(0, 2).join(" | ")}`);

    // 4. Refine panel on a phone viewport.
    await openRoute(["#/lesson/L18", "one name, many values"], 390, 844);
    const mobileStart = client.events.length;
    await openRefine();
    const mobile = await askRefine("What is a shallow copy?");
    checkOverflow("mobile shallow copy answer", mobile, 390);
    expect(/shallow copy/i.test(mobile.text) && mobile.codeBlocks.length >= 1 && mobile.emCount >= 1, "mobile Refine answers the shallow copy question");
    expect(!mobile.rawUnderscore && !mobile.rawMarkdown && mobile.badLinks.length === 0, "mobile Refine answer renders cleanly");
    expect(mobile.links.some((link) => link.href === "#/lesson/L19"), "mobile shallow copy answer links lesson L19");
    const mobileErrors = errorsSince(client.events, mobileStart);

    // 4b. The playground input dialog fits a phone viewport.
    const mobileDialogStart = client.events.length;
    await openRoute(["#/playground", "try it. break it. fix it."], 390, 844);
    await evaluate(client, `(() => {
      const stdin = document.getElementById("stdin");
      const area = document.querySelector("#playEditor textarea");
      stdin.value = "";
      stdin.dispatchEvent(new Event("input", { bubbles: true }));
      area.value = 'name = input("Your name: ")\\nprint(name)';
      area.dispatchEvent(new Event("input", { bubbles: true }));
      document.getElementById("runCode")?.click();
    })()`);
    await waitFor(client, `Boolean(document.querySelector(".input-modal"))`);
    const mobileDialog = await evaluate(client, `(() => {
      const modal = document.querySelector(".input-modal");
      const rect = modal?.getBoundingClientRect();
      const field = modal?.querySelector("[data-input-value]");
      return {
        rect: rect ? { left: Math.round(rect.left), right: Math.round(rect.right) } : null,
        fieldWidth: Math.round(field?.getBoundingClientRect().width || 0),
        overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
        labels: modal?.innerText || "",
      };
    })()`);
    expect(mobileDialog.labels.includes("Your name:") && mobileDialog.fieldWidth > 100, `mobile input dialog shows a usable field (got ${JSON.stringify(mobileDialog)})`);
    expect(mobileDialog.overflow <= 1 && mobileDialog.rect && mobileDialog.rect.left >= -1 && mobileDialog.rect.right <= 391, `mobile input dialog fits 390px (${JSON.stringify(mobileDialog.rect)}, overflow ${mobileDialog.overflow}px)`);
    await evaluate(client, `document.querySelector(".input-modal [data-x]")?.click()`);
    await waitFor(client, `!document.querySelector(".input-modal")`);
    const mobileDialogErrors = errorsSince(client.events, mobileDialogStart);
    if (mobileDialogErrors.length) consoleErrors += mobileDialogErrors.length;
    expect(mobileDialogErrors.length === 0, `mobile input dialog console errors: ${mobileDialogErrors.slice(0, 2).join(" | ")}`);
    if (mobileErrors.length) consoleErrors += mobileErrors.length;
    expect(mobileErrors.length === 0, `mobile Refine panel console errors: ${mobileErrors.slice(0, 2).join(" | ")}`);

    // 5. New arcade games: Memory Flip and Bug Spotter are playable and fit the page.
    const arcadeStart = client.events.length;
    await openRoute(["#/arcade", "byte arcade"], 1280, 900);
    const gameCards = await evaluate(client, `document.querySelectorAll(".mode-card").length`);
    expect(gameCards >= 9, `the arcade lobby lists nine games (got ${gameCards})`);
    await evaluate(client, `document.querySelector('[data-start="memory"]')?.click()`);
    await waitFor(client, `document.querySelectorAll(".memory-board .memory-card").length > 0`);
    const memory = await evaluate(client, `(() => ({
      cards: document.querySelectorAll(".memory-board .memory-card").length,
      overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
    }))()`);
    expect(memory.cards === 6 && memory.overflow <= 1, `Memory Flip deals six cards with no overflow (cards ${memory.cards}, overflow ${memory.overflow}px)`);
    await evaluate(client, `document.querySelector('[data-card="0"]')?.click()`);
    await sleep(120);
    const flipped = await evaluate(client, `(() => ({ open: document.querySelectorAll(".memory-card.is-open").length, focus: document.activeElement?.dataset?.card || "" }))()`);
    expect(flipped.open >= 1, "Memory Flip opens a card");
    expect(flipped.focus === "0", `Memory Flip keeps focus on the flipped card (got ${JSON.stringify(flipped.focus)})`);
    await evaluate(client, `document.querySelector('[data-lobby]')?.click()`);
    await waitFor(client, `document.querySelectorAll(".mode-card").length > 0`);
    await evaluate(client, `document.querySelector('[data-start="spot"]')?.click()`);
    await waitFor(client, `document.querySelectorAll(".spot-line").length > 0`);
    const spot = await evaluate(client, `(() => ({
      lines: document.querySelectorAll(".spot-line").length,
      overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
    }))()`);
    expect(spot.lines >= 2 && spot.overflow <= 1, `Bug Spotter shows code lines with no overflow (lines ${spot.lines}, overflow ${spot.overflow}px)`);
    await evaluate(client, `document.querySelector('.spot-line')?.click()`);
    await sleep(150);
    const spotFeedback = await evaluate(client, `(() => {
      const box = document.querySelector(".game-feedback");
      return { shown: Boolean(box && !box.hidden), text: box?.innerText || "" };
    })()`);
    expect(spotFeedback.shown && spotFeedback.text.length > 5, `Bug Spotter explains a tapped line (got ${JSON.stringify(spotFeedback.text.slice(0, 80))})`);
    const arcadeErrors = errorsSince(client.events, arcadeStart);
    if (arcadeErrors.length) consoleErrors += arcadeErrors.length;
    expect(arcadeErrors.length === 0, `arcade console errors: ${arcadeErrors.slice(0, 2).join(" | ")}`);

    return {
      skipped: false,
      browser: browserName,
      routes: routesChecked,
      prompts: promptsAsked,
      consoleErrors,
      overflowIssues,
    };
  } finally {
    try { client?.ws?.close(); } catch {}
    stopBrowser(browser);
    await new Promise((done) => server.close(() => done()));
  }
}
