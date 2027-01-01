// Arcade 2.0 pure helpers: activity search/filters, honest scoring, personal
// bests and real progress records. No DOM access, so Node can test this file.

import { ARCADE_MODES, ARCADE_TOPICS, poolSize, topicLabel } from "../data/arcade.js";

export const DIFFICULTIES = [
  { id: "all", label: "Any level" },
  { id: "easy", label: "Easy" },
  { id: "medium", label: "Medium" },
  { id: "hard", label: "Hard" },
];

const DIFFICULTY_IDS = new Set(["easy", "medium", "hard"]);

// Human-reviewed metadata for each game. Difficulty reflects how much the game
// asks of the learner, not how fast it feels.
export const GAME_META = {
  output: {
    difficulty: "medium", type: "Read & predict", minutes: 3,
    skills: ["Reading code", "Predicting output"],
  },
  bug: {
    difficulty: "medium", type: "Debug", minutes: 3,
    skills: ["Debugging", "Reading code"],
  },
  term: {
    difficulty: "easy", type: "Recall", minutes: 2,
    skills: ["Code vocabulary"],
  },
  pop: {
    difficulty: "easy", type: "Timed recall", minutes: 2,
    skills: ["Quick recall"],
  },
  match: {
    difficulty: "medium", type: "Matching", minutes: 3,
    skills: ["Code vocabulary", "Connecting ideas"],
  },
  memory: {
    difficulty: "easy", type: "Memory", minutes: 3,
    skills: ["Code vocabulary"],
  },
  spot: {
    difficulty: "medium", type: "Debug", minutes: 3,
    skills: ["Debugging"],
  },
  type: {
    difficulty: "hard", type: "Write from memory", minutes: 4,
    skills: ["Writing code", "Code vocabulary"],
  },
  order: {
    difficulty: "hard", type: "Sequencing", minutes: 4,
    skills: ["Program flow", "Reading code"],
  },
  mixed: {
    difficulty: "medium", type: "Mixed round", minutes: 4,
    skills: ["Mixed practice"],
  },
};

const DEFAULT_META = { difficulty: "medium", type: "Practice", minutes: 3, skills: [] };

export function activityInfo(modeId) {
  return { ...DEFAULT_META, ...(GAME_META[modeId] || {}) };
}

/** Topic ids and labels each game can draw questions from. */
export function topicsFor(modeId) {
  if (modeId === "mixed") {
    return ARCADE_TOPICS.filter((topic) => topic.id !== "all").map((topic) => ({ id: topic.id, label: topic.label }));
  }
  return ARCADE_TOPICS
    .filter((topic) => topic.id !== "all" && poolSize(modeId, topic.id) > 0)
    .map((topic) => ({ id: topic.id, label: topic.label }));
}

function words(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9+#]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function boundedLevenshtein(a, b, limit) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      row.push(value);
      if (value < best) best = value;
    }
    if (best > limit) return limit + 1;
    prev = row;
  }
  return prev[b.length];
}

/** Fuzzy single-token match: prefix or a small edit distance against a word. */
function tokenMatches(token, target) {
  if (!token || !target) return false;
  if (target === token) return true;
  if (token.length >= 2 && target.startsWith(token)) return true;
  if (token.length >= 3) {
    const limit = token.length >= 6 ? 2 : 1;
    if (boundedLevenshtein(token, target, limit) <= limit) return true;
  }
  return false;
}

/** How well one search token fits a block of text. */
function tokenScore(token, text) {
  const hay = String(text || "").toLowerCase();
  if (!token || !hay) return 0;
  if (hay === token) return 12;
  const list = words(hay);
  if (list.includes(token)) return 9;
  if (token.length >= 2 && hay.startsWith(token)) return 7;
  if (token.length >= 2 && list.some((word) => word.startsWith(token))) return 6;
  if (token.length >= 3 && hay.includes(token)) return 5;
  if (token.length >= 3 && list.some((word) => tokenMatches(token, word))) return 4;
  return 0;
}

function matchesDifficulty(info, difficulty) {
  if (!difficulty || difficulty === "all") return true;
  return info.difficulty === difficulty;
}

/**
 * Search and filter arcade activities.
 * Returns copies of the matching activity objects with `info` attached, best match first.
 * `activities` defaults to the full game list; `filters` accepts `{ difficulty }`.
 */
export function searchActivities(activities = ARCADE_MODES, query = "", filters = {}) {
  const list = Array.isArray(activities) ? activities : [];
  const difficulty = DIFFICULTY_IDS.has(filters.difficulty) ? filters.difficulty : "all";
  const rawTokens = words(query);
  // Drop tiny filler words unless they are the whole query.
  const tokens = rawTokens.length > 1 ? rawTokens.filter((token) => token.length > 1) : rawTokens;

  const rows = [];
  list.forEach((activity, index) => {
    const info = activityInfo(activity.id);
    if (!matchesDifficulty(info, difficulty)) return;
    const topics = topicsFor(activity.id).map((topic) => topic.label).join(" ");
    const title = String(activity.title || "");
    if (!tokens.length) {
      rows.push({ item: { ...activity, info }, score: 1, order: index, reason: "" });
      return;
    }
    let score = 0;
    let hits = 0;
    const phrase = tokens.join(" ");
    const titleWords = words(title);
    if (title.toLowerCase() === phrase) score += 60;
    else if (titleWords.some((word) => tokens.length === 1 && tokenMatches(tokens[0], word))) score += 22;

    for (const token of tokens) {
      const titleHit = tokenScore(token, title);
      const tagHit = tokenScore(token, activity.tag);
      const descHit = tokenScore(token, activity.desc);
      const howHit = tokenScore(token, activity.how);
      const skillHit = Math.max(...info.skills.map((skill) => tokenScore(token, skill)), 0);
      const typeHit = tokenScore(token, info.type);
      const topicHit = tokenScore(token, topics);
      const diffHit = tokenScore(token, info.difficulty);
      const best = Math.max(titleHit * 3, skillHit * 2, typeHit * 2, tagHit * 2, descHit, howHit, topicHit, diffHit);
      if (best > 0) {
        hits += 1;
        score += best;
      }
    }
    if (hits === 0) return;
    // Require every meaningful token to match something when there are several.
    if (rawTokens.length > 1 && hits < Math.min(tokens.length, 2) && hits < tokens.length) {
      const allHit = rawTokens.every((token) => {
        const hay = [title, activity.tag, activity.desc, activity.how, info.type, info.difficulty, topics, ...info.skills].join(" ");
        return tokenScore(token, hay) > 0;
      });
      if (!allHit) return;
    }
    const reason = title.toLowerCase().includes(phrase)
      ? `${activity.title} matches “${phrase}”`
      : hits >= tokens.length
        ? `Matches ${tokens.map((token) => `“${token}”`).join(" and ")}`
        : `Matches “${tokens.find((token) => tokenScore(token, [title, activity.desc, info.skills.join(" "), topics].join(" ")) > 0) || tokens[0]}”`;
    rows.push({ item: { ...activity, info }, score, order: index, reason });
  });

  rows.sort((a, b) => (b.score - a.score) || (a.order - b.order));
  return rows.map((row) => row.item);
}

const DIFFICULTY_WEIGHT = { easy: 0.95, medium: 1, hard: 1.08 };

function cleanCount(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Score a finished round out of 100.
 *
 * - Accuracy is `correct / (total + 0.5 * wrong + 0.75 * assists)`: a wrong try
 *   costs half a question, so guessing every choice cannot earn a good score.
 * - A perfect round (everything correct, no misses) is always 100.
 * - Otherwise a small difficulty weight applies (easy 0.95, medium 1, hard 1.08),
 *   capped at 99 for non-perfect rounds.
 * - Speed never raises a score. Time is reported separately so rushing wrong
 *   answers cannot look better than careful work.
 */
export function scoreAttempt({ correct = 0, total = 0, wrong = 0, assists = 0, timeMs = 0, difficulty = "medium" } = {}) {
  const c = cleanCount(correct);
  const t = cleanCount(total);
  const w = cleanCount(wrong);
  const a = cleanCount(assists);
  const level = Object.prototype.hasOwnProperty.call(DIFFICULTY_WEIGHT, difficulty) ? difficulty : "medium";
  const time = cleanCount(timeMs);
  if (t <= 0) {
    return { score: 0, accuracy: 0, difficulty: level, correct: c, total: t, wrong: w, assists: a, timeMs: time, perfect: false };
  }
  const safeCorrect = Math.min(c, t);
  const accuracy = safeCorrect / t;
  const perfect = safeCorrect >= t && w === 0 && a === 0;
  if (safeCorrect <= 0) {
    return { score: 0, accuracy: 0, difficulty: level, correct: 0, total: t, wrong: w, assists: a, timeMs: time, perfect: false };
  }
  const adjusted = safeCorrect / (t + 0.5 * w + 0.75 * a);
  let score;
  if (perfect) {
    score = 100;
  } else {
    score = Math.min(99, Math.round(adjusted * 100 * DIFFICULTY_WEIGHT[level]));
  }
  score = Math.max(0, Math.min(100, score));
  return {
    score,
    accuracy: Math.round(accuracy * 100),
    difficulty: level,
    correct: safeCorrect,
    total: t,
    wrong: w,
    assists: a,
    timeMs: time,
    perfect,
  };
}

/** A friendly pace label from the real round time. Never part of the score. */
export function paceLabel(timeMs, total = 1) {
  const time = cleanCount(timeMs);
  const units = Math.max(1, cleanCount(total));
  if (!time) return "No timer";
  const per = time / units;
  if (per <= 6000) return "Quick";
  if (per <= 15000) return "Steady";
  return "Took your time";
}

function clampScore(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, n));
}

export function emptyRecord() {
  return { best: 0, plays: 0, lastScore: 0, lastPlayed: null, topics: {} };
}

/** Keep the better of the old best and the new score; always count the try. */
export function bestRecord(prev, score) {
  const base = prev && typeof prev === "object" ? prev : emptyRecord();
  const safePrev = clampScore(base.best);
  const safeScore = clampScore(score);
  const plays = Number.isFinite(Number(base.plays)) ? Math.max(0, Math.floor(Number(base.plays))) : 0;
  return {
    best: Math.max(safePrev, safeScore),
    plays: plays + 1,
    lastScore: safeScore,
    bestImproved: safeScore > safePrev,
  };
}

/** Defensive read of the stored per-game records map. */
export function normalizeRecords(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const mode of ARCADE_MODES) {
    const item = raw[mode.id];
    if (!item || typeof item !== "object") continue;
    const topics = {};
    if (item.topics && typeof item.topics === "object") {
      for (const [topicId, topic] of Object.entries(item.topics)) {
        if (typeof topicId !== "string" || !topic || typeof topic !== "object") continue;
        topics[topicId] = {
          plays: Math.max(0, Math.floor(cleanCount(topic.plays))),
          best: clampScore(topic.best),
        };
      }
    }
    out[mode.id] = {
      best: clampScore(item.best),
      plays: Math.max(0, Math.floor(cleanCount(item.plays))),
      lastScore: clampScore(item.lastScore),
      lastPlayed: typeof item.lastPlayed === "string" ? item.lastPlayed : null,
      topics,
    };
  }
  return out;
}

/**
 * Add one finished round to the records map. Returns a new object; the input is
 * not changed. `meta` accepts `{ at, topic }`.
 */
export function recordAttempt(records, gameId, score, meta = {}) {
  if (!gameId || typeof gameId !== "string") return records && typeof records === "object" ? { ...records } : {};
  const base = records && typeof records === "object" ? records : {};
  const prev = base[gameId] || emptyRecord();
  const result = bestRecord(prev, score);
  const topics = { ...(prev.topics || {}) };
  const topic = typeof meta.topic === "string" && meta.topic ? meta.topic : null;
  if (topic) {
    const before = topics[topic] || { plays: 0, best: 0 };
    topics[topic] = {
      plays: before.plays + 1,
      best: Math.max(before.best, clampScore(score)),
    };
  }
  return {
    ...base,
    [gameId]: {
      best: result.best,
      plays: result.plays,
      lastScore: result.lastScore,
      lastPlayed: typeof meta.at === "string" ? meta.at : null,
      topics,
    },
  };
}

const MILESTONES = [
  { id: "first-round", label: "First round", detail: "Finish one arcade round.", test: (s) => s.rounds >= 1 },
  { id: "sharp", label: "Sharp shooter", detail: "Score 80% or more in a round.", test: (s) => s.bestScore >= 80 },
  { id: "perfect", label: "Flawless", detail: "Score 100% in a round.", test: (s) => s.bestScore >= 100 },
  { id: "five-games", label: "Game explorer", detail: "Play five different games.", test: (s) => s.gamesPlayed >= 5 },
  { id: "ten-rounds", label: "Steady practice", detail: "Finish ten rounds.", test: (s) => s.rounds >= 10 },
  { id: "every-game", label: "All-rounder", detail: "Play every arcade game.", test: (s) => s.gamesPlayed >= ARCADE_MODES.length },
];

/** Real summary from saved records only. No invented numbers. */
export function progressSummary(records) {
  const safe = records && typeof records === "object" ? records : {};
  const topics = {};
  let gamesPlayed = 0;
  let rounds = 0;
  let bestScore = 0;
  for (const mode of ARCADE_MODES) {
    const record = safe[mode.id];
    if (!record || typeof record !== "object") continue;
    const plays = Math.max(0, Math.floor(cleanCount(record.plays)));
    const best = clampScore(record.best);
    if (plays > 0) gamesPlayed += 1;
    rounds += plays;
    if (best > bestScore) bestScore = best;
    if (record.topics && typeof record.topics === "object") {
      for (const [topicId, entry] of Object.entries(record.topics)) {
        if (!entry || typeof entry !== "object") continue;
        if (!ARCADE_TOPICS.some((topic) => topic.id === topicId)) continue;
        const before = topics[topicId] || { id: topicId, label: topicLabel(topicId), plays: 0, best: 0 };
        before.plays += Math.max(0, Math.floor(cleanCount(entry.plays)));
        before.best = Math.max(before.best, clampScore(entry.best));
        topics[topicId] = before;
      }
    }
  }
  const summary = {
    gamesPlayed,
    rounds,
    bestScore,
    topics: Object.values(topics).sort((a, b) => (b.plays - a.plays) || a.label.localeCompare(b.label)),
  };
  summary.milestones = MILESTONES.map((item) => ({
    id: item.id, label: item.label, detail: item.detail, earned: Boolean(item.test(summary)),
  }));
  return summary;
}

/**
 * Pick a next activity from real records: the lowest personal best among games
 * played, or a starter game when nothing is recorded yet.
 */
export function suggestPractice(records, activities = ARCADE_MODES) {
  const list = (Array.isArray(activities) ? activities : ARCADE_MODES).filter((item) => item && item.id && item.id !== "mixed");
  const safe = records && typeof records === "object" ? records : {};
  const played = list
    .map((item) => ({ item, record: safe[item.id] }))
    .filter((row) => row.record && cleanCount(row.record.plays) > 0);
  if (!played.length) {
    const starter = list.find((item) => item.id === "output") || list[0];
    return starter ? { gameId: starter.id, title: starter.title, reason: "Finish one round to set your first personal best." } : null;
  }
  played.sort((a, b) => (clampScore(a.record.best) - clampScore(b.record.best))
    || (cleanCount(a.record.plays) - cleanCount(b.record.plays)));
  const pick = played[0];
  const best = clampScore(pick.record.best);
  return {
    gameId: pick.item.id,
    title: pick.item.title,
    reason: best >= 100
      ? `Your best in ${pick.item.title} is already 100%. Try a different game to widen your practice.`
      : `Your best in ${pick.item.title} is ${best}%. A short round can lift it.`,
  };
}
