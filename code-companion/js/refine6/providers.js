// Refine AI 6 — model provider adapters.
// One OpenAI-compatible interface for the built-in native engine ("native"),
// llama.cpp server, LM Studio, OpenAI, OpenRouter and other compatible APIs.
// Every number and capability comes from the server or from measured time.
// Missing metadata stays null/false. Nothing here fakes a response.
import { invoke as desktopInvoke, isDesktop } from "../cc/bridge.js";
import { redactSecrets } from "./studio-helpers.js";

// External, user-configured providers. The built-in native engine is the
// default and is not listed here: it is managed by Refine AI 6 itself.
export const PROVIDER_KINDS = [
  { id: "llamacpp", label: "llama.cpp server (external)", defaultEndpoint: "http://localhost:8080/v1", local: true, keyOptional: true },
  { id: "lmstudio", label: "LM Studio (this computer)", defaultEndpoint: "http://localhost:1234/v1", local: true, keyOptional: true },
  { id: "openai", label: "OpenAI", defaultEndpoint: "https://api.openai.com/v1", local: false, keyOptional: false },
  { id: "openrouter", label: "OpenRouter", defaultEndpoint: "https://openrouter.ai/api/v1", local: false, keyOptional: false },
  { id: "custom", label: "Other OpenAI-compatible API", defaultEndpoint: "", local: false, keyOptional: false },
];

const KIND_BY_ID = Object.fromEntries(PROVIDER_KINDS.map((kind) => [kind.id, kind]));

const CAPABILITIES = {
  native: { streaming: true, tools: true, embeddings: false, unload: false, modelDiscovery: false, running: false },
  llamacpp: { streaming: true, tools: true, embeddings: true, unload: false, modelDiscovery: true, running: false },
  lmstudio: { streaming: true, tools: true, embeddings: true, unload: false, modelDiscovery: true, running: false },
  openai: { streaming: true, tools: true, embeddings: true, unload: false, modelDiscovery: true, running: false },
  // OpenRouter serves chat completions. It has no embeddings route.
  openrouter: { streaming: true, tools: true, embeddings: false, unload: false, modelDiscovery: true, running: false },
  custom: { streaming: true, tools: true, embeddings: true, unload: false, modelDiscovery: true, running: false },
};

function isLocalHost(host) {
  const h = String(host || "").toLowerCase();
  if (!h) return false;
  if (h === "localhost" || h === "127.0.0.1" || h === "::1" || h === "[::1]") return true;
  if (h.endsWith(".local")) return true;
  return /^(10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(h);
}

/** Name the server family from its endpoint. */
export function detectProvider(endpoint) {
  let url;
  try {
    url = new URL(String(endpoint || "").trim());
  } catch {
    return "custom";
  }
  const host = url.hostname.toLowerCase();
  if (host === "openrouter.ai") return "openrouter";
  if (host === "api.openai.com" || host.endsWith(".openai.com")) return "openai";
  if (isLocalHost(host)) {
    if (url.port === "8080" || /llama/.test(host)) return "llamacpp";
    if (url.port === "1234" || /lm-?studio/.test(host)) return "lmstudio";
  }
  return "custom";
}

/** Base URL for OpenAI-compatible routes. */
function openAiBase(endpoint) {
  const raw = String(endpoint || "").trim().replace(/\/+$/, "");
  if (!raw) return "";
  return raw.replace(/\/chat\/completions$/i, "");
}

function providerError(message, code, extra = {}) {
  // Server replies and network errors can echo a key back; redact it before
  // the message is stored or shown.
  const error = new Error(redactSecrets(message));
  error.code = code;
  Object.assign(error, extra);
  return error;
}

function cancelledError() {
  return providerError("The request was stopped.", "cancelled");
}

function isAbort(error, signal) {
  return Boolean(signal?.aborted) || error?.name === "AbortError" || error?.code === "ABORT_ERR";
}

function clock() {
  return typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now();
}

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function authHeaders(apiKey) {
  const key = String(apiKey || "").trim();
  return key ? { Authorization: `Bearer ${key}` } : {};
}

function jsonHeaders(apiKey) {
  return { "Content-Type": "application/json", ...authHeaders(apiKey) };
}

/** Pull a short message out of an OpenAI-style error body. */
function errorMessageFromText(text, status) {
  const raw = String(text || "").trim();
  if (!raw) return `HTTP ${status}`;
  try {
    const data = JSON.parse(raw);
    const value = data?.error?.message ?? data?.error ?? data?.message ?? data?.detail;
    if (typeof value === "string" && value.trim()) return redactSecrets(value.trim()).slice(0, 400);
    if (value && typeof value === "object" && typeof value.message === "string") return redactSecrets(value.message).slice(0, 400);
  } catch { /* not JSON */ }
  return redactSecrets(raw).slice(0, 300);
}

function parseJsonSafe(value) {
  if (typeof value !== "string") return value;
  const text = value.trim();
  if (!text) return "";
  try { return JSON.parse(text); } catch { return text; }
}

function plainText(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((part) => {
      if (typeof part === "string") return part;
      if (part && part.type === "text") return String(part.text || "");
      return "";
    }).join("");
  }
  if (content === null || content === undefined) return "";
  return String(content);
}

function normaliseUsage(source) {
  const num = (value) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : 0);
  const prompt = num(source?.prompt_tokens ?? source?.prompt_eval_count);
  const completion = num(source?.completion_tokens ?? source?.eval_count);
  const total = num(source?.total_tokens) || prompt + completion;
  return { prompt, completion, total };
}

function normaliseToolCall(call, index = 0) {
  if (!call || typeof call !== "object") return null;
  const fn = call.function && typeof call.function === "object" ? call.function : call;
  const name = String(fn.name || "").trim();
  if (!name) return null;
  const rawArgs = fn.arguments ?? fn.args ?? {};
  let args = parseJsonSafe(rawArgs);
  if (!args || typeof args !== "object" || Array.isArray(args)) args = {};
  return { id: String(call.id || `call_${index}`), name, arguments: args };
}

/** Read a fetch Response body as text lines. Works with WHATWG streams and async iterables. */
async function* responseLines(response, signal) {
  const body = response?.body;
  if (!body) {
    const text = typeof response?.text === "function" ? await response.text() : "";
    for (const line of String(text).split(/\r?\n/)) yield line.replace(/\r$/, "");
    return;
  }
  const decoder = new TextDecoder();
  let buffer = "";
  const flushLines = function* () {
    let index;
    while ((index = buffer.indexOf("\n")) >= 0) {
      yield buffer.slice(0, index).replace(/\r$/, "");
      buffer = buffer.slice(index + 1);
    }
  };
  if (typeof body.getReader === "function") {
    const reader = body.getReader();
    try {
      while (true) {
        if (signal?.aborted) throw cancelledError();
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        yield* flushLines();
      }
    } finally {
      try { reader.releaseLock?.(); } catch { /* ignore */ }
    }
  } else if (typeof body[Symbol.asyncIterator] === "function") {
    for await (const chunk of body) {
      if (signal?.aborted) throw cancelledError();
      buffer += typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
      yield* flushLines();
    }
  } else if (typeof response.text === "function") {
    buffer += await response.text();
  }
  buffer += decoder.decode();
  yield* flushLines();
  if (buffer.trim()) yield buffer.replace(/\r$/, "");
}

/** Iterate server-sent events and yield each JSON payload. */
async function* sseEvents(response, signal) {
  let data = [];
  const flush = function* (payloadLines) {
    if (!payloadLines.length) return;
    const text = payloadLines.join("\n").trim();
    if (!text || text === "[DONE]") return;
    try {
      yield JSON.parse(text);
    } catch {
      // Some servers send a bare JSON line without the "data:" prefix. Ignore noise.
    }
  };
  for await (const line of responseLines(response, signal)) {
    if (line.startsWith("data:")) {
      data.push(line.slice(5).replace(/^ /, ""));
      continue;
    }
    if (line.trim() === "") {
      yield* flush(data);
      data = [];
      continue;
    }
    if (line.startsWith(":")) continue; // SSE comment
  }
  yield* flush(data);
}

async function fetchJson(fetchImpl, url, init, signal) {
  const sig = signal || init?.signal;
  let response;
  try {
    response = await fetchImpl(url, { ...init, signal: sig });
  } catch (error) {
    if (isAbort(error, sig)) throw cancelledError();
    throw providerError("Could not reach the server. Check the endpoint and that it is running.", "network", { cause: String(error?.message || error) });
  }
  let text = "";
  try {
    text = await response.text();
  } catch (error) {
    if (isAbort(error, sig)) throw cancelledError();
    throw providerError("The connection was interrupted while reading the reply.", "network", { cause: String(error?.message || error) });
  }
  if (!response.ok) {
    throw providerError(errorMessageFromText(text, response.status), "http", { status: response.status });
  }
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* keep null */ }
  return { response, data, text };
}

function numOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function capabilitiesFromList(list) {
  const set = new Set((Array.isArray(list) ? list : []).map((item) => String(item).toLowerCase()));
  return {
    tools: set.has("tools") || set.has("function-calling"),
    vision: set.has("vision"),
    thinking: set.has("thinking"),
    embedding: set.has("embedding") || set.has("embeddings"),
    completion: set.has("completion") || (!set.has("embedding") && !set.has("embeddings") && set.size > 0),
  };
}

function emptyModel(id, extra = {}) {
  return {
    id: String(id || ""),
    name: String(extra.name || id || ""),
    sizeBytes: extra.sizeBytes ?? null,
    family: extra.family ?? null,
    parameterSize: extra.parameterSize ?? null,
    quantization: extra.quantization ?? null,
    contextLength: extra.contextLength ?? null,
    capabilities: {
      tools: false, vision: false, thinking: false, embedding: false, completion: true,
      ...(extra.capabilities || {}),
    },
  };
}

/** True only for loopback hosts. LAN and private addresses never get this flag. */
function strictLocalHost(url) {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

/** Real Tauri bridge only (not the browser preview shim). */
function tauriBridgeInvoke() {
  // Use the Rust bridge whenever the desktop shell (or its preview shim) is
  // present, so remote provider calls never depend on browser fetch or CORS.
  if (!isDesktop()) return null;
  return (command, payload) => desktopInvoke(command, payload);
}

function headerObject(headers) {
  const out = {};
  if (!headers) return out;
  if (typeof headers.forEach === "function" && !Array.isArray(headers)) {
    headers.forEach((value, key) => {
      if (value !== undefined && value !== null) out[String(key)] = String(value);
    });
    return out;
  }
  if (Array.isArray(headers)) {
    for (const pair of headers) if (pair && pair.length >= 2) out[String(pair[0])] = String(pair[1]);
    return out;
  }
  if (typeof headers === "object") {
    for (const [key, value] of Object.entries(headers)) {
      if (value !== undefined && value !== null) out[key] = String(value);
    }
  }
  return out;
}

export function createProvider(config = {}, { fetchImpl, invoke } = {}) {
  const endpoint = String(config.endpoint || "").trim();
  const requestedKind = String(config.kind || "").trim();
  let kind = requestedKind === "native"
    ? "native"
    : (KIND_BY_ID[requestedKind] ? requestedKind : detectProvider(endpoint));
  // The endpoint host wins over a stale or generic saved kind for the two
  // well-known cloud services, so answers and labels never name the wrong
  // provider (for example a custom entry that points at OpenRouter).
  if (kind !== "native") {
    const hostKind = detectProvider(endpoint);
    if (hostKind === "openai" || hostKind === "openrouter") kind = hostKind;
  }
  const meta = kind === "native"
    ? { label: "built-in engine (llama.cpp)" }
    : (KIND_BY_ID[kind] || KIND_BY_ID.custom);
  const apiKey = String(config.apiKey || "").trim();
  const model = String(config.model || "").trim();
  const contextTokens = clampNumber(config.contextTokens, 512, 65536, 8192);
  const bridgeInvoke = typeof invoke === "function" ? invoke : tauriBridgeInvoke();
  // The webview CSP and CORS block most model endpoints. In the desktop app,
  // remote requests go through the guarded Rust bridge (`refine_http`), which
  // also keeps API keys out of page scripts. Local servers try direct fetch
  // first so token streaming stays live, then fall back to the bridge.
  const bridgeFetch = async (url, init = {}) => {
    const signal = init.signal;
    if (signal?.aborted) throw cancelledError();
    const payload = {
      url,
      method: String(init.method || "GET").toUpperCase(),
      headers: headerObject(init.headers),
      timeoutMs: /chat|generate|completions|embedding/i.test(url) ? 180000 : 20000,
      maxBytes: 2000000,
      allowLocal: strictLocalHost(url),
    };
    if (init.body !== undefined && init.body !== null) {
      payload.body = typeof init.body === "string" ? init.body : String(init.body);
    }
    let out;
    try {
      if (!bridgeInvoke) throw new Error("The desktop bridge is not available.");
      const call = Promise.resolve().then(() => bridgeInvoke("refine_http", payload));
      if (signal) {
        const aborted = new Promise((_, reject) => {
          signal.addEventListener("abort", () => reject(Object.assign(new Error("Aborted"), { name: "AbortError" })), { once: true });
        });
        out = await Promise.race([call, aborted]);
      } else {
        out = await call;
      }
    } catch (error) {
      if (error?.name === "AbortError" || signal?.aborted) throw cancelledError();
      let message = "";
      if (error && typeof error === "object") message = String(error.message || error.code || "");
      else {
        message = String(error || "");
        try {
          const parsed = JSON.parse(message);
          if (parsed && typeof parsed === "object") message = String(parsed.message || parsed.code || message);
        } catch { /* plain text error */ }
      }
      throw providerError(message || "The desktop network request failed.", "network");
    }
    if (!out || typeof out !== "object") throw providerError("The desktop network bridge returned an empty reply.", "network");
    const status = Number(out.status) || 0;
    const bodyText = String(out.body ?? "");
    return {
      ok: out.ok === true || (out.ok === undefined && status >= 200 && status < 300),
      status,
      headers: {},
      body: null,
      text: async () => bodyText,
      json: async () => JSON.parse(bodyText),
    };
  };
  const callFetch = (url, init = {}) => {
    const local = strictLocalHost(url);
    if (bridgeInvoke && !fetchImpl && !local) return bridgeFetch(url, init);
    const impl = fetchImpl || globalThis.fetch;
    if (typeof impl !== "function") {
      if (bridgeInvoke && !fetchImpl) return bridgeFetch(url, init);
      return Promise.reject(providerError("Fetch is not available in this context.", "network"));
    }
    if (bridgeInvoke && !fetchImpl && local) {
      return Promise.resolve().then(() => impl(url, init)).catch((error) => {
        if (isAbort(error, init.signal)) throw cancelledError();
        if (error?.code || error?.ok || error?.status) throw error;
        return bridgeFetch(url, init);
      });
    }
    // Abort errors from fetch have no `.code`, so give them the contract code.
    return Promise.resolve().then(() => impl(url, init)).catch((error) => {
      if (isAbort(error, init.signal)) throw cancelledError();
      throw error;
    });
  };
  const capabilities = { ...(CAPABILITIES[kind] || CAPABILITIES.custom) };
  const requiresEndpoint = () => {
    if (!endpoint) throw providerError("Add a provider endpoint first.", "invalid");
    return endpoint;
  };
  const requireModel = () => {
    if (!model) throw providerError("Choose a model first.", "invalid");
    return model;
  };
  const openAiUrl = (path) => `${openAiBase(requiresEndpoint())}${path}`;

  async function health() {
    const started = clock();
    try {
      requiresEndpoint();
      const response = await callFetch(openAiUrl("/models"), { method: "GET", headers: { Accept: "application/json", ...authHeaders(apiKey) } });
      const latencyMs = Math.round(clock() - started);
      if (!response.ok) {
        return { ok: false, kind, latencyMs, error: `The server answered HTTP ${response.status}.` };
      }
      return { ok: true, kind, latencyMs };
    } catch (error) {
      const latencyMs = Math.round(clock() - started);
      if (error?.code === "invalid") return { ok: false, kind, latencyMs, error: error.message };
      const detail = error?.message ? `: ${error.message}` : "";
      return { ok: false, kind, latencyMs, error: `Could not reach the server. Check the endpoint and that it is running${detail}` };
    }
  }

  async function listModels() {
    requiresEndpoint();
    const url = openAiUrl("/models");
    const response = await callFetch(url, { method: "GET", headers: { Accept: "application/json", ...authHeaders(apiKey) } });
    const text = await response.text().catch(() => "");
    if (!response.ok) throw providerError(errorMessageFromText(text, response.status), "http", { status: response.status });
    let data = null;
    try { data = JSON.parse(text || "{}"); } catch { data = null; }
    const rows = Array.isArray(data?.data) ? data.data : Array.isArray(data?.models) ? data.models : [];
    return rows.map((row) => {
      const id = String(row?.id || row?.name || row?.model || "").trim();
      if (!id) return null;
      const type = String(row?.type || row?.object_type || "").toLowerCase();
      const caps = { tools: false, vision: false, thinking: false, embedding: false, completion: true };
      if (type === "embeddings" || type === "embedding") { caps.embedding = true; caps.completion = false; }
      if (type === "vlm") caps.vision = true;
      if (row?.capabilities && typeof row.capabilities === "object") {
        Object.assign(caps, capabilitiesFromList(Object.entries(row.capabilities).filter(([, v]) => v).map(([k]) => k)));
        caps.completion = row.capabilities.completion !== false;
      }
      return emptyModel(id, {
        name: row.name || id,
        sizeBytes: numOrNull(row.size ?? row.size_bytes),
        family: row.family ?? null,
        parameterSize: row.parameter_size ?? null,
        quantization: row.quantization ?? row.quantization_level ?? null,
        contextLength: numOrNull(row.context_length ?? row.meta?.n_ctx_train ?? row.max_context_length),
        capabilities: caps,
      });
    }).filter(Boolean);
  }

  async function openAiChat({ model: modelName, messages, temperature, maxTokens, tools, toolChoice, signal, shouldStream, onToken, format, options }) {
    const body = {
      model: modelName,
      messages: toOpenAiMessages(messages),
      stream: shouldStream,
      max_tokens: Math.round(clampNumber(maxTokens, 8, 32768, 512)),
      temperature: Number.isFinite(Number(temperature)) ? Number(temperature) : 0.5,
    };
    if (shouldStream) body.stream_options = { include_usage: true };
    if (format === "json") body.response_format = { type: "json_object" };
    if (Array.isArray(tools) && tools.length) {
      body.tools = tools.map((tool) => (tool.type === "function" ? tool : { type: "function", function: tool }));
      if (toolChoice !== undefined && toolChoice !== null) body.tool_choice = toolChoice;
    }
    if (kind === "native") {
      // The built-in worker runs with --reasoning-budget 768. Normal requests
      // opt out of thinking unless the caller enables it for this request.
      body.chat_template_kwargs = { enable_thinking: false };
    }
    if (options && typeof options === "object") {
      for (const [key, value] of Object.entries(options)) {
        if (value !== undefined) body[key] = value;
      }
    }
    const started = clock();
    let response;
    try {
      response = await callFetch(openAiUrl("/chat/completions"), {
        method: "POST",
        headers: { ...jsonHeaders(apiKey), Accept: shouldStream ? "text/event-stream" : "application/json" },
        body: JSON.stringify(body),
        signal,
      });
    } catch (error) {
      if (error?.code) throw error;
      if (isAbort(error, signal)) throw cancelledError();
      throw providerError("Could not reach the model endpoint. Check the URL and your connection.", "network", { cause: String(error?.message || error) });
    }
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw providerError(errorMessageFromText(text, response.status), "http", { status: response.status });
    }
    let textOut = "";
    let finishReason = "";
    let usage = { prompt: 0, completion: 0, total: 0 };
    let firstTokenMs = null;
    let responseModel = modelName;
    let rawToolCalls = [];
    const noteToken = (delta) => {
      if (!delta) return;
      if (firstTokenMs === null) firstTokenMs = Math.round(clock() - started);
      textOut += delta;
      if (typeof onToken === "function") {
        try { onToken(delta); } catch { /* ignore listener errors */ }
      }
    };
    if (!shouldStream) {
      let data = null;
      let readError = null;
      try { data = await response.json(); } catch (error) { readError = error; data = null; }
      if (isAbort(readError, signal)) throw cancelledError();
      if (!data) throw providerError("The server sent an empty or invalid JSON reply.", "http", { status: response.status });
      const choice = Array.isArray(data.choices) ? data.choices[0] : null;
      const message = choice?.message || {};
      const content = plainText(message.content);
      if (content) noteToken(content);
      rawToolCalls = Array.isArray(message.tool_calls) ? message.tool_calls : [];
      finishReason = String(choice?.finish_reason || (rawToolCalls.length ? "tool_calls" : "stop"));
      usage = normaliseUsage(data.usage);
      responseModel = String(data.model || modelName);
    } else {
      const toolAcc = new Map();
      let sawEvent = false;
      try {
        for await (const chunk of sseEvents(response, signal)) {
          sawEvent = true;
          if (chunk?.error) {
            const value = typeof chunk.error === "string" ? chunk.error : chunk.error.message || "The server reported an error.";
            throw providerError(value, "http", { status: response.status });
          }
          if (chunk?.model) responseModel = String(chunk.model);
          if (chunk?.usage) usage = normaliseUsage(chunk.usage);
          const choice = Array.isArray(chunk?.choices) ? chunk.choices[0] : null;
          if (!choice) continue;
          const delta = choice.delta || {};
          const content = plainText(delta.content);
          if (content) noteToken(content);
          if (Array.isArray(delta.tool_calls)) {
            for (const part of delta.tool_calls) {
              const index = Number.isInteger(part?.index) ? part.index : toolAcc.size;
              const entry = toolAcc.get(index) || { id: "", name: "", args: "" };
              if (part.id) entry.id = String(part.id);
              const fn = part.function || {};
              if (typeof fn.name === "string" && fn.name) {
                entry.name = !entry.name ? fn.name : (entry.name === fn.name ? entry.name : entry.name + fn.name);
              }
              if (fn.arguments !== undefined) {
                entry.args += typeof fn.arguments === "string" ? fn.arguments : JSON.stringify(fn.arguments);
              }
              toolAcc.set(index, entry);
              if (firstTokenMs === null) firstTokenMs = Math.round(clock() - started);
            }
          }
          if (choice.finish_reason) finishReason = String(choice.finish_reason);
        }
      } catch (error) {
        if (isAbort(error, signal)) throw cancelledError();
        if (error?.code) throw error;
        throw providerError("The connection was interrupted while the server was answering.", "network", { cause: String(error?.message || error) });
      }
      // A real SSE stream has at least one JSON payload (even an empty reply has a stop chunk).
      if (!sawEvent) throw providerError("The server sent an empty or invalid streaming reply.", "http", { status: response.status });
      rawToolCalls = [...toolAcc.entries()].sort((a, b) => a[0] - b[0]).map(([, entry]) => ({
        id: entry.id, type: "function", function: { name: entry.name, arguments: entry.args || "{}" },
      }));
    }
    const toolCalls = rawToolCalls.map((call, index) => normaliseToolCall(call, index)).filter(Boolean);
    if (!finishReason) finishReason = toolCalls.length ? "tool_calls" : "stop";
    return buildResult({
      text: textOut, usage, toolCalls, finishReason, model: responseModel,
      started, firstTokenMs,
    });
  }

  function buildResult({ text, usage, toolCalls, finishReason, model: usedModel, started, firstTokenMs }) {
    const latencyMs = Math.max(1, Math.round(clock() - started));
    const tokensPerSecond = usage.completion > 0 && latencyMs > 0
      ? Math.round((usage.completion / (latencyMs / 1000)) * 100) / 100
      : null;
    return {
      text: String(text || ""),
      usage,
      toolCalls: toolCalls || [],
      finishReason: finishReason || "stop",
      latencyMs,
      firstTokenMs,
      tokensPerSecond,
      model: usedModel || model,
      provider: kind,
      label: meta.label,
    };
  }

  async function chat(opts = {}) {
    const {
      model: modelOverride, messages = [], temperature, maxTokens = 512, tools, toolChoice,
      signal, stream, onToken, format, options,
    } = opts;
    // Auto routing can pick a model per request; the configured model is the fallback.
    const modelName = String(modelOverride || "").trim() || requireModel();
    const shouldStream = stream === undefined ? typeof onToken === "function" : Boolean(stream);
    if (signal?.aborted) throw cancelledError();
    if (Array.isArray(tools) && tools.length) requiresEndpoint();
    return openAiChat({ model: modelName, messages, temperature, maxTokens, tools, toolChoice, signal, shouldStream, onToken, format, options });
  }

  async function unload() {
    throw providerError("This runtime has no unload request. Use the built-in Models tab to unload the local model.", "not-supported");
  }

  async function embeddings(opts = {}) {
    if (!capabilities.embeddings) {
      throw providerError("This engine has no embedding route. Chat runs on the built-in local model; document search uses keywords.", "not-supported");
    }
    const inputList = Array.isArray(opts.input) ? opts.input.map(String) : [String(opts.input ?? "")];
    if (!inputList.length || inputList.some((item) => !item.trim())) {
      throw providerError("Embedding input is empty.", "invalid");
    }
    const modelName = String(opts.model || "").trim() || requireModel();
    const { data } = await fetchJson(callFetch, openAiUrl("/embeddings"), {
      method: "POST",
      headers: jsonHeaders(apiKey),
      body: JSON.stringify({ model: modelName, input: inputList }),
      signal: opts.signal,
    });
    const rows = Array.isArray(data?.data) ? data.data.slice().sort((a, b) => (a.index ?? 0) - (b.index ?? 0)) : [];
    if (rows.length !== inputList.length || rows.some((row) => !Array.isArray(row.embedding))) {
      throw providerError("The server returned an unexpected embedding reply.", "http");
    }
    return rows.map((row) => row.embedding.map(Number));
  }

  async function running() {
    // Only the built-in engine runs models on this computer, and its state is
    // tracked by the Rust engine manager, not by an external provider.
    return [];
  }

  return {
    kind,
    label: meta.label,
    endpoint,
    model,
    config: { ...config, kind, endpoint, model, contextTokens },
    capabilities,
    health,
    listModels,
    chat,
    unload,
    embeddings,
    running,
  };
}

/* ------------------------------ message mapping ------------------------------ */

function toOpenAiMessages(messages) {
  return (Array.isArray(messages) ? messages : []).map((message) => {
    if (!message || typeof message !== "object") return { role: "user", content: "" };
    const role = ["system", "user", "assistant", "tool", "developer"].includes(message.role) ? message.role : "user";
    if (role === "tool") {
      const out = { role: "tool", tool_call_id: String(message.tool_call_id || ""), content: plainText(message.content) };
      if (message.name) out.name = String(message.name);
      return out;
    }
    if (role === "assistant" && Array.isArray(message.tool_calls) && message.tool_calls.length) {
      const toolCalls = message.tool_calls.map((call, index) => {
        if (call && call.function && typeof call.function === "object") return call;
        const normalised = normaliseToolCall(call, index);
        return {
          id: normalised?.id || `call_${index}`,
          type: "function",
          function: {
            name: normalised?.name || "",
            arguments: JSON.stringify(normalised?.arguments || {}),
          },
        };
      });
      return {
        role: "assistant",
        content: message.content === null || message.content === undefined ? null : (typeof message.content === "string" ? message.content : plainText(message.content)),
        tool_calls: toolCalls,
      };
    }
    return { role, content: message.content ?? "" };
  });
}
