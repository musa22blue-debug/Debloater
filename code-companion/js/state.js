// Durable local state: progress, XP, streak, notes, homework, timetable, settings.
import {
  addDays, applyAppearance, clamp, dayKey, daysBetween, parseDate, uid,
} from "./util.js";
import { LESSONS } from "./data/lessons/index.js";
import { ALL_LESSON_IDS } from "./data/tracks.js";

export const STORAGE_KEY = "code-companion.v1";
const LEGACY_KEY = "python-studio.v1";
let storeKey = STORAGE_KEY;

export const STARTER_CODE = `# Your Python playground — press Run (or Ctrl+Enter)
name = "world"
print(f"Hello, {name}!")

for n in range(1, 6):
    print(n, "squared is", n * n)
`;

export const DEFAULT_SETTINGS = {
  theme: "light",
  accent: "violet",
  accentCustom: "",
  fontStyle: "editorial",
  corner: 18,
  shape: "balanced",
  background: "aurora",
  glass: 62,
  glassBlur: 26,
  eyeSaver: false,
  eyeStrength: 30,
  eyeSchedule: { enabled: false, on: "20:00", off: "07:00" },
  motion: true,
  fontScale: 100,
  codeScale: 100,
  videoTab: "video",
  videoOpen: false,
  studyTimer: 25,
  dailyGoal: 20,
  focusHome: false,
  strictMode: false,
  showChallenge: true,
  uiSounds: true,
  soundVolume: 60,
  celebrate: "full",
  density: "cozy",
  goals: [],
  onboardingDone: false,
};

export const DEFAULT_APP_LOCK = {
  enabled: false,
  hash: "",
  salt: "",
  autoLock: 10,
};

export const RANKS = [
  "Curious beginner", "Syntax explorer", "Loop wrangler", "List keeper",
  "Function builder", "File handler", "Object architect", "Project shipper",
  "Pythonista", "Problem solver", "Pattern spotter", "Code craftsman",
  "Systems thinker", "Course graduate", "Python master",
];

const LEVEL_STEPS = [0, 100, 260, 480, 780, 1160, 1620, 2180, 2840, 3600, 4460, 5420, 6480, 7640, 8900];

export function defaultState() {
  return {
    version: 1,
    profile: { name: "Guest", createdAt: new Date().toISOString() },
    settings: { ...DEFAULT_SETTINGS, eyeSchedule: { ...DEFAULT_SETTINGS.eyeSchedule } },
    xp: 0,
    streak: { count: 0, best: 0, lastDay: null },
    completed: {},
    credits: {},
    notes: {},
    bookmarks: [],
    reviews: {},
    practice: {},
    challenges: {},
    quiz: {},
    journey: {},
    activity: {},
    drills: {},
    revision: { cards: {}, attempts: {}, sessions: [], explanations: {}, lastCoach: null, schedule: {}, miniProjects: {}, reviewSessions: [] },
    stretch: {},
    stretchCredits: {},
    appLock: { ...DEFAULT_APP_LOCK },
    homework: {},
    arcade: { best: 0, plays: 0, lastPlayed: null, lastRewardDay: null },
    godotSteps: {},
    playground: { code: STARTER_CODE, input: "", snippets: [] },
    timetable: {
      track: "python",
      days: [1, 3, 5],
      minutes: 35,
      start: dayKey(),
      goal: addDays(dayKey(), 56),
      reminderTime: "18:30",
      auto: true,
      sessions: [],
      generatedAt: null,
    },
    lastLesson: null,
    recent: [],
    seenGuide: false,
    lastSaved: null,
  };
}

function merge(base, patch) {
  if (Array.isArray(base)) return Array.isArray(patch) ? patch : base;
  if (base && typeof base === "object") {
    const out = { ...base };
    if (patch && typeof patch === "object") {
      for (const key of Object.keys(patch)) {
        out[key] = key in base ? merge(base[key], patch[key]) : patch[key];
      }
    }
    return out;
  }
  return patch === undefined ? base : patch;
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

// Both tracks share the progress store, so the valid id set is the union.
const LESSON_IDS = ALL_LESSON_IDS;

function normalizeCheckList(value) {
  if (!Array.isArray(value)) return [];
  return value.filter(isPlainObject).map((check) => ({
    name: typeof check.name === "string" ? check.name : "Check",
    passed: check.passed === true,
    message: typeof check.message === "string" ? check.message : "",
  }));
}

// Keep the shapes the views rely on even for state written by an older build
// or imported from a hand-edited backup. Normalization is the single boundary
// for both load and import, so one bad value cannot blank a route.
const asText = (value, fallback = "") => (typeof value === "string" ? value : fallback);
const asMap = (value) => (isPlainObject(value) ? value : {});
const asCount = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Math.max(0, Math.floor(Number(value))) : fallback);

export function normalizeState(value) {
  const base = defaultState();
  const rawSettings = isPlainObject(value) && isPlainObject(value.settings) ? value.settings : {};
  const next = merge(base, isPlainObject(value) ? value : {});

  next.profile = { ...base.profile, ...asMap(next.profile) };
  next.profile.name = asText(next.profile.name, "").trim().slice(0, 40) || "Guest";
  next.profile.createdAt = asText(next.profile.createdAt, base.profile.createdAt);
  next.settings = { ...base.settings, ...asMap(next.settings) };
  if (!isPlainObject(next.settings.eyeSchedule)) next.settings.eyeSchedule = { ...base.settings.eyeSchedule };
  next.settings.fontStyle = ["editorial", "clean", "literary", "technical"].includes(next.settings.fontStyle) ? next.settings.fontStyle : "editorial";
  next.settings.corner = clamp(asCount(next.settings.corner, base.settings.corner), 8, 30);
  next.settings.shape = ["sharp", "balanced", "rounded"].includes(rawSettings.shape)
    ? rawSettings.shape
    : (next.settings.corner >= 24 ? "rounded" : next.settings.corner <= 12 ? "sharp" : "balanced");
  next.settings.accentCustom = /^#[0-9a-f]{6}$/i.test(String(next.settings.accentCustom || "")) ? String(next.settings.accentCustom).toLowerCase() : "";
  next.settings.dailyGoal = clamp(asCount(next.settings.dailyGoal, base.settings.dailyGoal), 5, 100);
  next.settings.focusHome = next.settings.focusHome === true;
  next.settings.strictMode = next.settings.strictMode === true;
  next.settings.showChallenge = next.settings.showChallenge !== false;
  next.settings.uiSounds = next.settings.uiSounds !== false;
  next.settings.soundVolume = clamp(asCount(next.settings.soundVolume, base.settings.soundVolume), 0, 100);
  next.settings.celebrate = ["full", "subtle", "off"].includes(next.settings.celebrate) ? next.settings.celebrate : "full";
  next.settings.density = ["cozy", "compact"].includes(next.settings.density) ? next.settings.density : "cozy";
  next.settings.goals = Array.isArray(next.settings.goals) ? next.settings.goals.filter((goal) => ["python", "godot", "interview", "explore"].includes(goal)) : [];
  next.settings.onboardingDone = next.settings.onboardingDone === true;
  next.xp = asCount(next.xp);

  const lock = asMap(next.appLock);
  const lockHash = asText(lock.hash, "").slice(0, 128);
  const lockSalt = asText(lock.salt, "").slice(0, 64);
  next.appLock = {
    enabled: lock.enabled === true && Boolean(lockHash) && Boolean(lockSalt),
    hash: lockHash,
    salt: lockSalt,
    autoLock: clamp(asCount(lock.autoLock, DEFAULT_APP_LOCK.autoLock), 0, 120),
  };

  const streak = asMap(next.streak);
  next.streak = {
    count: asCount(streak.count),
    best: asCount(streak.best),
    lastDay: typeof streak.lastDay === "string" ? streak.lastDay : null,
  };

  for (const key of ["completed", "credits", "challenges", "activity"]) next[key] = asMap(next[key]);
  const journey = {};
  for (const [id, record] of Object.entries(asMap(next.journey))) {
    if (!LESSON_IDS.has(id) || !isPlainObject(record)) continue;
    journey[id] = { read: record.read === true, practice: record.practice === true };
  }
  next.journey = journey;

  const notes = {};
  for (const [id, text] of Object.entries(asMap(next.notes))) {
    if (LESSON_IDS.has(id) && typeof text === "string" && text.trim()) notes[id] = text;
  }
  next.notes = notes;

  const reviews = {};
  for (const [id, record] of Object.entries(asMap(next.reviews))) {
    if (!LESSON_IDS.has(id) || !isPlainObject(record) || typeof record.due !== "string") continue;
    reviews[id] = { due: record.due, box: asCount(record.box) };
  }
  next.reviews = reviews;
  next.practice = Object.fromEntries(Object.entries(asMap(next.practice)).filter(([, code]) => typeof code === "string"));

  const drills = {};
  for (const [date, record] of Object.entries(asMap(next.drills))) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isPlainObject(record)) continue;
    const total = Math.max(1, asCount(record.total, 3));
    drills[date] = {
      correct: clamp(asCount(record.correct), 0, total),
      total,
      at: asText(record.at, ""),
    };
  }
  next.drills = drills;

  const stretch = {};
  const stretchCredits = {};
  for (const [id, marks] of Object.entries(asMap(next.stretch))) {
    if (!LESSON_IDS.has(id) || !Array.isArray(marks)) continue;
    stretch[id] = [0, 1, 2].map((index) => marks[index] === true);
  }
  for (const [id, at] of Object.entries(asMap(next.stretchCredits))) {
    if (LESSON_IDS.has(id) && typeof at === "string") stretchCredits[id] = at;
  }
  next.stretch = stretch;
  next.stretchCredits = stretchCredits;

  // Self-check ticks for the Godot track: one boolean per practice step.
  const godotSteps = {};
  for (const [id, marks] of Object.entries(asMap(next.godotSteps))) {
    if (!LESSON_IDS.has(id) || !Array.isArray(marks)) continue;
    godotSteps[id] = marks.slice(0, 12).map((mark) => mark === true);
  }
  next.godotSteps = godotSteps;

  const quiz = {};
  for (const [id, record] of Object.entries(asMap(next.quiz))) {
    if (!LESSON_IDS.has(id) || !isPlainObject(record)) continue;
    const total = Math.max(1, asCount(record.total, 1));
    quiz[id] = {
      correct: clamp(asCount(record.correct), 0, total),
      total,
      at: asText(record.at, ""),
    };
  }
  next.quiz = quiz;

  const homework = {};
  for (const [id, record] of Object.entries(asMap(next.homework))) {
    if (!isPlainObject(record)) continue;
    const code = asText(record.code, "");
    homework[id] = {
      ...record,
      status: ["todo", "progress", "passed"].includes(record.status) ? record.status : "todo",
      code,
      bestCode: asText(record.bestCode, ""),
      checks: normalizeCheckList(record.checks),
      bestChecks: normalizeCheckList(record.bestChecks),
      attempts: asCount(record.attempts),
      hasDraft: record.hasDraft === true || code.length > 0,
      error: record.error === true,
      submittedAt: typeof record.submittedAt === "string" ? record.submittedAt : null,
      passedAt: typeof record.passedAt === "string" ? record.passedAt : null,
    };
  }
  next.homework = homework;

  const playground = asMap(next.playground);
  next.playground = {
    code: asText(playground.code, base.playground.code),
    input: asText(playground.input, ""),
    snippets: Array.isArray(playground.snippets)
      ? playground.snippets.filter((snip) => isPlainObject(snip)
        && typeof snip.id === "string" && typeof snip.name === "string" && typeof snip.code === "string")
      : [],
  };

  const timetable = asMap(next.timetable);
  const days = Array.isArray(timetable.days)
    ? timetable.days.map(Number).filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
    : base.timetable.days;
  next.timetable = {
    ...base.timetable,
    ...timetable,
    track: timetable.track === "godot" ? "godot" : "python",
    days: days.length ? days : base.timetable.days,
    minutes: clamp(Number(timetable.minutes) || base.timetable.minutes, 10, 180),
    sessions: Array.isArray(timetable.sessions)
      ? timetable.sessions
        .filter((session) => isPlainObject(session)
          && typeof session.date === "string"
          && Array.isArray(session.ids)
          && Number.isFinite(session.minutes))
        .map((session) => ({
          ...session,
          ids: session.ids.filter((id) => typeof id === "string" && LESSON_IDS.has(id)),
        }))
        .filter((session) => session.ids.length)
      : [],
  };

  next.arcade = {
    ...base.arcade,
    ...asMap(next.arcade),
    best: clamp(asCount(next.arcade?.best), 0, 100),
    plays: asCount(next.arcade?.plays),
    lastPlayed: typeof next.arcade?.lastPlayed === "string" ? next.arcade.lastPlayed : null,
    lastRewardDay: typeof next.arcade?.lastRewardDay === "string" ? next.arcade.lastRewardDay : null,
  };

  const rev = asMap(next.revision);
  const cards = {};
  for (const [id, card] of Object.entries(asMap(rev.cards))) {
    if (!isPlainObject(card) || typeof card.front !== "string" || typeof card.back !== "string") continue;
    const lessonId = asText(card.lessonId, "");
    if (!LESSON_IDS.has(lessonId)) continue;
    cards[id] = {
      id,
      lessonId,
      front: card.front.slice(0, 120),
      back: card.back.slice(0, 600),
      ease: clamp(Number(card.ease) || 2.5, 1.3, 3.2),
      interval: clamp(asCount(card.interval), 0, 365),
      due: /^\d{4}-\d{2}-\d{2}$/.test(String(card.due || "")) ? card.due : dayKey(),
      reps: asCount(card.reps),
      lapses: asCount(card.lapses),
      last: typeof card.last === "string" ? card.last : null,
      created: typeof card.created === "string" ? card.created : new Date().toISOString(),
    };
  }
  const attempts = {};
  for (const [id, record] of Object.entries(asMap(rev.attempts))) {
    if (!LESSON_IDS.has(id) || !isPlainObject(record)) continue;
    attempts[id] = {
      best: clamp(asCount(record.best), 0, 100),
      last: clamp(asCount(record.last), 0, 100),
      attempts: asCount(record.attempts),
      lastAt: typeof record.lastAt === "string" ? record.lastAt : null,
      source: asText(record.source, "lesson"),
    };
  }
  const explanations = {};
  for (const [id, record] of Object.entries(asMap(rev.explanations))) {
    if (!LESSON_IDS.has(id) || !isPlainObject(record)) continue;
    explanations[id] = {
      text: asText(record.text, "").slice(0, 1200),
      score: clamp(asCount(record.score), 0, 100),
      at: typeof record.at === "string" ? record.at : null,
    };
  }
  const schedule = {};
  for (const [lessonId, entry] of Object.entries(asMap(rev.schedule))) {
    if (!LESSON_IDS.has(lessonId) || !isPlainObject(entry)) continue;
    const items = {};
    const states = {};
    for (const [itemId, item] of Object.entries(asMap(entry.items))) {
      if (!isPlainObject(item) || typeof item.prompt !== "string" || !item.prompt.trim()) continue;
      const type = ["recall", "understanding", "application", "practical"].includes(item.type) ? item.type : "recall";
      const kind = ["choice", "output", "open", "self"].includes(item.kind) ? item.kind : "open";
      const criteria = asMap(item.criteria);
      const clean = {
        id: asText(item.id, itemId).slice(0, 180),
        lessonId,
        type,
        kind,
        prompt: item.prompt.slice(0, 600),
        criteria: {
          keywords: Array.isArray(criteria.keywords) ? criteria.keywords.filter((k) => typeof k === "string").slice(0, 12) : [],
          rubric: Array.isArray(criteria.rubric) ? criteria.rubric.filter((r) => typeof r === "string").slice(0, 6) : [],
        },
        source: asText(item.source, "lesson").slice(0, 60),
      };
      if (kind === "choice") {
        clean.options = Array.isArray(item.options) ? item.options.filter((o) => typeof o === "string").slice(0, 6) : [];
        clean.correctIndex = clamp(asCount(item.correctIndex, 0), 0, Math.max(0, clean.options.length - 1));
      }
      if (kind === "output") {
        clean.code = asText(item.code, "").slice(0, 1200);
        clean.expectedOutput = asText(item.expectedOutput, "").slice(0, 600);
      }
      if (item.selfCheck === true) clean.selfCheck = true;
      items[itemId] = clean;
    }
    for (const [itemId, record] of Object.entries(asMap(entry.state))) {
      if (!items[itemId] || !isPlainObject(record)) continue;
      states[itemId] = {
        box: clamp(asCount(record.box), 0, 5),
        due: /^\d{4}-\d{2}-\d{2}$/.test(String(record.due || "")) ? record.due : dayKey(),
        reviews: asCount(record.reviews),
        correct: asCount(record.correct),
        wrong: asCount(record.wrong),
        lastResult: ["correct", "wrong"].includes(record.lastResult) ? record.lastResult : null,
        lastReviewed: typeof record.lastReviewed === "string" ? record.lastReviewed : null,
        confidence: ["low", "medium", "high"].includes(record.confidence) ? record.confidence : null,
      };
    }
    if (!Object.keys(items).length) continue;
    const keep = {};
    for (const id of Object.keys(items)) {
      keep[id] = states[id] || { box: 0, due: dayKey(), reviews: 0, correct: 0, wrong: 0, lastResult: null, lastReviewed: null, confidence: null };
    }
    const history = Array.isArray(entry.history)
      ? entry.history.filter(isPlainObject).map((grade) => ({
          at: asText(grade.at, ""),
          itemId: asText(grade.itemId, ""),
          correct: grade.correct === true,
          confidence: ["low", "medium", "high"].includes(grade.confidence) ? grade.confidence : "medium",
          box: clamp(asCount(grade.box), 0, 5),
          due: /^\d{4}-\d{2}-\d{2}$/.test(String(grade.due || "")) ? grade.due : dayKey(),
        })).filter((grade) => grade.at && items[grade.itemId]).slice(-120)
      : [];
    schedule[lessonId] = {
      lessonId,
      createdAt: asText(entry.createdAt, new Date().toISOString()),
      items,
      state: keep,
      history,
      mistakes: Array.isArray(entry.mistakes) ? entry.mistakes.filter((m) => typeof m === "string").slice(-12) : [],
    };
  }
  const miniProjects = {};
  for (const [id, record] of Object.entries(asMap(rev.miniProjects))) {
    if (!isPlainObject(record) || !/^mp-[a-z0-9-]+$/.test(id)) continue;
    miniProjects[id] = {
      id,
      completedAt: asText(record.completedAt, new Date().toISOString()),
      steps: asCount(record.steps),
      reflection: asText(record.reflection, "").slice(0, 400),
    };
  }
  const reviewSessions = Array.isArray(rev.reviewSessions)
    ? rev.reviewSessions.filter(isPlainObject).map((session) => ({
        at: asText(session.at, new Date().toISOString()),
        startedAt: typeof session.startedAt === "string" ? session.startedAt : null,
        total: asCount(session.total),
        correct: asCount(session.correct),
        attempts: asCount(session.attempts),
        lessonIds: Array.isArray(session.lessonIds) ? session.lessonIds.filter((id) => typeof id === "string" && LESSON_IDS.has(id)).slice(0, 20) : [],
        confidence: {
          low: asCount(session.confidence?.low),
          medium: asCount(session.confidence?.medium),
          high: asCount(session.confidence?.high),
        },
      })).slice(-40)
    : [];
  next.revision = {
    cards,
    attempts,
    explanations,
    sessions: Array.isArray(rev.sessions) ? rev.sessions.filter(isPlainObject).slice(-200) : [],
    lastCoach: isPlainObject(rev.lastCoach) ? rev.lastCoach : null,
    schedule,
    miniProjects,
    reviewSessions,
  };

  next.bookmarks = Array.isArray(next.bookmarks)
    ? next.bookmarks.filter((id) => typeof id === "string" && LESSON_IDS.has(id))
    : [];
  next.recent = Array.isArray(next.recent)
    ? next.recent.filter((id) => typeof id === "string" && LESSON_IDS.has(id)).slice(0, 6)
    : [];
  next.lastLesson = typeof next.lastLesson === "string" && LESSON_IDS.has(next.lastLesson) ? next.lastLesson : null;
  return next;
}

function readStore(key) {
  const fallback = defaultState();
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    return normalizeState(parsed);
  } catch (err) {
    return fallback;
  }
}

function load() {
  return readStore(storeKey) || defaultState();
}

export let s = load();

let saveTimer = null;

/**
 * Switch the learning store to the signed-in account. Each local account gets
 * its own document ("code-companion.user.<id>.v1"), so two people on the same
 * PC never see each other's notes or progress. The first account also imports
 * an older single-profile "python-studio.v1" save, once, so nothing is lost.
 * Returns true when an older save was migrated.
 */
export function useAccountStore(account) {
  clearTimeout(saveTimer);
  const id = String(account?.id || "local").replace(/[^a-zA-Z0-9_-]/g, "");
  const key = `code-companion.user.${id}.v1`;
  let migrated = false;
  let fresh = readStore(key);
  if (!fresh && id !== "local") {
    const legacy = readStore(LEGACY_KEY);
    const claimed = (() => { try { return localStorage.getItem("code-companion.migrated") === "1"; } catch { return true; } })();
    if (legacy && !claimed) {
      fresh = legacy;
      migrated = true;
      try { localStorage.setItem("code-companion.migrated", "1"); } catch { /* storage off */ }
    }
  }
  if (!fresh) fresh = defaultState();
  // The account name is the one name the app uses (sidebar, greeting, account menu).
  if (account?.displayName) fresh.profile.name = String(account.displayName).trim().slice(0, 40) || fresh.profile.name;
  storeKey = key;
  for (const existing of Object.keys(s)) delete s[existing];
  Object.assign(s, fresh);
  save(true);
  return { migrated, key };
}

export function save(immediate = false) {
  s.lastSaved = new Date().toISOString();
  const write = () => {
    try {
      localStorage.setItem(storeKey, JSON.stringify(s));
      document.dispatchEvent(new CustomEvent("state:saved", { detail: { at: s.lastSaved } }));
    } catch (err) {
      document.dispatchEvent(new CustomEvent("state:error", { detail: err }));
    }
  };
  if (immediate) {
    clearTimeout(saveTimer);
    write();
    return;
  }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(write, 260);
}

export function flushSave() {
  clearTimeout(saveTimer);
  try { localStorage.setItem(storeKey, JSON.stringify(s)); } catch (err) { /* storage full */ }
}
if (typeof window !== "undefined") window.addEventListener("pagehide", flushSave);
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => { if (document.hidden) flushSave(); });
}

export function setSetting(key, value) {
  s.settings[key] = value;
  applyAppearance(s.settings);
  save();
}

export function saveSettings() {
  applyAppearance(s.settings);
  save();
}

/* ---------- optional local app lock ---------- */
// The PIN is hashed with a random salt. This is a privacy screen, not disk
// encryption: the learning data still lives in localStorage on this device.
function randomSalt() {
  const bytes = new Uint8Array(16);
  if (!globalThis.crypto?.getRandomValues) throw new Error("This browser cannot create a secure PIN.");
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function toHex(buffer) {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function digestPin(pin, salt) {
  if (!globalThis.crypto?.subtle) throw new Error("This browser cannot hash a PIN. Use a modern browser on localhost or HTTPS.");
  const bytes = new TextEncoder().encode(`${salt}:${pin}`);
  return toHex(await globalThis.crypto.subtle.digest("SHA-256", bytes));
}

export async function setAppLock(pin, autoLock = 10) {
  const clean = String(pin || "").trim();
  if (!/^\d{4,8}$/.test(clean)) throw new Error("Use 4 to 8 digits.");
  const salt = randomSalt();
  const hash = await digestPin(clean, salt);
  s.appLock = {
    enabled: true,
    hash,
    salt,
    autoLock: clamp(Number(autoLock) || 0, 0, 120),
  };
  save(true);
  return true;
}

export async function verifyAppLock(pin) {
  if (!s.appLock?.enabled || !s.appLock.hash || !s.appLock.salt) return false;
  const hash = await digestPin(String(pin || "").trim(), s.appLock.salt);
  return hash === s.appLock.hash;
}

export function clearAppLock() {
  s.appLock = { enabled: false, hash: "", salt: "", autoLock: Number(s.appLock?.autoLock) || 10 };
  save(true);
}

export function setAppLockAuto(minutes) {
  s.appLock = { ...((s.appLock && typeof s.appLock === "object") ? s.appLock : DEFAULT_APP_LOCK), autoLock: clamp(Number(minutes) || 0, 0, 120) };
  save(true);
}

/* ---------- daily 3 review ---------- */
export function drillRecord() {
  return s.drills?.[dayKey()] || null;
}

export function recordDrill(correct, total) {
  const today = dayKey();
  if (s.drills[today]) return { gained: 0, already: true, record: s.drills[today] };
  const safeCorrect = clamp(asCount(correct), 0, Math.max(1, asCount(total, 3)));
  const record = { correct: safeCorrect, total: Math.max(1, asCount(total, 3)), at: new Date().toISOString() };
  s.drills[today] = record;
  let gained = 0;
  if (safeCorrect > 0) {
    gained = Math.min(6, safeCorrect * 2);
    awardXp(gained, {});
    touchStreak();
  }
  save();
  return { gained, already: false, record };
}

/* ---------- lesson stretch tasks ---------- */
export function stretchMarks(id) {
  const saved = Array.isArray(s.stretch?.[id]) ? s.stretch[id] : [];
  return [0, 1, 2].map((index) => saved[index] === true);
}

/** Durable lesson journey flags: read, practice. Check and notes already
 * live in the quiz and notes stores. */
export function journeyFor(id) {
  const record = s.journey?.[id];
  return { read: record?.read === true, practice: record?.practice === true };
}

export function markJourney(id, step) {
  if (!LESSON_IDS.has(id)) return journeyFor(id);
  if (step !== "read" && step !== "practice") return journeyFor(id);
  const current = journeyFor(id);
  if (current[step]) return current;
  s.journey = { ...(s.journey || {}), [id]: { ...current, [step]: true } };
  save();
  return s.journey[id];
}

/** Set the practice flag directly (for example when Godot practice
 * checks are ticked or reset). Saves only when the value changes. */
export function setJourneyPractice(id, done) {
  if (!LESSON_IDS.has(id)) return journeyFor(id);
  const current = journeyFor(id);
  const value = Boolean(done);
  if (current.practice === value) return current;
  s.journey = { ...(s.journey || {}), [id]: { ...current, practice: value } };
  save();
  return s.journey[id];
}

export function toggleStretch(id, index) {
  const marks = stretchMarks(id);
  if (index < 0 || index > 2) return { marks, done: false, gained: 0 };
  marks[index] = !marks[index];
  s.stretch[id] = marks;
  const done = marks.every(Boolean);
  let gained = 0;
  if (done && !s.stretchCredits?.[id]) {
    s.stretchCredits = { ...(s.stretchCredits || {}), [id]: new Date().toISOString() };
    gained = 3;
    awardXp(gained, { lessonId: id });
  }
  save();
  return { marks, done, gained };
}

export function resetStretch(id) {
  s.stretch[id] = [false, false, false];
  save();
}

export function setName(name) {
  s.profile.name = String(name || "Guest").trim().slice(0, 40) || "Guest";
  save();
}

export function resetPreferences() {
  const name = s.profile.name;
  // "Reset appearance" must not quietly change learning rules, the watch tab
  // or the focus length. Preserve everything that is not a visual preference.
  const visual = new Set(["theme", "accent", "accentCustom", "fontStyle", "corner", "background", "glass", "glassBlur", "eyeSaver", "eyeStrength", "eyeSchedule", "motion", "fontScale", "codeScale", "uiSounds", "soundVolume", "celebrate", "density"]);
  const kept = Object.fromEntries(Object.entries(s.settings || {}).filter(([key]) => !visual.has(key)));
  s.settings = { ...DEFAULT_SETTINGS, eyeSchedule: { ...DEFAULT_SETTINGS.eyeSchedule }, ...kept };
  s.profile.name = name;
  applyAppearance(s.settings);
  save(true);
}

/* ---------- level + streak ---------- */
export function levelInfo(xp = s.xp) {
  let level = 1;
  while (level < LEVEL_STEPS.length && xp >= LEVEL_STEPS[level]) level += 1;
  const floor = LEVEL_STEPS[level - 1] ?? 0;
  const next = LEVEL_STEPS[level] ?? floor + 1200;
  return {
    level,
    floor,
    next,
    pct: clamp(((xp - floor) / Math.max(1, next - floor)) * 100, 0, 100),
    toNext: Math.max(0, next - xp),
    rank: RANKS[Math.min(level - 1, RANKS.length - 1)],
  };
}

export function currentStreak() {
  const last = s.streak.lastDay;
  if (!last) return 0;
  const gap = daysBetween(last, dayKey());
  return gap <= 1 ? s.streak.count : 0;
}

export function touchStreak() {
  const today = dayKey();
  if (s.streak.lastDay === today) return false;
  if (s.streak.lastDay && daysBetween(s.streak.lastDay, today) === 1) s.streak.count += 1;
  else s.streak.count = 1;
  s.streak.lastDay = today;
  s.streak.best = Math.max(s.streak.best || 0, s.streak.count);
  return true;
}

/* ---------- activity + xp ---------- */
export function activityFor(day = dayKey()) {
  const record = s.activity[day] || {};
  return {
    xp: Number(record.xp) || 0,
    lessons: Array.isArray(record.lessons) ? record.lessons : [],
    homework: Number(record.homework) || 0,
  };
}

export function awardXp(amount, opts = {}) {
  if (!amount) return { leveled: false, level: levelInfo().level };
  const before = levelInfo().level;
  s.xp = Math.max(0, s.xp + amount);
  const day = activityFor();
  day.xp += amount;
  if (opts.lessonId && !day.lessons.includes(opts.lessonId)) day.lessons.push(opts.lessonId);
  if (opts.homework) day.homework += 1;
  s.activity[dayKey()] = day;
  const after = levelInfo().level;
  return { leveled: after > before, level: after };
}

/* ---------- lessons ---------- */
export function isDone(id) {
  return Boolean(s.completed[id]);
}

export function completeLesson(id, opts = {}) {
  const first = !s.completed[id];
  const quiz = opts.quiz || s.completed[id]?.quiz || null;
  s.completed[id] = { at: s.completed[id]?.at || new Date().toISOString(), quiz };
  s.lastLesson = id;
  pushRecent(id);
  let gained = 0;
  let levelUp = false;
  const credited = Boolean(s.credits?.[id]);
  if (first) {
    if (!credited) {
      gained = 12 + (quiz && quiz.total && quiz.correct === quiz.total ? 4 : 0);
      const res = awardXp(gained, { lessonId: id });
      levelUp = res.leveled;
      s.credits[id] = new Date().toISOString();
    }
    scheduleReview(id);
  }
  touchStreak();
  save();
  return { first, gained, levelUp };
}

export function uncompleteLesson(id) {
  delete s.completed[id];
  delete s.reviews[id];
  save();
}

export function toggleDone(id) {
  if (isDone(id)) { uncompleteLesson(id); return false; }
  completeLesson(id);
  return true;
}

function pushRecent(id) {
  s.recent = [id, ...(s.recent || []).filter((x) => x !== id)].slice(0, 6);
}

export function scheduleReview(id) {
  s.reviews[id] = { due: addDays(dayKey(), 3), box: 0 };
}

export function dueReviews() {
  const today = dayKey();
  return Object.entries(s.reviews)
    .filter(([id, r]) => s.completed[id] && r.due <= today)
    .map(([id, r]) => ({ id, ...r }))
    .sort((a, b) => a.due.localeCompare(b.due));
}

export function completeReview(id) {
  const review = s.reviews[id];
  if (!review) return;
  const nextBox = (review.box || 0) + 1;
  const gaps = [3, 7, 21, 45];
  if (nextBox >= gaps.length) delete s.reviews[id];
  else s.reviews[id] = { box: nextBox, due: addDays(dayKey(), gaps[nextBox]) };
  awardXp(4, { lessonId: id });
  save();
  return nextBox;
}

export function recordQuiz(id, correct, total) {
  const previous = s.quiz[id];
  const best = previous ? Math.max(previous.correct, correct) : correct;
  s.quiz[id] = { correct: best, total, at: new Date().toISOString() };
  let gained = 0;
  if (!previous && total) {
    gained = Math.min(4, correct);
    if (gained) awardXp(gained, { lessonId: id });
  }
  touchStreak();
  save();
  return { gained };
}

export function toggleBookmark(id) {
  const set = new Set(s.bookmarks || []);
  if (set.has(id)) set.delete(id); else set.add(id);
  s.bookmarks = Array.from(set);
  save();
  return set.has(id);
}

export function setNote(id, text) {
  if (!text || !text.trim()) delete s.notes[id];
  else s.notes[id] = text;
  // Note commits are already debounced by the lesson view; write immediately
  // so a reload during the state-save debounce cannot lose the final words.
  save(true);
}

/* ---------- homework ---------- */
export function homeworkRecord(id) {
  return s.homework[id] || {
    status: "todo", code: "", checks: [], submittedAt: null, attempts: 0,
    bestCode: "", bestChecks: [], passedAt: null, hasDraft: false, error: false,
  };
}

export function saveHomeworkDraft(id, code) {
  const record = homeworkRecord(id);
  s.homework[id] = { ...record, code, hasDraft: true };
  save();
}

export function saveHomework(id, code, checks, opts = {}) {
  const previous = homeworkRecord(id);
  const crashed = Boolean(opts.error);
  // A program that raised an exception has not passed, even if it printed
  // enough for every assertion before the crash.
  const passed = !crashed && checks.length > 0 && checks.every((c) => c.passed);
  const kept = previous.status === "passed" && !passed;
  const status = previous.status === "passed" ? "passed" : passed ? "passed" : checks.some((c) => c.passed) ? "progress" : "todo";
  const record = {
    status,
    code,
    checks,
    error: crashed,
    submittedAt: new Date().toISOString(),
    attempts: (previous.attempts || 0) + 1,
    bestCode: previous.bestCode || "",
    bestChecks: previous.bestChecks || [],
    passedAt: previous.passedAt || null,
    hasDraft: true,
  };
  if (passed) {
    record.bestCode = code;
    record.bestChecks = checks;
    record.passedAt = record.submittedAt;
  } else if (previous.status === "passed") {
    // Older records kept the passing solution in code, before bestCode existed.
    record.bestCode = previous.bestCode || previous.code;
    record.bestChecks = previous.bestChecks?.length ? previous.bestChecks : previous.checks;
    record.passedAt = previous.passedAt || previous.submittedAt;
  }
  s.homework[id] = record;
  let gained = 0;
  let levelUp = false;
  if (passed && previous.status !== "passed") {
    gained = 25;
    const res = awardXp(gained, { homework: id });
    levelUp = res.leveled;
  }
  if (checks.length) touchStreak();
  save();
  return { passed, gained, levelUp, kept };
}

export function restoreHomework(id) {
  const record = homeworkRecord(id);
  if (!record.bestCode) return null;
  s.homework[id] = {
    ...record,
    status: "passed",
    code: record.bestCode,
    checks: record.bestChecks || [],
    error: false,
    hasDraft: true,
  };
  save();
  return s.homework[id];
}

/* ---------- playground ---------- */
export function saveSnippet(name, code) {
  const clean = String(name || "").trim() || `Snippet ${(s.playground.snippets?.length || 0) + 1}`;
  s.playground.snippets = [{ id: uid("snip"), name: clean.slice(0, 40), code, createdAt: new Date().toISOString() }, ...(s.playground.snippets || [])].slice(0, 30);
  save();
}

export function deleteSnippet(id) {
  s.playground.snippets = (s.playground.snippets || []).filter((snip) => snip.id !== id);
  save();
}

export function setPlaygroundCode(code) {
  s.playground.code = code;
  save();
}

export function setPlaygroundInput(input) {
  s.playground.input = input;
  save();
}

export function setPracticeCode(id, code) {
  s.practice[id] = code;
  save();
}

export function practiceCode(id, fallback = "") {
  return s.practice[id] ?? fallback;
}

/** Godot practice steps are done in the real editor, so the app records ticks. */
export function godotMarks(id, total = 0) {
  const saved = Array.isArray(s.godotSteps?.[id]) ? s.godotSteps[id] : [];
  return Array.from({ length: total }, (_, index) => saved[index] === true);
}

export function toggleGodotMark(id, index) {
  const total = Math.max(index + 1, s.godotSteps?.[id]?.length || 0);
  const marks = godotMarks(id, total);
  marks[index] = !marks[index];
  s.godotSteps[id] = marks;
  save();
  return marks;
}

export function resetGodotMarks(id) {
  delete s.godotSteps[id];
  save();
}

export function challengeRecord(id) {
  return s.challenges[id] || null;
}

export function arcadeRecord() {
  return s.arcade || { best: 0, plays: 0, lastPlayed: null, lastRewardDay: null };
}

/** Award practice XP once per day, so replaying a game stays fun but cannot be farmed. */
export function recordArcade(score, total) {
  const arcade = s.arcade;
  const today = dayKey();
  const pct = total ? Math.round((Math.max(0, score) / total) * 100) : 0;
  arcade.plays += 1;
  arcade.best = Math.max(arcade.best, Math.min(100, pct));
  arcade.lastPlayed = new Date().toISOString();
  let gained = 0;
  if (arcade.lastRewardDay !== today && score > 0) {
    gained = Math.min(10, score * 2);
    arcade.lastRewardDay = today;
    awardXp(gained, {});
    touchStreak();
  }
  save();
  return { gained, best: arcade.best, pct };
}

export function completeChallenge(id, xp = 15) {
  if (s.challenges[id]) return 0;
  s.challenges[id] = new Date().toISOString();
  awardXp(xp, {});
  touchStreak();
  save();
  return xp;
}

/* ---------- timetable ---------- */
export function buildPlan(lessons, opts = {}) {
  const t = s.timetable;
  const today = dayKey();
  const start = opts.start || (t.start && t.start >= today ? t.start : today);
  const weekdays = t.days && t.days.length ? t.days : [1, 3, 5];
  const perDay = Math.max(1, Math.floor((Number(t.minutes) || 30) / 10));
  const remaining = lessons.filter((l) => !isDone(l.id));
  const byId = new Map(lessons.map((l) => [l.id, l]));
  const sessions = [];
  let index = 0;
  for (let offset = 0; offset < 400 && index < remaining.length; offset += 1) {
    const date = addDays(start, offset);
    if (!weekdays.includes(parseDate(date).getDay())) continue;
    const ids = remaining.slice(index, index + perDay).map((l) => l.id);
    index += ids.length;
    sessions.push({
      date,
      ids,
      minutes: ids.reduce((sum, id) => sum + (byId.get(id)?.minutes || 10), 0),
    });
  }
  return sessions;
}

export function generatePlan(lessons, track = "python") {
  if (!s.timetable.start || s.timetable.start < dayKey()) s.timetable.start = dayKey();
  s.timetable.track = track === "godot" ? "godot" : "python";
  s.timetable.sessions = buildPlan(lessons);
  s.timetable.generatedAt = new Date().toISOString();
  if (!s.timetable.goal) s.timetable.goal = addDays(dayKey(), 56);
  save();
  return s.timetable.sessions;
}

export function ensurePlan(lessons, track = s.timetable.track || "python") {
  if (!s.timetable.sessions || !s.timetable.sessions.length) generatePlan(lessons, track);
}

export function sessionDone(session) {
  return session.ids.every((id) => isDone(id));
}

export function todaySessions() {
  return (s.timetable.sessions || []).filter((session) => session.date === dayKey());
}

export function nextSession() {
  return (s.timetable.sessions || []).find((session) => !sessionDone(session)) || null;
}

export function planSummary(lessons) {
  const sessions = s.timetable.sessions || [];
  const plannedIds = new Set(sessions.flatMap((x) => x.ids));
  const done = Array.from(plannedIds).filter((id) => isDone(id)).length;
  const total = plannedIds.size || 0;
  const end = sessions.length ? sessions[sessions.length - 1].date : null;
  return {
    sessions: sessions.length,
    planned: total,
    done,
    pct: total ? Math.round((done / total) * 100) : 0,
    end,
    remaining: lessons.filter((lesson) => !isDone(lesson.id)).length,
    minutes: sessions.reduce((n, sess) => n + sess.minutes, 0),
  };
}

/* ---------- data portability ---------- */
export function exportState() {
  return JSON.stringify({ ...s, exportedAt: new Date().toISOString(), app: "Code Companion" }, null, 2);
}

export function importState(text) {
  try {
    const parsed = JSON.parse(text);
    // The normalizer owns every field shape. Only require this to look like a
    // Python Studio backup, then clean and accept whatever types it contains.
    if (!isPlainObject(parsed) || !isPlainObject(parsed.profile)) return false;
    // A backup must never lock the person restoring it out of this device.
    const currentLock = s.appLock;
    s = normalizeState(parsed);
    if (currentLock) s.appLock = currentLock;
    applyAppearance(s.settings);
    save(true);
    return true;
  } catch (err) {
    return false;
  }
}

export function resetProgress(keepSettings = true) {
  const fresh = defaultState();
  fresh.profile = { ...s.profile };
  fresh.appLock = { ...s.appLock };
  if (keepSettings) fresh.settings = s.settings;
  fresh.timetable = { ...fresh.timetable, track: s.timetable.track || "python", days: s.timetable.days, minutes: s.timetable.minutes, start: dayKey(), goal: s.timetable.goal, reminderTime: s.timetable.reminderTime };
  s = fresh;
  applyAppearance(s.settings);
  save(true);
}

export function clearAll() {
  s = defaultState();
  applyAppearance(s.settings);
  // Refine AI keeps its own keys so a chat can survive a progress reset.
  // An explicit erase-everything must remove the key, chats and cache too.
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("python-studio.refine") || key.startsWith("code-companion.licence.")) localStorage.removeItem(key);
    }
  } catch (err) { /* private mode */ }
  save(true);
}

/* ---------- derived helpers ---------- */
export function nextLesson(lessons) {
  return lessons.find((l) => !isDone(l.id)) || lessons[0];
}

export function progressPct(lessons) {
  if (!lessons.length) return 0;
  return Math.round((lessons.filter((l) => isDone(l.id)).length / lessons.length) * 100);
}

export function moduleStats(lessons, moduleId) {
  const items = lessons.filter((l) => l.m === moduleId);
  const done = items.filter((l) => isDone(l.id)).length;
  return { total: items.length, done, pct: items.length ? Math.round((done / items.length) * 100) : 0 };
}

export function weeklyActivity(days = 7) {
  const out = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const key = addDays(dayKey(), -i);
    out.push({ date: key, ...activityFor(key) });
  }
  return out;
}

export function heatmapWeeks(weeks = 12) {
  const cells = [];
  const today = parseDate(dayKey());
  const mondayOffset = (today.getDay() + 6) % 7;
  const end = addDays(dayKey(), 6 - mondayOffset);
  const start = addDays(end, -(weeks * 7 - 1));
  for (let i = 0; i < weeks * 7; i += 1) {
    const date = addDays(start, i);
    const a = activityFor(date);
    const activity = a.lessons.length + a.homework;
    const level = date > dayKey() ? 0 : activity >= 3 ? 4 : activity === 2 ? 3 : a.xp > 0 ? 2 : 0;
    cells.push({ date, level, xp: a.xp, future: date > dayKey() });
  }
  return cells;
}
