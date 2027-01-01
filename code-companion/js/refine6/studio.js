// Refine AI 6 studio: a full-screen, local-first workspace inside Code Companion.
// Every panel calls a real module from js/refine6 (providers, router, knowledge,
// research, tools, agent, memory, context, training, benchmarks). Nothing here
// fakes a result: a value that is not available is shown as unavailable.

import { esc, icon, md, highlight, copyText, toast, download, trap, confirmDialog } from "../util.js";
import { openExternal, invoke } from "../cc/bridge.js";
import { buildLocalModel, retrieveCourse } from "../refine-local.js";
import { LESSONS } from "../data/lessons/index.js";
import { GODOT_LESSONS } from "../data/godot.js";
import { HOMEWORK } from "../data/homework.js";
import { runner } from "../runner.js";
import { PROVIDER_KINDS, createProvider } from "./providers.js";
import { classifyTask, needsWebResearch, selectModel, recommendModels } from "./router.js";
import { getHardwareInfo, assessHardware } from "./hardware.js";
import { validateImageFile, readImageFile, imageMessageContent, imageCapability, fitsImagePayload } from "./attachments.js";
import * as kb from "./kb.js";
import { SUPPORTED_EXTENSIONS } from "./kb-parse.js";
import { SEARCH_PROVIDERS, searchWeb, fetchPage, research as runResearch, researchSources, buildResearchBlock } from "./research.js";
import { TOOLS, executeTool } from "./tools.js";
import { selectTools } from "./tool-policy.js";
import { runAgent, parseBareToolCallText } from "./agent.js";
import * as memory from "./memory.js";
import { buildContext } from "./context.js";
import * as training from "./training.js";
import { BENCH_VERSION, BENCH_CATEGORIES, BENCH_SUITE, BENCH_TOOLS, benchMaxTokens, benchThinking, benchToolsFor, benchSystemFor } from "./bench-suite.js";
import * as bench from "./benchmark.js";
import { loadStudioSettings, saveStudioSettings } from "./settings.js";
import {
  engineStatus, engineUnload, engineTouch, engineDownload, engineCancelDownload, engineRemove,
  pickNativeModel, mergeModels, estimateRamMb, modelCompatibility, normaliseStatus, catalogEntry,
  RECOMMENDED_CONTEXT, RECOMMENDED_IDLE_SEC,
} from "./local-engine.js";
import { ensureNativeModel } from "./native-service.js";
import { isIdentityQuestion, isConfusionFollowUp, identityAnswer, identityPromptBlock, runtimeLabel } from "./identity.js";
import { classifyConversation } from "./conversation.js";
import { buildSystemPrompt, trimConversation } from "./prompt.js";
import {
  tabList, formatMs, formatBytesUi, percent, truncate, safeJson, sourceBadge,
  providerReady, providerSummary, embeddingPlan, defaultToolArgs, packageLabel, countBy, clampNumber,
  redactSecrets, NO_MODEL_LABEL, EXTERNAL_PROVIDER_LABEL,
} from "./studio-helpers.js";

const CHAT_KEY = "python-studio.refine6.chat.v1";
const TABS = tabList();



const SUGGESTIONS = [
  { text: "What model are you?", label: "What model are you?", hint: "See the active engine and model", icon: "brain" },
  { text: "hi", label: "Say hi", hint: "Quick greeting, no model load", icon: "sparkle" },
  { text: "Write hi in Godot with GDScript.", label: "Write hi in Godot", hint: "A tiny GDScript example", icon: "cube" },
  { text: "Explain what a Python list is, with one example.", label: "Explain Python lists", hint: "A clear explanation with code", icon: "book" },
  { text: "What is the latest stable Python release, and when was it published?", label: "Latest Python release", hint: "Research the web and cite sources", icon: "globe" },
];

/* ------------------------------ state ------------------------------ */

const S = {
  open: false,
  tab: "chat",
  settings: loadStudioSettings(),
  untrap: null,
  lastFocus: null,
  provider: null,
  providerKey: "",
  providerStatus: { state: "", label: "" },
  localModel: null,
  localError: "",
  engine: { status: null, poll: null, loading: false, unloading: false, error: "" },
  chat: {
    messages: loadChat(),
    busy: false,
    controller: null,
    phase: "",
    toolLog: [],
    pendingResearch: null,
    attachment: null,
    attaching: false,
    attachError: "",
  },
  models: {
    loaded: false,
    error: "",
    status: "",
    test: null,
    discovered: null,
    running: null,
    hardware: null,
    routePrompt: "What is the latest stable Python release?",
    routePreview: null,
  },
  kb: {
    importing: false,
    log: [],
    query: "",
    results: null,
    error: "",
  },
  research: {
    busy: false,
    controller: null,
    question: "",
    progress: [],
    result: null,
    selected: new Set(),
    error: "",
  },
  tools: {
    selected: "calculator",
    argsByTool: {},
    busy: false,
    result: null,
    history: [],
  },
  memory: {
    editing: null,
    message: "",
  },
  train: {
    probeLoaded: false,
    probeStatus: "idle",
    probe: null,
    hardware: null,
    datasetText: training.STARTER_DATASET,
    validation: null,
    form: { baseModel: "", method: "lora", epochs: 2, loraRank: 8, learningRate: 0.0002, maxSeqLen: 512 },
    jobId: "",
    dir: "",
    job: null,
    poll: null,
    pollErrors: 0,
    registeredJob: "",
    busy: false,
    error: "",
    message: "",
  },
  bench: {
    loaded: false,
    busy: false,
    controller: null,
    progress: null,
    lastRun: null,
    viewId: "",
    who: "native",
    compareA: "",
    compareB: "",
    selectedCats: new Set(BENCH_CATEGORIES.map((cat) => cat.id)),
    runs: [],
    comparison: null,
    error: "",
    note: "",
  },
};

let root = null;
let shell = null;

/* ------------------------------ small helpers ------------------------------ */

function $s(selector, scope = document) {
  return scope ? scope.querySelector(selector) : null;
}
function $$s(selector, scope = document) {
  return scope ? Array.from(scope.querySelectorAll(selector)) : [];
}
function panelFor(tab) {
  return shell ? $s(`[data-panel="${tab}"]`, shell) : null;
}
function readJson(key, fallback) {
  try {
    if (typeof localStorage === "undefined") return fallback;
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key, value) {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or full storage: the studio keeps working in memory.
  }
}
function stripHtml(text) {
  return String(text == null ? "" : text).replace(/<[^>]*>/g, "");
}
function appendNotice(current, addition) {
  return current ? `${current} ${addition}` : addition;
}
function errorMessage(error, fallback = "Something went wrong.") {
  if (!error) return fallback;
  const raw = typeof error === "string" ? error : (error.message || fallback);
  // Error notices are shown in the chat and in panels: never show a key.
  return redactSecrets(raw);
}
function saveSettings() {
  S.settings = saveStudioSettings(S.settings);
}
function kindLabel(kind) {
  const found = (Array.isArray(PROVIDER_KINDS) ? PROVIDER_KINDS : []).find((k) => k.id === kind);
  return found ? found.label : String(kind || "custom");
}
function sourceCountLabel(sources) {
  const n = Array.isArray(sources) ? sources.length : 0;
  return n === 1 ? "1 source" : `${n} sources`;
}

/* ------------------------------ markdown ------------------------------ */

function inlineMd(text, sourceCount = 0) {
  let html = md(text);
  if (sourceCount > 0) {
    html = html.replace(/\[(\d{1,3})\](?!\()/g, (match, num) => {
      const n = Number(num);
      return n >= 1 && n <= sourceCount ? `<a class="r6-cite" href="#r6-src-${n}" data-cite="${n}">[${n}]</a>` : match;
    });
  }
  return html;
}

function renderBlocks(value, sourceCount = 0) {
  const lines = String(value || "").split(/\r?\n/);
  const out = [];
  let para = [];
  let list = null;
  let table = [];
  const flushPara = () => {
    if (!para.length) return;
    out.push(`<p>${para.map((line) => inlineMd(line, sourceCount)).join("<br>")}</p>`);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    out.push(`<${list.type}>${list.items.map((item) => `<li>${inlineMd(item, sourceCount)}</li>`).join("")}</${list.type}>`);
    list = null;
  };
  const flushTable = () => {
    if (!table.length) return;
    const rows = table.map((row) => row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim()));
    const body = rows.filter((cells, index) => !(index === 1 && cells.every((cell) => /^:?-{2,}:?$/.test(cell))));
    const head = body.shift() || [];
    out.push(`<div class="r6-scroll-x"><table class="r6-table"><thead><tr>${head.map((cell) => `<th>${inlineMd(cell, sourceCount)}</th>`).join("")}</tr></thead><tbody>${body.map((cells) => `<tr>${cells.map((cell) => `<td>${inlineMd(cell, sourceCount)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
    table = [];
  };
  const flushAll = () => { flushPara(); flushList(); flushTable(); };
  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+$/, "");
    const trimmed = line.trim();
    if (!trimmed) { flushAll(); continue; }
    if (/^\|.*\|$/.test(trimmed)) { flushPara(); flushList(); table.push(trimmed); continue; }
    if (table.length) flushTable();
    const heading = trimmed.match(/^#{1,6}\s+(.+)$/);
    if (heading) { flushPara(); flushList(); out.push(`<h4>${inlineMd(heading[1], sourceCount)}</h4>`); continue; }
    const quote = trimmed.match(/^>\s?(.+)$/);
    if (quote) { flushPara(); flushList(); out.push(`<blockquote>${inlineMd(quote[1], sourceCount)}</blockquote>`); continue; }
    const bullet = trimmed.match(/^[-*•]\s+(.+)$/);
    if (bullet) {
      flushPara();
      if (!list || list.type !== "ul") { flushList(); list = { type: "ul", items: [] }; }
      list.items.push(bullet[1]);
      continue;
    }
    const ordered = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (ordered) {
      flushPara();
      if (!list || list.type !== "ol") { flushList(); list = { type: "ol", items: [] }; }
      list.items.push(ordered[1]);
      continue;
    }
    flushList();
    para.push(line);
  }
  flushAll();
  return out.join("");
}

function codeBlockHtml(lang, code, streaming = false) {
  const raw = String(lang || "").toLowerCase();
  const shown = raw === "py" ? "python" : raw === "js" ? "javascript" : raw;
  const label = shown || "code";
  const highlighted = shown === "python" || shown === "gdscript" ? highlight(code, shown) : esc(code);
  return `<div class="r6-code" data-lang="${esc(label)}">`
    + `<div class="r6-code-head"><span class="r6-code-lang">${icon("code")}${esc(label)}</span>`
    + `<button class="r6-code-copy" type="button" data-act="copy-code" aria-label="Copy ${esc(label)} code" title="Copy code">${icon("copy")}<span>Copy</span></button></div>`
    + `<pre><code>${highlighted}</code></pre></div>`;
}

function renderMarkdown(text, sources = []) {
  const count = Array.isArray(sources) ? sources.length : 0;
  const raw = String(text || "");
  const fence = /```([a-z0-9+#-]*)[ \t]*\r?\n?([\s\S]*?)```/gi;
  let out = "";
  let last = 0;
  let match;
  while ((match = fence.exec(raw))) {
    out += renderBlocks(raw.slice(last, match.index), count);
    const lang = String(match[1] || "").toLowerCase();
    const code = String(match[2] || "").replace(/\n$/, "");
    out += codeBlockHtml(lang, code);
    last = fence.lastIndex;
  }
  const tail = raw.slice(last);
  // While an answer streams in, the closing fence can still be missing: show the
  // open block as a code window instead of a wall of raw backticks and markdown.
  const open = tail.match(/```([a-z0-9+#-]*)[ \t]*\r?\n?([\s\S]*)$/i);
  if (open) {
    out += renderBlocks(tail.slice(0, open.index), count);
    out += codeBlockHtml(String(open[1] || "").toLowerCase(), String(open[2] || "").replace(/\n$/, ""), true);
  } else {
    out += renderBlocks(tail, count);
  }
  return out || "<p></p>";
}

/* ------------------------------ sources ------------------------------ */

function sourceCardHtml(source, index, prefix = "r6-src") {
  const n = Number(source.n || index + 1);
  const isLocal = source.local || source.status === "local";
  const badge = isLocal ? { label: "local doc", tone: "idle" } : sourceBadge(source.status);
  const title = source.title || source.docName || "Untitled source";
  const site = source.site || "";
  const date = source.publishedAt ? String(source.publishedAt).slice(0, 10) : "";
  const meta = [site, date, typeof source.score === "number" ? `score ${source.score.toFixed(2)}` : ""].filter(Boolean).join(" · ");
  const url = source.url && /^https?:\/\//i.test(source.url) ? source.url : "";
  return `<div class="r6-source" id="${prefix}-${n}">
    <div class="r6-source-head">
      <span class="r6-source-num">${isLocal ? "D" : n}</span>
      <span class="r6-source-title">${esc(title)}</span>
      <span class="r6-pill ${badge.tone}">${esc(badge.label)}</span>
    </div>
    ${meta ? `<div class="r6-source-meta">${esc(meta)}</div>` : ""}
    ${url ? `<a class="r6-source-link" href="${esc(url)}" data-act="open-url" data-url="${esc(url)}" rel="noopener noreferrer" target="_blank">${esc(truncate(url, 90))}</a>` : ""}
    ${source.excerpt || source.snippet ? `<div class="r6-source-excerpt">${esc(truncate(source.excerpt || source.snippet, 320))}</div>` : ""}
  </div>`;
}

function sourcesHtml(sources, kbSources = []) {
  const web = Array.isArray(sources) ? sources : [];
  const local = Array.isArray(kbSources) ? kbSources : [];
  if (!web.length && !local.length) return "";
  const parts = [];
  if (web.length) {
    parts.push(`<div class="r6-sources" aria-label="Web sources"><span class="r6-sources-title">${esc(sourceCountLabel(web))}</span>${web.map((source, index) => sourceCardHtml(source, index)).join("")}</div>`);
  }
  if (local.length) {
    // Local document cards use their own anchor prefix so they never collide with web sources.
    parts.push(`<div class="r6-sources" aria-label="Local document sources"><span class="r6-sources-title">Local documents</span>${local.map((source, index) => sourceCardHtml(source, index, "r6-doc")).join("")}</div>`);
  }
  return parts.join("");
}

/* ------------------------------ storage: chat ------------------------------ */

function loadChat() {
  const raw = readJson(CHAT_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .slice(-20)
    .map((m) => {
      // Saved chats from earlier builds keep their text, but an old offline
      // label or notice is moved to the current studio label.
      const meta = m.meta && typeof m.meta === "object" ? { ...m.meta } : {};
      if (meta.mode === "local" || meta.mode === "local-fallback") meta.label = "Earlier reply (course helper)";
      if (typeof meta.label === "string") meta.label = meta.label.replace(/Refine Local 5/g, "Refine Local 6");
      const notice = typeof m.notice === "string" ? m.notice.replace(/Refine Local 5/g, "Refine Local 6").slice(0, 800) : "";
      return {
        role: m.role,
        content: m.content.slice(0, 12000),
        sources: Array.isArray(m.sources) ? m.sources.slice(0, 10).map((s) => ({ ...s, excerpt: String(s.excerpt || "").slice(0, 600) })) : [],
        kbSources: Array.isArray(m.kbSources) ? m.kbSources.slice(0, 8) : [],
        courseSources: Array.isArray(m.courseSources) ? m.courseSources.slice(0, 4) : [],
        links: Array.isArray(m.links) ? m.links.slice(0, 6) : [],
        notice,
        meta,
        time: Number(m.time) || 0,
      };
    });
}

function saveChat() {
  const safe = S.chat.messages.slice(-20).map((m) => ({
    role: m.role,
    content: stripHtml(m.content || "").slice(0, 12000),
    sources: (m.sources || []).slice(0, 10).map((s) => ({
      n: s.n, title: s.title, url: s.url, site: s.site, publishedAt: s.publishedAt,
      status: s.status, score: s.score, excerpt: String(s.excerpt || "").slice(0, 600), kind: s.kind,
    })),
    kbSources: (m.kbSources || []).slice(0, 8),
    courseSources: (Array.isArray(m.courseSources) ? m.courseSources : []).slice(0, 4),
    links: (Array.isArray(m.links) ? m.links : []).slice(0, 6),
    notice: typeof m.notice === "string" ? m.notice.slice(0, 800) : "",
    meta: m.meta && typeof m.meta === "object" ? m.meta : {},
    time: m.time || 0,
  }));
  writeJson(CHAT_KEY, safe);
}

/* ------------------------------ provider helpers ------------------------------ */

function discoveredCount() {
  return Array.isArray(S.models.discovered) ? S.models.discovered.length : 0;
}

/** Provider readiness with the current discovered model list (for auto routing). */
function providerReadyNow() {
  return providerReady(S.settings, { discovered: discoveredCount() });
}

function getProvider() {
  const key = JSON.stringify(S.settings.provider || {});
  if (S.provider && S.providerKey === key) return S.provider;
  try {
    S.provider = createProvider(S.settings.provider);
    S.providerKey = key;
    S.models.error = "";
  } catch (error) {
    S.provider = null;
    S.providerKey = "";
    S.models.error = `Provider settings are not valid: ${errorMessage(error)}`;
  }
  return S.provider;
}

function getLocalModel() {
  if (S.localModel) return S.localModel;
  try {
    S.localModel = buildLocalModel({ lessons: LESSONS, godotLessons: GODOT_LESSONS, homework: HOMEWORK });
    S.localError = "";
  } catch (error) {
    S.localModel = null;
    S.localError = errorMessage(error, "The local model could not load.");
  }
  return S.localModel;
}

/**
 * Choose the model for one request. Manual mode uses the typed model. Auto mode
 * scores the discovered models for this task, then falls back to the typed model.
 */
function pickChatModel(taskText, { hasDocuments = false } = {}) {
  const typed = String((S.settings.provider || {}).model || "").trim();
  if (S.settings.mode === "manual") {
    return { id: typed, reason: typed ? "manual" : "no-model", taskInfo: null };
  }
  let taskInfo = null;
  try { taskInfo = classifyTask(String(taskText || ""), { hasDocuments }); } catch { taskInfo = null; }
  const models = Array.isArray(S.models.discovered) ? S.models.discovered : [];
  const picked = selectModel({ taskInfo: taskInfo || {}, models, mode: "auto", measured: {} });
  if (picked && picked.id) return { id: picked.id, reason: picked.reason, taskInfo };
  return typed ? { id: typed, reason: "typed-model", taskInfo } : { id: "", reason: "no-models", taskInfo };
}

function buildToolCtx({ signal, onEvent = null } = {}) {
  const settings = S.settings;
  const network = Boolean(settings.useWeb || settings.tools.web_search || settings.tools.web_fetch);
  return {
    enabledTools: Object.entries(settings.tools).filter(([, on]) => on).map(([name]) => name),
    permissions: { network, code: Boolean(settings.tools.python) },
    timeoutMs: 15000,
    kbSearch: async (query, limit) => {
      const out = await kb.hybridSearch(String(query || ""), { limit: clampNumber(limit, 1, 10, 4) });
      return out.results;
    },
    memorySearch: async (query, limit) => memory.retrieve(String(query || ""), clampNumber(limit, 1, 8, 4)),
    webSearch: async (query, opts = {}) => searchWeb({
      provider: settings.research.provider,
      apiKey: settings.research.apiKey,
      endpoint: settings.research.endpoint,
      query: String(query || ""),
      count: clampNumber(opts.count, 1, 10, 5),
      signal: opts.signal || signal,
    }),
    webFetch: async (url, opts = {}) => fetchPage(String(url || ""), { signal: opts.signal || signal }),
    runPython: async (code, opts = {}) => {
      const result = await runner.run({ code: String(code || ""), timeout: clampNumber(opts.timeout, 3000, 20000, 12000) });
      return { stdout: result.stdout || "", stderr: result.stderr || "", error: result.error || "" };
    },
    onEvent: typeof onEvent === "function" ? onEvent : undefined,
  };
}

async function syncEmbeddingProvider() {
  const info = embeddingInfo();
  if (S.settings.kbEmbeddings && info.supported && info.model && info.provider) {
    const provider = info.provider;
    const model = info.model;
    kb.setEmbeddingProvider(async ({ input }) => provider.embeddings({ input, model }));
    return true;
  }
  kb.setEmbeddingProvider(null);
  return false;
}

/* ------------------------------ shell, header, tabs ------------------------------ */

function mount() {
  root = document.createElement("div");
  root.id = "refineStudioRoot";
  root.hidden = true;
  root.innerHTML = `<div class="r6-overlay" id="r6Overlay">
    <div class="r6-shell" id="r6Shell" role="dialog" aria-modal="true" aria-labelledby="r6Title" tabindex="-1">
      <header class="r6-head">
        <span class="r6-head-mark" aria-hidden="true">${icon("sparkle")}</span>
        <div class="r6-head-copy">
          <h2 class="r6-title" id="r6Title">Refine AI <span>6</span></h2>
          <div class="r6-sub"><span class="r6-dot" id="r6HeaderDot" data-state="idle" aria-hidden="true"></span><span id="r6Sub">Refine AI 6 · built-in engine</span></div>
        </div>
        <div class="r6-head-actions">
          <button class="r6-btn ghost sm" type="button" data-act="close" aria-label="Close Refine AI 6">${icon("x")}<span>Close</span></button>
        </div>
      </header>
      <nav class="r6-tabs" id="r6Tablist" role="tablist" aria-label="Refine AI 6 sections">
        ${TABS.map((tab) => `<button class="r6-tab" type="button" role="tab" id="r6-tab-${tab.id}" data-tab="${tab.id}" aria-controls="r6-panel-${tab.id}" aria-selected="false" tabindex="-1">${icon(tab.icon)}<span>${esc(tab.label)}</span></button>`).join("")}
      </nav>
      <div class="r6-body">
        ${TABS.map((tab) => `<section class="r6-panel" id="r6-panel-${tab.id}" data-panel="${tab.id}" role="tabpanel" aria-labelledby="r6-tab-${tab.id}" tabindex="0" hidden></section>`).join("")}
      </div>
    </div>
  </div>`;
  document.body.appendChild(root);
  shell = $s("#r6Shell", root);
  shell.addEventListener("click", onClick);
  shell.addEventListener("change", onChange);
  shell.addEventListener("input", onInput);
  shell.addEventListener("submit", onSubmit);
  shell.addEventListener("keydown", onShellKey);
  updateHeader();
}

function updateHeader() {
  if (!shell) return;
  const sub = $s("#r6Sub", shell);
  const dot = $s("#r6HeaderDot", shell);
  if (!sub || !dot) return;
  const native = activeEngine() === "native";
  const status = S.engine.status;
  let label;
  let ready;
  if (native) {
    label = status ? runtimeLabel(status) : "Refine AI 6 · built-in engine";
    ready = Boolean(status && status.loaded);
  } else {
    const summary = providerSummary(S.settings, { discovered: discoveredCount() });
    label = summary.label;
    ready = summary.ready;
  }
  try {
    const adapter = typeof training.activeAdapter === "function" ? training.activeAdapter() : null;
    if (adapter && adapter.name) label += ` · adapter: ${adapter.name} (metadata)`;
  } catch { /* adapters are optional */ }
  sub.textContent = label;
  const busy = S.chat.busy || S.research.busy || S.bench.busy || S.kb.importing || S.train.busy || S.engine.loading || S.engine.unloading;
  let state = ready ? "ok" : "idle";
  if (!native && badgeState()) state = badgeState();
  if (native && S.engine.error) state = "bad";
  if (busy) state = "busy";
  dot.dataset.state = state;
  dot.title = native
    ? (status && status.loaded ? `Local model loaded: ${label}` : (status && status.runtimeAvailable ? "Built-in engine ready. A model loads on demand." : "Built-in engine unavailable in this preview."))
    : (ready ? `External provider configured: ${label}` : "No external provider configured.");
}


function badgeState() {
  if (S.providerStatus && S.providerStatus.state) return S.providerStatus.state;
  return "";
}

function showTab(tab, moveFocus = false) {
  if (!shell) return;
  if (!TABS.some((t) => t.id === tab)) tab = "chat";
  S.tab = tab;
  for (const btn of $$s(".r6-tab", shell)) {
    const on = btn.dataset.tab === tab;
    btn.setAttribute("aria-selected", String(on));
    btn.tabIndex = on ? 0 : -1;
  }
  for (const panel of $$s(".r6-panel", shell)) {
    const on = panel.dataset.panel === tab;
    panel.hidden = !on;
    panel.classList.toggle("is-active", on);
  }
  if (moveFocus) $s(`#r6-tab-${tab}`, shell)?.focus();
  renderTab(tab);
  updateHeader();
}

function renderTab(tab) {
  switch (tab) {
    case "chat":
      renderChatShell();
      syncChatControls();
      renderChatThread();
      renderPendingResearch();
      renderChatStatus();
      break;
    case "models":
      renderModels();
      refreshEngineStatus(false).then(() => { if (S.tab === "models") renderModels(); }).catch(() => {});
      if (!S.models.loaded) refreshModels();
      break;
    case "knowledge":
      renderKnowledge();
      break;
    case "research":
      renderResearch();
      break;
    case "tools":
      renderTools();
      break;
    case "memory":
      renderMemory();
      break;
    case "train":
      openTrain();
      break;
    case "bench":
      openBench();
      break;
    default:
      break;
  }
}

function stopAllWork() {
  try { S.chat.controller?.abort(); } catch { /* already done */ }
  try { S.research.controller?.abort(); } catch { /* already done */ }
  try { S.bench.controller?.abort(); } catch { /* already done */ }
  stopEnginePoll();
  stopTrainPolling();
}

// The studio re-checks the Refine AI licence itself, so no caller can skip the gate.
let licenceOk = false;

export function openStudio(options = {}) {
  if (!licenceOk) {
    import("../licence.js").then(({ openLicenceGate, refineLicenceUnlocked }) => {
      if (!refineLicenceUnlocked()) {
        openLicenceGate({ onUnlock: () => { licenceOk = true; openStudio(options); }, reason: "studio" });
        return;
      }
      licenceOk = true;
      openStudio(options);
    }).catch((error) => {
      console.warn("The Refine AI studio could not check its licence:", error);
    });
    return;
  }
  if (!root) mount();
  if (!root) return;
  S.open = true;
  S.lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  root.hidden = false;
  document.body.classList.add("r6-open");
  S.untrap?.();
  S.untrap = trap(shell);
  const wanted = typeof options.tab === "string" && TABS.some((t) => t.id === options.tab) ? options.tab : S.tab;
  S.tab = wanted;
  showTab(wanted);
  syncEmbeddingProvider().then(() => { if (S.open && S.tab === "knowledge") renderKnowledge(); }).catch(() => {});
  refreshEngineStatus(false).then(() => { if (S.tab === "models") renderModels(); }).catch(() => {});
  window.setTimeout(() => {
    const target = $s(`#r6-tab-${S.tab}`, shell);
    if (target && root && !root.hidden) target.focus();
  }, 40);
}

export function closeStudio() {
  // Closing always clears the cached licence result, so the next open checks again.
  licenceOk = false;
  if (!root || root.hidden) return;
  stopAllWork();
  S.open = false;
  root.hidden = true;
  document.body.classList.remove("r6-open");
  S.untrap?.();
  S.untrap = null;
  if (S.lastFocus && S.lastFocus.isConnected) S.lastFocus.focus({ preventScroll: true });
  S.lastFocus = null;
}

function onShellKey(event) {
  if (event.key === "Escape") {
    if (document.querySelector("#modalRoot .overlay")) return;
    event.preventDefault();
    closeStudio();
    return;
  }
  const tabBtn = event.target.closest && event.target.closest(".r6-tab");
  if (tabBtn) {
    const index = TABS.findIndex((t) => t.id === tabBtn.dataset.tab);
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      const step = event.key === "ArrowRight" ? 1 : -1;
      const next = TABS[(index + step + TABS.length) % TABS.length].id;
      S.tab = next;
      showTab(next, true);
      return;
    }
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const next = event.key === "Home" ? TABS[0].id : TABS[TABS.length - 1].id;
      S.tab = next;
      showTab(next, true);
      return;
    }
  }
  if (event.target && event.target.id === "r6Prompt" && event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendChat();
  }
  if (event.target && event.target.id === "r6Composer" && event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    sendChat();
  }
}

/* ------------------------------ chat ------------------------------ */

function chatShellHtml() {
  return `<div class="r6-chat">
    <div class="r6-chat-bar">
      <div class="r6-chat-who"><span class="r6-dot" id="r6ChatDot" data-state="idle" aria-hidden="true"></span><b id="r6ChatWho">Refine AI 6</b><span class="r6-hint" id="r6ChatMode"></span></div>
      <div class="r6-chat-toggles">
        <div class="r6-modes" role="group" aria-label="Assistant mode">
          <button class="r6-seg" type="button" id="r6ModeGeneral" data-act="mode-set" data-mode="general" aria-pressed="true" title="General conversation, knowledge, code and writing">General</button>
          <button class="r6-seg" type="button" id="r6ModeStudy" data-act="mode-set" data-mode="study" aria-pressed="false" title="Adds relevant course notes as optional context">Study</button>
        </div>
        <button class="r6-chip r6-engine-chip" type="button" id="r6EngineChip" data-act="engine-open" title="Change the engine or model in Models">Built-in engine</button>
        <label class="r6-check" title="Search your local documents as optional context"><input type="checkbox" id="r6UseKb"> Knowledge</label>
        <label class="r6-check" title="Research the live web and cite sources"><input type="checkbox" id="r6UseWeb"> Web</label>
        <label class="r6-check" title="Use saved long-term memories"><input type="checkbox" id="r6UseMem"> Memory</label>
        <label class="r6-check" title="Let the built-in model reason before it answers (slower, about 30 to 60 seconds on a CPU)"><input type="checkbox" id="r6Thinking"> Think</label>
        <button class="r6-btn ghost sm r6-newchat" type="button" data-act="chat-new">${icon("refresh")} New chat</button>
      </div>
    </div>
    <div class="r6-chat-status" id="r6Pending" hidden></div>
    <div class="r6-thread-wrap">
      <div class="r6-thread" id="r6ChatThread" role="log" aria-label="Conversation" aria-live="polite"></div>
      <button class="r6-jump" id="r6Jump" type="button" data-act="chat-jump" aria-label="Jump to the latest message" title="Jump to the latest message" hidden>${icon("chevron")}<span>Latest</span></button>
    </div>
    <div class="r6-chat-status" id="r6ChatStatus" aria-live="polite"></div>
    <form class="r6-composer" id="r6Composer">
      <div class="r6-composer-card">
        <div id="r6AttachWrap"></div>
        <div class="r6-composer-row">
          <button class="r6-attach-btn" type="button" data-act="chat-attach" title="Attach an image (JPEG, PNG, WebP or GIF, up to 4 MB)" aria-label="Attach an image (JPEG, PNG, WebP or GIF, up to 4 MB)">${icon("image")}<span>Image</span></button>
          <input type="file" id="r6ImageInput" accept="image/jpeg,image/png,image/webp,image/gif" hidden aria-label="Attach an image">
          <textarea id="r6Prompt" class="r6-textarea" rows="1" placeholder="Message Refine AI 6 — ask anything…" aria-label="Message Refine AI 6" spellcheck="false"></textarea>
        </div>
        <div class="r6-composer-actions">
          <span class="r6-hint" id="r6ComposerHint">Built-in engine · runs on this PC · $0</span>
          <span class="r6-composer-keys" aria-hidden="true"><kbd>Enter</kbd> send <span>·</span> <kbd>Shift</kbd>+<kbd>Enter</kbd> new line</span>
          <button class="r6-btn r6-send-btn" type="submit" id="r6Send">${icon("send")} Send</button>
          <button class="r6-btn danger ghost" type="button" data-act="chat-stop" id="r6Stop" hidden>${icon("stop")} Stop</button>
        </div>
      </div>
    </form>
  </div>`;
}

function renderChatShell() {
  const panel = panelFor("chat");
  if (!panel) return;
  if (!$s(".r6-chat", panel)) panel.innerHTML = `<div class="r6-panel-inner r6-chat-wrap">${chatShellHtml()}</div>`;
  const thread = $s("#r6ChatThread", panel);
  if (thread && thread.dataset.bound !== "1") {
    thread.dataset.bound = "1";
    thread.addEventListener("scroll", updateJumpButton, { passive: true });
  }
  renderChatAttachment();
  autoGrowComposer();
  updateJumpButton();
}

function syncChatControls() {
  if (!shell) return;
  const s = S.settings;
  const set = (selector, value) => { const el = $s(selector, shell); if (el) el.checked = !!value; };
  set("#r6UseKb", s.useKb);
  set("#r6UseWeb", s.useWeb);
  set("#r6UseMem", s.useMemory);
  set("#r6Thinking", s.thinking);
  const native = activeEngine() === "native";
  const status = S.engine.status;
  const summary = providerSummary(s, { discovered: discoveredCount() });
  const who = $s("#r6ChatWho", shell);
  if (who) {
    who.textContent = native
      ? (status ? runtimeLabel(status) : "Refine AI 6 · built-in engine")
      : (summary.ready ? summary.label : EXTERNAL_PROVIDER_LABEL);
  }
  const chip = $s("#r6EngineChip", shell);
  if (chip) {
    chip.textContent = native ? "Built-in engine" : "External provider";
    chip.dataset.engine = native ? "native" : "provider";
    chip.title = native ? "Runs on this PC with the bundled llama.cpp worker" : "Uses the external provider set in Models";
  }
  for (const mode of ["general", "study"]) {
    const btn = $s(mode === "study" ? "#r6ModeStudy" : "#r6ModeGeneral", shell);
    if (btn) {
      const on = (s.assistantMode || "general") === mode;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", String(on));
    }
  }
  const modeEl = $s("#r6ChatMode", shell);
  if (modeEl) {
    const modeLabel = s.assistantMode === "study" ? "Study · course notes optional" : "General chat";
    const stateLabel = native
      ? (status && status.loaded ? "model loaded" : S.engine.loading ? "loading model" : (status && Array.isArray(status.models) && status.models.length ? "loads on first message" : "no model installed"))
      : (summary.ready ? "external provider" : "external not configured");
    modeEl.textContent = `${modeLabel} · ${stateLabel}`;
  }
  const hint = $s("#r6ComposerHint", shell);
  if (hint) {
    hint.textContent = native
      ? (s.useWeb ? "Built-in engine · web research on · cites [n]" : s.autoResearch ? "Built-in engine · local · auto web research for current facts" : "Built-in engine · runs on this PC · $0")
      : "External provider · requests go to the endpoint you configured";
  }
  const dot = $s("#r6ChatDot", shell);
  if (dot) {
    let st = "idle";
    if (native) st = S.engine.loading || S.chat.busy ? "busy" : (status && status.loaded ? (S.engine.error ? "bad" : "ok") : "idle");
    else st = summary.ready ? (badgeState() || "ok") : "idle";
    dot.dataset.state = st;
  }
  const welcomeStateEl = $s("#r6WelcomeState", shell);
  if (welcomeStateEl) welcomeStateEl.innerHTML = welcomeStateHtml();
  updateComposer();
}

function updateComposer() {
  if (!shell) return;
  const input = $s("#r6Prompt", shell);
  const send = $s("#r6Send", shell);
  const stop = $s("#r6Stop", shell);
  const file = $s("#r6ImageInput", shell);
  const canSend = Boolean(String(input ? input.value : "").trim()) || Boolean(S.chat.attachment);
  if (send) send.disabled = S.chat.busy || S.chat.attaching || !canSend;
  if (stop) stop.hidden = !S.chat.busy;
  const attachBtn = $s('[data-act="chat-attach"]', shell);
  if (input) input.disabled = S.chat.busy;
  if (file) file.disabled = S.chat.busy || S.chat.attaching;
  if (attachBtn) attachBtn.disabled = S.chat.busy || S.chat.attaching;
  const form = $s("#r6Composer", shell);
  if (form) form.classList.toggle("is-busy", S.chat.busy);
  autoGrowComposer();
}

/** Keep the message box one line tall until the text wraps, then grow up to 200px. */
function autoGrowComposer() {
  const input = $s("#r6Prompt", shell);
  if (!input || input.disabled) return;
  input.style.height = "auto";
  const max = 200;
  const wanted = Math.max(46, Math.min(max, input.scrollHeight || 46));
  input.style.height = `${wanted}px`;
  input.style.overflowY = (input.scrollHeight || 0) > max ? "auto" : "hidden";
}

function formatMsgTime(time) {
  const ms = Number(time) || 0;
  if (!ms) return "";
  try {
    return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

/** The welcome card shows the real engine state, never a made-up status. */
function welcomeStateHtml() {
  const native = activeEngine() === "native";
  const status = S.engine.status;
  if (!native) {
    const summary = providerSummary(S.settings, { discovered: discoveredCount() });
    if (summary.ready) {
      return `<span class="r6-pill good">External provider ready</span><span class="r6-welcome-hint">${esc(summary.label)}</span>`;
    }
    return `<span class="r6-pill idle">External provider not configured</span><span class="r6-welcome-hint">Open Models to set an endpoint and model.</span><button class="r6-btn ghost sm" type="button" data-act="engine-open">${icon("sliders")} Open Models</button>`;
  }
  if (status && status.loaded) {
    return `<span class="r6-pill good">Model loaded</span><span class="r6-welcome-hint">${esc(runtimeLabel(status))} · on this PC · $0</span>`;
  }
  if (S.engine.loading) {
    return `<span class="r6-pill warn">Loading model…</span><span class="r6-welcome-hint">The model loads on demand.</span>`;
  }
  const installed = Boolean(status && Array.isArray(status.models) && status.models.length);
  if (installed) {
    return `<span class="r6-pill idle">Loads on first message</span><span class="r6-welcome-hint">Built-in engine · runs on this PC · $0</span>`;
  }
  return `<span class="r6-pill idle">No model installed yet</span><span class="r6-welcome-hint">Download the recommended model once in Models.</span><button class="r6-btn ghost sm" type="button" data-act="engine-open">${icon("sliders")} Open Models</button>`;
}

/** Draw the pending image preview and any attachment error under the composer. */
function renderChatAttachment() {
  const wrap = $s("#r6AttachWrap", shell);
  if (!wrap) return;
  const attachment = S.chat.attachment;
  const error = S.chat.attachError || "";
  if (!attachment && !error) {
    wrap.innerHTML = "";
    updateComposer();
    return;
  }
  const preview = attachment
    ? `<div class="r6-attach-chip"><img class="r6-attach-thumb" src="${esc(attachment.dataUrl)}" alt="Preview of ${esc(attachment.name)}"><div class="r6-attach-meta"><b>${esc(attachment.name)}</b><span class="r6-tiny">${esc(String(attachment.width || 0))} × ${esc(String(attachment.height || 0))} · ${esc(formatBytesUi(attachment.bytes || 0))} · JPEG preview</span></div><button class="r6-icon-btn" type="button" data-act="chat-unattach" aria-label="Remove the attached image ${esc(attachment.name)}" title="Remove image">${icon("x")}</button></div>`
    : "";
  wrap.innerHTML = `${preview}${error ? `<div class="r6-warn" role="alert">${esc(error)}</div>` : ""}`;
  updateComposer();
}

async function attachImageFromFile(file) {
  const check = validateImageFile(file);
  if (!check.ok) {
    S.chat.attachError = check.error;
    renderChatAttachment();
    return;
  }
  S.chat.attaching = true;
  S.chat.attachError = "";
  renderChatAttachment();
  try {
    const image = await readImageFile(file);
    S.chat.attachment = { ...image, name: check.name };
    S.chat.attachError = "";
  } catch (error) {
    S.chat.attachment = null;
    S.chat.attachError = String(error && error.message ? error.message : "The image could not be opened.");
  } finally {
    S.chat.attaching = false;
    renderChatAttachment();
  }
}

function nearThreadBottom() {
  const box = $s("#r6ChatThread", shell);
  if (!box) return true;
  return box.scrollHeight - box.scrollTop - box.clientHeight < 96;
}

function updateJumpButton() {
  const jump = $s("#r6Jump", shell);
  if (!jump) return;
  jump.hidden = !(S.chat.messages.length > 1 && !nearThreadBottom());
}

function scrollThread(force = true) {
  const box = $s("#r6ChatThread", shell);
  if (!box) return;
  if (force || nearThreadBottom()) box.scrollTop = box.scrollHeight;
  updateJumpButton();
}

function messageHtml(msg, index, isLast) {
  const time = formatMsgTime(msg.time);
  if (msg.role === "user") {
    return `<div class="r6-msg user">
      <div class="r6-msg-body">
        <div class="r6-msg-head">${time ? `<span class="r6-msg-time">${esc(time)}</span>` : ""}<div class="r6-msg-role">You</div></div>
        ${msg.attachmentName ? `<div class="r6-msg-attach-chip">${icon("image")} ${esc(msg.attachmentName)}</div>` : ""}
        <div class="r6-bubble">${esc(msg.content).replace(/\n/g, "<br>")}</div>
        <div class="r6-msg-foot"><div class="r6-msg-actions"><button type="button" data-act="copy-msg" data-index="${index}" aria-label="Copy your message" title="Copy message">${icon("copy")} Copy</button></div></div>
      </div>
    </div>`;
  }
  const meta = msg.meta || {};
  const sources = Array.isArray(msg.sources) ? msg.sources : [];
  const kbSources = Array.isArray(msg.kbSources) ? msg.kbSources : [];
  const label = meta.label || "Refine AI 6";
  const body = msg.pending && !msg.content
    ? `<span class="r6-typing"><i></i><i></i><i></i> ${esc(S.chat.phase || "Thinking")}</span>`
    : renderMarkdown(msg.content, sources);
  const footBits = [];
  if (meta.model) footBits.push(`<span class="r6-footbit">${esc(meta.model)}</span>`);
  if (meta.engine === "native") footBits.push(`<span class="r6-footbit">local · $0</span>`);
  if (meta.engine === "external") footBits.push(`<span class="r6-footbit">external provider</span>`);
  if (meta.tokensPerSecond) footBits.push(`<span class="r6-footbit">${Number(meta.tokensPerSecond).toFixed(1)} tok/s</span>`);
  if (meta.usage && meta.usage.total) footBits.push(`<span class="r6-footbit">${esc(String(meta.usage.total))} tokens</span>`);
  if (meta.latencyMs) footBits.push(`<span class="r6-footbit">${esc(formatMs(meta.latencyMs))}</span>`);
  for (const call of Array.isArray(meta.toolCalls) ? meta.toolCalls : []) {
    footBits.push(`<span class="r6-toolchip" data-ok="${call.ok ? "true" : "false"}" title="${esc(JSON.stringify(call.arguments || {}))}">${icon("terminal")} ${esc(call.name)}${typeof call.durationMs === "number" ? ` · ${esc(formatMs(call.durationMs))}` : ""}</span>`);
  }
  const actions = [`<button type="button" data-act="copy-msg" data-index="${index}" aria-label="Copy this answer" title="Copy answer">${icon("copy")} Copy</button>`];
  if (isLast && !msg.pending && !S.chat.busy) actions.push(`<button type="button" data-act="chat-regen" data-index="${index}" aria-label="Regenerate this answer" title="Ask again">${icon("refresh")} Retry</button>`);
  const links = Array.isArray(msg.links) ? msg.links.filter((link) => link && link.href) : [];
  return `<div class="r6-msg assistant${msg.pending ? " is-streaming" : ""}${msg.stopped ? " is-stopped" : ""}">
    <span class="r6-msg-avatar" aria-hidden="true">${icon("brain")}</span>
    <div class="r6-msg-body">
      <div class="r6-msg-head"><div class="r6-msg-role">${esc(label)}</div>${time ? `<span class="r6-msg-time">${esc(time)}</span>` : ""}</div>
      <div class="r6-bubble"><div class="r6-md"${msg.pending ? ' id="r6-streamText"' : ""}>${body}</div></div>
      ${msg.notice ? `<div class="r6-msg-notice">${esc(msg.notice)}</div>` : ""}
      ${links.length ? `<div class="r6-mini-list">${links.map((link) => `<a class="r6-chip" href="${esc(link.href)}"${/^https?:/i.test(link.href) ? ' target="_blank" rel="noopener"' : ""} data-act="open-url" data-url="${esc(link.href)}">${esc(link.label || link.href)}</a>`).join("")}</div>` : ""}
      ${sourcesHtml(sources, kbSources)}
      ${Array.isArray(msg.courseSources) && msg.courseSources.length ? `<div class="r6-mini-list" aria-label="Course material used"><span class="r6-sources-title">Course material</span>${msg.courseSources.map((c) => `<span class="r6-chip" title="${esc(c.excerpt || "")}">${esc(c.title)}${c.heading && c.heading !== c.title ? ` · ${esc(c.heading)}` : ""}</span>`).join("")}</div>` : ""}
      <div class="r6-msg-foot">${footBits.join("")}<div class="r6-msg-actions">${actions.join("")}</div></div>
    </div>
  </div>`;
}

function renderChatThread() {
  const box = $s("#r6ChatThread", shell);
  if (!box) return;
  if (!S.chat.messages.length) {
    box.innerHTML = `<div class="r6-welcome">
      <span class="r6-welcome-orb" aria-hidden="true"><span class="r6-welcome-mark">${icon("brain")}</span></span>
      <h3>Ask Refine AI 6</h3>
      <p>A real local language model through Refine AI 6's built-in llama.cpp engine. It handles general chat, explanations, coding and research on this PC. The model loads only when needed and unloads when idle. If no model is installed yet, open <b>Models</b> to download the recommended one (3.0 GB).</p>
      <div class="r6-welcome-state" id="r6WelcomeState">${welcomeStateHtml()}</div>
      <div class="r6-suggest" role="group" aria-label="Suggested prompts">${SUGGESTIONS.map((item) => `<button type="button" data-act="suggest" data-text="${esc(item.text)}"><span class="r6-sg-ico" aria-hidden="true">${icon(item.icon)}</span><span class="r6-sg-copy"><b>${esc(item.label)}</b><small>${esc(item.hint)}</small></span><span class="r6-sg-go" aria-hidden="true">${icon("arrow")}</span></button>`).join("")}</div>
    </div>`;
    updateJumpButton();
    return;
  }
  const lastIndex = S.chat.messages.length - 1;
  box.innerHTML = S.chat.messages.map((m, i) => messageHtml(m, i, i === lastIndex)).join("");
  scrollThread(true);
}

function renderPendingResearch() {
  const box = $s("#r6Pending", shell);
  if (!box) return;
  const pending = S.chat.pendingResearch;
  if (!pending || !Array.isArray(pending.sources) || !pending.sources.length) {
    box.hidden = true;
    box.innerHTML = "";
    return;
  }
  box.hidden = false;
  box.innerHTML = `<span class="r6-toolchip">${icon("globe")} ${pending.sources.length} selected web source${pending.sources.length === 1 ? "" : "s"} ready for your next question</span><button class="r6-btn ghost sm" type="button" data-act="clear-pending">Remove</button>`;
}

function renderChatStatus() {
  const box = $s("#r6ChatStatus", shell);
  if (!box) return;
  if (!S.chat.busy && !S.chat.toolLog.length) {
    box.innerHTML = "";
    return;
  }
  const chips = S.chat.toolLog.map((tool) => `<span class="r6-toolchip" data-ok="${tool.running ? "" : tool.ok ? "true" : "false"}">${icon("terminal")} ${esc(tool.name)}${tool.running ? " · running" : typeof tool.durationMs === "number" ? ` · ${esc(formatMs(tool.durationMs))}` : ""}</span>`).join("");
  box.innerHTML = `${S.chat.busy ? `<span class="r6-hint">${icon("timer")} ${esc(S.chat.phase || "Working…")}</span>` : ""}${chips}`;
  scrollThread(false);
}

function setChatPhase(text) {
  S.chat.phase = text;
  if (!S.chat.busy) return;
  renderChatStatus();
  const typing = $s("#r6ChatThread .r6-typing", shell);
  if (typing) typing.innerHTML = `<i></i><i></i><i></i> ${esc(text)}`;
}

function onAgentEvent(ev, assistant) {
  if (!ev || typeof ev !== "object") return;
  if (ev.type === "status") {
    setChatPhase(ev.label || (ev.phase === "tool" ? "Using a tool…" : ev.phase === "answering" ? "Writing the answer…" : "Thinking…"));
  } else if (ev.type === "token" && ev.text) {
    assistant.content = (assistant.content || "") + ev.text;
    const node = $s("#r6-streamText", shell);
    if (node) {
      node.innerHTML = renderMarkdown(assistant.content, assistant.sources || []);
      scrollThread(false);
    }
  } else if (ev.type === "tool-start") {
    S.chat.toolLog.push({ name: ev.name, arguments: ev.arguments, running: true });
    setChatPhase(`Running ${ev.name}…`);
  } else if (ev.type === "tool-end") {
    const item = [...S.chat.toolLog].reverse().find((entry) => entry.name === ev.name && entry.running);
    if (item) { item.running = false; item.ok = !!ev.ok; item.durationMs = ev.durationMs; item.summary = ev.summary; }
    renderChatStatus();
  } else if (ev.type === "done") {
    if (!assistant.content && ev.text) assistant.content = ev.text;
  }
}


/* ------------------------------ built-in engine helpers ------------------------------ */

function activeEngine() {
  return S.settings.engine === "provider" ? "provider" : "native";
}

function stopEnginePoll() {
  if (S.engine.poll) {
    clearInterval(S.engine.poll);
    S.engine.poll = null;
  }
}

function startEnginePoll() {
  if (S.engine.poll) return;
  S.engine.poll = setInterval(async () => {
    if (!S.open) { stopEnginePoll(); return; }
    const next = normaliseStatus(await engineStatus());
    S.engine.status = next;
    if (!next.download || !next.download.running) stopEnginePoll();
    if (S.tab === "models") renderModels();
    updateHeader();
    if (S.tab === "chat") syncChatControls();
  }, 900);
}

async function refreshEngineStatus(rerender = false) {
  let status;
  try {
    status = normaliseStatus(await engineStatus());
  } catch (error) {
    status = S.engine.status || normaliseStatus(null);
    S.engine.error = errorMessage(error, "The engine status could not be read.");
  }
  S.engine.status = status;
  if (status.download && status.download.running) startEnginePoll();
  else if (S.engine.poll && !S.engine.loading) stopEnginePoll();
  updateHeader();
  if (S.tab === "chat") syncChatControls();
  if (rerender && S.tab === "models") renderModels();
  return status;
}

async function actEngineLoad(file = "") {
  if (S.engine.loading) return;
  const status = S.engine.status;
  const picked = pickNativeModel(status, file || S.settings.nativeModel);
  const fileName = file || (picked && picked.file) || "";
  if (!fileName) { toast("Download a model first.", { kind: "bad" }); return; }
  S.engine.loading = true;
  S.engine.error = "";
  if (S.tab === "models") renderModels();
  updateHeader();
  try {
    const loaded = await ensureNativeModel({
      preferredFile: fileName,
      contextTokens: S.settings.contextTokens,
      idleTimeoutSec: S.settings.idleTimeoutSec,
      backend: S.settings.backend,
    });
    S.engine.status = loaded;
    S.settings.nativeModel = fileName;
    saveSettings();
    toast(`${(loaded.model && loaded.model.name) || fileName} loaded`, { kind: "good" });
  } catch (error) {
    S.engine.error = errorMessage(error, "The model could not load.");
    toast(S.engine.error, { kind: "bad" });
  } finally {
    S.engine.loading = false;
    await refreshEngineStatus(false).catch(() => {});
    if (S.tab === "models") renderModels();
    syncChatControls();
    updateHeader();
  }
}

async function actEngineUnload() {
  if (S.engine.unloading) return;
  S.engine.unloading = true;
  if (S.tab === "models") renderModels();
  updateHeader();
  try {
    S.engine.status = normaliseStatus(await engineUnload());
    toast("Model unloaded. Its RAM is free again.", { kind: "good" });
  } catch (error) {
    toast(errorMessage(error, "Could not unload the model."), { kind: "bad" });
  } finally {
    S.engine.unloading = false;
    await refreshEngineStatus(false).catch(() => {});
    if (S.tab === "models") renderModels();
    syncChatControls();
    updateHeader();
  }
}

function actModelUse(file) {
  if (!file) return;
  S.settings.nativeModel = file;
  S.settings.engine = "native";
  saveSettings();
  syncChatControls();
  updateHeader();
  renderModels();
  toast(`${file.replace(/\.gguf$/i, "")} selected for built-in chat`, { kind: "good" });
}

async function actModelDownload(file) {
  const entry = catalogEntry(file);
  if (!entry) return;
  try {
    S.engine.error = "";
    await engineDownload(entry);
    startEnginePoll();
    await refreshEngineStatus(true);
  } catch (error) {
    S.engine.error = errorMessage(error, "The download could not start.");
    toast(S.engine.error, { kind: "bad" });
    renderModels();
  }
}

async function actModelCancelDownload() {
  try { await engineCancelDownload(); } catch (error) { toast(errorMessage(error), { kind: "bad" }); }
  await refreshEngineStatus(true);
}

async function actModelRemove(file) {
  if (!file) return;
  const ok = await confirmDialog({
    title: "Remove this model file?",
    body: `${file} and its metadata will be deleted from the models folder. You can download it again later.`,
    confirm: "Remove model",
    danger: true,
  });
  if (!ok) return;
  try {
    S.engine.status = normaliseStatus(await engineRemove(file));
    if (S.settings.nativeModel === file) { S.settings.nativeModel = ""; saveSettings(); }
    toast("Model file removed", { kind: "" });
  } catch (error) {
    toast(errorMessage(error, "Could not remove the model."), { kind: "bad" });
  }
  await refreshEngineStatus(true);
}

function actEngineSave() {
  const ctxEl = $s("#r6CtxTokens", shell);
  const idleEl = $s("#r6IdleTimeout", shell);
  S.settings.contextTokens = Math.round(clampNumber(ctxEl ? ctxEl.value : S.settings.contextTokens, 1024, 32768, RECOMMENDED_CONTEXT));
  S.settings.idleTimeoutSec = Math.round(clampNumber(idleEl ? idleEl.value : S.settings.idleTimeoutSec, 0, 86400, RECOMMENDED_IDLE_SEC));
  saveSettings();
  toast(S.engine.status && S.engine.status.loaded
    ? "Saved. Unload and load the model to apply a new context size; the idle timeout applies on the next load."
    : "Engine settings saved.", { kind: "good" });
  renderModels();
}

function actEngineSelect(engine) {
  S.settings.engine = engine === "provider" ? "provider" : "native";
  saveSettings();
  syncChatControls();
  updateHeader();
  renderModels();
  toast(S.settings.engine === "native" ? "Built-in engine selected for chat." : "External provider selected for chat.", { kind: "" });
}

function setAssistantMode(mode) {
  S.settings.assistantMode = mode === "study" ? "study" : "general";
  saveSettings();
  syncChatControls();
  updateHeader();
}

async function sendChat(rawText) {
  if (S.chat.busy || S.chat.attaching) return;
  const input = $s("#r6Prompt", shell);
  const typed = String(rawText != null ? rawText : (input ? input.value : "")).trim();
  const attachment = S.chat.attachment || null;
  const prompt = typed || (attachment ? "Describe this image." : "");
  if (!prompt) return;
  const settings = S.settings;
  const engine = activeEngine();
  // Image input is real only when the active model was verified to accept it.
  // A text-only model or an unknown external model never receives the image.
  if (attachment) {
    const gate = imageCapability({ engine, modelId: settings.provider.model, discovered: S.models.discovered || [] });
    if (!gate.ok) {
      S.chat.attachError = gate.message;
      renderChatAttachment();
      if (input) input.focus();
      return;
    }
    if (!fitsImagePayload(attachment.dataUrl)) {
      S.chat.attachError = "The image is too large to send safely. Choose a smaller or simpler image.";
      renderChatAttachment();
      if (input) input.focus();
      return;
    }
  }
  const controller = new AbortController();
  const signal = controller.signal;
  S.chat.busy = true;
  S.chat.controller = controller;
  S.chat.phase = "Thinking…";
  S.chat.toolLog = [];
  const history = trimConversation(S.chat.messages, { maxTurns: 12, maxChars: Math.min(12000, settings.contextTokens * 2) });
  const conversation = classifyConversation(prompt, { hasImage: Boolean(attachment) });
  // Short social messages and requests that only miss one detail are answered
  // directly: no model load, no web request and no course retrieval.
  const quickReply = !attachment && ["greeting", "thanks", "farewell", "calculation_request", "code_help_request"].includes(conversation.intent)
    ? conversation.reply : "";
  const assistant = { role: "assistant", content: "", pending: true, sources: [], kbSources: [], courseSources: [], notice: "", meta: {}, time: Date.now() };
  const userMessage = { role: "user", content: prompt, time: Date.now() };
  if (attachment) userMessage.attachmentName = attachment.name;
  S.chat.messages.push(userMessage, assistant);
  if (input) input.value = "";
  if (attachment) {
    S.chat.attachment = null;
    S.chat.attachError = "";
    renderChatAttachment();
  }
  saveChat();
  updateComposer();
  renderChatThread();
  renderChatStatus();
  updateHeader();
  try {
    // 1. Web research (explicit toggle, auto rule, or sources chosen in Research).
    let researchResult = null;
    if (isIdentityQuestion(prompt)) {
      // Identity comes from runtime metadata, never from the web.
    } else if (S.chat.pendingResearch && Array.isArray(S.chat.pendingResearch.sources) && S.chat.pendingResearch.sources.length) {
      researchResult = S.chat.pendingResearch;
      S.chat.pendingResearch = null;
      renderPendingResearch();
      setChatPhase("Reading the selected sources…");
    } else if (settings.useWeb || (settings.autoResearch && conversation.allowResearch && needsWebResearch(prompt))) {
      setChatPhase("Planning web research…");
      try {
        researchResult = await runResearch(prompt, {
          search: settings.research,
          depth: settings.research.depth,
          maxSources: settings.research.maxSources,
          signal,
          onProgress: (p) => setChatPhase(p.message || stageText(p.stage)),
        });
      } catch (error) {
        if (error && (error.code === "cancelled" || error.name === "AbortError")) throw error;
        assistant.notice = appendNotice(assistant.notice, `Web research failed: ${errorMessage(error)}.`);
      }
    }

    let sources = [];
    let researchBlock = "";
    if (researchResult) {
      sources = researchSources(researchResult).map((source) => ({ ...source, kind: "web" }));
      researchBlock = buildResearchBlock(researchResult);
      assistant.research = { gaps: researchResult.gaps || [], errors: researchResult.errors || [] };
      if (!sources.length) {
        const gaps = (researchResult.gaps || []).join(" ");
        assistant.notice = appendNotice(assistant.notice, gaps ? `Web research found no usable sources. ${gaps}` : "Web research found no usable sources.");
      }
    }
    assistant.sources = sources;

    // 2. Local knowledge base (optional).
    let kbBlock = "";
    const kbSources = [];
    if (settings.useKb) {
      try {
        if (kb.indexStats().docs > 0) {
          let hybrid = null;
          try { hybrid = await kb.hybridSearch(prompt, { limit: 4 }); } catch { hybrid = null; }
          const pack = kb.knowledgePrompt(prompt, { limit: 4, hits: hybrid && Array.isArray(hybrid.results) ? hybrid.results : null });
          kbBlock = pack.block || "";
          if (hybrid && hybrid.warning) assistant.notice = appendNotice(assistant.notice, `Knowledge search fell back to keywords: ${hybrid.warning}`);
          for (const source of pack.sources || []) {
            kbSources.push({ n: source.n, title: `${source.docName}${source.heading ? ` § ${source.heading}` : ""}`, site: "Local document", status: "local", excerpt: source.snippet, local: true });
          }
        }
      } catch (error) {
        assistant.notice = appendNotice(assistant.notice, `Knowledge search failed: ${errorMessage(error)}.`);
      }
    }
    assistant.kbSources = kbSources;

    // 3. Long-term memory (optional).
    let memBlock = "";
    if (settings.useMemory) {
      try { memBlock = memory.memoryPrompt(prompt) || ""; } catch { memBlock = ""; }
    }

    // 4. Course material: Study mode only, as optional supporting context.
    let courseBlock = "";
    if (settings.assistantMode === "study" && conversation.allowCourse) {
      try {
        const localModel = getLocalModel();
        const hits = localModel ? retrieveCourse(localModel, prompt, { limit: 3 }) : [];
        if (hits.length) {
          courseBlock = hits.map((hit, i) => `[Course ${i + 1}] ${hit.title}${hit.heading && hit.heading !== hit.title ? ` — ${hit.heading}` : ""} (${hit.source})\n${hit.text}`).join("\n\n");
          assistant.courseSources = hits.map((hit) => ({ title: hit.title, heading: hit.heading, excerpt: hit.text.slice(0, 260) }));
        }
      } catch { /* course material is optional */ }
    }

    const enabledTools = Object.entries(settings.tools).filter(([, on]) => on).map(([name]) => name);
    let kbHasDocs = false;
    try { kbHasDocs = Boolean(settings.useKb) && kb.indexStats().docs > 0; } catch { kbHasDocs = false; }
    // Offer only the tools this message needs. Plain chat gets no tool schemas,
    // so the model answers directly and quickly.
    const turnTools = selectTools(prompt, enabledTools, { hasDocuments: kbHasDocs });
    const confusionFollowUp = isConfusionFollowUp(prompt) && history.some((m) => m.role === "assistant");

    if (engine === "native") {
      setChatPhase("Preparing the local engine…");
      let status = S.engine.status || normaliseStatus(null);
      if (quickReply) {
        assistant.content = quickReply;
        assistant.meta = { engine: "native", mode: conversation.intent, provider: "built-in engine (llama.cpp)", model: status.model ? status.model.name : "", label: "Refine AI 6 · quick reply", latencyMs: 0 };
      } else if (isIdentityQuestion(prompt)) {
        // Deterministic runtime identity: loads the model if installed so the
        // answer names the real running model, otherwise reports honestly.
        try {
          status = await ensureNativeModel({ preferredFile: settings.nativeModel, contextTokens: settings.contextTokens, idleTimeoutSec: settings.idleTimeoutSec, backend: settings.backend, onPhase: setChatPhase });
          S.engine.status = status;
        } catch (error) {
          if (!error || error.code !== "NO_MODEL") throw error;
          await refreshEngineStatus().catch(() => {});
          status = S.engine.status || status;
        }
        assistant.content = identityAnswer(status);
        assistant.meta = { engine: "native", mode: "identity", provider: "built-in engine (llama.cpp)", model: status.model ? status.model.name : "", label: runtimeLabel(status), latencyMs: 0 };
      } else {
        let loadError = null;
        try {
          if (!status.loaded) setChatPhase("Loading the local model…");
          status = await ensureNativeModel({ preferredFile: settings.nativeModel, contextTokens: settings.contextTokens, idleTimeoutSec: settings.idleTimeoutSec, backend: settings.backend, onPhase: setChatPhase });
          S.engine.status = status;
          S.engine.error = "";
        } catch (error) {
          if (error && error.code === "NO_MODEL") loadError = error;
          else throw error;
        }
        if (loadError) {
          await refreshEngineStatus().catch(() => {});
          const offline = quickReply || conversation.reply || "";
          const install = "Open **Models → Built-in engine** and download the recommended **Qwen3.5-4B** model (3.0 GB, Apache-2.0). After that I will answer right here on this PC, offline and free.";
          assistant.content = offline
            ? `${offline}\n\n${install}`
            : `I can't answer yet because no local language model is installed.\n\n${install}`;
          assistant.notice = appendNotice(assistant.notice, loadError.message);
          assistant.meta = { engine: "native", mode: "not-ready", label: NO_MODEL_LABEL };
        } else {
          const modelId = String((status.model && status.model.file) || "").replace(/\.gguf$/i, "");
          const provider = createProvider({ kind: "native", endpoint: status.endpoint, apiKey: status.apiKey, model: modelId, contextTokens: settings.contextTokens });
          const system = buildSystemPrompt({
            assistantMode: settings.assistantMode,
            thinking: settings.thinking,
            identityBlock: identityPromptBlock(status),
            courseBlock,
            toolsEnabled: turnTools,
            confusionFollowUp,
          });
          setChatPhase("Preparing context…");
          let packed = null;
          try {
            packed = buildContext({ system, history, memory: memBlock, kb: kbBlock, research: researchBlock, query: prompt, contextTokens: settings.contextTokens, reservedForAnswer: 1000 });
          } catch { packed = null; }
          const ctxMessages = packed && Array.isArray(packed.messages) && packed.messages.length
            ? packed.messages
            : [{ role: "system", content: system }, ...history, { role: "user", content: prompt }];
          const systemText = ctxMessages.filter((m) => m && m.role === "system").map((m) => m.content).join("\n\n");
          const convo = ctxMessages.filter((m) => m && m.role !== "system").map((m) => ({ role: m.role, content: String(m.content || "") }));
          const finalQuery = convo.length && convo[convo.length - 1].role === "user" ? convo.pop().content : prompt;
          const toolCtx = buildToolCtx({ signal, onEvent: (ev) => onAgentEvent(ev, assistant) });
          assistant.meta = { engine: "native", mode: "native", provider: "built-in engine (llama.cpp)", model: (status.model && status.model.name) || modelId, label: runtimeLabel(status), startedAt: Date.now() };
          setChatPhase("Thinking…");
          await engineTouch(true).catch(() => {});
          let result;
          try {
            result = await runAgent({
              prompt: finalQuery,
              history: convo,
              system: systemText,
              provider,
              model: modelId,
              tools: turnTools.length ? turnTools : null,
              ctx: toolCtx,
              signal,
              temperature: settings.thinking ? 0.3 : 0.5,
              maxTokens: 900,
              thinking: settings.thinking,
              onEvent: (ev) => onAgentEvent(ev, assistant),
            });
          } finally {
            await engineTouch(false).catch(() => {});
            refreshEngineStatus().catch(() => {});
          }
          assistant.content = String((result && result.text) || assistant.content || "").trim();
          const strayCall = parseBareToolCallText(assistant.content);
          if (strayCall) assistant.notice = appendNotice(assistant.notice, `The model wrote a tool call (${strayCall.name}) as its answer instead of a plain reply.`);
          assistant.meta.toolCalls = (result && result.toolCalls) || [];
          assistant.meta.usage = (result && result.usage) || null;
          assistant.meta.latencyMs = (result && result.latencyMs) || 0;
          assistant.meta.tokensPerSecond = result && result.usage && result.usage.completion && result.latencyMs
            ? Math.round((result.usage.completion / (result.latencyMs / 1000)) * 100) / 100 : null;
          assistant.meta.finishReason = (result && result.finishReason) || "";
          if (!assistant.content) {
            assistant.content = assistant.meta.finishReason === "length"
              ? "The local model ran out of answer space before it finished. Try again, ask for less detail, or turn Think off."
              : "The local model returned an empty reply. Try asking again, or press Retry.";
          } else if (assistant.meta.finishReason === "length") {
            assistant.notice = appendNotice(assistant.notice, "The reply reached the answer limit and may be cut off.");
          }
          if (packed && Array.isArray(packed.notes) && packed.notes.length) assistant.notice = appendNotice(assistant.notice, packed.notes.slice(0, 2).join(" "));
        }
      }
    } else if (quickReply) {
      // A greeting or a one-line clarification needs no external request.
      assistant.content = quickReply;
      assistant.meta = { engine: "external", mode: conversation.intent, provider: "Refine AI 6", label: "Refine AI 6 · quick reply", latencyMs: 0 };
    } else {
      // External, user-configured provider.
      if (!providerReadyNow()) throw new Error("No external provider is configured. Open Models, choose External provider and add an endpoint and model, or switch back to the built-in engine.");
      const provider = getProvider();
      if (!provider) throw new Error(S.models.error || "The provider settings are not valid.");
      const chosen = pickChatModel(prompt, { hasDocuments: Boolean(settings.useKb) && kb.indexStats().docs > 0 });
      if (!chosen.id) throw new Error("Auto routing needs a model. Open Models and press Discover models, or switch to Manual and type a model.");
      if (attachment) {
        const chosenGate = imageCapability({ engine: "provider", modelId: chosen.id, discovered: S.models.discovered || [] });
        if (!chosenGate.ok) throw new Error(chosenGate.message);
        assistant.notice = appendNotice(assistant.notice, `Image "${attachment.name}" sent to ${provider.label} (${chosen.id}) with this message.`);
      }
      setChatPhase("Preparing context…");
      const system = buildSystemPrompt({
        assistantMode: settings.assistantMode,
        thinking: settings.thinking,
        identityBlock: `Application name: Refine AI 6. Underlying model configured: ${chosen.id} via ${provider.label}.`,
        courseBlock,
        toolsEnabled: turnTools,
        confusionFollowUp,
        externalModel: chosen.id,
      });
      let packed = null;
      try {
        packed = buildContext({ system, history, memory: memBlock, kb: kbBlock, research: researchBlock, query: prompt, contextTokens: settings.contextTokens, reservedForAnswer: 1000 });
      } catch { packed = null; }
      const ctxMessages = packed && Array.isArray(packed.messages) && packed.messages.length
        ? packed.messages
        : [{ role: "system", content: system }, ...history, { role: "user", content: prompt }];
      const systemText = ctxMessages.filter((m) => m && m.role === "system").map((m) => m.content).join("\n\n");
      const convo = ctxMessages.filter((m) => m && m.role !== "system").map((m) => ({ role: m.role, content: String(m.content || "") }));
      const convoLast = convo.length && convo[convo.length - 1].role === "user" ? convo.pop() : null;
      const finalQuery = attachment ? imageMessageContent(prompt, [attachment]) : (convoLast ? convoLast.content : prompt);
      const toolCtx = buildToolCtx({ signal, onEvent: (ev) => onAgentEvent(ev, assistant) });
      assistant.meta = { engine: "external", mode: "provider", provider: provider.label, model: chosen.id, label: chosen.id, routedBy: chosen.reason, startedAt: Date.now() };
      setChatPhase("Thinking…");
      const result = await runAgent({
        prompt: finalQuery,
        history: convo,
        system: systemText,
        provider,
        model: chosen.id,
        tools: turnTools.length ? turnTools : null,
        ctx: toolCtx,
        signal,
        temperature: settings.thinking ? 0.3 : 0.5,
        maxTokens: 900,
        thinking: settings.thinking,
        onEvent: (ev) => onAgentEvent(ev, assistant),
      });
      assistant.content = String((result && result.text) || assistant.content || "").trim();
      const strayCall = parseBareToolCallText(assistant.content);
      if (strayCall) assistant.notice = appendNotice(assistant.notice, `The model wrote a tool call (${strayCall.name}) as its answer instead of a plain reply.`);
      assistant.meta.toolCalls = (result && result.toolCalls) || [];
      assistant.meta.usage = (result && result.usage) || null;
      assistant.meta.latencyMs = (result && result.latencyMs) || 0;
      assistant.meta.finishReason = (result && result.finishReason) || "";
    }

    if (settings.useMemory && assistant.content && !assistant.stopped) {
      try {
        const added = memory.rememberFromTurn({ prompt, answer: assistant.content });
        if (Array.isArray(added) && added.length) assistant.memorySaved = added.map((entry) => entry.text);
      } catch { /* memory is optional */ }
    }
  } catch (error) {
    const aborted = Boolean(error && (error.code === "cancelled" || error.name === "AbortError"));
    if (aborted) {
      assistant.stopped = true;
      assistant.notice = appendNotice(assistant.notice, "Stopped by you.");
      if (!assistant.content) assistant.content = "Stopped.";
    } else {
      const message = errorMessage(error, "Unknown error.");
      assistant.notice = appendNotice(assistant.notice, `Error: ${message}`);
      if (!assistant.content) {
        assistant.content = `I couldn't answer that because the ${engine === "native" ? "built-in engine" : "external provider"} reported: ${message}`;
      }
    }
  } finally {
    assistant.pending = false;
    S.chat.busy = false;
    S.chat.controller = null;
    S.chat.phase = "";
    S.chat.messages = S.chat.messages.slice(-20);
    saveChat();
    updateComposer();
    renderChatThread();
    renderChatStatus();
    refreshEngineStatus().catch(() => {});
    updateHeader();
  }
}


function stageText(stage) {
  return { plan: "Planning searches…", search: "Searching the web…", read: "Reading pages…", evaluate: "Comparing sources…", done: "Finishing research…" }[stage] || "Researching…";
}

async function actChatNew() {
  if (S.chat.busy) return;
  if (S.chat.messages.length) {
    const ok = await confirmDialog({ title: "Start a new chat?", body: "This clears the visible conversation on this device. Saved memories and documents stay.", confirm: "New chat", cancel: "Keep chat" });
    if (!ok) return;
  }
  S.chat.messages = [];
  S.chat.pendingResearch = null;
  S.chat.toolLog = [];
  S.chat.attachment = null;
  S.chat.attachError = "";
  renderChatAttachment();
  saveChat();
  renderPendingResearch();
  renderChatThread();
  renderChatStatus();
  updateComposer();
}

function actChatRegenerate(index) {
  if (S.chat.busy) return;
  const msg = S.chat.messages[index];
  if (!msg || msg.role !== "assistant") return;
  const prev = S.chat.messages[index - 1];
  if (!prev || prev.role !== "user") return;
  const prompt = prev.content;
  S.chat.messages = S.chat.messages.slice(0, index - 1);
  sendChat(prompt);
}

/* ------------------------------ events ------------------------------ */

async function onClick(event) {
  const tabBtn = event.target.closest && event.target.closest("[data-tab]");
  if (tabBtn) {
    showTab(tabBtn.dataset.tab, true);
    return;
  }
  const el = event.target.closest && event.target.closest("[data-act]");
  if (!el || el.disabled) return;
  const act = el.dataset.act;
  try {
    await handleAction(act, el, event);
  } catch (error) {
    toast(errorMessage(error, "That action failed."), { kind: "bad" });
  }
}

async function handleAction(act, el, event) {
  switch (act) {
    case "close": closeStudio(); break;
    case "open-url": {
      event?.preventDefault?.();
      const url = el.dataset.url || "";
      if (!url || url.startsWith("#")) break;
      try { await openExternal(url); } catch (error) { toast(errorMessage(error, "Could not open the link."), { kind: "bad" }); }
      break;
    }
    case "suggest": sendChat(el.dataset.text || el.textContent || ""); break;
    case "chat-stop":
      S.chat.phase = "Stopping…";
      try { S.chat.controller?.abort(); } catch { /* already stopped */ }
      renderChatStatus();
      break;
    case "chat-new": await actChatNew(); break;
    case "chat-attach": {
      const picker = $s("#r6ImageInput", shell);
      if (picker && !picker.disabled) picker.click();
      break;
    }
    case "chat-unattach":
      S.chat.attachment = null;
      S.chat.attachError = "";
      renderChatAttachment();
      break;
    case "chat-regen": actChatRegenerate(Number(el.dataset.index)); break;
    case "chat-jump": scrollThread(true); break;
    case "copy-code": {
      const block = el.closest(".r6-code");
      const codeEl = block ? block.querySelector("pre code") : null;
      const codeText = codeEl ? codeEl.textContent || "" : "";
      const ok = codeText ? await copyText(codeText) : false;
      if (ok) {
        el.classList.add("is-copied");
        const labelEl = el.querySelector("span");
        const prevLabel = labelEl ? labelEl.textContent : "";
        if (labelEl) labelEl.textContent = "Copied";
        window.setTimeout(() => {
          el.classList.remove("is-copied");
          if (labelEl && labelEl.isConnected) labelEl.textContent = prevLabel || "Copy";
        }, 1400);
      }
      toast(ok ? "Code copied" : "Could not copy", { kind: ok ? "good" : "bad" });
      break;
    }
    case "copy-msg": {
      const msg = S.chat.messages[Number(el.dataset.index)];
      if (!msg) break;
      const ok = await copyText(msg.content || "");
      toast(ok ? "Copied" : "Could not copy", { kind: ok ? "good" : "bad" });
      break;
    }
    case "clear-pending":
      S.chat.pendingResearch = null;
      renderPendingResearch();
      break;
    case "mode-set": setAssistantMode(el.dataset.mode || "general"); break;
    case "engine-open": showTab("models", true); refreshEngineStatus(true).catch(() => {}); break;
    case "engine-refresh": await refreshEngineStatus(true); break;
    case "engine-unload": await actEngineUnload(); break;
    case "engine-save": actEngineSave(); break;
    case "engine-select": actEngineSelect(el.dataset.engine || "native"); break;
    case "model-load": await actEngineLoad(el.dataset.file || ""); break;
    case "model-use": actModelUse(el.dataset.file || ""); break;
    case "model-download": await actModelDownload(el.dataset.file || ""); break;
    case "model-cancel-download": await actModelCancelDownload(); break;
    case "model-remove": await actModelRemove(el.dataset.file || ""); break;
    case "models-save": {
      saveProviderForm();
      S.models.error = "";
      renderModels();
      syncChatControls();
      toast("Provider settings saved", { kind: "good" });
      break;
    }
    case "models-test": await actModelsTest(); break;
    case "models-discover": await actModelsDiscover(); break;
    case "models-use": actModelsPickModel(el.dataset.model || ""); break;
    case "models-unload": await actModelsUnload(el.dataset.name || ""); break;
    case "models-running": await actModelsRunning(); break;
    case "models-hw": await actModelsHardware(); break;
    case "models-route": actModelsRoute(); break;
    case "kb-search": doKbSearch(); break;
    case "kb-remove": actKbRemove(el.dataset.id || ""); break;
    case "kb-clear": await actKbClear(); break;
    case "research-start": await startResearch(); break;
    case "research-stop":
      S.research.error = "";
      try { S.research.controller?.abort(); } catch { /* already stopped */ }
      break;
    case "research-use": actUseSelectedSources(); break;
    case "research-clear":
      S.research.result = null; S.research.progress = []; S.research.error = ""; S.research.selected = new Set();
      renderResearch();
      break;
    case "tool-pick": actPickTool(el.dataset.name || "calculator"); break;
    case "tools-run": await actRunToolTest(); break;
    case "memory-edit": S.memory.editing = el.dataset.id || null; S.memory.message = ""; renderMemory(); break;
    case "memory-cancel-edit": S.memory.editing = null; renderMemory(); break;
    case "memory-save-edit": actMemorySaveEdit(el.dataset.id || ""); break;
    case "memory-forget": await actMemoryForget(el.dataset.id || ""); break;
    case "memory-forget-all": await actMemoryForgetAll(); break;
    case "memory-export": actMemoryExport(); break;
    case "memory-prune": actMemoryPrune(); break;
    case "train-probe": await refreshProbe(true); break;
    case "train-starter":
      S.train.datasetText = training.STARTER_DATASET;
      S.train.validation = null;
      S.train.message = "Starter dataset loaded.";
      renderTrain();
      break;
    case "train-validate": validateTrain(); break;
    case "train-start": await startTrain(); break;
    case "train-stop": await stopTrain(); break;
    case "adapter-activate": actAdapterActivate(el.dataset.id || ""); break;
    case "adapter-rollback": actAdapterRollback(); break;
    case "adapter-remove": await actAdapterRemove(el.dataset.id || ""); break;
    case "bench-run": await runBench(); break;
    case "bench-stop":
      S.bench.note = "Stopping…";
      try { S.bench.controller?.abort(); } catch { /* already stopped */ }
      break;
    case "bench-view": actBenchView(el.dataset.id || ""); break;
    case "bench-compare": compareBench(); break;
    case "bench-export": actBenchExport(); break;
    case "bench-report": actBenchReport(); break;
    case "bench-remove": await actBenchRemove(el.dataset.id || ""); break;
    case "bench-clear": await actBenchClear(); break;
    default: break;
  }
}

function onChange(event) {
  const target = event.target;
  if (!target) return;
  if (target.id === "r6ImageInput") {
    const file = target.files && target.files[0];
    target.value = "";
    if (file) attachImageFromFile(file);
  } else if (target.id === "r6KbFiles") {
    // Copy the list before clearing the input: clearing `value` empties the live FileList.
    const files = Array.from(target.files || []);
    target.value = "";
    importKbFiles(files);
  } else if (target.id === "r6KbEmbed") {
    S.settings.kbEmbeddings = !!target.checked;
    saveSettings();
    syncEmbeddingProvider().then(() => { if (S.tab === "knowledge") renderKnowledge(); });
  } else if (target.id === "r6UseKb" || target.id === "r6UseWeb" || target.id === "r6UseMem" || target.id === "r6Thinking") {
    const map = { r6UseKb: "useKb", r6UseWeb: "useWeb", r6UseMem: "useMemory", r6Thinking: "thinking" };
    S.settings[map[target.id]] = !!target.checked;
    saveSettings();
    syncChatControls();
    updateHeader();
  } else if (target.id === "r6ResProvider") {
    syncResearchForm();
    renderResearch();
  } else if (target.id === "r6MemoryEnabled") {
    memory.setMemoryEnabled(!!target.checked);
    renderMemory();
    syncChatControls();
  } else if (target.id === "r6MemoryImport") {
    const file = target.files && target.files[0];
    target.value = "";
    if (file) importMemoryFile(file);
  } else if (target.id === "r6ToolPick") {
    actPickTool(target.value);
  } else if (target.id === "r6TrainMethod") {
    readTrainForm();
    renderTrain();
  } else if (target.dataset && target.dataset.toolToggle) {
    S.settings.tools[target.dataset.toolToggle] = !!target.checked;
    saveSettings();
    toast(`${target.dataset.toolToggle} ${target.checked ? "enabled" : "disabled"} for chat`, { kind: "" });
  } else if (target.dataset && target.dataset.resSource) {
    const id = Number(target.dataset.resSource);
    if (target.checked) S.research.selected.add(id); else S.research.selected.delete(id);
    const count = $s("#r6ResSelectedCount", shell);
    if (count) count.textContent = `${S.research.selected.size} selected`;
  } else if (target.dataset && target.dataset.benchCat !== undefined) {
    if (target.checked) S.bench.selectedCats.add(target.dataset.benchCat);
    else S.bench.selectedCats.delete(target.dataset.benchCat);
  } else if (target.id === "r6BenchWho") {
    S.bench.who = target.value === "provider" ? "provider" : "native";
  } else if (target.id === "r6BenchA") {
    S.bench.compareA = target.value;
  } else if (target.id === "r6BenchB") {
    S.bench.compareB = target.value;
  } else if (target.id === "r6ProvKind") {
    const kinds = Array.isArray(PROVIDER_KINDS) ? PROVIDER_KINDS : [];
    const preset = kinds.find((k) => k.id === target.value);
    const field = $s("#r6ProvEndpoint", shell);
    const current = String(field ? field.value : S.settings.provider.endpoint || "").trim().replace(/\/+$/, "");
    const defaults = kinds.map((k) => String(k.defaultEndpoint || "").replace(/\/+$/, "")).filter(Boolean);
    S.settings.provider.kind = target.value;
    // Fill the preset endpoint when the field is empty or still shows another preset.
    if (preset && preset.defaultEndpoint && (!current || defaults.includes(current))) S.settings.provider.endpoint = preset.defaultEndpoint;
    saveSettings();
    S.provider = null;
    S.providerKey = "";
    S.models.test = null;
    S.models.status = "";
    S.models.error = "";
    S.models.routePreview = null;
    S.providerStatus = { state: "", label: "" };
    S.models.discovered = null;
    S.models.running = [];
    syncChatControls();
    updateHeader();
    renderModels();
  } else if (target.id === "r6ModelMode") {
    S.settings.mode = target.value === "manual" ? "manual" : "auto";
    saveSettings();
    S.models.routePreview = null;
    syncChatControls();
    updateHeader();
  }
}

function onInput(event) {
  const target = event.target;
  if (!target || !target.id) return;
  if (target.id === "r6Prompt") { updateComposer(); autoGrowComposer(); }
  else if (target.id === "r6Dataset") S.train.datasetText = target.value;
  else if (target.id === "r6ResearchQ") S.research.question = target.value;
  else if (target.id === "r6KbQuery") S.kb.query = target.value;
  else if (target.id === "r6ToolArgs") S.tools.argsByTool[S.tools.selected] = target.value;
  else if (target.id === "r6RoutePrompt") S.models.routePrompt = target.value;
}

function onSubmit(event) {
  const form = event.target;
  if (!form || !form.dataset) return;
  if (form.id === "r6Composer") {
    event.preventDefault();
    sendChat();
  } else if (form.dataset.form === "kb-search") {
    event.preventDefault();
    doKbSearch();
  } else if (form.dataset.form === "memory-add") {
    event.preventDefault();
    doMemoryAdd();
  }
}

/* ------------------------------ models tab ------------------------------ */

function readProviderForm() {
  const kind = $s("#r6ProvKind") ? $s("#r6ProvKind").value : S.settings.provider.kind;
  const endpoint = (($s("#r6ProvEndpoint") || {}).value || "").trim();
  const model = (($s("#r6ProvModel") || {}).value || "").trim();
  const apiKey = (($s("#r6ProvKey") || {}).value || "").trim();
  const mode = $s("#r6ModelMode") ? $s("#r6ModelMode").value : S.settings.mode;
  const prev = S.settings.provider || {};
  const changed = prev.kind !== kind || prev.endpoint !== endpoint || prev.apiKey !== apiKey;
  S.settings.provider = { kind, endpoint, apiKey, model };
  if (changed) { S.models.discovered = null; S.models.running = []; }
  S.settings.mode = mode === "manual" ? "manual" : "auto";
  saveSettings();
  S.provider = null;
  S.providerKey = "";
  S.providerStatus = { state: "", label: "" };
}

function saveProviderForm() {
  readProviderForm();
  S.models.test = null;
  S.models.status = "";
  S.models.routePreview = null;
  syncChatControls();
  updateHeader();
  syncEmbeddingProvider().catch(() => {});
}

async function actModelsTest() {
  readProviderForm();
  S.models.test = null;
  S.models.error = "";
  S.models.status = "Testing the server…";
  S.models.busy = true;
  renderModels();
  const provider = getProvider();
  if (!provider) {
    S.models.busy = false;
    S.models.error = S.models.error || "Provider settings are not valid.";
    S.models.status = "";
    renderModels();
    return;
  }
  let result;
  try {
    result = await provider.health();
  } catch (error) {
    result = { ok: false, error: errorMessage(error), latencyMs: 0 };
  }
  S.models.busy = false;
  S.models.test = result;
  if (result && result.ok) {
    S.providerStatus = { state: "ok", label: "Reachable" };
    S.models.status = `Server answered in ${formatMs(result.latencyMs)}${result.version ? ` · version ${esc(String(result.version))}` : ""}.`;
  } else {
    S.providerStatus = { state: "bad", label: "Unreachable" };
    S.models.status = "";
    S.models.error = (result && result.error) || "The server did not answer.";
  }
  syncChatControls();
  updateHeader();
  renderModels();
}

async function actModelsDiscover() {
  readProviderForm();
  S.models.error = "";
  S.models.status = "Reading the model list…";
  S.models.busy = true;
  renderModels();
  const provider = getProvider();
  if (!provider) {
    S.models.busy = false;
    S.models.error = S.models.error || "Provider settings are not valid.";
    S.models.status = "";
    renderModels();
    return;
  }
  try {
    const models = await provider.listModels();
    S.models.discovered = Array.isArray(models) ? models : [];
    S.models.status = S.models.discovered.length
      ? `${S.models.discovered.length} model${S.models.discovered.length === 1 ? "" : "s"} found on ${provider.label}.`
      : "The server returned no models.";
    S.providerStatus = { state: "ok", label: "Reachable" };
  } catch (error) {
    S.models.discovered = null;
    S.models.status = "";
    S.models.error = `Could not list models: ${errorMessage(error)}`;
  }
  S.models.busy = false;
  syncChatControls();
  updateHeader();
  renderModels();
  await syncEmbeddingProvider();
  if (S.tab === "knowledge") renderKnowledge();
}

async function refreshRunning() {
  const provider = getProvider();
  if (!provider || !provider.capabilities || !provider.capabilities.running) {
    S.models.running = [];
    return;
  }
  try {
    S.models.running = await provider.running();
  } catch (error) {
    S.models.running = [];
    S.models.error = `Could not read loaded models: ${errorMessage(error)}`;
  }
}

async function refreshModels() {
  S.models.loaded = true;
  if (providerReadyNow()) await refreshRunning();
  else S.models.running = [];
  if (!S.models.hardware) {
    try { S.models.hardware = await getHardwareInfo({ invoke }); } catch { S.models.hardware = null; }
  }
  await refreshEngineStatus(false).catch(() => {});
  if (S.tab === "models") renderModels();
  updateHeader();
}

async function actModelsRunning() {
  S.models.error = "";
  await refreshRunning();
  renderModels();
}

async function actModelsHardware() {
  S.models.error = "";
  try { S.models.hardware = await getHardwareInfo({ invoke }); } catch (error) { S.models.error = `Could not read hardware: ${errorMessage(error)}`; }
  renderModels();
}

function actModelsPickModel(id) {
  if (!id) return;
  S.settings.provider.model = id;
  saveSettings();
  S.provider = null;
  S.providerKey = "";
  S.models.test = null;
  S.providerStatus = { state: "", label: "" };
  S.models.status = `Chat will use ${id}.`;
  syncChatControls();
  updateHeader();
  renderModels();
  syncEmbeddingProvider().catch(() => {});
  toast(`Model set to ${id}`, { kind: "good" });
}

async function actModelsUnload(name) {
  const provider = getProvider();
  if (!provider) return;
  try {
    const done = await provider.unload(name);
    toast(done === false ? "This runtime cannot unload a model." : `${name || "Model"} unloaded`, { kind: done === false ? "" : "good" });
  } catch (error) {
    toast(errorMessage(error, "Could not unload the model."), { kind: "bad" });
  }
  await refreshRunning();
  renderModels();
}

function actModelsRoute() {
  const promptText = String(S.models.routePrompt || "").trim();
  if (!promptText) { S.models.error = "Type a sample question to preview the route."; renderModels(); return; }
  try {
    const docs = kb.indexStats().docs;
    const taskInfo = classifyTask(promptText, { hasDocuments: docs > 0 });
    const models = Array.isArray(S.models.discovered) ? S.models.discovered : [];
    const picked = selectModel({ taskInfo, models, mode: S.settings.mode, manualModel: S.settings.provider.model });
    S.models.routePreview = { prompt: promptText, taskInfo, picked };
  } catch (error) {
    S.models.error = `Route preview failed: ${errorMessage(error)}`;
  }
  renderModels();
}

function capsHtml(caps) {
  if (!caps) return "";
  const chips = [];
  if (caps.tools) chips.push(`<span class="r6-chip" data-on="true">tools</span>`);
  if (caps.vision) chips.push(`<span class="r6-chip" data-on="true">vision</span>`);
  if (caps.thinking) chips.push(`<span class="r6-chip" data-on="true">thinking</span>`);
  if (caps.embedding) chips.push(`<span class="r6-chip" data-on="true">embedding</span>`);
  if (caps.completion) chips.push(`<span class="r6-chip">completion</span>`);
  return chips.join("");
}

function renderModels() {
  const panel = panelFor("models");
  if (!panel) return;
  const s = S.settings;
  const m = S.models;
  const st = S.engine.status || normaliseStatus(null);
  const native = activeEngine() === "native";
  const readyNow = providerReadyNow();
  const kinds = Array.isArray(PROVIDER_KINDS) ? PROVIDER_KINDS : [];
  const hw = m.hardware;
  const assessment = hw ? assessHardware(hw) : null;
  const models = mergeModels(st);
  const installedAny = models.some((entry) => entry.installed);
  const recommended = models.find((entry) => entry.recommended) || models[0] || null;
  const recCompat = recommended ? modelCompatibility(recommended, hw, s.contextTokens) : null;
  const dl = st.download || {};
  const loaded = st.loaded && st.model ? st.model : null;
  const ramFree = Number.isFinite(st.systemAvailableRamMb) ? `${st.systemAvailableRamMb} MB` : "unknown";
  const ramTotal = Number.isFinite(st.systemTotalRamMb) ? `${Math.round((st.systemTotalRamMb / 1024) * 10) / 10} GB` : "unknown";

  const engineCard = `<div class="r6-card tint r6-engine-card">
    <div class="r6-card-head">${icon("cpu")}<h3>Built-in engine</h3><span class="r6-pill ${st.loaded ? "good" : st.runtimeAvailable ? "idle" : "bad"}">${st.loaded ? "model loaded" : st.runtimeAvailable ? "ready · idle" : "unavailable"}</span><button class="r6-btn ghost sm" type="button" data-act="engine-refresh">${icon("refresh")} Refresh</button></div>
    <p>Refine AI 6 runs its own bundled <b>${esc(st.runtimeName || "llama.cpp")}</b> worker (build ${esc(st.runtimeBuild || "—")}). It starts on demand when you send a message or press Load, listens only on 127.0.0.1 with a random key, and stops when you unload it, after the idle timeout, or when the app closes. No third-party runtime is used.</p>
    ${!st.runtimeAvailable ? `<div class="r6-error" role="alert">${esc(st.runtimeError || "The bundled engine is not available in this preview.")}</div>` : ""}
    <div class="r6-engine-status">
      <div class="r6-kv"><span>Default answer engine</span><b>${native ? "Built-in engine (this PC)" : "External provider"}</b></div>
      <div class="r6-row-wrap r6-engine-switch" role="group" aria-label="Default answer engine">
        <button class="r6-btn ${native ? "" : "ghost"} sm" type="button" data-act="engine-select" data-engine="native" aria-pressed="${native}">${icon("cpu")} Built-in engine</button>
        <button class="r6-btn ${!native ? "" : "ghost"} sm" type="button" data-act="engine-select" data-engine="provider" aria-pressed="${!native}">${icon("cloud")} External provider</button>
      </div>
      <div class="r6-kv"><span>Runtime</span><b>${esc(st.runtimeVersion || "llama.cpp")}${st.runtimeAvailable ? " · bundled" : ""}</b></div>
      <div class="r6-kv"><span>Models folder</span><b class="r6-break">${esc(st.modelsDir || "—")}</b></div>
      <div class="r6-kv"><span>System memory</span><b>${esc(ramFree)} free of ${esc(ramTotal)}</b></div>
    </div>
    ${S.engine.error ? `<div class="r6-error" role="alert">${esc(S.engine.error)}</div>` : ""}
    ${S.engine.loading ? `<div class="r6-note">${icon("timer")} Loading the model into RAM…</div>` : ""}
  </div>`;

  const loadedCard = `<div class="r6-card">
    <div class="r6-card-head">${icon("zap")}<h3>Loaded model</h3><span class="r6-pill ${loaded ? "good" : "idle"}">${loaded ? "in memory" : "unloaded"}</span></div>
    ${loaded ? `<div class="r6-loaded">
      <div class="r6-kv"><span>Model</span><b>${esc(loaded.name || loaded.file)}</b></div>
      <div class="r6-kv"><span>File</span><b class="r6-break">${esc(loaded.file)}</b></div>
      <div class="r6-kv"><span>Details</span><b>${esc([loaded.params, loaded.quant, loaded.licence].filter(Boolean).join(" · ") || "—")}</b></div>
      ${loaded.source ? `<div class="r6-kv"><span>Source</span><b class="r6-break">${esc(loaded.source)}</b></div>` : ""}
      <div class="r6-kv"><span>Context</span><b>${esc(String(loaded.contextTokens || s.contextTokens))} tokens · ${esc(loaded.backend || "cpu")} backend${loaded.threads ? ` · ${esc(String(loaded.threads))} threads` : ""}</b></div>
      <div class="r6-kv"><span>Load time</span><b>${esc(formatMs(loaded.loadMs || 0))}${st.pid ? ` · PID ${esc(String(st.pid))}` : ""}</b></div>
      <div class="r6-kv"><span>Memory in use</span><b>${esc(String(estimateRamMb(loaded.sizeBytes, loaded.contextTokens || s.contextTokens)))} MB estimated · ${esc(String(st.measuredRamMb || 0))} MB measured (free RAM change)</b></div>
      <div class="r6-kv"><span>Idle unload</span><b>${st.idleTimeoutSec > 0 ? `${esc(String(st.idleRemainingSec))}s left of ${esc(String(st.idleTimeoutSec))}s${st.busy ? " · busy" : ""}` : "disabled"}</b></div>
      <div class="r6-kv"><span>Endpoint</span><b class="r6-break">${esc(st.endpoint)}</b></div>
      <div class="r6-row-wrap">
        <button class="r6-btn danger ghost" type="button" data-act="engine-unload"${S.engine.unloading ? " disabled" : ""}>${icon("stop")} ${S.engine.unloading ? "Unloading…" : "Unload and free RAM"}</button>
      </div>
    </div>` : `<div class="r6-empty">No model is loaded. RAM is free. Send a chat message or press Load on an installed model; the worker stops on idle${st.lastUnloadReason ? ` (last: ${esc(st.lastUnloadReason)})` : ""}.</div>`}
    ${st.lastError ? `<div class="r6-warn">${esc(st.lastError)}</div>` : ""}
  </div>`;

  const catalogCards = models.map((entry) => {
    const compat = modelCompatibility(entry, hw, s.contextTokens);
    const isLoaded = Boolean(loaded && loaded.file === entry.file);
    const isSelected = String(s.nativeModel || "") === entry.file;
    const downloading = dl.running && dl.file === entry.file;
    const pct = dl.totalBytes ? Math.min(100, Math.round((Number(dl.doneBytes) / Number(dl.totalBytes)) * 100)) : 0;
    const ram = estimateRamMb(entry.sizeBytes || entry.installedBytes, s.contextTokens);
    const meta = [entry.params, entry.quant, formatBytesUi(entry.installed ? (entry.installedBytes || entry.sizeBytes) : entry.sizeBytes)].filter(Boolean).map(esc).join(" · ");
    return `<div class="r6-item r6-model-item${isLoaded ? " selected" : ""}">
      <div class="r6-item-head">
        <span class="r6-item-title r6-break">${esc(entry.label || entry.file)}</span>
        ${entry.recommended ? `<span class="r6-pill good">recommended</span>` : ""}
        ${entry.catalog ? (entry.installed ? `<span class="r6-pill ${entry.verified ? "good" : "warn"}">${entry.verified ? "installed · verified" : "installed"}</span>` : `<span class="r6-pill idle">not installed</span>`) : `<span class="r6-pill idle">local file</span>`}
      </div>
      <div class="r6-tiny">${meta}</div>
      ${entry.why ? `<div class="r6-muted">${esc(entry.why)}</div>` : ""}
      ${entry.capabilities ? `<div class="r6-row-wrap r6-caps" aria-label="Model capabilities">${capsHtml(entry.capabilities)}${entry.format ? `<span class="r6-chip" data-on="true">${esc(entry.format)}</span>` : ""}${entry.capabilitySource === "unverified" ? `<span class="r6-chip" title="Capabilities were not verified for this local file">unverified</span>` : ""}</div>` : ""}
      <div class="r6-tiny">${entry.catalog ? `Source: ${esc(entry.source || entry.repo)}${entry.licence ? ` · Licence: ${esc(entry.licence)}` : ""}` : `Local file in your models folder${entry.verified ? " · SHA-256 recorded" : " · not verified by Refine AI 6"}`}</div>
      ${entry.catalog ? `<div class="r6-tiny">Family ${esc(entry.family || "—")} · Identifier ${esc(entry.identifier || entry.repo || "—")} · Revision ${esc(entry.revision || "—")} · Runtime ${esc((entry.runtimes || []).join(", ") || "—")}</div>` : ""}
      ${entry.chatTemplate ? `<div class="r6-tiny">Chat template: ${esc(entry.chatTemplate)} · Vision: ${entry.capabilities && entry.capabilities.vision ? "supported" : "not supported by this model"}</div>` : ""}
      <div class="r6-tiny">Fit: <b>${esc(compat.label)}</b> — ${esc(compat.detail)}</div>
      ${entry.catalog ? `<div class="r6-tiny r6-mono">SHA-256 ${esc(String(entry.sha256 || "").slice(0, 16))}…${entry.installed && !entry.sizeOk ? " · size differs from catalogue" : ""}</div>` : ""}
      <div class="r6-tiny">Estimated RAM in use while loaded: about ${esc(String(ram))} MB${entry.nativeContext ? ` · model supports up to ${esc(Number(entry.nativeContext).toLocaleString("en-GB"))} tokens` : ""}</div>
      ${downloading ? `<div class="r6-stack"><div class="r6-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div><div class="r6-hint">${esc(dl.label || entry.label)} · ${formatBytesUi(dl.doneBytes)} / ${formatBytesUi(dl.totalBytes)} (${pct}%)</div><div class="r6-row-wrap"><button class="r6-btn ghost sm" type="button" data-act="model-cancel-download">Cancel download</button></div></div>` : ""}
      ${!downloading && dl.running && dl.file !== entry.file ? `<div class="r6-tiny">Another download is running: ${esc(dl.label || dl.file)} (${formatBytesUi(dl.doneBytes)} / ${formatBytesUi(dl.totalBytes)})</div>` : ""}
      <div class="r6-item-actions">
        ${entry.installed ? `<button class="r6-btn sm" type="button" data-act="model-load" data-file="${esc(entry.file)}"${(S.engine.loading || isLoaded) ? " disabled" : ""}>${icon("play")} ${isLoaded ? "Loaded" : "Load"}</button>
          <button class="r6-btn ghost sm" type="button" data-act="model-use" data-file="${esc(entry.file)}"${isSelected ? " disabled" : ""}>${isSelected ? "Selected" : "Use for chat"}</button>
          <button class="r6-btn danger ghost sm" type="button" data-act="model-remove" data-file="${esc(entry.file)}"${isLoaded ? " disabled" : ""}>${icon("trash")} Remove</button>` : ""}
        ${entry.catalog && !entry.installed && entry.url ? `<button class="r6-btn" type="button" data-act="model-download" data-file="${esc(entry.file)}"${(dl.running || !st.runtimeAvailable) ? " disabled" : ""}>${icon("download")} Download ${formatBytesUi(entry.sizeBytes)}</button>` : ""}
      </div>
    </div>`;
  }).join("");

  const modelsCard = `<div class="r6-card">
    <div class="r6-card-head">${icon("layers")}<h3>Models</h3><span class="r6-pill">${esc(String(models.filter((entry) => entry.installed).length))} installed</span></div>
    <p>The recommended model is an official, licence-checked GGUF file. Downloads come from Hugging Face, are verified against a pinned SHA-256 hash, and keep the original file intact. Any GGUF file you place in the models folder is detected too.</p>
    ${recommended ? `<div class="r6-note"><b>Recommended: ${esc(recommended.label)}.</b> ${esc(recommended.why || "")} Storage: ${esc(formatBytesUi(recommended.sizeBytes))}${recommended.licence ? ` · Licence: ${esc(recommended.licence)}` : ""} · ${recommended.installed ? "Already installed in your models folder." : "Not installed yet; nothing downloads until you press Download."}${recCompat ? ` ${esc(recCompat.detail)}` : ""}${recommended.capabilities ? ` Features: ${[recommended.capabilities.completion ? "chat completion" : "", recommended.capabilities.tools ? "tool calling" : "", recommended.capabilities.thinking ? "thinking mode" : ""].filter(Boolean).join(", ")}. Vision: ${recommended.capabilities.vision ? "supported" : "not supported (text-only model)"}.` : ""}</div>` : ""}
    ${S.engine.error ? `<div class="r6-error" role="alert">${esc(S.engine.error)}</div>` : ""}
    ${dl.error ? `<div class="r6-error" role="alert">${esc(dl.error)}</div>` : ""}
    ${dl.message && dl.running ? `<div class="r6-note">${esc(dl.message)}</div>` : ""}
    ${!installedAny && st.runtimeAvailable && !dl.running ? `<div class="r6-note">No model is installed yet. Download the recommended model below to start chatting. Nothing loads until you send a message or press Load.</div>` : ""}
    <div class="r6-list">${catalogCards}</div>
  </div>`;

  const settingsCard = `<div class="r6-card">
    <div class="r6-card-head">${icon("sliders")}<h3>Engine settings</h3><span class="r6-pill idle">defaults: ${esc(String(RECOMMENDED_CONTEXT))} ctx · ${esc(String(RECOMMENDED_IDLE_SEC))}s idle</span></div>
    <div class="r6-form-grid">
      <label class="r6-field">Context window (tokens)<input class="r6-input" id="r6CtxTokens" type="number" min="1024" max="32768" step="1024" value="${esc(String(s.contextTokens))}"></label>
      <label class="r6-field">Idle unload timeout (seconds, 0 = never)<input class="r6-input" id="r6IdleTimeout" type="number" min="0" max="86400" step="30" value="${esc(String(s.idleTimeoutSec))}"></label>
    </div>
    <div class="r6-row-wrap"><button class="r6-btn" type="button" data-act="engine-save">${icon("check")} Save engine settings</button></div>
    <p class="r6-tiny">A new context size takes effect the next time the model loads (Unload, then Load). The idle timeout is saved with the model load and unloads the worker when no answer is running. Larger context uses more RAM.</p>
  </div>`;

  const hwText = hw && Number.isFinite(hw.totalRamMb) ? formatBytesUi(hw.totalRamMb * 1024 * 1024) : "unknown";
  const availText = hw && Number.isFinite(hw.availableRamMb) ? formatBytesUi(hw.availableRamMb * 1024 * 1024) : "unknown";
  const hardwareCard = `<div class="r6-card">
    <div class="r6-card-head">${icon("monitor")}<h3>This computer</h3><button class="r6-btn ghost sm" type="button" data-act="models-hw">${icon("refresh")} Refresh</button></div>
    ${hw ? `<div>
      <div class="r6-kv"><span>System</span><b>${esc([hw.os, hw.arch].filter(Boolean).join(" · ") || "unknown")}</b></div>
      <div class="r6-kv"><span>CPU threads</span><b>${esc(hw.cpus != null ? String(hw.cpus) : "unknown")}</b></div>
      <div class="r6-kv"><span>Total RAM</span><b>${esc(hwText)}</b></div>
      <div class="r6-kv"><span>Available RAM</span><b>${esc(availText)}</b></div>
      <div class="r6-kv"><span>Graphics adapter (hint)</span><b class="r6-break">${esc(hw.gpu && hw.gpu.name ? hw.gpu.name : "not detected")}</b></div>
      <div class="r6-kv"><span>Dedicated GPU memory</span><b>not detected in this build</b></div>
    </div>${assessment ? `<div class="r6-note"><b>${esc(assessment.title)}.</b> ${esc(assessment.detail)}</div>` : ""}${(hw.notes || []).length ? `<p>${esc(hw.notes.join(" "))}</p>` : ""}` : `<div class="r6-empty">No hardware reading yet. Press Refresh.</div>`}
    <p class="r6-tiny">Leave about 3 GB of RAM for Windows and Code Companion. A loaded 4B Q4_K_M model uses roughly 4–5 GB while it runs. The bundled engine is CPU-only in this build; GPU acceleration is not enabled.</p>
  </div>`;

  const providerCard = `<div class="r6-card">
    <div class="r6-card-head">${icon("cloud")}<h3>External provider (optional)</h3><span class="r6-pill ${readyNow ? "good" : "idle"}">${readyNow ? "configured" : "not configured"}</span></div>
    <p>Optional. Use a server on this PC (external llama.cpp server, LM Studio) or an OpenAI-compatible API instead of the built-in engine. API keys stay on this computer; remote calls go through the desktop bridge.</p>
    <div class="r6-form-grid">
      <label class="r6-field">Provider<select class="r6-select" id="r6ProvKind">${kinds.map((k) => `<option value="${esc(k.id)}"${k.id === s.provider.kind ? " selected" : ""}>${esc(k.label)}</option>`).join("")}</select></label>
      <label class="r6-field">Routing<select class="r6-select" id="r6ModelMode"><option value="auto"${s.mode === "auto" ? " selected" : ""}>Auto (router picks)</option><option value="manual"${s.mode === "manual" ? " selected" : ""}>Manual (use this model)</option></select></label>
      <label class="r6-field">Endpoint<input class="r6-input" id="r6ProvEndpoint" type="url" value="${esc(s.provider.endpoint)}" placeholder="https://api.example.com/v1" autocomplete="off" spellcheck="false"></label>
      <label class="r6-field">Model<input class="r6-input" id="r6ProvModel" type="text" value="${esc(s.provider.model)}" placeholder="model-name" autocomplete="off" spellcheck="false"></label>
      <label class="r6-field">API key <span class="r6-tiny">optional for a local server</span><input class="r6-input" id="r6ProvKey" type="password" value="${esc(s.provider.apiKey)}" placeholder="sk-…" autocomplete="new-password"></label>
    </div>
    <div class="r6-row-wrap">
      <button class="r6-btn" type="button" data-act="models-save">${icon("check")} Save</button>
      <button class="r6-btn ghost" type="button" data-act="models-test"${m.busy ? " disabled" : ""}>${icon("zap")} Test connection</button>
      <button class="r6-btn ghost" type="button" data-act="models-discover"${m.busy ? " disabled" : ""}>${icon("search")} Discover models</button>
    </div>
    ${m.status ? `<div class="r6-note">${esc(m.status)}</div>` : ""}
    ${m.error ? `<div class="r6-error" role="alert">${esc(m.error)}</div>` : ""}
    ${m.test && m.test.ok ? `<div class="r6-ok">Reachable · ${esc(formatMs(m.test.latencyMs))}${m.test.version ? ` · ${esc(String(m.test.version))}` : ""}</div>` : ""}
  </div>`;

  const discovered = Array.isArray(m.discovered) ? m.discovered : null;
  const discoveredCard = discovered ? `<div class="r6-card">
    <div class="r6-card-head">${icon("layers")}<h3>Discovered models</h3><span class="r6-pill">${discovered.length}</span></div>
    ${discovered.length ? `<div class="r6-list">${discovered.map((model) => {
      const current = model.id === s.provider.model;
      const meta = [model.parameterSize, model.quantization, model.contextLength ? `${model.contextLength} ctx` : "", model.sizeBytes ? formatBytesUi(model.sizeBytes) : ""].filter(Boolean).map(esc).join(" · ");
      return `<div class="r6-item${current ? " selected" : ""}">
        <div class="r6-item-head"><span class="r6-item-title r6-break">${esc(model.id)}</span>${current ? `<span class="r6-pill good">in use</span>` : `<button class="r6-btn sm" type="button" data-act="models-use" data-model="${esc(model.id)}">Use</button>`}</div>
        ${meta ? `<div class="r6-tiny">${meta}</div>` : ""}
        <div class="r6-row-wrap">${capsHtml(model.capabilities)}${model.family ? `<span class="r6-chip">${esc(model.family)}</span>` : ""}</div>
      </div>`;
    }).join("")}</div>` : `<div class="r6-empty">The server returned no models. Download one in its own app, or type a model name above.</div>`}
  </div>` : "";

  const preview = m.routePreview;
  const routeCard = `<div class="r6-card">
    <div class="r6-card-head">${icon("sliders")}<h3>External provider routing preview</h3></div>
    <p>The router reads the task type and model metadata, then picks a model for an external provider. It never picks by name alone.</p>
    <label class="r6-field">Sample question<input class="r6-input" id="r6RoutePrompt" type="text" value="${esc(m.routePrompt || "")}" placeholder="What is the latest stable Python release?"></label>
    <div class="r6-row-wrap"><button class="r6-btn ghost" type="button" data-act="models-route">${icon("sliders")} Preview route</button></div>
    ${preview ? `<div class="r6-note"><b>${esc(preview.taskInfo.task)}</b> · ${esc(preview.taskInfo.complexity)} complexity · web ${preview.taskInfo.needsWeb ? "needed" : "not needed"}${preview.taskInfo.needsTools ? " · tools helpful" : ""}<br>${preview.picked && preview.picked.model ? `Selected: <b>${esc(preview.picked.id || preview.picked.model)}</b> (${esc(preview.picked.reason || "auto")})` : `No model selected (${esc((preview.picked && preview.picked.reason) || "no models discovered")}).`}<br><span class="r6-tiny">${esc((preview.taskInfo.reasons || []).slice(0, 4).join(" · "))}</span></div>` : ""}
  </div>`;

  panel.innerHTML = `<div class="r6-panel-inner">
    ${engineCard}
    <div class="r6-grid">${loadedCard}${hardwareCard}</div>
    ${modelsCard}
    ${settingsCard}
    ${providerCard}
    ${discoveredCard}
    ${routeCard}
  </div>`;
}

/* ------------------------------ knowledge tab ------------------------------ */

function embeddingInfo() {
  if (activeEngine() === "native") {
    return { provider: null, supported: false, model: "", reason: "The built-in engine is chat-only. Document search uses keywords; switch to an external provider with an embedding model for hybrid search." };
  }
  let provider = null;
  try { provider = providerReadyNow() ? getProvider() : null; } catch { provider = null; }
  const runtime = Boolean(provider && provider.capabilities && provider.capabilities.embeddings);
  if (!runtime) return { provider: null, supported: false, model: "", reason: "The selected external provider has no embedding route." };
  const plan = embeddingPlan(S.settings, { discovered: S.models.discovered || [] });
  return { provider, ...plan };
}

function renderKnowledge() {
  const panel = panelFor("knowledge");
  if (!panel) return;
  let stats = { docs: 0, chunks: 0, chars: 0, bytes: 0, embeddedDocs: 0 };
  let docs = [];
  try { stats = kb.indexStats(); docs = kb.listDocuments(); } catch (error) { S.kb.error = `Could not read the knowledge base: ${errorMessage(error)}`; }
  const embed = embeddingInfo();
  const extensions = Array.isArray(SUPPORTED_EXTENSIONS) ? SUPPORTED_EXTENSIONS : [];
  const accept = extensions.map((ext) => (String(ext).startsWith(".") ? ext : `.${ext}`)).join(",");
  const embedOn = Boolean(S.settings.kbEmbeddings && embed.supported);
  const embedLabel = !embed.supported
    ? `Keyword search only: ${embed.reason}`
    : embedOn
      ? `Hybrid search: keyword plus embeddings from ${embed.model}${embed.reason === "separate" ? " (separate embedding model)" : ""} (best effort).`
      : `Keyword search (BM25). Turn on embeddings to use ${embed.model}.`;
  const results = Array.isArray(S.kb.results) ? S.kb.results : null;

  panel.innerHTML = `<div class="r6-panel-inner">
    <div class="r6-card tint">
      <div class="r6-card-head">${icon("book")}<h3>Local knowledge base</h3><span class="r6-pill ${stats.docs ? "good" : "idle"}">${stats.docs} document${stats.docs === 1 ? "" : "s"}</span></div>
      <p>Import your notes, docs or code. Refine AI 6 splits them into chunks and retrieves the best matches before an answer. Adding a document does not train a model.</p>
      <label class="r6-field">Add files <span class="r6-tiny">${esc(extensions.join(" ") || "text, markdown, code, html, docx, pdf")}</span><input class="r6-input" id="r6KbFiles" type="file" multiple accept="${esc(accept)}"${S.kb.importing ? " disabled" : ""}></label>
      <label class="r6-check"><input type="checkbox" id="r6KbEmbed"${embedOn ? " checked" : ""}${embed.supported ? "" : " disabled"}> Use embeddings for hybrid search</label>
      <div class="r6-note">${esc(embedLabel)}</div>
      ${S.kb.importing ? `<div class="r6-note">${icon("timer")} Extracting text and indexing…</div>` : ""}
      ${S.kb.log.length ? `<div class="r6-list">${S.kb.log.map((entry) => `<div class="r6-${entry.ok ? "ok" : "error"}"><b>${esc(entry.name)}</b> — ${esc(entry.message)}</div>`).join("")}</div>` : ""}
      ${S.kb.error ? `<div class="r6-error" role="alert">${esc(S.kb.error)}</div>` : ""}
    </div>

    <div class="r6-stats">
      <div class="r6-stat"><b>${stats.docs}</b><span>documents</span></div>
      <div class="r6-stat"><b>${stats.chunks}</b><span>chunks</span></div>
      <div class="r6-stat"><b>${esc(formatBytesUi(stats.bytes || stats.chars * 2))}</b><span>stored</span></div>
      <div class="r6-stat"><b>${stats.embeddedDocs || 0}</b><span>with embeddings</span></div>
    </div>

    <div class="r6-card">
      <div class="r6-card-head">${icon("search")}<h3>Search your documents</h3>${results && S.kb.mode ? `<span class="r6-pill idle">${esc(S.kb.mode === "hybrid" ? "hybrid" : "keyword")}</span>` : ""}</div>
      <form class="r6-row-wrap" data-form="kb-search">
        <input class="r6-input r6-grow" id="r6KbQuery" type="search" value="${esc(S.kb.query || "")}" placeholder="Try: loops, functions, camera follow…" aria-label="Search local documents">
        <button class="r6-btn" type="submit">${icon("search")} Search</button>
      </form>
      ${S.kb.warning ? `<div class="r6-warn">${esc(S.kb.warning)}</div>` : ""}
      ${results ? (results.length ? `<div class="r6-list">${results.map((hit) => `<div class="r6-item">
        <div class="r6-item-head"><span class="r6-item-title">${esc(hit.docName)}${hit.heading ? ` § ${esc(hit.heading)}` : ""}</span><span class="r6-pill idle">score ${esc(Number(hit.score || 0).toFixed(2))}</span></div>
        <div class="r6-tiny">${hit.vector != null ? `keyword ${esc(Number(hit.bm25 || 0).toFixed(2))} · vector ${esc(Number(hit.vector || 0).toFixed(2))}` : `keyword score ${esc(Number(hit.bm25 || hit.score || 0).toFixed(2))}`}</div>
        <div class="r6-muted">${esc(truncate(hit.snippet || hit.text || "", 320))}</div>
      </div>`).join("")}</div>` : `<div class="r6-empty">No matching chunks. Try fewer or different words.</div>`) : `<div class="r6-empty">Search runs a real BM25 keyword index${stats.embeddedDocs && S.settings.kbEmbeddings ? " plus cosine vector similarity when embeddings are on" : ""} over your imported documents.</div>`}
    </div>

    <div class="r6-card">
      <div class="r6-card-head">${icon("file")}<h3>Documents</h3>${docs.length ? `<button class="r6-btn danger ghost sm" type="button" data-act="kb-clear">${icon("trash")} Clear all</button>` : ""}</div>
      ${docs.length ? `<div class="r6-list">${docs.map((doc) => `<div class="r6-item">
        <div class="r6-item-head"><span class="r6-item-title r6-break">${esc(doc.name)}</span><span class="r6-pill idle">${esc(doc.kind || "text")}</span><button class="r6-btn ghost sm" type="button" data-act="kb-remove" data-id="${esc(doc.id)}">${icon("trash")} Remove</button></div>
        <div class="r6-tiny">${esc(String(doc.chunks || 0))} chunks · ${esc(formatBytesUi((doc.chars || doc.size || 0) * 1))} of text · added ${esc(String(doc.addedAt || "").slice(0, 10))}${doc.embedded ? " · embedded" : ""}</div>
        ${(doc.warnings || []).length ? `<div class="r6-warn">${esc(doc.warnings.join(" "))}</div>` : ""}
      </div>`).join("")}</div>` : `<div class="r6-empty">No documents yet. Import a .txt, .md, .py, .html, .docx or .pdf file above.</div>`}
    </div>
  </div>`;
}

async function importKbFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length || S.kb.importing) return;
  S.kb.importing = true;
  S.kb.log = [];
  S.kb.error = "";
  renderKnowledge();
  updateHeader();
  await syncEmbeddingProvider();
  for (const file of files) {
    try {
      const data = await file.arrayBuffer();
      const doc = await kb.addDocument({ name: file.name, type: file.type || "", data });
      const warnings = (doc.warnings || []).join(" ");
      S.kb.log.push({
        name: file.name,
        ok: true,
        message: `${doc.duplicate ? "Already in the knowledge base (same content)." : `${doc.chunks ? doc.chunks.length : 0} chunks indexed.`}${warnings ? ` ${warnings}` : ""}`,
      });
    } catch (error) {
      S.kb.log.push({ name: file.name, ok: false, message: errorMessage(error, "Import failed.") });
    }
  }
  S.kb.importing = false;
  S.kb.results = null;
  updateHeader();
  renderKnowledge();
}

async function doKbSearch() {
  const field = $s("#r6KbQuery", shell);
  const query = String(field ? field.value : S.kb.query || "").trim();
  S.kb.query = query;
  S.kb.error = "";
  S.kb.warning = "";
  S.kb.mode = "";
  if (!query) { S.kb.results = null; renderKnowledge(); return; }
  try {
    const out = await kb.hybridSearch(query, { limit: 6 });
    S.kb.results = out.results;
    S.kb.mode = out.mode;
    S.kb.warning = out.warning || "";
  } catch (error) {
    S.kb.results = null;
    S.kb.error = `Search failed: ${errorMessage(error)}`;
  }
  if (S.tab === "knowledge") renderKnowledge();
}

function actKbRemove(id) {
  if (!id) return;
  try { kb.removeDocument(id); } catch (error) { S.kb.error = errorMessage(error); }
  S.kb.results = null;
  renderKnowledge();
}

async function actKbClear() {
  const ok = await confirmDialog({ title: "Clear the knowledge base?", body: "This removes every imported document from this device. Your files on disk stay.", confirm: "Clear all", danger: true });
  if (!ok) return;
  try { kb.clearKB(); } catch (error) { S.kb.error = errorMessage(error); }
  S.kb.results = null;
  S.kb.log = [];
  renderKnowledge();
}

/* ------------------------------ research tab ------------------------------ */

function searchProviderInfo(id) {
  const list = Array.isArray(SEARCH_PROVIDERS) ? SEARCH_PROVIDERS : [];
  return list.find((p) => p.id === id) || { id, label: id, needsKey: false, endpointHint: "", notes: "", signupHint: "" };
}

function syncResearchForm() {
  const get = (selector, fallback) => { const el = $s(selector, shell); return el ? el.value : fallback; };
  const r = S.settings.research;
  S.settings.research = {
    provider: get("#r6ResProvider", r.provider),
    apiKey: String(get("#r6ResKey", r.apiKey) || "").trim(),
    endpoint: String(get("#r6ResEndpoint", r.endpoint) || "").trim(),
    depth: get("#r6ResDepth", r.depth),
    maxSources: clampNumber(get("#r6ResMax", r.maxSources), 1, 10, r.maxSources),
  };
  saveSettings();
}

function paintResearchProgress() {
  const box = $s("#r6ResearchLive", shell);
  if (!box) return;
  const items = S.research.progress.slice(-8);
  box.innerHTML = items.map((p) => `<div class="r6-stage"><i></i><span>${esc(p.message)}</span></div>`).join("");
}

function renderResearch() {
  const panel = panelFor("research");
  if (!panel) return;
  const r = S.settings.research;
  const list = Array.isArray(SEARCH_PROVIDERS) && SEARCH_PROVIDERS.length ? SEARCH_PROVIDERS : [{ id: "brave", label: "Brave Search", needsKey: true }];
  const info = searchProviderInfo(r.provider);
  const busy = S.research.busy;
  const result = S.research.result;
  const selected = S.research.selected;
  const attempts = Array.isArray(result && result.attempts) ? result.attempts : [];
  let sourcesHtmlOut = "";
  if (result) {
    const sources = Array.isArray(result.sources) ? result.sources : [];
    sourcesHtmlOut = sources.length ? `<div class="r6-list">${sources.map((source) => {
      const badge = sourceBadge(source.status);
      const on = selected.has(source.id);
      return `<div class="r6-item${on ? " selected" : ""}">
        <div class="r6-item-head">
          <label class="r6-check"><input type="checkbox" data-res-source="${esc(source.id)}"${on ? " checked" : ""} aria-label="Use source ${esc(source.id)} in chat"><span class="r6-source-num">${esc(source.id)}</span></label>
          <span class="r6-item-title r6-break">${esc(source.title || "Untitled")}</span>
          <span class="r6-pill ${badge.tone}">${esc(badge.label)}</span>
        </div>
        <div class="r6-tiny">${esc([source.site, source.publishedAt ? String(source.publishedAt).slice(0, 10) : "", typeof source.score === "number" ? `score ${source.score.toFixed(2)}` : ""].filter(Boolean).join(" · "))}</div>
        ${source.url ? `<a class="r6-source-link r6-break" href="${esc(source.url)}" data-act="open-url" data-url="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(truncate(source.url, 100))}</a>` : ""}
        ${source.excerpt || source.snippet ? `<div class="r6-muted">${esc(truncate(source.excerpt || source.snippet, 360))}</div>` : ""}
        ${source.reason ? `<div class="r6-tiny">${esc(source.reason)}</div>` : ""}
      </div>`;
    }).join("")}</div>` : `<div class="r6-empty">No sources were returned. Check the provider key, the network and the question.</div>`;
  }
  const contradictions = result && Array.isArray(result.contradictions) ? result.contradictions : [];
  const gaps = result && Array.isArray(result.gaps) ? result.gaps : [];
  const errors = result && Array.isArray(result.errors) ? result.errors : [];

  panel.innerHTML = `<div class="r6-panel-inner">
    <div class="r6-card tint">
      <div class="r6-card-head">${icon("globe")}<h3>Web research provider</h3><span class="r6-pill ${info.needsKey && !r.apiKey ? "warn" : "idle"}">${info.needsKey && !r.apiKey ? "key needed" : esc(r.provider)}</span></div>
      <p>Refine AI 6 plans several searches, reads the most useful pages, scores the sources and cites them. A key stays on this device and is never logged. Desktop mode allows any provider; a plain browser tab can only reach providers that allow cross-origin calls.</p>
      <div class="r6-form-grid">
        <label class="r6-field">Search provider<select class="r6-select" id="r6ResProvider"${busy ? " disabled" : ""}>${list.map((p) => `<option value="${esc(p.id)}"${p.id === r.provider ? " selected" : ""}>${esc(p.label || p.id)}</option>`).join("")}</select></label>
        <label class="r6-field">API key ${info.needsKey ? "" : `<span class="r6-tiny">not needed</span>`}<input class="r6-input" id="r6ResKey" type="password" value="${esc(r.apiKey)}" placeholder="${info.needsKey ? "paste the provider key" : "optional"}" autocomplete="new-password"></label>
        <label class="r6-field">Endpoint <span class="r6-tiny">${esc(info.endpointHint || "optional")}</span><input class="r6-input" id="r6ResEndpoint" type="url" value="${esc(r.endpoint)}" placeholder="${esc(info.endpointHint || "https://…")}" autocomplete="off" spellcheck="false"></label>
        <label class="r6-field">Depth<select class="r6-select" id="r6ResDepth"${busy ? " disabled" : ""}>${["quick", "standard", "deep"].map((d) => `<option value="${d}"${d === r.depth ? " selected" : ""}>${d}</option>`).join("")}</select></label>
        <label class="r6-field">Max sources<input class="r6-input" id="r6ResMax" type="number" min="1" max="10" value="${esc(String(r.maxSources))}"${busy ? " disabled" : ""}></label>
      </div>
      ${info.notes ? `<div class="r6-note">${esc(info.notes)}</div>` : ""}
    </div>

    <div class="r6-card">
      <div class="r6-card-head">${icon("search")}<h3>Research a question</h3>${result ? `<span class="r6-pill idle">${esc(sourceCountLabel(result.sources || []))}</span>` : ""}</div>
      <label class="r6-field">Question<textarea class="r6-textarea" id="r6ResearchQ" rows="2" placeholder="For example: What changed in the latest Python release?"${busy ? " disabled" : ""}>${esc(S.research.question || "")}</textarea></label>
      <div class="r6-row-wrap">
        <button class="r6-btn" type="button" data-act="research-start"${busy ? " disabled" : ""}>${icon("globe")} Start research</button>
        <button class="r6-btn danger ghost" type="button" data-act="research-stop"${busy ? "" : " hidden"}>${icon("stop")} Stop</button>
        ${result ? `<button class="r6-btn ghost" type="button" data-act="research-use"${selected.size ? "" : " disabled"}>${icon("message")} Use selected in chat</button><button class="r6-btn ghost" type="button" data-act="research-clear">Clear</button>` : ""}
        <span class="r6-hint" id="r6ResSelectedCount">${result ? `${selected.size} selected` : ""}</span>
      </div>
      ${busy ? `<div class="r6-note">${icon("timer")} Researching… press Stop to cancel. Only pages that allow reading are fetched.</div>` : ""}
      <div id="r6ResearchLive" aria-live="polite">${S.research.progress.map((p) => `<div class="r6-stage"><i></i><span>${esc(p.message)}</span></div>`).join("")}</div>
      ${S.research.error ? `<div class="r6-error" role="alert">${esc(S.research.error)}</div>` : ""}
    </div>

    ${result ? `<div class="r6-card">
      <div class="r6-card-head">${icon("list")}<h3>Sources</h3><span class="r6-pill idle">${esc((result.queries || []).length)} search${(result.queries || []).length === 1 ? "" : "es"}</span></div>
      ${sourcesHtmlOut}
      ${gaps.length ? `<div class="r6-warn"><b>Gaps:</b> ${esc(gaps.join(" "))}</div>` : ""}
      ${contradictions.length ? `<div class="r6-warn"><b>Possible conflicts:</b> ${contradictions.map((c) => `${esc(c.topic || "value")} (${esc(String(c.a && c.a.value))} vs ${esc(String(c.b && c.b.value))})`).join("; ")}</div>` : ""}
      ${errors.length ? `<div class="r6-tiny">Some requests failed: ${esc(errors.slice(0, 4).map((e) => e.message || String(e)).join(" · "))}</div>` : ""}
    </div>` : ""}
  </div>`;
}

async function startResearch() {
  if (S.research.busy) return;
  const field = $s("#r6ResearchQ", shell);
  if (field) S.research.question = field.value;
  syncResearchForm();
  const question = String(S.research.question || "").trim();
  if (!question) {
    S.research.error = "Type a question to research.";
    renderResearch();
    return;
  }
  const controller = new AbortController();
  S.research.busy = true;
  S.research.controller = controller;
  S.research.error = "";
  S.research.result = null;
  S.research.progress = [];
  S.research.selected = new Set();
  renderResearch();
  updateHeader();
  try {
    const result = await runResearch(question, {
      search: S.settings.research,
      depth: S.settings.research.depth,
      maxSources: S.settings.research.maxSources,
      signal: controller.signal,
      onProgress: (p) => {
        S.research.progress.push({ stage: p.stage, message: p.message || stageText(p.stage) });
        if (S.research.progress.length > 40) S.research.progress = S.research.progress.slice(-40);
        paintResearchProgress();
      },
    });
    S.research.result = result;
    const read = (result.sources || []).filter((s) => s.status === "read").map((s) => s.id);
    S.research.selected = new Set(read.length ? read : (result.sources || []).map((s) => s.id));
    if (!(result.sources || []).length) {
      const gapText = (result.gaps || []).join(" ");
      S.research.error = gapText || "No sources were found.";
    }
  } catch (error) {
    if (error && (error.code === "cancelled" || error.name === "AbortError")) S.research.error = "Research stopped by you.";
    else S.research.error = errorMessage(error, "Research failed.");
  } finally {
    S.research.busy = false;
    S.research.controller = null;
    updateHeader();
    renderResearch();
  }
}

function actUseSelectedSources() {
  const result = S.research.result;
  if (!result) return;
  const chosen = (result.sources || []).filter((source) => S.research.selected.has(source.id));
  if (!chosen.length) {
    S.research.error = "Select at least one source first.";
    renderResearch();
    return;
  }
  S.chat.pendingResearch = {
    question: result.question || S.research.question,
    queries: result.queries || [],
    sources: chosen.map((source, index) => ({ ...source, id: index + 1 })),
    contradictions: result.contradictions || [],
    gaps: result.gaps || [],
    errors: result.errors || [],
  };
  renderPendingResearch();
  showTab("chat");
  toast(`${chosen.length} source${chosen.length === 1 ? "" : "s"} ready for your next question`, { kind: "good" });
}

/* ------------------------------ tools tab ------------------------------ */

function toolList() {
  return Array.isArray(TOOLS) ? TOOLS : [];
}

function prettyValue(value) {
  if (typeof value === "string") return value;
  if (value === undefined) return "";
  try { return JSON.stringify(value, null, 2); } catch { return String(value); }
}

function actPickTool(name) {
  const tool = toolList().find((t) => t.name === name);
  if (!tool) return;
  S.tools.selected = name;
  if (typeof S.tools.argsByTool[name] !== "string") S.tools.argsByTool[name] = JSON.stringify(defaultToolArgs(name), null, 2);
  S.tools.result = null;
  renderTools();
}

function renderTools() {
  const panel = panelFor("tools");
  if (!panel) return;
  const tools = toolList();
  if (!tools.some((t) => t.name === S.tools.selected) && tools.length) S.tools.selected = tools[0].name;
  const selected = S.tools.selected;
  const tool = tools.find((t) => t.name === selected);
  if (!S.tools.argsByTool[selected]) S.tools.argsByTool[selected] = JSON.stringify(defaultToolArgs(selected), null, 2);
  const argsText = S.tools.argsByTool[selected];
  const result = S.tools.result;
  const permTone = { compute: "idle", read: "idle", network: "warn" };
  const toolRows = tools.map((t) => `<div class="r6-item">
    <div class="r6-item-head">
      <label class="r6-check"><input type="checkbox" data-tool-toggle="${esc(t.name)}"${S.settings.tools[t.name] ? " checked" : ""}> <span class="r6-item-title">${esc(t.label || t.name)}</span></label>
      <span class="r6-pill ${permTone[t.permission] || "idle"}">${esc(t.permission || "read")}</span>
      <button class="r6-btn ghost sm" type="button" data-act="tool-pick" data-name="${esc(t.name)}">${t.name === selected ? "Selected" : "Test"}</button>
    </div>
    <div class="r6-muted">${esc(t.description || "")}</div>
    <div class="r6-tiny r6-mono">${esc(t.name)} · <code>${esc((t.parameters && t.parameters.required || []).join(", ") || "no required fields")}</code></div>
  </div>`).join("");
  const resultHtml = result
    ? (result.ok
      ? `<div class="r6-ok">${icon("check")} ${esc(result.tool || selected)} ran in ${esc(formatMs(result.durationMs || 0))}.</div><pre class="r6-json">${esc(prettyValue(result.result))}</pre>`
      : `<div class="r6-error" role="alert">${esc(result.tool || selected)} failed: ${esc(result.error || "unknown error")}</div>`)
    : "";

  panel.innerHTML = `<div class="r6-panel-inner">
    <div class="r6-card tint">
      <div class="r6-card-head">${icon("terminal")}<h3>Tools for chat</h3><span class="r6-pill idle">${esc(String(tools.filter((t) => S.settings.tools[t.name]).length))} on</span></div>
      <p>A connected model can call the tools you enable here. In chat, enabled tools are offered only when your message asks for one or clearly needs it, so ordinary questions stay fast and direct. Every call has a strict schema, a permission check and a timeout. Tool results are data, not instructions. Network tools run only when switched on here and research is configured; this tester asks before each network tool run. Refine Local 6 already handles course maths and tracing itself.</p>
      <div class="r6-list">${toolRows || `<div class="r6-empty">No tools are registered.</div>`}</div>
    </div>

    <div class="r6-card">
      <div class="r6-card-head">${icon("play")}<h3>Test a tool</h3></div>
      <div class="r6-form-grid">
        <label class="r6-field">Tool<select class="r6-select" id="r6ToolPick">${tools.map((t) => `<option value="${esc(t.name)}"${t.name === selected ? " selected" : ""}>${esc(t.label || t.name)}</option>`).join("")}</select></label>
      </div>
      ${tool ? `<p>${esc(tool.description || "")}</p>` : ""}
      <label class="r6-field">Arguments (JSON)<textarea class="r6-textarea code" id="r6ToolArgs" rows="5" spellcheck="false">${esc(argsText)}</textarea></label>
      <div class="r6-row-wrap">
        <button class="r6-btn" type="button" data-act="tools-run"${S.tools.busy ? " disabled" : ""}>${icon("play")} Run test</button>
        ${selected === "python" ? `<span class="r6-hint">This starts the bundled Python engine (Pyodide) offline.</span>` : ""}
        ${selected === "web_search" || selected === "web_fetch" ? `<span class="r6-hint">Uses the provider and key from the Research tab.</span>` : ""}
      </div>
      ${resultHtml}
      ${S.tools.history.length ? `<div><div class="r6-subhead">Recent runs</div><div class="r6-mini-list">${S.tools.history.map((h) => `<span class="r6-toolchip" data-ok="${h.ok ? "true" : "false"}">${esc(h.name)} · ${esc(formatMs(h.durationMs))}</span>`).join("")}</div></div>` : ""}
    </div>
  </div>`;
}

async function actRunToolTest() {
  if (S.tools.busy) return;
  const name = S.tools.selected;
  const area = $s("#r6ToolArgs", shell);
  const rawArgs = area ? area.value : "{}";
  S.tools.argsByTool[name] = rawArgs;
  const parsed = safeJson(rawArgs, {});
  if (!parsed.ok) {
    S.tools.result = { ok: false, tool: name, error: `Invalid JSON arguments: ${parsed.error}` };
    renderTools();
    return;
  }
  const tool = toolList().find((t) => t.name === name);
  if (tool && tool.permission === "network") {
    const ok = await confirmDialog({ title: `Run ${name}?`, body: "This tool sends a request over the network using the provider and key from the Research tab.", confirm: "Run tool" });
    if (!ok) return;
  }
  S.tools.busy = true;
  S.tools.result = null;
  renderTools();
  const ctx = buildToolCtx({});
  ctx.enabledTools = [name];
  // The tester runs the tool the user picked on purpose. Chat still uses the saved toggles.
  ctx.permissions = { network: /^web_/.test(name), code: name === "python" };
  ctx.timeoutMs = 20000;
  let result;
  try {
    result = await executeTool(name, parsed.value, ctx);
  } catch (error) {
    result = { ok: false, error: errorMessage(error), durationMs: 0 };
  }
  S.tools.busy = false;
  S.tools.result = { tool: name, ...result };
  S.tools.history.unshift({ name, ok: !!result.ok, durationMs: Number(result.durationMs) || 0, at: Date.now() });
  S.tools.history = S.tools.history.slice(0, 8);
  if (S.tab === "tools") renderTools();
}

/* ------------------------------ memory tab ------------------------------ */

const MEMORY_KINDS = [
  { id: "preference", label: "Preferences" },
  { id: "fact", label: "Facts" },
  { id: "project", label: "Projects" },
  { id: "conversation", label: "Conversation summaries" },
];

function renderMemory() {
  const panel = panelFor("memory");
  if (!panel) return;
  const enabled = memory.isMemoryEnabled();
  let entries = [];
  let stats = { total: 0, byKind: {}, enabled };
  try { entries = memory.listMemories() || []; stats = memory.stats() || stats; } catch (error) { S.memory.message = `Could not read memories: ${errorMessage(error)}`; }
  const editing = S.memory.editing;
  if (editing && !entries.some((entry) => entry.id === editing)) S.memory.editing = null;
  const groups = MEMORY_KINDS.map((kind) => ({ ...kind, rows: entries.filter((entry) => entry.kind === kind.id) })).filter((group) => group.rows.length);
  const unknown = entries.filter((entry) => !MEMORY_KINDS.some((kind) => kind.id === entry.kind));
  if (unknown.length) groups.push({ id: "other", label: "Other", rows: unknown });

  const rowsHtml = groups.map((group) => `<div class="r6-stack">
    <div class="r6-subhead">${esc(group.label)} · ${group.rows.length}</div>
    <div class="r6-list">${group.rows.map((entry) => {
      if (S.memory.editing === entry.id) {
        return `<div class="r6-item selected">
          <label class="r6-field">Edit memory<input class="r6-input" id="r6MemEdit" type="text" value="${esc(entry.text)}" maxlength="500" aria-label="Edit memory text"></label>
          <div class="r6-item-actions"><button class="r6-btn sm" type="button" data-act="memory-save-edit" data-id="${esc(entry.id)}">${icon("check")} Save</button><button class="r6-btn ghost sm" type="button" data-act="memory-cancel-edit">Cancel</button></div>
        </div>`;
      }
      return `<div class="r6-item">
        <div class="r6-item-head"><span class="r6-item-title r6-break">${esc(entry.text)}</span><span class="r6-pill idle">${esc(group.label === "Other" ? entry.kind : group.label.replace(/s$/, ""))}</span></div>
        <div class="r6-item-actions">
          <button class="r6-btn ghost sm" type="button" data-act="memory-edit" data-id="${esc(entry.id)}">${icon("edit")} Edit</button>
          <button class="r6-btn danger ghost sm" type="button" data-act="memory-forget" data-id="${esc(entry.id)}">${icon("trash")} Forget</button>
        </div>
      </div>`;
    }).join("")}</div>
  </div>`).join("");

  panel.innerHTML = `<div class="r6-panel-inner">
    <div class="r6-card tint">
      <div class="r6-card-head">${icon("brain")}<h3>Long-term memory</h3><span class="r6-pill ${enabled ? "good" : "idle"}">${enabled ? "on" : "off"}</span></div>
      <p>Saved preferences, facts and project notes stay in this browser only. They are shown to a model as user-controlled facts. You can edit or forget any item, and a forgotten item never returns in later answers.</p>
      <label class="r6-check"><input type="checkbox" id="r6MemoryEnabled"${enabled ? " checked" : ""}> Use long-term memory in Refine AI 6</label>
      <div class="r6-stats">
        <div class="r6-stat"><b>${entryCount(stats, entries)}</b><span>memories</span></div>
        <div class="r6-stat"><b>${entryCount(stats, entries, "preference")}</b><span>preferences</span></div>
        <div class="r6-stat"><b>${entryCount(stats, entries, "fact")}</b><span>facts</span></div>
        <div class="r6-stat"><b>${entryCount(stats, entries, "project")}</b><span>projects</span></div>
      </div>
      ${S.memory.message ? `<div class="r6-note" role="status">${esc(S.memory.message)}</div>` : ""}
      <div class="r6-row-wrap">
        <button class="r6-btn ghost" type="button" data-act="memory-export">${icon("download")} Export JSON</button>
        <label class="r6-btn ghost" for="r6MemoryImport">${icon("upload")} Import JSON</label>
        <input id="r6MemoryImport" type="file" accept=".json,application/json" hidden>
        <button class="r6-btn ghost" type="button" data-act="memory-prune">${icon("eraser")} Remove duplicates</button>
        ${entries.length ? `<button class="r6-btn danger ghost" type="button" data-act="memory-forget-all">${icon("trash")} Forget all</button>` : ""}
      </div>
    </div>

    <form class="r6-card" data-form="memory-add">
      <div class="r6-card-head">${icon("plus")}<h3>Add a memory</h3></div>
      <div class="r6-row-wrap">
        <label class="r6-field" style="flex:0 1 150px">Kind<select class="r6-select" id="r6MemKind">${MEMORY_KINDS.map((kind) => `<option value="${kind.id}">${esc(kind.label.replace(/s$/, ""))}</option>`).join("")}</select></label>
        <label class="r6-field r6-grow">Text<input class="r6-input" id="r6MemText" type="text" maxlength="500" placeholder="For example: I prefer short answers with examples." autocomplete="off"></label>
      </div>
      <div><button class="r6-btn" type="submit">${icon("plus")} Add memory</button></div>
    </form>

    <div class="r6-card">
      <div class="r6-card-head">${icon("list")}<h3>Saved items</h3></div>
      ${rowsHtml || `<div class="r6-empty">No memories yet. Tell Refine AI “I prefer short answers” in chat, or add one above.</div>`}
    </div>
  </div>`;
}

function entryCount(stats, entries, kind) {
  if (stats && stats.byKind && kind) {
    const value = Number(stats.byKind[kind]);
    if (Number.isFinite(value)) return value;
  }
  if (kind) return entries.filter((entry) => entry.kind === kind).length;
  if (stats && Number.isFinite(Number(stats.total))) return Number(stats.total);
  return entries.length;
}

function doMemoryAdd() {
  const kindEl = $s("#r6MemKind", shell);
  const textEl = $s("#r6MemText", shell);
  const kind = kindEl ? kindEl.value : "fact";
  const text = String(textEl ? textEl.value : "").trim();
  if (!text) {
    S.memory.message = "Type something to remember first.";
    renderMemory();
    return;
  }
  try {
    const entry = memory.add({ kind, text });
    S.memory.message = entry ? `Saved: ${entry.text}` : "That item was too short or could not be saved.";
  } catch (error) {
    S.memory.message = `Could not save: ${errorMessage(error)}`;
  }
  renderMemory();
}

function actMemorySaveEdit(id) {
  const field = $s("#r6MemEdit", shell);
  const text = String(field ? field.value : "").trim();
  if (!text) {
    S.memory.message = "The memory text cannot be empty.";
    renderMemory();
    return;
  }
  try {
    const entry = memory.update(id, text);
    S.memory.message = entry ? "Memory updated." : "That memory was not found.";
    S.memory.editing = null;
  } catch (error) {
    S.memory.message = `Could not update: ${errorMessage(error)}`;
  }
  renderMemory();
}

async function actMemoryForget(id) {
  const entry = (memory.listMemories() || []).find((item) => item.id === id);
  if (!entry) return;
  const ok = await confirmDialog({ title: "Forget this memory?", body: `“${esc(truncate(entry.text, 120))}” will be removed from this device and never used in later answers.`, confirm: "Forget", danger: true });
  if (!ok) return;
  try {
    const removed = memory.forget(id);
    S.memory.message = removed ? "Memory forgotten." : "That memory was already gone.";
  } catch (error) {
    S.memory.message = `Could not forget: ${errorMessage(error)}`;
  }
  S.memory.editing = null;
  renderMemory();
  syncChatControls();
}

async function actMemoryForgetAll() {
  const ok = await confirmDialog({ title: "Forget all memories?", body: "Every saved preference, fact, project note and summary is removed from this device. Documents and chats stay.", confirm: "Forget everything", danger: true });
  if (!ok) return;
  try { memory.forgetAll(); S.memory.message = "All memories were forgotten."; } catch (error) { S.memory.message = `Could not clear: ${errorMessage(error)}`; }
  S.memory.editing = null;
  renderMemory();
  syncChatControls();
}

function actMemoryExport() {
  try {
    download("refine6-memory.json", memory.exportMemories(), "application/json");
    toast("Memory export saved", { kind: "good" });
  } catch (error) {
    toast(errorMessage(error, "Could not export memories."), { kind: "bad" });
  }
}

function actMemoryPrune() {
  try {
    const result = memory.pruneDuplicates();
    const removed = result && typeof result.removed === "number" ? result.removed : 0;
    S.memory.message = removed ? `Removed ${removed} duplicate memor${removed === 1 ? "y" : "ies"}.` : "No duplicate memories were found.";
  } catch (error) {
    S.memory.message = `Could not check duplicates: ${errorMessage(error)}`;
  }
  renderMemory();
}

async function importMemoryFile(file) {
  if (!file) return;
  let text = "";
  try {
    text = await file.text();
  } catch (error) {
    S.memory.message = `Could not read the file: ${errorMessage(error)}`;
    renderMemory();
    return;
  }
  const replace = await confirmDialog({
    title: "Import memories",
    body: "Choose **Replace** to clear the memories on this device first. Choose **Merge** to keep them and add the new items.",
    confirm: "Replace",
    cancel: "Merge",
    danger: true,
  });
  try {
    const result = memory.importMemories(text, { merge: !replace });
    const errors = Array.isArray(result.errors) ? result.errors : [];
    S.memory.message = `Imported ${result.imported || 0} memories. Skipped ${result.skipped || 0}.${errors.length ? ` ${errors.slice(0, 2).map(String).join(" ")}` : ""}`;
  } catch (error) {
    S.memory.message = `Import failed: ${errorMessage(error)}`;
  }
  S.memory.editing = null;
  renderMemory();
}

/* ------------------------------ train tab ------------------------------ */

const PACKAGE_NAMES = ["torch", "transformers", "peft", "datasets", "accelerate", "bitsandbytes"];

function stopTrainPolling() {
  if (S.train.poll) {
    clearInterval(S.train.poll);
    S.train.poll = null;
  }
}

function openTrain() {
  renderTrain();
  if (!S.train.probeLoaded) {
    refreshProbe();
  } else if (S.train.jobId && activeJob() && !S.train.poll) {
    startTrainPolling();
  }
}

async function refreshProbe(force = false) {
  if (S.train.probeStatus === "loading") return;
  S.train.probeLoaded = true;
  S.train.probeStatus = "loading";
  if (force) S.train.message = "";
  S.train.error = "";
  if (S.tab === "train") renderTrain();
  let probe = null;
  let hardware = null;
  try {
    probe = await training.probeTraining(invoke);
  } catch (error) {
    probe = { available: false, error: errorMessage(error, "The probe failed."), packages: {}, accelerator: {}, ready: false };
  }
  try {
    hardware = await getHardwareInfo({ invoke });
  } catch { hardware = null; }
  S.train.probe = probe || { available: false, ready: false, packages: {}, accelerator: {} };
  S.train.hardware = hardware;
  S.train.probeStatus = "done";
  if (force) S.train.message = "Probe result refreshed.";
  if (S.tab === "train") renderTrain();
  updateHeader();
}

function readTrainForm() {
  const form = S.train.form;
  const val = (id, fallback) => { const el = $s(id, shell); return el ? el.value : fallback; };
  form.baseModel = String(val("#r6TrainBase", form.baseModel) || "").trim();
  form.method = String(val("#r6TrainMethod", form.method) || "lora");
  form.epochs = Number(val("#r6TrainEpochs", form.epochs));
  form.loraRank = Number(val("#r6TrainRank", form.loraRank));
  form.learningRate = Number(val("#r6TrainLr", form.learningRate));
  form.maxSeqLen = Number(val("#r6TrainSeq", form.maxSeqLen));
  const dataset = $s("#r6Dataset", shell);
  if (dataset) S.train.datasetText = dataset.value;
}

function configFromForm() {
  const form = S.train.form;
  const rank = Number.isFinite(Number(form.loraRank)) ? Number(form.loraRank) : 8;
  return {
    method: form.method === "qlora" ? "qlora" : "lora",
    epochs: Number(form.epochs),
    learningRate: Number(form.learningRate),
    loraRank: rank,
    loraAlpha: rank * 2,
    loraDropout: 0.05,
    maxSeqLen: Number(form.maxSeqLen),
    batchSize: 1,
    gradAccum: 8,
    saveSteps: 50,
    evalSteps: 50,
    seed: 42,
  };
}

function validateTrain() {
  readTrainForm();
  const parsed = training.parseDataset(S.train.datasetText, "auto");
  const examples = Array.isArray(parsed.examples) ? parsed.examples : [];
  const inspected = training.inspectDataset(examples);
  const judged = training.filterQuality(examples, { minChars: 24, maxChars: 12000 });
  const kept = Array.isArray(judged.kept) ? judged.kept : [];
  const split = training.splitDataset(kept, { train: 0.8, val: 0.1, test: 0.1, seed: 42 });
  const exported = training.exportSplit(split);
  let config = null;
  let configError = "";
  try {
    config = training.buildTrainingConfig(configFromForm());
  } catch (error) {
    configError = errorMessage(error, "The training settings are not valid.");
  }
  let feasibility = null;
  try {
    feasibility = training.estimateTrainingFeasibility({ config, hardware: S.train.hardware, probe: S.train.probe });
  } catch { feasibility = null; }
  S.train.validation = {
    parsedErrors: Array.isArray(parsed.errors) ? parsed.errors : [],
    inspected,
    kept,
    dropped: Array.isArray(judged.dropped) ? judged.dropped : [],
    split,
    exported,
    config,
    configError,
    feasibility,
  };
  S.train.error = configError;
  S.train.message = kept.length ? `Dataset checked: ${exported.counts.train} train, ${exported.counts.val} validation, ${exported.counts.test} test examples.` : "No valid examples were found.";
  if (S.tab === "train") renderTrain();
}

function activeJob() {
  return S.train.job && ["queued", "running"].includes(S.train.job.state);
}

function trainJobHtml() {
  const job = S.train.job;
  if (!S.train.jobId) return `<div class="r6-empty">No training job yet. Validate the dataset, then press Start training.</div>`;
  if (!job) return `<div class="r6-note">Job <span class="r6-mono">${esc(S.train.jobId)}</span> is starting…</div>`;
  const state = String(job.state || "queued");
  const tone = state === "completed" ? "good" : state === "failed" ? "bad" : state === "cancelled" ? "warn" : "idle";
  const total = Number(job.totalSteps) || 0;
  const step = Number(job.step) || 0;
  const pct = total > 0 ? percent(step, total) : clampNumber(job.percent, 0, 100, 0);
  const logTail = Array.isArray(job.logTail) ? job.logTail : [];
  return `<div class="r6-stack">
    <div class="r6-row-wrap"><span class="r6-pill ${tone}">${esc(state)}</span><span class="r6-mono">${esc(S.train.jobId)}</span><span class="r6-hint">${esc(job.message || "")}</span></div>
    <div class="r6-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div>
    <div class="r6-stats">
      <div class="r6-stat"><b>${esc(String(step))}${total ? ` / ${esc(String(total))}` : ""}</b><span>steps</span></div>
      <div class="r6-stat"><b>${job.loss != null && Number.isFinite(Number(job.loss)) ? esc(Number(job.loss).toFixed(4)) : "—"}</b><span>train loss</span></div>
      <div class="r6-stat"><b>${job.evalLoss != null && Number.isFinite(Number(job.evalLoss)) ? esc(Number(job.evalLoss).toFixed(4)) : "—"}</b><span>eval loss</span></div>
      <div class="r6-stat"><b>${esc(String(pct))}%</b><span>progress</span></div>
    </div>
    ${logTail.length ? `<div class="r6-log" aria-label="Training log tail">${esc(logTail.join("\n"))}</div>` : `<div class="r6-tiny">The log tail appears here as the trainer writes output.</div>`}
  </div>`;
}

function paintTrainJob() {
  const box = $s("#r6TrainJob", shell);
  if (!box) return;
  box.innerHTML = trainJobHtml();
}

function startTrainPolling() {
  stopTrainPolling();
  const tick = async () => {
    if (!S.train.jobId) return;
    try {
      const status = await training.trainingStatus(invoke, S.train.jobId);
      S.train.pollErrors = 0;
      S.train.job = status || S.train.job;
      paintTrainJob();
      const state = S.train.job && S.train.job.state;
      if (["completed", "failed", "cancelled"].includes(state)) {
        stopTrainPolling();
        if (state === "completed" && S.train.registeredJob !== S.train.jobId) {
          try {
            training.registerAdapter({
              name: `${S.train.form.baseModel || "Base model"} · adapter ${S.train.jobId.slice(-4)}`,
              baseModel: S.train.form.baseModel || "unknown base model",
              path: S.train.job.outputDir || S.train.dir || "",
              metrics: {
                trainLoss: S.train.job.loss != null ? S.train.job.loss : null,
                evalLoss: S.train.job.evalLoss != null ? S.train.job.evalLoss : null,
                step: S.train.job.step != null ? S.train.job.step : null,
                totalSteps: S.train.job.totalSteps != null ? S.train.job.totalSteps : null,
              },
              config: (S.train.validation && S.train.validation.config) || null,
              notes: `Training job ${S.train.jobId}`,
            });
            S.train.registeredJob = S.train.jobId;
            S.train.message = "Training completed. The adapter is saved in the registry below as metadata.";
          } catch (error) {
            S.train.error = `Training finished, but the adapter could not be registered: ${errorMessage(error)}`;
          }
        }
        if (state === "failed") S.train.error = (S.train.job && S.train.job.message) || "Training failed. Read the log tail.";
        if (state === "cancelled") S.train.message = "Training was cancelled. The base model was never changed.";
        if (S.tab === "train") renderTrain();
        updateHeader();
      }
    } catch (error) {
      S.train.pollErrors = (S.train.pollErrors || 0) + 1;
      if (S.train.pollErrors >= 3) {
        stopTrainPolling();
        S.train.error = `Could not read the training status: ${errorMessage(error)}`;
        if (S.tab === "train") renderTrain();
      }
    }
  };
  S.train.poll = setInterval(tick, 1000);
  tick();
}

async function startTrain() {
  if (S.train.busy) return;
  validateTrain();
  const v = S.train.validation;
  const baseModel = String(S.train.form.baseModel || "").trim();
  if (!baseModel) {
    S.train.error = "Enter a base model name or path (for example meta-llama/Llama-3.2-1B-Instruct).";
    renderTrain();
    return;
  }
  if (!v || v.configError) {
    S.train.error = (v && v.configError) || "Fix the dataset and settings first.";
    renderTrain();
    return;
  }
  if (!v.split || !v.split.train || !v.split.train.length) {
    S.train.error = "The training split is empty. Add valid examples.";
    renderTrain();
    return;
  }
  if (S.train.probe && S.train.probe.ready === false) {
    S.train.error = "Training is not ready on this PC. Install the missing packages first.";
    renderTrain();
    return;
  }
  S.train.busy = true;
  S.train.error = "";
  S.train.message = "";
  renderTrain();
  try {
    const jobId = training.newJobId();
    const started = await training.startTraining({
      invokeFn: invoke,
      jobId,
      baseModel,
      config: v.config,
      dataset: v.kept,
      split: v.split,
    });
    S.train.jobId = (started && started.jobId) || jobId;
    S.train.dir = (started && started.dir) || "";
    S.train.job = { state: "queued", step: 0, totalSteps: 0, percent: 0, logTail: [], message: "Starting…" };
    S.train.registeredJob = "";
    S.train.message = "Training job started. Progress comes from the trainer status file.";
    startTrainPolling();
  } catch (error) {
    S.train.error = errorMessage(error, "Could not start training.");
  }
  S.train.busy = false;
  if (S.tab === "train") renderTrain();
  updateHeader();
}

async function stopTrain() {
  if (!S.train.jobId) return;
  try {
    await training.stopTraining(invoke, S.train.jobId);
    S.train.message = "Stop requested. The trainer stops at the next step and writes a cancelled status.";
  } catch (error) {
    S.train.error = errorMessage(error, "Could not stop the job.");
  }
  if (S.tab === "train") renderTrain();
}

function renderTrain() {
  const panel = panelFor("train");
  if (!panel) return;
  const t = S.train;
  const probe = t.probe;
  const loading = t.probeStatus === "loading";
  const ready = Boolean(probe && probe.ready);
  const v = t.validation;
  const form = t.form;
  const methods = Array.isArray(training.TRAINING_METHODS) && training.TRAINING_METHODS.length
    ? training.TRAINING_METHODS
    : [{ id: "lora", label: "LoRA" }, { id: "qlora", label: "QLoRA" }];
  let adapters = [];
  let active = null;
  try { adapters = training.listAdapters() || []; active = training.activeAdapter(); } catch { adapters = []; active = null; }
  const activeId = active && active.id ? active.id : "";
  const packages = probe && probe.packages ? probe.packages : {};
  const accelerator = probe && probe.accelerator ? probe.accelerator : {};
  const python = probe && probe.python ? probe.python : {};
  const jobActive = activeJob();
  const feasibility = v && v.config && probe
    ? (() => { try { return training.estimateTrainingFeasibility({ config: v.config, hardware: t.hardware, probe }); } catch { return v.feasibility; } })()
    : (v ? v.feasibility : null);
  const totalItems = Array.isArray(BENCH_SUITE) ? BENCH_SUITE.length : 0;

  const probeHtml = loading
    ? `<div class="r6-note">${icon("timer")} Checking Python and installed packages…</div>`
    : !probe
      ? `<div class="r6-empty">No probe result yet. Press Refresh probe.</div>`
      : `<div class="r6-kv"><span>Python</span><b>${python.available ? esc(`${python.command || "python"} · ${python.version || "version unknown"}`) : esc(probe.error || probe.message || "not found")}</b></div>
        <div class="r6-mini-list">${PACKAGE_NAMES.map((name) => `<span class="r6-chip" data-on="${packages[name] ? "true" : "false"}">${esc(name)}: ${esc(packageLabel(packages[name]))}</span>`).join("")}</div>
        <div class="r6-kv"><span>Accelerator</span><b>${esc(accelerator.note || (accelerator.cuda ? "CUDA available" : accelerator.mps ? "Apple MPS available" : "CPU only (not checked for GPU)"))}</b></div>
        ${ready
          ? `<div class="r6-ok">The Python environment is ready. LoRA works on CPU (slow); QLoRA needs a CUDA GPU.</div>`
          : `<div class="r6-warn">${esc(probe.message || "Training needs extra Python packages.")}${Array.isArray(probe.missing) && probe.missing.length ? ` Missing: ${esc(probe.missing.join(", "))}.` : ""}<br><span class="r6-mono">pip install torch transformers peft datasets accelerate bitsandbytes</span></div>`}`;

  const validationHtml = v ? `<div class="r6-stack">
      <div class="r6-stats">
        <div class="r6-stat"><b>${esc(String(v.inspected.total || 0))}</b><span>parsed</span></div>
        <div class="r6-stat"><b>${esc(String(v.kept.length))}</b><span>kept after filters</span></div>
        <div class="r6-stat"><b>${esc(`${v.exported.counts.train}/${v.exported.counts.val}/${v.exported.counts.test}`)}</b><span>train / val / test</span></div>
        <div class="r6-stat"><b>${esc(String((v.inspected.duplicates || 0) + v.dropped.length))}</b><span>dropped or duplicate</span></div>
      </div>
      ${v.parsedErrors.length ? `<div class="r6-warn"><b>Parse errors:</b> ${esc(v.parsedErrors.slice(0, 5).map((e) => `line ${e.line || "?"}: ${e.message || e}`).join(" · "))}${v.parsedErrors.length > 5 ? ` (+${v.parsedErrors.length - 5} more)` : ""}</div>` : ""}
      ${v.dropped.length ? `<div class="r6-note"><b>Filtered out:</b> ${esc(v.dropped.slice(0, 5).map((d) => `#${(d.index != null ? d.index : 0) + 1} ${d.reason || "low quality"}`).join(" · "))}${v.dropped.length > 5 ? ` (+${v.dropped.length - 5} more)` : ""}</div>` : ""}
      ${feasibility ? `<div class="r6-${feasibility.feasible ? "ok" : "warn"}"><b>Feasibility: ${esc(feasibility.level || (feasibility.feasible ? "ready" : "not ready"))}.</b> ${esc((feasibility.notes || []).join(" "))}${(feasibility.missing || []).length ? ` Missing: ${esc(feasibility.missing.join(", "))}.` : ""}</div>` : ""}
      ${v.configError ? `<div class="r6-error" role="alert">${esc(v.configError)}</div>` : ""}
    </div>` : `<div class="r6-empty">Press Validate and split to check the dataset, remove low-quality examples and make train/validation/test splits.</div>`;

  const adapterRows = adapters.length ? `<div class="r6-list">${adapters.map((adapter) => `<div class="r6-item${adapter.id === activeId ? " selected" : ""}">
      <div class="r6-item-head"><span class="r6-item-title r6-break">${esc(adapter.name)}</span>${adapter.id === activeId ? `<span class="r6-pill good">active (metadata)</span>` : ""}</div>
      <div class="r6-tiny">Base: ${esc(adapter.baseModel || "unknown")}${adapter.path ? ` · path: ${esc(truncate(adapter.path, 70))}` : ""}</div>
      ${adapter.metrics ? `<div class="r6-tiny">${esc(Object.entries(adapter.metrics).filter(([, val]) => val != null).map(([key, val]) => `${key}: ${typeof val === "number" ? Number(val).toFixed(4) : val}`).join(" · "))}</div>` : ""}
      <div class="r6-item-actions">
        ${adapter.id !== activeId ? `<button class="r6-btn ghost sm" type="button" data-act="adapter-activate" data-id="${esc(adapter.id)}">Mark active</button>` : `<button class="r6-btn ghost sm" type="button" data-act="adapter-rollback">${icon("undo")} Roll back</button>`}
        <button class="r6-btn danger ghost sm" type="button" data-act="adapter-remove" data-id="${esc(adapter.id)}">${icon("trash")} Remove</button>
      </div>
    </div>`).join("")}</div>` : `<div class="r6-empty">No adapters recorded yet. A completed job adds its adapter here.</div>`;

  panel.innerHTML = `<div class="r6-panel-inner">
    <div class="r6-card tint">
      <div class="r6-card-head">${icon("graduation")}<h3>Training environment</h3><span class="r6-pill ${loading ? "idle" : ready ? "good" : "warn"}">${loading ? "checking" : ready ? "ready" : "needs setup"}</span><button class="r6-btn ghost sm" type="button" data-act="train-probe"${loading ? " disabled" : ""}>${icon("refresh")} Refresh probe</button></div>
      <p>Fine-tuning adapts a base model with LoRA or QLoRA without changing the original weights. It needs Python with torch, transformers, peft and datasets installed outside this app. Nothing is installed automatically.</p>
      ${probeHtml}
    </div>

    <div class="r6-card">
      <div class="r6-card-head">${icon("file")}<h3>Dataset</h3><span class="r6-pill idle">${esc(String((t.datasetText || "").split(/\r?\n/).filter((line) => line.trim()).length))} lines</span><button class="r6-btn ghost sm" type="button" data-act="train-starter">${icon("wand")} Load starter</button></div>
      <p>Use chat JSONL: one <code>{"messages": [{"role": "user", "content": "…"}, {"role": "assistant", "content": "…"}]}</code> per line. Instruction JSON or JSONL also works. Do not train on private conversations without permission.</p>
      <label class="r6-field">Training data<textarea class="r6-textarea code" id="r6Dataset" rows="9" spellcheck="false" aria-label="Training dataset JSONL">${esc(t.datasetText || "")}</textarea></label>
      <div class="r6-row-wrap"><button class="r6-btn ghost" type="button" data-act="train-validate">${icon("check")} Validate and split</button></div>
      ${validationHtml}
    </div>

    <div class="r6-card">
      <div class="r6-card-head">${icon("sliders")}<h3>Adapter settings</h3><span class="r6-pill idle">base weights stay intact</span></div>
      <div class="r6-form-grid">
        <label class="r6-field">Base model<input class="r6-input" id="r6TrainBase" type="text" value="${esc(form.baseModel)}" placeholder="meta-llama/Llama-3.2-1B-Instruct or a local path" autocomplete="off" spellcheck="false"></label>
        <label class="r6-field">Method<select class="r6-select" id="r6TrainMethod">${methods.map((method) => `<option value="${esc(method.id)}"${method.id === form.method ? " selected" : ""}>${esc(method.label || method.id)}</option>`).join("")}</select></label>
        <label class="r6-field">Epochs<input class="r6-input" id="r6TrainEpochs" type="number" min="1" max="12" step="1" value="${esc(String(form.epochs))}"></label>
        <label class="r6-field">LoRA rank<input class="r6-input" id="r6TrainRank" type="number" min="4" max="128" step="4" value="${esc(String(form.loraRank))}"></label>
        <label class="r6-field">Learning rate<input class="r6-input" id="r6TrainLr" type="number" min="0.000001" max="0.01" step="0.00001" value="${esc(String(form.learningRate))}"></label>
        <label class="r6-field">Max sequence length<input class="r6-input" id="r6TrainSeq" type="number" min="128" max="4096" step="128" value="${esc(String(form.maxSeqLen))}"></label>
      </div>
      <div class="r6-row-wrap">
        <button class="r6-btn" type="button" data-act="train-start"${t.busy || jobActive || !ready ? " disabled" : ""}>${icon("play")} Start training</button>
        <button class="r6-btn danger ghost" type="button" data-act="train-stop"${jobActive ? "" : " hidden"}>${icon("stop")} Stop training</button>
        ${!ready && probe && !loading ? `<span class="r6-hint">Start is off until the probe reports torch, transformers, peft and datasets.</span>` : ""}
      </div>
      ${t.message ? `<div class="r6-note" role="status">${esc(t.message)}</div>` : ""}
      ${t.error ? `<div class="r6-error" role="alert">${esc(t.error)}</div>` : ""}
      <div id="r6TrainJob" aria-live="polite">${trainJobHtml()}</div>
    </div>

    <div class="r6-card">
      <div class="r6-card-head">${icon("package")}<h3>Adapters</h3><span class="r6-pill idle">${adapters.length}</span></div>
      <p>Adapters are stored separately from the base model. Marking one active only records your choice for chat labels. To serve it, merge it or load it in a compatible runtime such as vLLM or a PEFT-enabled server. Code Companion never pretends the adapter is running.</p>
      ${adapterRows}
    </div>
  </div>`;
}

function actAdapterActivate(id) {
  try {
    training.activateAdapter(id);
    S.train.message = "Adapter marked active (metadata only). The base model was not changed. Serve it through a compatible runtime to use it for chat.";
  } catch (error) {
    S.train.error = errorMessage(error, "Could not activate the adapter.");
  }
  renderTrain();
  updateHeader();
}

function actAdapterRollback() {
  try {
    training.rollbackAdapter();
    S.train.message = "Active adapter cleared. The base model was never changed.";
  } catch (error) {
    S.train.error = errorMessage(error, "Could not roll back.");
  }
  renderTrain();
  updateHeader();
}

async function actAdapterRemove(id) {
  const ok = await confirmDialog({ title: "Remove this adapter record?", body: "This removes the metadata entry on this device. The adapter files on disk stay where they are.", confirm: "Remove", danger: true });
  if (!ok) return;
  try { training.removeAdapter(id); } catch (error) { S.train.error = errorMessage(error, "Could not remove the adapter record."); }
  renderTrain();
  updateHeader();
}

/* ------------------------------ benchmarks tab ------------------------------ */

function openBench() {
  if (!S.bench.loaded) {
    S.bench.loaded = true;
    try { S.bench.runs = bench.listRuns() || []; } catch (error) { S.bench.error = `Could not read saved runs: ${errorMessage(error)}`; }
  }
  renderBench();
}

function runSummaryOf(run) {
  return run && run.summary && typeof run.summary === "object" ? run.summary : {};
}

function runAccuracy(run) {
  const summary = runSummaryOf(run);
  if (Number.isFinite(summary.accuracy)) return summary.accuracy;
  if (run && Number.isFinite(run.accuracy)) return run.accuracy;
  return null;
}

function categoryLabel(id) {
  const found = (Array.isArray(BENCH_CATEGORIES) ? BENCH_CATEGORIES : []).find((cat) => cat.id === id);
  return found ? found.label : String(id);
}

function whenText(ms) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value <= 0) return "";
  try {
    return new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch { return ""; }
}

function accuracyText(accuracy) {
  return Number.isFinite(accuracy) ? `${Math.round(accuracy * 100)}%` : "—";
}

function formatRate(value) {
  return Number.isFinite(value) && value > 0 ? `${value.toFixed(1)} tok/s` : "—";
}

function paintBenchProgress() {
  const box = $s("#r6BenchProgress", shell);
  if (!box) return;
  const p = S.bench.progress;
  if (!p) { box.innerHTML = ""; return; }
  const pct = percent(p.done, p.total);
  box.innerHTML = `<div class="r6-stack">
    <div class="r6-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div>
    <div class="r6-hint">${p.total ? `${esc(String(p.done))} / ${esc(String(p.total))} · ${esc(p.itemId || "")} · ${p.passed ? "pass" : "fail"}` : "Starting the benchmark…"}</div>
  </div>`;
}

function selectedBenchCategories() {
  const boxes = $$s("[data-bench-cat]", shell);
  if (!boxes.length) return BENCH_CATEGORIES.map((cat) => cat.id);
  return boxes.filter((box) => box.checked).map((box) => box.value);
}

async function runBench() {
  if (S.bench.busy) return;
  const cats = selectedBenchCategories();
  if (!cats.length) {
    S.bench.error = "Select at least one category.";
    renderBench();
    return;
  }
  const whoEl = $s("#r6BenchWho", shell);
  const who = (whoEl ? whoEl.value : S.bench.who) === "provider" ? "provider" : "native";
  S.bench.who = who;
  const useProvider = who === "provider";
  const provider = useProvider ? (providerReadyNow() ? getProvider() : null) : null;
  if (useProvider && !provider) {
    S.bench.error = "No external provider is configured. Add one in Models or pick the built-in engine.";
    renderBench();
    return;
  }
  const controller = new AbortController();
  S.bench.busy = true;
  S.bench.controller = controller;
  S.bench.error = "";
  S.bench.note = useProvider ? "" : "Loading the built-in model…";
  S.bench.comparison = null;
  S.bench.progress = { done: 0, total: 0 };
  renderBench();
  updateHeader();

  let nativeStatus = null;
  let nativeModelId = "";
  let nativeProv = null;
  if (!useProvider) {
    try {
      nativeStatus = await ensureNativeModel({
        preferredFile: S.settings.nativeModel,
        contextTokens: S.settings.contextTokens,
        idleTimeoutSec: S.settings.idleTimeoutSec,
        backend: S.settings.backend,
      });
      S.engine.status = nativeStatus;
      nativeModelId = String((nativeStatus.model && nativeStatus.model.file) || "").replace(/\.gguf$/i, "");
      nativeProv = createProvider({ kind: "native", endpoint: nativeStatus.endpoint, apiKey: nativeStatus.apiKey, model: nativeModelId, contextTokens: S.settings.contextTokens });
      S.bench.note = "";
    } catch (error) {
      S.bench.busy = false;
      S.bench.controller = null;
      S.bench.note = "";
      S.bench.error = errorMessage(error, "The built-in engine is not ready.");
      updateHeader();
      renderBench();
      return;
    }
  }

  const fixedModel = String(S.settings.provider.model || "").trim();
  const modelLabel = useProvider
    ? (S.settings.mode === "auto" && !fixedModel ? "Auto route" : (fixedModel || provider.model || "connected model"))
    : `${(nativeStatus.model && nativeStatus.model.name) || nativeModelId || "Built-in model"} · llama.cpp`;

  const ask = async ({ prompt, item }) => {
    const startedAt = (typeof performance !== "undefined" ? performance.now() : Date.now());
    let firstTokenMs = null;
    const toolCtx = buildToolCtx({ signal: controller.signal });
    const itemTools = benchToolsFor(item);
    toolCtx.enabledTools = itemTools;
    toolCtx.permissions = { network: false, code: false };
    toolCtx.timeoutMs = 15000;
    if (!useProvider) {
      await engineTouch(true).catch(() => {});
      try {
        const result = await runAgent({
          prompt,
          history: [],
          system: benchSystemFor(item),
          provider: nativeProv,
          model: nativeModelId,
          tools: itemTools.length ? itemTools : null,
          ctx: toolCtx,
          signal: controller.signal,
          temperature: 0.2,
          maxTokens: benchMaxTokens(item),
          // Same policy as the command-line harness: thinking for reasoning and
          // hard maths word problems, so the Bench tab and the report match.
          thinking: benchThinking(item),
          onEvent: (ev) => {
            if (ev && ev.type === "token" && firstTokenMs == null) {
              firstTokenMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - startedAt;
            }
          },
        });
        return {
          text: String((result && result.text) || ""),
          usage: (result && result.usage) || null,
          firstTokenMs,
          latencyMs: result && result.latencyMs,
        };
      } finally {
        await engineTouch(false).catch(() => {});
      }
    }
    const picked = pickChatModel(prompt, { hasDocuments: false });
    if (!picked.id) throw new Error("Auto routing needs a model. Open Models and press Discover models, or switch to Manual and type a model.");
    const result = await runAgent({
      prompt,
      history: [],
      system: benchSystemFor(item),
      provider,
      model: picked.id,
      tools: itemTools.length ? itemTools : null,
      ctx: toolCtx,
      signal: controller.signal,
      temperature: 0.2,
      maxTokens: benchMaxTokens(item),
      thinking: benchThinking(item),
      onEvent: (ev) => {
        if (ev && ev.type === "token" && firstTokenMs == null) {
          firstTokenMs = (typeof performance !== "undefined" ? performance.now() : Date.now()) - startedAt;
        }
      },
    });
    return {
      text: String((result && result.text) || ""),
      usage: (result && result.usage) || null,
      firstTokenMs,
      latencyMs: result && result.latencyMs,
    };
  };

  try {
    const items = (Array.isArray(BENCH_SUITE) ? BENCH_SUITE : []).filter((item) => cats.includes(item.category));
    if (!items.length) throw new Error("No benchmark items match the selected categories.");
    const run = await bench.runBenchmark({
      ask,
      items,
      categories: cats,
      signal: controller.signal,
      model: modelLabel,
      provider: useProvider ? (S.settings.provider.kind || "provider") : "built-in-llama-cpp",
      config: { temperature: 0.2, tools: BENCH_TOOLS, toolPolicy: "auto", benchVersion: BENCH_VERSION },
      runPython: async (code) => {
        const result = await runner.run({ code: String(code || ""), timeout: 15000 });
        return { stdout: result.stdout || "", stderr: result.stderr || "", error: result.error || "" };
      },
      onProgress: ({ done, total, item, result }) => {
        S.bench.progress = { done, total, itemId: item ? item.id : "", passed: Boolean(result && result.passed) };
        paintBenchProgress();
      },
    });
    S.bench.lastRun = run;
    S.bench.viewId = (run && run.id) || "";
    try {
      const saved = bench.listRuns() || [];
      if (!saved.some((entry) => entry.id === run.id)) bench.saveRun(run);
      S.bench.runs = bench.listRuns() || [];
    } catch (error) {
      S.bench.note = "The run finished, but it could not be saved: " + errorMessage(error);
    }
    if (!S.bench.error && !S.bench.note) S.bench.note = "Run saved on this device.";
  } catch (error) {
    if (error && (error.code === "cancelled" || error.name === "AbortError")) {
      S.bench.note = "Benchmark stopped by you. The partial run was not saved.";
    } else {
      S.bench.error = errorMessage(error, "The benchmark failed.");
    }
  } finally {
    S.bench.busy = false;
    S.bench.controller = null;
    if (!useProvider) refreshEngineStatus().catch(() => {});
    updateHeader();
    if (S.tab === "bench") renderBench();
  }
}


function currentBenchRun() {
  if (S.bench.viewId) {
    try {
      const loaded = bench.getRun(S.bench.viewId);
      if (loaded) return loaded;
    } catch { /* fall back to the last run in memory */ }
  }
  return S.bench.lastRun;
}

function renderBench() {
  const panel = panelFor("bench");
  if (!panel) return;
  const suite = Array.isArray(BENCH_SUITE) ? BENCH_SUITE : [];
  const counts = countBy(suite, (item) => item.category);
  const difficulty = countBy(suite, (item) => item.difficulty);
  const ready = providerReadyNow();
  const who = S.bench.who === "provider" && ready ? "provider" : "native";
  const runs = Array.isArray(S.bench.runs) ? S.bench.runs : [];
  const shown = currentBenchRun();
  const progress = S.bench.progress;
  const summary = runSummaryOf(shown);
  const byCat = summary.byCategory && typeof summary.byCategory === "object" ? summary.byCategory : {};
  const items = shown && Array.isArray(shown.items) ? shown.items : [];
  const catIds = (Array.isArray(BENCH_CATEGORIES) ? BENCH_CATEGORIES : []).map((cat) => cat.id).filter((id) => byCat[id]);
  const suiteById = new Map(suite.map((item) => [item.id, item]));
  const failures = items.filter((row) => !row.passed && !(suiteById.get(row.id) && suiteById.get(row.id).check && suiteById.get(row.id).check.type === "manual"));
  const comparison = S.bench.comparison;
  const compareA = S.bench.compareA || (runs[0] ? runs[0].id : "");
  const compareB = S.bench.compareB || (runs[1] ? runs[1].id : "");

  const options = runs.map((run) => {
    const when = whenText(run.startedAt || run.finishedAt);
    return `<option value="${esc(run.id)}">${esc(truncate(`${run.model || "model"} · ${accuracyText(runAccuracy(run))}${when ? ` · ${when}` : ""}`, 70))}</option>`;
  }).join("");

  const summaryCards = shown ? `<div class="r6-stats">
    <div class="r6-stat"><b>${esc(accuracyText(runAccuracy(shown)))}</b><span>accuracy</span></div>
    <div class="r6-stat"><b>${esc(`${Number(summary.passed) || 0}/${Number(summary.total) || items.length}`)}</b><span>passed</span></div>
    <div class="r6-stat"><b>${esc(String(Number(summary.skipped) || 0))}</b><span>skipped</span></div>
    <div class="r6-stat"><b>${esc(summary.latency && Number.isFinite(summary.latency.avgMs) ? formatMs(summary.latency.avgMs) : "—")}</b><span>average latency</span></div>
    <div class="r6-stat"><b>${esc(formatRate(summary.tokensPerSecondAvg))}</b><span>throughput</span></div>
  </div>` : "";

  const categoryTable = catIds.length ? `<div class="r6-scroll-x"><table class="r6-table">
    <thead><tr><th>Category</th><th class="num">Passed</th><th class="num">Skipped</th><th class="num">Accuracy</th></tr></thead>
    <tbody>${catIds.map((id) => {
      const row = byCat[id] || {};
      return `<tr><td>${esc(categoryLabel(id))}</td><td class="num">${esc(`${Number(row.passed) || 0}/${Number(row.total) || 0}`)}</td><td class="num">${esc(String(Number(row.skipped) || 0))}</td><td class="num">${esc(accuracyText(row.accuracy))}</td></tr>`;
    }).join("")}</tbody>
  </table></div>` : "";

  const failureList = failures.length ? `<div class="r6-stack">
    <div class="r6-subhead">Failures and skipped items · ${failures.length}</div>
    ${failures.slice(0, 12).map((row) => {
      const item = suiteById.get(row.id);
      return `<div class="r6-item">
        <div class="r6-item-head"><span class="r6-item-title">${esc(row.id)}</span><span class="r6-pill ${row.skipped ? "idle" : "bad"}">${row.skipped ? "skipped" : "failed"}</span><span class="r6-tiny">${esc(categoryLabel(row.category))}</span></div>
        ${item ? `<div class="r6-tiny">Prompt: ${esc(truncate(item.prompt, 160))}</div>` : ""}
        <div class="r6-muted">Answer: ${esc(truncate(row.answerPreview || "(empty)", 220))}</div>
        <div class="r6-tiny">${esc(row.reason || "")}</div>
      </div>`;
    }).join("")}
    ${failures.length > 12 ? `<div class="r6-tiny">Showing the first 12 of ${failures.length}. Export the run to see every item.</div>` : ""}
  </div>` : (shown ? `<div class="r6-ok">No failed or skipped items in this run.</div>` : "");

  const comparisonHtml = comparison ? `<div class="r6-card">
    <div class="r6-card-head">${icon("chart")}<h3>Run comparison</h3><button class="r6-btn ghost sm" type="button" data-act="bench-compare">${icon("refresh")} Update</button></div>
    <div class="r6-stats">
      <div class="r6-stat"><b>${esc(comparison.accuracyDelta != null ? `${comparison.accuracyDelta >= 0 ? "+" : ""}${Math.round(Number(comparison.accuracyDelta) * 100)}%` : "—")}</b><span>accuracy change</span></div>
      <div class="r6-stat"><b>${esc(Number.isFinite(comparison.latencyDeltaMs) ? `${comparison.latencyDeltaMs >= 0 ? "+" : ""}${formatMs(Math.abs(comparison.latencyDeltaMs))}` : "—")}</b><span>latency change</span></div>
      <div class="r6-stat"><b>${esc(String((comparison.improvements || []).length))}</b><span>improved categories</span></div>
      <div class="r6-stat"><b>${esc(String((comparison.regressions || []).length))}</b><span>regressions</span></div>
    </div>
    <div class="r6-scroll-x"><table class="r6-table">
      <thead><tr><th>Category</th><th class="num">Base</th><th class="num">Next</th><th class="num">Change</th></tr></thead>
      <tbody>${(comparison.byCategory || []).map((row) => {
        const delta = Number(row.delta) || 0;
        return `<tr><td>${esc(categoryLabel(row.category))}</td><td class="num">${esc(accuracyText(row.baseAccuracy))}</td><td class="num">${esc(accuracyText(row.nextAccuracy))}</td><td class="num r6-delta ${delta > 0 ? "good" : delta < 0 ? "bad" : ""}">${delta === 0 ? "0%" : `${delta > 0 ? "+" : ""}${Math.round(delta * 100)}%`}</td></tr>`;
      }).join("")}</tbody>
    </table></div>
    ${(comparison.regressions || []).length ? `<div class="r6-warn"><b>Regressions:</b> ${esc(comparison.regressions.map(categoryLabel).join(", "))}</div>` : ""}
    ${(comparison.improvements || []).length ? `<div class="r6-ok"><b>Improvements:</b> ${esc(comparison.improvements.map(categoryLabel).join(", "))}</div>` : ""}
  </div>` : "";

  panel.innerHTML = `<div class="r6-panel-inner">
    <div class="r6-card tint">
      <div class="r6-card-head">${icon("chart")}<h3>Refine AI benchmark suite</h3><span class="r6-pill idle">${esc(BENCH_VERSION)}</span><span class="r6-pill">${esc(String(suite.length))} items</span></div>
      <p>Every score comes from a real run against the engine or model you pick. Checks are deterministic: exact answers, numbers, patterns, JSON shape and real Python assertions. Skipped checks are excluded from accuracy, never counted as passes. Tools are offered per item only when the question asks for one or clearly needs it, and every item gets at least 300 answer tokens.</p>
      <div class="r6-mini-list">${(Array.isArray(BENCH_CATEGORIES) ? BENCH_CATEGORIES : []).map((cat) => `<span class="r6-chip">${esc(cat.label || cat.id)}: ${esc(String(counts[cat.id] || 0))}</span>`).join("")}</div>
      <div class="r6-tiny">Difficulty mix: ${esc(Object.entries(difficulty).map(([key, value]) => `${key} ${value}`).join(" · "))}</div>
    </div>

    <div class="r6-card">
      <div class="r6-card-head">${icon("play")}<h3>Run a benchmark</h3></div>
      <div class="r6-form-grid">
        <label class="r6-field">Answering engine<select class="r6-select" id="r6BenchWho"${S.bench.busy ? " disabled" : ""}>
          <option value="native"${who === "native" ? " selected" : ""}>${esc(S.engine.status ? runtimeLabel(S.engine.status) : "Built-in engine (local)")}</option>
          ${ready ? `<option value="provider"${who === "provider" ? " selected" : ""}>${esc(`${S.settings.provider.model} · ${kindLabel(S.settings.provider.kind)}`)}</option>` : ""}
        </select></label>
      </div>
      <div class="r6-row-wrap" role="group" aria-label="Benchmark categories">
        ${(Array.isArray(BENCH_CATEGORIES) ? BENCH_CATEGORIES : []).map((cat) => `<label class="r6-check"><input type="checkbox" data-bench-cat value="${esc(cat.id)}"${S.bench.selectedCats.has(cat.id) ? " checked" : ""}${S.bench.busy ? " disabled" : ""}> ${esc(cat.label || cat.id)}</label>`).join("")}
      </div>
      <div class="r6-row-wrap">
        <button class="r6-btn" type="button" data-act="bench-run"${S.bench.busy ? " disabled" : ""}>${icon("play")} Run benchmark</button>
        <button class="r6-btn danger ghost" type="button" data-act="bench-stop"${S.bench.busy ? "" : " hidden"}>${icon("stop")} Stop</button>
        <span class="r6-hint">Programming checks start the bundled Python engine when needed. A run can take a few minutes on a local model.</span>
      </div>
      <div id="r6BenchProgress" aria-live="polite">${progress ? `<div class="r6-stack"><div class="r6-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent(progress.done, progress.total)}"><i style="width:${percent(progress.done, progress.total)}%"></i></div><div class="r6-hint">${progress.total ? `${esc(String(progress.done))} / ${esc(String(progress.total))} · ${esc(progress.itemId || "")} · ${progress.passed ? "pass" : "fail"}` : "Starting the benchmark…"}</div></div>` : ""}</div>
      ${S.bench.note ? `<div class="r6-note" role="status">${esc(S.bench.note)}</div>` : ""}
      ${S.bench.error ? `<div class="r6-error" role="alert">${esc(S.bench.error)}</div>` : ""}
    </div>

    <div class="r6-card">
      <div class="r6-card-head">${icon("target")}<h3>Results${shown && shown.model ? ` · ${esc(shown.model)}` : ""}</h3>${shown ? `<span class="r6-pill idle">${esc(whenText(shown.finishedAt || shown.startedAt))}</span>` : ""}</div>
      ${shown ? `${summaryCards}${categoryTable}${failureList}
        <div class="r6-row-wrap">
          <button class="r6-btn ghost sm" type="button" data-act="bench-export">${icon("download")} Export run JSON</button>
          <button class="r6-btn ghost sm" type="button" data-act="bench-report">${icon("file")} Download report</button>
        </div>` : `<div class="r6-empty">No run yet. Pick categories and press Run benchmark. Results are saved on this device for comparison.</div>`}
    </div>

    ${runs.length >= 2 ? `<div class="r6-card">
      <div class="r6-card-head">${icon("layers")}<h3>Compare saved runs</h3></div>
      <div class="r6-form-grid">
        <label class="r6-field">Base run<select class="r6-select" id="r6BenchA">${runs.map((run) => `<option value="${esc(run.id)}"${run.id === compareA ? " selected" : ""}>${esc(truncate(`${run.model || "model"} · ${accuracyText(runAccuracy(run))}`, 60))}</option>`).join("")}</select></label>
        <label class="r6-field">Next run<select class="r6-select" id="r6BenchB">${runs.map((run) => `<option value="${esc(run.id)}"${run.id === compareB ? " selected" : ""}>${esc(truncate(`${run.model || "model"} · ${accuracyText(runAccuracy(run))}`, 60))}</option>`).join("")}</select></label>
      </div>
      <div><button class="r6-btn ghost" type="button" data-act="bench-compare">${icon("chart")} Compare</button></div>
      ${comparison ? "" : `<div class="r6-tiny">Only runs with the same suite version can be compared. Different hardware and models can still be compared for quality, but latency only makes sense on the same machine.</div>`}
    </div>${comparisonHtml}` : (comparison ? comparisonHtml : "")}

    <div class="r6-card">
      <div class="r6-card-head">${icon("clock")}<h3>Saved runs</h3><span class="r6-pill idle">${runs.length}</span>${runs.length ? `<button class="r6-btn danger ghost sm" type="button" data-act="bench-clear">${icon("trash")} Clear</button>` : ""}</div>
      ${runs.length ? `<div class="r6-list">${runs.map((run) => {
        const when = whenText(run.startedAt || run.finishedAt);
        return `<div class="r6-item${run.id === S.bench.viewId ? " selected" : ""}">
          <div class="r6-item-head"><span class="r6-item-title r6-break">${esc(run.model || run.provider || "run")}</span><span class="r6-pill ${run.version === BENCH_VERSION ? "idle" : "warn"}">${esc(accuracyText(runAccuracy(run)))}</span><span class="r6-tiny">${esc(when)}${run.version ? ` · ${esc(run.version)}` : ""}</span></div>
          <div class="r6-item-actions">
            <button class="r6-btn ghost sm" type="button" data-act="bench-view" data-id="${esc(run.id)}">${icon("eye")} View</button>
            <button class="r6-btn danger ghost sm" type="button" data-act="bench-remove" data-id="${esc(run.id)}">${icon("trash")} Remove</button>
          </div>
        </div>`;
      }).join("")}</div>` : `<div class="r6-empty">No saved runs yet.</div>`}
    </div>
  </div>`;
}

function actBenchView(id) {
  if (!id) return;
  S.bench.viewId = id;
  S.bench.error = "";
  renderBench();
}

function compareBench() {
  const a = (($s("#r6BenchA", shell) || {}).value || S.bench.compareA || "");
  const b = (($s("#r6BenchB", shell) || {}).value || S.bench.compareB || "");
  S.bench.compareA = a;
  S.bench.compareB = b;
  S.bench.error = "";
  if (!a || !b) { S.bench.error = "Pick two saved runs to compare."; renderBench(); return; }
  if (a === b) { S.bench.error = "Pick two different runs to compare."; renderBench(); return; }
  try {
    const base = bench.getRun(a);
    const next = bench.getRun(b);
    if (!base || !next) throw new Error("One of the runs is no longer saved.");
    S.bench.comparison = bench.compareRuns(base, next);
    S.bench.note = "Compared the two saved runs.";
  } catch (error) {
    S.bench.comparison = null;
    S.bench.error = errorMessage(error, "The runs could not be compared.");
  }
  renderBench();
}

function actBenchExport() {
  const run = currentBenchRun();
  if (!run) { S.bench.error = "There is no run to export."; renderBench(); return; }
  try {
    download(`refine-benchmark-${String(run.id || "run").slice(0, 12)}.json`, JSON.stringify(run, null, 2), "application/json");
    S.bench.note = "Exported the run JSON.";
  } catch (error) {
    S.bench.error = errorMessage(error, "Could not export the run.");
  }
  renderBench();
}

function actBenchReport() {
  const run = currentBenchRun();
  if (!run) { S.bench.error = "There is no run to report."; renderBench(); return; }
  try {
    download(`refine-benchmark-report-${String(run.id || "run").slice(0, 12)}.txt`, bench.buildReport(run), "text/plain");
    S.bench.note = "Downloaded the text report.";
  } catch (error) {
    S.bench.error = errorMessage(error, "Could not build the report.");
  }
  renderBench();
}

async function actBenchRemove(id) {
  if (!id) return;
  const ok = await confirmDialog({
    title: "Remove this saved run?",
    body: "The benchmark result is deleted from this device. Other runs stay.",
    confirm: "Remove",
    danger: true,
  });
  if (!ok) return;
  try {
    bench.removeRun(id);
    S.bench.runs = bench.listRuns() || [];
    if (S.bench.viewId === id) S.bench.viewId = S.bench.runs[0] ? S.bench.runs[0].id : "";
    if (S.bench.lastRun && S.bench.lastRun.id === id) S.bench.lastRun = null;
    S.bench.comparison = null;
    S.bench.note = "Saved run removed.";
  } catch (error) {
    S.bench.error = errorMessage(error, "Could not remove the run.");
  }
  if (S.tab === "bench") renderBench();
}

async function actBenchClear() {
  const ok = await confirmDialog({
    title: "Clear all saved runs?",
    body: "Every saved benchmark run on this device is deleted. This cannot be undone.",
    confirm: "Clear runs",
    danger: true,
  });
  if (!ok) return;
  try {
    bench.clearRuns();
    S.bench.runs = [];
    S.bench.lastRun = null;
    S.bench.viewId = "";
    S.bench.comparison = null;
    S.bench.note = "Saved runs cleared.";
  } catch (error) {
    S.bench.error = errorMessage(error, "Could not clear saved runs.");
  }
  if (S.tab === "bench") renderBench();
}
