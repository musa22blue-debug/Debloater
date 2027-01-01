# Code Companion — screen and surface inventory (2.7.0)

This lists every real screen, route, panel and overlay found in the repository. It is
based on `js/app.js` (`ROUTES`), `index.html`, `js/views/*`, `js/refine6/studio-helpers.js`
(`STUDIO_TABS`), `js/views/admin.js` (`TABS`) and `js/cc/auth.js`. No screen is invented.

## Stack (confirmed from the code)

- **Desktop shell:** Tauri v2 (Rust). `src-tauri/Cargo.toml`: `tauri = "2.13"`,
  `tauri-build = "2.8"`, `rust-version = "1.77"`; `tauri.conf.json` bundles `nsis` only,
  per-user install, product `Code Companion`, identifier `com.codecompanion.app`.
- **Frontend:** plain ES modules and static HTML/CSS in `index.html`, `js/`, `assets/`.
  No npm dependencies and no bundler (`package.json` has no `dependencies` or
  `devDependencies`). `scripts/build-app.mjs` copies the files to `dist/` and refreshes
  `js/cc/build-integrity.js` (14 hashed scripts).
- **Backend:** Rust modules in `src-tauri/src/`: `lib.rs`, `commands.rs`, `core.rs`,
  `auth.rs`, `vault.rs`, `crypto.rs`, `refine.rs`, `local_ai.rs`, `updates.rs`,
  `security.rs`, `zipx.rs`, `paths.rs`, `prefs.rs`, `error.rs`, `main.rs`.
- **Offline Python:** bundled Pyodide 0.26.4 (Python 3.12.1) in `assets/pyodide/`.

## Gates before the main window

| Surface | Code | Purpose |
|---|---|---|
| Loading / system check screen (`#boot`) | `index.html`, `assets/boot-restore.js`, `assets/boot-fallback.js`, `js/cc/startup.js`, `js/cc/startup-core.js` | Runs five local checks (app files, desktop shell, licence data, local vault, this PC) and paints the result. |
| Sign-in / create account / recovery screen (`#ccGate`) | `js/cc/auth.js`, `js/cc/gate-core.js` | Account gate before the workspace: sign in, first owner account, add accounts, recovery code reset. |
| Refine AI licence screen (`#ccGate` when locked) | `js/licence.js`, `js/cc/licence-core.js`, `js/views/licence.js` | Key entry, terms agreement and lock reason when the licence or startup check fails. |
| What's-new dialog | `src-tauri/src/lib.rs` (`CURRENT_NOTES`), `js/app.js` | Shows the release notes once per version. |

## Hash routes (`ROUTES` in `js/app.js`)

| Route | Nav | View file | What the screen does |
|---|---|---|---|
| `#/home` | Home | `js/views/home.js` | Dashboard: greeting, level and XP ring, study streak, week bars, goal panel, continue/mission cards, quick tools. |
| `#/course` | Course | `js/views/course.js` | Course library: 8 modules, 44 lessons (`js/data/lessons/`), continue-learning hero, lesson search, module/status filters, progress. |
| `#/godot` | Godot track | `js/views/godot.js`, `js/views/godot-practice.js` | Godot 4 track ladder (current rung marked), practice list with done-state and copy, docs/videos links (`js/data/godot.js`). |
| `#/lesson/:id` (`#/lesson?id=…`) | Course | `js/views/lesson.js` | Lesson reader: reading-progress bar, journey steps, goals, big idea, code samples and output, quiz with progress pill, notes/journal, practice, mark complete. |
| `#/playground` | Playground | `js/views/playground.js`, `js/playground-input.js`, `js/editor.js`, `js/runner.js` | Python playground running in bundled Pyodide: code editor, examples/snippets, overwrite confirmation, run/stop, output. |
| `#/arcade` | Arcade | `js/views/arcade.js`, `js/data/arcade.js` | Byte Arcade: 9 game modes (Output Hunt, Bug Hunt, Term Rush, …) with topic picker and explanations. |
| `#/revision` and `#/homework` | Revision | `js/views/homework.js`, `js/data/homework.js` | Revision: 10 assignments with status filters (All / Not started / In progress / Passed), rubric points, next-assignment highlight, status line. |
| `#/timetable` | Timetable | `js/views/timetable.js`, `js/focus.js` | Weekly study planner (day toggles, lesson picks, week chips, plan percentage) and focus timer with ring. |
| `#/progress` | Progress | `js/views/progress.js`, `js/mastery.js` | XP/level hero, skills, activity heatmap, review queue, badges with real progress, first-lesson empty-state callout. |
| `#/settings` | Settings | `js/views/settings.js`, `js/views/system-check.js`, `js/views/updatecenter.js` | Appearance (vibes, theme, accent, background, typeface, glass), eye saver, sounds, account, data, system check card, update card; scroll-spy section nav. |
| `#/licence` | Settings | `js/views/licence.js` | Refine AI licence page: status chips (terms agreed / unlocked), key, support. |
| `#/help` | Help & glossary | `js/views/help.js` | How the app works, FAQ accordion with Expand/Collapse all, glossary with live count and filter, shortcuts table, error table. |
| `#/admin` | Admin (owner) | `js/views/admin.js` and tab modules | Owner-only private area with 8 tabs (below). Hidden from non-owners (`#navAdmin` hidden). |
| `#/detected?case=CC-XXXXXX` | — (hidden) | `js/views/detected.js` | Hidden detection page opened only from a caught piracy simulation case. Guard: needs an owner session and a caught case for that id, else redirects to `#/home`. Shows person, account, device, detector evidence, case id, copy-case button. Not in any menu. |

## Admin tabs (`TABS` in `js/views/admin.js`)

| Tab | Code | Contents |
|---|---|---|
| Overview | `js/views/admin.js` (`renderOverview`) | Real counts (accounts, audit entries, cases, support), quick actions (run piracy tests, licence support inbox), system summary. |
| People | `js/views/admin.js` (`renderPeople`) | Account list with search (`Showing X of Y`), add account, reset password, set role, delete account. |
| Security Lab | `js/views/admin.js` + `js/views/hacklab.js`, `hacklab-core.js`, Rust `security.rs` | Real security checks (`security_run`, `security_last`) against the app's own Rust code: password hashing, rules, lockout, vault, zip and more (22 named checks in `security.rs`). |
| Tests | `js/views/admin-tests.js`, `js/cc/piracy-core.js` | Seven simulated pirated-app scenarios (cracked-file, wiped-manifest, forged-shell, preview-hook, swapped-key, forged-approval, unlock-bypass), run one or all; real stats strip; copy latest case; clear cases; saved case list linking to the hidden page. |
| Updates | `js/views/updatecenter.js`, `updatecenter-core.js`, Rust `updates.rs` | Update state, check/download/install, feed preferences, copy-info. |
| Backups | `js/views/admin.js` (`renderBackups`) | Create backup (`owner_backup_create`, zip in Rust `zipx.rs`), list and open data folder. |
| Support | `js/views/admin.js` (`renderSupport`) | Licence support inbox from local storage, copy open requests. |
| Activity | `js/views/admin.js` (`renderActivity`) | Audit log with tone filter chips (All / OK / Notice / Failed with real counts), text filter, copy shown, live count. |

## Refine AI surfaces

| Surface | Code | Contents |
|---|---|---|
| Side panel / dialog host | `js/refine.js`, `index.html` (`#refineRoot`, `#refineScrim`) | Opens Refine AI from sidebar, topbar and `Alt+R`; hosts the studio shell. |
| Studio shell (`r6-root`) | `js/refine6/studio.js`, `studio-helpers.js`, `assets/refine6.css` | Header, model/status pill, mode segments, toggles, tab strip, close button. |
| Studio tabs (`STUDIO_TABS`) | `js/refine6/studio-helpers.js` | `chat`, `models`, `knowledge`, `research`, `tools`, `memory`, `train`, `bench`. |
| Chat | `studio.js` | Conversation list, welcome state with engine-status row and starter cards, messages, code windows with copy, citations, composer with attachments and send/stop, "Latest" jump button. |
| Models / Knowledge / Research / Tools / Memory / Train / Benchmarks | `studio.js`, `js/refine6/{providers,local-engine,native-service,kb,kb-parse,research,research-extract,tools,tool-policy,memory,training,benchmark,bench-suite,attachments,conversation,context,identity,prompt,agent,router,hardware,settings}.js` | Local engine (load/unload/download/touch via Rust `local_ai.rs`), optional remote providers, knowledge base parsing, web research with sources, tool list and policy, memory store, training probe, 59-item benchmark runner. |

## Shell & overlays (`index.html`, `js/app.js`)

- Title bar (`.cc-titlebar`) with window buttons and version/codename tag.
- Sidebar: brand, grouped nav links, counts/badges, Refine AI button, level card,
  account button; edge collapse toggle (`#sidebarToggle`, `Ctrl+B`), mobile drawer.
- Top bar: menu button (narrow), breadcrumbs, focus chip, search trigger, Refine AI
  button, eye-saver toggle, help button, streak chip; `.is-scrolled` shadow state.
- Search overlay (`#searchOverlay`): search field, filters, results, keyboard footer.
- Quick guide overlay (`#helpOverlay`).
- Toasts (`#toasts`), modal root (`#modalRoot`), update root (`#updateRoot`), eye-saver
  overlay, skip link.
- Non-route view modules: `js/views/system-check.js` (Settings card), `updatecenter.js`
  (Admin + update root), `godot-practice.js`, `track-switch.js`, `hacklab.js`.

## Data modules (`js/data/`)

`course.js` (modules, skills, docs, videos), `lessons/` (m1–m8 + `index.js`, 44
lessons), `godot.js`, `godot-content.js`, `homework.js` (10 assignments), `arcade.js`
(9 modes), `challenges.js`, `drills.js`, `lesson-guides.js`, `lesson-docs.js`,
`lesson-videos.js`, `schema.js`, `tracks.js`, `offline-common.js`, `offline-words.js`.
