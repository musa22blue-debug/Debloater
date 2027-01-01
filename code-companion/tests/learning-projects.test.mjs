import test from "node:test";
import assert from "node:assert/strict";
import {
  PROJECTS, PROJECT_BY_ID, projectById, normalizeOutput, stdinFor, checkOutput,
  testsPassed, milestoneDone, isProjectComplete, projectProgress, statusLabel,
  projectsForLesson, hasCheckEvidence, invalidateChecks, completionIsCurrent,
  staticChecksFor, staticChecksPassed, checkIdsFor,
} from "../js/learning/projects-data.js";
import { ALL_LESSONS } from "../js/data/tracks.js";
import { validateGdscript, gdscriptProblems, checkGodotFiles, ENGINE_NOTICE } from "../js/learning/gdscript-static.js";
import { buildProjectZip, crc32, projectZipName } from "../js/learning/project-pack.js";

test("projects have unique ids, required fields and five stages", () => {
  const ids = PROJECTS.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, "project ids must be unique");
  assert.ok(PROJECTS.length >= 6, "at least six projects");
  for (const p of PROJECTS) {
    for (const field of ["id", "title", "subject", "level", "summary", "why"]) {
      assert.ok(typeof p[field] === "string" && p[field].length > 2, `${p.id} has ${field}`);
    }
    assert.ok(Number.isFinite(p.minutes) && p.minutes > 0, `${p.id} has minutes`);
    assert.ok(Array.isArray(p.skills) && p.skills.length >= 2, `${p.id} lists skills`);
    assert.ok(Array.isArray(p.prerequisites) && p.prerequisites.length >= 1, `${p.id} lists prerequisites`);
    assert.ok(Array.isArray(p.youWillBuild) && p.youWillBuild.length >= 2, `${p.id} lists outcomes`);
    assert.ok(Array.isArray(p.hints) && p.hints.length >= 2, `${p.id} has hints`);
    assert.ok(typeof p.starterCode === "string" && p.starterCode.trim(), `${p.id} has starter code`);
    assert.ok(typeof p.exampleCode === "string" && p.exampleCode.trim(), `${p.id} has example code`);
    assert.ok(Array.isArray(p.stages) && p.stages.length === 5, `${p.id} has five stages`);
    assert.deepEqual(p.stages.map((s) => s.kind), ["observe", "guided", "complete", "independent", "extension"], `${p.id} stage order`);
    for (const s of p.stages) {
      assert.ok(s.title && s.summary && Array.isArray(s.steps) && s.steps.length >= 2, `${p.id} stage ${s.id} is complete`);
    }
    assert.ok(Array.isArray(p.milestones) && p.milestones.length >= 2, `${p.id} has milestones`);
    const mIds = p.milestones.map((m) => m.id);
    assert.equal(new Set(mIds).size, mIds.length, `${p.id} milestone ids are unique`);
  }
});

test("runnable Python projects have real test cases and a non-complete starter", () => {
  const runnable = PROJECTS.filter((p) => p.runnable);
  assert.ok(runnable.length >= 5, "at least five runnable Python projects");
  for (const p of runnable) {
    assert.equal(p.kind, "python");
    assert.ok(Array.isArray(p.tests) && p.tests.length >= 2, `${p.id} has at least two tests`);
    const tIds = p.tests.map((t) => t.id);
    assert.equal(new Set(tIds).size, tIds.length, `${p.id} test ids are unique`);
    for (const t of p.tests) {
      assert.ok(t.label && t.inputs && Array.isArray(t.inputs), `${p.id}/${t.id} has inputs`);
      assert.ok(t.expect && ["exact", "contains", "regex"].includes(t.expect.mode), `${p.id}/${t.id} has a valid expectation`);
      assert.ok(String(t.expect.value).length > 0, `${p.id}/${t.id} expectation is not empty`);
      if (t.expect.mode === "regex") assert.doesNotThrow(() => new RegExp(t.expect.value, t.expect.flags || "i"));
    }
    assert.ok(/TODO/.test(p.starterCode), `${p.id} starter has a TODO to complete`);
    assert.notEqual(normalizeOutput(p.starterCode), normalizeOutput(p.exampleCode), `${p.id} starter differs from the example`);
    const referenced = p.milestones.flatMap((m) => m.tests || []);
    for (const id of referenced) assert.ok(tIds.includes(id), `${p.id} milestone references real test ${id}`);
  }
});

test("Godot guided project is honest about not running in the workspace", () => {
  const godot = PROJECTS.filter((p) => p.kind === "godot");
  assert.ok(godot.length >= 1);
  for (const p of godot) {
    assert.equal(p.runnable, false);
    assert.deepEqual(p.tests, []);
    assert.ok(/cannot run inside this workspace/i.test(p.howToTest), "explains the limit");
    assert.ok(p.milestones.every((m) => !m.tests), "Godot milestones are self-checks");
    assert.ok(/F6/.test(p.howToTest), "tells the learner how to test it on their PC");
  }
});

test("normalizeOutput and checkOutput behave honestly", () => {
  assert.equal(normalizeOutput("a  \r\nb\t\n\n"), "a\nb");
  assert.equal(normalizeOutput(null), "");
  assert.equal(checkOutput("Total: 5.50\n", { mode: "exact", value: "Total: 5.50" }), true);
  assert.equal(checkOutput("Total: 5.5", { mode: "exact", value: "Total: 5.50" }), false);
  assert.equal(checkOutput("Total: 5.50", { mode: "contains", value: "total: 5.5" }), true);
  assert.equal(checkOutput("the: 3", { mode: "regex", value: "the:\\s*3(?!\\d)" }), true);
  assert.equal(checkOutput("the: 30", { mode: "regex", value: "the:\\s*3(?!\\d)" }), false);
  assert.equal(checkOutput("anything", { mode: "regex", value: "([" }), false, "invalid regex fails closed");
  assert.equal(checkOutput("anything", null), false);
  assert.equal(stdinFor(["a", "b"]), "a\nb\n");
  assert.equal(stdinFor([]), "");
});

test("completion needs every test passing and every milestone done", () => {
  const project = projectById("p-about");
  assert.ok(project);
  const autoM = project.milestones.filter((m) => m.tests);
  const manualM = project.milestones.filter((m) => !m.tests);
  assert.ok(autoM.length >= 1 && manualM.length >= 1);
  const allTests = Object.fromEntries(project.tests.map((t) => [t.id, true]));
  const milestones = Object.fromEntries(manualM.map((m) => [m.id, true]));
  const record = { milestones };

  assert.equal(isProjectComplete(project, { milestones: {} }, {}), false);
  assert.equal(isProjectComplete(project, { milestones: {} }, allTests), false, "manual milestone still needed");
  const partial = { ...allTests, [project.tests[0].id]: false };
  assert.equal(isProjectComplete(project, record, partial), false, "one failing test blocks completion");
  assert.equal(isProjectComplete(project, record, allTests), true);
  assert.equal(testsPassed(project, partial), false);
  assert.equal(testsPassed(project, allTests), true);
  assert.equal(milestoneDone(project, autoM[0], record, partial), false);
  assert.equal(milestoneDone(project, autoM[0], record, allTests), true);
  assert.equal(milestoneDone(project, manualM[0], record, {}), true);
});

test("progress is computed from real evidence and has cautious labels", () => {
  const project = projectById("p-calc");
  const manualM = project.milestones.find((m) => !m.tests);
  const empty = projectProgress(project, {});
  assert.equal(empty.pct, 0);
  assert.equal(empty.started, false);
  assert.equal(statusLabel(empty), "Not started");

  const halfTests = Object.fromEntries(project.tests.map((t, i) => [t.id, i < 3]));
  const half = projectProgress(project, {}, halfTests);
  assert.ok(half.pct > 0 && half.pct < 100);
  assert.equal(half.testsPassed, 3);
  assert.equal(half.completed, false);
  assert.equal(statusLabel({ ...half, started: true }), "In progress");

  const all = Object.fromEntries(project.tests.map((t) => [t.id, true]));
  const withManual = { milestones: { [manualM.id]: true }, tests: all };
  const done = projectProgress(project, withManual);
  assert.equal(done.pct, 100);
  assert.equal(done.completed, true);
  assert.equal(statusLabel(done), "Completed");
});

test("Godot completion uses checklist milestones only", () => {
  const godot = projectById("g-player");
  const ticks = Object.fromEntries(godot.milestones.map((m) => [m.id, true]));
  assert.equal(isProjectComplete(godot, { milestones: {} }, {}), false);
  assert.equal(isProjectComplete(godot, { milestones: ticks }, {}), true);
  const almost = { ...ticks, [godot.milestones[0].id]: false };
  assert.equal(isProjectComplete(godot, { milestones: almost }, {}), false);
  assert.equal(projectProgress(godot, { milestones: ticks }).pct, 100);
  assert.equal(PROJECT_BY_ID["g-player"].runnable, false);
});

test("lessonIds link projects to real lessons", () => {
  const ids = new Set(ALL_LESSONS.map((lesson) => lesson.id));
  for (const project of PROJECTS) {
    assert.ok(Array.isArray(project.lessonIds) && project.lessonIds.length >= 1, `${project.id} lists lessonIds`);
    assert.equal(new Set(project.lessonIds).size, project.lessonIds.length, `${project.id} lessonIds unique`);
    for (const id of project.lessonIds) assert.ok(ids.has(id), `${project.id} links real lesson ${id}`);
    if (project.runnable !== false) {
      assert.ok(project.lessonIds.every((id) => id.startsWith("L")), `${project.id} links Python lessons`);
    }
  }
  assert.ok(projectsForLesson("L03").some((p) => p.id === "p-about"));
  assert.ok(projectsForLesson("G05").some((p) => p.id === "g-player"));
  assert.deepEqual(projectsForLesson("NO-SUCH-LESSON"), []);
});

test("editing project code clears stale tests and completion", () => {
  const project = projectById("p-calc");
  const manualM = project.milestones.find((m) => !m.tests);
  const all = Object.fromEntries(project.tests.map((t) => [t.id, true]));
  const code = project.exampleCode;
  const done = {
    code, testedCode: code, milestones: { [manualM.id]: true }, tests: all,
    completed: true, completedAt: "2026-12-31T10:00:00.000Z",
  };
  // Passing checks for this exact code complete the project.
  assert.equal(completionIsCurrent(done), true);
  assert.equal(isProjectComplete(project, done), true);
  // A record whose saved code no longer matches the tested code is never complete.
  const stale = { ...done, code: code + "\nprint('edited')" };
  assert.equal(completionIsCurrent(stale), false);
  assert.equal(isProjectComplete(project, stale), false);
  // Editing code clears stored tests and completion, then the same edit completes again once re-checked.
  const edited = invalidateChecks({ ...stale, milestones: { [manualM.id]: true } });
  assert.equal(hasCheckEvidence(done), true);
  assert.equal(hasCheckEvidence(edited), false);
  assert.deepEqual(edited.tests, {});
  assert.equal(edited.completed, false);
  assert.equal(edited.completedAt, null);
  assert.equal(edited.testedCode, "");
  assert.equal(edited.milestones[manualM.id], true, "manual milestones are kept");
  assert.equal(isProjectComplete(project, edited), false);
  const rechecked = { ...edited, code: stale.code, testedCode: stale.code, tests: all };
  assert.equal(isProjectComplete(project, rechecked), true);
  // A fresh hydrated record (all-false map, no attempts) is not evidence: first keystrokes stay quiet.
  const fresh = { attempts: 0, tests: Object.fromEntries(project.tests.map((t) => [t.id, false])) };
  assert.equal(hasCheckEvidence(fresh), false);
  // A failed check that really ran is evidence and must clear on the next edit.
  const failed = { attempts: 1, tests: { [project.tests[0].id]: false } };
  assert.equal(hasCheckEvidence(failed), true);
  assert.equal(hasCheckEvidence({ tests: {} }), false);
  assert.equal(isProjectComplete(project, failed), false);
});

/* ---------- Godot project ladder (P1-P10) ---------- */

test("Godot ladder has ten ordered projects lasting from first scene to independent game", () => {
  const godot = PROJECTS.filter((p) => p.kind === "godot");
  assert.equal(godot.length, 10, "ten Godot projects");
  assert.equal(PROJECTS.filter((p) => p.kind === "python").length, 7, "existing Python projects are preserved");
  assert.deepEqual(godot.map((p) => p.ladder).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(projectById("g-player").ladder, 5);
  for (const p of godot) {
    assert.equal(p.runnable, false, `${p.id} is guided`);
    assert.equal(p.subject, "Godot");
    assert.deepEqual(p.tests, [], `${p.id} has no fake runnable tests`);
    assert.ok(Array.isArray(p.files) && p.files.length >= 3, `${p.id} ships real project files`);
    assert.ok(p.files.some((f) => f.path === "project.godot"), `${p.id} has project.godot`);
    assert.ok(p.files.some((f) => f.path.endsWith(".tscn")), `${p.id} has a scene`);
    assert.ok(p.learnerFile && p.files.some((f) => f.path === p.learnerFile), `${p.id} learner file exists in pack`);
    assert.equal(typeof p.starterCode, "string", `${p.id} starter`);
    assert.match(p.starterCode, /extends\s+\w+/, `${p.id} starter is valid GDScript shape`);
    assert.ok(/cannot run inside this workspace/i.test(p.howToTest), `${p.id} explains the limit`);
  }
  const withChecks = godot.filter((p) => staticChecksFor(p).length > 0);
  assert.equal(withChecks.length, 9, "nine ladder projects use honest static checks");
  assert.equal(staticChecksFor(projectById("g-player")).length, 0, "g-player stays checklist-only");
  for (const p of withChecks) {
    assert.ok(p.staticChecks.length >= 3, `${p.id} has real static checks`);
    const ids = p.staticChecks.map((c) => c.id);
    assert.equal(new Set(ids).size, ids.length, `${p.id} check ids are unique`);
    for (const c of p.staticChecks) {
      assert.ok(c.id && c.label && c.hint, `${p.id}/${c.id} check has label and hint`);
      if (c.pattern) assert.doesNotThrow(() => new RegExp(c.pattern), `${p.id}/${c.id} pattern compiles`);
      else assert.ok(c.forbidden, `${p.id}/${c.id} has pattern or forbidden`);
    }
  }
});

test("all 45 Godot lessons are linked from at least one Godot project", () => {
  const godotLessons = ALL_LESSONS.filter((l) => l.track === "godot");
  assert.equal(godotLessons.length, 45, "45 Godot lessons exist");
  const linked = new Set(PROJECTS.filter((p) => p.kind === "godot").flatMap((p) => p.lessonIds));
  const missing = godotLessons.filter((l) => !linked.has(l.id)).map((l) => l.id);
  assert.deepEqual(missing, [], `every Godot lesson has a project: missing ${missing.join(",")}`);
  assert.ok(projectsForLesson("G20").some((p) => p.id === "g-player-stats"));
  assert.ok(projectsForLesson("G40").some((p) => p.id === "g-coins"));
  assert.ok(projectsForLesson("G15").some((p) => p.id === "g-independent"));
});

test("every Godot project pack is structurally valid Godot 4.5 and uses tabs", () => {
  for (const p of PROJECTS.filter((x) => x.kind === "godot")) {
    const result = checkGodotFiles(p.files);
    assert.equal(result.ok, true, `${p.id} files: ${result.problems.join(" | ")}`);
    const projectFile = p.files.find((f) => f.path === "project.godot").content;
    assert.match(projectFile, /config_version=5/, `${p.id} Godot 4 config`);
    assert.match(projectFile, /PackedStringArray\("4\.5"/, `${p.id} targets 4.5`);
    assert.match(projectFile, /renderer\/rendering_method="gl_compatibility"/, `${p.id} compatibility renderer`);
    for (const file of p.files.filter((f) => f.path.endsWith(".gd"))) {
      if (/^[ \t]+\S/m.test(file.content)) assert.ok(file.content.includes("\t"), `${p.id}/${file.path} indents with tabs`);
      assert.ok(!/^ +\S/m.test(file.content), `${p.id}/${file.path} never indents with spaces`);
      assert.ok(!/(^|[^\w@])export\s+var\b/.test(file.content), `${p.id}/${file.path} no Godot 3 export`);
      assert.ok(!/\byield\s*\(/.test(file.content), `${p.id}/${file.path} no Godot 3 yield`);
      assert.ok(!/\bKinematicBody2D\b/.test(file.content), `${p.id}/${file.path} no Godot 3 body`);
    }
  }
  const byId = new Map(PROJECTS.map((p) => [p.id, p]));
  assert.ok(byId.get("g-first-scene").files.some((f) => f.path === "main.tscn" && /format=3/.test(f.content)));
  assert.ok(byId.get("g-click-counter").files.some((f) => f.path === "main.tscn" && /unique_name_in_owner = true/.test(f.content)));
  const independent = byId.get("g-independent");
  assert.ok(independent.exampleCode.length < 900, "independent challenge does not reveal a full game solution");
  assert.ok(/not a finished game/i.test(independent.exampleCode), "independent example is labelled as reference only");
});

test("static validator checks patterns and rejects Godot 3 or broken structure honestly", () => {
  const project = projectById("g-coins");
  const good = validateGdscript(project.exampleCode, project.staticChecks);
  assert.equal(good.ok, true, good.problems.join(" | "));
  assert.equal(good.passed.length, project.staticChecks.length);
  assert.ok(good.passed.every((row) => row.ok));
  assert.equal(good.engineNotice, ENGINE_NOTICE);
  assert.match(good.engineNotice, /Static check only/i);
  assert.match(good.engineNotice, /do not run GDScript or Godot/i);

  const starter = validateGdscript(project.starterCode, project.staticChecks);
  assert.equal(starter.ok, false, "starter does not pass the checks before the learner works");
  assert.ok(starter.passed.some((row) => !row.ok && row.hint));

  for (const p of PROJECTS.filter((x) => staticChecksFor(x).length)) {
    const res = validateGdscript(p.exampleCode, p.staticChecks);
    assert.equal(res.ok, true, `${p.id} example passes static checks: ${res.problems.join(" | ")} ${res.passed.filter((r) => !r.ok).map((r) => r.id).join(",")}`);
    const st = validateGdscript(p.starterCode, p.staticChecks);
    assert.equal(st.ok, false, `${p.id} starter needs learner work`);
  }

  assert.ok(gdscriptProblems("extends Node2D\n\texport var speed = 1\n").some((p) => /Godot 3/.test(p)));
  assert.ok(gdscriptProblems("extends Node2D\n\tonready var label = $Label\n").some((p) => /Godot 3/.test(p)));
  assert.ok(gdscriptProblems("extends Node2D\n\tvar x = 1\n  var y = 2\n").some((p) => /Mixed indentation/.test(p)));
  assert.ok(gdscriptProblems("extends Node2D\n\nfunc _ready() -> void:\n\tprint(\"hi\"\n").some((p) => /Unclosed|Unmatched/.test(p)));
  assert.ok(gdscriptProblems("").length > 0);

  const bad = validateGdscript("extends Node2D\n\texport var speed = 200\n", project.staticChecks);
  assert.equal(bad.ok, false);
  assert.ok(bad.problems.some((p) => /Godot 3/.test(p)));
});

test("project file checker catches missing scene and script references", () => {
  const project = projectById("g-first-scene");
  assert.equal(checkGodotFiles(project.files).ok, true);
  const missingScene = project.files.filter((f) => f.path !== "main.tscn");
  assert.equal(checkGodotFiles(missingScene).ok, false);
  const missingScript = project.files.filter((f) => f.path !== "main.gd");
  assert.equal(checkGodotFiles(missingScript).ok, false);
  assert.ok(checkGodotFiles([{ path: "../escape.gd", content: "extends Node" }]).problems.some((p) => /Unsafe/.test(p)));
  const oldConfig = project.files.map((f) => f.path === "project.godot" ? { ...f, content: f.content.replace("config_version=5", "config_version=4") } : f);
  assert.ok(checkGodotFiles(oldConfig).problems.some((p) => /config_version=5/.test(p)));
});

test("project pack builder writes a real ZIP with valid entries and CRC32", () => {
  assert.equal(crc32("hello"), 0x3610a686, "known CRC32 of hello");
  const files = [
    { path: "project.godot", content: "config_version=5\n" },
    { path: "scripts/main.gd", content: "extends Node2D\n\tpass\n" },
    { path: "main.tscn", content: "[gd_scene format=3]\n" },
  ];
  const bytes = buildProjectZip(files);
  assert.ok(bytes instanceof Uint8Array);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.equal(view.getUint32(0, true), 0x04034b50, "local file header signature");
  const endOffset = bytes.length - 22;
  assert.equal(view.getUint32(endOffset, true), 0x06054b50, "end of central directory signature");
  assert.equal(view.getUint16(endOffset + 10, true), 3, "three central directory entries");
  const centralOffset = view.getUint32(endOffset + 16, true);
  const centralSize = view.getUint32(endOffset + 12, true);
  assert.ok(centralOffset + centralSize === endOffset, "central directory sizes line up");
  const decoder = new TextDecoder();
  let cursor = centralOffset;
  const names = [];
  for (let i = 0; i < 3; i += 1) {
    assert.equal(view.getUint32(cursor, true), 0x02014b50, "central header signature");
    const nameLen = view.getUint16(cursor + 28, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.slice(cursor + 46, cursor + 46 + nameLen));
    names.push(name);
    const localCrc = view.getUint32(localOffset + 14, true);
    const localSize = view.getUint32(localOffset + 18, true);
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const content = decoder.decode(bytes.slice(dataStart, dataStart + localSize));
    const original = files.find((f) => f.path === name);
    assert.equal(content, original.content, `${name} content round-trips`);
    assert.equal(localCrc, crc32(original.content), `${name} CRC matches`);
    cursor += 46 + nameLen + view.getUint16(cursor + 30, true) + view.getUint16(cursor + 32, true);
  }
  assert.deepEqual(names, ["project.godot", "scripts/main.gd", "main.tscn"]);
  assert.equal(projectZipName({ id: "g-first-scene" }), "g-first-scene-godot.zip");
  const unsafe = buildProjectZip([{ path: "../bad.txt", content: "no" }, { path: "/abs.txt", content: "no" }]);
  assert.equal(new DataView(unsafe.buffer).getUint16(unsafe.length - 12, true), 0, "unsafe paths are skipped");
});

test("Godot static projects complete only with current passing checks and milestones", () => {
  const project = projectById("g-coins");
  const checks = project.staticChecks;
  assert.equal(checkIdsFor(project).length, checks.length);
  const ticks = Object.fromEntries(project.milestones.map((m) => [m.id, true]));
  const passes = Object.fromEntries(checks.map((c) => [c.id, true]));

  assert.equal(isProjectComplete(project, { milestones: ticks, code: project.exampleCode }), false, "milestones alone are not complete");
  assert.equal(isProjectComplete(project, { milestones: ticks, code: project.exampleCode, tests: passes, lintOk: true, testedCode: project.exampleCode }), true);
  assert.equal(isProjectComplete(project, { milestones: ticks, code: project.starterCode, tests: passes, lintOk: true, testedCode: project.exampleCode }), false, "stale testedCode blocks completion");
  assert.equal(isProjectComplete(project, { milestones: ticks, code: project.exampleCode, tests: passes, lintOk: false, testedCode: project.exampleCode }), false, "structural lint failure blocks completion");
  const partial = { ...passes, [checks[0].id]: false };
  assert.equal(isProjectComplete(project, { milestones: ticks, code: project.exampleCode, tests: partial, lintOk: true, testedCode: project.exampleCode }), false);
  assert.equal(staticChecksPassed(project, { tests: passes, lintOk: true, testedCode: project.exampleCode }), true);
  assert.equal(staticChecksPassed(project, { code: project.exampleCode, tests: passes, lintOk: true, testedCode: "old" }), false);
  assert.equal(staticChecksPassed(projectById("g-player"), {}), true, "checklist-only project has no static checks");

  const empty = projectProgress(project, {});
  assert.equal(empty.pct, 0);
  const half = projectProgress(project, { tests: Object.fromEntries(checks.map((c, i) => [c.id, i < 2])) });
  assert.ok(half.pct > 0 && half.pct < 100);
  assert.equal(half.testsPassed, 2);
  const done = projectProgress(project, { milestones: ticks, tests: passes, lintOk: true, testedCode: project.exampleCode, code: project.exampleCode });
  assert.equal(done.pct, 100);
  assert.equal(done.completed, true);

  const record = { code: project.exampleCode, testedCode: project.exampleCode, tests: passes, lintOk: true, milestones: ticks, completed: true };
  const edited = invalidateChecks(record);
  assert.deepEqual(edited.tests, {});
  assert.equal(edited.lintOk, false);
  assert.equal(edited.testedCode, "");
  assert.equal(edited.completed, false);
  assert.equal(isProjectComplete(project, { ...edited, code: project.exampleCode + "\n# edit" }), false);
});
