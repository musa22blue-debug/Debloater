// Refine AI — a study copilot that works locally first and can connect to any
// OpenAI-compatible model when the learner supplies an endpoint and key.
import { s, nextLesson, todaySessions, isDone, currentStreak, setPlaygroundCode, setPlaygroundInput } from "./state.js";
import { LESSONS, MODULE_BY_ID } from "./data/lessons/index.js";
import { GODOT_LESSONS } from "./data/godot.js";
import { HOMEWORK } from "./data/homework.js";
import { ALL_LESSON_BY_ID } from "./data/tracks.js";
import { LOCAL_MODEL, buildLocalModel, improveIntent, loadOfflineWords, localModelAnswer, metaConversationAnswer, pageAnswer, repeatIntent, correctionIntent, repairIntent, runLocalModelCases, runLocalModelCheck } from "./refine-local.js";
import { clarifyScriptAsk, classifyCodeIntent, codeAnswer, generateCode, scriptAnswer, scriptBuildRequest } from "./refine-code.js";
import {
  estimateTokens, analyzeCode, searchLibrary, condenseHistory, contextBudget, answerBudget, clipText, buildChatRequest,
  shouldAnswerLocally, emptyUsage, readUsage, addUsage, formatCost, answerCacheKey, tidyAnswer, ANSWER_CACHE_TTL, pickCachedAnswer,
  safetyReply, scriptTemplate, safeMath, daysUntil, isDefinitionQuestion, lookupTerm,
  isFollowUpQuestion, isLocalEndpoint, localServerKind, routeRefineRequest,
} from "./refine-core.js";
import { copyText, esc, highlight, icon, md, swapIn, toast, trap } from "./util.js";
import { tone } from "./sound.js";
import { canLookUpOnline, lookupWebFact } from "./web-facts.js";
import {
  memoryAnswer, memoryStatementAnswer, rememberFromTurn, memoryPromptBlock, allMemories, forgetMemory as forgetLongMemory,
  clearLongMemory, summarizeConversation,
} from "./refine-memory.js";
import { classifyComplexity, selfCheck } from "./refine-reasoning.js";
import { engineStatus, pickNativeModel } from "./refine6/local-engine.js";
import { ensureNativeModel, nativeChat } from "./refine6/native-service.js";
import { buildSystemPrompt } from "./refine6/prompt.js";
import { isIdentityQuestion, isConfusionFollowUp, identityAnswer, identityPromptBlock, runtimeLabel } from "./refine6/identity.js";
import { classifyConversation } from "./refine6/conversation.js";
import { readImageFile } from "./refine6/attachments.js";
import { getTutorContext, subscribeTutorContext } from "./learning/tutor-context.js";
import {
  TUTOR_LEVELS, normalizeTutorLevel, trimTutorContext, tutorContextBlock, quickTutorActions, buildTutorRequest, buildTutorSystemPrompt, buildLocalTutorResponse,
  isGodotContext, answerGodotQuestion, answerGodotError, extractGodotErrorText, looksLikeGodotError,
} from "./learning/tutor-prompts.js";

const STORE_KEY = "python-studio.refine.v1";
const CHAT_KEY = "python-studio.refine.chat.v1";
const MEMORY_KEY = "python-studio.refine.memory.v1";
const TUTOR_KEY = "code-companion.tutor.v1";
const TAB_KEY = "python-studio.refine.tab.v1";
const ANSWER_CACHE_KEY = "python-studio.refine.cache.v1";
const CACHE_TTL = ANSWER_CACHE_TTL;
const CACHE_MAX = 16;
const TRACKS = ["python", "godot"];
const TRACK_LABEL = { python: "Python", godot: "Godot" };
const SYSTEM_PROMPT = `You are Refine AI, a brief study copilot for Python 3, Godot 4, GDScript and this course.
Answer first. Do not repeat the question. One small example. Fence code with a language tag. Use British spelling.
For wrong code, give the cause, the smallest fix first, then one corrected example. Ask one short question only if needed.
If the user gives multiple-choice options, reply with the correct letter and option first, then one short reason. If the user says "say that again", repeat your previous answer. If the user says you answered the wrong question, restate what they asked and answer that.
If the message asks two things, answer both in order with a short heading for each. Link site matches as #/ paths. Read only what matters in an image.
Refuse harm, illegal acts, weapons, hacking, sexual content, private data and medical, legal or financial advice in one sentence, then offer a safe study step.
Never claim you ran code or browsed the web.`;

// Presets fill an endpoint. Common model ids are only a starting point; the
// server's own /models list is the current one.
function endpointAllowed(value) {
  const raw = String(value || "").trim();
  if (!raw) return true;
  try {
    const url = new URL(raw);
    if (url.protocol === "https:") return true;
    // The page CSP allows http:// only on localhost and 127.0.0.1. Keep saved
    // endpoints inside that same rule so a saved server is never blocked.
    return url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
  } catch {
    return false;
  }
}

const PROVIDERS = [
  { id: "openai", label: "OpenAI", endpoint: "https://api.openai.com/v1", model: "gpt-4.1-mini" },
  { id: "openrouter", label: "OpenRouter", endpoint: "https://openrouter.ai/api/v1", model: "openai/gpt-4.1-mini" },
  { id: "groq", label: "Groq", endpoint: "https://api.groq.com/openai/v1", model: "" },
  { id: "baseten", label: "Baseten", endpoint: "https://inference.baseten.co/v1", model: "" },
  { id: "llamacpp", label: "llama.cpp server (this computer)", endpoint: "http://localhost:8080/v1", model: "", local: true },
  { id: "lmstudio", label: "LM Studio (this computer)", endpoint: "http://localhost:1234/v1", model: "", local: true },
  { id: "custom", label: "Other compatible API", endpoint: "", model: "" },
];

const SKILLS = [
  { id: "explain", label: "Explain", desc: "The current lesson, in plain words", icon: "book", prompt: "Explain this lesson in simple words, then give me one thing to try." },
  { id: "review", label: "Review code", desc: "Find the most likely bug first", icon: "bug", prompt: "Review my code and find the most likely bug first. Give the smallest useful fix." },
  { id: "script", label: "Write a script", desc: "Small, runnable Python or GDScript", icon: "terminal", prompt: "Write a small Python script for me. Ask one question if you need to know what it should do." },
  { id: "search", label: "Search this site", desc: "Find lessons, homework and terms", icon: "globe", prompt: "Search this site for " },
  { id: "quiz", label: "Quiz me", desc: "A quick check on this lesson", icon: "target", prompt: "Quiz me on this lesson." },
  { id: "project", label: "Mini project", desc: "One small build you can finish today", icon: "rocket", prompt: "Give me one small project idea I can finish in 20 minutes, with three steps." },
  { id: "plan", label: "Plan my week", desc: "A realistic next three sessions", icon: "calendar", prompt: "Plan my week. Keep it realistic and use my timetable." },
  { id: "notes", label: "Note helper", desc: "Turn the idea into one sentence", icon: "note", prompt: "Help me write one clear sentence for my notes about this lesson." },
  { id: "summarise", label: "Summarise page", desc: "The page, the goal and the next step", icon: "file", prompt: "Summarise this page in three short bullets and tell me the next step." },
];

let config = loadConfig();
let panel = null;
let scrim = null;
let thread = null;
let input = null;
let settingsPanel = null;
let attachment = null;
let pendingQuiz = null;
let lastScript = null;
let lastTopic = null;
let lastFocus = null;
let messages = [];
let activeTrack = readStore(TAB_KEY, "python") === "godot" ? "godot" : "python";
let memory = loadMemory(activeTrack);
let answerCache = loadAnswerCache();
let sessionSpend = emptyUsage();
let busy = false;
let listening = false;
let untrap = null;
let sessionId = newSessionId();
let codeBlocks = [];
let localModel = null;
let regenerateNonce = 0;
let tutorLevel = "standard";
let requestAbort = null;
let stopRequested = false;

function newSessionId() {
  try {
    if (globalThis.crypto?.randomUUID) return `refine-${globalThis.crypto.randomUUID()}`;
  } catch (err) { /* older browser */ }
  return `refine-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// A generated script is only a follow-up inside the page where it was made.
window.addEventListener("hashchange", () => {
  lastScript = null;
  lastTopic = null;
  pendingQuiz = null;
});

// The lesson view updates the tutor context while the panel may already be
// open (section scroll, quiz answer, practice run), so keep the UI in step.
subscribeTutorContext(() => {
  if (!panel) return;
  renderContext();
  renderTutorBar();
});

function loadConfig() {
  // Older saves may hold a saver flag. The usage fixer is always on now, so it
  // is ignored and dropped on the next save.
  const fallback = { endpoint: "", model: "", key: "", thinking: false, web: true, localFirst: true, autoRoute: true };
  try {
    const parsed = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
    const rawEndpoint = typeof parsed.endpoint === "string" ? parsed.endpoint.slice(0, 300) : "";
    // A plain http:// endpoint is only allowed on this computer. Anywhere else
    // it would send the API key in clear text, so drop it.
    const endpoint = /^http:\/\//i.test(rawEndpoint) && !isLocalEndpoint(rawEndpoint) ? "" : rawEndpoint;
    return {
      endpoint,
      model: typeof parsed.model === "string" ? parsed.model.slice(0, 120) : "",
      key: typeof parsed.key === "string" ? parsed.key.slice(0, 300) : "",
      thinking: parsed.thinking === true,
      // On by default: a general subject the course cannot match gets a
      // labelled Wikipedia or dictionary answer. The learner can turn it off.
      web: parsed.web !== false,
      // On by default: simple course questions stay on this device even when
      // a cloud model is connected, so they cost no API tokens.
      localFirst: parsed.localFirst !== false,
      // On by default for local servers: easy questions stay on Refine Local 6
      // and only harder ones go to your connected model (llama.cpp, LM Studio or a cloud API).
      autoRoute: parsed.autoRoute !== false,
    };
  } catch (err) {
    return fallback;
  }
}

function saveConfig() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(config)); } catch (err) { /* private mode */ }
}

function readStore(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    return value === null ? fallback : value;
  } catch (err) { return fallback; }
}

function writeStore(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (err) { /* quota or private mode */ }
}

function loadTutorLevel() {
  const saved = readStore(TUTOR_KEY, null);
  return normalizeTutorLevel(saved?.level);
}

function saveTutorLevel() {
  writeStore(TUTOR_KEY, { level: tutorLevel });
}

tutorLevel = loadTutorLevel();

function chatKey(track = activeTrack) {
  return track === "godot" ? `${CHAT_KEY}.godot` : CHAT_KEY;
}

function memoryKey(track = activeTrack) {
  return track === "godot" ? `${MEMORY_KEY}.godot` : MEMORY_KEY;
}

function contextTrack() {
  const ctx = currentContext();
  if (ctx.lesson) return ctx.lesson.track === "godot" ? "godot" : "python";
  if (["homework", "playground", "course", "arcade"].includes(ctx.route)) return "python";
  if (ctx.route === "godot") return "godot";
  return s.timetable?.track === "godot" ? "godot" : "python";
}

function saveTab() {
  writeStore(TAB_KEY, activeTrack);
}

function loadMemory(track = activeTrack) {
  const saved = readStore(memoryKey(track), { asks: [] });
  const asks = Array.isArray(saved?.asks)
    ? saved.asks.filter((ask) => typeof ask === "string" && ask.trim()).slice(-3)
    : [];
  return { asks };
}

function rememberAsk(prompt) {
  const text = clipText(prompt, 80);
  if (text.length < 12 || /^(hi|hello|hey|thanks|thank you|ok|okay|bye)\b/i.test(text)) return;
  memory = { asks: [...memory.asks.filter((ask) => ask !== text), text].slice(-3) };
  writeStore(memoryKey(activeTrack), memory);
  renderMemory();
}

function forgetMemory() {
  memory = { asks: [] };
  try { localStorage.removeItem(memoryKey(activeTrack)); } catch (err) { /* private mode */ }
  renderMemory();
  renderUsage();
}

function loadAnswerCache() {
  const saved = readStore(ANSWER_CACHE_KEY, []);
  if (!Array.isArray(saved)) return [];
  const now = Date.now();
  return saved
    .filter((entry) => entry && typeof entry.key === "string" && typeof entry.text === "string" && Number(entry.at) > now - CACHE_TTL)
    .slice(-CACHE_MAX);
}

function saveAnswerCache() {
  writeStore(ANSWER_CACHE_KEY, answerCache.slice(-CACHE_MAX));
}

function cacheCount() {
  return answerCache.length;
}

function findCachedAnswer(key) {
  const picked = pickCachedAnswer(answerCache, key, Date.now(), CACHE_TTL);
  if (picked.cache.length !== answerCache.length) {
    answerCache = picked.cache;
    saveAnswerCache();
    renderCacheState();
  }
  return picked.answer;
}

function rememberCachedAnswer(key, result) {
  if (!key || !result?.text || !result.usage) return;
  answerCache = answerCache.filter((entry) => entry.key !== key);
  answerCache.push({
    key,
    track: activeTrack,
    text: String(result.text).slice(0, 6000),
    tokens: Number(result.tokens) || 0,
    usage: result.usage,
    at: Date.now(),
  });
  answerCache = answerCache.slice(-CACHE_MAX);
  saveAnswerCache();
  renderCacheState();
}

function clearAnswerCache() {
  answerCache = [];
  try { localStorage.removeItem(ANSWER_CACHE_KEY); } catch (err) { /* private mode */ }
  renderCacheState();
}

function saveChat() {
  if (!messages.length) return;
  writeStore(chatKey(activeTrack), {
    spend: sessionSpend,
    sessionId,
    messages: messages.slice(-14).map((message) => ({
      role: message.role,
      text: message.text.slice(0, 6000),
      tokens: message.tokens || 0,
      local: message.local === true,
      localFirst: message.localFirst === true,
      route: message.route || "",
      web: message.web === true,
      usage: message.usage || null,
      cached: message.cached === true,
      saved: message.saved || null,
      links: (message.links || []).slice(0, 4),
      check: message.check || "",
      confidence: message.confidence ?? null,
      confidenceLabel: message.confidenceLabel || "",
      mode: message.mode || "",
      stopped: message.stopped === true,
    })),
  });
}

function loadChat(track = activeTrack) {
  const saved = readStore(chatKey(track), null);
  if (!saved || !Array.isArray(saved.messages)) return { messages: [], spend: emptyUsage(), sessionId: "" };
  const messages = saved.messages
    .filter((message) => message && (message.role === "user" || message.role === "assistant") && typeof message.text === "string")
    .slice(-14)
    .map((message) => ({
      role: message.role,
      text: message.text.slice(0, 6000),
      tokens: Number(message.tokens) || 0,
      local: message.local === true,
      localFirst: message.localFirst === true,
      route: typeof message.route === "string" ? message.route : "",
      web: message.web === true,
      usage: message.usage && Number(message.usage.total) ? message.usage : null,
      cached: message.cached === true,
      saved: message.saved && typeof message.saved === "object" ? message.saved : null,
      links: Array.isArray(message.links) ? message.links.slice(0, 4) : [],
      check: typeof message.check === "string" ? message.check : "",
      confidence: Number.isFinite(Number(message.confidence)) ? Number(message.confidence) : null,
      confidenceLabel: typeof message.confidenceLabel === "string" ? message.confidenceLabel : "",
      mode: typeof message.mode === "string" ? message.mode : "",
      stopped: message.stopped === true,
      image: "",
    }));
  // A separate ledger keeps the spend exact even when the visible window is
  // trimmed to 14 messages. Older saves fall back to summing what is present.
  const spend = saved.spend && typeof saved.spend === "object"
    ? {
      ...emptyUsage(),
      prompt: Number(saved.spend.prompt) || 0,
      completion: Number(saved.spend.completion) || 0,
      total: Number(saved.spend.total) || 0,
      cached: Number(saved.spend.cached) || 0,
      cacheWrite: Number(saved.spend.cacheWrite) || 0,
      reasoning: Number(saved.spend.reasoning) || 0,
      cost: saved.spend.cost === null || saved.spend.cost === undefined ? null : Number(saved.spend.cost) || 0,
    }
    : messages.reduce((total, message) => (message.usage ? addUsage(total, message.usage) : total), emptyUsage());
  return {
    messages,
    spend,
    sessionId: typeof saved.sessionId === "string" && saved.sessionId.startsWith("refine-") ? saved.sessionId : "",
  };
}

// A server on this computer often needs no key. A cloud endpoint still does.
function remoteReady() {
  const endpoint = config.endpoint.trim();
  if (!endpoint || !config.model.trim()) return false;
  return Boolean(config.key.trim() || isLocalEndpoint(endpoint));
}

function chatUrl(endpoint) {
  const base = String(endpoint || "").trim().replace(/\/+$/, "");
  if (!base) return "";
  return /\/chat\/completions$/.test(base) ? base : `${base}/chat/completions`;
}

function authHeader(key) {
  const value = String(key || "").trim();
  return value ? { Authorization: `Bearer ${value}` } : {};
}

// Read an error from OpenAI-style { error: { message } } replies.
function endpointError(data, response, fallback = `HTTP ${response.status}`) {
  const raw = data?.error?.message ?? data?.error ?? data?.message;
  return typeof raw === "string" && raw.trim() ? raw.trim() : fallback;
}

function endpointUrl() {
  return chatUrl(config.endpoint);
}


function formatTokens(count) {
  if (count >= 1000) return `${(count / 1000).toFixed(1)}k`;
  return String(count || 0);
}

function currentRoute() {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const [path, query = ""] = raw.split("?");
  const [route, rawId] = path.split("/");
  const params = new URLSearchParams(query);
  return { route: route || "home", id: rawId ? decodeURIComponent(rawId) : "", params };
}

function pageLabel(route) {
  return {
    home: "Home", course: "Course", godot: "Godot track", lesson: "Lesson",
    playground: "Playground", arcade: "Byte Arcade", homework: "Homework",
    timetable: "Timetable", progress: "Progress", settings: "Settings", help: "Help",
  }[route] || "Code Companion";
}

function currentContext() {
  const { route, id, params } = currentRoute();
  const lesson = id && ALL_LESSON_BY_ID.has(id) ? ALL_LESSON_BY_ID.get(id) : null;
  const homework = route === "homework" && id ? HOMEWORK.find((item) => item.id === id) || null : null;
  const module = route === "course" && params.get("m") ? MODULE_BY_ID.get(Number(params.get("m"))) || null : null;
  const editor = document.querySelector("#view .code-input");
  const code = String(editor?.value || (lesson && s.practice?.[lesson.id]) || "").trim();
  return {
    route,
    id,
    lesson,
    homework,
    module,
    code,
    label: lesson?.title || homework?.title || module?.title || pageLabel(route),
  };
}

// Lesson context for the tutor: only the small useful subset, never the whole
// learner history. A stale lesson id is ignored on a different lesson page.
function activeTutorContext() {
  const ctx = currentContext();
  const tutor = trimTutorContext(getTutorContext());
  if (!tutor.lessonId && !tutor.title) return {};
  if (ctx.route === "lesson" && ctx.lesson && tutor.lessonId && tutor.lessonId !== ctx.lesson.id) return {};
  if (!tutor.lessonId && ctx.lesson) tutor.lessonId = ctx.lesson.id;
  if (!tutor.title && ctx.lesson) tutor.title = ctx.lesson.title;
  // Godot lessons send stage, topic, revision focus and practice code so the
  // tutor does not ask for facts the page already has.
  if (ctx.lesson) {
    const lesson = ctx.lesson;
    const godotLesson = lesson.track === "godot" || /^G\d+$/.test(String(lesson.id || ""));
    if (godotLesson) {
      if (!tutor.track) tutor.track = "godot";
      if (!tutor.stage && lesson.stage) tutor.stage = lesson.stage;
      if (!tutor.stageTitle && lesson.stageTitle) tutor.stageTitle = lesson.stageTitle;
      if (!tutor.topic && lesson.topic) tutor.topic = lesson.topic;
      if (!tutor.outcome && lesson.outcome) tutor.outcome = lesson.outcome;
      if (!tutor.objectives?.length && Array.isArray(lesson.objectives)) tutor.objectives = lesson.objectives.slice(0, 4);
      if (!tutor.revisionObjectives?.length) {
        const revisionSource = Array.isArray(lesson.revisionObjectives) && lesson.revisionObjectives.length ? lesson.revisionObjectives : lesson.objectives;
        if (Array.isArray(revisionSource)) tutor.revisionObjectives = revisionSource.slice(0, 3);
      }
      if (!tutor.learnerCode && ctx.code) tutor.learnerCode = compactCode(ctx.code);
    }
  }
  return trimTutorContext(tutor);
}

// Offline Godot help for free-typed questions. It only replaces a local
// (non-model) reply, never a connected or built-in language model answer.
function godotTutorOverride(prompt, result, lesson, tutor) {
  if (!result || !result.local || result.native) return null;
  const text = String(prompt || "");
  const pageGodot = lesson?.track === "godot" || activeTrack === "godot" || isGodotContext(tutor);
  const mentionsGodot = /\b(?:godot|gdscript|node2d|characterbody2d|_ready|_process|_physics_process|move_and_slide|signal|parser error|parse error|node not found|indentation|delta)\b/i.test(text) || looksLikeGodotError(text);
  if (!pageGodot && !mentionsGodot) return null;
  // Prefer an error written in the message itself. Use the stored last error
  // only when the question is actually about an error, so a stale error never
  // hijacks a normal question such as "what does delta do?".
  const ownError = looksLikeGodotError(text) ? (extractGodotErrorText(text) || text.slice(0, 320)) : "";
  const mentionsError = /\b(?:error|errors|parse|parser|exception|traceback|crash|debug|invalid|not declared|not found|indentation|mismatch|fails?|failed)\b/i.test(text);
  const supplied = ownError || (mentionsError ? (tutor.lastError || "") : "");
  if (supplied) {
    const help = answerGodotError(supplied, tutor.learnerCode || "");
    return {
      text: help.text,
      links: help.links || [],
      mode: "godot-tutor",
      check: "Godot 4.5 error guidance; causes are possible, not confirmed",
      confidence: 0.9,
      confidenceLabel: "high",
    };
  }
  const help = answerGodotQuestion(text, tutorLevel);
  if (!help) return null;
  return {
    text: help.text,
    links: help.links || [],
    mode: "godot-tutor",
    check: "Grounded in offline Godot 4.5 guidance, not a live model",
    confidence: 0.9,
    confidenceLabel: "high",
  };
}

function setTutorLevel(level) {
  tutorLevel = normalizeTutorLevel(level);
  saveTutorLevel();
  const select = panel?.querySelector("#refineTutorLevel");
  if (select && select.value !== tutorLevel) select.value = tutorLevel;
  updateTutorLevelUi();
  renderTutorBar();
  if (panel?.classList.contains("open")) {
    toast(`Tutor explanation: ${TUTOR_LEVELS.find((item) => item.id === tutorLevel)?.label || "Standard"}`, { kind: "" });
  }
}

function runTutorAction(id) {
  if (busy) return;
  const request = buildTutorRequest(id, activeTutorContext(), tutorLevel);
  if (!request) return;
  send(request.prompt, { tutorAction: request.id });
}

function compactCode(code) {
  const text = String(code || "").trim();
  if (!text) return "";
  const lines = text.split(/\r?\n/);
  if (lines.length <= 22) return text.slice(0, 850);
  return `${lines.slice(0, 16).join("\n")}\n# … ${lines.length - 21} lines omitted …\n${lines.slice(-5).join("\n")}`.slice(0, 900);
}

function siteMatchesFor(prompt, limit = 2) {
  const query = String(prompt || "").replace(/^(search|find|look up|where is)\s+/i, "").trim();
  return searchLibrary(query, limit);
}

function quizLessonFor(lower, ctx) {
  const topic = lower
    .replace(/^(?:please\s+)?(?:quiz|test|check)\s+(?:me\s+)?(?:on|about)?\s*/i, "")
    .replace(/\b(?:questions?|quiz|me|please)\b/g, " ")
    .trim();
  if (topic) {
    const hit = searchLibrary(topic, 3).find((entry) => (ALL_LESSON_BY_ID.get(entry.id)?.quiz || []).length);
    if (hit) return ALL_LESSON_BY_ID.get(hit.id);
  }
  if (ctx.lesson?.quiz?.length) return ctx.lesson;
  return nextLesson(activeLessons());
}

function activeLessons() {
  return s.timetable.track === "godot" ? GODOT_LESSONS : LESSONS;
}

function getLocalModel() {
  if (!localModel) {
    localModel = buildLocalModel({ lessons: LESSONS, godotLessons: GODOT_LESSONS, homework: HOMEWORK });
  }
  return localModel;
}

async function ensureLocalWords() {
  try {
    await loadOfflineWords(getLocalModel());
  } catch {
    // The course model still answers without the optional general-English bank.
  }
}

function contextPacket(prompt) {
  const ctx = currentContext();
  const lower = String(prompt).toLowerCase();
  // Each block is sent only when the question needs it. A plain concept
  // question pays for the page title, not the whole lesson.
  const wantsSite = /(search|find|where|which lesson|lesson \d|homework|module|glossary|look up|site)/i.test(lower);
  const wantsCode = /(code|review|debug|bug|error|fix|wrong|traceback|syntax|line|function|script|output|result)/i.test(lower);
  // A manually chosen tab is a topic choice. Do not leak another track's
  // lesson text into it; the page title and learner line are enough.
  const usePage = contextTrack() === activeTrack;
  const wantsPage = usePage && /(this|page|lesson|homework|module|here|above|below|summar|quiz|plan|note|course|track)/i.test(lower);
  const tutor = activeTutorContext();
  const tutorBlock = tutor.lessonId || tutor.title ? tutorContextBlock(tutor) : "";
  const matches = wantsSite ? siteMatchesFor(prompt) : [];
  const allTerms = ctx.lesson?.terms || [];
  const pickedTerms = allTerms.filter((term) => lower.includes(String(term.term).toLowerCase())).slice(0, 2);
  const terms = wantsPage ? (pickedTerms.length ? pickedTerms : allTerms.slice(0, 2)) : [];
  const lessonBits = !usePage
    ? []
    : ctx.lesson
      ? [
        `Current lesson: ${ctx.lesson.track === "godot" ? "G" : "L"}${ctx.lesson.number} — ${ctx.lesson.title}`,
        wantsPage ? `Goal: ${clipText(ctx.lesson.outcome || ctx.lesson.blurb || "", 160)}` : "",
        terms.length ? `Terms: ${terms.map((term) => `${term.term}: ${clipText(term.def, 90)}`).join(" | ")}` : "",
      ]
      : ctx.homework
        ? [
          `Current homework: H${ctx.homework.number} — ${ctx.homework.title}`,
          wantsPage ? `Brief: ${clipText(ctx.homework.brief, 160)}` : "",
          wantsPage ? `Requirements: ${(ctx.homework.requirements || []).slice(0, 3).map((item) => clipText(item, 80)).join("; ")}` : "",
        ]
        : ctx.module
          ? [`Current module: M${ctx.module.id} — ${ctx.module.title}`, wantsPage ? `Outcome: ${clipText(ctx.module.outcome || ctx.module.blurb || "", 140)}` : ""]
          : [];
  const longMemory = memoryPromptBlock(prompt, 3);
  const convo = messages.length > 4 ? summarizeConversation(messages).summary : "";
  return [
    `Page: ${ctx.label}`,
    `Track: ${TRACK_LABEL[activeTrack]}`,
    `Learner: ${s.profile?.name || "Guest"} · ${Object.keys(s.completed || {}).length} done · ${s.streak?.count || 0}-day streak`,
    ...lessonBits,
    tutorBlock,
    ctx.code && wantsCode && usePage ? `Code in view (trimmed):\n${compactCode(ctx.code)}` : "",
    matches.length ? `Site matches:\n${matches.map((match) => `- ${match.title} → ${match.href}`).join("\n")}` : "",
    longMemory,
    convo ? `Conversation summary: ${convo}` : "",
  ].filter(Boolean).join("\n\n");
}

function planPrefix(steps) {
  if (!config.thinking || !steps?.length) return "";
  return `**Plan**\n${steps.map((step) => `• ${step}`).join("\n")}\n\n`;
}

function applyModeUi() {
  const think = panel?.querySelector("#refineThinking");
  if (think) {
    think.classList.toggle("on", config.thinking);
    think.setAttribute("aria-pressed", String(config.thinking));
    think.title = config.thinking ? "Thinking mode on — slower, more careful answers" : "Think before answering";
    think.innerHTML = icon("bulb");
  }
  const prefThink = panel?.querySelector("#refineThinkingPref");
  if (prefThink) prefThink.checked = config.thinking;
  renderUsage();
}

function setStatus() {
  const status = panel?.querySelector("#refineStatus");
  if (!status) return;
  const endpoint = config.endpoint.trim();
  const model = config.model.trim();
  const state = !endpoint || !model ? "local" : remoteReady() ? "connected" : "needs-key";
  const shortModel = model.split("/").pop().slice(0, 18);
  const localStats = state === "local" ? getLocalModel().stats : null;
  const localAuto = state === "connected" && isLocalEndpoint(endpoint) && config.autoRoute;
  const serverKind = localServerKind(endpoint);
  const kindLabel = serverKind === "llama.cpp" ? "llama.cpp" : serverKind === "lmstudio" ? "LM Studio" : "local model";
  status.textContent = state === "connected" ? `${shortModel || "Connected"}${localAuto ? " · auto" : ""}` : state === "needs-key" ? "Needs key" : "Refine Local";
  status.dataset.state = state;
  status.title = state === "connected"
    ? (localAuto
      ? `Auto route on: simple questions stay on ${LOCAL_MODEL.name}; harder ones use ${model} (${kindLabel}) at ${endpoint}`
      : `Connected to ${model} at ${endpoint}`)
    : state === "needs-key"
      ? "This endpoint needs an API key. Open the settings to add it."
      : `${LOCAL_MODEL.name} · ${localStats.lessons} lessons · ${localStats.passages} course passages · ${localStats.training} course questions · ${localStats.extraConcepts || 0} extra concepts${localStats.offlineWords ? ` · ${localStats.offlineWords} offline words` : ""} · unlimited · $0`;
  status.setAttribute("aria-label", state === "connected"
    ? `Connected to ${model}. Open Refine AI settings.`
    : state === "needs-key"
      ? "Needs an API key. Open Refine AI settings."
      : "Refine Local. Open Refine AI settings.");
}

function paintLocalState(failed = false) {
  const state = panel?.querySelector("#refineLocalState");
  if (!state) return;
  const stats = getLocalModel().stats;
  const words = failed
    ? "offline words unavailable"
    : stats.offlineWords ? `${stats.offlineWords} offline words` : "offline words loading";
  state.textContent = `${stats.passages} passages · ${stats.training} course questions · ${words} · unlimited · $0`;
}

function renderContext() {
  const host = panel?.querySelector("#refineContext");
  if (!host) return;
  const ctx = currentContext();
  const tutor = activeTutorContext();
  host.innerHTML = `
          <span class="refine-context-label">${icon(ctx.lesson ? "book" : ctx.homework ? "clipboard" : "grid")} ${esc(ctx.label)}</span>
    ${ctx.lesson ? `<span class="refine-context-track">${ctx.lesson.track === "godot" ? "Godot" : "Python"}</span>` : ""}
    ${ctx.homework ? `<span class="refine-context-track">Homework</span>` : ""}
    ${tutor.lessonId || tutor.title ? `<span class="refine-tutor-chip" title="The tutor sees this lesson, your section and your last answer">${icon("graduation")} Tutor${tutor.section ? ` · ${esc(clipText(tutor.section, 30))}` : ""}</span>` : ""}
    ${ctx.code ? `<span class="refine-context-code">${icon("code")} code in view</span>` : ""}
    ${ctx.lesson ? `<a class="refine-context-link" href="#/lesson/${ctx.lesson.id}">Open ${icon("arrow")}</a>` : ctx.homework ? `<a class="refine-context-link" href="#/homework/${ctx.homework.id}">Open ${icon("arrow")}</a>` : ""}`;
}

function updateTutorLevelUi() {
  panel?.querySelectorAll("[data-tutor-level]").forEach((button) => {
    const on = button.dataset.tutorLevel === tutorLevel;
    button.classList.toggle("on", on);
    button.setAttribute("aria-pressed", String(on));
  });
  const select = panel?.querySelector("#refineTutorLevel");
  if (select && select.value !== tutorLevel) select.value = tutorLevel;
}

function renderTutorBar() {
  const host = panel?.querySelector("#refineTutor");
  if (!host) return;
  const tutor = activeTutorContext();
  if (!tutor.lessonId && !tutor.title) {
    host.hidden = true;
    host.innerHTML = "";
    return;
  }
  host.hidden = false;
  const actions = quickTutorActions(tutor);
  host.innerHTML = `
    <div class="refine-tutor-head">
      <span class="refine-tutor-title">${icon("graduation")} <b>Tutor help</b>${tutor.section ? `<small title="${esc(tutor.section)}">${esc(clipText(tutor.section, 34))}</small>` : ""}</span>
      <div class="refine-tutor-levels" role="group" aria-label="Explanation detail">
        ${TUTOR_LEVELS.map((item) => `<button type="button" data-tutor-level="${item.id}" class="${tutorLevel === item.id ? "on" : ""}" aria-pressed="${tutorLevel === item.id}" title="${esc(item.hint)}">${esc(item.label)}</button>`).join("")}
      </div>
    </div>
    <div class="refine-tutor-actions" role="group" aria-label="Tutor help actions">
      ${actions.map((action) => `<button type="button" data-tutor-action="${action.id}"${action.available ? "" : " hidden"}>${esc(action.label)}</button>`).join("")}
    </div>`;
  updateTutorLevelUi();
}

function renderBlocks(value) {
  const lines = String(value || "").split(/\r?\n/);
  const out = [];
  let para = [];
  let list = null;
  const flushPara = () => {
    if (!para.length) return;
    out.push(`<p>${md(para.join("\n")).replace(/\n/g, "<br>")}</p>`);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    out.push(`<${list.type}>${list.items.map((item) => `<li>${md(item)}</li>`).join("")}</${list.type}>`);
    list = null;
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) { flushPara(); flushList(); continue; }
    const heading = line.match(/^\s*#{1,4}\s+(.+)$/);
    if (heading) { flushPara(); flushList(); out.push(`<h4>${md(heading[1])}</h4>`); continue; }
    const quote = line.match(/^\s*>\s?(.+)$/);
    if (quote) { flushPara(); flushList(); out.push(`<blockquote>${md(quote[1])}</blockquote>`); continue; }
    const bullet = line.match(/^\s*[-*•]\s+(.+)$/);
    if (bullet) {
      flushPara();
      if (!list || list.type !== "ul") { flushList(); list = { type: "ul", items: [] }; }
      list.items.push(bullet[1]);
      continue;
    }
    const ordered = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (ordered) {
      flushPara();
      if (!list || list.type !== "ol") { flushList(); list = { type: "ol", items: [] }; }
      list.items.push(ordered[1]);
      continue;
    }
    flushList();
    para.push(line);
  }
  flushPara();
  flushList();
  return out.join("");
}

function richText(value) {
  const text = String(value || "");
  const fence = /```([a-z0-9+#-]*)\r?\n?([\s\S]*?)```/gi;
  let out = "";
  let last = 0;
  let match;
  while ((match = fence.exec(text))) {
    out += renderBlocks(text.slice(last, match.index));
    const lang = String(match[1] || "").toLowerCase();
    const code = String(match[2] || "").replace(/^\n/, "").replace(/\n$/, "");
    const blockIndex = codeBlocks.length;
    codeBlocks.push({ code, lang });
    const label = lang || "code";
    const highlighted = lang === "gdscript" || lang === "python" || !lang
      ? highlight(code, lang === "gdscript" ? "gdscript" : "python")
      : esc(code);
    const canUse = lang === "python" || !lang;
    out += `<figure class="refine-code-block"><figcaption><span>${esc(label)}</span><span class="refine-code-actions">${canUse ? `<button class="refine-code-use" type="button" data-use-code="${blockIndex}" aria-label="Use this Python code in the playground" title="Open in the playground">${icon("play")} Use this code</button>` : ""}<button class="refine-code-copy" type="button" data-copy-code="${blockIndex}" aria-label="Copy ${esc(label)} code" title="Copy code">${icon("copy")}</button></span></figcaption><pre class="refine-code"><code>${highlighted}</code></pre></figure>`;
    last = fence.lastIndex;
  }
  return out + renderBlocks(text.slice(last));
}

function addMessage(role, text, extra = {}) {
  const usage = extra.usage || null;
  messages.push({
    role,
    text: String(text || ""),
    image: extra.image || "",
    links: extra.links || [],
    tokens: usage?.total || extra.tokens || estimateTokens(text),
    usage,
    estimated: extra.estimated !== false,
    local: extra.local === true,
    localFirst: extra.localFirst === true,
    route: extra.route || "",
    web: extra.web === true,
    cached: extra.cached === true,
    saved: extra.saved || null,
    check: extra.check || "",
    confidence: extra.confidence ?? null,
    confidenceLabel: extra.confidenceLabel || "",
    mode: extra.mode || "",
    stopped: extra.stopped === true,
  });
  saveChat();
}

function usageLine(usage) {
  if (!usage || !usage.total) return "";
  const bits = [`${formatTokens(usage.prompt)} in`];
  if (usage.cached) bits.push(`${formatTokens(usage.cached)} cached`);
  bits.push(`${formatTokens(usage.completion)} out`);
  return bits.join(" · ");
}

function usageTitle(usage) {
  if (!usage) return `${LOCAL_MODEL.name}: runs in this browser. $0 API cost.`;
  const bits = [`Input ${formatTokens(usage.prompt)}`];
  if (usage.cached) bits.push(`${formatTokens(usage.cached)} cached`);
  if (usage.cacheWrite) bits.push(`${formatTokens(usage.cacheWrite)} cache write`);
  bits.push(`output ${formatTokens(usage.completion)}`);
  if (usage.reasoning) bits.push(`${formatTokens(usage.reasoning)} reasoning`);
  const cost = formatCost(usage.cost);
  return `${bits.join(" · ")}${cost ? ` · ${cost}` : " · cost not reported"}.`;
}

function routeLabel(route) {
  return {
    simple: "auto route · local first",
    hard: "auto route · local model",
    "needs-model": "auto route · local model",
    "local-first": "local first",
    "model-mode": "model mode",
    fallback: "local fallback",
    image: "auto route · image",
  }[route] || "";
}

function routeTitle(route) {
  if (route === "simple" || route === "local-first") return "Refine Local 6 answered on this computer for $0.";
  if (route === "hard" || route === "needs-model" || route === "model-mode") return "Sent to your connected model because this question needs broader help.";
  if (route === "image") return "An image needs a connected vision model.";
  if (route === "fallback") return "The connected model did not answer, so Refine Local 6 answered instead.";
  return "";
}

function messageFoot(message, index, isLast = false) {
  if (message.role === "user") return "";
  const retry = isLast
    ? `<button class="refine-copy refine-retry" type="button" data-retry-message="${index}" aria-label="Regenerate this answer" title="Regenerate this answer">${icon("refresh")}</button>`
    : "";
  const copy = `<button class="refine-copy" type="button" data-copy-message="${index}" aria-label="Copy this answer" title="Copy answer">${icon("copy")}</button>`;
  if (message.cached) {
    const old = message.saved;
    const savedCost = old ? formatCost(old.cost) : "";
    const reused = old?.total ? `${formatTokens(old.total)} reused` : "no new tokens";
    return `<div class="refine-msg-foot">
          <span class="refine-msg-brand">Refine AI</span>
          <span class="refine-msg-usage">From cache · ${reused}</span>
          <span class="refine-cost cached" title="No request was sent. This answer was saved earlier.">${savedCost ? `saved ${savedCost}` : "no new cost"}</span>
          ${retry}${copy}
        </div>`;
  }
  const cost = message.usage ? formatCost(message.usage.cost) : "";
  const routeText = routeLabel(message.route || "");
  const route = routeText
    ? `<span class="refine-route" title="${esc(routeTitle(message.route || ""))}">${icon("bolt")} ${esc(routeText)}</span>`
    : "";
  const detail = message.usage && message.usage.total
    ? `<span class="refine-msg-usage" title="${esc(usageTitle(message.usage))}">${usageLine(message.usage)}</span>${cost ? `<span class="refine-cost" title="${esc(usageTitle(message.usage))}">${cost}</span>` : ""}`
    : `<span>${message.estimated ? "~" : ""}${formatTokens(message.tokens)} tokens · no cost${message.localFirst && !routeText ? " · local first" : ""}</span>`;
  const brand = message.web ? `${LOCAL_MODEL.name} + Web` : message.local ? LOCAL_MODEL.name : "Refine AI";
  const check = message.check
    ? `<span class="refine-check-chip ${esc(message.confidenceLabel || "medium")}" title="${esc(message.check)}">${icon(message.confidenceLabel === "high" ? "check" : "info")} ${esc(message.check)}</span>`
    : "";
  return `<div class="refine-msg-foot">
          <span class="refine-msg-brand">${brand}</span>
          ${detail}
          ${route}
          ${check}
          ${retry}${copy}
        </div>`;
}

function renderThread() {
  if (!thread) return;
  codeBlocks = [];
  const lastIndex = messages.length - 1;
  thread.innerHTML = messages.map((message, index) => {
    const isLast = index === lastIndex;
    if (message.role === "user") {
      return `<div class="refine-msg user">
        <div class="refine-bubble">
          ${message.text ? `<div class="refine-user-text">${esc(message.text).replace(/\n/g, "<br>")}</div>` : ""}
          ${message.image ? `<img class="refine-msg-image" src="${message.image}" alt="Attached image" />` : ""}
          ${messageFoot(message, index, isLast)}
        </div>
      </div>`;
    }
    const projectFollow = activeTrack === "godot"
      ? "Give me one small Godot project idea I can build in 20 minutes, with three steps."
      : "Give me one small Python project idea I can finish in 20 minutes, with three steps.";
    const followups = isLast && !busy
      ? `<div class="refine-followups" aria-label="Suggested next questions"><span>Ask next</span><button type="button" data-followup="How can I make my code easier to read?">Code tips</button><button type="button" data-followup="${projectFollow}">Mini project</button><button type="button" data-followup="Plan my week.">Plan my week</button></div>`
      : "";
    return `<div class="refine-msg assistant">
      <span class="refine-avatar">${icon("brain")}</span>
      <div class="refine-bubble">
        <div class="refine-ai-text">${richText(message.text)}</div>
        ${message.links?.length ? `<div class="refine-links">${message.links.map((link) => `<a href="${esc(link.href)}"${/^https?:/i.test(link.href) ? ' target="_blank" rel="noopener"' : ""}>${esc(link.label)} ${icon("arrow")}</a>`).join("")}</div>` : ""}
        ${messageFoot(message, index, isLast)}
        ${followups}
      </div>
    </div>`;
  }).join("") + (busy ? `<div class="refine-msg assistant refine-typing"><span class="refine-avatar">${icon("brain")}</span><div class="refine-bubble"><span class="refine-thinking-label">${icon("bulb")} ${config.thinking ? "Planning" : "Thinking"}</span><span class="refine-dots"><i></i><i></i><i></i></span></div></div>` : "");
  thread.querySelectorAll("[data-retry-message]").forEach((button) => {
    button.addEventListener("click", () => regenerateLatest());
  });
  thread.querySelectorAll("[data-followup]").forEach((button) => {
    button.addEventListener("click", () => send(button.dataset.followup));
  });
  thread.querySelectorAll("[data-copy-message]").forEach((button) => {
    button.addEventListener("click", async () => {
      const message = messages[Number(button.dataset.copyMessage)];
      if (!message) return;
      const ok = await copyText(message.text);
      toast(ok ? "Answer copied" : "Could not copy", { kind: ok ? "good" : "bad" });
    });
  });
  thread.querySelectorAll("[data-copy-code]").forEach((button) => {
    button.addEventListener("click", async () => {
      const block = codeBlocks[Number(button.dataset.copyCode)];
      if (!block) return;
      const ok = await copyText(block.code);
      toast(ok ? "Code copied" : "Could not copy", { kind: ok ? "good" : "bad" });
    });
  });
  thread.querySelectorAll("[data-use-code]").forEach((button) => {
    button.addEventListener("click", () => {
      const block = codeBlocks[Number(button.dataset.useCode)];
      if (!block) return;
      setPlaygroundCode(block.code);
      setPlaygroundInput("");
      closeRefine();
      if (/^#\/playground(?:\?|$)/.test(window.location.hash)) {
        window.dispatchEvent(new Event("hashchange"));
      } else {
        window.location.hash = "#/playground";
      }
      toast("Code loaded in the playground. Press Run when ready.", { kind: "good" });
    });
  });
  thread.scrollTop = thread.scrollHeight;
  renderWelcome();
}

function renderAttachment() {
  const host = panel?.querySelector("#refineAttach");
  if (!host) return;
  host.hidden = !attachment;
  host.innerHTML = attachment
    ? `<img src="${attachment.dataUrl}" alt="Attached image preview" /><span>${esc(attachment.name)}</span><button type="button" data-refine-remove-image aria-label="Remove image">${icon("x")}</button>`
    : "";
  host.querySelector("[data-refine-remove-image]")?.addEventListener("click", () => {
    attachment = null;
    renderAttachment();
    updateComposer();
  });
}

function renderLongMemory() {
  const host = panel?.querySelector("#refineLongMemory");
  if (!host) return;
  const entries = allMemories();
  if (!entries.length) {
    host.innerHTML = `<div class="rlm-empty tiny">No long-term memories yet. Say “I prefer short answers” or “my project is a todo app” and I will remember it here. You can forget any item.</div>`;
    return;
  }
  host.innerHTML = `<div class="rlm-head"><b>Long-term memory</b><span class="tiny">${entries.length} saved · on this device</span><button class="refine-forget" type="button" data-forget-long-all>Forget all</button></div>
    ${entries.slice(0, 10).map((entry) => `<div class="rlm-row"><span class="rlm-kind">${esc(entry.kind)}</span><span class="rlm-text">${esc(entry.text)}</span><button class="refine-forget" type="button" data-forget-long="${esc(entry.id)}" aria-label="Forget: ${esc(entry.text)}">Forget</button></div>`).join("")}`;
}

function renderMemory() {
  const longCount = allMemories().length;
  const chip = panel?.querySelector("#refineMemory");
  if (chip) {
    chip.hidden = !memory.asks.length && !longCount;
    chip.innerHTML = `${icon("sparkle")} <span>${longCount ? `Remembers ${longCount} long-term item${longCount === 1 ? "" : "s"}` : memory.asks.length === 1 ? "Remembers your last question" : `Remembers your last ${memory.asks.length} questions`}</span>`;
    chip.title = [...allMemories().map((entry) => entry.text), ...memory.asks].join(" · ");
  }
  const state = panel?.querySelector("#refineMemoryState");
  if (state) state.textContent = `${memory.asks.length} recent · ${longCount} long-term · ${TRACK_LABEL[activeTrack]}`;
  renderLongMemory();
}

function renderTabs() {
  const host = panel?.querySelector("#refineTabs");
  if (!host) return;
  host.querySelectorAll("[data-track]").forEach((button) => {
    const track = button.dataset.track;
    const on = track === activeTrack;
    button.classList.toggle("on", on);
    button.setAttribute("aria-selected", String(on));
    button.tabIndex = on ? 0 : -1;
    button.setAttribute("aria-disabled", String(busy));
  });
}

function renderCacheState() {
  const count = cacheCount();
  const state = panel?.querySelector("#refineCacheState");
  if (state) state.textContent = count ? `${count} saved` : "empty";
  const clear = panel?.querySelector("[data-refine-clear-cache]");
  if (clear) clear.disabled = count === 0;
}

function updateWelcomeCopy() {
  const title = panel?.querySelector("#refineWelcomeTitle");
  const hint = panel?.querySelector("#refineWelcomeHint");
  if (title) title.textContent = activeTrack === "godot" ? "Godot copilot" : "Python copilot";
  if (hint) hint.textContent = activeTrack === "godot"
    ? "GDScript, scenes and game logic. I can see this page and the code in view."
    : "Python, this page and the code in view. Ask anything, or start with one.";
}

function renderWelcome() {
  const host = panel?.querySelector("#refineWelcome");
  if (!host) return;
  host.hidden = busy || messages.length > 0;
  renderMemory();
  renderTabs();
}

function renderUsage() {
  const usage = sessionSpend;
  const assistantTokens = messages.reduce((sum, message) => sum + (message.role === "assistant" ? message.tokens || 0 : 0), 0);
  const total = usage.total || assistantTokens;
  const cost = formatCost(usage.cost);
  const label = panel?.querySelector("#refineTokens");
  if (label) label.textContent = usage.total ? `${cost || "cost n/a"} · ${formatTokens(total)} tokens` : `${formatTokens(total)} tokens · no cost`;
  const button = panel?.querySelector("#refineUsage");
  if (button) button.title = usage.total ? "Open this chat's usage and cost" : "No model usage yet";
  const set = (selector, value) => {
    const node = panel?.querySelector(selector);
    if (node) node.textContent = value;
  };
  set("#refineUsageIn", formatTokens(usage.prompt));
  set("#refineUsageCached", formatTokens(usage.cached));
  set("#refineUsageWrite", formatTokens(usage.cacheWrite));
  set("#refineUsageOut", formatTokens(usage.completion));
  set("#refineUsageCost", cost || "$0");
  const writes = usage.cacheWrite ? `, ${formatTokens(usage.cacheWrite)} cache writes` : "";
  const cached = usage.cached ? ` (${formatTokens(usage.cached)} cached${writes})` : writes;
  set("#refineUsageNote", usage.total
    ? `This chat sent ${formatTokens(usage.prompt)} input tokens${cached} and ${formatTokens(usage.completion)} output tokens.`
    : "No API tokens yet. Refine Local runs in this browser for $0.");
  const saved = messages.reduce((sum, message) => sum + (message.cached && Number(message.saved?.cost) ? Number(message.saved.cost) : 0), 0);
  const savedNode = panel?.querySelector("#refineUsageSaved");
  if (savedNode) {
    savedNode.hidden = !saved;
    savedNode.textContent = saved ? `Cache reuse saved ${formatCost(saved)} in this chat.` : "";
  }
  const localFirst = messages.filter((message) => message.role === "assistant" && message.localFirst);
  const localTokens = localFirst.reduce((sum, message) => sum + (message.tokens || 0), 0);
  const localNode = panel?.querySelector("#refineUsageLocal");
  if (localNode) {
    localNode.hidden = !localFirst.length;
    localNode.textContent = localFirst.length
      ? `Local-first answered ${localFirst.length} question${localFirst.length === 1 ? "" : "s"} here, skipped ${localFirst.length} API call${localFirst.length === 1 ? "" : "s"} and saved about ${formatTokens(localTokens)} output tokens.`
      : "";
  }
}

function toggleUsage(force) {
  const card = panel?.querySelector("#refineUsagePanel");
  const button = panel?.querySelector("#refineUsage");
  if (!card || !button) return;
  const next = typeof force === "boolean" ? force : card.hidden;
  card.hidden = !next;
  button.setAttribute("aria-expanded", String(next));
  // The card changes the composer height, so keep the newest answer in view.
  const thread = document.querySelector("#refineThread");
  if (thread) thread.scrollTop = thread.scrollHeight;
}

function canSend() {
  return Boolean(String(input?.value || "").trim() || attachment);
}

function updateComposer() {
  const button = panel?.querySelector("#refineSend");
  if (button) button.disabled = busy || !canSend();
  if (input) {
    input.style.height = "auto";
    input.style.height = `${Math.min(118, Math.max(26, input.scrollHeight))}px`;
  }
}

function setBusy(next) {
  busy = next;
  const button = panel?.querySelector("#refineSend");
  if (button) {
    button.classList.toggle("busy", next);
    button.setAttribute("aria-label", next ? "Thinking" : "Send message");
    button.innerHTML = next ? icon("timer") : icon("send");
  }
  const stop = panel?.querySelector("#refineStop");
  if (stop) {
    stop.hidden = !next;
    stop.disabled = false;
    const label = stop.querySelector("span");
    if (label) label.textContent = "Stop";
    stop.setAttribute("aria-label", "Stop generating");
    stop.title = "Stop generating";
  }
  panel?.setAttribute("aria-busy", String(next));
  const newChat = panel?.querySelector("[data-refine-new]");
  if (newChat) newChat.disabled = next;
  updateComposer();
  renderTabs();
}

function paintTab() {
  renderContext();
  renderTutorBar();
  renderThread();
  renderMemory();
  renderTabs();
  renderCacheState();
  updateWelcomeCopy();
  applyModeUi();
  updateComposer();
}

function welcome() {
  if (busy) return;
  if (!settingsPanel?.hidden) toggleSettings(false);
  messages = [];
  sessionSpend = emptyUsage();
  sessionId = newSessionId();
  pendingQuiz = null;
  lastScript = null;
  lastTopic = null;
  try { localStorage.removeItem(chatKey(activeTrack)); } catch (err) { /* private mode */ }
  paintTab();
}

function startChat() {
  const state = loadChat(activeTrack);
  memory = loadMemory(activeTrack);
  if (state.messages.length > 1) {
    messages = state.messages;
    sessionSpend = state.spend;
    sessionId = state.sessionId || newSessionId();
    paintTab();
    return;
  }
  welcome();
}

function switchTrack(track, { force = false } = {}) {
  if (!TRACKS.includes(track) || (!force && track === activeTrack)) return false;
  if (busy) {
    toast("Wait for this answer to finish", { kind: "" });
    return false;
  }
  activeTrack = track;
  saveTab();
  const state = loadChat(track);
  memory = loadMemory(track);
  if (state.messages.length > 1) {
    messages = state.messages;
    sessionSpend = state.spend;
    sessionId = state.sessionId || newSessionId();
  } else {
    messages = [];
    sessionSpend = emptyUsage();
    sessionId = newSessionId();
  }
  toggleUsage(false);
  toggleSkills(false);
  toggleSettings(false);
  paintTab();
  swapIn(panel?.querySelector(".refine-welcome:not([hidden])"));
  swapIn(thread);
  return true;
}

function localAnswer(prompt, options = {}) {
  const lower = prompt.toLowerCase().trim();
  const ctx = currentContext();
  // Recent turns let a rejection like "nooo omg" retry the previous request.
  const previousAssistant = [...messages].reverse().find((message) => message.role === "assistant" && message.text);
  const previousUser = messages.slice(0, -1).reverse().find((message) => message.role === "user" && message.text && message.text.trim() !== prompt.trim());
  // Find the last real question and its answer, skipping meta turns such as
  // "say that again" or a rejection, so a correction can recover it.
  const isMetaPrompt = (text) => repeatIntent(text) || correctionIntent(text) || repairIntent(text) || /^(hi|hello|hey|thanks|thank you|ok|okay|bye)\b/i.test(String(text || "").trim());
  let currentIndex = messages.length - 1;
  while (currentIndex >= 0 && !(messages[currentIndex].role === "user" && String(messages[currentIndex].text || "").trim() === prompt.trim())) currentIndex -= 1;
  const scanEnd = currentIndex >= 0 ? currentIndex : messages.length;
  let originalTurn = null;
  for (let i = scanEnd - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message.role !== "user" || !message.text || isMetaPrompt(message.text)) continue;
    const reply = messages.slice(i + 1, scanEnd).find((entry) => entry.role === "assistant" && entry.text);
    if (reply) { originalTurn = { prompt: message.text, answer: reply.text, links: reply.links || [] }; break; }
  }
  const boundary = safetyReply(prompt);
  if (boundary) return { text: boundary, local: true };
  if (options.image) {
    return {
      text: "I can see that you attached an image, but Refine Local cannot read pixels. Connect a vision model in **Refine AI settings** and send it again. If it shows an error, paste the last line of the error here and I can still help.",
      local: true,
    };
  }
  const meta = metaConversationAnswer(prompt, {
    previousPrompt: previousUser?.text || "",
    previousAnswer: previousAssistant?.text || "",
    previousLinks: previousAssistant?.links || [],
    originalPrompt: originalTurn?.prompt || "",
    originalAnswer: originalTurn?.answer || "",
    originalLinks: originalTurn?.links || [],
    topic: lastTopic,
  });
  if (meta) return { ...meta, local: true, links: Array.isArray(meta.links) ? meta.links : [], sources: Array.isArray(meta.sources) ? meta.sources : [] };
  const pageHit = pageAnswer(prompt, { lesson: ctx.lesson, homework: ctx.homework, module: ctx.module, route: ctx.route, label: ctx.label });
  if (pageHit) {
    if (config.thinking && /\b(help|explain|summar|teach|understand)\b/i.test(lower)) {
      pageHit.text = `${planPrefix(["Read the outcome", "Name the key term", "Do the first practice step"])}${pageHit.text}`;
    }
    if (pageHit.topic) lastTopic = pageHit.topic;
    return { ...pageHit, local: true, links: Array.isArray(pageHit.links) ? pageHit.links : [], sources: Array.isArray(pageHit.sources) ? pageHit.sources : [] };
  }
  if (/^(hi|hello|hey|yo|hiya|sup|what's up|whats up|good (morning|afternoon|evening))\b[!. ]*$/.test(lower)) {
    return {
      text: `Hi. I am **Refine AI**. I can explain this page, review code, build a small script, quiz you, search the site, or plan your week.${config.thinking ? " Thinking mode is on, so I will take the careful route." : ""}`,
      local: true,
    };
  }
  if (/^(thanks|thank you|ty|cheers|nice|ok|okay)\b/.test(lower)) {
    return { text: "Any time. Want a quick check, or shall we go back to the lesson?", local: true };
  }
  if (/^(bye|goodbye|see you|good night)\b/.test(lower)) {
    return { text: "See you next session. One small step today is enough.", local: true };
  }
  if (/how are you|how's it going|how is it going/.test(lower)) {
    return { text: "Ready to help. I work best with a small, specific question: a line of code, an error, or a page you want to understand.", local: true };
  }
  if (lastTopic && isFollowUpQuestion(prompt) && !repairIntent(prompt)) {
    const lesson = lastTopic.lesson;
    return {
      text: `**${lastTopic.term}**\n\n${lastTopic.def}\n\nA good next step: close this panel and explain it in one sentence in your notes${lesson ? ` for **${lesson.title}**` : ""}. If you cannot, read the definition again and add one example from your code.`,
      local: true,
      links: lesson ? [{ label: `Open ${lesson.title}`, href: `#/lesson/${lesson.id}` }] : [],
    };
  }
  const quizRequest = /^(?:please\s+)?(?:quiz|test)\s+me\b|\bquiz me\b|^(?:quiz|test)\b/i.test(lower);
  if (quizRequest) {
    const lesson = quizLessonFor(lower, ctx);
    const quiz = lesson?.quiz?.[0];
    if (quiz) {
      pendingQuiz = quiz;
      return {
        text: `Quick check — **${quiz.q}**\n\n${quiz.options.map((option, index) => `${String.fromCharCode(65 + index)}. ${option}`).join("\n")}\n\nReply **answer** when you want the explanation.`,
        local: true,
        mode: "quiz",
        links: lesson ? [{ label: `Open ${lesson.title}`, href: `#/lesson/${lesson.id}` }] : [],
        topic: { term: lesson.title, def: lesson.outcome || "", lesson: { id: lesson.id, title: lesson.title } },
      };
    }
  }
  const longMemoryReply = memoryAnswer(prompt);
  if (longMemoryReply) return longMemoryReply;
  const memorySaved = memoryStatementAnswer(prompt);
  if (memorySaved) return memorySaved;
  if (/(what did i ask|last question|your memory|do you remember)/.test(lower)) {
    return memory.asks.length
      ? {
        text: `I remember your last ${memory.asks.length === 1 ? "question" : `${memory.asks.length} questions`}:\n\n${memory.asks.map((ask) => `• ${ask}`).join("\n")}\n\nNew chat clears the chat. **Forget** in settings clears this list.`,
        local: true,
      }
      : { text: "I do not have a saved question yet. I keep the last three questions on this device, and **Forget** in settings clears them.", local: true };
  }
  if (/what time|what date|what day is it|today's date|todays date/.test(lower)) {
    const now = new Date();
    return {
      text: `It is **${now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}**, ${now.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })} on this device. I cannot see another timezone or live events.`,
      local: true,
    };
  }
  if (/(motivate me|i feel stuck|i am stuck|lost motivation|give up)/.test(lower)) {
    const next = nextLesson(activeLessons());
    return {
      text: `You do not need motivation for the whole course. You need the next ten minutes.\n\nOpen **${next.title}** and read only the first section. If it still feels heavy, write one sentence in your notes and stop there. That still counts.`,
      local: true,
      links: [{ label: `Open ${next.title}`, href: `#/lesson/${next.id}` }],
    };
  }
  if (/(bored|nothing to do|too tired|no energy|i am tired)/.test(lower)) {
    return {
      text: "Try one small game instead of a long lesson. **Byte Arcade** takes 90 seconds, or **Daily 3** takes three. Both keep the habit alive without a big effort.",
      local: true,
      links: [{ label: "Open Byte Arcade", href: "#/arcade" }, { label: "Open Home", href: "#/home" }],
    };
  }
  const math = safeMath(prompt);
  if (math) {
    const shown = math.expression.replace(/\*/g, "×").replace(/\//g, "÷");
    return {
      text: `\`${shown} = ${math.result}\`\n\n${Number.isInteger(math.result) ? "That is exact." : "Rounded to four decimal places."} Negative numbers, decimals, percentages and averages work.`,
      local: true,
    };
  }
  const until = daysUntil(prompt);
  if (until) {
    const tense = until.days === 0 ? "Today is that date." : until.days > 0 ? `${until.days} day${until.days === 1 ? "" : "s"} from today.` : `${Math.abs(until.days)} day${Math.abs(until.days) === 1 ? "" : "s"} ago.`;
    return { text: `**${until.date}**\n\n${tense} I use this device's local date; another timezone can differ by one day.`, local: true };
  }
  if (/(weather|latest news|today's news|stock price|match score|exchange rate)/.test(lower)) {
    return {
      text: "Refine Local cannot see live web data such as weather, news or prices. I will not invent it.\n\nConnect an OpenAI-compatible model in **Refine AI settings** for live questions, or use a browser tab for the source.",
      local: true,
      links: [{ label: "Open Refine AI settings", href: "#/settings" }],
    };
  }
  const minutes = lower.match(/\b(\d{1,3})\s*(minutes?|mins?|min)\b/);
  if (minutes && /(have|only|got|left|free)/.test(lower)) {
    const amount = Number(minutes[1]);
    const next = nextLesson(activeLessons());
    return {
      text: amount <= 10
        ? `With ${amount} minute${amount === 1 ? "" : "s"}: open **Daily 3** for a fast warm-up, or read the first section of **${next.title}**. Stop after one.`
        : `With ${amount} minutes: start **${next.title}** (${next.minutes} min). Read the idea, run one example, and stop. That is a complete small session.`,
      local: true,
      links: amount <= 10
        ? [{ label: "Open Daily 3", href: "#/home" }]
        : [{ label: `Open ${next.title}`, href: `#/lesson/${next.id}` }],
    };
  }
  if (/(my progress|how am i doing|streak|lessons left|lessons done|how many lessons|how long until|my xp|my level|what level|finish (the )?(course|track|python|godot))/.test(lower)) {
    const track = s.timetable.track === "godot" ? "godot" : "python";
    const trackLessons = activeLessons();
    const doneCount = trackLessons.filter((lesson) => isDone(lesson.id)).length;
    const remaining = trackLessons.length - doneCount;
    const remainingMinutes = trackLessons.filter((lesson) => !isDone(lesson.id)).reduce((sum, lesson) => sum + lesson.minutes, 0);
    const sessions = Math.max(1, Math.ceil(remainingMinutes / Math.max(15, Number(s.timetable.minutes) || 35)));
    return {
      text: `**${track === "godot" ? "Godot" : "Python"} progress**\n\n${doneCount} of ${trackLessons.length} lessons done. ${remaining} left, about ${Math.round(remainingMinutes / 60 * 10) / 10} hours.\n\nAt your current session length, that is about **${sessions} study session${sessions === 1 ? "" : "s"}**. You have ${s.xp} XP and a ${currentStreak()} day streak.`,
      local: true,
      links: [{ label: "Open progress", href: "#/progress" }, { label: "Open timetable", href: "#/timetable" }],
    };
  }
  const tips = [
    "Read the outcome first, then the code. You need a target before details.",
    "Run one example and change one value. One change teaches more than ten new lines.",
    "When stuck, read the last error line aloud. It usually names the file, line and cause.",
    "Write the idea in one sentence before you mark a lesson done. If you cannot, read the key terms again.",
    "Use a ten-minute timer. Stopping after one focused block is better than a vague two-hour plan.",
  ];
  if (/(study tip|learn better|how do i focus|focus tip|remember better)/.test(lower)) {
    const today = s.activity?.[new Date().toISOString().slice(0, 10)] || {};
    const seed = Number(today.xp) + Number(today.lessons) * 2 + Number(today.homework) * 3;
    const tip = tips[(Number.isFinite(seed) ? seed : 0) % tips.length];
    return { text: `**One study tip**\n\n${tip}\n\nTry it on this page before you move on.`, local: true };
  }
  if (/(what'?s|what is) my name|who am i\b/.test(lower)) {
    return {
      text: `You are **${s.profile.name || "Guest"}** on this device. You can change the name in **Settings → Study rhythm**.`,
      local: true,
      links: [{ label: "Open settings", href: "#/settings" }],
    };
  }
  if (/(what can i learn|what does this app teach|what is code companion|what is python studio|which courses|what courses)/.test(lower)) {
    return {
      text: `**Code Companion**\n\n• ${LESSONS.length} Python lessons, from your first print() statement to classes and files.\n• ${GODOT_LESSONS.length} Godot lessons for 2D games and GDScript.\n• ${HOMEWORK.length} homework assignments with real checks.\n• A playground with real Python, Byte Arcade, a timetable and progress tracking.\n\nStart on **Home** for today's next step, or ask me to plan your week.`,
      local: true,
      links: [{ label: "Open Home", href: "#/home" }, { label: "Open the course", href: "#/course" }],
    };
  }
  if (/(who are you|what can you do|what(?:'s| is) your name|help me use|capabilities|what do you do)/.test(lower)) {
    return {
      text: "I am **Refine AI**, the study copilot in Code Companion.\n\nI can:\n• see and explain the page or lesson in front of you\n• solve multiple-choice questions (Python and GDScript rules) and trace short code\n• review or debug the code in the editor\n• write small Python or GDScript scripts\n• search lessons, homework and terms\n• quiz you and plan your week\n• repeat my last answer or recover if I answered the wrong question\n• read an image when a vision model is connected\n\nI keep answers short to save tokens. **Think** gives me more room to reason; the **usage fixer** always trims the context and the reply length.",
      local: true,
    };
  }
  if (/(tell me a joke|make me laugh|something funny)/.test(lower)) {
    return { text: "Why do programmers prefer dark mode?\n\nBecause light attracts bugs. 🐛", local: true };
  }
  if (/(answer|show answer|solution)/.test(lower) && pendingQuiz) {
    const quiz = pendingQuiz;
    pendingQuiz = null;
    return {
      text: `The answer is **${String.fromCharCode(65 + quiz.answer)}. ${quiz.options[quiz.answer]}**\n\n${quiz.why}`,
      local: true,
      links: ctx.lesson ? [{ label: `Open ${ctx.lesson.title}`, href: `#/lesson/${ctx.lesson.id}` }] : [],
    };
  }
  const pageSpecific = /(this|current)\s+(lesson|page|module|homework|assignment|track)|(^|\b)(here|above)\b|summar|my notes/i.test(lower)
    || (Boolean(ctx.lesson || ctx.homework) && /^(how|what|where)\b.{0,24}\b(start|begin|next|help)\b/.test(lower))
    || (Boolean(ctx.homework) && /\b(requirement|rubric|brief|this assignment|this homework)\b/.test(lower));
  // Local commands have their own branches below. The course model must not
  // answer a quiz, plan, script or assignment request first.
  const wantsImprove = Boolean(improveIntent(lower));
  const quizCommand = /(quiz|test me|check me|question)/.test(lower) && Boolean(ctx.lesson?.quiz?.length);
  const localCommand = quizCommand;
  const modelHit = pageSpecific || localCommand ? null : localModelAnswer(getLocalModel(), prompt, {
    topic: lastTopic, code: ctx.code, lesson: ctx.lesson, homework: ctx.homework, module: ctx.module,
    route: ctx.route, label: ctx.label, minutes: s.timetable?.minutes,
    previousPrompt: previousUser?.text || "", previousAnswer: previousAssistant?.text || "",
    previousLinks: previousAssistant?.links || [],
    originalPrompt: originalTurn?.prompt || "", originalAnswer: originalTurn?.answer || "",
    originalLinks: originalTurn?.links || [],
    track: activeTrack, rotate: Number(options.rotate) || 0,
  });
  // A question about the learner's own code stays with the code reader. Any
  // other course question can use the local model before site search, because
  // the model knows the homework and the lesson steps by name.
  const ownCode = !wantsImprove && /\b(my|this|that|the|current)\s+(code|script|program|file|solution)\b|\b(review|fix|debug|check)\s+(my|this|that|the)\s+(code|script|program)\b/.test(lower);
  const generalDebug = /\bhow\s+(?:do|can|should)\s+i\s+debug\b|^(?:please\s+)?debug\b/i.test(lower)
    && !/\b(?:error|traceback|exception)\b/i.test(lower);
  const codeAdvice = generalDebug
    || (/^(?:how|what|why)\b/i.test(lower) && /\b(?:make|write|improve|optimize|speed|secure|safer|faster)\b.*\bcode\b/i.test(lower));
  const explicitSearch = /^(search|look up)\b/.test(lower)
    || (/^find\b/.test(lower) && /\b(lesson|homework|term|glossary|course|module|page|project|assignment)\b/.test(lower)
      && modelHit?.mode !== "homework");
  // A specific error beats the general "review my code" path: it names the
  // likely cause and the smallest fix, which the code scan cannot do.
  const reasoningModes = ["trace", "math", "logic", "plan", "clarify", "code", "choice", "page", "repeat"];
  if (!explicitSearch && modelHit && (!ownCode || modelHit.mode === "error" || reasoningModes.includes(modelHit.mode) || (codeAdvice && modelHit.mode === "howto")) && ["compare", "howto", "example", "homework", "definition", "topic", "lesson", "mixed", "error", "guide", ...reasoningModes].includes(modelHit.mode)) {
    if (modelHit.topic) lastTopic = modelHit.topic;
    return modelHit;
  }
  const wantsSearch = explicitSearch || (/^(where (?:is|are))\b/.test(lower) && /\b(lesson|homework|term|glossary|course|module)\b/.test(lower));
  const matches = siteMatchesFor(prompt, 4);
  if (wantsSearch) {
    if (!matches.length) {
      return { text: `I could not find “${prompt.replace(/^(search|find|look up)\s+/i, "")}” on this site. Try a shorter word, or open the search box with **Ctrl K**.`, local: true };
    }
    return {
      text: "**Site results**\n\nOpen one below, or ask me to explain it.",
      local: true,
      links: matches.map((match) => ({
        label: `${match.title} · ${match.kind === "homework" ? "Homework" : match.kind === "godot" ? "Godot" : "Python"}`,
        href: match.href,
      })),
    };
  }
  const template = isDefinitionQuestion(prompt) ? null : scriptTemplate(prompt);
  const wantsScript = !wantsImprove && (Boolean(template)
    || Boolean(scriptBuildRequest(prompt))
    || /(write|make|build|create|show|give me).{0,38}(script|program|function|game|code)/.test(lower)
    || /^(script|code|program)\b/.test(lower))
    || /(fizzbuzz|countdown|guess(?:ing)? game|read (?:a )?(?:file|csv)|godot script)/.test(lower);
  if (wantsScript) {
    const generated = template || generateCode(prompt);
    if (generated) {
      lastScript = generated;
      return { ...scriptAnswer(generated), local: true };
    }
    return { ...clarifyScriptAsk(prompt), local: true };
  }
  if (lastScript && /(what does (it|that) do|explain (the |that )?script|how does (it|that) work)/.test(lower)) {
    const lineCount = lastScript.source.split("\n").filter((line) => line.trim()).length;
    return {
      text: `**${lastScript.title}**\n\nIt has ${lineCount} non-empty line${lineCount === 1 ? "" : "s"}. ${lastScript.note}\n\nRead it top to bottom. Run it once, then change **one** value and run it again.`,
      local: true,
      links: [{ label: "Open the playground", href: "#/playground" }],
    };
  }
  const codeHelpAsk = (/(review|check|fix|debug|traceback)/.test(lower)
      && (/\b(code|script|program|function|snippet|error|bug|traceback|editor|playground)\b/.test(lower) || Boolean(ctx.code)))
    || (/\b(error|bug|wrong|broken|crash|exception|traceback|code)\b/.test(lower)
      && /\b(my|this|that|why|fix|get|getting)\b/.test(lower)
      && !/\b(what is|what are|what does|explain|difference|meaning|define|kind of error|type of error|error mean)\b/.test(lower));
  if (codeHelpAsk && !/(my notes|check my notes|improve my notes|review my notes)/.test(lower)) {
    if (ctx.code) {
      const coded = codeAnswer(getLocalModel(), ctx.code, prompt, ctx);
      if (coded) {
        const links = [...(coded.links || [])];
        if (ctx.lesson && !links.some((link) => link.href === `#/lesson/${ctx.lesson.id}`)) links.push({ label: `Open ${ctx.lesson.title}`, href: `#/lesson/${ctx.lesson.id}` });
        return { ...coded, links, local: true };
      }
    }
    const result = analyzeCode(ctx.code);
    if (result.empty) {
      return { text: "Open the playground or a lesson editor first, or paste the last line of the error here. I read the code in the active editor.", local: true };
    }
    if (!result.findings.length) {
      return {
        text: `${planPrefix(["Read the active code", "Check the smallest example", "Re-run one value"])}I read ${result.lines} lines and I do not see a common syntax mistake.\n\nRun it once. If it fails, paste the last line of the traceback — that line names the real problem. Then print the values you are unsure about, one at a time.`,
        local: true,
        links: ctx.lesson ? [{ label: "Open the lesson", href: `#/lesson/${ctx.lesson.id}` }] : [],
      };
    }
    return {
      text: `${planPrefix(["Read the active code", "Fix one likely fault", "Re-run the check"])}I found ${result.findings.length === 1 ? "one likely problem" : `${result.findings.length} likely problems`}:\n\n${result.findings.map((finding) => `• ${finding}`).join("\n")}\n\nFix one line, run it again, then read the next message.`,
      local: true,
      links: ctx.lesson ? [{ label: "Open the lesson", href: `#/lesson/${ctx.lesson.id}` }] : [],
    };
  }
  if (/(quiz|test me|check me|question)/.test(lower) && ctx.lesson?.quiz?.length) {
    const quiz = ctx.lesson.quiz[0];
    pendingQuiz = quiz;
    return {
      text: `Quick check — **${quiz.q}**\n\n${quiz.options.map((option, index) => `${String.fromCharCode(65 + index)}. ${option}`).join("\n")}\n\nReply **answer** when you want the explanation.`,
      local: true,
    };
  }
  if (/(plan|next|today|schedule|week|study)/.test(lower)) {
    const track = s.timetable.track === "godot" ? "godot" : "python";
    const trackLessons = activeLessons();
    const next = nextLesson(trackLessons);
    const todays = todaySessions();
    const todayLine = todays.length
      ? `Today: ${todays[0].ids.length} lesson${todays[0].ids.length === 1 ? "" : "s"} planned.`
      : "No session today. That is a rest day, not a failed day.";
    return {
      text: `**${track === "godot" ? "Godot" : "Python"} plan**\n\n${todayLine}\nNext up: **${next.title}** (${next.minutes} min).\n\nDo one small session, then stop. Consistency beats a long catch-up.`,
      local: true,
      links: [
        { label: `Open ${next.title}`, href: `#/lesson/${next.id}` },
        { label: "Open timetable", href: "#/timetable" },
      ],
    };
  }
  if (ctx.lesson && /(my notes|check my notes|improve my notes|review my notes)/.test(lower)) {
    const note = String(s.notes[ctx.lesson.id] || "").trim();
    return {
      text: note
        ? `You wrote **${note.split(/\s+/).filter(Boolean).length} words**.\n\nA useful note has three parts: the idea, one example, and one thing you would change. Your next edit: add one concrete example from this lesson, then stop.`
        : "There is no note for this lesson yet. Write one sentence: what changed in your understanding? Then add one example from the page. That is enough.",
      local: true,
      links: [{ label: "Go to the notes box", href: `#/lesson/${ctx.lesson.id}` }],
    };
  }
  const termHit = lookupTerm(prompt);
  if (termHit) {
    lastTopic = termHit;
    return {
      text: `**${termHit.term}**\n\n${termHit.def}${termHit.lesson ? `\n\nYou meet it in **${termHit.lesson.title}**.` : ""}`,
      local: true,
      links: termHit.lesson
        ? [{ label: `Open ${termHit.lesson.title}`, href: `#/lesson/${termHit.lesson.id}` }]
        : [{ label: "Open the glossary", href: "#/help" }],
    };
  }
  if (modelHit) {
    if (modelHit.topic) lastTopic = modelHit.topic;
    return modelHit;
  }
  if (ctx.homework && /(explain|help|summar|this page|brief|requirement|start|next|how)\b/.test(lower)) {
    return {
      text: `**H${ctx.homework.number} · ${ctx.homework.title}**\n\n${ctx.homework.brief}\n\n**Requirements**\n${(ctx.homework.requirements || []).slice(0, 5).map((item) => `• ${item}`).join("\n")}\n\nStart with the smallest requirement. Run it, then add the next one. Ask me to review the code when it fails.`,
      local: true,
      links: [{ label: "Open this assignment", href: `#/homework/${ctx.homework.id}` }],
    };
  }
  if (ctx.module && /(explain|summar|overview|this module|this page|learn|what)\b/.test(lower)) {
    return {
      text: `**M${ctx.module.id} · ${ctx.module.title}**\n\n${ctx.module.blurb || ""}\n\n**By the end:** ${ctx.module.outcome || "You can use the module's ideas in your own code."}\n\nOpen the first unfinished lesson below, or ask me to plan the module.`,
      local: true,
    };
  }
  if (ctx.lesson && /(explain|summar|overview|teach|understand|this lesson|this page|why|how|simplify|eli5|like i'?m 5|confused|don'?t understand)\b/.test(lower)) {
    const objectives = (ctx.lesson.objectives || []).slice(0, 3).map((item) => `• ${item}`).join("\n");
    const practice = ctx.lesson.practice?.brief || ctx.lesson.practice?.steps?.[0] || "";
    return {
      text: `${planPrefix(["Read the outcome", "Name the key term", "Do the first practice step"])}**${ctx.lesson.title}**\n\n${ctx.lesson.outcome || ctx.lesson.blurb}\n\n${objectives}\n\n${practice ? `**Try this first:** ${practice}` : "Open the practice below the lesson and do the first step."}`,
      local: true,
      links: [{ label: "Open this lesson", href: `#/lesson/${ctx.lesson.id}` }],
    };
  }
  // Only a real title match is strong enough to offer as a page for an
  // unknown question. A body-word hit for a subject outside the course is
  // noise, and "what"/"how" in a title is not a match.
  const ignored = new Set(["what", "when", "where", "which", "how", "does", "this", "that", "with", "from", "have", "make", "your", "they", "them", "then", "than", "into", "about", "difference"]);
  const words = String(prompt || "").toLowerCase().split(/[^a-z0-9+#.]+/).filter((word) => word.length > 3 && !ignored.has(word));
  const helpful = matches.filter((match) => {
    const title = String(match.title || "").toLowerCase();
    return words.some((word) => title.includes(word));
  });
  if (helpful.length) {
    return {
      text: `I found ${helpful.length === 1 ? "one page" : `${helpful.length} pages`} that may help:`,
      local: true,
      links: helpful.map((match) => ({ label: match.title, href: match.href })),
    };
  }
  return {
    text: "I can help with this page, any course term, Python, Godot, small scripts, everyday maths and study plans.\n\nRefine Local alone has no live web and no broad general knowledge. Every answer starts with this course; Web look-up can add a labelled fact for a general question, and a connected model gives broader answers.",
    mode: "guide",
    local: true,
  };
}

/**
 * A local guide can gain one labelled online fact. A mixed answer can gain the
 * fact for the one part the course could not match.
 */
async function withWebFacts(result, prompt) {
  if (!config.web || result?.web || result?.webQuery === false || result?.native) return result;
  if (isIdentityQuestion(prompt)) return result;
  const guide = result?.mode === "guide";
  const subject = result?.webQuery || (guide ? prompt : "");
  if (!subject || !canLookUpOnline(subject)) return result;
  const fact = await lookupWebFact(subject);
  if (!fact) return result;
  const links = [{ label: `Read on ${fact.source}`, href: fact.url }, ...(result.links || [])]
    .filter((link, index, all) => all.findIndex((item) => item.href === link.href) === index)
    .slice(0, 4);
  const text = result.webQuery
    ? `${result.text}\n\n**From the web: ${fact.title}**\n\n${fact.summary}\n\n_Source: ${fact.source}, online. This is not from the course._`
    : `**${fact.title}**\n\n${fact.summary}\n\n_Source: ${fact.source}, online. This is not from the course._`;
  return {
    ...result,
    text,
    links,
    web: true,
    webSource: fact.source,
    tokens: estimateTokens(fact.summary) + estimateTokens(result.text),
  };
}

function readModelText(message) {
  return Array.isArray(message)
    ? message.map((part) => part?.text || part?.content || "").join("")
    : String(message || "");
}

function stoppedError() {
  const error = new Error("Stopped by you.");
  error.name = "AbortError";
  error.stopped = true;
  return error;
}

function isStoppedError(error) {
  return Boolean(error && (error.stopped === true || error.name === "AbortError"));
}

// Small pause that rejects when the learner presses Stop.
function abortableWait(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(stoppedError()); return; }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener?.("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      window.clearTimeout(timer);
      reject(stoppedError());
    }
    signal?.addEventListener?.("abort", onAbort, { once: true });
  });
}

// Stop aborts a waiting request or a local model answer. It is shown only
// while an answer is being produced; there is no fake Pause control.
function stopGeneration() {
  if (!busy) return;
  stopRequested = true;
  const stop = panel?.querySelector("#refineStop");
  if (stop) {
    stop.disabled = true;
    const label = stop.querySelector("span");
    if (label) label.textContent = "Stopping…";
  }
  try { requestAbort?.abort(); } catch { /* already aborted */ }
  const typingLabel = thread?.querySelector(".refine-thinking-label");
  if (typingLabel) typingLabel.textContent = "Stopping…";
}

async function postModel(body, url = endpointUrl(), signal) {
  const controller = new AbortController();
  const local = isLocalEndpoint(config.endpoint);
  let timedOut = false;
  const timer = window.setTimeout(() => { timedOut = true; controller.abort(); }, local ? 60000 : 45000);
  const onStop = () => { try { controller.abort(); } catch { /* already aborted */ } };
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onStop, { once: true });
  }
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeader(config.key) },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    let data;
    try { data = await response.json(); } catch (err) { throw new Error(`The endpoint returned HTTP ${response.status} without JSON.`); }
    if (!response.ok) throw new Error(endpointError(data, response));
    return data;
  } catch (error) {
    if (error?.name === "AbortError") {
      if (timedOut) throw new Error(`The model did not answer in ${local ? 60 : 45} seconds.`);
      throw stoppedError();
    }
    if (/failed to fetch|networkerror/i.test(error?.message || "")) throw new Error("The browser could not reach that endpoint. Check the URL and whether the server allows this page.");
    throw error;
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener?.("abort", onStop);
  }
}

async function requestModel(body, signal) {
  return { data: await postModel(body, endpointUrl(), signal), native: false };
}

function readModelReply(reply) {
  const choice = reply.data?.choices?.[0];
  return {
    text: tidyAnswer(readModelText(choice?.message?.content)),
    cut: choice?.finish_reason === "length",
    usage: addUsage(emptyUsage(), readUsage(reply.data)),
  };
}

async function remoteAnswer(prompt, image, context = contextPacket(prompt), signal) {
  if (signal?.aborted) throw stoppedError();
  const { messages: history, memory: chatMemory } = condenseHistory(messages.slice(0, -1).filter((message) => message.text).map((message) => ({
    role: message.role,
    content: message.text,
  })), contextBudget(config), 4);
  const longMemory = memoryPromptBlock(prompt, 4);
  const fullContext = [context, longMemory].filter(Boolean).join("\n\n");
  const complexity = classifyComplexity(prompt);
  const content = image
    ? [
      { type: "text", text: prompt || "Look at this image and help with the problem." },
      { type: "image_url", image_url: { url: image.dataUrl } },
    ]
    : prompt;
  const style = config.thinking
    ? "Thinking mode: start with a Plan of at most three bullets, then the answer. Do not repeat the plan."
    : complexity.level === "complex"
      ? "Give a clear structured answer with short steps. Under 220 words unless code is asked. Start with the answer."
      : "Under 80 words unless code or a plan is asked. Start with the answer. No preamble.";
  const earlier = memory.asks.filter((ask) => ask !== clipText(prompt, 80));
  // On the first ask, carry a short cross-chat memory. Later turns already
  // carry the chat history, so sending both would pay twice for it.
  const past = !chatMemory && earlier.length ? clipText(earlier.join(" · "), 120) : "";
  const tutor = activeTutorContext();
  const tutorSystem = tutor.lessonId || tutor.title ? `${SYSTEM_PROMPT}\n\n${buildTutorSystemPrompt(tutor, tutorLevel)}` : SYSTEM_PROMPT;
  const body = buildChatRequest({
    model: config.model.trim(),
    system: tutorSystem,
    context: fullContext,
    memory: chatMemory,
    past,
    style,
    history,
    content,
    maxTokens: answerBudget({ thinking: config.thinking, prompt }),
    thinking: config.thinking,
    sessionId,
    endpoint: config.endpoint,
  });
  let reply = await requestModel(body, signal);
  if (signal?.aborted) throw stoppedError();
  let { text, cut, usage } = readModelReply(reply);
  // A short cap can cut a code block, and a reasoning model can spend the whole
  // cap before it writes text. One retry with more room is cheaper than a dead end.
  if ((!text.trim() || cut) && body.max_tokens < 1200) {
    body.max_tokens = Math.min(1200, Math.max(700, body.max_tokens * 2));
    try {
      if (signal?.aborted) throw stoppedError();
      reply = await requestModel(body, signal);
    } catch (error) {
      // The first attempt may already have cost money. Keep its text and
      // usage instead of hiding both behind the local fallback.
      if (text.trim()) {
        const partial = cut ? `${text.trim()}\n\n_(This answer hit the reply cap. The longer retry failed: ${error.message})_` : text.trim();
        return { text: partial, usage, tokens: usage.total || estimateTokens(partial), estimated: !usage.total, local: false, cut };
      }
      error.usage = usage;
      throw error;
    }
    const next = readModelReply(reply);
    usage = addUsage(usage, next.usage);
    text = next.text;
    cut = next.cut;
  }
  if (!text.trim()) throw new Error("The model returned an empty answer. Turn off Think, or pick another model.");
  const answer = cut ? `${text.trim()}\n\n_(This answer hit the reply cap. Ask for the next part if it stopped early.)_` : text.trim();
  return {
    text: answer,
    usage,
    tokens: usage.total || estimateTokens(answer),
    estimated: !usage.total,
    local: false,
    cut,
  };
}


/**
 * Refine AI 6 native path for the side panel: general questions, identity and
 * confusion follow-ups go to the real local language model when it is
 * installed. Course answers from Refine Local 6 are kept for course questions.
 */
const NATIVE_SIDE_SYSTEM = buildSystemPrompt({ assistantMode: "general" });

function sideHistory() {
  return messages
    .slice(0, -1)
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.text === "string" && m.text.trim())
    .slice(-10)
    .map((m) => ({ role: m.role, content: m.text.slice(0, 3000) }));
}

async function nativeSideAnswer(prompt, { identityOnly = false, signal } = {}) {
  if (signal?.aborted) throw stoppedError();
  const status = await ensureNativeModel();
  if (signal?.aborted) throw stoppedError();
  if (identityOnly) {
    const text = identityAnswer(status);
    return {
      text, links: [], sources: [], local: false, native: true, webQuery: false,
      tokens: estimateTokens(text), model: runtimeLabel(status), route: "identity",
    };
  }
  const tutor = activeTutorContext();
  const tutorSystem = tutor.lessonId || tutor.title ? `\n\n${buildTutorSystemPrompt(tutor, tutorLevel)}` : "";
  const system = `${NATIVE_SIDE_SYSTEM}\n\nRuntime identity (authoritative, from the application, not from memory):\n${identityPromptBlock(status)}${tutorSystem}`;
  const reply = await nativeChat({
    prompt,
    history: sideHistory(),
    system,
    signal,
    temperature: config.thinking ? 0.3 : 0.5,
    maxTokens: 900, thinking: Boolean(config.thinking),
  });
  if (signal?.aborted) throw stoppedError();
  const text = String(reply.text || "").trim();
  return {
    text: text || "The local model returned an empty answer. Try asking again.",
    links: [], sources: [], local: false, native: true, webQuery: false,
    tokens: (reply.usage && reply.usage.total) || estimateTokens(text),
    usage: null, model: runtimeLabel(status), route: "native",
  };
}

async function localAnswerSmart(prompt, options = {}) {
  if (options.signal?.aborted) throw stoppedError();
  if (isIdentityQuestion(prompt)) {
    try {
      return await nativeSideAnswer(prompt, { identityOnly: true, signal: options.signal });
    } catch (error) {
      if (isStoppedError(error) || options.signal?.aborted) throw isStoppedError(error) ? error : stoppedError();
      const status = await engineStatus();
      return { text: identityAnswer(status), links: [], sources: [], local: true, native: true, webQuery: false, tokens: 0 };
    }
  }
  const ctx = currentContext();
  const conv = classifyConversation(prompt, { hasCode: Boolean(ctx.code), hasImage: Boolean(options.image) });
  // Greetings, thanks and requests that only miss one detail have a direct
  // answer. They must not trigger a course search or wait for a model.
  if (["greeting", "thanks", "farewell", "calculation_request", "code_help_request"].includes(conv.intent)) {
    return {
      text: conv.reply,
      links: conv.intent === "code_help_request" ? [{ label: "Open the playground", href: "#/playground" }] : [],
      sources: [], local: true, webQuery: false, mode: "general", tokens: estimateTokens(conv.reply), usage: null,
    };
  }
  const confuse = conv.intent === "confusion";
  // General questions and single words skip the course matcher, so they never
  // come back as a lesson that happens to share a word. A general question
  // keeps the web-fact path below; a word gets the model when it is installed.
  const general = conv.intent === "general_question" || conv.intent === "word_query";
  const base = general
    ? { text: conv.reply, mode: "guide", kind: "guide", local: true, links: [], sources: [], webQuery: conv.intent === "word_query" ? false : undefined }
    : localAnswer(prompt, options);
  const worthModel = confuse || general || Boolean(base && base.mode === "guide" && !base.webQuery);
  if (!options.image && worthModel) {
    try {
      const status = await engineStatus();
      if (options.signal?.aborted) throw stoppedError();
      if (status.runtimeAvailable && (status.loaded || pickNativeModel(status, ""))) {
        const smart = await nativeSideAnswer(prompt, { signal: options.signal });
        if (smart && smart.text) return smart;
      }
    } catch (error) {
      if (isStoppedError(error) || options.signal?.aborted) throw isStoppedError(error) ? error : stoppedError();
      // Keep the local answer below if the native model could not answer.
    }
  }
  if (general) {
    return { ...base, links: [], sources: [], mode: "guide", local: true };
  }
  if (confuse) {
    return { ...base, text: `${base.text}\n\n_For a general explanation with the local language model, open **Refine AI 6** and download a model in **Models**._` };
  }
  return base;
}

function regenerateLatest() {
  if (busy) return;
  let cut = messages.length;
  while (cut > 0 && messages[cut - 1].role === "assistant") cut -= 1;
  if (cut === 0 || messages[cut - 1].role !== "user") return;
  const lastUser = messages[cut - 1];
  messages = messages.slice(0, cut);
  regenerateNonce += 1;
  renderThread();
  send(lastUser.text, { regenerate: true, rotate: regenerateNonce });
}

async function send(promptText, options = {}) {
  if (busy) return;
  const prompt = String(promptText ?? input?.value ?? "").trim();
  if (!prompt && !attachment) return;
  stopRequested = false;
  const controller = new AbortController();
  requestAbort = controller;
  const signal = controller.signal;
  const guard = () => { if (signal.aborted || stopRequested) throw stoppedError(); };
  if (!options.regenerate) regenerateNonce = 0;
  if (!settingsPanel?.hidden) toggleSettings(false);
  toggleSkills(false);
  const image = options.regenerate ? null : attachment;
  if (!options.regenerate) {
    addMessage("user", prompt || "What is in this image?", { image: image?.dataUrl });
    if (prompt) {
      rememberAsk(prompt);
      rememberFromTurn({ prompt, context: { lesson: currentContext().lesson } });
      renderMemory();
    }
    input.value = "";
    attachment = null;
    renderAttachment();
  }
  updateComposer();
  renderThread();
  setBusy(true);
  renderThread();
  try {
    let result;
    if (remoteReady()) {
      const ctx = currentContext();
      const context = contextPacket(prompt);
      const fingerprint = image ? "" : answerCacheKey({
        prompt,
        page: `${ctx.route}:${ctx.id || ctx.label}`,
        track: activeTrack,
        model: `${config.model.trim()}|${config.endpoint.trim()}`,
        thinking: config.thinking,
        context,
      });
      let localResult = null;
      let route = { target: "model", reason: image ? "image" : "cloud" };
      if (!image) {
        await ensureLocalWords();
        guard();
        const beforeLocal = { topic: lastTopic, script: lastScript, quiz: pendingQuiz };
        const candidate = localAnswer(prompt, { regenerate: options.regenerate === true, rotate: options.regenerate === true ? regenerateNonce : 0 });
        route = routeRefineRequest({
          endpoint: config.endpoint,
          model: config.model,
          key: config.key,
          hasImage: false,
          prompt,
          candidate,
          autoRoute: config.autoRoute,
          localFirst: config.localFirst,
          code: ctx.code,
          thinking: config.thinking,
        });
        if (route.target === "local" && candidate) {
          const grounded = await withWebFacts(candidate, prompt);
          guard();
          localResult = { ...grounded, localFirst: true, local: true, route: route.reason, tokens: estimateTokens(grounded.text), usage: null };
        } else {
          // The connected model will answer. Do not leave local-only side effects behind.
          lastTopic = beforeLocal.topic;
          lastScript = beforeLocal.script;
          pendingQuiz = beforeLocal.quiz;
        }
      }
      if (localResult) {
        result = localResult;
      } else {
        const hit = fingerprint && !options.regenerate ? findCachedAnswer(fingerprint) : null;
        if (hit) {
          await abortableWait(160, signal);
          result = { text: hit.text, tokens: 0, usage: null, cached: true, saved: hit.usage, local: false };
        } else {
          try {
            result = { ...(await remoteAnswer(prompt, image, context, signal)), route: route.reason === "cloud" ? "" : route.reason };
            guard();
            if (fingerprint && result.usage && !result.cut) rememberCachedAnswer(fingerprint, result);
          } catch (error) {
            if (isStoppedError(error) || signal.aborted || stopRequested) throw isStoppedError(error) ? error : stoppedError();
            await ensureLocalWords();
            const local = await withWebFacts(await localAnswerSmart(prompt, { image: Boolean(image), signal }), prompt);
            guard();
            const charged = error.usage && error.usage.total
              ? ` The model charged ${formatCost(error.usage.cost) || "a small amount"} for a request it did not finish.`
              : "";
            result = {
              ...local,
              route: "fallback",
              text: `${local.text}\n\n_(The model did not answer: ${error.message}${charged} Refine Local answered instead. Open the settings icon in the header to test the connection.)_`,
              tokens: estimateTokens(local.text),
              usage: error.usage || null,
            };
          }
        }
      }
    } else {
      await abortableWait(280, signal);
      await ensureLocalWords();
      guard();
      result = await withWebFacts(await localAnswerSmart(prompt, { image: Boolean(image), regenerate: options.regenerate === true, rotate: options.regenerate === true ? regenerateNonce : 0, signal }), prompt);
      guard();
    }
    guard();
    // Free-typed Godot questions get offline Godot 4.5 help when no real model
    // answered. Connected and built-in language model answers are never replaced.
    if (!options.tutorAction && result && result.local && !result.native) {
      const page = currentContext();
      const lesson = page.lesson || (page.id && ALL_LESSON_BY_ID.get(page.id)) || null;
      const godotHelp = godotTutorOverride(prompt, result, lesson, activeTutorContext());
      if (godotHelp) {
        result = {
          ...result,
          ...godotHelp,
          local: true,
          route: "",
          tokens: estimateTokens(godotHelp.text),
        };
      }
    }
    // Offline tutor actions are answered from the real lesson data (objectives,
    // terms, practice hints, quiz) instead of the general matcher's "no match".
    // Connected models and the local language model keep their own answer.
    if (options.tutorAction && result && result.local && !result.native) {
      const page = currentContext();
      const lesson = page.lesson || (page.id && ALL_LESSON_BY_ID.get(page.id)) || null;
      const tutorContext = activeTutorContext();
      if (options.tutorAction === "godot-error" && !tutorContext.lastError) {
        const extracted = extractGodotErrorText(prompt);
        if (extracted) tutorContext.lastError = extracted;
      }
      const localTutor = buildLocalTutorResponse(options.tutorAction, tutorContext, lesson);
      if (localTutor) {
        result = {
          ...result,
          text: localTutor.text,
          links: localTutor.links || [],
          local: true,
          route: "",
          mode: "tutor",
          check: "Built from this lesson's objectives, terms and practice hints",
          confidence: 0.9,
          confidenceLabel: "high",
          tokens: estimateTokens(localTutor.text),
        };
      }
    }
    if (result && !result.check) {
      const check = selfCheck(prompt, result, { verified: result.verified, confidence: result.confidence, check: result.check });
      result.check = check.note;
      result.confidence = check.confidence;
      result.confidenceLabel = check.label;
    }
    if (result.usage && result.usage.total) sessionSpend = addUsage(sessionSpend, result.usage);
    addMessage("assistant", result.text, {
      links: result.links,
      tokens: result.tokens || estimateTokens(result.text),
      usage: result.usage || null,
      estimated: result.estimated !== false,
      local: result.local,
      localFirst: result.localFirst === true,
      route: result.route || "",
      web: result.web === true,
      cached: result.cached === true,
      saved: result.saved || null,
      check: result.check || "",
      confidence: result.confidence ?? null,
      confidenceLabel: result.confidenceLabel || "",
      mode: result.mode || "",
    });
  } catch (error) {
    if (isStoppedError(error) || stopRequested || signal.aborted) {
      addMessage("assistant", "Stopped by you.", { local: true, tokens: 2, stopped: true });
    } else {
      addMessage("assistant", `I could not finish that answer: ${error.message}. Change one thing and try again, or open the settings to check the connection.`, { local: true, tokens: estimateTokens(error.message) });
    }
  } finally {
    if (requestAbort === controller) requestAbort = null;
    stopRequested = false;
    setBusy(false);
    renderThread();
    renderUsage();
    updateComposer();
    input?.focus();
  }
}

// The side panel uses the same validated, size-bounded reader as Refine AI 6:
// JPEG, PNG, WebP or GIF only, up to 4 MB, downscaled and size-capped.
function readImage(file) {
  return readImageFile(file);
}

function toggleSettings(force) {
  if (!settingsPanel) return;
  const next = typeof force === "boolean" ? force : settingsPanel.hidden;
  settingsPanel.hidden = !next;
  panel?.classList.toggle("settings-open", next);
  panel?.querySelector("[data-refine-settings]")?.setAttribute("aria-expanded", String(next));
  if (next) {
    toggleSkills(false);
    settingsPanel.querySelector("#refineEndpoint").value = config.endpoint;
    settingsPanel.querySelector("#refineModel").value = config.model;
    settingsPanel.querySelector("#refineKey").value = config.key;
    settingsPanel.querySelector("#refineThinkingPref").checked = config.thinking;
    settingsPanel.querySelector("#refineAutoRoutePref").checked = config.autoRoute;
    settingsPanel.querySelector("#refineLocalFirstPref").checked = config.localFirst;
    settingsPanel.querySelector("#refineWebPref").checked = config.web;
    const preset = PROVIDERS.find((provider) => provider.endpoint && provider.endpoint === config.endpoint.trim());
    settingsPanel.querySelector("#refineProvider").value = preset?.id || "";
    settingsPanel.querySelector("#refineKey").placeholder = isLocalEndpoint(config.endpoint) ? "not needed on this computer" : "sk-…";
    paintLocalState();
    updateRamRow();
    settingsPanel.querySelector("#refineEndpoint").focus();
    setTestStatus("", "");
  }
}

function toggleSkills(force) {
  const host = panel?.querySelector("#refineSkills");
  if (!host) return;
  host.hidden = typeof force === "boolean" ? !force : !host.hidden;
  if (!host.hidden && !settingsPanel?.hidden) toggleSettings(false);
  panel?.classList.toggle("skills-open", !host.hidden);
  panel?.querySelector("[data-refine-skills]")?.setAttribute("aria-expanded", String(!host.hidden));
}

function runSkill(id) {
  const skill = SKILLS.find((item) => item.id === id);
  if (!skill) return;
  toggleSkills(false);
  if (skill.id === "search") {
    input.value = skill.prompt;
    updateComposer();
    input.focus();
    return;
  }
  send(skill.prompt);
}

function toggleThought() {
  config = { ...config, thinking: !config.thinking };
  saveConfig();
  applyModeUi();
  toast(config.thinking ? "Thinking mode on" : "Thinking mode off", { kind: config.thinking ? "good" : "" });
}

function formValues() {
  return {
    endpoint: panel?.querySelector("#refineEndpoint")?.value.trim() || "",
    model: panel?.querySelector("#refineModel")?.value.trim() || "",
    key: panel?.querySelector("#refineKey")?.value.trim() || "",
  };
}

function setTestStatus(state, message) {
  const status = panel?.querySelector("#refineTestStatus");
  if (!status) return;
  status.dataset.state = state;
  status.textContent = message;
}

async function testConnection() {
  const { endpoint, model, key } = formValues();
  if (!endpoint || !model) {
    setTestStatus("bad", "Add an endpoint and a model first.");
    return;
  }
  const waitSeconds = 20;
  const button = panel.querySelector("[data-refine-test]");
  button.disabled = true;
  setTestStatus("busy", "Testing…");
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), waitSeconds * 1000);
  try {
    const response = await fetch(chatUrl(endpoint), {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeader(key) },
      body: JSON.stringify({ model, messages: [{ role: "user", content: "Reply with OK." }], max_tokens: 8, temperature: 0 }),
      signal: controller.signal,
    });
    let data = null;
    try { data = await response.json(); } catch (err) { /* some servers answer with plain text */ }
    if (!response.ok) throw new Error(endpointError(data, response));
    const usage = readUsage(data);
    setTestStatus("ok", usage.total
      ? `Connected. Real test: ${formatTokens(usage.prompt)} in · ${formatTokens(usage.cached)} cached · ${formatTokens(usage.completion)} out · ${formatCost(usage.cost) || "cost not reported"}. Save to keep it.`
      : "Connected. This server did not report usage. Save to keep it.");
  } catch (error) {
    const reason = error?.name === "AbortError"
      ? `No answer in ${waitSeconds} seconds. Try again or use Refine Local.`
      : /failed to fetch|networkerror/i.test(error?.message || "")
        ? "No answer. Check the URL and key, and allow this page in the server."
        : error?.message || "The test failed.";
    setTestStatus("bad", reason);
  } finally {
    window.clearTimeout(timer);
    button.disabled = false;
  }
}

function runLocalModelCostTest() {
  const model = getLocalModel();
  const check = runLocalModelCheck(model);
  const cases = runLocalModelCases(model);
  const ok = check.answered === check.total && cases.passed === cases.total;
  setTestStatus(ok ? "ok" : "bad", `${LOCAL_MODEL.name}: ${check.answered}/${check.total} fixed · ${cases.passed}/${cases.total} realistic · ${check.ms} ms · ${check.tokens} local tokens · $0 API cost · no network`);
  toast(ok ? "Refine Local cost and quality tests passed" : "Refine Local missed a test question", { kind: ok ? "good" : "bad" });
}

async function findModels() {
  const { endpoint, key } = formValues();
  if (!endpoint) {
    setTestStatus("bad", "Add an endpoint first.");
    return;
  }
  const button = panel.querySelector("[data-refine-models]");
  button.disabled = true;
  setTestStatus("busy", "Looking for models…");
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15000);
  try {
    const base = endpoint.replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
    const url = `${base}/models`;
    const response = await fetch(url, { headers: authHeader(key), signal: controller.signal });
    let data = null;
    try { data = await response.json(); } catch (err) { /* not every server answers with JSON */ }
    if (!response.ok) throw new Error(endpointError(data, response));
    const list = (Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [])
      .map((item) => item?.id || item?.name || item?.model)
      .filter(Boolean);
    if (!list.length) throw new Error("The server did not list any models.");
    const modelList = panel.querySelector("#refineModelList");
    if (modelList) modelList.innerHTML = list.slice(0, 100).map((id) => `<option value="${esc(id)}"></option>`).join("");
    const modelInput = panel.querySelector("#refineModel");
    if (modelInput && !modelInput.value.trim()) modelInput.value = list[0];
    setTestStatus("ok", `${list.length} model${list.length === 1 ? "" : "s"} found. Pick one, then test.`);
  } catch (error) {
    const reason = error?.name === "AbortError"
      ? "No model list in 15 seconds."
      : /failed to fetch|networkerror/i.test(error?.message || "")
        ? "The model list needs a server that allows this page."
        : error?.message || "The model list failed.";
    setTestStatus("bad", reason);
  } finally {
    window.clearTimeout(timer);
    button.disabled = false;
  }
}


function buildPanel() {
  const host = document.getElementById("refineRoot");
  if (!host) return;
  scrim = document.getElementById("refineScrim");
  panel = document.createElement("aside");
  panel.className = "refine-panel";
  panel.id = "refinePanel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-labelledby", "refineTitle");
  panel.setAttribute("aria-hidden", "true");
  panel.innerHTML = `
    <header class="refine-head">
      <span class="refine-mark">${icon("brain")}</span>
      <div class="refine-brand">
        <b id="refineTitle">Refine AI</b>
        <button class="refine-status" id="refineStatus" type="button">Refine Local</button>
      </div>
      <div class="refine-head-actions">
        <button class="refine-studio-open" type="button" data-refine-studio aria-label="Open Refine AI 6 studio" title="Refine AI 6 studio — models, knowledge, research, tools, memory, training, benchmarks">${icon("layers")}<span>Studio 6</span></button>
        <button class="icon-btn" type="button" data-refine-skills aria-label="Open skills" aria-expanded="false" aria-controls="refineSkills" title="Skills">${icon("wand")}</button>
        <button class="icon-btn" type="button" data-refine-new aria-label="Start a new chat" title="New chat">${icon("refresh")}</button>
        <button class="icon-btn" type="button" data-refine-settings aria-label="Refine AI settings" aria-controls="refineSettings" aria-expanded="false" title="Connection and token settings">${icon("settings")}</button>
        <button class="icon-btn" type="button" data-refine-close aria-label="Close Refine AI">${icon("x")}</button>
      </div>
    </header>
    <div class="refine-context" id="refineContext"></div>
    <div class="refine-tutor" id="refineTutor" hidden></div>
    <div class="refine-tabs" id="refineTabs" role="tablist" aria-label="Chat track">
      <button class="refine-tab" type="button" role="tab" data-track="python" aria-selected="true" aria-controls="refineThread">Python</button>
      <button class="refine-tab" type="button" role="tab" data-track="godot" aria-selected="false" aria-controls="refineThread">Godot</button>
    </div>
    <div class="refine-welcome" id="refineWelcome">
      <span class="refine-welcome-mark">${icon("brain")}</span>
      <h3 id="refineWelcomeTitle">Python copilot</h3>
      <p id="refineWelcomeHint">Python, this page and the code in view. Ask anything, or start with one.</p>
      <div class="refine-cards">
        <button class="refine-card" type="button" data-prompt="Explain this lesson in simple words.">
          <span class="refine-card-ico">${icon("book")}</span><b>Explain this page</b><small>The idea in plain words</small>
        </button>
        <button class="refine-card" type="button" data-prompt="Review my code and find the most likely bug.">
          <span class="refine-card-ico">${icon("bug")}</span><b>Review my code</b><small>Find the likely bug first</small>
        </button>
        <button class="refine-card" type="button" data-prompt="Quiz me on this lesson.">
          <span class="refine-card-ico">${icon("target")}</span><b>Quiz me</b><small>A quick check on this page</small>
        </button>
        <button class="refine-card" type="button" data-prompt="Plan my week.">
          <span class="refine-card-ico">${icon("calendar")}</span><b>Plan my week</b><small>Three realistic sessions</small>
        </button>
        <button class="refine-card" type="button" data-prompt="How can I make my code easier to read?">
          <span class="refine-card-ico">${icon("sparkle")}</span><b>Make it better</b><small>Clean, readable code advice</small>
        </button>
        <button class="refine-card" type="button" data-prompt="Give me one small project idea I can finish in 20 minutes, with three steps.">
          <span class="refine-card-ico">${icon("rocket")}</span><b>Mini project</b><small>A small build for today</small>
        </button>
      </div>
      <span class="refine-memory-chip" id="refineMemory" hidden>${icon("sparkle")} <span>Remembers your last questions</span></span>
    </div>
    <div class="refine-skills" id="refineSkills" hidden>
      <div class="refine-skills-head"><b>${icon("wand")} Skills</b><button class="refine-skill-close" type="button" data-refine-skills-close aria-label="Close skills">${icon("x")}</button></div>
      <div class="refine-skills-grid">
        ${SKILLS.map((skill) => `<button class="refine-skill" type="button" data-skill="${skill.id}">
          <span class="rs-ico">${icon(skill.icon)}</span>
          <span><b>${skill.label}</b><small>${skill.desc}</small></span>
          ${icon("arrow")}
        </button>`).join("")}
      </div>
      <p class="refine-skills-note">${icon("bolt")} Usage fixer keeps answers short and sends only recent turns. Think adds a short plan.</p>
    </div>
    <div class="refine-thread" id="refineThread" aria-live="polite"></div>
    <div class="refine-settings" id="refineSettings" hidden>
      <div class="refine-set-head">${icon("key")} Connect a model <span>optional</span></div>
      <p>Refine Local answers from this course on this computer. Pick a preset for broader answers and image reading. A key is optional for a server on this computer. Everything stays in this browser.</p>
      <label>Preset<select id="refineProvider">
        <option value="">Choose a provider…</option>
        ${PROVIDERS.map((provider) => `<option value="${provider.id}">${esc(provider.label)}</option>`).join("")}
      </select></label>
      <label>Endpoint<input id="refineEndpoint" type="url" autocomplete="off" placeholder="https://…/v1" /></label>
      <label>Model<input id="refineModel" type="text" autocomplete="off" list="refineModelList" placeholder="model id from your provider" /><datalist id="refineModelList"></datalist></label>
      <label>API key <span class="refine-optional">optional for a local server</span><input id="refineKey" type="password" autocomplete="new-password" placeholder="sk-…" /></label>
      <label class="refine-check"><input id="refineThinkingPref" type="checkbox" /> Think before answering <span>slower, more careful</span></label>
      <label>Tutor explanation level<select id="refineTutorLevel">
        ${TUTOR_LEVELS.map((item) => `<option value="${item.id}"${tutorLevel === item.id ? " selected" : ""}>${esc(item.label)} — ${esc(item.hint)}</option>`).join("")}
      </select></label>
      <label class="refine-check"><input id="refineAutoRoutePref" type="checkbox" /> Auto route <span>simple questions stay on Refine Local 6; harder ones use your connected model</span></label>
      <label class="refine-check"><input id="refineLocalFirstPref" type="checkbox" /> Local-first answers <span>course questions run free on this device when a model is connected</span></label>
      <label class="refine-check"><input id="refineWebPref" type="checkbox" /> Web look-up for general facts <span>Wikipedia + dictionary, only when the course cannot match</span></label>
      <div class="refine-memory-row">
        <span>${icon("sparkle")} Memory <b id="refineMemoryState">none yet</b></span>
        <button class="refine-forget" type="button" data-refine-forget title="Clear the last three questions">Forget recent</button>
      </div>
      <div class="refine-long-memory" id="refineLongMemory"></div>
      <div class="refine-memory-row refine-cache-row">
        <span>${icon("copy")} Answer cache <b id="refineCacheState">empty</b></span>
        <button class="refine-forget" type="button" data-refine-clear-cache>Clear</button>
      </div>
      <div class="refine-memory-row refine-model-row">
        <span>${icon("bolt")} Refine Local 6 <b id="refineLocalState">unlimited · $0</b></span>
        <button class="refine-forget" type="button" data-refine-local-test title="Run twelve course questions on this computer">Cost test</button>
      </div>
      <div class="refine-set-actions">
        <button class="btn primary sm" type="button" data-refine-save>${icon("check")} Save</button>
        <button class="chip" type="button" data-refine-test>Test API</button>
        <button class="chip" type="button" data-refine-models>Find models</button>
        <button class="btn ghost sm" type="button" data-refine-clear>Use Refine Local</button>
      </div>
      <p class="refine-set-status" id="refineTestStatus" role="status"></p>
      <p class="refine-set-note"><b>Refine Local 6</b> is a local course model with a reasoning layer, not a large language model. It learns the lesson, term and homework text plus a 4,000-word offline English bank, then adds: multiple-choice solving (matches lesson quizzes, evaluates short Python and GDScript expressions such as 7 / 2, and picks from the course answer when one option is clearly supported); page awareness (it reads the open lesson, homework or module by title, goal and steps); repeat and correction handling (“say that again” repeats the last answer, “I didn't say that” recovers the earlier question); a safe Python-subset tracer for “what does this code print?” questions; step-by-step maths, percentages, averages, area, speed and linear equations; number sequences and simple logic; task and revision plans; clarification when a request is incomplete; and a self-check label on answers. It repairs common typos, follows a short follow-up, compares terms, builds how-to steps with code and finds homework. It adds checked extra concepts and recipes for common tasks, and explains Python, Godot, C++ and Java errors. It also suggests a small mini project with three steps, offers a Regenerate button on the latest answer, and shows short next-question chips after each reply. Long-term memory keeps preferences, facts, project notes and conversation summaries on this device; every item is visible and can be forgotten. If it cannot match a question to a lesson or the word bank, it says so instead of guessing. It has no answer cap, cannot see images and costs $0. Web look-up is optional: when it is on and the course has no match, the cleaned subject goes to a dictionary or Wikipedia, and the answer says so.</p>
      <p class="refine-set-note">Usage fixer is always on: page text only when asked, code only for code questions, recent turns only, short replies. <b>Auto route</b> keeps simple questions on Refine Local 6 for $0 and sends only harder ones to your connected model. For general chat with a real local language model, open <b>Refine AI 6</b> in the sidebar and download the built-in model in <b>Models</b>; the built-in engine loads the model only when needed and unloads it when idle. On OpenRouter, a model id that ends in <code>:free</code> costs nothing but has daily limits; a local server has no per-token cost.</p>
      <p class="refine-set-note">Python and Godot keep separate chats. An identical question reuses a saved answer for six hours, with no new request or cost; a different question still bills. Chat text, memory and cached answers stay in this browser; New chat clears the active tab. A backup does not include the key.</p>
      <p class="refine-set-note">Only the endpoint receives your prompt and image. A local llama.cpp server at <code>http://localhost:8080/v1</code> allows this page by default; other servers must allow this page's address (CORS). A plain <code>http://</code> endpoint is allowed only on this computer. With Web look-up on, a question that the course cannot match sends only its cleaned subject to a public dictionary or Wikipedia; identity questions and personal details never leave this computer.</p>
    </div>
    <div class="refine-compose">
      <div class="refine-attach" id="refineAttach" hidden></div>
      <div class="refine-box">
        <textarea id="refineInput" rows="1" maxlength="2000" placeholder="Ask about this page…" aria-label="Message Refine AI"></textarea>
        <div class="refine-box-foot">
          <div class="refine-tools">
            <button class="refine-tool" id="refineImage" type="button" aria-label="Attach an image" title="Attach an image">${icon("image")}</button>
            <button class="refine-tool" id="refineSearch" type="button" aria-label="Search this site" title="Search this site">${icon("globe")}</button>
            <button class="refine-tool" id="refineHelp" type="button" aria-label="What can Refine AI do?" title="What can Refine AI do?">${icon("help")}</button>
          </div>
          <div class="refine-box-right">
            <button class="refine-think" id="refineThinking" type="button" aria-pressed="${config.thinking}" aria-label="Think before answering" title="Think before answering">${icon("bulb")}</button>
            <button class="refine-stop" id="refineStop" type="button" aria-label="Stop generating" title="Stop generating" hidden>${icon("stop")}<span>Stop</span></button>
            <button class="refine-send" id="refineSend" type="button" aria-label="Send message" title="Send">${icon("send")}</button>
          </div>
        </div>
      </div>
      <button class="refine-usage" id="refineUsage" type="button" aria-expanded="false" aria-controls="refineUsagePanel" title="This chat's usage">
        <span class="refine-usage-label">${icon("bolt")} Usage</span>
        <span class="refine-tokens" id="refineTokens">0 tokens · no cost</span>
        ${icon("chevron")}
      </button>
      <div class="refine-usage-card" id="refineUsagePanel" hidden>
        <div class="refine-usage-head"><b class="refine-fixer" id="refineFixer">${icon("bolt")} Usage fixer</b><span>always on</span></div>
        <div class="refine-usage-grid">
          <span>Input</span><b id="refineUsageIn">0</b>
          <span>Cached input</span><b id="refineUsageCached">0</b>
          <span>Cache write</span><b id="refineUsageWrite">0</b>
          <span>Output</span><b id="refineUsageOut">0</b>
          <span>Cost</span><b id="refineUsageCost">$0</b>
        </div>
        <p id="refineUsageNote">No API tokens yet. Refine Local is free.</p>
        <p class="refine-usage-saved" id="refineUsageSaved" hidden></p>
        <p class="refine-usage-saved" id="refineUsageLocal" hidden></p>
      </div>
      <input id="refineFile" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden />
    </div>`;
  host.appendChild(panel);
  thread = panel.querySelector("#refineThread");
  input = panel.querySelector("#refineInput");
  settingsPanel = panel.querySelector("#refineSettings");
  const fileInput = panel.querySelector("#refineFile");

  panel.querySelector("[data-refine-close]").addEventListener("click", closeRefine);
  panel.querySelector("[data-refine-studio]").addEventListener("click", async () => {
    try {
      // Loaded on demand so the heavier studio modules do not slow app boot.
      const { openStudio } = await import("./refine6/studio.js");
      const licence = await import("./licence.js");
      const go = () => { closeRefine(); openStudio(); };
      if (licence.refineLicenceUnlocked()) go();
      else licence.openLicenceGate({ onUnlock: go, reason: "studio" });
    } catch (error) {
      toast(`The Refine AI 6 studio could not open. ${error?.message || ""}`.trim(), { kind: "bad" });
    }
  });
  panel.querySelector("[data-refine-new]").addEventListener("click", () => {
    if (busy) return;
    welcome();
    toggleSkills(false);
    toggleUsage(false);
    toast(`New ${TRACK_LABEL[activeTrack]} chat`, { kind: "" });
  });
  panel.querySelectorAll("#refineTabs [data-track]").forEach((button) => button.addEventListener("click", () => switchTrack(button.dataset.track)));
  panel.querySelector("#refineTabs").addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const target = event.key === "Home" ? "python" : event.key === "End" ? "godot" : activeTrack === "python" ? "godot" : "python";
    if (switchTrack(target)) {
      tone("tab");
      panel.querySelector(`#refineTabs [data-track="${target}"]`)?.focus();
    }
  });
  panel.querySelector("[data-refine-clear-cache]").addEventListener("click", () => { clearAnswerCache(); toast("Cached answers cleared", { kind: "" }); });
  panel.querySelector("[data-refine-forget]").addEventListener("click", () => { forgetMemory(); toast("Recent questions cleared", { kind: "" }); });
  panel.addEventListener("click", (event) => {
    const tutorAction = event.target.closest?.("[data-tutor-action]");
    if (tutorAction) {
      runTutorAction(tutorAction.dataset.tutorAction);
      return;
    }
    const tutorLevelButton = event.target.closest?.("[data-tutor-level]");
    if (tutorLevelButton) {
      setTutorLevel(tutorLevelButton.dataset.tutorLevel);
      return;
    }
    const one = event.target.closest?.("[data-forget-long]");
    if (one) {
      forgetLongMemory(one.dataset.forgetLong);
      renderMemory();
      toast("Memory removed", { kind: "" });
      return;
    }
    if (event.target.closest?.("[data-forget-long-all]")) {
      clearLongMemory();
      renderMemory();
      toast("Long-term memory cleared", { kind: "" });
    }
  });
  panel.querySelector("[data-refine-local-test]").addEventListener("click", runLocalModelCostTest);
  panel.querySelector("[data-refine-settings]").addEventListener("click", (event) => {
    toggleSettings();
    if (settingsPanel.hidden) event.currentTarget.focus();
  });
  panel.querySelector("[data-refine-skills]").addEventListener("click", (event) => {
    toggleSkills();
    if (panel.querySelector("#refineSkills").hidden) event.currentTarget.focus();
  });
  panel.querySelector("[data-refine-skills-close]").addEventListener("click", () => {
    toggleSkills(false);
    panel.querySelector("[data-refine-skills]")?.focus();
  });
  panel.querySelector("#refineStatus").addEventListener("click", () => toggleSettings(true));
  panel.querySelectorAll("[data-skill]").forEach((button) => button.addEventListener("click", () => runSkill(button.dataset.skill)));
  panel.querySelectorAll("[data-skill-prompt]").forEach((button) => button.addEventListener("click", () => runSkill(button.dataset.skillPrompt)));
  panel.querySelector("#refineThinking").addEventListener("click", toggleThought);
  panel.querySelector("#refineHelp").addEventListener("click", () => {
    addMessage("assistant", "Ask me to **explain the current page**, **review your code**, **write a small script**, **build a mini project**, **quiz you**, **search the site**, or **plan your week**. **Refine Local 6** answers from this course and a 4,000-word offline dictionary on this computer for $0, with no answer cap. Use **Regenerate** on the latest answer and the **Ask next** chips to keep going. It can solve multiple-choice questions, read the open lesson page, repeat or correct its last answer, trace short Python snippets, solve step-by-step maths, sequences and simple logic, build plans, explain errors and check its own answers. It remembers preferences, facts and project notes in a transparent long-term memory you can edit or forget. Ask two questions and it answers both. For general questions, **Refine AI 6** in the sidebar uses a real local language model with the built-in engine. **Web look-up** can add a labelled dictionary or Wikipedia fact when the course has no match; turn it off in settings. Use the picture button for screenshots; image reading needs a connected model. **Think** asks for a short plan. The **Python** and **Godot** tabs keep separate chats. The **usage fixer** is always on, and a repeated question reuses the saved answer for six hours with no new cost. Every answer shows its real tokens and cost. The key stays in this browser.", { local: true, tokens: 0 });
    renderThread();
    renderUsage();
    renderWelcome();
  });
  panel.querySelector("#refineImage").addEventListener("click", () => fileInput.click());
  panel.querySelector("#refineSearch").addEventListener("click", () => {
    input.value = "Search this site for ";
    updateComposer();
    input.focus();
    toggleSkills(false);
  });
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      attachment = await readImage(file);
      renderAttachment();
      updateComposer();
    } catch (error) {
      toast(error.message, { kind: "bad" });
    } finally {
      fileInput.value = "";
    }
  });
  panel.querySelector("#refineSend").addEventListener("click", () => send());
  panel.querySelector("#refineStop")?.addEventListener("click", stopGeneration);
  panel.querySelector("#refineTutorLevel")?.addEventListener("change", (event) => setTutorLevel(event.target.value));
  panel.querySelector("#refineUsage").addEventListener("click", () => toggleUsage());
  input.addEventListener("input", updateComposer);
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      send();
    }
  });
  panel.querySelector("[data-refine-save]").addEventListener("click", () => {
    config = {
      endpoint: panel.querySelector("#refineEndpoint").value.trim(),
      model: panel.querySelector("#refineModel").value.trim(),
      key: panel.querySelector("#refineKey").value.trim(),
      thinking: panel.querySelector("#refineThinkingPref").checked,
      localFirst: panel.querySelector("#refineLocalFirstPref").checked,
      autoRoute: panel.querySelector("#refineAutoRoutePref").checked,
      web: panel.querySelector("#refineWebPref").checked,
    };
    if (!endpointAllowed(config.endpoint)) {
      toast("Use https:// for a remote endpoint. http:// is allowed only for localhost or 127.0.0.1.", { kind: "bad" });
      return;
    }
    saveConfig();
    setStatus();
    applyModeUi();
    const ready = remoteReady();
    const localModel = isLocalEndpoint(config.endpoint);
    const hasKey = Boolean(config.key);
    const needsKey = Boolean(config.endpoint.trim() && config.model.trim() && !ready);
    toggleSettings(false);
    toast(ready
      ? (localModel && config.autoRoute
        ? `${config.model} saved. Auto route: simple questions stay on ${LOCAL_MODEL.name}.`
        : hasKey ? `Connected to ${config.model}` : `${config.model} saved. No key needed for this endpoint.`)
      : needsKey ? "Saved. Add an API key to connect." : "Saved. Add an endpoint and a model to use it.", { kind: ready ? "good" : "warn" });
  });
  panel.querySelector("#refineThinkingPref").addEventListener("change", (event) => {
    config = { ...config, thinking: event.target.checked };
    saveConfig();
    applyModeUi();
  });
  panel.querySelector("#refineLocalFirstPref").addEventListener("change", (event) => {
    config = { ...config, localFirst: event.target.checked };
    saveConfig();
  });
  panel.querySelector("#refineAutoRoutePref").addEventListener("change", (event) => {
    config = { ...config, autoRoute: event.target.checked };
    saveConfig();
    setStatus();
  });
  panel.querySelector("#refineProvider").addEventListener("change", (event) => {
    const provider = PROVIDERS.find((item) => item.id === event.target.value);
    if (!provider) return;
    panel.querySelector("#refineEndpoint").value = provider.endpoint;
    panel.querySelector("#refineModel").value = provider.model;
    const keyInput = panel.querySelector("#refineKey");
    keyInput.placeholder = provider.local ? "not needed on this computer" : "sk-…";
    setTestStatus("", "");
    (provider.local ? panel.querySelector("#refineModel") : keyInput).focus();
    toast(provider.endpoint ? `${provider.label} filled.` : "Custom endpoint. Type the base URL.", { kind: "" });
  });
  panel.querySelector("[data-refine-test]").addEventListener("click", testConnection);
  panel.querySelector("[data-refine-models]").addEventListener("click", findModels);
  panel.querySelector("[data-refine-clear]").addEventListener("click", () => {
    config = { endpoint: "", model: "", key: "", thinking: config.thinking, web: config.web, localFirst: config.localFirst, autoRoute: config.autoRoute };
    saveConfig();
    applyModeUi();
    panel.querySelector("#refineEndpoint").value = "";
    panel.querySelector("#refineModel").value = "";
    panel.querySelector("#refineKey").value = "";
    panel.querySelector("#refineProvider").value = "";
    panel.querySelector("#refineKey").placeholder = "sk-…";
    const modelList = panel.querySelector("#refineModelList");
    if (modelList) modelList.innerHTML = "";
    setStatus();
    toast("Using Refine Local", { kind: "" });
  });
  panel.querySelectorAll(".refine-card").forEach((button) => {
    button.addEventListener("click", () => send(button.dataset.prompt));
  });
  scrim?.addEventListener("click", closeRefine);
  setStatus();
  startChat();
}

function onKey(event) {
  if (event.key === "Escape" && panel?.classList.contains("open")) {
    event.preventDefault();
    closeRefine();
  }
}

export function openRefine(options = {}) {
  // The AI section is gated: the panel opens only after the account's licence key is entered.
  import("./licence.js").then(({ openLicenceGate, refineLicenceUnlocked }) => {
    const go = () => openRefinePanelNow(options);
    if (refineLicenceUnlocked()) go();
    else openLicenceGate({ onUnlock: go });
  }).catch((error) => {
    toast(`Refine AI needs its licence check. ${error?.message || ""}`.trim(), { kind: "bad" });
  });
}

function openRefinePanelNow(options = {}) {
  if (!panel) buildPanel();
  if (!panel) return;
  lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  document.body.classList.add("refine-open");
  panel.classList.add("open");
  panel.setAttribute("aria-hidden", "false");
  const targetTrack = contextTrack();
  if (targetTrack !== activeTrack) switchTrack(targetTrack, { force: true });
  if (!untrap) untrap = trap(panel);
  if (scrim) scrim.hidden = false;
  const opener = document.getElementById("refineBtn");
  const side = document.getElementById("refineSideBtn");
  opener?.setAttribute("aria-expanded", "true");
  side?.setAttribute("aria-expanded", "true");
  setStatus();
  // The 1 MB word bank is optional. Load it on first open, not at boot.
  loadOfflineWords(getLocalModel()).then(() => {
    setStatus();
    paintLocalState();
  }).catch(() => paintLocalState(true));
  renderContext();
  renderTutorBar();
  applyModeUi();
  if (options.prompt) {
    input.value = options.prompt;
    updateComposer();
    input.focus();
  } else {
    window.setTimeout(() => input?.focus(), 60);
  }
  if (!listening) {
    document.addEventListener("keydown", onKey);
    listening = true;
  }
  if (typeof options.image === "string") {
    attachment = { dataUrl: options.image, name: "Attached image" };
    renderAttachment();
  }
}

export function closeRefine() {
  if (!panel) return;
  if (untrap) { untrap(); untrap = null; }
  panel.classList.remove("open");
  panel.setAttribute("aria-hidden", "true");
  document.body.classList.remove("refine-open");
  if (scrim) scrim.hidden = true;
  document.getElementById("refineBtn")?.setAttribute("aria-expanded", "false");
  document.getElementById("refineSideBtn")?.setAttribute("aria-expanded", "false");
  if (listening) {
    document.removeEventListener("keydown", onKey);
    listening = false;
  }
  toggleSettings(false);
  toggleSkills(false);
  toggleUsage(false);
  if (lastFocus && lastFocus.isConnected) lastFocus.focus({ preventScroll: true });
  lastFocus = null;
}
