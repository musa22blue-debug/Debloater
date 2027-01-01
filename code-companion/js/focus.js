// The focus timer lives outside any routed view, so leaving the timetable cannot stop it.
import { s, setSetting } from "./state.js";
import { celebrate, toast } from "./util.js";

const listeners = new Set();
let total = (Number(s.settings.studyTimer) || 25) * 60;
let remaining = total;
let running = false;
let deadline = 0;
let timer = null;

function emit() {
  for (const fn of listeners) {
    try { fn(); } catch (err) { /* a listener must not stop the countdown */ }
  }
}

function stop() {
  if (timer) window.clearInterval(timer);
  timer = null;
}

function configuredTotal() {
  return (Number(s.settings.studyTimer) || 25) * 60;
}

function finish() {
  running = false;
  remaining = 0;
  stop();
  toast("Focus session complete. Stand up, look away, drink water.", {
    kind: "good",
    title: `${Math.round(total / 60)} productive minutes.`,
  });
  celebrate(14);
  emit();
}

function tick() {
  if (!running) return;
  remaining = Math.max(0, Math.round((deadline - Date.now()) / 1000));
  if (remaining <= 0) {
    finish();
    return;
  }
  emit();
}

export function focusState() {
  return { total, remaining, running };
}

export function subscribeFocus(fn) {
  listeners.add(fn);
  fn();
  return () => listeners.delete(fn);
}

export function toggleFocus() {
  if (running) {
    remaining = Math.max(0, Math.round((deadline - Date.now()) / 1000));
    running = false;
    stop();
    emit();
    return;
  }
  if (remaining <= 0) {
    total = configuredTotal();
    remaining = total;
  }
  deadline = Date.now() + remaining * 1000;
  running = true;
  stop();
  timer = window.setInterval(tick, 1000);
  emit();
}

export function resetFocus() {
  running = false;
  stop();
  total = configuredTotal();
  remaining = total;
  emit();
}

export function startFocus(minutes = 10) {
  if (running) return false;
  total = Math.max(1, Number(minutes) || 10) * 60;
  remaining = total;
  deadline = Date.now() + remaining * 1000;
  running = true;
  stop();
  timer = window.setInterval(tick, 1000);
  emit();
  return true;
}

export function setFocusMinutes(minutes) {
  const value = Math.max(1, Number(minutes) || 25);
  setSetting("studyTimer", value);
  // A running or paused session keeps its own length; the new default applies next time.
  if (!running && remaining === total) {
    total = value * 60;
    remaining = total;
    stop();
    emit();
  }
  return value;
}
