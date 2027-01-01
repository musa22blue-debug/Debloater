// Refine AI 6 — hardware detection.
// Real numbers only. RAM comes from the Rust shell when it is available; in a
// plain browser tab the coarse deviceMemory hint is used and labelled as such.
// When no number is known, fields stay null.

import { invoke as bridgeInvoke } from "../cc/bridge.js";

function finiteNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * A graphics adapter name from the WebView's WebGL renderer string, when the
 * webview exposes it. It is a hint only: it does not report VRAM and privacy
 * browsers may mask it. Returns null when nothing is available.
 */
export function getGpuHint() {
  if (typeof document === "undefined" || !document || typeof document.createElement !== "function") return null;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    if (!gl) return null;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const raw = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    const name = String(raw || "").trim().slice(0, 160);
    try { const lose = gl.getExtension("WEBGL_lose_context"); if (lose) lose.loseContext(); } catch { /* optional */ }
    return name ? { name, source: "webgl" } : null;
  } catch {
    return null;
  }
}

/** What a browser tab can see about this computer. */
export function getBrowserHardware() {
  const nav = typeof navigator !== "undefined" && navigator ? navigator : null;
  const cpus = finiteNumber(nav?.hardwareConcurrency);
  const memoryGb = finiteNumber(nav?.deviceMemory);
  return {
    cpus: cpus === null ? null : Math.round(cpus),
    // deviceMemory is rounded and often capped (for example at 8 GB). It is a hint only.
    totalRamGbEstimate: memoryGb,
    ramSource: memoryGb === null ? "none" : "browser",
    os: "browser",
    gpu: getGpuHint(),
  };
}

/** Ask the Rust shell for real system data. Returns null in a browser tab. */
export async function getSystemInfo(invokeFn) {
  if (typeof invokeFn !== "function") return null;
  try {
    const info = await invokeFn("refine_system_info");
    return info && typeof info === "object" ? info : null;
  } catch {
    return null;
  }
}

/** Merge system data over browser hints. Unknown values stay null. */
export async function getHardwareInfo({ invoke: invokeFn } = {}) {
  const call = typeof invokeFn === "function" ? invokeFn : bridgeInvoke;
  const browser = getBrowserHardware();
  const system = await getSystemInfo(call);
  const notes = [];

  const cpus = finiteNumber(system?.cpus) ?? browser.cpus;
  let totalRamMb = finiteNumber(system?.totalRamMb);
  if (totalRamMb !== null) totalRamMb = Math.round(totalRamMb);
  if (totalRamMb === null && browser.totalRamGbEstimate !== null) {
    totalRamMb = Math.round(browser.totalRamGbEstimate * 1024);
  }
  let availableRamMb = finiteNumber(system?.availableRamMb);
  if (availableRamMb !== null) availableRamMb = Math.round(availableRamMb);

  let ramSource = "none";
  if (finiteNumber(system?.totalRamMb) !== null) ramSource = "system";
  else if (browser.totalRamGbEstimate !== null) ramSource = "browser";

  if (ramSource === "browser") {
    notes.push("RAM is a coarse browser hint (deviceMemory is rounded and can be capped). Treat it as an estimate.");
  } else if (ramSource === "none") {
    notes.push("Total RAM is not known in this context. Model fit checks stay open until system data is available.");
  }
  if (system?.python) notes.push("Python information came from the desktop shell.");

  return {
    cpus,
    totalRamMb,
    availableRamMb,
    ramSource,
    os: system?.os ?? browser.os,
    arch: system?.arch ?? null,
    appVersion: system?.appVersion ?? null,
    python: system?.python ?? null,
    gpu: system?.gpu ?? browser.gpu ?? null,
    notes,
  };
}

/**
 * Dedicated GPU memory in MB, only from explicit dedicated fields. Some APIs
 * report shared system memory for integrated graphics; shared memory is never
 * dedicated VRAM and is never counted here. Unknown stays null.
 */
export function dedicatedVramMb(gpu) {
  if (!gpu || typeof gpu !== "object") return null;
  const raw = gpu.dedicatedVramMb ?? gpu.dedicated_vram_mb ?? gpu.vramMb ?? gpu.vram_mb;
  const value = finiteNumber(raw);
  return value === null ? null : Math.round(value);
}

/** True when a GPU object reports shared memory and no dedicated VRAM. */
export function hasSharedGpuMemory(gpu) {
  if (!gpu || typeof gpu !== "object") return false;
  if (dedicatedVramMb(gpu) !== null) return false;
  return finiteNumber(gpu.sharedMemoryMb ?? gpu.shared_memory_mb ?? gpu.sharedVramMb ?? gpu.shared_vram_mb) !== null;
}

/**
 * Turn the readings into a plain-language hardware assessment. It uses only
 * measured memory and CPU-thread data. Dedicated GPU memory is used only when
 * a caller supplies it explicitly; shared graphics memory is never counted as
 * VRAM. CPU model and disk space are not detected in this build, so no claim
 * is made about them.
 */
export function assessHardware(hw) {
  const totalRamMb = finiteNumber(hw && hw.totalRamMb);
  const cpus = finiteNumber(hw && hw.cpus);
  const gpu = hw && hw.gpu && hw.gpu.name ? hw.gpu.name : "";
  const base = {
    totalRamMb: totalRamMb === null ? null : Math.round(totalRamMb),
    cpus,
    usableRamMb: usableRamMb(totalRamMb),
    gpu,
    gpuVramMb: dedicatedVramMb(hw && hw.gpu),
    storageFreeMb: null,
  };
  if (hasSharedGpuMemory(hw && hw.gpu)) {
    base.gpuMemoryNote = "Only shared graphics memory is reported for this GPU; it is not dedicated VRAM.";
  }
  if (totalRamMb === null) {
    return { ...base, level: "unknown", title: "Hardware is only partly known", detail: "Total RAM could not be read here. In the desktop app the system shell reports it; in a browser tab the value is a coarse hint." };
  }
  const gb = totalRamMb / 1024;
  let level = "limited";
  let title = "Limited by available memory";
  let detail = "This computer has less than 8 GB of RAM. Use small models (1B to 2B at Q4) and keep other apps closed while a model is loaded.";
  if (gb >= 32) {
    level = "large";
    title = "Suitable for larger local models";
    detail = "With 32 GB or more, models up to about 14B at Q4 can fit after the 3 GB reserve, though CPU-only answers will be slow. Start with the 4B model.";
  } else if (gb >= 15) {
    level = "moderate";
    title = "Suitable for moderate local models";
    detail = "With 16 GB, a 4B model at Q4 fits comfortably and leaves room for Windows and the app. An 8B model at Q4 is possible but slower on CPU.";
  } else if (gb >= 7.5) {
    level = "light";
    title = "Suitable for lightweight models";
    detail = "With 8 GB, a 4B model at Q4 is the sensible upper limit. Close other apps before loading it.";
  }
  return { ...base, level, title, detail };
}

/** Memory that a model may safely use, after a reserve for Windows and the app. */
export function usableRamMb(totalRamMb, { reservedMb = 3072 } = {}) {
  const total = Number(totalRamMb);
  if (!Number.isFinite(total) || total <= 0) return null;
  const reserve = Number.isFinite(Number(reservedMb)) && Number(reservedMb) >= 0 ? Number(reservedMb) : 3072;
  return Math.max(0, Math.round(total - reserve));
}
