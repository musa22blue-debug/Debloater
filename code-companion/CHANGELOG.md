# Changelog

All notable changes to Code Companion are listed here. The app version and codename
appear in the title bar and in Settings.

## 2.9.0 — Jasper (2027-01-01)

### Added

- **Godot Learning 2.0 curriculum:** 45 lessons in six stages (Godot Foundations,
  GDScript Foundations, Game Behaviour, Building Game Systems, Practical Game
  Development, Independent Game Creation). G01–G15 keep their ids and progress; 30 new
  lessons (G16–G45) target Godot 4.5 and pass the new lesson kit validation.
- **Teaching content:** guided `Step` sections, worked GDScript examples, comparison
  tables, a warning callout, "What to remember", guided practice with checks and hints,
  glossary terms, official docs links, revision objectives and 190 independent exercises
  (predict, identify, complete, debug, modify, explain and 30 create / write-code tasks).
  Each new lesson has a guided build in Godot plus a separate independent create task.
- **Video system:** 71 picks cover all 45 lessons (1–3 each; 40 new picks across
  G16–G45, 10 of those lessons with 2 picks). The 40 new picks were verified at
  description level; 16 picks have chapter timestamps verified from descriptions (15
  among the new lessons). Existing G01–G15 picks were kept from the catalogue without
  re-checking in this pass. The player shows one primary video and lists extra picks for
  the lesson as links with metadata. G04's primary is now the verified Godot 4 Brackeys
  Variables chapter, with two older picks kept as alternates. Honest metadata, offline
  notice, error fallback and source link. Audit in `docs/GODOT_VIDEO_AUDIT.md`.
- **Godot projects:** ten projects in a ladder (`g-first-scene` to `g-independent`) with
  real project files, five workspace stages, milestones, hints, learner/example split,
  ZIP pack download, static GDScript checks for nine projects, and one deliberate
  checklist-only project (`g-player`). All 45 lessons link to a project.
- **Godot-aware tutor:** lesson context builder, four hint levels, quick actions, an
  error analyser with nine Godot error patterns and ten offline topics. The Godot project
  workspace now sends the saved edited GDScript copy, an optional pasted Godot error and
  static-check failure reports (labelled not Godot output) into tutor context. The local
  model separates Python and Godot tracks, answers 99/99 evaluation cases and passes the
  full generated question bank (1943 exact and 2673 paraphrase questions).
- **Revision and skills:** 23 Godot skills in five groups covering all lessons with
  cautious mastery labels; grounded revision items for every new lesson; 7 Godot
  revision mini-projects; the 1/3/7/16/35-day schedule is unchanged.
- **Arcade:** 68 Godot items across output, bug, term, pop, match/memory pairs, spot,
  cloze and order modes, with the `godot` topic filter.
- **Search and UI:** Godot home rebuilt with stage rail, next lesson, topic filters,
  inline search and real evidence tiles; new Godot practice UI and responsive CSS.
  Bare `python`/`godot` catalog searches stay on their own track; catalog results carry
  `duration`.
- **Docs:** `docs/GODOT_CURRICULUM.md`, `docs/GODOT_REFERENCES.md`,
  `docs/GODOT_VIDEO_AUDIT.md`, `docs/AI_PERFORMANCE_REPORT.md`; README, contract,
  test report and release notes updated.

### Changed

- Version `2.9.0`, codename **Jasper** (package.json, tauri.conf.json, Cargo.toml,
  Cargo.lock, lib.rs, admin test, gate-core, index.html, contract and UI mock scripts).
- Difficulty and catalog level follow the six stages instead of the G number.
- Guides and diagrams are generated/attached for G16–G45; order puzzles no longer fall
  back to comment-only lines except in the comments lesson L04. New concept diagrams
  cover project parts, scripts, print/output, vectors, input actions, instancing, random
  spawning, timers, animation, sprites, camera, UI, signals, save/load, feedback, scene
  transitions, resources and debugging, replacing misleading generic mappings.
- Godot practice checks now set or clear the lesson journey `practice` step and update
  the finish checklist immediately; resetting checks clears it.
- Headless UI checks now cover a Godot G20 lesson flow and a Godot project workspace flow
  (275 checks on source and dist, 0 console errors, 0 external requests).
- Local model: Godot-only terms (viewport, queue_free, arrays) reach their Godot
  lessons, shared programming words stay on Python for plain definition questions,
  prompts without a Godot signal prefer Python, and "How do I use ...?" routes to the
  lesson that teaches the term.

### Limits

- Godot does not run in the app: lessons and project checks are static, not engine
  executions.
- No video was watched end to end. 16 of 71 picks use chapter timestamps verified from
  descriptions; the 40 new picks were verified at description level, and the existing
  G01–G15 picks (including two older G04 alternates) were kept from the catalogue without
  re-checking in this pass. Caption availability was not checked per video.
- Live model first-token latency, tokens per second and side-panel token streaming were
  not measured or implemented.
- Godot lesson pages have no code editor, so code or an error must be typed into the
  tutor chat there; automatic code/error capture works in the Godot project workspace.
- Release 2.9.0 is packaged and deployed to the preview feed: installer `Code Companion Setup 2.9.0.exe` 22,940,317 bytes (SHA-256 `e0d66ba1…bc80899`), zip 12,230,929 bytes (`af49e9ac…cc2397eb`), portable exe 20,465,152 bytes (`a0272b18…f4f7eaba8`), feed `latest.json` 1,775 bytes (`5f07b7f5…4c68d99a`). Preview deploy `38d05b19-0822-4815-bc35-fddb06f672e3`; HTTPS feed, page and installer checks match. The installer is unsigned and was not launched; production stays unpublished.

## 2.8.0 — Ivy (2027-01-01)

### Added

- **Learning home (`#/learn`) and sidebar entry:** live lesson search across titles, outcomes,
  objectives and terms with exact, partial, fuzzy and concept matching; subject, level and
  length filters; suggestion chips; keyboard navigation (Up/Down/Home/End/Esc/Enter); honest
  no-result guidance; explainable next-step and continue recommendations from real state.
- **Lesson experience:** "In this lesson" section navigator with scroll spy and previous/next
  section buttons, saved resume position (`code-companion.lessonpos.v1`), end-of-lesson recap
  tied to the objectives with next-step links, and per-lesson tutor context.
- **Video pane:** click-to-play facade (no iframe until Play), source attribution and link,
  offline notice, fallback links and the written walkthrough always available; walkthrough code
  position resumes (`code-companion.walkpos.v1`). No video data was invented.
- **Projects (`#/projects`):** eight projects (seven runnable Python projects with staged
  instructions, milestones, real code execution and test-case validation, plus one guided
  Godot project marked as not runnable here), editor with Run/Stop, hints, example comparison,
  save/resume (`code-companion.projects.v1`) and a portfolio of only completed work.
- **Revision 2.0:** automatic revision items scheduled after lesson completion at 1, 3, 7, 16
  and 35 days; recall, understanding, application and practical item types; confidence-aware
  grading; review session dialog with rubric feedback, confidence chips, one retry and summary;
  mini-projects with steps and rubrics; separate records in `revision.schedule` and
  `revision.miniProjects` that never change lesson completion.
- **Progress:** real skill map for Python Foundations and the Godot track with prerequisite
  edges and cautious labels (Not started, Learning, Practising, Demonstrated, Needs revision),
  separate learning records and a progress-over-time graph drawn only from real history.
- **AI tutor:** lesson-aware context (lesson, section, objectives, answer, mistakes), tutor
  quick help (Explain simply, Another example, Hint, Why is this wrong?, Break down, Difficult
  words, Practice question, Challenge), Simple/Standard/Detailed levels, offline replies built
  from lesson data, and a real `#refineStop` Stop button; no misleading Pause control.
- **Arcade:** search, difficulty chips, enriched game cards with real personal bests, honest
  scoring through `arcade-helpers.js` (correctness first, zero for no correct answers), records
  and milestone strip (`code-companion.arcade.v1`), milestones and suggested practice.
- **Appearance:** Shape option (Sharp, Balanced, Rounded) with live preview, reset and saved
  preference; custom accent validation kept.
- New CSS layers: `cc-learn-home-28.css`, `cc-learn-lesson-28.css`, `cc-learn-projects-28.css`,
  `cc-learn-revision-28.css`, `cc-learn-arcade-28.css`, `cc-ai-tutor-28.css`, `cc-layout-28.css`.
- New unit tests: `learning-core`, `learning-projects`, `learning-revision`, `learning-arcade`
  and `learning-tutor` (added to `npm test`, also available as `npm run test:learning`).
- New docs: `docs/LEARNING_*.md` (11 files).

### Fixed

- **Sidebar arrow while scrolling:** the sticky sidebar and top bar no longer break when the
  page scrolls with the Refine panel open, and the collapse arrow stays on the sidebar edge.
- **Settings layout:** single-column sections, opaque sticky section bar below the top bar with
  correct scroll margin, no ghosting, clipping or uneven blank columns.
- **Search results:** highlighting no longer adds padding or margins to letters, so single-letter
  queries and all matches keep normal spacing; overlay placement and z-index fixed.
- Fresh-state Revision no longer claims every flashcard is "due"; the 2.0 due count uses real
  scheduled items.

### Changed

- Version `2.8.0`, codename **Ivy** (package.json, tauri.conf.json, Cargo.toml, Cargo.lock,
  `js/cc/gate-core.js`, `index.html`, `src-tauri/src/lib.rs`).
- `CURRENT_NOTES` in `src-tauri/src/lib.rs` and the admin app-info test updated for 2.8.0 Ivy;
  `PUBLISHED` is `2027-01-01`.
- `package.json` test scripts now include the five Learning 2.0 test files and `test:learning`.

### Limits

- Tutor replies from a local or connected model need that model; the offline tutor uses lesson
  objectives, terms and practice hints. The live model benchmark was not re-run for 2.8.0.
- Open-answer revision grading uses keyword coverage against lesson-derived criteria, shown
  after answering; practical revision items are labelled self-checks.
- Godot projects are guided checklists because Godot does not run in the workspace.
- Release facts for 2.8.0 are recorded in the README update-feed section and the 2.8.0 section
  of `docs/REFINE_AI_6_REBUILD.md` after packaging.

## 2.7.0 — Hazel (2027-01-01)

### Added

- **Course:** a "Continue learning" hero card with the next lesson, real mastery ring,
  module, time and level; live lesson search across titles, blurbs, goals, terms and
  modules with Enter/Esc handling and a result count; per-module outcome strips.
- **Lesson:** a reading progress bar, a quiz progress pill, honest "Ran an example"
  tracking (no longer marked only because the lesson was opened), `aria-current` on the
  active journey step, and a note under Mark complete.
- **Revision:** assignment status filter chips (All / Not started / In progress /
  Passed) with real counts, a "next" highlight and a rubric total.
- **Godot track / practice:** a "Now" badge and `aria-current` on the current ladder
  rung, descriptive link labels, a check progress bar and a "Copied" state.
- **Playground:** asks before an example overwrites the learner's own unsaved code.
- **Help:** Expand all / Collapse all for FAQs and a live glossary count.
- **Progress:** a friendly empty state with real badge progress ("2 / 10", "45 / 1,000 XP").
- **Settings:** a sticky section bar that highlights the current group.
- **Admin:** People search; Activity tone chips (All / OK / Notice / Failed with real
  counts), text filter and Copy shown; Tests stats strip and Copy latest case; Copy open
  in Support; Copy report in System check; Copy info in Updates; arrow-key tab switching
  with roving tabindex and a scrollable tab rail on narrow screens; Copy case on the
  hidden detection page; quick actions that open the Tests tab and the support inbox.
- **Refine AI 6 studio:** code windows with a language label and working Copy button,
  unclosed code fences during streaming render as code, a Latest jump button when you
  scroll up while streaming, welcome cards with real engine state, auto-growing
  composer, starter cards and a compact phone layout.
- **Refine AI 6 core:** new `tests/refine6-routing-polish.test.mjs` (7 tests) covering
  casual messages with time words, "source of the Nile" vs. research requests, identity
  detection, rate word-problem calculator routing, follow-up guidance, and the research
  "sources that could not be loaded" block.
- `CHANGELOG.md`.

### Improved

- **Whole-app visual polish:** new `assets/cc-shell-27.css`, `cc-general-27.css`,
  `cc-learning-27.css`, `cc-admin-27.css` and a 2.7.0 layer in `refine6.css`. The
  sidebar has an accent active tile and indicator, gradient group ticks, hover lift on
  icon tiles, a glow on the edge collapse arrow and a gradient level bar. The top bar
  gets a scrolled shadow; toasts get a colour edge and spring-in; search results, the
  quick guide, stat tiles, cards, empty states and dialogs share spacing, radii and
  focus rings. All new rules use the existing tokens, work in light and dark, and turn
  off motion under `prefers-reduced-motion` or `html[data-motion="off"]`.
- **Timetable:** ticking a lesson now re-renders the week chips, plan percentage, finish
  date and stats, and keeps focus on the same day button; day toggles sit in one row.
- **Refine AI 6 routing:** casual messages such as "How are you today?" or "What should
  I cook today?" no longer start web research; "What are you doing right now?" is chat,
  not an identity question; identity answers come only from live engine status.
- **Tools and prompts:** the calculator is offered for multi-step rate, travel and
  unit-price word problems while bat-and-ball and sheep-counting puzzles stay pure
  reasoning; prompts add follow-up guidance, drop filler apologies and forbid claiming
  tool use without a tool result.
- **Research:** the research block now lists sources that could not be loaded with the
  reason, and labels failed notes as "page not read".
- **Timetable and settings cleanup:** settings views return their cleanup handlers
  (interval, scroll listener, update listener); fixed a possible `aria-checked`
  "undefined" on the eye-schedule switch.

### Changed

- Version `2.7.0`, codename **Hazel** (package.json, tauri.conf.json, Cargo.toml,
  Cargo.lock, `js/cc/gate-core.js`, `index.html`, `src-tauri/src/lib.rs`).
- `CURRENT_NOTES` in `src-tauri/src/lib.rs` and the admin app-info test updated for
  2.7.0 Hazel; `PUBLISHED` is `2027-01-01`.
- `package.json` test scripts now include `tests/refine6-routing-polish.test.mjs`.

### Fixed

- Refine AI identity detection no longer catches "What are you doing right now?",
  "What are you working on?" or "What are you up to?".
- Refine AI web-research classification no longer treats price/maths puzzles (bat and
  ball) or "source of the Nile" as web research.
- Audit rows in Admin → Activity without an explicit `ok` field (preview shim) show as
  OK instead of failed.

### Known limits

- The Refine AI suites were verified with unit tests and the local rule-engine
  benchmark; the 59-item local model benchmark on a real worker was not re-run for this
  entry (no model or worker code changed).
- Clipboard copy buttons use the existing `copyText` helper; headless Edge blocks the
  clipboard, so success was checked only in code and unit-style UI shims, not with a
  real clipboard in the installed app.

## 2.6.6 — Cedar (2026-12-31)

### Fixed

- False "1 of 11 app files differ from the build manifest" message on clean Windows
  installs. The launch check now asks the desktop shell for the app files through the
  new Rust command `startup_hashes` (hashes embedded assets with
  `app.asset_resolver().get` and validates paths with `clean_asset_path`), and
  `index.html` is no longer in the manifest (14 scripts are hashed). HTML files inside
  the shell count as an unreadable note, never a false mismatch. A real mismatch names
  up to two files.

### Added

- **Admin → Tests tab:** seven simulated piracy tests (`cracked-file`,
  `wiped-manifest`, `forged-shell`, `preview-hook`, `swapped-key`, `forged-approval`,
  `unlock-bypass`) feeding in-memory fakes to the app's own detectors.
- **Hidden detection page** `#/detected?case=CC-XXXXXX` (owner session and a caught case
  required) and case files in local storage `code-companion.piracy.cases` (newest
  first, at most 25), with a `piracy.detected` audit entry.
- `tests/piracy.test.mjs`, `tests/startup.test.mjs` hash-collector tests,
  `collectActualHashes()`, `expectedShell()`.

### Docs and checks

- `npm test` 365 passed (21 files); `npm run test:refine6` 189 passed; Rust 59 passed,
  1 ignored; UI checks 223 (App) and 114 (Studio); installer 2.6.6 built and preview
  feed deployed.

## Earlier releases

- **2.6.5 Maple** — launch system check on the loading screen, Settings → System check,
  four new vibes (eight themes), smaller sidebar arrow, polished licence key UI.
- **2.6.4 Larch** — Refine AI licence gate with a key, one-week cooldown, new key and
  support with evidence; licence keys shown as a plate.
- **2.6.3 Kauri** — benchmark suite `refine6-4` (59/59), `res-02` question aligned with
  its grader.
- **2.6.2 Juniper** — benchmark `refine6-3`, `res-03` grader corrected, `res-04`
  calculator routing, `rea-07` word-problem prompt.
- **2.6.0 Linden**, **2.5.4 Linden**, **2.5.3 Linden**, **2.3.0 Lumen** — see
  `docs/REFINE_AI_6_REBUILD.md` and the README history for details.
