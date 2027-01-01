// Learning catalogue: pure search, filters and honest recommendations over the
// real lesson data. No DOM and no storage access here, so Node can test it.
import { ALL_LESSONS, ALL_LESSON_BY_ID, TRACKS, trackOf, moduleOf } from "../data/tracks.js";
import { videosForLesson } from "../data/lesson-videos.js";
import { projectsForLesson } from "./projects-data.js";

export const SUBJECTS = [
  { id: "all", label: "All subjects" },
  { id: "python", label: "Python" },
  { id: "godot", label: "Godot + GDScript" },
];

export const LEVELS = [
  { id: "all", label: "Any level" },
  { id: "beginner", label: "Beginner" },
  { id: "intermediate", label: "Intermediate" },
  { id: "advanced", label: "Advanced" },
];

export const DURATIONS = [
  { id: "all", label: "Any length" },
  { id: "short", label: "Up to 10 min" },
  { id: "medium", label: "11 to 14 min" },
  { id: "long", label: "15 min and over" },
];

export const SUGGESTIONS = ["variables", "functions", "loops", "files", "Godot movement", "classes"];

const STOPWORDS = new Set([
  "how", "what", "why", "when", "which", "who", "is", "are", "am", "was", "were", "be", "being", "been",
  "the", "a", "an", "to", "in", "on", "of", "for", "and", "or", "with", "about", "into", "from", "by",
  "i", "me", "my", "we", "you", "your", "it", "its", "this", "that", "these", "those", "do", "does",
  "learn", "learning", "study", "studying", "understand", "understanding", "introduction", "intro",
  "basics", "basic", "beginner", "simple", "start", "starting", "work", "works", "working", "use", "using",
  "need", "want", "please", "explain", "teach", "lesson", "lessons",
]);

// Concept phrases map everyday wording to the vocabulary the lessons really use.
// Only real topics in this catalogue are listed: "learn HTML" or "fractions"
// must return nothing rather than a pretend match.
const CONCEPTS = [
  { label: "Variables", phrases: ["how variables work", "variables", "variable"], terms: ["variable", "variables", "assignment", "assign"] },
  { label: "Functions", phrases: ["python functions", "functions", "function", "def", "define a function"], terms: ["function", "functions", "def", "parameter", "argument", "return"] },
  { label: "Loops", phrases: ["for loop", "while loop", "loops", "loop", "repeat code", "iteration"], terms: ["loop", "loops", "while", "iterate", "range", "repeat"] },
  { label: "Conditions", phrases: ["if statement", "if else", "conditions", "condition", "decisions"], terms: ["condition", "conditions", "elif", "comparison", "boolean", "branch", "decide", "decision"] },
  { label: "Lists", phrases: ["arrays", "array", "lists", "list"], terms: ["list", "lists", "index", "append"] },
  { label: "Dictionaries", phrases: ["dictionaries", "dictionary", "dict", "key value"], terms: ["dictionary", "dictionaries", "dict", "keys"] },
  { label: "Godot movement", phrases: ["godot movement", "move player", "player movement", "character controller", "platformer", "top down movement"], terms: ["movement", "move_and_slide", "characterbody2d", "velocity", "platformer", "get_vector"] },
  { label: "Godot scenes", phrases: ["godot scene", "scene tree", "nodes", "node"], terms: ["scene", "node", "nodes", "tree"] },
  { label: "Files", phrases: ["read files", "write files", "file handling", "files", "file"], terms: ["file", "files", "open", "read", "write"] },
  { label: "Errors", phrases: ["error handling", "exceptions", "errors", "error", "try except"], terms: ["exception", "error", "errors", "try", "except", "traceback"] },
  { label: "Classes and objects", phrases: ["classes", "class", "objects", "oop", "object"], terms: ["class", "classes", "object", "instance", "dataclass"] },
  { label: "Strings", phrases: ["strings", "string", "text"], terms: ["string", "strings", "text", "f-string"] },
  { label: "Input and output", phrases: ["user input", "input", "output", "print"], terms: ["input", "print", "output"] },
  { label: "Testing", phrases: ["testing", "unit tests", "tests", "test"], terms: ["test", "tests", "assert", "pytest"] },
  { label: "Modules", phrases: ["modules", "module", "imports", "import"], terms: ["module", "modules", "import"] },
];

const norm = (value) => String(value ?? "")
  .toLowerCase()
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, " ")
  .trim();

const words = (value) => norm(value).split(" ").filter(Boolean);

/** Difficulty band from the real track and module position. */
export function levelOf(lesson) {
  if (!lesson) return { key: "beginner", label: "Beginner" };
  const isGodot = lesson.track === "godot" || /^G\d+$/.test(String(lesson.id));
  if (isGodot) {
    const stage = Number(lesson.m) || Number(lesson.stage) || 1;
    if (stage <= 2) return { key: "beginner", label: "Beginner" };
    if (stage <= 4) return { key: "intermediate", label: "Intermediate" };
    if (stage === 5) return { key: "advanced", label: "Advanced" };
    return { key: "advanced", label: "Advanced" };
  }
  const m = Number(lesson.m) || 1;
  if (m <= 2) return { key: "beginner", label: "Beginner" };
  if (m <= 5) return { key: "intermediate", label: "Intermediate" };
  return { key: "advanced", label: "Advanced" };
}

export function durationOf(lesson) {
  const m = Number(lesson?.minutes) || 0;
  if (m <= 10) return "short";
  if (m <= 14) return "medium";
  return "long";
}

/** Bounded Levenshtein distance. Returns max + 1 once the bound is passed. */
export function editDistance(a, b, max = 2) {
  const s = String(a || "");
  const t = String(b || "");
  if (s === t) return 0;
  if (Math.abs(s.length - t.length) > max) return max + 1;
  let prev = Array.from({ length: t.length + 1 }, (_, i) => i);
  for (let i = 1; i <= s.length; i += 1) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= t.length; j += 1) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      const value = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      row.push(value);
      if (value < best) best = value;
    }
    if (best > max) return max + 1;
    prev = row;
  }
  return prev[t.length];
}

function headingsOf(lesson) {
  return (lesson.body || []).filter((block) => block && block.t === "h").map((block) => block.text || "").join(" ");
}

function checkText(lesson) {
  return (lesson.body || [])
    .filter((block) => block && block.t === "check")
    .map((block) => block.q || "")
    .join(" ");
}

function buildItem(lesson) {
  const track = trackOf(lesson);
  const mod = moduleOf(lesson);
  const terms = lesson.terms || [];
  const termWords = terms.map((item) => ({ term: item.term, def: item.def }));
  return {
    id: lesson.id,
    title: lesson.title,
    track: track.id,
    trackLabel: track.label,
    moduleId: lesson.m,
    moduleTitle: mod?.title || "",
    number: lesson.number,
    numberLabel: track.id === "godot" ? lesson.id : `Lesson ${String(lesson.number).padStart(2, "0")}`,
    blurb: lesson.blurb || "",
    outcome: lesson.outcome || "",
    objectives: lesson.objectives || [],
    minutes: lesson.minutes || 0,
    difficulty: levelOf(lesson),
    duration: durationOf(lesson),
    hasVideo: videosForLesson(lesson.id).length > 0,
    hasProject: projectsForLesson(lesson.id).length > 0,
    terms: termWords,
    href: `#/lesson/${lesson.id}`,
    _titleWords: words(lesson.title),
    _termWords: termWords.map((item) => ({ raw: item.term, words: words(item.term), defWords: words(item.def) })),
    _moduleWords: words(mod?.title || ""),
    _trackWords: words(track.name || track.label || ""),
    _objectiveWords: words([...(lesson.objectives || []), ...(lesson.keywords || [])].join(" ")),
    _outcomeWords: words(lesson.outcome || ""),
    _headingWords: words(headingsOf(lesson)),
    _blurbWords: words(lesson.blurb || ""),
    _checkWords: words(checkText(lesson)),
    _practiceWords: words(lesson.practice?.brief || ""),
    _termText: norm(termWords.map((item) => `${item.term} ${item.def}`).join(" ")),
  };
}

const ITEMS = ALL_LESSONS.map(buildItem);
const ITEM_BY_ID = new Map(ITEMS.map((item) => [item.id, item]));

function matchField(term, fieldWords, weightExact, weightPrefix, weightContains) {
  let best = 0;
  let hit = "";
  for (const word of fieldWords) {
    if (word === term) return { score: weightExact, hit: word };
    if (term.length >= 2 && word.startsWith(term)) {
      const score = weightPrefix + Math.min(3, (term.length / Math.max(3, word.length)) * 3);
      if (score > best) { best = score; hit = word; }
    } else if (term.length >= 3 && word.includes(term)) {
      const score = weightContains + Math.min(2, (term.length / word.length) * 2);
      if (score > best) { best = score; hit = word; }
    }
  }
  return { score: best, hit };
}

function fuzzyField(term, fieldWords, weight, maxDist) {
  let best = 0;
  let hit = "";
  for (const word of fieldWords) {
    if (Math.abs(word.length - term.length) > maxDist) continue;
    const dist = editDistance(term, word, maxDist);
    if (dist <= maxDist) {
      const score = weight - (dist - 1) * 1.5;
      if (score > best) { best = score; hit = word; }
    }
  }
  return { score: best, hit };
}

// Find the best match for one term across all searchable fields of an item.
function scoreTerm(term, item, allowFuzzy = true) {
  if (!term) return null;
  const candidates = [];
  const push = (result, label) => { if (result.score > 0) candidates.push({ ...result, label }); };

  const title = matchField(term, item._titleWords, 16, 13, 10);
  push(title, `Title: ${item.title}`);
  // Whole title phrase (e.g. "number guessing" style queries) still ranks high above.
  if (title.score && title.hit) title.label = "Title match";

  const termMatch = matchField(term, item._termWords.flatMap((entry) => [entry.words, entry.defWords].flat()), 9, 7, 5.5);
  if (termMatch.score > 0) {
    const named = item._termWords.find((entry) => entry.words.some((w) => w === term || w.startsWith(term) || (term.length >= 3 && w.includes(term))));
    push(termMatch, `Term: ${named?.raw || termMatch.hit}`);
  }

  const module = matchField(term, item._moduleWords, 6, 4.5, 3.5);
  push(module, `Module: ${item.moduleTitle}`);

  const objective = matchField(term, item._objectiveWords, 4.5, 3.5, 2.5);
  push(objective, "Objective match");

  const outcome = matchField(term, item._outcomeWords, 4, 3, 2);
  push(outcome, "Outcome match");

  const heading = matchField(term, item._headingWords, 4, 3, 2.5);
  push(heading, "Section heading");

  const check = matchField(term, item._checkWords, 3.5, 2.5, 2);
  push(check, "Check question");

  const blurb = matchField(term, item._blurbWords, 3, 2, 1.5);
  push(blurb, "Description match");

  const practice = matchField(term, item._practiceWords, 3, 2.5, 2);
  push(practice, "Practice task");

  const track = matchField(term, item._trackWords, 3, 2, 1.5);
  push(track, `Subject: ${item.trackLabel}`);

  if (candidates.length) {
    candidates.sort((a, b) => b.score - a.score);
    return { score: candidates[0].score, hit: candidates[0].hit, label: candidates[0].label, fuzzy: false };
  }
  if (!allowFuzzy || term.length < 4) return null;
  const maxDist = term.length >= 10 ? 2 : 1;
  const fuzzyTitle = fuzzyField(term, item._titleWords, 7, maxDist);
  if (fuzzyTitle.score > 0) return { score: fuzzyTitle.score, hit: fuzzyTitle.hit, label: `Close match: ${fuzzyTitle.hit}`, fuzzy: true };
  const fuzzyTerm = fuzzyField(term, item._termWords.flatMap((entry) => entry.words), 6, maxDist);
  if (fuzzyTerm.score > 0) return { score: fuzzyTerm.score, hit: fuzzyTerm.hit, label: `Close match: ${fuzzyTerm.hit}`, fuzzy: true };
  const fuzzyObjective = fuzzyField(term, item._objectiveWords, 4, maxDist);
  if (fuzzyObjective.score > 0) return { score: fuzzyObjective.score, hit: fuzzyObjective.hit, label: `Close match: ${fuzzyObjective.hit}`, fuzzy: true };
  return null;
}

/** Parse a query into required groups: literal tokens plus matched concepts. */
export function parseQuery(query) {
  let working = ` ${norm(query)} `;
  if (!working.trim()) return { groups: [], concept: null, tokens: [], empty: true };
  const concepts = [];
  const sorted = [...CONCEPTS].sort((a, b) => b.phrases.join(" ").length - a.phrases.join(" ").length);
  for (const concept of sorted) {
    for (const phrase of [...concept.phrases].sort((a, b) => b.length - a.length)) {
      const needle = ` ${norm(phrase)} `;
      if (working.includes(needle)) {
        working = working.replace(needle, " ");
        if (!concepts.some((item) => item.label === concept.label)) concepts.push(concept);
        break;
      }
    }
  }
  const rawTokens = working.trim().split(" ").filter(Boolean);
  // Recognise an explicit lesson id such as L12 or G04.
  const idToken = rawTokens.find((token) => /^[lg]\d{1,2}$/.test(token));
  const literal = rawTokens.filter((token) => !STOPWORDS.has(token) && token !== idToken);
  const groups = [];
  if (idToken) groups.push({ kind: "id", terms: [idToken.toUpperCase()], label: `Lesson ${idToken.toUpperCase()}` });
  for (const concept of concepts) groups.push({ kind: "concept", terms: concept.terms, label: concept.label });
  for (const token of literal) groups.push({ kind: "token", terms: [token], label: token });
  return {
    groups,
    concept: concepts[0]?.label || null,
    tokens: literal,
    id: idToken ? idToken.toUpperCase() : null,
    empty: groups.length === 0,
  };
}

/**
 * Search real lessons. Returns `{ total, results, normalizedQuery, empty }`.
 * Every query group must match somewhere in the lesson, so adding words narrows.
 */
export function searchCatalog(query, filters = {}, items = ITEMS) {
  const parsed = parseQuery(query);
  const f = {
    subject: filters.subject && filters.subject !== "all" ? filters.subject : "all",
    level: filters.level && filters.level !== "all" ? filters.level : "all",
    duration: filters.duration && filters.duration !== "all" ? filters.duration : "all",
    video: filters.video === true,
    project: filters.project === true,
  };
  // A bare subject name ("python", "godot") browses that track only; a lesson
  // on the other track that merely mentions the word must not appear.
  const bareSubject = norm(query);
  if ((bareSubject === "python" || bareSubject === "godot") && f.subject === "all") f.subject = bareSubject;
  const baseFilter = (item) => {
    if (f.subject !== "all" && item.track !== f.subject) return false;
    if (f.level !== "all" && item.difficulty.key !== f.level) return false;
    if (f.duration !== "all" && item.duration !== f.duration) return false;
    if (f.video && !item.hasVideo) return false;
    if (f.project && !item.hasProject) return false;
    return true;
  };
  if (parsed.empty) {
    return { total: 0, results: [], empty: true, normalizedQuery: norm(query), parsed };
  }
  const scored = [];
  for (const item of items) {
    if (!baseFilter(item)) continue;
    if (parsed.id) {
      if (item.id !== parsed.id) continue;
      scored.push({ item, score: 100, reason: `Lesson ${item.id}` });
      continue;
    }
    let total = 0;
    let reason = "";
    let reasonScore = -1;
    let ok = true;
    for (const group of parsed.groups) {
      let best = null;
      for (const term of group.terms) {
        const result = scoreTerm(term, item, true);
        if (result && (!best || result.score > best.score)) best = result;
      }
      if (!best) { ok = false; break; }
      total += best.score;
      if (best.score > reasonScore) {
        reasonScore = best.score;
        reason = group.kind === "concept" ? `Topic: ${group.label}` : best.label;
        if (group.kind === "concept" && best.label.startsWith("Close match")) reason = `Topic: ${group.label} (${best.label.toLowerCase()})`;
      }
    }
    if (!ok) continue;
    // Reward lessons that match several words in the title.
    if (parsed.groups.length > 1) {
      const titleHits = parsed.groups.filter((group) => group.terms.some((term) => item._titleWords.some((word) => word.startsWith(term)))).length;
      total += titleHits * 2;
    }
    scored.push({ item, score: Number(total.toFixed(2)), reason });
  }
  scored.sort((a, b) => b.score - a.score || a.item.number - b.item.number || a.item.id.localeCompare(b.item.id));
  return {
    total: scored.length,
    results: scored.map(({ item, score, reason }) => ({
      id: item.id,
      title: item.title,
      track: item.track,
      trackLabel: item.trackLabel,
      moduleTitle: item.moduleTitle,
      numberLabel: item.numberLabel,
      blurb: item.blurb,
      outcome: item.outcome,
      minutes: item.minutes,
      duration: item.duration,
      difficulty: item.difficulty,
      hasVideo: item.hasVideo,
      hasProject: item.hasProject,
      href: item.href,
      score,
      reason,
    })),
    empty: false,
    normalizedQuery: norm(query),
    parsed,
  };
}

/** Browse by filters only (no query text). Same result shape as searchCatalog. */
export function browseCatalog(filters = {}, items = ITEMS) {
  const f = {
    subject: filters.subject && filters.subject !== "all" ? filters.subject : "all",
    level: filters.level && filters.level !== "all" ? filters.level : "all",
    duration: filters.duration && filters.duration !== "all" ? filters.duration : "all",
    video: filters.video === true,
    project: filters.project === true,
  };
  const results = items
    .filter((item) => (f.subject === "all" || item.track === f.subject)
      && (f.level === "all" || item.difficulty.key === f.level)
      && (f.duration === "all" || item.duration === f.duration)
      && (!f.video || item.hasVideo)
      && (!f.project || item.hasProject))
    .sort((a, b) => (a.track === b.track ? a.number - b.number : a.track.localeCompare(b.track)))
    .map((item) => ({
      id: item.id,
      title: item.title,
      track: item.track,
      trackLabel: item.trackLabel,
      moduleTitle: item.moduleTitle,
      numberLabel: item.numberLabel,
      blurb: item.blurb,
      outcome: item.outcome,
      minutes: item.minutes,
      duration: item.duration,
      difficulty: item.difficulty,
      hasVideo: item.hasVideo,
      hasProject: item.hasProject,
      href: item.href,
      score: 0,
      reason: "",
    }));
  return { total: results.length, results, empty: false, normalizedQuery: "", parsed: null };
}

export function catalogStats(items = ITEMS) {
  const python = items.filter((item) => item.track === "python").length;
  const godot = items.filter((item) => item.track === "godot").length;
  return { total: items.length, python, godot, subjects: TRACKS.length };
}

const isRecord = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const doneIn = (state, id) => Boolean(isRecord(state?.completed) && state.completed[id]);

function lessonReasons(lesson) {
  const mod = moduleOf(lesson);
  return mod?.outcome || mod?.blurb || "";
}

/**
 * Pick the next useful lesson from real state. The reason always names the
 * evidence it is based on. Returns null only when there is nothing to suggest.
 */
export function recommendNext(state) {
  const completed = isRecord(state?.completed) ? state.completed : {};
  const lastId = typeof state?.lastLesson === "string" && ALL_LESSON_BY_ID.has(state.lastLesson) ? state.lastLesson : null;
  const last = lastId ? ALL_LESSON_BY_ID.get(lastId) : null;

  if (last && !doneIn(state, last.id)) {
    return {
      kind: "continue",
      lessonId: last.id,
      title: last.title,
      reason: `You opened “${last.title}” but have not marked it complete yet. Continue where you left off.`,
      href: `#/lesson/${last.id}`,
    };
  }

  if (last) {
    const track = trackOf(last);
    const list = track.lessons;
    const index = list.findIndex((lesson) => lesson.id === last.id);
    const after = list.slice(index + 1).find((lesson) => !doneIn(state, lesson.id));
    if (after) {
      return {
        kind: "next",
        lessonId: after.id,
        title: after.title,
        reason: `You completed “${last.title}”. “${after.title}” is the next step in ${track.label}: ${after.blurb || lessonReasons(after)}`,
        href: `#/lesson/${after.id}`,
      };
    }
    const other = TRACKS.find((item) => item.id !== track.id);
    const otherNext = other?.lessons.find((lesson) => !doneIn(state, lesson.id));
    if (otherNext) {
      return {
        kind: "next",
        lessonId: otherNext.id,
        title: otherNext.title,
        reason: `You reached the end of the ${track.label} path. Try “${otherNext.title}” in ${other.label}.`,
        href: `#/lesson/${otherNext.id}`,
      };
    }
  }

  const firstOpen = ALL_LESSONS.find((lesson) => !doneIn(state, lesson.id));
  if (firstOpen) {
    const doneCount = ALL_LESSONS.filter((lesson) => doneIn(state, lesson.id)).length;
    const mod = moduleOf(firstOpen);
    const reason = doneCount > 0
      ? `You have completed ${doneCount} lesson${doneCount === 1 ? "" : "s"}. “${firstOpen.title}” is the next one still open in ${mod?.title || "the course"}.`
      : `Start with “${firstOpen.title}”: ${firstOpen.outcome || firstOpen.blurb}`;
    return { kind: doneCount > 0 ? "next" : "start", lessonId: firstOpen.id, title: firstOpen.title, reason, href: `#/lesson/${firstOpen.id}` };
  }

  return {
    kind: "review",
    lessonId: null,
    title: "Revise what you learned",
    reason: "You completed every lesson in both tracks. Keep the knowledge strong with a short revision session.",
    href: "#/revision",
  };
}

/** Details of the lesson the learner should pick up, with honest context. */
export function continueItem(state) {
  const rec = recommendNext(state);
  if (!rec || !rec.lessonId) return { ...rec, lesson: null };
  const lesson = ALL_LESSON_BY_ID.get(rec.lessonId);
  const item = ITEM_BY_ID.get(rec.lessonId);
  const lastId = typeof state?.lastLesson === "string" && ALL_LESSON_BY_ID.has(state.lastLesson) ? state.lastLesson : null;
  return {
    ...rec,
    lesson,
    item,
    isContinue: Boolean(lastId && lastId === rec.lessonId && !doneIn(state, rec.lessonId)),
    lastLesson: lastId ? ALL_LESSON_BY_ID.get(lastId) : null,
    nextObjective: (lesson?.objectives || [])[0] || "",
  };
}

export function indexSize() {
  return ITEMS.length;
}
