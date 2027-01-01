// Refine AI 6 — runtime model identity service.
// Identity answers never come from the language model's memory or the web:
// they are built from the real runtime metadata reported by the Rust engine
// manager (which model file is loaded, its quantisation, source, licence and
// the inference runtime). When no model is loaded this module says so plainly.

export const APP_NAME = "Refine AI 6";

const IDENTITY_PATTERNS = [
  /\bwhat(?:'s| is|\s+is)?\s+(?:your|ur|the|this)?\s*(?:ai\s+|llm\s+|language\s+|base\s+)?model\b/i,
  /\bwhat\s+model\s+(?:are\s+you|do\s+you\s+use|is\s+(?:this|running|loaded|behind))\b/i,
  /\bwhich\s+(?:ai\s+|llm\s+|language\s+)?model\b/i,
  /\bwhat\s+(?:llm|ai)\s+(?:are\s+you|is\s+(?:this|running)|do\s+you\s+use)\b/i,
  /\bwhat\s+are\s+you\s+(?:running|powered|built)\s+(?:on|by|with)\b/i,
  /\bwhat(?:'s| is)\s+(?:powering|behind)\s+you\b/i,
  /\bare\s+you\s+(?:refine\s*ai|an?\s+(?:ai|llm|chatbot|language\s+model))\b/i,
  /\bwho\s+are\s+you\b/i,
  /\bwhat\s+are\s+you\s*(?:[?.!]*|\s+(?:exactly|really|then)\s*[?.!]*)$/i,
  /\bwhat(?:'s| is)\s+your\s+name\b/i,
  /\bwho\s+(?:made|created|built|developed|designed)\s+you\b/i,
  /\bare\s+you\s+(?:chatgpt|gpt(?:-?\d+(?:\.\d+)?)?|openai|claude|anthropic|gemini|bard|copilot|llama|meta|deepseek|qwen|mistral|grok)\b/i,
  /\btell\s+me\s+about\s+yourself\b/i,
  /\brefine\s*ai\s*\??\s*$/i,
];

/** Remove filler so "No, what's your model? Refine AI?" still matches. */
function normaliseQuestion(text) {
  return String(text || "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * True when the user asks about the assistant's own identity or model.
 * A follow-up such as "No, what's your model? Refine AI?" matches.
 */
export function isIdentityQuestion(text) {
  const value = normaliseQuestion(text);
  if (!value || value.length > 220) return false;
  return IDENTITY_PATTERNS.some((pattern) => pattern.test(value));
}

/** Questions about who made / what application this is, distinct from the base model. */
export function asksForModelDetails(text) {
  return /\b(model|llm|language model|quant|quantisation|quantization|context|runtime|engine|licen[cs]e|source|powered)\b/i.test(String(text || ""));
}

/** True for requests to explain again in simpler words. */
export function isConfusionFollowUp(text) {
  const value = normaliseQuestion(text).toLowerCase();
  if (!value || value.length > 160) return false;
  return /^(?:i\s+)?(?:don'?t|do not|dont)\s+(?:understand|get it|follow)(?:\s+(?:that|this|it))?\s*[.!?]*$|^(?:that|this|it)\s+(?:makes no sense|is confusing|doesn'?t make sense)|^explain (?:it )?(?:again|simpler|more simply)|^i'?m confused\b|^what do you mean\b|^can you explain (?:that |it )?again\b/.test(value);
}

/**
 * Build the identity object from the live engine status. Pure and testable.
 */
export function buildIdentity(status) {
  const s = status && typeof status === "object" ? status : {};
  const model = s.loaded && s.model ? s.model : null;
  const runtimeName = String(s.runtimeName || "llama.cpp");
  const runtimeBuild = String(s.runtimeBuild || "");
  return {
    appName: APP_NAME,
    loaded: Boolean(model),
    model: model ? {
      name: model.name || String(model.file || "").replace(/\.gguf$/i, ""),
      file: model.file || "",
      params: model.params || "",
      quant: model.quant || "",
      source: model.source || "",
      licence: model.licence || "",
      sha256: model.sha256 || "",
      contextTokens: Number(model.contextTokens || s.contextTokens || 0) || 0,
      backend: model.backend || "cpu",
    } : null,
    inferenceRuntime: {
      name: runtimeName,
      build: runtimeBuild,
      version: s.runtimeVersion || `${runtimeName} ${runtimeBuild}`.trim(),
      available: Boolean(s.runtimeAvailable),
    },
    endpoint: s.loaded ? String(s.endpoint || "") : "",
    availableModels: Array.isArray(s.models) ? s.models.map((m) => m.file) : [],
  };
}

/** One-line identity label for the header and message footers. */
export function runtimeLabel(status) {
  const id = buildIdentity(status);
  if (id.loaded && id.model) {
    const quant = id.model.quant ? ` (${id.model.quant})` : "";
    return `${id.model.name}${quant} · ${id.inferenceRuntime.name} ${id.inferenceRuntime.build}`.trim();
  }
  if (!id.inferenceRuntime.available) return `${APP_NAME} · engine unavailable`;
  if (!id.availableModels.length) return `${APP_NAME} · no model installed`;
  return `${APP_NAME} · no model loaded`;
}

/** Identity block injected into the system prompt so the model never guesses. */
export function identityPromptBlock(status) {
  const id = buildIdentity(status || {});
  if (!id.loaded || !id.model) {
    return [
      `Application identity: ${APP_NAME}.`,
      "No local language model is loaded right now. If asked what model you are, say honestly that no model is loaded.",
    ].join("\n");
  }
  const m = id.model;
  const bits = [
    `Application name: ${APP_NAME} (the app). You are NOT the base model; Refine AI 6 is the application that runs it.`,
    `Underlying language model loaded right now: ${m.name}${m.params ? `, ${m.params} parameters` : ""}${m.quant ? `, ${m.quant} quantisation` : ""}.`,
    m.source ? `Model source: ${m.source}${m.licence ? ` (${m.licence} licence)` : ""}.` : "",
    `Inference runtime: ${id.inferenceRuntime.name} build ${id.inferenceRuntime.build}, running locally on this PC (${m.backend || "cpu"}).`,
    m.contextTokens ? `Context window: ${m.contextTokens} tokens.` : "",
    `When asked "What model are you?" or similar, answer: "I'm ${APP_NAME}, powered by ${m.name} running locally through ${id.inferenceRuntime.name}." Do not claim to be a different model or a different company's product.`,
  ];
  return bits.filter(Boolean).join("\n");
}

/**
 * Deterministic identity answer built only from runtime metadata.
 * Returns the answer text and a short note when something is missing.
 */
export function identityAnswer(status) {
  const id = buildIdentity(status || {});
  const rt = id.inferenceRuntime;
  if (!id.loaded || !id.model) {
    if (!rt.available) {
      return `I'm ${APP_NAME}. The built-in inference engine was not found in this build, so no local language model is loaded right now. Install the desktop app from the official installer to restore it.`;
    }
    if (!id.availableModels.length) {
      return `I'm ${APP_NAME}. No local language model is installed yet, so there is no base model to name. Open the Models tab and download ${APP_NAME}'s recommended model, then ask me again.`;
    }
    return `I'm ${APP_NAME}. A local model is installed but not loaded right now. Open the Models tab to load it, then ask me again — I will tell you the exact model and runtime from the running engine.`;
  }
  const m = id.model;
  const bits = [
    m.params ? `${m.params} parameters` : "",
    m.quant ? `${m.quant} quantisation` : "",
    m.source ? `source: ${m.source}${m.licence && !String(m.source).includes(m.licence) ? ` (${m.licence})` : ""}` : "",
    m.contextTokens ? `context: ${m.contextTokens.toLocaleString("en-GB")} tokens` : "",
  ].filter(Boolean);
  const detail = bits.length ? ` — ${bits.join(", ")}` : "";
  return `I'm ${APP_NAME}, powered by **${m.name}**${detail}. It runs locally through ${rt.name} build ${rt.build} (${m.backend || "cpu"}) inside my built-in engine.`;
}
