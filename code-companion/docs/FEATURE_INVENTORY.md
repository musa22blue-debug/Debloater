# Code Companion — feature inventory (2.7.0)

Real feature modules found in the repository, with where they live and the evidence
that they work. "Unit" = `npm test` / `npm run test:refine6` test files under `tests/`.
"UI" = headless Edge checks in `scripts/verify-ui.mjs` (236 checks) and
`scripts/verify-refine6.mjs` (114 checks). The lead runs the final source and `dist/`
UI checks and the release build after all 2.7.0 edits.

| Feature | Where | Status | Evidence |
|---|---|---|---|
| Accounts, roles and recovery | `src-tauri/src/auth.rs`, `vault.rs`, `crypto.rs`; `js/cc/auth.js`, `gate-core.js` | Working | Argon2 password hashing, password rules, recovery codes, owner/member roles, lockout; `tests/cc-gate.test.mjs`, `tests/licence.test.mjs`, Rust `cargo test` (59 passed, 1 ignored at 2.6.6). |
| Refine AI licence gate | `js/cc/licence-core.js`, `js/licence.js`, `js/views/licence.js` | Working | Key validation, terms, owner approval grants, support requests; `tests/licence.test.mjs`, `tests/startup.test.mjs`. |
| Startup system check | `js/cc/startup.js`, `startup-core.js`, `js/cc/build-integrity.js`, Rust `commands.rs` (`startup_hashes`) | Working | 5 local checks; 14 scripts hashed; shell hashes from Rust; browser fetch fallback; `tests/startup.test.mjs`; UI check "Run check again". |
| Piracy test simulation | `js/cc/piracy-core.js`, `js/views/admin-tests.js`, `detected.js`, `admin.js` | Working | 7 in-memory scenarios against the app's own detectors; cases saved locally (max 25); `piracy.detected` audit entry; hidden `#/detected` page; `tests/piracy.test.mjs` (11 tests); UI checks. |
| Course and lessons | `js/views/course.js`, `lesson.js`, `js/data/lessons/m1–m8.js`, `index.js`, `course.js` | Working | 44 lessons in 8 modules; `npm run test:lessons`: 179/179 code outputs match, 44/44 practice solutions, 103/103 checks; `tests/learning.test.mjs`, `tests/regression.test.mjs`. |
| Godot track and practice | `js/views/godot.js`, `godot-practice.js`, `js/data/godot.js`, `godot-content.js` | Working | 4-rung ladder, practice tasks with check progress and copy, docs/videos links. UI route checks. |
| Python playground | `js/views/playground.js`, `js/editor.js`, `js/runner.js`, `assets/pyodide/` | Working | Offline Python 3.12.1 via bundled Pyodide 0.26.4; UI checks report offline Python 2/2; domain `code-companion.local` in `js/refine6/research.js` is the local preview origin. |
| Byte Arcade | `js/views/arcade.js`, `js/data/arcade.js` | Working | 9 modes (Output Hunt, Bug Hunt, Term Rush, …) with topics and explanations; UI route checks. |
| Revision (homework) | `js/views/homework.js`, `js/data/homework.js` | Working | 10 assignments, status filters with real counts, rubric points; UI route checks. |
| Timetable and focus timer | `js/views/timetable.js`, `js/focus.js` | Working | Week day toggles, lesson picks, plan %, focus timer ring; UI route checks. |
| Progress, XP and mastery | `js/views/progress.js`, `js/mastery.js`, `js/state.js` | Working | Level/XP, streak, skills, heatmap, review queue, badges; stored in local state (`code-companion.v1`). |
| Settings and appearance | `js/views/settings.js`, `js/sound.js`, `js/state.js` | Working | Light/dark/system themes, 6 accents, backgrounds, typefaces, glass slider, eye saver, sounds, density; persisted in settings. |
| Search overlay | `index.html`, `js/app.js`, data modules | Working | Client-side search over lessons, Godot, revision and glossary; keyboard `/` or `Ctrl+K`, filters, arrow/Enter navigation; UI checks. |
| Help and glossary | `js/views/help.js`, `js/app.js` (quick guide) | Working | FAQ accordion with Expand/Collapse all, glossary count/filter, shortcuts and error tables. |
| Refine AI 6 studio | `js/refine6/*`, `js/refine.js`, `assets/refine6.css`, Rust `local_ai.rs`, `refine.rs` | Working | 8 tabs; local engine (llama.cpp worker via `native-service.js` + `local_ai.rs`), optional OpenAI/OpenRouter providers, knowledge base, research, tools, memory, training, 59-item benchmark; `tests/refine6-*.test.mjs` (206 passed at doc time), UI 114 checks. |
| AI intent routing and honesty | `js/refine6/router.js`, `identity.js`, `prompt.js`, `tool-policy.js`, `research.js`, `context.js`, `agent.js` | Improved in 2.7.0 | 6 new regression tests in `tests/refine6-routing-polish.test.mjs`; see `AI_QUALITY_REPORT.md`. |
| Local model management | `js/refine6/local-engine.js`, `providers.js`, `hardware.js`, Rust `local_ai.rs` | Working | Download/load/unload/remove/touch commands; model dir under app data (`models/`); hardware assessment from real RAM/threads (`hardware.js`). |
| Refine AI licence gate | `js/licence.js`, `js/cc/licence-core.js`, `tests/licence.test.mjs` | Working | Keeps Refine AI locked when startup check fails (`startupTamperReason`). |
| Admin area | `js/views/admin.js`, `admin-tests.js`, `hacklab.js`, `hacklab-core.js`, `system-check.js`, `updatecenter.js`, Rust `admin.rs`, `security.rs` | Working, extended in 2.7.0 | 8 tabs; people search, activity filters/copy, tests stats/copy case, support copy, backups, Security Lab real checks, copy report/info, roving-tabindex tabs. `tests/cc-admin.test.mjs`, UI 236 checks. |
| In-app updater | `js/cc/updater.js`, `js/views/updatecenter.js`, `updatecenter-core.js`, Rust `updates.rs` | Working (preview feed) | Feed URL `code-companion-updates-57erjf-preview.freebuff.site/updates/latest.json`; SHA-256 verification; download and install via `update_check` / `update_download` / `update_install`. Not the Tauri updater plugin (see `RELEASE_REFERENCES.md`). |
| Release feed site | `updates-site/` (`worker.mjs`, `public/`, `deploy.json`) | Working | Static worker serving `/updates/latest.json`, release page, setup exe, icon; deployed to preview environment by the lead. |
| UI polish layer 2.7.0 | `assets/cc-shell-27.css`, `cc-general-27.css`, `cc-learning-27.css`, `cc-admin-27.css`, `assets/refine6.css` new layer | New | Token-based override layers loaded after base CSS; light + dark, narrow widths, `prefers-reduced-motion`. |
| Build and integrity pipeline | `scripts/build-app.mjs`, `build-integrity.mjs`, `make-installer.mjs`, `release-feed.py`, `verify-*.mjs`, `cargo.mjs` | Working | `dist/` copy + 14-file manifest, NSIS setup, feed packager, UI and lesson verifiers. |
