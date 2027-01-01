// Regression checks for the Godot Learning 2.0 rebuild: 45 lessons in six
// stages, authored extras, verified video metadata, docs, projects, skills,
// revision, Arcade and search. These checks use only the real data modules.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { GODOT_LESSONS, GODOT_LESSON_BY_ID, GODOT_MODULES, GODOT_CURRICULUM, GODOT_VERSION } from "../js/data/godot.js";
import { GODOT_LESSONS_NEW } from "../js/data/godot-lessons-new.js";
import { validateGodotLesson } from "../js/data/godot-lesson-kit.js";
import { videosForLesson } from "../js/data/lesson-videos.js";
import { docsForLesson } from "../js/data/lesson-docs.js";
import { guideFor } from "../js/data/lesson-guides.js";
import { diagramFor } from "../js/diagrams.js";
import { PROJECTS, projectsForLesson } from "../js/learning/projects-data.js";
import { SKILL_MAP, MASTERY_STATUSES, SKILL_GROUPS } from "../js/learning/skills.js";
import { GODOT_REVISION_PROJECTS, buildRevisionItems } from "../js/revision.js";
import { ARCADE_GODOT } from "../js/data/arcade.js";
import { searchCatalog, catalogStats, browseCatalog } from "../js/learning/catalog.js";
import { validateGdscript } from "../js/learning/gdscript-static.js";

const NEW_IDS = GODOT_LESSONS_NEW.map((lesson) => lesson.id);
const ALL_IDS = GODOT_LESSONS.map((lesson) => lesson.id);
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Godot track has 45 unique lessons in six ordered stages", () => {
  assert.equal(GODOT_VERSION, "4.5");
  assert.equal(GODOT_MODULES.length, 6);
  assert.equal(GODOT_LESSONS.length, 45);
  assert.equal(GODOT_LESSONS_NEW.length, 30);
  assert.equal(new Set(ALL_IDS).size, 45);
  assert.deepEqual(GODOT_LESSONS.map((lesson) => lesson.number), Array.from({ length: 45 }, (_, i) => i + 1));
  const expectedStages = [
    "Godot Foundations",
    "GDScript Foundations",
    "Game Behaviour",
    "Building Game Systems",
    "Practical Game Development",
    "Independent Game Creation",
  ];
  assert.deepEqual(GODOT_MODULES.map((module) => module.title), expectedStages);
  const expectedSizes = [6, 12, 7, 16, 3, 1];
  assert.deepEqual(GODOT_MODULES.map((module) => GODOT_LESSONS.filter((lesson) => lesson.m === module.id).length), expectedSizes);
  assert.equal(GODOT_CURRICULUM.length, 6);
  const ordered = GODOT_CURRICULUM.flatMap((stage) => stage.ids);
  assert.deepEqual(ordered, ALL_IDS, "curriculum order is the lesson order");
  assert.deepEqual(GODOT_CURRICULUM.map((stage) => stage.ids.length), expectedSizes);
  for (const lesson of GODOT_LESSONS) {
    assert.equal(lesson.track, "godot");
    assert.ok(lesson.id.startsWith("G"), lesson.id);
    assert.equal(GODOT_LESSON_BY_ID.get(lesson.id), lesson);
    for (const prerequisite of lesson.prerequisites || []) {
      assert.ok(GODOT_LESSON_BY_ID.has(prerequisite), `${lesson.id} prerequisite ${prerequisite} exists`);
    }
  }
  for (const id of ["G01", "G02", "G03", "G04", "G05", "G06", "G07", "G08", "G09", "G10", "G11", "G12", "G13", "G14", "G15"]) {
    assert.ok(GODOT_LESSON_BY_ID.has(id), `preserved id ${id}`);
  }
});

test("all 30 new lessons pass the lesson kit and teach Godot 4.5 GDScript", () => {
  const godot3Code = /KinematicBody2D|OS\.window_size|yield\s*\(|(?<!@)export\s+var|(?<!@)onready\s+var|instance\s*\(/;
  const oldTags = [];
  for (const lesson of GODOT_LESSONS_NEW) {
    assert.deepEqual(validateGodotLesson(lesson), [], `${lesson.id} passes the kit`);
    assert.ok(lesson.body.length >= 14 && lesson.body.length <= 24, `${lesson.id} body`);
    assert.ok(lesson.body.filter((block) => block.t === "h" && /^Step \d+/.test(block.text || "")).length >= 3, `${lesson.id} guided steps`);
    assert.ok(lesson.body.some((block) => block.t === "callout" && /warn/i.test(block.kind || block.style || "")), `${lesson.id} common-mistake warning`);
    const code = [
      ...lesson.body.filter((block) => block.t === "code").map((block) => block.code || block.text || ""),
      lesson.practice.code || "",
    ].join("\n");
    assert.match(code, /extends\s+\w+/, `${lesson.id} code extends a Godot node`);
    if (godot3Code.test(code)) oldTags.push(lesson.id);
    assert.ok(lesson.practice.steps.length >= 3, `${lesson.id} practice steps`);
    assert.ok(lesson.practice.checks.length >= 1, `${lesson.id} practice checks`);
    assert.ok(lesson.practice.fileName && lesson.practice.hints.length >= 1, `${lesson.id} practice support`);
    assert.ok(lesson.outcome.startsWith("You can "), `${lesson.id} outcome`);
    assert.ok(lesson.revisionObjectives.length >= 2, `${lesson.id} revision objectives`);
    assert.ok(guideFor(lesson.id), `${lesson.id} guide`);
    assert.ok(diagramFor(lesson.id), `${lesson.id} diagram`);
  }
  assert.deepEqual(oldTags, [], "no Godot 3 API is shown as working code");
});

test("new lessons include independent GDScript exercises of varied types", () => {
  const required = ["predict", "complete", "debug", "modify", "explain", "create"];
  const godot3Code = /KinematicBody2D|OS\.window_size|\byield\s*\(|(?<!@)\bexport\s+var\b|(?<!@)\bonready\s+var\b|\binstance\s*\(/;
  let total = 0;
  for (const lesson of GODOT_LESSONS_NEW) {
    const exercises = lesson.exercises || [];
    assert.ok(exercises.length >= 6, `${lesson.id} has at least 6 independent exercises`);
    const types = new Set(exercises.map((exercise) => exercise.type));
    for (const type of required) assert.ok(types.has(type), `${lesson.id} has a ${type} exercise`);
    const create = exercises.filter((exercise) => exercise.type === "create");
    assert.equal(create.length, 1, `${lesson.id} has one write-code exercise`);
    assert.ok(create[0].prompt.length >= 30, `${lesson.id} create prompt is a real task`);
    assert.ok(create[0].why.length >= 20, `${lesson.id} create explanation`);
    assert.ok(create[0].sample && create[0].sample.length >= 20, `${lesson.id} create sample answer`);
    assert.deepEqual(create[0].options, [], `${lesson.id} create exercise is open-ended`);
    assert.equal(create[0].answer, -1, `${lesson.id} create exercise has no choice answer`);
    assert.ok(!godot3Code.test(create[0].sample), `${lesson.id} create sample uses Godot 4 GDScript`);
    for (const exercise of exercises) {
      assert.ok(exercise.prompt && exercise.prompt.length >= 10, `${lesson.id} exercise prompt`);
      assert.ok(exercise.why && exercise.why.length >= 15, `${lesson.id} exercise explanation`);
      assert.ok(Array.isArray(exercise.options), `${lesson.id} exercise has an options array`);
      if (exercise.type === "create") continue;
      if (exercise.options.length) {
        assert.equal(exercise.options.length, 3, `${lesson.id} choice exercise has three options`);
        assert.ok(Number.isInteger(exercise.answer) && exercise.answer >= 0 && exercise.answer < 3, `${lesson.id} answer index`);
      }
      total += 1;
    }
    total += create.length;
  }
  assert.equal(total, 190, "160 base exercises plus 30 write-code exercises");
  assert.equal(GODOT_LESSONS_NEW.filter((lesson) => lesson.id <= "G25").every((lesson) => lesson.exercises.length === 7), true);
  assert.equal(GODOT_LESSONS_NEW.filter((lesson) => lesson.id >= "G26").every((lesson) => lesson.exercises.length === 6), true);
});

test("every Godot lesson has verified video metadata, one primary video and honest marks", () => {
  const seen = new Map();
  let chaptered = 0;
  let picks = 0;
  for (const id of ALL_IDS) {
    const videos = videosForLesson(id);
    assert.ok(videos.length >= 1 && videos.length <= 3, `${id} has 1-3 videos`);
    assert.equal(new Set(videos.map((video) => video.id)).size, videos.length, `${id} has no duplicated pick`);
    for (const video of videos) {
      picks += 1;
      assert.match(video.id, /^[A-Za-z0-9_-]{11}$/, `${id} video id`);
      assert.ok(video.title && video.title.length > 4, `${id} video title`);
      assert.ok(video.channel && video.channel.length > 1, `${id} video channel`);
      assert.match(video.duration, /^\d+:\d{2}$/, `${id} video duration`);
      assert.equal(video.url, `https://www.youtube.com/watch?v=${video.id}`);
      assert.equal(video.embed, `https://www.youtube-nocookie.com/embed/${video.id}`);
      assert.equal(video.thumb, `https://i.ytimg.com/vi/${video.id}/hqdefault.jpg`);
      assert.notEqual(video.verified, false, `${id} video is not marked failed`);
      if (NEW_IDS.includes(id)) {
        assert.equal(video.verified, true, `${id} new pick is verified from a real check`);
        assert.ok(String(video.matchWhy || "").length >= 20, `${id} says why the video matches`);
      }
      if (video.chaptersVerified === true) {
        chaptered += 1;
        assert.ok(Number.isFinite(video.start) && video.start > 0, `${id} chapter timestamp is a positive second`);
        assert.ok(!video.lengthSeconds || video.start < video.lengthSeconds, `${id} chapter starts inside the video`);
      }
      if (seen.has(video.id)) {
        const ok = video.chaptersVerified === true || video.id === "Rg2E_LE9Oe8";
        assert.ok(ok, `${id} reuses ${video.id} from ${seen.get(video.id)} only with a verified chapter`);
      }
      seen.set(video.id, id);
    }
  }
  assert.equal(picks, 71);
  assert.ok(chaptered >= 15, `verified chapter picks are recorded (got ${chaptered})`);
  assert.equal(new Set(ALL_IDS.filter((id) => videosForLesson(id).length >= 1)).size, 45);
  const newPickCounts = NEW_IDS.map((id) => videosForLesson(id).length);
  assert.equal(newPickCounts.reduce((sum, count) => sum + count, 0), 40, "40 picks for G16-G45");
  assert.equal(newPickCounts.filter((count) => count === 2).length, 10, "10 new lessons have an alternate pick");
  assert.equal(newPickCounts.filter((count) => count === 1).length, 20, "20 new lessons have one pick");
  const g04 = videosForLesson("G04");
  assert.equal(g04.length, 3, "G04 keeps its replacement primary and two alternates");
  assert.equal(g04[0].id, "e1zJS31tr88");
  assert.equal(g04[0].start, 518);
  assert.equal(g04[0].chaptersVerified, true);
  assert.equal(g04[0].verified, true);
  assert.deepEqual(g04.slice(1).map((video) => video.id), ["I2ayPe3Y4D4", "_oquCodoVl8"]);
});

test("lessons link to official Godot documentation and the audit files exist", () => {
  for (const id of ALL_IDS) {
    const docs = docsForLesson(id);
    assert.ok(docs.length >= 1, `${id} has docs`);
    for (const doc of docs) {
      assert.ok(doc.title && doc.note, `${id} doc metadata`);
      assert.match(doc.url, /^https:\/\/(docs\.godotengine\.org\/en\/stable\/|godotengine\.org\/)/, `${id} official doc host: ${doc.url}`);
      assert.ok(!/\/en\/(?:3|4\.[0-4])\./.test(doc.url), `${id} doc targets the stable Godot docs`);
    }
  }
  for (const lesson of GODOT_LESSONS_NEW) {
    assert.ok(docsForLesson(lesson.id).every((doc) => doc.url.startsWith("https://docs.godotengine.org/en/stable/")), `${lesson.id} uses stable docs`);
  }
  for (const file of ["docs/GODOT_REFERENCES.md", "docs/GODOT_VIDEO_AUDIT.md", "docs/AI_PERFORMANCE_REPORT.md", "docs/GODOT_CURRICULUM.md"]) {
    assert.ok(existsSync(new URL(`../${file}`, import.meta.url)), `${file} exists`);
    assert.ok(read(file).length > 400, `${file} has real content`);
  }
  for (const file of ["docs/GODOT_REFERENCES.md", "docs/GODOT_VIDEO_AUDIT.md"]) {
    const doc = read(file);
    assert.match(doc, /71/, `${file} records 71 total lesson picks`);
    assert.match(doc, /40/, `${file} records 40 new picks`);
    assert.match(doc, /10 lessons have 2 picks/, `${file} records 10 two-pick lessons`);
    assert.doesNotMatch(doc, /42 verified|12 lessons have 2 picks|42 picks/, `${file} has no stale video counts`);
    assert.match(doc, /e1zJS31tr88|Brackeys/, `${file} documents the G04 replacement`);
  }
});

test("Godot concept diagrams match the new lesson topics", () => {
  const expected = {
    G03: "gd-script", G08: "gd-signal", G10: "gd-timer", G12: "gd-save", G13: "gd-feedback",
    G16: "gd-project", G22: "gd-output", G31: "gd-vectors", G32: "gd-input", G33: "gd-instancing",
    G34: "gd-random", G35: "gd-animation", G36: "gd-sprite", G37: "gd-camera", G38: "gd-ui",
    G39: "gd-signal", G43: "gd-transition", G44: "gd-resource", G45: "gd-debug",
  };
  for (const lesson of GODOT_LESSONS_NEW) {
    const diagram = diagramFor(lesson.id);
    assert.ok(diagram, `${lesson.id} has a concept diagram`);
    assert.ok(diagram.title && diagram.title.length > 6, `${lesson.id} diagram title`);
    assert.ok(diagram.caption && diagram.caption.length > 20, `${lesson.id} diagram caption`);
    assert.ok(diagram.html.startsWith("<div") && diagram.html.endsWith("</div>"), `${lesson.id} diagram wrapper`);
    assert.ok(diagram.html.includes("dgm-card"), `${lesson.id} diagram uses a card`);
    assert.ok(diagram.html.includes("dgm-label") || diagram.html.includes("dgm-code"), `${lesson.id} diagram has a label or code`);
  }
  for (const [id, key] of Object.entries(expected)) {
    assert.equal(diagramFor(id).id, key, `${id} uses ${key}`);
  }
  assert.notEqual(diagramFor("G44").id, "memory", "G44 Resources is not shown as variable labels");
  assert.notEqual(diagramFor("G36").id, "godot-editor", "G36 Sprite2D is not shown as editor areas");
  assert.notEqual(diagramFor("G38").id, "godot-editor", "G38 UI is not shown as editor areas");
  assert.notEqual(diagramFor("G43").id, "states", "G43 scene transitions is not shown as a state machine");
  assert.notEqual(diagramFor("G34").id, "game-loop", "G34 random spawning is not shown as the game loop");
});

test("ten Godot projects form a ladder, cover all lessons and ship real files", () => {
  const projects = PROJECTS.filter((project) => project.subject === "Godot");
  assert.equal(projects.length, 10);
  const byLadder = [...projects].sort((a, b) => a.ladder - b.ladder);
  assert.deepEqual(byLadder.map((project) => project.ladder), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(byLadder.map((project) => project.id), [
    "g-first-scene", "g-hello-script", "g-player-stats", "g-click-counter", "g-player",
    "g-coins", "g-enemy", "g-mini-arcade", "g-complete-game", "g-independent",
  ]);
  const covered = new Set();
  for (const project of byLadder) {
    assert.ok(project.lessonIds.length >= 1, `${project.id} links lessons`);
    for (const lessonId of project.lessonIds) {
      assert.ok(GODOT_LESSON_BY_ID.has(lessonId), `${project.id} lesson ${lessonId}`);
      covered.add(lessonId);
    }
    assert.ok(project.milestones.length >= 3, `${project.id} milestones`);
    assert.equal(project.stages.length, 5, `${project.id} workspace stages`);
    assert.ok(project.learnerFile, `${project.id} learner file`);
    const paths = project.files.map((file) => file.path);
    assert.equal(new Set(paths).size, paths.length, `${project.id} unique files`);
    assert.ok(paths.includes(project.learnerFile), `${project.id} contains the learner file`);
    for (const file of project.files) {
      assert.ok(typeof file.content === "string" && file.content.trim().length > 20, `${project.id}/${file.path} has real content`);
    }
    const projectFile = project.files.find((file) => file.path === "project.godot");
    assert.ok(projectFile, `${project.id} has project.godot`);
    assert.match(projectFile.content, /config_version=5/, `${project.id} Godot 4 project file`);
    assert.match(projectFile.content, /\[application\]/, `${project.id} project name section`);
    for (const file of project.files.filter((entry) => entry.path.endsWith(".gd"))) {
      assert.match(file.content, /extends\s+\w+/, `${project.id}/${file.path} is a real script`);
    }
    for (const file of project.files.filter((entry) => entry.path.endsWith(".tscn"))) {
      assert.match(file.content, /^\[gd_scene\b/, `${project.id}/${file.path} is a real scene`);
    }
    if (project.id === "g-player") {
      assert.equal((project.staticChecks || []).length, 0, "g-player stays a checklist-only guided project");
    } else {
      assert.ok(project.staticChecks.length >= 3, `${project.id} has static checks`);
      const result = validateGdscript(project.exampleCode, project.staticChecks);
      assert.ok(result.passed.length === project.staticChecks.length, `${project.id} example code passes its static checks`);
    }
  }
  assert.equal(covered.size, 45, "all 45 lessons connect to a project");
  for (const id of ALL_IDS) {
    assert.ok(projectsForLesson(id).some((project) => project.subject === "Godot"), `${id} has a Godot project`);
  }
});

test("skills, revision and Arcade cover the new Godot curriculum", () => {
  const skills = SKILL_MAP.filter((skill) => skill.track === "godot");
  assert.equal(skills.length, 23);
  assert.equal(new Set(skills.map((skill) => skill.group)).size, 5);
  const godotGroups = SKILL_GROUPS.filter((group) => group.track === "godot").map((group) => group.group);
  assert.deepEqual(godotGroups, ["GDScript Fundamentals", "Godot Foundations", "Gameplay Development", "Building Game Systems", "Independent Project Work"]);
  assert.deepEqual(MASTERY_STATUSES, ["Not started", "Learning", "Practising", "Demonstrated", "Needs revision"]);
  const skillLessons = new Set(skills.flatMap((skill) => skill.lessons));
  assert.equal(skillLessons.size, 45, "skills cover every lesson");
  for (const lessonId of skillLessons) assert.ok(GODOT_LESSON_BY_ID.has(lessonId), `skill lesson ${lessonId} exists`);

  assert.equal(GODOT_REVISION_PROJECTS.length, 7);
  for (const project of GODOT_REVISION_PROJECTS) {
    assert.ok(project.steps.length >= 3, `${project.id} steps`);
    for (const lessonId of project.requires || []) assert.ok(GODOT_LESSON_BY_ID.has(lessonId), `${project.id} requires ${lessonId}`);
  }
  for (const lesson of GODOT_LESSONS_NEW) {
    const items = buildRevisionItems(lesson);
    assert.ok(items.length >= 2, `${lesson.id} creates revision items`);
    for (const item of items) {
      assert.ok(item.prompt && item.type, `${lesson.id} revision item shape`);
      assert.ok(!item.prompt.includes("undefined"), `${lesson.id} revision prompt is grounded`);
    }
  }

  const arcade = Object.values(ARCADE_GODOT).flat();
  assert.equal(arcade.length, 68, "68 Godot Arcade items");
  assert.equal(ARCADE_GODOT.pairs.length, 12);
  assert.ok(arcade.every((item) => item.topic === "godot"), "all items belong to the Godot topic");
  for (const key of ["output", "bug", "term", "pop", "pairs", "spot", "cloze", "order"]) {
    assert.ok(ARCADE_GODOT[key].length >= 6, `Arcade ${key} bank has Godot items`);
  }
  for (const item of [...ARCADE_GODOT.output, ...ARCADE_GODOT.bug, ...ARCADE_GODOT.term]) {
    assert.ok(item.prompt && Array.isArray(item.options) && item.options.length >= 3 && item.options.length <= 4, "choice item shape");
    assert.ok(Number.isInteger(item.answer) && item.answer >= 0 && item.answer < item.options.length, "choice answer index");
  }
});

test("Godot learning search and catalog include the rebuilt track", () => {
  const stats = catalogStats();
  assert.equal(stats.total, 89);
  assert.equal(stats.python, 44);
  assert.equal(stats.godot, 45);
  assert.equal(searchCatalog("python").total, 44, "bare python query stays on the Python track");
  assert.equal(searchCatalog("godot").total, 45, "bare godot query stays on the Godot track");
  for (const query of ["CharacterBody2D", "signal", "Camera2D", "GDScript variables", "fix parser error", "platformer", "Create a menu"]) {
    const result = searchCatalog(query);
    assert.ok(result.total > 0, `search finds "${query}"`);
    assert.ok(result.results.some((item) => item.track === "godot"), `search "${query}" returns a Godot lesson`);
    assert.equal(new Set(result.results.map((item) => item.id)).size, result.results.length, `search "${query}" has no overlapping ids`);
  }
  assert.equal(searchCatalog("G32").results[0].id, "G32", "lesson id search jumps straight to the lesson");
  for (const query of ["CharacterBody2D", "Camera2D", "fix parser error"]) {
    const result = searchCatalog(query);
    assert.ok(result.results[0].track === "godot", `"${query}" ranks Godot first`);
  }
  const withVideos = browseCatalog({ subject: "godot", video: true });
  assert.equal(withVideos.total, 45, "every Godot lesson reports a video");
  const withProjects = browseCatalog({ subject: "godot", project: true });
  assert.equal(withProjects.total, 45, "every Godot lesson connects to a project");
});

test("docs record the Godot curriculum plan and honest limits", () => {
  const doc = read("docs/GODOT_CURRICULUM.md");
  for (const heading of ["Curriculum", "Video", "Projects", "AI tutor", "Revision", "Arcade", "Testing", "Remaining"]) {
    assert.ok(doc.includes(heading), `GODOT_CURRICULUM.md has a ${heading} section`);
  }
  assert.match(doc, /45 lessons/);
  assert.match(doc, /Godot 4\.5/);
});
