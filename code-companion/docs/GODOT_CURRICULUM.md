# Godot Learning 2.0 — curriculum, content audit and learning report

Version 2.9.0 "Jasper" · Godot target **4.5** · Date: 2027-01-01

This report covers the rebuilt Godot/GDScript track. Every number below comes from the
lesson data, project data and test runs in this repository. Where something was not
checked, the text says so.

## 1. Curriculum

The Godot track now has **45 lessons in six stages**. The old G01–G15 lessons keep their
ids, titles and saved progress; 30 new lessons (G16–G45) fill the gaps in between them.
The order is defined in `GODOT_CURRICULUM` in `js/data/godot.js`.

| Stage | Title | Lessons |
| --- | --- | --- |
| 1 | Godot Foundations | 6 |
| 2 | GDScript Foundations | 12 |
| 3 | Game Behaviour | 7 |
| 4 | Building Game Systems | 16 |
| 5 | Practical Game Development | 3 |
| 6 | Independent Game Creation | 1 |

Every new lesson was authored through `js/data/godot-lesson-kit.js` and is checked by
`validateGodotLesson`. Each one contains:

- a short blurb, an outcome that starts with "You can ", three or more objectives, a
  duration (minutes), prerequisites, keywords and at least two revision objectives;
- 14–24 teaching blocks with at least three guided `Step` headings, a worked GDScript
  example, a comparison table, a common-mistake warning callout and a "What to
  remember" close;
- guided practice with steps, a target file name, starter code, expected outcome,
  checks and hints (the guided build in Godot);
- six or seven independent exercises (G16–G25 have 7; G26–G45 have 6). Across the 30
  new lessons there are **190 exercises**: 30 predict, 10 identify, 30 complete, 30
  debug, 30 modify, 30 explain and 30 create ("Write the code"). The create task is a
  separate independent challenge after the guided practice build;
- quiz checks, a glossary, official stable Godot documentation links and revision
  objectives.

All new code targets Godot 4.5 (`GODOT_VERSION = "4.5"`). A test scans every code
block for Godot 3 APIs (`KinematicBody2D`, `export var`, `onready var`, `yield(`,
`OS.window_size`, `instance(`) and fails if one appears as working code.

## 2. Educational improvements

- Each stage has a clear purpose: editor foundations first, real GDScript next, then
  movement and nodes, then game systems, then full projects and independent work.
- Lessons explain *why* before showing code, walk through the worked example line by
  line, show what changes when a value changes, name a common mistake, and explain how
  to debug it.
- The new lesson view (`js/views/godot-practice.js` and `js/views/lesson.js`) shows
  guided steps that can be ticked, copyable code, interactive exercises with feedback
  and sample answers (including a `create` write-code task), practice checks, project
  links and a revision focus. Ticking every practice check marks the lesson journey
  `practice` step and updates the finish checklist without a reload; unticking or
  resetting clears it.
- A concept diagram is shown for every lesson. The new Godot-specific diagrams cover
  project parts, scripts, print/output, vectors, input actions, instancing, random
  spawning, timers, animation, sprites, camera, UI, signals, save/load, feedback,
  scene transitions, resources and debugging, so topics are no longer mapped to an
  unrelated generic diagram.
- Difficulty labels follow the stage: stages 1–2 are Beginner, 3–4 Intermediate,
  stage 5 Advanced, stage 6 Project. They no longer come from the G number.

## 3. Video resources

Every one of the 45 lessons has at least one verified video pick: **71 picks in
total** (1–3 per lesson). G16–G45 contain 40 picks across 30 lessons (10 lessons have
2 picks and 20 have 1). The lesson view shows one primary video (click-to-load
YouTube privacy embed, title, creator, duration, link to the original video, start
time where verified, offline and error fallback) and lists the other picks
for that lesson below it as links with their metadata. Metadata rules and the full
audit are in `docs/GODOT_REFERENCES.md` and `docs/GODOT_VIDEO_AUDIT.md`.

| Lesson | Selected video | Topic / chapter | Version | Verified |
| --- | --- | --- | --- | --- |
| G20 Variables | Omogonix — Godot 4 GDScript Tutorial Part 2: Variables (dimE_VUJhVU); alternate Brackeys Variables chapter (start 518 s) | Full video; alternate chapter | Godot 4 | Description-checked; chapter timestamp from description |
| G23 Functions | Omogonix — Godot 4 GDScript Tutorial Part 3: Creating Functions (v9XSqDKZb3M); alternate Brackeys Functions chapter (start 1108 s) | Full video; alternate chapter | Godot 4 | Description-checked; chapter timestamp from description |
| G04 Variables, types and exports | Brackeys — How to program in Godot (e1zJS31tr88) | Variables chapter, start 518 s (8:38) | Godot 4 | Chapter timestamp from description; two older picks kept as alternates |
| G08 Signals, groups and queue_free | GDQuest — How to Use Signals in Godot 4 - Editor vs. Code (Qlq8pBB2htg) | Full video | Title names Godot 4 (not re-checked) | Existing curated pick |

- **16 picks** have `chaptersVerified: true` with a positive start second taken from
  the video description (15 of them among the new G16–G45 picks).
- The 40 new picks (G16–G45) were verified at description level (title, creator,
topic, duration), not by watching every minute. Existing G01–G15 picks, including the
two older G04 alternates, were kept from the catalogue without re-checking in this
pass. Caption availability was not verified for each video and is not claimed.
- A video id appears in two lessons only when one of the entries is a verified
  chapter pick (Brackeys) or the shared spawning tutorial `Rg2E_LE9Oe8` used by G10
  and G33. No lesson has a duplicate pick in its own list.
- Video availability can change on YouTube. The player shows an error message and an
  original-video link when loading fails; it does not pretend a video loaded.

## 4. Projects

Ten Godot projects form a ladder from a first scene to an independent game
(`js/learning/projects-data.js`):

1. My First Godot Scene (`g-first-scene`)
2. Hello, GDScript (`g-hello-script`)
3. Player Statistics (`g-player-stats`)
4. Interactive Click Counter (`g-click-counter`)
5. Moving Character (`g-player`)
6. Collect the Coins (`g-coins`)
7. Basic Enemy Behaviour (`g-enemy`)
8. Mini Arcade Game (`g-mini-arcade`)
9. Build a Complete 2D Game (`g-complete-game`)
10. Independent Game Challenge (`g-independent`)

- All 45 lessons link to at least one Godot project.
- Every project has real starter files (`project.godot` with `config_version=5`,
  `.gd` scripts, `.tscn` scenes and `.tres` data where needed), five workspace stages,
  three or four milestones, test criteria, hints and a downloadable ZIP pack
  (`js/learning/project-pack.js`).
- Nine projects have real static pattern checks (`js/learning/gdscript-static.js`).
  `g-player` stays checklist-only on purpose. Static checks catch missing patterns in
  the learner's script but are **not** a Godot engine run: the app cannot start the
  Godot editor or execute GDScript, and says so.
- The learner file is separated from the worked example; the complete example is
  hidden until the learner reveals it, so the pack does not give away every answer.

## 5. AI tutor

- `js/learning/tutor-context.js` builds compact lesson context for the current Godot
  lesson: objectives, terms, example, current task and recent errors. It only reads
  the current lesson and the code the learner supplies; it does not invent code.
- The Godot project workspace sends the saved edited GDScript copy, an optional
  pasted Godot error message and static-check failure reports (explicitly labelled
  "Static check report (not Godot output)") into the shared tutor context through
  `buildGodotProjectTutorContext`. On a Godot lesson page there is no code editor, so
  code or an error is typed into the chat there. Python project context is unchanged.
- `js/learning/tutor-prompts.js` provides four hint levels (clue, concept, next step,
  full explanation), quick actions for Godot questions, an error analyser covering
  nine common Godot error patterns and ten offline Godot topics.
- The local Refine model now tells Python and Godot questions apart without stealing
  Python topics from the Python track. Its cases pass 99/99 (`runLocalModelCases`).
- Practice checks update journey progress (`setJourneyPractice`) and the finish
  checklist immediately; skill evidence follows the same saved journey state.
- Measured local pipeline medians (`scripts/measure-ai-pipeline.mjs`, recorded in
  `docs/AI_PERFORMANCE_REPORT.md`): context 1.15 ms, prompt 4.02 ms, hints 0.72 ms,
  offline replies 6.14 ms, whole local turn 3.21 ms. These are local rule/prompt
  timings, not language-model inference.
- **Limits:** live model first-token latency, tokens per second, RAM/CPU use and
  GPU use were not measured for this release. Side-panel token streaming is not
  implemented; the existing Stop control is kept. No new model or dependency was
  added.

## 6. Revision

- Completing a Godot lesson creates grounded revision items from its authored
  objectives, terms and practice prompts (`buildRevisionItems`); every new lesson
  yields at least six items and the test checks the minimum of two.
- The review schedule stays 1, 3, 7, 16 and 35 days (`REVISION_INTERVALS`).
- Seven Godot revision mini-projects (`GODOT_REVISION_PROJECTS`) combine earlier
  lessons: a moving player, a health counter, an interactive button, a small
  inventory, an enemy status checker, a collectible and a timer challenge.
- Revision is stored separately from lesson completion. Mastery labels stay
  cautious: `Not started`, `Learning`, `Practising`, `Demonstrated`,
  `Needs revision`. Finished project evidence counts more than opening a lesson.

## 7. Arcade, skills and search

- **Arcade:** 68 Godot items (`ARCADE_GODOT`) cover all nine modes: 8 output, 8 bug,
  8 term, 10 pop, 12 match/memory pairs, 6 order, 8 spot, 8 cloze. Every item belongs
  to the `godot` topic and has a reason (`why`).
- **Skills:** 23 Godot skills in five groups cover all 45 lessons. The skill map
  shows evidence from lessons, exercises and projects.
- **Search:** catalogue search indexes the new titles, topics, keywords and terms.
  Queries such as `CharacterBody2D`, `signal`, `Camera2D`, `GDScript variables`,
  `fix parser error`, `platformer` and `Create a menu` return Godot lessons; a bare
  `python` query stays on the Python track and `godot` stays on the Godot track.
- The rebuilt Godot home page shows the six-stage rail, the next lesson, real
  evidence tiles, topic filters, inline search, projects, revision and Arcade links.

## 8. Visual and layout fixes

The P0 layout fixes from the Learning 2.0 pass remain in place and the new Godot
pages use the same tokens and responsive rules:

- the sidebar edge arrow stays on the sidebar edge while the page scrolls;
- Settings uses a single-column layout with an opaque sticky section bar;
- search panels sit above page content and keep their own stacking context;
- narrow and maximised widths are checked by the headless UI scripts.

This round adds `assets/cc-godot-29.css` and `assets/cc-godot-practice-29.css`,
linked from `index.html`. Headless UI results are recorded in the testing section
below and in `docs/LEARNING_TEST_REPORT.md`.

## 9. Testing

The rebuilt track is covered by `tests/godot-curriculum.test.mjs` plus the existing
learning tests, UI scripts and lesson verification. Final runs on 2027-01-01:

| Check | Result |
| --- | --- |
| `npm test` | 490 tests, 490 pass, 0 fail (29 files) + local model 1943/1943 exact, 2673/2673 paraphrases, 99/99 cases |
| `npm run test:learning` | 108 tests, 108 pass, 0 fail |
| `npm run test:lessons` | 179/179 code blocks, 44/44 practice solutions, 103/103 checks |
| `npm run test:ui` (source and `--dist`) | 275/275 each (Edge, headless), including the Godot G20 lesson flow and Godot project flow; 0 console errors, 0 external requests |
| `npm run test:refine6-ui` (source and `--dist`) | 114/114 each; 0 console errors, 0 external requests |
| `npm run test:rust` | 59 passed, 0 failed, 1 ignored |
| `node scripts/build-app.mjs` | Manifest refreshed (14 files hashed); 177 files, 20,203 KB in dist/ |

Checks cover:

- 45 unique lessons, six ordered stages, preserved G01–G15 ids, kit validation of all
  30 new lessons, exercise types and counts (190 exercises including 30 create);
- video metadata, chapter marks and sharing rules, official docs hosts and audit files
  (71 lesson picks; alternate picks listed in the lesson player);
- 10 project ladders, real project files, scene/script format and static checks;
- lesson diagrams matched to lesson topics and new Godot-specific concepts;
- practice-check journey sync and finish-checklist state;
- tutor context from the Godot project workspace (saved code and pasted errors);
- Godot UI flows: G20 lesson (exercises, practice checks, journey persistence,
  offline video fallback, alternate picks) and a Godot project workspace (files,
  static checks pass/fail, completion gating, local ZIP pack);
- skills, revision items, mini-projects and Arcade banks;
- search queries and catalogue counts;
- local model track disambiguation (99/99 cases).

## 10. Remaining work and honest limits

- The app does not run the Godot editor or GDScript. Code examples and projects are
  validated by the lesson kit, static pattern checks and tests; they were not executed
  in Godot inside this environment for this report.
- No video was watched end to end. 16 of the 71 picks use chapter timestamps verified
  from descriptions; the 40 new picks were verified at description level (title,
  creator, description, duration), and the existing G01–G15 picks (including the two
  older G04 alternates) were kept from the catalogue without re-checking in this pass.
  Caption availability is not verified per video.
- `g-player` (project 5) has no static script checks.
- Live model latency/tokens per second and side-panel streaming were not measured or
  implemented; only local pipeline timings and offline replies were measured.
- Automatic code/error capture works in the Godot project workspace; the Godot
  lesson practice view has no code editor, so code or error text there must be typed
  into the tutor chat.
- 2.9.0 installer, zip and feed were built and deployed to the preview update site on
  2027-01-01; the installer is unsigned and was not installed or launched in this pass.
  The 2.9.0 files replaced the 2.8.0 files in `releases/`; 2.8.0 release facts remain in
  the docs as history.

## References

- `docs/GODOT_REFERENCES.md` — official Godot documentation and research sources.
- `docs/GODOT_VIDEO_AUDIT.md` — every lesson's selected video and verification notes.
- `docs/AI_PERFORMANCE_REPORT.md` — measured local AI pipeline timings and limits.
