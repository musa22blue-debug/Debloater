// Small DOM + formatting helpers shared by every view.
import { applySoundSettings, tone } from "./sound.js";
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

export function icon(name, cls = "") {
  return `<svg${cls ? ` class="${cls}"` : ""} aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

/** Inline markdown: `code`, **bold**, *italic*, [links](https://…). */
export function md(value) {
  let out = esc(value);
  out = out.replace(/`([^`]+)`/g, (_m, code) => `<code>${code}</code>`);
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  out = out.replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s.,;:!?)])/g, "$1<em>$2</em>");
  out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  out = out.replace(/\[([^\]]+)\]\((#[^)\s]+)\)/g, '<a href="$2">$1</a>');
  return out;
}

export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
export const uid = (prefix = "id") => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
export const formatMinutes = (m) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60 ? `${m % 60}m` : ""}`.trim() : `${m} min`);

export function debounce(fn, wait = 220) {
  let t;
  const wrapped = (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
  wrapped.flush = (...args) => { clearTimeout(t); fn(...args); };
  return wrapped;
}

/* ---------- dates (always local, never UTC-shifted) ---------- */
export function dayKey(date = new Date()) {
  const d = date instanceof Date ? date : parseDate(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function parseDate(key) {
  if (key instanceof Date) return key;
  const [y, m, d] = String(key).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}
export function addDays(key, n) {
  const d = parseDate(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}
export function daysBetween(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / 86400000);
}
export function weekdayShort(key) {
  return parseDate(key).toLocaleDateString(undefined, { weekday: "short" });
}
export function formatDateLong(key) {
  return parseDate(key).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
}
export function formatDateShort(key) {
  return parseDate(key).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
export function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Still up" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

/* ---------- Python syntax highlighting ---------- */
const PY_RE = /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|[rbfu]{0,2}"(?:\\.|[^"\\\n])*"|[rbfu]{0,2}'(?:\\.|[^'\\\n])*')|\b(def|class|import|from|as|return|if|elif|else|for|while|in|not|and|or|is|None|True|False|pass|break|continue|try|except|finally|raise|with|lambda|yield|global|nonlocal|assert|del|async|await|match|case)\b|\b(print|len|range|int|str|float|bool|list|dict|set|tuple|sum|min|max|abs|round|sorted|enumerate|zip|open|input|type|isinstance|map|filter|reversed|any|all|super)\b|\b(\d+\.?\d*)\b|(@[\w.]+)/g;

// GDScript shares Python's shape: # comments, quoted strings and indentation.
// Keywords and types differ, so the lesson view picks this pattern by language.
const GD_RE = /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|\b(func|var|const|extends|class_name|signal|static|enum|match|when|if|elif|else|for|while|in|not|and|or|is|null|true|false|return|break|continue|pass|await|yield|super|self|class|tool|export|onready|as|void|breakpoint|preload)\b|\b(print|Vector2|Vector3|Color|Input|InputEvent|Node|Node2D|CharacterBody2D|Area2D|StaticBody2D|Sprite2D|Label|Button|Control|CanvasLayer|Timer|Camera2D|Tween|AudioStreamPlayer|PackedScene|ConfigFile|FileAccess|randf_range|randi_range|randf|randi|range|str|int|float|min|max|abs|clamp|ceil|floor|round|get_node|get_tree|is_on_floor|move_and_slide|queue_free|create_tween|instantiate|add_child|change_scene_to_file|reload_current_scene)\b|\b(\d+\.?\d*)\b|(@[\w.]+)/g;

export function highlight(code, lang = "python") {
  let out = "";
  let last = 0;
  // Keep tabs intact: the editor's <pre> and textarea both use tab-size: 4,
  // so mixed indentation stays aligned with the real caret.
  const text = String(code);
  let m;
  const pattern = lang === "gdscript" ? GD_RE : PY_RE;
  pattern.lastIndex = 0;
  while ((m = pattern.exec(text))) {
    out += esc(text.slice(last, m.index));
    const cls = m[1] ? "tok-com" : m[2] ? "tok-str" : m[3] ? "tok-kw" : m[4] ? "tok-bi" : m[5] ? "tok-num" : "tok-deco";
    out += `<span class="${cls}">${esc(m[0])}</span>`;
    last = m.index + m[0].length;
  }
  out += esc(text.slice(last));
  return out;
}

/** The visible result of a run: printed output, stderr, then the traceback. */
export function resultOutput(result, fallback = "") {
  const parts = [];
  if (result.stdout) parts.push(result.stdout.replace(/\n+$/, ""));
  if (result.stderr) parts.push(result.stderr.replace(/\n+$/, ""));
  if (result.error) parts.push(result.error.replace(/\n+$/, ""));
  return parts.length ? parts.join("\n") : fallback;
}

/* ---------- toast ---------- */
export function toast(message, opts = {}) {
  const root = $("#toasts");
  if (!root) return;
  const kind = opts.kind || "";
  if (kind === "bad") tone("error");
  else if (kind === "warn") tone("warn");
  const node = document.createElement("div");
  node.className = `toast ${kind}`;
  node.setAttribute("role", "status");
  const ico = kind === "bad" ? "x" : kind === "warn" ? "info" : kind === "good" ? "check" : "sparkle";
  node.innerHTML = `<span class="t-ico">${icon(ico)}</span><div>${opts.title ? `<b>${esc(opts.title)}</b> ` : ""}${esc(message)}</div>`;
  root.appendChild(node);
  const close = () => {
    if (!node.isConnected) return;
    node.classList.add("out");
    setTimeout(() => node.remove(), 320);
  };
  node.addEventListener("click", close);
  setTimeout(close, opts.timeout || 3600);
}

/* ---------- dialogs ---------- */
const trapStack = [];
function topTrap() {
  for (let i = trapStack.length - 1; i >= 0; i -= 1) {
    if (trapStack[i].live()) return trapStack[i];
  }
  return null;
}
function onTrapKey(e) {
  if (e.key !== "Tab") return;
  const active = topTrap();
  if (!active) return;
  const list = active.focusables();
  if (!list.length) return;
  const first = list[0];
  const last = list[list.length - 1];
  const current = document.activeElement;
  if (!active.container.contains(current)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  } else if (e.shiftKey && current === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && current === last) {
    e.preventDefault();
    first.focus();
  }
}
function onTrapFocus(e) {
  const active = topTrap();
  if (!active || active.container.contains(e.target)) return;
  const list = active.focusables();
  if (list.length) list[0].focus();
}
export function trap(container) {
  const api = {
    container,
    live: () => container.isConnected && container.getClientRects().length > 0,
    focusables: () => Array.from(container.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter((n) => !n.disabled && n.offsetParent !== null),
  };
  if (!trapStack.length) {
    document.addEventListener("keydown", onTrapKey, true);
    document.addEventListener("focusin", onTrapFocus);
  }
  trapStack.push(api);
  return () => {
    const index = trapStack.indexOf(api);
    if (index >= 0) trapStack.splice(index, 1);
    if (!trapStack.length) {
      document.removeEventListener("keydown", onTrapKey, true);
      document.removeEventListener("focusin", onTrapFocus);
    }
  };
}

export function confirmDialog({ title, body = "", confirm = "Confirm", cancel = "Cancel", danger = false }) {
  return new Promise((resolve) => {
    const host = $("#modalRoot");
    const wrap = document.createElement("div");
    wrap.className = "overlay";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML = `
      <div class="modal glass-strong" style="max-width:440px">
        <div class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" data-x type="button" aria-label="Close">${icon("x")}</button></div>
        <div class="modal-body"><p>${md(body)}</p>
          <div class="modal-actions">
            <button class="btn ghost" data-x type="button">${esc(cancel)}</button>
            <button class="btn ${danger ? "danger" : "primary"}" data-ok type="button">${esc(confirm)}</button>
          </div>
        </div>
      </div>`;
    host.appendChild(wrap);
    const untrap = trap(wrap);
    const off = () => { wrap.remove(); untrap(); document.removeEventListener("keydown", onEsc); };
    const done = (value) => { off(); resolve(value); };
    const onEsc = (e) => { if (e.key === "Escape") done(false); };
    document.addEventListener("keydown", onEsc);
    wrap.addEventListener("click", (e) => { if (e.target === wrap) done(false); });
    wrap.querySelectorAll("[data-x]").forEach((b) => b.addEventListener("click", () => done(false)));
    wrap.querySelector("[data-ok]").addEventListener("click", () => done(true));
    setTimeout(() => wrap.querySelector("[data-ok]").focus(), 30);
  });
}

export function promptDialog({ title, label = "Name", value = "", confirm = "Save" }) {
  return new Promise((resolve) => {
    const host = $("#modalRoot");
    const wrap = document.createElement("div");
    wrap.className = "overlay";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML = `
      <div class="modal glass-strong" style="max-width:420px">
        <div class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" data-x type="button" aria-label="Close">${icon("x")}</button></div>
        <form class="modal-body">
          <label class="set-label" for="promptInput">${esc(label)}</label>
          <input class="input" id="promptInput" style="width:100%;margin-top:8px" value="${esc(value)}" autocomplete="off" />
          <div class="modal-actions">
            <button class="btn ghost" type="button" data-x>Cancel</button>
            <button class="btn primary" type="submit">${esc(confirm)}</button>
          </div>
        </form>
      </div>`;
    host.appendChild(wrap);
    const input = wrap.querySelector("#promptInput");
    const untrap = trap(wrap);
    const off = () => { wrap.remove(); untrap(); document.removeEventListener("keydown", onEsc); };
    const done = (v) => { off(); resolve(v); };
    const onEsc = (e) => { if (e.key === "Escape") done(null); };
    document.addEventListener("keydown", onEsc);
    wrap.addEventListener("click", (e) => { if (e.target === wrap) done(null); });
    wrap.querySelectorAll("[data-x]").forEach((b) => b.addEventListener("click", () => done(null)));
    wrap.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); done(input.value.trim()); });
    setTimeout(() => { input.focus(); input.select(); }, 40);
  });
}

export function inputDialog({ title, intro = "", fields = [], confirm = "Run with input", cancel = "Cancel" }) {
  return new Promise((resolve) => {
    const host = $("#modalRoot");
    if (!host) { resolve(null); return; }
    const wrap = document.createElement("div");
    wrap.className = "overlay";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.setAttribute("aria-labelledby", "inputDialogTitle");
    wrap.innerHTML = `
      <div class="modal glass-strong input-modal">
        <div class="modal-head"><h2 id="inputDialogTitle">${esc(title)}</h2><button class="icon-btn" data-x type="button" aria-label="Close">${icon("x")}</button></div>
        <form class="modal-body" novalidate>
          ${intro ? `<p class="input-intro">${esc(intro)}</p>` : ""}
          <div class="input-fields">
            ${fields.map((field, index) => `
              <label class="input-field" for="pgInput${index}">
                <span class="input-field-label"><i>${index + 1}</i> ${esc(field.label || `Value ${index + 1}`)}</span>
                <input class="input" id="pgInput${index}" data-input-value="${index}" type="text" autocomplete="off" spellcheck="false" value="${esc(field.value ?? "")}" />
              </label>`).join("")}
          </div>
          <p class="input-hint">${icon("lock")} Values stay in this browser. Leave a field blank only if the program should read an empty line.</p>
          <div class="modal-actions">
            <button class="btn ghost" type="button" data-x>${esc(cancel)}</button>
            <button class="btn primary" type="submit">${icon("play")} ${esc(confirm)}</button>
          </div>
        </form>
      </div>`;
    host.appendChild(wrap);
    const first = wrap.querySelector("[data-input-value]");
    const untrap = trap(wrap);
    const off = () => { wrap.remove(); untrap(); document.removeEventListener("keydown", onEsc); };
    const done = (value) => { off(); resolve(value); };
    const onEsc = (event) => { if (event.key === "Escape") done(null); };
    document.addEventListener("keydown", onEsc);
    wrap.addEventListener("click", (event) => { if (event.target === wrap) done(null); });
    wrap.querySelectorAll("[data-x]").forEach((button) => button.addEventListener("click", () => done(null)));
    wrap.querySelector("form").addEventListener("submit", (event) => {
      event.preventDefault();
      done(Array.from(wrap.querySelectorAll("[data-input-value]")).map((node) => node.value));
    });
    setTimeout(() => {
      const focus = first || wrap.querySelector('[type="submit"]');
      focus?.focus();
      if (first && typeof first.select === "function") first.select();
    }, 40);
  });
}

/* ---------- clipboard + download ---------- */
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    area.remove();
    return ok;
  }
}

export function download(filename, text, type = "application/json") {
  // Returns true when the browser accepted the download, so callers can show clear feedback.
  try {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noopener";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  } catch {
    return false;
  }
}

/* ---------- appearance (kept DOM-only so state can call it) ---------- */
export function resolveTheme(theme) {
  if (theme !== "system") return theme;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function hexToRgb(hex) {
  const value = String(hex || "").replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(value)) return null;
  return [0, 2, 4].map((index) => parseInt(value.slice(index, index + 2), 16));
}

function mixHex(hex, target = "#ffffff", amount = 0.28) {
  const a = hexToRgb(hex);
  const b = hexToRgb(target);
  if (!a || !b) return hex;
  const mixed = a.map((channel, index) => Math.round(channel + (b[index] - channel) * amount));
  return `#${mixed.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

const INK_LIGHT = "#ffffff";
const INK_DARK = "#14121f";
function channelLuminance(channel) {
  const value = channel / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}
function relativeLuminance(rgb) {
  return 0.2126 * channelLuminance(rgb[0]) + 0.7152 * channelLuminance(rgb[1]) + 0.0722 * channelLuminance(rgb[2]);
}
// WCAG contrast ratio between two opaque colours (hex strings or [r,g,b]).
export function contrastRatio(a, b) {
  const ra = Array.isArray(a) ? a : hexToRgb(a);
  const rb = Array.isArray(b) ? b : hexToRgb(b);
  if (!ra || !rb) return 0;
  const la = relativeLuminance(ra);
  const lb = relativeLuminance(rb);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}
function hexOf(rgb) {
  return `#${rgb.map((channel) => Math.max(0, Math.min(255, Math.round(channel))).toString(16).padStart(2, "0")).join("")}`;
}
// Keep a custom accent readable on the page surface: mix it toward black
// (light theme) or white (dark theme) until links and controls reach 4.5:1.
// Returns the original colour unchanged when it already passes.
export function readableAccent(hex, theme = "light") {
  const rgb = hexToRgb(hex);
  if (!rgb) return null;
  const base = hexOf(rgb);
  const dark = theme === "dark";
  const surface = hexToRgb(dark ? "#12101c" : "#ffffff");
  const target = hexToRgb(dark ? "#ffffff" : "#000000");
  const startRatio = contrastRatio(rgb, surface);
  if (startRatio >= 4.5) {
    return { base, effective: base, adjusted: false, ratio: Math.round(startRatio * 100) / 100 };
  }
  for (let step = 1; step <= 25; step += 1) {
    const amount = step * 0.04;
    const mixed = rgb.map((channel, index) => Math.round(channel + (target[index] - channel) * amount));
    const ratio = contrastRatio(mixed, surface);
    if (ratio >= 4.5) {
      return { base, effective: hexOf(mixed), adjusted: true, ratio: Math.round(ratio * 100) / 100 };
    }
  }
  return { base, effective: dark ? "#ffffff" : "#000000", adjusted: true, ratio: 21 };
}
// Honest contrast report for a custom accent: choose white or dark ink for
// text that sits on the accent, and flag colours that stay hard to read.
export function accentContrast(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return null;
  const norm = `#${rgb.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
  const onWhite = contrastRatio(rgb, hexToRgb(INK_LIGHT));
  const onDark = contrastRatio(rgb, hexToRgb(INK_DARK));
  const useLight = onWhite >= onDark;
  const inkRatio = useLight ? onWhite : onDark;
  const round = (value) => Math.round(value * 100) / 100;
  return {
    hex: norm,
    ink: useLight ? INK_LIGHT : INK_DARK,
    inkName: useLight ? "white" : "dark",
    inkRatio: round(inkRatio),
    onWhite: round(onWhite),
    onDark: round(onDark),
    ok: inkRatio >= 4.5,
    fair: inkRatio >= 3 && inkRatio < 4.5,
    warn: inkRatio < 3,
  };
}

export function applyAppearance(settings) {
  const root = document.documentElement;
  root.dataset.theme = resolveTheme(settings.theme || "light");
  const custom = hexToRgb(settings.accentCustom);
  root.dataset.accent = custom ? "custom" : settings.accent || "violet";
  root.dataset.font = ["editorial", "clean", "literary", "technical"].includes(settings.fontStyle) ? settings.fontStyle : "editorial";
  root.dataset.bg = settings.background || "aurora";
  root.dataset.motion = settings.motion === false ? "off" : "on";
  root.dataset.density = settings.density === "compact" ? "compact" : "cozy";
  applySoundSettings(settings);
  celebrateLevel = ["full", "subtle", "off"].includes(settings.celebrate) ? settings.celebrate : "full";
  const shape = ["sharp", "balanced", "rounded"].includes(settings.shape) ? settings.shape : "";
  const shapeCorner = { sharp: 8, balanced: 18, rounded: 28 }[shape];
  const corner = clamp(Number(shapeCorner ?? settings.corner ?? 18), 8, 30);
  root.dataset.shape = shape || "custom";
  root.style.setProperty("--r-xl", `${corner + 10}px`);
  root.style.setProperty("--r-lg", `${corner}px`);
  root.style.setProperty("--r-md", `${Math.max(8, corner - 5)}px`);
  root.style.setProperty("--r-sm", `${Math.max(6, corner - 9)}px`);
  if (custom) {
    const usable = readableAccent(settings.accentCustom, root.dataset.theme === "dark" ? "dark" : "light");
    const effective = hexToRgb(usable?.effective || settings.accentCustom);
    root.style.setProperty("--accent", usable?.effective || settings.accentCustom);
    root.style.setProperty("--accent-rgb", effective.join(", "));
    root.style.setProperty("--accent-2", mixHex(usable?.effective || settings.accentCustom));
    root.style.setProperty("--accent-soft", `rgba(${effective.join(", ")}, 0.12)`);
    root.style.setProperty("--accent-softer", `rgba(${effective.join(", ")}, 0.07)`);
    const contrast = accentContrast(usable?.effective || settings.accentCustom);
    if (contrast) {
      root.style.setProperty("--accent-ink", contrast.ink);
      root.dataset.accentCheck = usable?.adjusted ? "adjusted" : "as-is";
      root.dataset.accentTone = contrast.warn ? "low" : contrast.ok ? "good" : "fair";
      root.dataset.accentInk = contrast.inkName;
    }
  } else {
    ["--accent", "--accent-rgb", "--accent-2", "--accent-soft", "--accent-softer"].forEach((name) => root.style.removeProperty(name));
    root.style.removeProperty("--accent-ink");
    delete root.dataset.accentCheck;
    delete root.dataset.accentTone;
    delete root.dataset.accentInk;
  }
  root.style.setProperty("--glass-alpha", (clamp(Number(settings.glass ?? 62), 0, 100) / 100).toFixed(2));
  root.style.setProperty("--glass-blur", `${clamp(Number(settings.glassBlur ?? 26), 0, 40)}px`);
  root.style.setProperty("--font-scale", (clamp(Number(settings.fontScale ?? 100), 85, 130) / 100).toFixed(2));
  root.style.setProperty("--code-scale", (clamp(Number(settings.codeScale ?? 100), 85, 140) / 100).toFixed(2));
  const eyeOn = isEyeActive(settings);
  root.style.setProperty("--eye", eyeOn ? (clamp(Number(settings.eyeStrength ?? 30), 5, 80) / 100).toFixed(2) : "0");
  const eyeBtn = document.getElementById("eyeBtn");
  if (eyeBtn) {
    eyeBtn.setAttribute("aria-pressed", String(eyeOn));
    eyeBtn.title = eyeOn ? "Eye saver on — click to turn off" : "Eye saver off — click to turn on";
  }
}

export function isEyeActive(settings) {
  if (settings.eyeSaver) return true;
  const sched = settings.eyeSchedule;
  if (!sched || !sched.enabled) return false;
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const [onH, onM] = String(sched.on || "20:00").split(":").map(Number);
  const [offH, offM] = String(sched.off || "07:00").split(":").map(Number);
  const on = onH * 60 + (onM || 0);
  const off = offH * 60 + (offM || 0);
  return on <= off ? mins >= on && mins < off : mins >= on || mins < off;
}

let celebrateLevel = "full";

export function celebrate(count = 18) {
  if (celebrateLevel === "off") return;
  tone(count >= 14 ? "win" : "pop");
  if (document.documentElement.dataset.motion === "off") return;
  const bits = celebrateLevel === "subtle" ? Math.min(count, 8) : count;
  const layer = document.createElement("div");
  layer.className = "celebrate";
  const colors = ["#6c5cf6", "#a08dff", "#ef9327", "#ffc061", "#0e9463", "#5fd8c2", "#df3f7c"];
  for (let i = 0; i < bits; i += 1) {
    const bit = document.createElement("i");
    bit.className = "confetti";
    bit.style.left = `${45 + Math.random() * 10}%`;
    bit.style.top = `${34 + Math.random() * 10}%`;
    bit.style.background = colors[i % colors.length];
    bit.style.setProperty("--dx", `${(Math.random() - 0.5) * 320}px`);
    bit.style.setProperty("--dy", `${70 + Math.random() * 220}px`);
    bit.style.animationDelay = `${Math.random() * 0.08}s`;
    bit.style.animationDuration = `${0.85 + Math.random() * 0.4}s`;
    layer.appendChild(bit);
  }
  document.body.appendChild(layer);
  window.setTimeout(() => layer.remove(), 1500);
}

export function scrollTop() {
  window.scrollTo({ top: 0, behavior: "instant" in document.documentElement.style ? "instant" : "auto" });
}


/** Replay a short entrance animation on an element (tab panes, cards). */
export function swapIn(el, cls = "tab-swap") {
  if (!el || !el.classList) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}
