import test from "node:test";
import assert from "node:assert/strict";
import {
  searchCatalog, browseCatalog, parseQuery, recommendNext, continueItem,
  catalogStats, levelOf, durationOf, editDistance, SUGGESTIONS,
} from "../js/learning/catalog.js";
import { ALL_LESSONS } from "../js/data/tracks.js";
import { projectsForLesson } from "../js/learning/projects-data.js";

test("exact lesson title finds that lesson first", () => {
  const data = searchCatalog("What programming actually means");
  assert.equal(data.total, 1);
  assert.equal(data.results[0].id, "L01");
  assert.match(data.results[0].reason, /Title/i);
});

test("partial title finds the matching lesson", () => {
  const data = searchCatalog("enumerate");
  assert.equal(data.total, 1);
  assert.equal(data.results[0].id, "L20");
  assert.equal(data.results[0].href, "#/lesson/L20");
  assert.equal(data.results[0].minutes, 10);
});

test("lesson code search opens exactly that lesson", () => {
  const data = searchCatalog("L20");
  assert.equal(data.total, 1);
  assert.equal(data.results[0].id, "L20");
  const godot = searchCatalog("G04");
  assert.equal(godot.total, 1);
  assert.equal(godot.results[0].id, "G04");
  assert.equal(godot.results[0].track, "godot");
});

test("misspelled query still finds the right concept with a close-match reason", () => {
  const data = searchCatalog("variabls");
  assert.ok(data.total >= 1 && data.total <= 12, `expected a short list, got ${data.total}`);
  const ids = data.results.slice(0, 3).map((item) => item.id);
  assert.ok(ids.includes("L05"), `expected L05 in top 3, got ${ids.join(",")}`);
  assert.match(data.results[0].reason, /Close match/i);
});

test("concept query 'how variables work' maps to Variables lessons", () => {
  const data = searchCatalog("how variables work");
  assert.ok(data.total > 0);
  assert.equal(data.results[0].reason, "Topic: Variables");
  assert.ok(data.results.some((item) => item.id === "L05"));
  assert.ok(data.results.every((item) => item.track === "python" || item.track === "godot"));
});

test("concept query 'godot movement' ranks movement lessons", () => {
  const data = searchCatalog("godot movement");
  assert.ok(data.total > 0 && data.total < 10);
  assert.equal(data.results[0].id, "G05");
  const ids = data.results.slice(0, 3).map((item) => item.id);
  assert.ok(ids.every((id) => id.startsWith("G")), `expected Godot lessons, got ${ids.join(",")}`);
});

test("subject search: godot returns only Godot lessons, python only Python lessons", () => {
  const godot = searchCatalog("godot");
  assert.equal(godot.total, 45);
  assert.ok(godot.results.every((item) => item.track === "godot"));
  const python = searchCatalog("python");
  assert.equal(python.total, 44);
  assert.ok(python.results.every((item) => item.track === "python"));
});

test("unknown topics return no results instead of pretend matches", () => {
  assert.equal(searchCatalog("learn html").total, 0);
  assert.equal(searchCatalog("fractions").total, 0);
  assert.equal(searchCatalog("zzzznotalesson").total, 0);
  const empty = searchCatalog("   ");
  assert.equal(empty.total, 0);
  assert.equal(empty.empty, true);
});

test("filters narrow honestly by subject, level and duration", () => {
  const beginnerGodot = searchCatalog("godot", { level: "beginner" });
  assert.equal(beginnerGodot.total, ALL_LESSONS.filter((lesson) => lesson.track === "godot" && lesson.m <= 2).length);
  assert.ok(beginnerGodot.results.every((item) => item.track === "godot" && item.difficulty.key === "beginner"));

  const shortPython = searchCatalog("functions", { subject: "python", duration: "short" });
  assert.ok(shortPython.total > 0);
  assert.ok(shortPython.results.every((item) => item.track === "python" && item.minutes <= 10));

  const advanced = browseCatalog({ subject: "godot", level: "advanced" });
  const advancedIds = ALL_LESSONS.filter((lesson) => lesson.track === "godot" && lesson.m >= 5).map((lesson) => lesson.id);
  assert.equal(advanced.total, advancedIds.length);
  assert.deepEqual(advanced.results.map((item) => item.id), advancedIds);

  const long = browseCatalog({ duration: "long" });
  assert.ok(long.results.every((item) => item.minutes >= 15));
  assert.equal(browseCatalog({}).total, ALL_LESSONS.length);
});

test("results are ranked, unique and carry the fields the UI shows", () => {
  const data = searchCatalog("loops");
  assert.ok(data.total > 0);
  const ids = data.results.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length, "no duplicate lessons");
  for (let i = 1; i < data.results.length; i += 1) {
    assert.ok(data.results[i - 1].score >= data.results[i].score, "sorted by score");
  }
  const first = data.results[0];
  for (const key of ["id", "title", "track", "trackLabel", "moduleTitle", "numberLabel", "blurb", "outcome", "minutes", "difficulty", "hasVideo", "href", "reason"]) {
    assert.ok(key in first, `result has ${key}`);
  }
  assert.ok(data.results.slice(0, 4).every((item) => /loop/i.test(item.title)), "loop-titled lessons rank first");
});

test("a title match outranks a passing mention in the description", () => {
  const parse = parseQuery("variables");
  assert.equal(parse.concept, "Variables");
  const data = searchCatalog("variables");
  const top = data.results[0];
  assert.match(top.title, /variables/i);
  assert.equal(top.reason, "Topic: Variables");
});

test("query parsing strips filler words and keeps the subject", () => {
  const parsed = parseQuery("learn python loops for beginners");
  assert.ok(parsed.groups.length >= 2);
  assert.ok(parsed.tokens.includes("python"));
  assert.equal(parsed.groups.filter((group) => group.kind === "concept").length, 1);
});

test("edit distance is bounded and correct", () => {
  assert.equal(editDistance("loop", "loops", 1), 1);
  assert.equal(editDistance("loop", "loops", 0), 1);
  assert.equal(editDistance("abc", "xyz", 1), 2);
});

test("level and duration helpers follow the real course order", () => {
  const byId = new Map(ALL_LESSONS.map((lesson) => [lesson.id, lesson]));
  assert.equal(levelOf(byId.get("L01")).key, "beginner");
  assert.equal(levelOf(byId.get("L20")).key, "intermediate");
  assert.equal(levelOf(byId.get("L44")).key, "advanced");
  assert.equal(levelOf(byId.get("G01")).key, "beginner");
  assert.equal(levelOf(byId.get("G05")).key, "intermediate");
  assert.equal(levelOf(byId.get("G11")).key, "advanced");
  assert.equal(levelOf(byId.get("G15")).key, "advanced");
  assert.equal(durationOf({ minutes: 10 }), "short");
  assert.equal(durationOf({ minutes: 12 }), "medium");
  assert.equal(durationOf({ minutes: 18 }), "long");
});

test("recommendNext continues an opened lesson and explains why", () => {
  const rec = recommendNext({ completed: {}, lastLesson: "L03" });
  assert.equal(rec.kind, "continue");
  assert.equal(rec.lessonId, "L03");
  assert.match(rec.reason, /have not marked it complete/i);
  assert.equal(rec.href, "#/lesson/L03");
});

test("recommendNext moves to the next lesson after a completed one", () => {
  const rec = recommendNext({ completed: { L01: true }, lastLesson: "L01" });
  assert.equal(rec.kind, "next");
  assert.equal(rec.lessonId, "L02");
  assert.match(rec.reason, /You completed “What programming actually means”/);
  assert.match(rec.reason, /next step/i);
});

test("recommendNext starts from L01 for a fresh learner", () => {
  const rec = recommendNext({});
  assert.equal(rec.kind, "start");
  assert.equal(rec.lessonId, "L01");
  assert.match(rec.reason, /Start with/);
  const fresh = recommendNext(null);
  assert.equal(fresh.lessonId, "L01");
});

test("recommendNext skips completed lessons and never invents progress", () => {
  const completed = { L01: true, L02: true, L03: true };
  const rec = recommendNext({ completed, lastLesson: "L03" });
  assert.equal(rec.lessonId, "L04");
  assert.match(rec.reason, /You completed/);
  const all = Object.fromEntries(ALL_LESSONS.map((lesson) => [lesson.id, true]));
  const review = recommendNext({ completed: all, lastLesson: "G15" });
  assert.equal(review.kind, "review");
  assert.equal(review.lessonId, null);
  assert.equal(review.href, "#/revision");
});

test("continueItem carries the lesson, first objective and progress state", () => {
  const item = continueItem({ completed: { L01: true }, lastLesson: "L02" });
  assert.equal(item.lessonId, "L02");
  assert.equal(item.lesson.id, "L02");
  assert.equal(item.isContinue, true);
  assert.equal(item.lastLesson.id, "L02");
  assert.ok(item.nextObjective.length > 10);
  assert.ok(item.item.moduleTitle.length > 2);
});

test("catalog stats match the real lesson data and every suggestion finds something", () => {
  const stats = catalogStats();
  assert.equal(stats.total, 89);
  assert.equal(stats.python, 44);
  assert.equal(stats.godot, 45);
  for (const topic of SUGGESTIONS) {
    assert.ok(searchCatalog(topic).total > 0, `suggestion "${topic}" must find real lessons`);
  }
});

test("has-video and has-project filters use real lesson data", () => {
  const all = browseCatalog({});
  assert.equal(all.total, ALL_LESSONS.length);
  const withVideo = all.results.filter((r) => r.hasVideo).length;
  assert.ok(withVideo > 0);
  const video = browseCatalog({ video: true });
  assert.equal(video.total, withVideo);
  assert.ok(video.results.every((r) => r.hasVideo === true));
  assert.equal(browseCatalog({ video: false }).total, ALL_LESSONS.length);

  const project = browseCatalog({ project: true });
  assert.ok(project.total > 0 && project.total < ALL_LESSONS.length);
  assert.ok(project.results.every((r) => r.hasProject === true && projectsForLesson(r.id).length > 0));
  assert.equal(browseCatalog({ project: false }).total, ALL_LESSONS.length);

  const search = searchCatalog("variables", { video: true });
  assert.ok(search.results.length > 0 && search.results.every((r) => r.hasVideo === true));
  const combo = searchCatalog("functions", { subject: "python", project: true });
  assert.ok(combo.results.every((r) => r.hasProject && r.track === "python"));
  const slim = browseCatalog({ project: true, level: "advanced", duration: "short" });
  assert.ok(slim.results.every((r) => r.hasProject && r.difficulty.key === "advanced" && r.duration === "short"));
  // Filters are combinable with an empty query without losing the project/video meaning.
  const paged = browseCatalog({ subject: "python", project: true });
  assert.ok(paged.total > 0 && paged.results.every((r) => r.track === "python" && r.hasProject));
});
