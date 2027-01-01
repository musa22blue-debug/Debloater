// Refine AI 6 — high-level native chat helper shared by the studio and the
// side panel. It loads the built-in model on demand (never at app startup),
// builds a provider that talks to the app-owned llama.cpp worker, marks the
// engine busy while tokens stream, and releases the busy mark afterwards.
// The worker itself is unloaded by the Rust manager after the idle timeout.

import { engineStatus, engineLoad, engineUnload, engineTouch, pickNativeModel, normaliseStatus, RECOMMENDED_CONTEXT, RECOMMENDED_IDLE_SEC } from "./local-engine.js";
import { createProvider } from "./providers.js";
import { runAgent } from "./agent.js";

export class NativeModelError extends Error {
  constructor(message, code) {
    super(message);
    this.name = "NativeModelError";
    this.code = code || "NATIVE_ERROR";
  }
}

function missingModelMessage(file) {
  return `The chosen local model (${file}) is not installed in your models folder. Open the Models tab to download it again, or pick an installed model.`;
}

function hasInstalledFile(status, file) {
  const wanted = String(file || "").toLowerCase();
  return (Array.isArray(status?.models) ? status.models : []).some((m) => m && String(m.file || "").toLowerCase() === wanted);
}

function noModelMessage(status) {
  if (!status || !status.runtimeAvailable) {
    return status && status.runtimeError
      ? status.runtimeError
      : "The built-in engine runs inside the Refine AI 6 desktop app, so no local model can be loaded here.";
  }
  return "No local language model is installed yet. Open the Models tab and download the recommended model (Qwen3.5-4B, about 3.0 GB), then send your message again.";
}

/**
 * Return a status with a loaded model. Loads the chosen (or recommended)
 * installed model on demand. Throws NativeModelError with a clear, honest
 * message when no model is installed or the load fails.
 */
export async function ensureNativeModel({ preferredFile = "", contextTokens, idleTimeoutSec, backend = "cpu", threads = 0, onPhase } = {}) {
  let status = normaliseStatus(await engineStatus());
  const want = String(preferredFile || "").trim();
  if (status.loaded && status.endpoint && status.model) {
    const loadedFile = String(status.model.file || "");
    // A different installed model was requested: unload the current worker first
    // so Load / chat switches models instead of silently keeping the old one.
    if (!want || loadedFile === want || loadedFile.toLowerCase() === want.toLowerCase()) return status;
    // Refuse a missing model before unloading, so the loaded model is not lost.
    if (!hasInstalledFile(status, want)) throw new NativeModelError(missingModelMessage(want), "NO_MODEL");
    try {
      status = normaliseStatus(await engineUnload());
    } catch { /* fall through and let the load report the real error */ }
  }
  const pick = pickNativeModel(status, preferredFile);
  if (!pick) throw new NativeModelError(noModelMessage(status), "NO_MODEL");
  if (want && String(pick.file || "").toLowerCase() !== want.toLowerCase()) {
    throw new NativeModelError(missingModelMessage(want), "NO_MODEL");
  }
  if (typeof onPhase === "function") {
    try { onPhase(`Loading ${pick.label || pick.file}…`); } catch { /* listener error */ }
  }
  try {
    status = normaliseStatus(await engineLoad({
      file: pick.file,
      contextTokens: contextTokens || RECOMMENDED_CONTEXT,
      idleTimeoutSec: idleTimeoutSec === undefined ? RECOMMENDED_IDLE_SEC : idleTimeoutSec,
      backend,
      threads,
    }));
  } catch (error) {
    const message = error && error.message ? error.message : "The local model could not be loaded.";
    throw new NativeModelError(message, "LOAD_FAILED");
  }
  if (!status.loaded || !status.endpoint) {
    throw new NativeModelError(status.lastError || "The local model did not start.", "LOAD_FAILED");
  }
  return status;
}

/** Create an OpenAI-compatible provider bound to the running built-in worker. */
export function nativeProvider(status, { contextTokens = RECOMMENDED_CONTEXT } = {}) {
  const s = normaliseStatus(status);
  const modelId = s.model ? String(s.model.file || "").replace(/\.gguf$/i, "") : "";
  return createProvider({
    kind: "native",
    endpoint: s.endpoint,
    apiKey: s.apiKey,
    model: modelId,
    contextTokens,
  });
}

/** True when the desktop engine exists and at least one GGUF model is installed. */
export async function nativeInstalled() {
  const status = normaliseStatus(await engineStatus());
  return Boolean(status.runtimeAvailable && pickNativeModel(status, ""));
}

/**
 * Run one turn on the built-in engine. Loads the model on demand, runs the
 * tool-capable agent loop, and always releases the busy mark.
 */
export async function nativeChat({
  prompt,
  history = [],
  system = "",
  tools = null,
  ctx = {},
  signal,
  onEvent,
  onToken,
  temperature = 0.5,
  maxTokens = 900,
  thinking = false,
  model = "",
  preferredFile = "",
  contextTokens = RECOMMENDED_CONTEXT,
  idleTimeoutSec,
  backend = "cpu",
  onPhase,
} = {}) {
  const loaded = await ensureNativeModel({ preferredFile: preferredFile || model, contextTokens, idleTimeoutSec, backend, onPhase });
  const provider = nativeProvider(loaded, { contextTokens });
  const modelId = loaded.model ? String(loaded.model.file || "").replace(/\.gguf$/i, "") : "";
  await engineTouch(true);
  try {
    const agent = await runAgent({
      prompt,
      history,
      system,
      provider,
      model: modelId,
      tools: tools && tools.length ? tools : null,
      ctx,
      signal,
      onEvent: (ev) => {
        if (ev && ev.type === "token" && typeof onToken === "function") {
          try { onToken(ev.text); } catch { /* listener error */ }
        }
        if (typeof onEvent === "function") {
          try { onEvent(ev); } catch { /* listener error */ }
        }
      },
      temperature,
      maxTokens,
      thinking,
    });
    return { ...agent, status: loaded };
  } finally {
    try { await engineTouch(false); } catch { /* engine may have been unloaded */ }
  }
}
