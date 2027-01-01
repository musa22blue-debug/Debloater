// Refine AI 6 — built-in local engine settings, model catalogue and bridge.
// The engine is owned by the Rust backend (src-tauri/src/local_ai.rs): it
// loads a GGUF model on demand with the bundled llama.cpp worker and unloads
// it on request, after an idle period, or on app exit. Nothing here fakes a
// loaded model; when the desktop bridge is absent the status says so.

import { invoke, isDesktop } from "../cc/bridge.js";

export const RECOMMENDED_CONTEXT = 8192;
export const RECOMMENDED_IDLE_SEC = 600;

/**
 * Plain .gguf file name check. It mirrors the Rust `valid_file_name` rule so a
 * bad name fails fast with a clear message before any bridge call.
 */
export function validModelFileName(file) {
  const name = String(file || "").trim();
  if (!name || name.length > 120 || !name.endsWith(".gguf")) return false;
  return /^[A-Za-z0-9._-]+$/.test(name) && name !== "." && name !== ".." && !name.startsWith(".");
}

/**
 * Curated catalogue of compatible models. Only official, license-verified
 * GGUF releases with pinned SHA-256 hashes belong here. Files a user places in
 * the models folder are also detected, but never listed as verified.
 */
export const MODEL_CATALOG = Object.freeze([
  Object.freeze({
    id: "qwen3.5-4b-q4_k_m",
    file: "Qwen3.5-4B-Q4_K_M.gguf",
    label: "Qwen3.5-4B",
    params: "4B",
    quant: "Q4_K_M",
    sizeBytes: 3032091584,
    sha256: "217002fa8008ef4fc6d548353a3aebef055a96e6ff8e0e2c0953ef8254a89c14",
    repo: "ggml-org/Qwen3.5-4B-GGUF",
    url: "https://huggingface.co/ggml-org/Qwen3.5-4B-GGUF/resolve/main/Qwen3.5-4B-Q4_K_M.gguf",
    licence: "Apache-2.0",
    source: "Qwen/Qwen3.5-4B (official GGUF by ggml-org on Hugging Face)",
    family: "Qwen3.5",
    nativeContext: 262144,
    recommended: true,
    why: "Strong general chat, reasoning, coding and tool calling at 4B. Q4_K_M keeps the file at 3.03 GB, which runs comfortably in 16 GB RAM on CPU.",
    identifier: "Qwen/Qwen3.5-4B",
    revision: "Pinned by the SHA-256 of the GGUF file",
    format: "GGUF",
    contextLength: 262144,
    recommendedContext: RECOMMENDED_CONTEXT,
    capabilities: Object.freeze({ completion: true, tools: true, thinking: true, vision: false, embedding: false }),
    chatTemplate: "Embedded GGUF chat template (llama.cpp --jinja); thinking off by default",
    runtimes: Object.freeze(["llama.cpp (bundled)"]),
    sourceUrl: "https://huggingface.co/ggml-org/Qwen3.5-4B-GGUF",
    registryStatus: "verified",
  }),
]);

export function catalogEntry(file) {
  const name = String(file || "").trim().toLowerCase();
  return MODEL_CATALOG.find((entry) => entry.file.toLowerCase() === name) || null;
}

/** Rough, clearly-labelled RAM estimate: weights + worker overhead + KV cache. */
export function estimateRamMb(sizeBytes, contextTokens = RECOMMENDED_CONTEXT) {
  const weightsMb = Math.max(0, Number(sizeBytes) || 0) / (1024 * 1024);
  if (!weightsMb) return 0;
  const ctx = Math.max(1024, Number(contextTokens) || RECOMMENDED_CONTEXT);
  const kvMb = Math.round((ctx / 8192) * 180);
  return Math.round(weightsMb * 1.06 + 380 + kvMb);
}

/**
 * Compare one registry entry with the computer's memory. Returns an honest
 * fit level and the RAM estimate; it never promises a speed.
 */
export function modelCompatibility(entry, hw, contextTokens = RECOMMENDED_CONTEXT) {
  const sizeBytes = Number(entry && (entry.sizeBytes || entry.installedBytes)) || 0;
  const neededMb = estimateRamMb(sizeBytes, contextTokens);
  const total = Number(hw && hw.totalRamMb);
  const usable = Number.isFinite(total) && total > 0 ? Math.max(0, Math.round(total - 3072)) : null;
  const rawAvailable = hw ? hw.availableRamMb : null;
  const available = rawAvailable !== null && rawAvailable !== undefined && Number.isFinite(Number(rawAvailable)) && Number(rawAvailable) > 0 ? Number(rawAvailable) : null;
  if (usable === null || !neededMb) {
    return { level: "unknown", label: "RAM unknown", detail: "Total RAM is not known in this context, so the fit check stays open.", neededMb, usableMb: usable };
  }
  if (neededMb > usable) {
    return { level: "too-big", label: "limited by memory", detail: `Needs about ${neededMb} MB while loaded; only about ${usable} MB is usable after the 3 GB reserve.`, neededMb, usableMb: usable };
  }
  if (available !== null && available < neededMb - 512) {
    return { level: "tight", label: "tight now", detail: `Needs about ${neededMb} MB while loaded; ${available} MB is free now. Close other apps before loading.`, neededMb, usableMb: usable };
  }
  return { level: "fit", label: "compatible", detail: `Needs about ${neededMb} MB while loaded; about ${usable} MB is usable after the 3 GB reserve${available !== null ? `, with ${available} MB free now` : ""}.`, neededMb, usableMb: usable };
}

/**
 * Merge scanned files from the engine with the curated catalogue.
 * Installed = the file exists in the models folder with the expected size.
 */
export function mergeModels(status) {
  const s = status && typeof status === "object" ? status : {};
  const scanned = Array.isArray(s.models) ? s.models : [];
  const byFile = new Map(scanned.map((m) => [String(m.file || "").toLowerCase(), m]));
  const out = [];
  for (const entry of MODEL_CATALOG) {
    const found = byFile.get(entry.file.toLowerCase()) || null;
    const sizeOk = Boolean(found && Number(found.sizeBytes) === entry.sizeBytes);
    out.push({
      ...entry,
      installed: Boolean(found),
      sizeOk,
      path: found ? found.path : "",
      // A catalogue file counts as verified only when its size and sidecar
      // checksum both match the pinned entry. Wrong size means not verified.
      verified: Boolean(found && sizeOk && found.verified && String(found.sha256 || "").toLowerCase() === entry.sha256),
      installedBytes: found ? Number(found.sizeBytes) || 0 : 0,
      catalog: true,
      capabilitySource: "verified",
      registryStatus: entry.registryStatus || "verified",
    });
    if (found) byFile.delete(entry.file.toLowerCase());
  }
  for (const found of byFile.values()) {
    out.push({
      id: `local-${found.file}`,
      file: found.file,
      label: String(found.label || found.file.replace(/\.gguf$/i, "")),
      params: "",
      quant: found.quant || "",
      sizeBytes: Number(found.sizeBytes) || 0,
      sha256: found.sha256 || "",
      repo: found.source || "",
      url: "",
      licence: found.licence || "",
      source: found.source || "Local file",
      family: "",
      nativeContext: 0,
      recommended: false,
      why: "Local GGUF file found in your models folder. It is used as-is and was not downloaded by Refine AI 6.",
      installed: true,
      sizeOk: true,
      path: found.path || "",
      // The app has no pinned checksum for a file the user placed itself, so
      // it never claims such a file is verified.
      verified: false,
      installedBytes: Number(found.sizeBytes) || 0,
      catalog: false,
      identifier: found.file,
      revision: "",
      format: /\.gguf$/i.test(String(found.file || "")) ? "GGUF" : "",
      contextLength: 0,
      recommendedContext: RECOMMENDED_CONTEXT,
      capabilities: { completion: true, tools: false, thinking: false, vision: false, embedding: false },
      capabilitySource: "unverified",
      chatTemplate: "",
      runtimes: ["llama.cpp (bundled)"],
      sourceUrl: "",
      registryStatus: "local",
    });
  }
  return out;
}

/** Pick which model to run: settings choice, else the recommended installed one. */
export function pickNativeModel(status, preferredFile = "") {
  const models = mergeModels(status);
  const wanted = String(preferredFile || "").trim().toLowerCase();
  if (wanted) {
    const chosen = models.find((m) => m.file.toLowerCase() === wanted && m.installed);
    if (chosen) return chosen;
  }
  return models.find((m) => m.installed && m.recommended) || models.find((m) => m.installed) || null;
}

/** An honest status used when the desktop bridge is not present (browser preview). */
export function unavailableStatus(reason = "The built-in engine runs inside the Refine AI 6 desktop app.") {
  return {
    runtimeAvailable: false,
    runtimeName: "llama.cpp",
    runtimeBuild: "",
    runtimeVersion: "",
    runtimePath: "",
    runtimeError: reason,
    modelsDir: "",
    loaded: false,
    model: null,
    endpoint: "",
    apiKey: "",
    idleTimeoutSec: RECOMMENDED_IDLE_SEC,
    idleRemainingSec: 0,
    busy: 0,
    lastUsedAgoSec: 0,
    lastUnloadReason: "",
    lastError: "",
    systemTotalRamMb: null,
    systemAvailableRamMb: null,
    measuredRamMb: 0,
    models: [],
    download: { running: false, file: "", label: "", totalBytes: 0, doneBytes: 0, error: "", message: "" },
    contextTokens: RECOMMENDED_CONTEXT,
  };
}

function bridgeAvailable() {
  // True in the desktop shell and in the marked browser preview shim. A plain
  // browser tab has neither, so the engine reports itself unavailable.
  return typeof isDesktop === "function" && isDesktop();
}

function call(command, args) {
  if (!bridgeAvailable()) return Promise.reject(new Error("The built-in engine runs inside the Refine AI 6 desktop app."));
  return invoke(command, args);
}

function invalid(message) {
  const error = new Error(message);
  error.code = "invalid";
  return error;
}

/** Normalise whatever the Rust side returns into a complete status object. */
export function normaliseStatus(raw) {
  const base = unavailableStatus();
  if (!raw || typeof raw !== "object") return base;
  return {
    ...base,
    ...raw,
    download: { ...base.download, ...(raw.download && typeof raw.download === "object" ? raw.download : {}) },
    models: Array.isArray(raw.models)
      ? raw.models.filter((m) => m && typeof m === "object" && typeof m.file === "string" && m.file)
      : [],
  };
}

export async function engineStatus() {
  if (!bridgeAvailable()) return unavailableStatus();
  try {
    return normaliseStatus(await call("local_engine_status"));
  } catch (error) {
    return unavailableStatus(error && error.message ? error.message : "The engine status could not be read.");
  }
}

export async function engineLoad({ file, contextTokens = RECOMMENDED_CONTEXT, idleTimeoutSec = RECOMMENDED_IDLE_SEC, threads = 0, backend = "cpu" } = {}) {
  if (!validModelFileName(file)) throw invalid("The model file name is not valid.");
  const raw = await call("local_engine_load", { file, contextTokens, idleTimeoutSec, threads, backend });
  return normaliseStatus(raw);
}

export async function engineUnload() {
  return normaliseStatus(await call("local_engine_unload"));
}

export async function engineTouch(busy) {
  try {
    return normaliseStatus(await call("local_engine_touch", { busy: Boolean(busy) }));
  } catch {
    return null;
  }
}

export async function engineDownload(entry) {
  const item = entry && typeof entry === "object" ? entry : {};
  if (!validModelFileName(item.file)) throw invalid("The model file name is not valid.");
  let url = "";
  try { url = new URL(String(item.url || "")).toString(); } catch { url = ""; }
  if (!/^https:\/\/(?:huggingface\.co|hf-mirror\.com)\//i.test(url)) {
    throw invalid("Models can only be downloaded from the official Hugging Face repositories in the model catalogue.");
  }
  if (!/^[0-9a-f]{64}$/i.test(String(item.sha256 || ""))) {
    throw invalid("A SHA-256 checksum is required before downloading a model.");
  }
  const sizeBytes = Number(item.sizeBytes);
  if (!Number.isFinite(sizeBytes) || sizeBytes < 1024 * 1024) {
    throw invalid("The expected model size is not valid.");
  }
  return call("local_engine_download", {
    file: String(item.file).trim(),
    url: String(item.url).trim(),
    sha256: String(item.sha256).trim().toLowerCase(),
    sizeBytes,
    label: item.label || item.file,
    source: item.source || item.repo || "",
    licence: item.licence || "",
    quant: item.quant || "",
  });
}

export async function engineCancelDownload() {
  return call("local_engine_download_cancel");
}

export async function engineRemove(file) {
  if (!validModelFileName(file)) throw invalid("The model file name is not valid.");
  return normaliseStatus(await call("local_engine_remove", { file }));
}
