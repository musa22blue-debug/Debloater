// Refine AI 6 studio settings. Stored on this device only, merged over safe
// defaults so an old or damaged save never breaks the studio.

export const SETTINGS_KEY = "python-studio.refine6.settings.v1";

export const DEFAULT_STUDIO_SETTINGS = Object.freeze({
  // Built-in native engine is the default. External providers are optional.
  engine: "native",
  assistantMode: "general",
  nativeModel: "",
  contextTokens: 8192,
  idleTimeoutSec: 600,
  backend: "cpu",
  provider: Object.freeze({ kind: "custom", endpoint: "", apiKey: "", model: "" }),
  mode: "auto",
  thinking: false,
  useKb: true,
  useWeb: false,
  useMemory: true,
  autoResearch: true,
  research: Object.freeze({ provider: "brave", apiKey: "", endpoint: "", depth: "standard", maxSources: 5 }),
  tools: Object.freeze({
    calculator: true,
    datetime: true,
    kb_search: true,
    memory_search: true,
    web_search: false,
    web_fetch: false,
    data_query: true,
    python: false,
  }),
  kbEmbeddings: false,
});

const PROVIDER_KINDS = ["llamacpp", "lmstudio", "openai", "openrouter", "custom"];
const ENGINES = ["native", "provider"];
const ASSISTANT_MODES = ["general", "study"];
const BACKENDS = ["cpu"];
const MODES = ["auto", "manual"];
const RESEARCH_PROVIDERS = ["brave", "tavily", "searxng", "custom"];
const DEPTHS = ["quick", "standard", "deep"];
const TOOL_NAMES = Object.keys(DEFAULT_STUDIO_SETTINGS.tools);

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function text(value, max = 400) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function flag(value, fallback) {
  return typeof value === "boolean" ? value : fallback;
}

function pick(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

function int(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** Clean any object into a complete settings document. */
export function normalizeSettings(input) {
  const raw = input && typeof input === "object" ? input : {};
  const p = raw.provider && typeof raw.provider === "object" ? raw.provider : {};
  const r = raw.research && typeof raw.research === "object" ? raw.research : {};
  const t = raw.tools && typeof raw.tools === "object" ? raw.tools : {};
  const defaults = DEFAULT_STUDIO_SETTINGS;
  const tools = {};
  for (const name of TOOL_NAMES) tools[name] = flag(t[name], defaults.tools[name]);
  return {
    engine: pick(raw.engine, ENGINES, defaults.engine),
    assistantMode: pick(raw.assistantMode, ASSISTANT_MODES, defaults.assistantMode),
    nativeModel: text(raw.nativeModel, 140),
    contextTokens: int(raw.contextTokens, 1024, 32768, defaults.contextTokens),
    idleTimeoutSec: int(raw.idleTimeoutSec, 0, 86400, defaults.idleTimeoutSec),
    backend: pick(raw.backend, BACKENDS, defaults.backend),
    provider: {
      // Older builds could save a provider kind that Refine AI 6 no longer
      // integrates with. Such saves become a blank custom API (no endpoint and
      // no model) so nothing silently calls a removed runtime.
      kind: pick(p.kind, PROVIDER_KINDS, defaults.provider.kind),
      endpoint: PROVIDER_KINDS.includes(p.kind) ? text(p.endpoint, 300) : "",
      apiKey: PROVIDER_KINDS.includes(p.kind) ? text(p.apiKey, 300) : "",
      model: PROVIDER_KINDS.includes(p.kind) ? text(p.model, 140) : "",
    },
    mode: pick(raw.mode, MODES, defaults.mode),
    thinking: flag(raw.thinking, defaults.thinking),
    useKb: flag(raw.useKb, defaults.useKb),
    useWeb: flag(raw.useWeb, defaults.useWeb),
    useMemory: flag(raw.useMemory, defaults.useMemory),
    autoResearch: flag(raw.autoResearch, defaults.autoResearch),
    research: {
      provider: pick(r.provider, RESEARCH_PROVIDERS, defaults.research.provider),
      apiKey: text(r.apiKey, 300),
      endpoint: text(r.endpoint, 300),
      depth: pick(r.depth, DEPTHS, defaults.research.depth),
      maxSources: int(r.maxSources, 1, 10, defaults.research.maxSources),
    },
    tools,
    kbEmbeddings: flag(raw.kbEmbeddings, defaults.kbEmbeddings),
  };
}

export function loadStudioSettings() {
  const fallback = clone(DEFAULT_STUDIO_SETTINGS);
  try {
    if (typeof localStorage === "undefined") return fallback;
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return fallback;
    return normalizeSettings(JSON.parse(raw));
  } catch {
    // A damaged or unreadable save falls back to the defaults. This is honest:
    // the studio shows default settings instead of crashing at boot.
    return fallback;
  }
}

export function saveStudioSettings(settings) {
  const clean = normalizeSettings(settings);
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(SETTINGS_KEY, JSON.stringify(clean));
  } catch {
    // Private mode or a full store: the studio keeps the settings in memory.
  }
  return clean;
}
