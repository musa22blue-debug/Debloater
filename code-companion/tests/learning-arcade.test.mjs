import test from "node:test";
import assert from "node:assert/strict";
import {
  ARCADE_MODES, ARCADE_MODE_BY_ID, ARCADE_TOPICS, ARCADE_GODOT, poolFor, poolSize, topicLabel,
} from "../js/data/arcade.js";
import {
  DIFFICULTIES, GAME_META, activityInfo, topicsFor, searchActivities,
  scoreAttempt, paceLabel, bestRecord, recordAttempt, normalizeRecords,
  progressSummary, suggestPractice,
} from "../js/learning/arcade-helpers.js";

test("every arcade game has complete searchable metadata", () => {
  assert.equal(ARCADE_MODES.length, 9, "nine games stay in the arcade");
  assert.equal(new Set(ARCADE_MODES.map((mode) => mode.id)).size, ARCADE_MODES.length, "game ids are unique");
  for (const mode of ARCADE_MODES) {
    for (const field of ["title", "tag", "desc", "how", "kind", "icon"]) {
      assert.ok(typeof mode[field] === "string" && mode[field].trim().length > 0, `${mode.id} has ${field}`);
    }
    const info = activityInfo(mode.id);
    assert.ok(["easy", "medium", "hard"].includes(info.difficulty), `${mode.id} has a difficulty`);
    assert.ok(Array.isArray(info.skills) && info.skills.length > 0, `${mode.id} has skills`);
    assert.ok(typeof info.type === "string" && info.type.trim().length > 0, `${mode.id} has a type`);
    assert.ok(Number.isFinite(info.minutes) && info.minutes > 0, `${mode.id} has an estimated time`);
    assert.ok(topicsFor(mode.id).length > 0, `${mode.id} lists at least one topic`);
    assert.ok(poolSize(mode.id, "all") > 0, `${mode.id} has playable questions`);
  }
  assert.ok(activityInfo("mixed").skills.length > 0, "the mixed round has metadata too");
  assert.deepEqual(DIFFICULTIES.map((item) => item.id), ["all", "easy", "medium", "hard"]);
  assert.equal(Object.keys(GAME_META).length >= ARCADE_MODES.length, true);
});

test("arcade search finds exact, partial and misspelled game names", () => {
  const all = searchActivities(ARCADE_MODES, "", {});
  assert.equal(all.length, ARCADE_MODES.length, "an empty query lists every game");

  assert.equal(searchActivities(ARCADE_MODES, "Bug Hunt")[0].id, "bug", "exact title ranks first");
  assert.equal(searchActivities(ARCADE_MODES, "bug")[0].id, "bug", "partial title ranks the title match first");
  const bugResults = searchActivities(ARCADE_MODES, "bug").map((item) => item.id);
  assert.ok(bugResults.includes("bug"), "Bug Hunt is in the results");
  assert.ok(bugResults.includes("spot") || bugResults.every((id) => ARCADE_MODE_BY_ID.has(id)), "results stay real games");

  assert.equal(searchActivities(ARCADE_MODES, "memry")[0].id, "memory", "typo finds Memory Flip");
  assert.equal(searchActivities(ARCADE_MODES, "outpt")[0].id, "output", "typo finds Output Hunt");
  assert.equal(searchActivities(ARCADE_MODES, "ordr")[0].id, "order", "typo finds Order It");
  assert.equal(searchActivities(ARCADE_MODES, "code breaker")[0].id, "type", "partial title finds Code Breaker");

  const topicHits = searchActivities(ARCADE_MODES, "dictionaries").map((item) => item.id);
  assert.ok(topicHits.length >= 1 && topicHits.every((id) => ARCADE_MODE_BY_ID.has(id)), "topic search returns real games");

  const skillHits = searchActivities(ARCADE_MODES, "debugging").map((item) => item.id);
  assert.ok(skillHits.includes("bug") && skillHits.includes("spot"), "skill search finds both debugging games");
});

test("arcade search filters by difficulty and handles empty results", () => {
  const easy = searchActivities(ARCADE_MODES, "", { difficulty: "easy" });
  assert.ok(easy.length > 0 && easy.every((item) => item.info.difficulty === "easy"), "easy filter keeps only easy games");
  const hard = searchActivities(ARCADE_MODES, "", { difficulty: "hard" });
  assert.deepEqual(hard.map((item) => item.id).sort(), ["order", "type"], "hard games are the two that ask for production");
  assert.equal(searchActivities(ARCADE_MODES, "zzzzqqq").length, 0, "nonsense query has no results");
  assert.equal(searchActivities(ARCADE_MODES, "", { difficulty: "impossible" }).length, ARCADE_MODES.length, "unknown filter falls back to all");
  assert.deepEqual(searchActivities(ARCADE_MODES, "   ").length, ARCADE_MODES.length, "whitespace query lists everything");
  const combined = searchActivities(ARCADE_MODES, "output", { difficulty: "hard" });
  assert.equal(combined.length, 0, "filters combine with the query");
  const returned = searchActivities(ARCADE_MODES, "order")[0];
  assert.ok(ARCADE_MODE_BY_ID.has(returned.id) && returned.info && returned.title, "results carry info without mutating the source");
  assert.equal(ARCADE_MODES[0].info, undefined, "source game objects are not changed");
});

test("scoring is honest: correctness first, guessing scores poorly", () => {
  assert.equal(scoreAttempt({ correct: 6, total: 6 }).score, 100, "a perfect medium round scores 100");
  assert.equal(scoreAttempt({ correct: 6, total: 6, difficulty: "easy" }).score, 100, "a perfect easy round still scores 100");
  assert.equal(scoreAttempt({ correct: 6, total: 6, difficulty: "hard" }).score, 100, "a perfect hard round still scores 100");

  const high = scoreAttempt({ correct: 5, total: 6, wrong: 0 });
  const mid = scoreAttempt({ correct: 4, total: 6, wrong: 0 });
  const low = scoreAttempt({ correct: 2, total: 6, wrong: 0 });
  assert.ok(high.score > mid.score && mid.score > low.score, "more correct answers always score higher");

  const clean = scoreAttempt({ correct: 4, total: 6, wrong: 0 });
  const withWrong = scoreAttempt({ correct: 4, total: 6, wrong: 2 });
  assert.ok(withWrong.score < clean.score, "wrong tries lower the score");
  const withAssists = scoreAttempt({ correct: 4, total: 6, wrong: 0, assists: 2 });
  assert.ok(withAssists.score < clean.score, "assists lower the score");

  assert.equal(scoreAttempt({ correct: 0, total: 6, wrong: 6 }).score, 0, "random clicking with no correct answer scores zero");
  const guessed = scoreAttempt({ correct: 1, total: 6, wrong: 5, difficulty: "easy" });
  assert.ok(guessed.score <= 25, `one lucky guess out of six scores poorly (got ${guessed.score})`);
  assert.ok(guessed.score < scoreAttempt({ correct: 1, total: 6, wrong: 0 }).score, "a wrong guess is worse than an honest miss-free answer");

  assert.equal(scoreAttempt({ correct: 0, total: 0 }).score, 0, "an empty round scores zero");
  assert.equal(scoreAttempt().score, 0, "missing input is safe");
  assert.ok(scoreAttempt({ correct: 3, total: 4, difficulty: "easy" }).score
    < scoreAttempt({ correct: 3, total: 4, difficulty: "hard" }).score, "harder rounds score slightly higher for the same accuracy");
  assert.ok(scoreAttempt({ correct: 3, total: 4, difficulty: "hard" }).score <= 99, "a non-perfect round never shows 100");
  const fast = scoreAttempt({ correct: 4, total: 6, timeMs: 5000 });
  const slow = scoreAttempt({ correct: 4, total: 6, timeMs: 90000 });
  assert.equal(fast.score, slow.score, "speed never raises or lowers the score");
  assert.equal(fast.perfect, false);
  assert.equal(scoreAttempt({ correct: 6, total: 6 }).perfect, true);
  assert.ok(scoreAttempt({ correct: 99, total: 6, wrong: -4 }).score <= 100, "strange counts stay inside 0-100");
  assert.ok(scoreAttempt({ correct: 99, total: 6 }).score === 100);
  assert.equal(paceLabel(0), "No timer");
  assert.equal(paceLabel(20000, 6), "Quick");
  assert.equal(paceLabel(600000, 6), "Took your time");
});

test("personal bests only go up and record every try", () => {
  const first = bestRecord(null, 70);
  assert.deepEqual({ best: first.best, plays: first.plays, lastScore: first.lastScore, bestImproved: first.bestImproved }, { best: 70, plays: 1, lastScore: 70, bestImproved: true });
  const lower = bestRecord({ best: 70, plays: 1 }, 40);
  assert.equal(lower.best, 70, "a lower score does not lower the best");
  assert.equal(lower.plays, 2, "the try still counts");
  assert.equal(lower.lastScore, 40);
  assert.equal(lower.bestImproved, false);
  const higher = bestRecord(lower, 85);
  assert.equal(higher.best, 85);
  assert.equal(higher.bestImproved, true);
  assert.equal(bestRecord({ best: 80, plays: 3 }, 800).best, 100, "scores are clamped to 100");
  assert.equal(bestRecord({ best: 80, plays: 3 }, -10).best, 80, "negative scores do not count");
  assert.equal(bestRecord({ best: 80, plays: 3 }, "abc").best, 80, "bad values do not lower a best");
});

test("records stay separate per game and keep topic totals", () => {
  let records = {};
  records = recordAttempt(records, "output", 80, { at: "2027-01-01T10:00:00Z", topic: "loops" });
  records = recordAttempt(records, "output", 60, { at: "2027-01-01T10:05:00Z", topic: "strings" });
  records = recordAttempt(records, "bug", 100, { at: "2027-01-01T10:10:00Z", topic: "loops" });
  assert.equal(records.output.best, 80);
  assert.equal(records.output.plays, 2);
  assert.equal(records.bug.best, 100);
  assert.equal(records.bug.plays, 1);
  assert.equal(records.output.topics.loops.best, 80);
  assert.equal(records.output.topics.strings.plays, 1);
  assert.equal(records.unknown, undefined);
  assert.deepEqual(recordAttempt({}, "not-a-game", 50), { "not-a-game": { best: 50, plays: 1, lastScore: 50, lastPlayed: null, topics: {} } });

  const raw = { output: { best: 120, plays: 3.7, lastScore: -5, topics: { loops: { plays: "2", best: 77 }, nope: { plays: 1, best: 1 } }, junk: true }, bad: { best: 90 }, bug: "nope" };
  const clean = normalizeRecords(raw);
  assert.equal(clean.output.best, 100);
  assert.equal(clean.output.plays, 3);
  assert.equal(clean.output.topics.loops.best, 77);
  assert.equal(clean.output.topics.nope.plays, 1);
  assert.equal(clean.bad, undefined, "unknown game ids are dropped");
  assert.deepEqual(normalizeRecords(null), {});
  assert.deepEqual(normalizeRecords("broken"), {});
});

test("progress summary uses only real records and earned milestones", () => {
  const empty = progressSummary({});
  assert.equal(empty.gamesPlayed, 0);
  assert.equal(empty.rounds, 0);
  assert.equal(empty.bestScore, 0);
  assert.equal(empty.milestones.every((item) => item.earned === false), true, "no milestones are earned without play");
  assert.deepEqual(empty.topics, []);

  let records = {};
  records = recordAttempt(records, "output", 82, { topic: "loops" });
  records = recordAttempt(records, "term", 65, { topic: "strings" });
  records = recordAttempt(records, "output", 91, { topic: "loops" });
  const summary = progressSummary(records);
  assert.equal(summary.gamesPlayed, 2);
  assert.equal(summary.rounds, 3);
  assert.equal(summary.bestScore, 91);
  assert.equal(summary.topics.find((topic) => topic.id === "loops").plays, 2);
  assert.equal(summary.topics.find((topic) => topic.id === "loops").best, 91);
  assert.equal(summary.milestones.find((item) => item.id === "first-round").earned, true);
  assert.equal(summary.milestones.find((item) => item.id === "sharp").earned, true);
  assert.equal(summary.milestones.find((item) => item.id === "perfect").earned, false);
  assert.equal(summary.milestones.find((item) => item.id === "five-games").earned, false);
  assert.equal(progressSummary(records).rounds, 3, "summary does not change records");

  const playedEvery = {};
  for (const mode of ARCADE_MODES) playedEvery[mode.id] = { best: 100, plays: 10, lastScore: 100, topics: { loops: { plays: 10, best: 100 } } };
  const full = progressSummary(playedEvery);
  assert.equal(full.gamesPlayed, ARCADE_MODES.length);
  assert.equal(full.rounds, ARCADE_MODES.length * 10);
  assert.equal(full.milestones.every((item) => item.earned), true, "all real milestones unlock from real play");
});

test("practice suggestion is honest when there is no data and data-driven after play", () => {
  const cold = suggestPractice({});
  assert.equal(cold.gameId, "output");
  assert.match(cold.reason, /first personal best/i);
  let records = {};
  records = recordAttempt(records, "output", 90, { topic: "loops" });
  records = recordAttempt(records, "term", 50, { topic: "strings" });
  const warm = suggestPractice(records);
  assert.equal(warm.gameId, "term", "the lowest real best is suggested");
  assert.match(warm.reason, /50%/);
  let perfect = {};
  perfect = recordAttempt(perfect, "term", 100);
  const done = suggestPractice(perfect);
  assert.equal(done.gameId, "term");
  assert.match(done.reason, /different game/i);
  assert.equal(suggestPractice({}, []), null, "no activities means no suggestion");
});

/* ---------- Godot & GDScript activities (Learning 2.0) ---------- */

const GODOT_ITEMS = [
  ...ARCADE_GODOT.output, ...ARCADE_GODOT.bug, ...ARCADE_GODOT.term,
  ...ARCADE_GODOT.pop, ...ARCADE_GODOT.pairs, ...ARCADE_GODOT.spot,
  ...ARCADE_GODOT.cloze, ...ARCADE_GODOT.order,
];

// Correct answers and runnable examples must be Godot 4. `@export var` is valid;
// a bare `export var` or `onready var` is Godot 3 and must not appear.
const GODOT3_API = /\byield\b|\bKinematicBody2D\b|\bonready\s+var\b|(?<!@)\bexport\s+var\b/;

test("Godot topic is visible and every arcade mode has enough Godot questions for a full round", () => {
  const godot = ARCADE_TOPICS.find((topic) => topic.id === "godot");
  assert.ok(godot, "the Godot topic exists");
  assert.equal(godot.label, "Godot & GDScript");
  assert.equal(topicLabel("godot"), "Godot & GDScript");
  assert.ok(ARCADE_MODES.every((mode) => topicsFor(mode.id).some((topic) => topic.id === "godot")), "every game lists the Godot topic");
  const minimum = { output: 6, bug: 6, term: 6, pop: 8, match: 6, memory: 3, spot: 6, type: 6, order: 4 };
  for (const [modeId, count] of Object.entries(minimum)) {
    assert.ok(poolSize(modeId, "godot") >= count, `${modeId} has ${poolSize(modeId, "godot")} Godot items, needs ${count}`);
    assert.ok(poolFor(modeId, "godot").every((item) => item.topic === "godot"), `${modeId} Godot pool is filtered cleanly`);
  }
  assert.ok(poolFor("output", "all").some((item) => item.topic === "godot") && poolFor("output", "all").some((item) => item.topic !== "godot"), "all topics mix Python and Godot");
  assert.ok(poolFor("match", "godot").length === poolFor("memory", "godot").length, "match and memory share the pair deck");
});

test("Godot arcade questions cover all required skill categories", () => {
  const categories = (id) => GODOT_ITEMS.filter((item) => item.category === id).length;
  const coverage = {
    "Predict the output": ARCADE_GODOT.output.length,
    "Spot the bug": ARCADE_GODOT.spot.length + ARCADE_GODOT.bug.length,
    "Complete the function": ARCADE_GODOT.cloze.length,
    "Node identification": categories("node-identification"),
    "Scene-tree organisation": categories("scene-tree"),
    "Signal matching": categories("signal-matching"),
    "Physics concepts": categories("physics"),
    "Input challenges": categories("input"),
    "Debugging challenges": categories("debugging"),
    "GDScript challenges": categories("gdscript-challenges"),
  };
  for (const [name, count] of Object.entries(coverage)) {
    assert.ok(count >= 1, `${name} has Godot questions`);
  }
  assert.ok(GODOT_ITEMS.length >= 60, `at least 60 Godot questions/pairs (has ${GODOT_ITEMS.length})`);
  assert.ok(ARCADE_GODOT.output.length >= 6 && ARCADE_GODOT.spot.length >= 6 && ARCADE_GODOT.cloze.length >= 6 && ARCADE_GODOT.bug.length >= 6, "each main game has a full set");
  assert.ok(GODOT_ITEMS.every((item) => item.topic === "godot"), "every new item is tagged with the Godot topic");
  assert.ok(GODOT_ITEMS.every((item) => typeof item.category === "string" && item.category.length > 2), "every item names a skill category");
  assert.ok(GODOT_ITEMS.filter((item) => !item.term).every((item) => typeof item.why === "string" && item.why.length >= 30), "every question explains why");
  assert.ok(GODOT_ITEMS.filter((item) => item.term).every((item) => typeof item.def === "string" && item.def.length >= 20), "every pair explains its meaning");
});

test("Godot arcade answers are valid, unique and use Godot 4.5 GDScript", () => {
  const seen = new Set();
  for (const [group, list] of Object.entries(ARCADE_GODOT)) {
    for (const item of list) {
      const key = `${group}::${item.prompt || item.term}::${item.code || ""}`;
      assert.ok(!seen.has(key), `duplicate Godot item: ${key}`);
      seen.add(key);
      if (Array.isArray(item.options)) {
        assert.ok(item.options.length >= 3, `${item.prompt} has answer choices`);
        assert.equal(new Set(item.options).size, item.options.length, `${item.prompt} options are unique`);
        assert.ok(Number.isInteger(item.answer) && item.answer >= 0 && item.answer < item.options.length, `${item.prompt} answer index`);
        for (const option of item.options) assert.ok(typeof option === "string" && option.trim().length > 0, `${item.prompt} option text`);
      }
      if (group === "pairs") {
        assert.ok(item.term.length > 1 && item.def.length > 8, "pair has a term and a definition");
      }
      if (group === "spot") {
        assert.ok(Array.isArray(item.code) && item.code.length >= 2, `${item.prompt} shows numbered lines`);
        assert.ok(Number.isInteger(item.bugLine) && item.bugLine >= 1 && item.bugLine <= item.code.length, `${item.prompt} bug line is inside the code`);
        assert.ok(item.fix && item.fix.length > 8, `${item.prompt} gives a concrete fix`);
        assert.ok(!GODOT3_API.test(item.fix), `${item.prompt} fix uses Godot 4 API`);
      }
      if (group === "cloze") {
        assert.ok(item.code.includes("____"), `${item.prompt} has a blank`);
        assert.ok(typeof item.answer === "string" && !item.answer.includes(" ") && item.answer.length > 1, `${item.prompt} answer is one word`);
        assert.ok(!GODOT3_API.test(item.answer), `${item.prompt} answer uses Godot 4 API`);
      }
      if (group === "order") {
        assert.ok(Array.isArray(item.lines) && item.lines.length >= 3, `${item.prompt} has 3+ lines`);
        const trimmed = item.lines.map((line) => line.trim());
        assert.equal(new Set(trimmed).size, trimmed.length, `${item.prompt} lines are unique`);
        assert.ok(item.lines.every((line) => !GODOT3_API.test(line)), `${item.prompt} uses Godot 4 API`);
      }
      if (group === "output") {
        assert.ok(typeof item.code === "string" && item.code.length > 5, `${item.prompt} shows code`);
        assert.ok(!GODOT3_API.test(item.code), `${item.prompt} uses Godot 4 API`);
        assert.ok(!/\n {2,}/.test(item.code) && !/(^|\n) {2,}/.test(item.code), `${item.prompt} indents with tabs, not spaces`);
      }
      if (group === "bug" || group === "term" || group === "pop") {
        const correct = Array.isArray(item.options) ? item.options[item.answer] : "";
        assert.ok(!GODOT3_API.test(correct), `correct answer for "${item.prompt}" uses Godot 4 API`);
      }
      if (group === "cloze" && item.code.includes("\n")) {
        assert.ok(!/\n {2,}/.test(item.code), `${item.prompt} indents with tabs, not spaces`);
      }
    }
  }
  const pairTerms = ARCADE_GODOT.pairs.map((pair) => pair.term);
  const pairDefs = ARCADE_GODOT.pairs.map((pair) => pair.def);
  assert.equal(new Set(pairTerms).size, pairTerms.length, "pair terms are unique");
  assert.equal(new Set(pairDefs).size, pairDefs.length, "pair definitions are unique");
  assert.ok(ARCADE_GODOT.pairs.some((pair) => /emit/.test(pair.term) && /listener/.test(pair.def)), "signal matching includes emit");
  assert.ok(ARCADE_GODOT.spot.some((item) => /yield/.test(item.code[item.bugLine - 1])), "Godot 3 yield is shown as a bug to fix");
});

test("arcade search and records work with the Godot topic", () => {
  const godotHits = searchActivities(ARCADE_MODES, "godot").map((item) => item.id);
  assert.ok(godotHits.length >= 6 && godotHits.every((id) => ARCADE_MODE_BY_ID.has(id)), "Godot search returns real games");
  const gdscriptHits = searchActivities(ARCADE_MODES, "gdscript").map((item) => item.id);
  assert.ok(gdscriptHits.length >= 6 && gdscriptHits.every((id) => ARCADE_MODE_BY_ID.has(id)), "GDScript search returns real games");
  assert.ok(searchActivities(ARCADE_MODES, "signals").some((item) => ["match", "term", "bug"].includes(item.id)), "signal search finds signal activities");

  const records = normalizeRecords(recordAttempt({}, "output", 85, { topic: "godot" }));
  assert.equal(records.output.best, 85);
  assert.equal(records.output.topics.godot.plays, 1);
  const summary = progressSummary(records);
  assert.equal(summary.topics.find((topic) => topic.id === "godot").label, "Godot & GDScript");
  const suggestion = suggestPractice(records);
  assert.equal(suggestion.gameId, "output");
  assert.match(suggestion.reason, /85%/);
});
