// Code Companion — bridge between the web UI and the Rust shell (Tauri 2).
// Every backend call goes through invoke(). In a plain browser tab there is no
// Rust shell, so calls fail with the clear NO_DESKTOP error instead of pretending.

const g = typeof window !== "undefined" ? window : {};

function core() {
  const api = g.__TAURI__;
  if (api && api.core && typeof api.core.invoke === "function") return api.core;
  if (g.__CC_DEV_PREVIEW__ && typeof g.__CC_DEV_PREVIEW__.invoke === "function") return g.__CC_DEV_PREVIEW__;
  return null;
}

/** True when the Rust shell (or the marked browser preview shim) is available. */
export function isDesktop() {
  return core() !== null;
}

/** True only inside the real desktop shell, not the browser preview shim. */
export function isTauri() {
  return !!(g.__TAURI__ && g.__TAURI__.core && typeof g.__TAURI__.core.invoke === "function");
}

export function makeError(code, message, extra = {}) {
  return { code, message, ...extra };
}

export function normalizeError(error) {
  if (error && typeof error === "object" && typeof error.code === "string" && typeof error.message === "string") {
    return error;
  }
  if (typeof error === "string") {
    try {
      const parsed = JSON.parse(error);
      if (parsed && typeof parsed.code === "string") return parsed;
    } catch { /* plain string error */ }
    return { code: "ERROR", message: error };
  }
  const message = error && error.message ? String(error.message) : "Something went wrong.";
  return { code: "ERROR", message };
}

/**
 * Call a Rust command. `req` is the single request struct (camelCase fields),
 * or undefined for commands that take no request.
 */
export async function invoke(command, req) {
  const api = core();
  if (!api) {
    throw makeError("NO_DESKTOP", "This needs the Code Companion desktop app.");
  }
  try {
    return req === undefined ? await api.invoke(command) : await api.invoke(command, { req });
  } catch (error) {
    throw normalizeError(error);
  }
}

/** Subscribe to a Tauri event. Returns an unlisten function (no-op outside Tauri). */
export function listen(event, handler) {
  const api = g.__TAURI__;
  if (!api || !api.event || typeof api.event.listen !== "function") return () => {};
  let unlisten = null;
  let stopped = false;
  api.event.listen(event, handler).then((fn) => {
    if (stopped) { try { fn(); } catch { /* ignore */ } } else { unlisten = fn; }
  }).catch(() => {});
  return () => {
    stopped = true;
    if (unlisten) { try { unlisten(); } catch { /* ignore */ } }
  };
}

function currentWindow() {
  const api = g.__TAURI__;
  if (!api || !api.window || typeof api.window.getCurrentWindow !== "function") return null;
  try { return api.window.getCurrentWindow(); } catch { return null; }
}

/** Native window controls for the custom title bar. */
export const win = {
  async minimize() { const w = currentWindow(); if (w) await w.minimize(); },
  async toggleMaximize() { const w = currentWindow(); if (w) await w.toggleMaximize(); },
  async close() { const w = currentWindow(); if (w) await w.close(); },
  async isMaximized() {
    const w = currentWindow();
    if (!w) return false;
    try { return await w.isMaximized(); } catch { return false; }
  },
  async onResized(fn) {
    const w = currentWindow();
    if (!w || typeof w.onResized !== "function") return () => {};
    try {
      const un = await w.onResized(fn);
      return typeof un === "function" ? un : () => {};
    } catch { return () => {}; }
  },
};

/** Open an http(s) link in the default browser. */
export async function openExternal(url) {
  const value = String(url || "").trim();
  let parsed = null;
  try { parsed = new URL(value); } catch { parsed = null; }
  if (!parsed || (parsed.protocol !== "https:" && parsed.protocol !== "http:")) {
    throw makeError("VALIDATION", "Only http and https links can be opened.");
  }
  if (isTauri()) return invoke("open_external", { url: parsed.href });
  window.open(parsed.href, "_blank", "noopener");
  return {};
}

/** Format milliseconds as a short wait, e.g. "45s" or "2m 10s". */
export function formatWait(ms) {
  const total = Math.max(0, Math.ceil(Number(ms || 0) / 1000));
  if (total < 60) return `${total}s`;
  const m = Math.floor(total / 60);
  const s = total % 60;
  return s ? `${m}m ${s}s` : `${m}m`;
}

/** Human byte size, e.g. "83 MB". */
export function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
