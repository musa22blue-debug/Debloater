# Code Companion — interaction audit (2.7.0)

Controls discovered by reading `index.html`, `js/app.js`, `js/views/*.js`,
`js/refine6/studio.js`, `js/cc/auth.js` and `scripts/verify-ui.mjs` /
`scripts/verify-refine6.mjs`. Each row records the behaviour found in the code and how
far it is covered. Automated coverage is honest: the UI checks render every route, drive
several flows and audit overflow at 1280 px and 390 px, but they do not click every
button. "Code-only" means the handler was reviewed and syntax-checked, not clicked.

## Shell, sidebar, navigation and overlays (`index.html`, `js/app.js`)

| Control | Behaviour (from code) | State / feedback | Coverage |
|---|---|---|---|
| Sidebar nav links (`data-nav`) | Hash-route to each screen; active link marked by router. | Saved route in hash; active highlight. | UI checks (routes + active state). |
| Sidebar collapse toggle (`#sidebarToggle`, `Ctrl+B`) | Toggles compact rail; persists `code-companion.sidebarCompact`; updates `aria-label`/`aria-expanded`. | localStorage; tooltip labels in rail. | UI checks (expanded and collapsed screenshots). |
| Sidebar tooltips | Show label next to hovered/focused nav item only when compact at wide width. | DOM tooltip. | Code-only. |
| Mobile menu (`#menuBtn`) / scrim | Opens drawer (`#sidebar.open`), closes on scrim/Escape/nav. | CSS class. | Code-only (390 px overflow audited). |
| Brand link | Goes to `#/home`. | Route change. | UI checks. |
| Refine AI buttons (`#refineSideBtn`, `#refineBtn`, `Alt+R`) | Open the Refine AI panel/dialog; `aria-expanded` updated. | Panel state. | UI checks (Refine studio). |
| Search trigger (`#searchBtn`, `/`, `Ctrl+K`) | Opens search overlay; input filters results by category; ↑/↓ move, Enter opens, Esc closes, clear button. | Live summary "N results". | UI checks. |
| Eye-saver button (`#eyeBtn`) | Toggles eye-saver overlay; `aria-pressed`. | Setting persisted. | UI checks/code. |
| Help button (`#helpBtn`) | Opens quick-guide modal. | Overlay. | UI checks. |
| Keyboard shortcuts | `/` or `Ctrl+K` search, `Ctrl+B` sidebar, `Alt+R` Refine, arrows in tabs/search, Esc closes overlays. | As coded in `js/app.js`. | Code-only (documented in Help). |
| Toast container (`#toasts`) | `toast()` adds cards with enter/exit animation, auto-dismiss. | Live region. | UI checks (console errors 0). |
| Top bar scroll state | `syncTopbarState()` adds `.is-scrolled` after scroll/route render. | CSS class. | Code-only. |

## Gates (`js/cc/auth.js`, `js/cc/startup.js`, `js/licence.js`)

| Control | Behaviour | State / feedback | Coverage |
|---|---|---|---|
| Sign in / create account / recovery forms | `auth_login`, `auth_register`, `auth_recover` Rust commands; password reveal button; strength meter; recovery-code save/download. | Session token; error text in form. | UI checks (gate pass) + unit tests. |
| Startup check screen (`#boot`) | Five rows painted live; fail shows reload; startup report kept for Settings. | `window.__ccStartupReport`. | UI checks (5 rows, rerun). |
| Licence key form | Validates `CCAI-…` key, terms checkbox, saves to licence store; requests approval. | Local storage + Rust session. | Unit `licence.test.mjs`; UI. |

## Home, Settings, Help, Progress, Timetable

| Screen | Control | Behaviour | Coverage |
|---|---|---|---|
| Home | Continue / mission / track / quick-tool cards and links | Navigate to lesson, course, practice, revision, playground; goal ring uses real XP. | UI render; links code-only. |
| Settings | Vibe tiles, theme / accent / background / font / glass buttons and sliders | `setSetting()` updates state, applies `data-theme`/`data-accent`/`data-bg`, persists; auto theme follows system. | UI checks (settings interactions), `tests/regression.test.mjs`. |
| Settings | Switches (eye saver schedule, sounds, density, motion) | Persist boolean/enum; `aria-checked` set from real state (2.7.0 fix). | UI/code. |
| Settings | Jump nav | Scroll-spy buttons scroll to section and mark active pill (cleanup on unmount). | Code-only. |
| Settings | System check card "Run check again" (`[data-startup-run]`) | Re-runs startup checks in place, 5 rows. | UI checks. |
| Settings | Update card / account / data actions | Opens update centre / account dialogs / data folder. | UI checks partial; code. |
| Help | FAQ accordion, Expand all / Collapse all | Toggle open state; buttons wired in 2.7.0. | Code-only. |
| Help | Glossary filter + count, Esc clears | Filters terms; live `N of M terms`. | Code-only. |
| Progress | Start lesson 1 / Plan a week links; badge cards | Navigate; badges show real counts (2.7.0). | UI render; code. |
| Timetable | Week day toggles, lesson checkboxes, track switch, focus timer start/pause/reset | Re-render keeps chips, plan %, finish date and stats in sync; focus returns to the same button (2.7.0 fix); timer uses `js/focus.js` and cleans up interval. | UI render; code-only for clicks. |

## Learning screens

| Screen | Control | Behaviour | Coverage |
|---|---|---|---|
| Course | Lesson search (`#courseSearch`), module filters, status filters, clear filters | Live filter across titles, blurbs, goals, terms, modules; Enter opens first result, Esc clears; shows result count and empty state (2.7.0). | UI render; code-only typing. |
| Course | Continue-learning hero, lesson cards | Go to next lesson / chosen lesson; mastery ring from real progress. | UI render. |
| Lesson | Journey steps, Mark complete, quiz options, Retry, practice Run, copy code, notes save, next/prev | Quiz answers update progress pill and feedback (2.7.0); "Ran an example" is ticked only after the Run button is pressed (2.7.0 fix); completion saved per account. | Progress reported in UI checks (practice 44/44, `#quizProgress`). |
| Lesson | Reading progress bar (`#readBar`) | Scroll listener updates `scaleX`; removed on unmount. | Code-only. |
| Godot / Godot practice | Ladder links, practice Check, Copy | Navigate; check answers update progress bar and done state; copy shows "Copied". | UI render; code-only. |
| Playground | Editor + Run / Stop, example/snippet picker, Clear, Copy | Runs code in bundled Pyodide; asks before an example overwrites edited unsaved code (2.7.0); output/errors shown. | UI checks offline Python 2/2. |
| Arcade | Topic picker, mode cards, answer options, next/retry | Game logic in `js/views/arcade.js` + `js/data/arcade.js`; explains each answer. | UI render; code-only. |
| Revision | Status filter chips (All / Not started / In progress / Passed), assignment rows, rubric | Filters with real counts; next assignment highlighted (2.7.0). | UI render; code-only filters. |

## Admin (`#/admin`, owner only)

| Tab | Control | Behaviour | Coverage |
|---|---|---|---|
| Tabs | Tab buttons | Roving tabindex, ArrowLeft/Right/Home/End switch tabs; scrollable rail on narrow screens; dynamic import mounts tab (2.7.0). | UI checks (8 tabs). |
| Overview | Quick actions | Open Tests tab (shows saved case count), open Support (open request count). | UI checks/code. |
| People | Search, Add account, Reset password, Set role, Delete | Search filters accounts by name/username/role with "Showing X of Y" (2.7.0); actions call Rust `owner_*` commands; confirm dialogs for destructive actions. | Unit `cc-admin.test.mjs`; UI partial. |
| Security Lab | Run checks | `security_run` -> `SecurityReport` list; `security_last` loads previous. | Unit + UI. |
| Tests | Run one (`data-piracy-run`), Run all, Clear cases, Copy latest case, case links | 7 scenarios run in memory; caught cases saved (max 25), audit `piracy.detected`, redirect to hidden page; stats strip from stored cases (2.7.0). | `piracy.test.mjs` (11); UI checks. |
| Updates | Check / Download / Install / preferences / Copy info | Calls `update_*` commands; status, progress and errors shown. | Code; unit tests for core logic. |
| Backups | Create backup, open data folder | `owner_backup_create` builds zip via Rust `zipx.rs`; latest backup pill from real data (2.7.0). | Code-only (Rust tests cover zip). |
| Support | Copy open requests | Copies open support requests as plain text (2.7.0). | Code-only. |
| Activity | Tone chips, text filter, Copy shown | Filters audit entries with real counts; copy uses plain-text report; entry without `ok` shows OK (2.7.0 fix). | Code-only. |
| Hidden detected page | Copy case, links | Copies case report; guard redirects non-owner or unknown case. | UI checks. |
| System check card | Copy report | Copies text report of last startup check (2.7.0). | Code-only. |
| Licence page | Copy / status chips | Shows real terms/unlocked state (2.7.0 chips). | UI checks. |

## Refine AI 6 studio (`js/refine6/studio.js`)

| Control | Behaviour | Coverage |
|---|---|---|
| Tabs (`chat` … `bench`) | 8 role=tab buttons switch panels; keyboard arrows; panels `r6-panel-*`. | UI 114 checks. |
| Composer textarea | Auto-grows 46–200 px, Enter sends, Shift+Enter new line; send disabled when empty; Stop while streaming. | UI checks send flow; auto-grow code-only. |
| Image attach button | File picker, size/type checks, chip preview, remove. | Unit `refine6-attachments.test.mjs`; UI checks. |
| Model/status pill, mode segments, toggles, New chat | Reflect real engine/provider state; toggles change request options. | UI checks. |
| Starter cards | Send the starter prompt (`data-text`). | UI checks. |
| Message actions: Copy, Retry | Copy message text (honest failure toast if clipboard blocked); Retry re-sends. | UI checks; copy success not testable headless. |
| Code window Copy (`copy-code`) | Copies code block content; shows "Copied" or "Could not copy". | Code-only (clipboard blocked in headless Edge). |
| "Latest" jump button | Appears when the reader scrolled up during streaming; returns to bottom. | Code-only. |
| Models tab | Load/unload/download/remove local model, provider key fields, test connection. | UI checks + unit tests. |
| Benchmarks / Knowledge / Research / Tools / Memory / Train tabs | Run benchmark, add/search knowledge, research with sources, tool list, memory list, training probe. | UI 114 checks + unit tests. |

## What was not exercised automatically

- Clicking every button on every screen; clipboard success (headless Edge denies
  clipboard permission); true streaming with a real model in the studio; timetable
  ticking, help Expand all, homework filters, course search typing, playground overwrite
  dialog, admin copy/filter clicks, activity/people filters: these were checked by code
  reading and syntax check only (see `APP_AUDIT.md` and `RELEASE_CHECKLIST.md`).
- Installed Tauri window interactions (titlebar, updater install, native dialogs):
  covered by Rust tests and a hidden Tauri probe in earlier releases; the final 2.7.0
  installed app check is recorded in `RELEASE_CHECKLIST.md`.
