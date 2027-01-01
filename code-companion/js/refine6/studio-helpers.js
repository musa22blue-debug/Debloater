// Pure helpers for the Refine AI 6 studio. No DOM, no storage, easy to test.

export const STUDIO_TABS = Object.freeze([
  { id: "chat", label: "Chat", icon: "message" },
  { id: "models", label: "Models", icon: "layers" },
  { id: "knowledge", label: "Knowledge", icon: "book" },
  { id: "research", label: "Research", icon: "globe" },
  { id: "tools", label: "Tools", icon: "terminal" },
  { id: "memory", label: "Memory", icon: "brain" },
  { id: "train", label: "Train", icon: "graduation" },
  { id: "bench", label: "Benchmarks", icon: "chart" },
]);

/**
 * Remove API-key-like tokens from text that may be shown to the user in an
 * error notice. It redacts common key prefixes, Bearer headers and
 * key=value / key: value pairs. Plain prose without a key pattern is unchanged.
 */
export function redactSecrets(value) {
  let text = String(value == null ? "" : value);
  text = text.replace(/\b(sk|pk|rk)-[A-Za-z0-9_-]{8,}\b/g, "$1-…[redacted]");
  text = text.replace(/\b(?:gsk_|hf_|xai-)[A-Za-z0-9_-]{8,}\b/g, "…[redacted]");
  text = text.replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "AIza…[redacted]");
  text = text.replace(/\b(api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|authorization)(\s*[:=]\s*["']?)(?!Bearer\b)(?!\[redacted\])[^\s"'&,;]{6,}/gi, "$1$2[redacted]");
  text = text.replace(/\bBearer\s+(?!\[redacted\])[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer [redacted]");
  return text;
}

export function tabList() {
  return STUDIO_TABS.map((tab) => ({ ...tab }));
}

export function formatMs(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n < 0) return "—";
  if (n < 1) return "<1 ms";
  if (n < 1000) return `${Math.round(n)} ms`;
  return `${(n / 1000).toFixed(n < 10000 ? 2 : 1)} s`;
}

export function formatBytesUi(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function percent(done, total) {
  const d = Number(done);
  const t = Number(total);
  if (!Number.isFinite(d) || !Number.isFinite(t) || t <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((d / t) * 100)));
}

export function truncate(value, max = 160) {
  const text = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
  const limit = Math.max(4, Number(max) || 160);
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > limit * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** Parse JSON text without throwing. Returns { ok, value, error }. */
export function safeJson(source, fallback = null) {
  const text = String(source == null ? "" : source).trim();
  if (!text) return { ok: false, value: fallback, error: "The text is empty." };
  try {
    return { ok: true, value: JSON.parse(text), error: "" };
  } catch (error) {
    return { ok: false, value: fallback, error: error && error.message ? error.message : "Invalid JSON." };
  }
}

export function sourceBadge(status) {
  if (status === "read") return { label: "read", tone: "good" };
  if (status === "snippet-only") return { label: "snippet only", tone: "warn" };
  if (status === "failed") return { label: "failed", tone: "bad" };
  return { label: "unknown", tone: "idle" };
}

const LOCAL_KINDS = new Set(["llamacpp", "lmstudio"]);
const KIND_LABEL = {
  native: "built-in engine",
  llamacpp: "llama.cpp",
  lmstudio: "LM Studio",
  openai: "OpenAI",
  openrouter: "OpenRouter",
  custom: "custom API",
};

const LOOPBACK_ENDPOINT = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i;

/**
 * True when the provider block names a server and model that can be called.
 * In auto mode the model may come from the discovered list, so it is optional.
 * A loopback endpoint never needs a key, even when the kind is "custom".
 */
// Refine AI 6 no longer substitutes a rule engine for the language model.
// When no model is loaded the studio says so honestly; these labels name that
// state and the external-provider "not configured" state.
export const NO_MODEL_LABEL = "Refine AI 6 · no model loaded";
export const EXTERNAL_PROVIDER_LABEL = "Refine AI 6 · no external provider configured";
// Kept as honest "no model" aliases for older saved chats and imports.
export const OFFLINE_ENGINE_LABEL = NO_MODEL_LABEL;
export const OFFLINE_FALLBACK_LABEL = NO_MODEL_LABEL;

export function providerReady(settings, { discovered = 0 } = {}) {
  const p = settings && settings.provider ? settings.provider : {};
  const endpoint = String(p.endpoint || "").trim();
  const model = String(p.model || "").trim();
  if (!endpoint) return false;
  if (!/^https?:\/\//i.test(endpoint)) return false;
  const autoMode = !settings || settings.mode !== "manual";
  // Auto mode needs discovered models to route; manual mode needs a typed model.
  if (!model && !(autoMode && Number(discovered) > 0)) return false;
  return Boolean(String(p.apiKey || "").trim() || LOCAL_KINDS.has(p.kind) || LOOPBACK_ENDPOINT.test(endpoint));
}

export function providerSummary(settings, { discovered = 0 } = {}) {
  const p = settings && settings.provider ? settings.provider : {};
  const kind = String(p.kind || "custom");
  const kindLabel = KIND_LABEL[kind] || "custom API";
  const ready = providerReady(settings, { discovered });
  if (!ready) {
    return { ready: false, label: EXTERNAL_PROVIDER_LABEL, kind, kindLabel, model: "" };
  }
  const model = String(p.model || "").trim();
  return { ready: true, label: `${model || "Auto route"} · ${kindLabel}`, kind, kindLabel, model };
}

const EMBEDDING_ROUTE_KINDS = new Set(["llamacpp", "lmstudio", "openai", "custom"]);
// Runtimes whose model list reports real per-model capabilities.
const CAPABILITY_KINDS = new Set(["lmstudio"]);

/**
 * Choose the model that makes embeddings for the knowledge base.
 * LM Studio reports per-model capabilities in the model list; for it a
 * chat-only model is never asked to embed, and a separate embedding model is
 * used when one is discovered. Other OpenAI-compatible APIs do not
 * report capabilities, so the typed model is used best effort. The plan is
 * always honest: `supported: false` comes with a plain reason.
 */
export function embeddingPlan(settings, { discovered = [] } = {}) {
  const p = settings && settings.provider ? settings.provider : {};
  const kind = String(p.kind || "custom");
  const typed = String(p.model || "").trim();
  const models = (Array.isArray(discovered) ? discovered : []).filter((m) => m && m.id);
  if (!EMBEDDING_ROUTE_KINDS.has(kind)) {
    return { supported: false, model: "", reason: "This provider has no embedding route." };
  }
  const embeddingModels = models.filter((m) => m.capabilities && m.capabilities.embedding === true);
  if (CAPABILITY_KINDS.has(kind) && models.length) {
    const typedRow = typed ? models.find((m) => m.id === typed) : null;
    if (typedRow && typedRow.capabilities && typedRow.capabilities.embedding === true) {
      return { supported: true, model: typedRow.id, reason: "" };
    }
    if (embeddingModels.length) {
      return { supported: true, model: embeddingModels[0].id, reason: "separate" };
    }
    if (typedRow) {
      return { supported: false, model: "", reason: `${typedRow.id} does not report embedding support, and no embedding model is discovered. Install an embedding model in that provider to enable hybrid search.` };
    }
    return { supported: false, model: "", reason: "No discovered model reports embedding support. Install an embedding model in that provider to enable hybrid search." };
  }
  // No capability list (cloud API or discovery has not run yet): best effort.
  if (typed) return { supported: true, model: typed, reason: "best-effort" };
  if (embeddingModels.length) return { supported: true, model: embeddingModels[0].id, reason: "separate" };
  return { supported: false, model: "", reason: "Type a model name or discover models to use embeddings." };
}

/** Every [n] citation number in an answer, in first-seen order. */
export function citationNumbers(text) {
  const seen = new Set();
  const out = [];
  const pattern = /\[(\d{1,3})\]/g;
  let match;
  while ((match = pattern.exec(String(text || "")))) {
    const n = Number(match[1]);
    if (!seen.has(n) && n > 0) { seen.add(n); out.push(n); }
  }
  return out;
}

export function validCitations(text, sourceCount) {
  const count = Math.max(0, Number(sourceCount) || 0);
  const nums = citationNumbers(text);
  return {
    cited: nums.filter((n) => n <= count),
    invalid: nums.filter((n) => n > count),
  };
}

/** Group a list into a plain { key: count } map. */
export function countBy(list, pickKey) {
  const out = {};
  for (const item of Array.isArray(list) ? list : []) {
    const key = String(pickKey(item));
    out[key] = (out[key] || 0) + 1;
  }
  return out;
}

export function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function defaultToolArgs(name) {
  switch (name) {
    case "calculator": return { expression: "sqrt(144) + 3 * 2" };
    case "datetime": return { action: "now" };
    case "kb_search": return { query: "loops", limit: 3 };
    case "memory_search": return { query: "preferences", limit: 3 };
    case "web_search": return { query: "Python 3.14 release notes", count: 3 };
    case "web_fetch": return { url: "https://docs.python.org/3/" };
    case "data_query": return { data: "name,score\nAda,9\nBen,7\nCy,10", format: "csv", operation: "avg", field: "score" };
    case "python": return { code: "print(sum(range(10)))" };
    default: return {};
  }
}

export function packageLabel(version) {
  if (version === null || version === undefined || version === "") return "not installed";
  return String(version);
}
