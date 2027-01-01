# Learning Test Report — Refine AI 6 Learning 2.0

Date of runs: 2027-01-01, on the integrated working tree (version 2.8.0 "Ivy"), including the audit follow-up fixes (project edit invalidation, shape setting default, has-project filter). This report lists commands that were executed and their observed results. Release artifacts are recorded in `docs/REFINE_AI_6_REBUILD.md` §22 and `README.md`.


## 0. Godot Learning 2.0 run — version 2.9.0 "Jasper" (2027-01-01)

| Command | Exit | Observed result |
| --- | --- | --- |
| `npm run test:learning` | 0 | 108 tests, 108 pass, 0 fail (nine files including `tests/godot-curriculum.test.mjs`) |
| `npm test` | 0 | 490 tests, 490 pass, 0 fail (29 files) + local model check 1943/1943 exact, 2673/2673 paraphrases, 99/99 cases |
| `npm run test:lessons` | 0 | Code blocks with output 179/179 match; practice solutions 44/44 pass; checks 103/103 |
| `node scripts/build-app.mjs` | 0 | Manifest refreshed (14 files hashed); app files ready: 177 files, 20,203 KB |
| `npm run test:ui` | 0 | 275/275 (Edge, headless, source files), including the new Godot G20 lesson flow and Godot project flow; console errors 0, external requests 0 |
| `npm run test:ui -- --dist` | 0 | 275/275 (Edge, headless, dist/); console errors 0, external requests 0 |
| `npm run test:refine6-ui` | 0 | 114/114 (source); console errors 0, external requests 0 |
| `npm run test:refine6-ui -- --dist` | 0 | 114/114 (dist/); console errors 0, external requests 0 |
| `npm run test:rust` | 0 | 59 passed, 0 failed, 1 ignored |
| `npm run app:installer` | 0 | `Code Companion_2.9.0_x64-setup.exe` 22,940,317 bytes (21.88 MiB), release exe 20,465,152 bytes |
| `python scripts/release-feed.py --package exe` | 0 | Setup copied to `releases/` and `updates-site/public/updates/`; zip 12,230,929 bytes; feed `latest.json` 1,775 bytes SHA-256 `5f07b7f5…4c68d99a`; release page 5,686 bytes |
| Preview deploy + HTTPS check | 0 | Operation `38d05b19-0822-4815-bc35-fddb06f672e3` (preview `published: true`); feed, page and installer 200; feed and installer SHA-256 match local files |

New coverage: `tests/godot-curriculum.test.mjs` checks 45 lessons in six stages,
kit validation of G16–G45, Godot 4.5 code, 190 exercises including one `create`
write-code task in every new lesson, 71 video picks with 16 chapter marks, official docs
and audit files, accurate diagrams for new lessons, the 10-project ladder with real files
and static checks, 23 skills, 7 revision mini-projects, revision items, 68 Arcade items,
catalog/search and documentation. Existing learning tests were expanded for 89 lessons.
Details are in `docs/GODOT_CURRICULUM.md`. Limits: no Godot engine execution, no live
model speed measurement. The 2.9.0 installer was built and the preview feed deployed;
the installer is unsigned and was not installed or launched in this pass.

### 0.1 Audit follow-up fixes (2027-01-01)

- **Practice journey sync:** `setJourneyPractice(id, done)` in `js/state.js` and the
  practice painter in `js/views/godot-practice.js` now set the journey `practice` step
  when every check is ticked and clear it on untick or reset. `js/views/lesson.js`
  listens for the sync event and repaints the finish checklist immediately.
- **Concept diagrams:** 18 new Godot diagrams replace misleading mappings (project
  parts, script, print/output, vectors, input actions, instancing, random spawning,
  timers, animation, sprites, camera, UI, signals, save/load, feedback, transitions,
  resources, debugging).
- **Videos:** G04's primary pick is now the verified Godot 4 Brackeys Variables chapter
  (`e1zJS31tr88`, start 8:38), with the two older picks shown as alternates. The lesson
  player lists non-primary picks under the primary. Total picks are 71 (40 new across
  G16–G45; 10 of those lessons have 2 picks). Docs counts were corrected.
- **Create exercises:** each new lesson G16–G45 now has one bespoke `create`
  ("Write the code") exercise, 190 exercises total (G16–G25 have 7 each, G26–G45 have 6).
- **Tutor context:** the Godot project workspace sends the saved edited GDScript copy,
  an optional pasted Godot error and static-check failure reports (labelled not Godot
  output) into tutor context. Godot lesson pages have no code editor, so code or error
  text there is typed into chat.
- **Headless UI coverage:** `scripts/verify-ui.mjs` adds 39 checks (275 total on source
  and on dist) for the G20 lesson flow (exercises including create, choice feedback,
  sample reveal, practice ticks with finish-checklist and journey persistence after
  reopen, offline video fallback, alternate picks) and a Godot project workspace flow
  (real files, static checks fail/pass, labelled static-check failure report, completion
  gating, code-change invalidation, local ZIP pack, optional pasted-error box and
  tutor-context updates incl. clearing stale error/code), with 0 console errors and 0
  external requests.

## 1. Final integration runs

| Command | Exit | Observed result |
| --- | --- | --- |
| `node scripts/build-app.mjs` | 0 | Manifest refreshed (14 files hashed); dist ready: 165 files, 19,485 KB |
| `npm test` | 0 | 454 tests, 454 pass, 0 fail (28 test files, including the six new learning test files) |
| `npm run test:learning` | 0 | Includes `tests/learning.test.mjs` plus the six new learning test files |
| `npm run test:refine6` | 0 | 207 tests, 207 pass, 0 fail |
| `npm run bench:refine6` | 0 | Suite refine6-4 · 59 items · 9 categories · 6 skipped (Python checks skipped: no local runner in this script) · scored accuracy 100.0%; speed: no token counts reported |
| `npm run test:lessons` | 0 | Code blocks with output 179/179 match; practice solutions 44/44 pass; checks 103/103 |
| `node scripts/cargo.mjs test` | 0 | 59 passed, 0 failed, 1 ignored (plus empty doc-test runs) |
| `npm run test:ui` | 0 | UI checks passed 236/236 (Edge, headless, source files); console errors 0, external requests 0 |
| `npm run test:ui -- --dist` | 0 | UI checks passed 236/236 (dist/); console errors 0, external requests 0 |
| `npm run test:refine6-ui` | 0 | 114/114 (source); console errors 0, external requests 0 |
| `npm run test:refine6-ui -- --dist` | 0 | 114/114 (dist/); console errors 0, external requests 0 |
| `node --check` on edited JS | 0 | All edited modules pass syntax check |

## 2. Learning test files added

| File | Tests | What it covers |
| --- | --- | --- |
| `tests/learning-core.test.mjs` | 21 | Catalog search exact/partial/typo/concept/lesson-code, filters, has-project/has-video filters over real data, ranking, no-result, explainable recommendations, continue item |
| `tests/learning-projects.test.mjs` | 9 | Project ids, five stages, ≥2 tests per runnable project, starter not complete, output matching, completion rule, Godot non-runnable, lesson links, code-edit invalidation (stale tests and completion cleared) |
| `tests/learning-revision.test.mjs` | 16 | Grounded items for all 59 lessons, schedule intervals, dedupe, confidence and wrong-answer grading, separation from lesson completion, migration, mastery labels, prerequisite cycles, mini-projects, project store summary, shape setting default/normalisation |
| `tests/learning-arcade.test.mjs` | 8 | Search/filter, scoring rules (random clicking, wrong answers, assists), best record monotonic, progress summary, activity data hygiene |
| `tests/learning-tutor.test.mjs` | 14 | Context trimming, prompt grounding and levels, wrong-answer rule, action gating, offline replies, no quiz-answer leaks |
| `tests/learning-search.test.mjs` | 3 | Highlight helper: no one-character marking, escaping, normal highlighting |

## 3. Headless learning scenarios (sub-agents, temporary harnesses, removed afterwards)

- learn-home: 249/249 including route render, typo search, filters, keyboard, opening a result and returning; 0 console errors, 0 external requests; 390 px overflow clean.
- lesson-experience: 244/244 covering section chips, scroll spy, save/resume, recap links, video facade without iframe until Play, Play embed and fallback, offline facade, walkthrough, pane close; 390 px audit clean.
- projects: 32/32 covering wrong code failing with real hints, example passing, test-backed milestones, completion waiting for self-check, portfolio, persistence after reload, Godot self-check completion, Stop on an endless loop; 1440/1024/390 px no overflow.
- revision-2: 55/55 covering dashboard, full review session to summary, session logging, mini-project unlock/completion, skill map; 390 px fit.
- arcade: 78/78 covering typo search, no-result and clear, Hard filter, a full round saved with matching score and best, milestone, suggestion; 390 px fit.
- ai-tutor: lesson tutor chip/bar, why-wrong hidden until a wrong answer, level switching persisted, grounded Hint, Why-wrong citing the learner's answer, Stop ending the answer with "Stopped by you.".
- layout-fixes: before/after measurements with the real Refine panel open; Settings jumps; search "E"/"loops" marks; route sweep at 1280/1024/390; screenshots viewed.

## 3.1 Audit follow-up fixes (added after the single audit, 2027-01-01)

- **Project edits clear stale checks:** `hasCheckEvidence` / `invalidateChecks` / `completionIsCurrent` in `js/learning/projects-data.js`; `js/views/projects.js` clears stored tests, completion and `testedCode` on any code change, saves `testedCode` on a check, and never treats a record as complete when the saved code differs from the tested code. `hasCheckEvidence` counts only a stored `true` result, `attempts > 0` or completion, so a fresh hydrated all-false test map keeps the check panel quiet until a check really runs. Unit tests cover fresh record, pass → edit → cleared → re-check.
- **Shape setting default:** `settings.shape` now has default `"balanced"` and normalisation in `js/state.js`; older saves derive the shape from `corner`.
- **Has-project filter:** projects list real `lessonIds`; the catalogue exposes `hasProject` (19 lessons) and the Learning home shows a **Has project** chip. All 59 lessons have a curated video pick, so the tested `video` filter is kept in the module but no visible chip is shown (it would not narrow the list).
- Re-run after these changes: `npm test` 454/454 (71 tests across the six new learning test files), `test:refine6` pass, `test:lessons` pass, `npm run test:ui` 236/236 source and dist, `npm run test:refine6-ui` 114/114 source and dist, 0 console errors, 0 external requests.

## 4. Lead screenshot review (1280×800, headless Edge)

Viewed: Learning home, Learning search results ("variabls"), Projects home, project workspace, Revision dashboard, Progress records, Arcade lobby, Settings top, Settings scrolled, global search with "E", lesson scrolled (`#/lesson/G01`) without the licence dialog. No overlap or blank column seen. The Refine-open scrolled lesson was measured and viewed by the layout sub-agent with the licence unlocked (the preview shim has no licence key, so the lead's run showed the licence dialog instead of the panel).

## 5. Not covered

- Live AI model replies through the new tutor prompt (no model or network in this environment); only offline and mocked paths were run. Connected and local-LLM tutor replies are untested here.
- Real Godot editor execution (the projects workspace states that Godot runs on the learner's PC).
- Formal accessibility audit or screen-reader testing; accessibility was checked by keyboard paths, focus handling, contrast maths and automated overflow checks only.
- Installed-app click-through after packaging; release feed and HTTPS checks are recorded in the release section.

## 6. Release 2.8.0 Ivy packaging and deploy (lead, 2027-01-01)

- `npm run app:installer`: exit 0; `Code Companion Setup 2.8.0.exe` 22,802,668 bytes (SHA-256 `7ed924ac…30c29b`), portable exe 20,283,392 bytes (`4f15add2…7bfe2c`), zip 12,049,934 bytes (`31bd4f37…cc11ab`).
- `python scripts/release-feed.py --package exe`: feed `latest.json` 1,627 bytes SHA-256 `f6328833…2f5088` (version 2.8.0, codename Ivy, sizeBytes 22,802,668), release page 5,533 bytes SHA-256 `7b0399a0…43063d9`.
- Preview deploy `1db71dd8-beaf-45ca-96f5-a77c89454a26` (2027-01-01 17:19:30–17:19:32 UTC), preview `published: true` (replaced the first 2.8.0 build `2ae632c7-dd24-403b-9bd2-133a6b72f444`).
- HTTPS: feed 200 and hash matches local; page 200 and hash matches local; installer download 200, 22,802,668 bytes, hash matches the local exe; old 2.7.0 and 2.6.6 setup links return 404.
- Browser follow-up: **Has project** chip returned 19 lessons; editing a completed project in the editor cleared stored tests, completion, `completedAt` and `testedCode` and removed the Completed badge.
- Remaining limits: live model replies and latency were not measured; Godot project is guided only; installed NSIS app was not launched; preview only (no production publish); no formal WCAG audit.
