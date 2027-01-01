// Code Companion — soft, clean UI sounds. Synthesised with Web Audio; no files.
// Settings → Feel → Sound volume owns one master gain; every voice sits under it.
//
// The palette is short and dry: a filtered-noise tick gives the start, a warm sine
// body with a quick pitch settle gives the weight, and nothing rings for long.
// No reverb, no stacked chimes, no harsh waves, so clicks stay light even in a row.

let enabled = true;
let level = 0.6; // 0..1, from settings.soundVolume (0..100)
let ctx = null;
let master = null;
let noise = null;
let lastKind = "";
let lastAt = 0;
let tapVoices = [];
let tapAt = -1;

// Each kind is a list of voices. A tone is { k: "tone", f, to?, t, d, g }:
// start frequency, optional slide target, start offset, decay, peak gain.
// A tick is { k: "tick", f, t, d, g, q? }: band-passed noise for a soft touch.
// Peaks are gains before the master level, tuned so every sound feels similar.
const KINDS = {
  tap: [
    { k: "tick", f: 2300, t: 0, d: 0.016, g: 0.07 },
    { k: "tone", f: 560, to: 470, t: 0, d: 0.05, g: 0.16 },
  ],
  tab: [
    { k: "tick", f: 1900, t: 0, d: 0.016, g: 0.055 },
    { k: "tone", f: 440, to: 392, t: 0, d: 0.055, g: 0.15 },
  ],
  pop: [
    { k: "tick", f: 3200, t: 0, d: 0.012, g: 0.045 },
    { k: "tone", f: 587.33, to: 880, t: 0, d: 0.075, g: 0.16 },
  ],
  open: [
    { k: "tick", f: 2000, t: 0, d: 0.014, g: 0.05 },
    { k: "tone", f: 440, t: 0, d: 0.1, g: 0.13 },
    { k: "tone", f: 587.33, t: 0.06, d: 0.13, g: 0.12 },
  ],
  close: [
    { k: "tick", f: 1800, t: 0, d: 0.012, g: 0.04 },
    { k: "tone", f: 587.33, t: 0, d: 0.09, g: 0.12 },
    { k: "tone", f: 440, t: 0.055, d: 0.12, g: 0.11 },
  ],
  "toggle-on": [
    { k: "tick", f: 2400, t: 0, d: 0.012, g: 0.045 },
    { k: "tone", f: 440, to: 660, t: 0, d: 0.09, g: 0.15 },
  ],
  "toggle-off": [
    { k: "tick", f: 1900, t: 0, d: 0.012, g: 0.045 },
    { k: "tone", f: 660, to: 440, t: 0, d: 0.09, g: 0.14 },
  ],
  run: [
    { k: "tick", f: 2400, t: 0, d: 0.014, g: 0.05 },
    { k: "tone", f: 392, t: 0, d: 0.09, g: 0.12 },
    { k: "tone", f: 523.25, t: 0.055, d: 0.1, g: 0.13 },
    { k: "tone", f: 659.25, t: 0.11, d: 0.13, g: 0.12 },
  ],
  stop: [
    { k: "tone", f: 392, to: 293.66, t: 0, d: 0.14, g: 0.16 },
    { k: "tone", f: 196, t: 0.02, d: 0.14, g: 0.07 },
  ],
  done: [
    { k: "tone", f: 523.25, t: 0, d: 0.12, g: 0.12 },
    { k: "tone", f: 659.25, t: 0.075, d: 0.13, g: 0.12 },
    { k: "tone", f: 783.99, t: 0.15, d: 0.18, g: 0.11 },
  ],
  copy: [
    { k: "tick", f: 2800, t: 0, d: 0.012, g: 0.045 },
    { k: "tone", f: 783.99, t: 0, d: 0.06, g: 0.1 },
    { k: "tone", f: 1046.5, t: 0.05, d: 0.075, g: 0.09 },
  ],
  save: [
    { k: "tone", f: 523.25, t: 0, d: 0.1, g: 0.12 },
    { k: "tone", f: 783.99, t: 0.07, d: 0.14, g: 0.11 },
  ],
  win: [
    { k: "tone", f: 523.25, t: 0, d: 0.14, g: 0.11 },
    { k: "tone", f: 659.25, t: 0.08, d: 0.15, g: 0.11 },
    { k: "tone", f: 783.99, t: 0.16, d: 0.16, g: 0.11 },
    { k: "tone", f: 1046.5, t: 0.24, d: 0.3, g: 0.12 },
    { k: "tone", f: 1567.98, t: 0.24, d: 0.22, g: 0.025 },
  ],
  warn: [
    { k: "tone", f: 349.23, t: 0, d: 0.11, g: 0.13 },
    { k: "tone", f: 277.18, t: 0.095, d: 0.16, g: 0.12 },
  ],
  error: [
    { k: "tone", f: 233.08, to: 174.61, t: 0, d: 0.19, g: 0.16 },
    { k: "tone", f: 116.54, t: 0.02, d: 0.18, g: 0.06 },
  ],
  lock: [
    { k: "tone", f: 392, t: 0, d: 0.1, g: 0.12 },
    { k: "tone", f: 293.66, t: 0.075, d: 0.12, g: 0.11 },
    { k: "tone", f: 220, t: 0.15, d: 0.16, g: 0.1 },
  ],
};

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

/** Master gain for a 0..1 volume: an even-feeling curve that stays far below clipping. */
export function soundGain(volume) {
  return Math.pow(clamp(Number(volume) || 0, 0, 1), 1.7) * 0.9;
}

/** Read the sound settings. Called by applyAppearance whenever settings change. */
export function applySoundSettings(settings) {
  enabled = settings.uiSounds !== false;
  level = clamp(Number(settings.soundVolume ?? 60), 0, 100) / 100;
  if (master && ctx) {
    try { master.gain.setTargetAtTime(soundGain(level), ctx.currentTime, 0.015); } catch { master.gain.value = soundGain(level); }
  }
}

function audio() {
  if (ctx) return ctx;
  try {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    try { ctx = new Ctor({ latencyHint: "interactive" }); } catch { ctx = new Ctor(); }
  } catch { ctx = null; return null; }
  try {
    master = ctx.createGain();
    master.gain.value = soundGain(level);
    // A gentle glue keeps stacked notes smooth without pumping the quiet ones.
    if (ctx.createDynamicsCompressor) {
      const glue = ctx.createDynamicsCompressor();
      glue.threshold.value = -16;
      glue.knee.value = 20;
      glue.ratio.value = 2;
      glue.attack.value = 0.004;
      glue.release.value = 0.12;
      master.connect(glue);
      glue.connect(ctx.destination);
    } else {
      master.connect(ctx.destination);
    }
    // One short noise buffer powers every tactile tick.
    const len = Math.max(1, Math.floor(ctx.sampleRate * 0.25));
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
  } catch {
    try { if (master) master.disconnect(); } catch { /* nothing to free */ }
    ctx = null; master = null; noise = null;
    return null;
  }
  return ctx;
}

function playTone(c, voice, at) {
  const dur = voice.d;
  const t0 = at + (voice.t || 0);
  const osc = c.createOscillator();
  const env = c.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(voice.f, t0);
  if (voice.to) osc.frequency.exponentialRampToValueAtTime(voice.to, t0 + Math.min(dur * 0.75, 0.09));
  // A 4 ms attack removes the click, then a smooth exponential decay ends the note.
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.linearRampToValueAtTime(voice.g, t0 + 0.004);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(env);
  env.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
  osc.onended = () => { try { env.disconnect(); } catch { /* already gone */ } };
  return env;
}

function playTick(c, voice, at) {
  if (!noise) return null;
  const dur = voice.d;
  const t0 = at + (voice.t || 0);
  const src = c.createBufferSource();
  src.buffer = noise;
  const band = c.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = voice.f;
  band.Q.value = voice.q || 1;
  const env = c.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.linearRampToValueAtTime(voice.g, t0 + 0.002);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(band);
  band.connect(env);
  env.connect(master);
  const offset = Math.random() * Math.max(0, noise.duration - dur - 0.04);
  src.start(t0, offset, dur + 0.03);
  src.onended = () => {
    try { band.disconnect(); env.disconnect(); } catch { /* already gone */ }
  };
  return env;
}

/** Play one short sound. Silent when sounds are off or the volume is 0. */
export function tone(kind = "tap") {
  if (!enabled || level <= 0) return;
  const c = audio();
  if (!c || !master) return;
  if (c.state !== "running" && typeof c.resume === "function") {
    try {
      const resumed = c.resume();
      if (resumed && typeof resumed.catch === "function") resumed.catch(() => {});
    } catch { /* needs a gesture */ }
  }
  const now = c.currentTime;
  // One tick per gesture: a fast double click must not stack two sounds into a knock.
  if (lastKind === kind && now - lastAt < 0.028) return;
  lastKind = kind;
  lastAt = now;
  if (now - tapAt >= 0.12) tapVoices = [];
  if (kind === "tap") {
    tapVoices = [];
    tapAt = now;
  } else if (tapVoices.length) {
    // A click that opens a celebration or an alert fades its tick instead of stacking under it.
    for (const env of tapVoices) {
      try {
        env.gain.cancelScheduledValues(now);
        env.gain.setTargetAtTime(0.0001, now, 0.006);
      } catch { /* already gone */ }
    }
    tapVoices = [];
  }
  for (const voice of KINDS[kind] || KINDS.tap) {
    try {
      const env = voice.k === "tick" ? playTick(c, voice, now) : playTone(c, voice, now);
      if (env && kind === "tap") tapVoices.push(env);
    } catch { /* audio must never break an action */ }
  }
}

const TAP_SELECTOR = [
  ".switch", ".seg button", ".search-trigger", ".refine-btn", ".refine-side", ".cc-uw-btn",
  ".lesson-card", ".acc-head", ".btn", ".chip", ".nav-link", ".icon-btn", ".avatar-btn",
  ".font-tile", ".bg-tile", ".swatch", ".cc-tb-btn", ".cc-vibe", ".cc-seg-btn", ".cc-reveal",
  ".sf-chip", ".sr-item", ".se-chip", ".se-all", ".sf-clear", ".studio-tab-btn",
  ".example-card", ".snip-open", ".quick-tool", ".track-card", ".cc-link", ".tile-btn", ".cc-chip",
  ".refine-tab", ".admin-tab", ".vtabs button",
].join(", ");

const OPENERS = new Set(["search-trigger", "refine-btn", "refine-side"]);

/** Quiet ticks and chimes on app controls, once the app is open. */
export function installUiSounds() {
  if (installUiSounds.done) return;
  installUiSounds.done = true;
  document.addEventListener("click", (event) => {
    if (!enabled) return;
    const target = event.target?.closest?.(TAP_SELECTOR);
    if (!target || target.disabled || target.getAttribute("aria-disabled") === "true") return;
    // Controls that play their own sound on purpose (Run, Copy, Save, sidebar arrow) stay in charge.
    if (target.closest("[data-own-sound]")) return;
    if (target.matches(".refine-tab, .admin-tab, .vtabs button, .studio-tab-btn")) {
      tone("tab");
      return;
    }
    if (target.classList.contains("switch") || target.closest(".seg")) {
      const pressed = target.getAttribute("aria-checked") === "true" || target.getAttribute("aria-pressed") === "true";
      tone(pressed ? "toggle-off" : "toggle-on");
      return;
    }
    if (target.classList.contains("cc-chip")) {
      tone(target.getAttribute("aria-pressed") === "true" ? "toggle-off" : "toggle-on");
      return;
    }
    if (target.classList.contains("acc-head")) {
      tone(target.getAttribute("aria-expanded") === "true" ? "close" : "open");
      return;
    }
    if ([...target.classList].some((name) => OPENERS.has(name))) {
      tone("open");
      return;
    }
    if (target.classList.contains("cc-vibe") || target.classList.contains("example-card") || target.classList.contains("sr-item")) {
      tone("pop");
      return;
    }
    tone("tap");
  }, true);
}
