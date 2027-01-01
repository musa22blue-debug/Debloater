# Code Companion

A local-first desktop study studio for Python and Godot, built with Rust and Tauri 2.
It replaces the old browser-only Python Studio with a real Windows app: its own icon and
title bar, local accounts with onboarding on first launch, a verified update feed with a
"Software update" window, an owner-only Security Lab and a set of new appearance options.
All learning tools are still here: 89 guided lessons (44 Python and 45 Godot), a real
Python playground, nine Byte Arcade games, revision with spaced-repetition flashcards and
graded assignments, Refine AI and a study timetable.

Version 2.9.0, codename **Jasper**, channel `stable`, platform `windows-x64`.

## What is new in 2.9.0

- **Godot Learning 2.0.** The Godot/GDScript track is rebuilt as 45 lessons in six stages
  (Foundations, GDScript Foundations, Game Behaviour, Game Systems, Practical Game
  Development, Independent Creation). G01–G15 keep their ids and saved progress; 30 new
  lessons (G16–G45) add 190 independent exercises (including a separate `create`
  write-code task in every new lesson), guided practice with checks, worked GDScript 4.5
  examples, common-mistake debugging notes, concept diagrams that match each topic and
  "What to remember" recaps. Ticking all practice checks updates lesson journey progress
  and the finish checklist immediately.
- **Godot home and lesson experience.** A six-stage path, next lesson, real evidence
  tiles, topic filters, inline search, project links and revision focus. Each lesson has
  one primary click-to-load video with honest metadata, offline and error fallback, and
  lists any extra picks under the primary.
- **Videos and docs.** 71 video picks cover all 45 lessons: 40 new G16–G45 picks were
  verified at description level (16 picks use chapter timestamps verified from the video
  description, including the new G04 primary), and existing G01–G15 picks were kept from
  the catalogue without re-checking in this pass (G04 now starts with the Godot 4
  Brackeys Variables chapter, with two older alternates). Sources and limits are recorded
  in `docs/GODOT_VIDEO_AUDIT.md` and `docs/GODOT_REFERENCES.md`.
- **Ten Godot projects.** A ladder from My First Godot Scene to an Independent Game
  Challenge with real `project.godot`, `.tscn`, `.gd` and `.tres` files, milestones,
  hints, save and resume, and a ZIP pack. Nine projects have static GDScript checks;
  `g-player` is checklist-only. Godot does not run inside the app.
- **Tutor, revision, Arcade and skills.** A Godot-aware tutor with four hint levels,
  quick actions and an error analyser. The Godot project workspace sends the saved edited
  GDScript copy, an optional pasted Godot error and static-check failure reports into
  tutor context. 7 Godot revision mini-projects and grounded revision items; 68 Godot
  Arcade items in all nine modes; 23 Godot skills with cautious labels. The local model
  answers 99/99 evaluation cases and the full course question bank (1943/1943 exact,
  2673/2673 paraphrases).
- **Docs and checks.** `docs/GODOT_CURRICULUM.md`, `GODOT_REFERENCES.md`,
  `GODOT_VIDEO_AUDIT.md` and `AI_PERFORMANCE_REPORT.md`, plus
  `tests/godot-curriculum.test.mjs`. Headless UI checks now cover a Godot lesson flow and
  a Godot project workspace flow (275 checks on source and dist). Full test numbers are in
  `docs/LEARNING_TEST_REPORT.md`.
- **Limits.** Godot code and projects are validated statically, not executed in the app.
  Godot lesson pages have no code editor, so code or errors there are typed into the
  tutor chat. Live model latency and side-panel token streaming were not measured or
  added. The 2.9.0 installer and preview feed were built and deployed to the preview
  update site (unsigned; production stays unpublished). The 2.8.0 Ivy release facts
  below remain as history.
- Version 2.9.0 Jasper.

## What was new in 2.8.0

- **Learning home and search.** A new Learning page (`#/learn`) has live lesson search across
  titles, outcomes, objectives and terms (exact, partial, fuzzy and concept search), subject,
  level and length filters, keyboard navigation and explainable next-step recommendations.
  Continue learning, revision, explore subjects, projects and progress cards use real saved state.
- **Lessons.** An "In this lesson" section navigator with scroll spy and previous/next buttons,
  saved resume position, an end-of-lesson recap tied to the objectives with a next step, and an
  honest video pane: click-to-play facade, source link, offline notice, fallback links and the
  written walkthrough always available.
- **Projects.** Eight projects (seven runnable Python projects with staged instructions,
  milestones, real code execution and test-case validation, plus one guided Godot project marked
  as not runnable here), a workspace with editor, input, output, hints, comparison example,
  save and resume, and a portfolio of only genuinely completed work.
- **Revision 2.0.** Completing a lesson schedules grounded revision items at 1, 3, 7, 16 and 35
  days. Review sessions mix recall, understanding, application and practical items with
  confidence chips, rubric feedback and one retry; mini-projects and separate records (lesson
  completion, revision, projects, assessments, demonstrated skills) never overwrite lesson completion.
- **Real progress.** A skill map for Python Foundations and the Godot track with prerequisite
  edges and cautious labels (Not started, Learning, Practising, Demonstrated, Needs revision)
  from real evidence, plus a progress-over-time graph drawn only from real history.
- **AI tutor.** Lesson-aware tutor context (lesson, section, objectives, last answer, mistakes),
  tutor quick help (Explain simply, Another example, Hint, Why is this wrong?, Break down,
  Difficult words, Practice question, Challenge), Simple/Standard/Detailed levels, offline
  grounded replies and a real Stop button (no fake Pause control).
- **Arcade.** Search, difficulty chips, personal bests saved from real rounds, honest scoring
  based on correct answers (wrong tries cost score), milestone summary and suggested practice;
  all nine games stay playable.
- **Layout fixes and shape.** The sidebar stays pinned and the collapse arrow stays on its edge
  while the page scrolls, including with the Refine panel open; Settings uses a clear
  single-column layout with an opaque sticky section bar; search highlights keep normal letter
  spacing; the new Shape option (Sharp, Balanced, Rounded) applies live and is saved.
- **Docs and checks.** Six new Learning 2.0 unit test files (`npm run test:learning`) and the 11
  `docs/LEARNING_*.md` documents. Test numbers are in `docs/LEARNING_TEST_REPORT.md` and the
  2.8.0 section of `docs/REFINE_AI_6_REBUILD.md`.
- **Limits.** Tutor replies from the local or connected model need that model; the offline tutor
  uses lesson objectives, terms and practice hints only. Godot projects are guided checklists
  because Godot does not run in the workspace. YouTube embeds load only after a click.
- Version 2.8.0 Ivy.

## What was new in 2.7.0

- **A full visual polish pass across the whole app.** The sidebar now has an accent active tile and indicator, a redesigned edge collapse arrow with hover and focus feedback, cleaner group labels, hover lift on icon tiles and tooltips that stay readable in the compact rail. The top bar, search overlay, quick-guide modal, toasts and page transitions got the same treatment: softer cards, real hover and press states, short entrance motion that respects the reduced-motion setting, and clear keyboard focus rings. Every new style uses the existing theme tokens, so light, dark and all eight vibes stay consistent.
- **Every screen was inspected and refreshed.** Home, Settings, Help, Progress and Timetable share new header pills, stat tiles, empty states and focus styling. Settings gains a sticky section bar that highlights the current group; Help adds Expand all / Collapse all and a live glossary count; Progress shows real badge progress; Timetable ticks now update the plan summary at once. Course adds a Continue learning card and live lesson search; Lesson adds a reading progress bar, quiz progress and an honest "Ran an example" tick; Revision adds status filters; Playground asks before an example overwrites your own code and reports when a copy succeeds.
- **Refine AI 6 studio refreshed.** The chat has a lighter shell, welcome cards with real engine status, styled assistant and user cards, code windows with a language label and working Copy button (unclosed code fences during streaming render as code too), an auto-growing composer, a Latest jump button when you scroll up while streaming, and a compact phone layout. Admin gains: People search, Activity tone and text filters with Copy shown, Tests stats and Copy latest case, copy buttons in Support, System check and Updates, and arrow-key tab switching.
- **Smarter Refine AI core.** Casual messages that mention time words ("How are you today?", "What should I cook today?") no longer trigger web research; "What are you doing right now?" is no longer treated as an identity question. Identity and model answers come from the live engine status. The calculator is offered for multi-step rate and price word problems, while bat-and-ball and sheep-counting puzzles stay pure reasoning. Follow-up guidance ("why?", "fix it") and a ban on claiming tool use without a tool result were added, and research reports now list sources that could not be loaded with their reason.
- **Honesty and limits.** All new styles use colour and depth tokens. Motion turns off with the system reduced-motion preference. Nothing in this release adds a remote service or sends data anywhere new; Refine AI stays local-first with the same optional provider behaviour.
- Version 2.7.0 Hazel.

## What was new in 2.6.6

- **Fixed: the false "app files differ" message.** In 2.6.5 the launch check read `index.html` with a request from inside the window. On Windows the web view returns its own normalised copy of `index.html` (the live page, re-serialised), not the file in the build, so a clean 2.6.5 install reported "1 of 11 app files differ from the build manifest" and kept Refine AI locked. The launch check now asks the desktop shell for the SHA-256 of every embedded app script through the new `startup_hashes` command (`src-tauri/src/commands.rs`), which hashes the assets stored in the app. `index.html` is no longer in the manifest: Tauri embeds it in a parsed, re-serialised form too, so the bytes inside the app can never equal the file on disk. The manifest covers 14 core scripts. Browser tabs and the preview still hash files inside the page. If the shell command fails, any HTML file in the manifest counts as unreadable (a note), never as a false mismatch. A real mismatch now names the file, for example "1 of 14 app files differ from the build manifest (js/app.js)".
- **Admin → Tests: piracy detection tests.** A new tab in the owner admin area runs seven simulated pirated builds against the app's own detectors: **Cracked app file** (a patched `js/app.js` hash), **Wiped build manifest** (an empty manifest), **Forged desktop shell** (wrong version and codename), **Preview hook in the real shell**, **Swapped licence key** (a hand-edited key with a stale key id), **Forged owner approval** (an approval entry with missing details) and **Forced Refine AI unlock** (a tampered report pushed into the Refine AI lock). Each test works on in-memory copies only: it never changes app files, licence data, accounts or storage on this PC. Run one test or **Run all tests**; each row shows whether the detector caught it and the evidence.
- **Hidden detection page and case files.** When a test is caught, the app writes a case file to local storage (`code-companion.piracy.cases`, newest first, at most 25), adds a `piracy.detected` entry to the activity log through the desktop shell, and opens a hidden page at `#/detected?case=CC-XXXXXX`. That page is not in any menu. It says "You have been detected." and shows the person's name, username, account, role, case id, time, this PC, the detector evidence and a clear note that it is a simulated test logged on this PC only. Without an owner session and a matching caught case, the address opens Home instead. The activity log shows the event with a shield icon and an alert tone.
- **Honesty note.** The tests simulate piracy; they do not pirate anything and they do not report to a server. The launch check is still local tamper evidence with an unsigned manifest: not DRM, not a server licence and not proof against reverse engineering. The detection page is a local page, not remote enforcement. Nothing is sent over the internet.
- **Docs and checks:** `npm test` 365 passed (21 files, including the new `tests/piracy.test.mjs`, two more startup tests and four hash-collector tests); `npm run test:refine6` 189 passed; Rust 59 passed, 1 ignored; App UI and Studio UI checks on source and `dist/` (see the Checks block below). Rebuild report §20; contract version 2.6.6.
- Version 2.6.6 Cedar.

## What was new in 2.6.5

- **Launch system check on the loading screen.** Every launch now runs five local checks while the loading screen shows, with a live progress bar and one row per check: **App files** (11 core frontend files are fetched from the app itself and their SHA-256 hashes are compared with the build manifest generated by `scripts/build-integrity.mjs`), **Desktop shell** (`app_info`: name, identifier, version and codename must match this build, and a preview debug hook inside the real shell is flagged), **Licence data** (every stored licence record, owner approval and support message is validated; swapped keys with a stale key ID and malformed entries are counted), **Local vault** (`auth_status`: accounts on this PC) and **This PC** (platform, architecture, logical cores and memory). The check makes no network calls. A missing or empty manifest, a readable file that differs from the manifest, or a shell that does not match fails the check: the summary says so and Refine AI stays locked (the key window explains why) until Code Companion is reinstalled from the official release. A file that cannot be read or hashed is only a note, so a device problem never locks out a real user.
- **Settings → System check.** A new card shows the last launch report with the detail of every check, and a **Run check again** button re-runs it on demand.
- **Four new vibes: eight themes in all.** Ocean (deep tide blue), Sakura (blossom pink), Forest (pine shade) and Ember (campfire night) join Studio, Midnight, Paper and Neon. Each sets theme, accent, background and typeface together.
- **Smaller sidebar arrow, polished licence key UI.** The sidebar handle chevron is now 13 px. The licence key is shown as a plate with a tinted `CCAI` prefix and one cell per group, on the licence page and in Settings → API, with a Hide/Show switch that masks the key to `CCAI-••••-••••-••••-1234`. The key window, Settings API card, support inbox, scrollbars and text selection are polished to match the accent colour.
- **Docs and checks:** `npm test` 348 passed (20 files, including the new `tests/startup.test.mjs`); `npm run test:refine6` 189 passed; `npm run test:lessons` 179/179 code blocks, 44/44 practice solutions, 103/103 checks; Rust 57 passed, 1 ignored; App UI 205/205 and Studio UI 114/114 on both source and `dist/`. The App UI check now also reads the loading-screen rows and the launch report (five passed checks, device facts), measures the 13 px arrow, applies the Ocean vibe, opens Settings → System check, re-runs it, and reads the eight vibes. The Studio UI check adds the licence key Hide/Show round-trip. Rebuild report §19; contract version 2.6.5.
- **Limits:** the launch check is local tamper evidence with an unsigned manifest. It is not DRM, not a server licence and not proof against reverse engineering: a person who edits the app files can also edit the manifest. The check was exercised in headless Edge against the source files and `dist/`, not inside an installed desktop shell. The licence remains an in-app gate stored on this PC per account.
- Version 2.6.5 Maple.

## What was new in 2.6.4

- **Refine AI licence gate.** Refine AI 6 now needs a licence key for the signed-in account. The top-bar Refine AI button, the sidebar shortcut, Alt R, the Settings Open button and the studio button all check the licence first. Without a key, or before the key is entered on this PC, a licence window opens instead of the panel. The new page at `#/licence` ("Refine AI licence") shows the safety agreement: a paragraph that says you agree to use Refine AI safely and appropriately, the terms and an **Agree** button at the bottom. Pressing Agree records the account name, display name, role, terms version (1.0) and time on this PC and in the owner's activity log (`licence.agree`), then creates one key in the form `CCAI-XXXX-XXXX-XXXX-XXXX` (Crockford base32, no I, L, O or U). The key is always visible in **Settings → API** (`#set-api`) with a copy button, its status (unlocked or not entered yet) and the cooldown. Entering the right key in the gate unlocks Refine AI and logs `licence.unlock`; a wrong key is refused with a clear message. Keys are normalised, so lower case and spaces work. Audit details show the account and the last four characters of the key, never the full key. The studio module checks the licence itself as well, so no caller can skip the gate. Locking the app (Ctrl+L) or signing out closes the studio, the panel and any open licence window before the lock screen shows.
- **One-week cooldown, new key and support with evidence.** The first key and every new key start a 7-day cooldown counted from the last key creation. During cooldown the "Create a new key" buttons are disabled and show the time and date of the next key. After 7 days a new key can be created (with a confirmation step): the old key stops working at once, any open Refine AI panel or studio closes, Refine AI locks again, the new key starts its own 7-day cooldown and `licence.renew` is logged. If the key is lost or needed early, the licence page has a **Support** form: choose a reason, write a message with evidence (10–600 characters) and send. The message is stored on this PC, logged as `licence.support`, and listed on the licence page with its status. The owner reads requests in the new **Admin → Support** tab (`#/admin/support`), can mark them resolved or reopen them, and can press **Allow a new key now**: that resolves the request and lets the account skip the one-week cooldown once (the new key starts a fresh cooldown). "Erase all data" now removes the licence record, approvals and support messages too, and deleting an account removes them for that account. In-app Help now explains the licence requirement.
- **Sidebar collapse rework.** The small rotated chevron button is replaced by a tall pill handle (32 × 78 px) centred on the sidebar edge, with a thin border, a soft layered shadow and its own hand-drawn side chevron (`#i-side-chevron`). It points left to collapse when the sidebar is open and turns to point right when the sidebar is compact; hover adds a small accent nudge, and reduced motion turns the transitions and nudge off. The handle stays on the edge in both states.
- **Docs and checks:** `npm test` 336 passed (19 files, including the new `tests/licence.test.mjs`); `npm run test:refine6` 189 passed; `npm run test:lessons` 179/179 code blocks, 44/44 practice solutions, 103/103 checks; Rust 57 passed, 1 ignored; App UI 194/194 and Studio UI 111/111 on both source and `dist/`. The Studio UI check now drives the whole licence flow: locked gate, Agree, key in Settings → API, wrong key refused, right key unlocks, backdated cooldown → new key → old key refused → new key works, support validation and message, Admin → Support resolve, reopen and Allow a new key now → early key → old key refused, normal cooldown returns, and locking the app closes the studio with the lock gate on top. Rebuild report §18; contract version 2.6.4.
- **Limits:** the licence is an in-app gate stored on this PC per account with an audit trail. It is not a remote licence server or DRM; a user who edits local app data can bypass it. The support inbox is local to this PC.
- Version 2.6.4 Larch.

## What was new in 2.6.3

- **Whole-app UI polish, checked on every route.** A headless Edge tour opens all twelve routes (Home, Course, Godot track, Playground, Arcade, Revision, Timetable, Progress, Settings, Help, Admin and a lesson) at 1280 px and 390 px. Video tiles now use local gradient art with a play mark, so pages never request remote YouTube thumbnails on load. The owner Admin overview shows real cards and empty states instead of an error when bridge data is missing. Stale "Refine Local 6" labels in the Help, Settings, lesson and toast copy now read "Refine AI 6". Buttons and quiz options have press feedback, and reduced motion or the app's motion setting turns it off.
- **Learning studio additions.** Lesson cards and the lesson header show a difficulty band (Beginner, Intermediate, Advanced, Project) from the course order. After a lesson check, the quiz lists the missed questions with the correct answer and the reason ("Review your last mistakes") until the next attempt. Explain mode ("Help me" → Explain) includes one quick understanding question with immediate feedback and a link into the guided walkthrough. A weak teach-back answer offers "Read the simple explanation", which opens Explain mode. The headless UI check now exercises these in the real page: it answers the Explain quick check wrong (the "Walk through it" jump opens the guided walkthrough) and right, answers the L01 quiz wrong (the review lists the missed question with the correct answer and reason) and then right on retry (the review clears), and submits a weak teach-back answer to open Explain mode. New `tests/learning.test.mjs` covers the difficulty bands and the saved missed-question list.
- **Reasoning and the benchmark: 59/59 (100%).** The 2.6.2 full run lost only `rea-07`, because the worker's 256-token thinking budget cut its thought off mid-sentence. The worker now runs with `--reasoning-budget 768`, thinking items get 880 output tokens, and `benchSystemFor(item)` adds tool guidance only to items that are offered a tool. Suite `refine6-4` is the same 59 items; `res-02` now asks for the release year its grader already required ("...and in what year was it released?"). The full run (17:37:25Z–17:48:06Z) scored **59/59 (100%)**, 0 skipped, 0 failed, in 10 min 41 s (average 10,857 ms per item, median 2,659 ms, 5,801 tokens). A separate focused run of all 7 reasoning items, `math-09`, `res-04` and `tool-01` also passed 10/10. No answer was hard-coded, no grader was weakened, no item was skipped. Details: `docs/BENCHMARK_REPORT.md` §6.
- **Image attach and refusal checked in the real studio UI.** Headless Edge sets a real 1600×900 PNG on the file input: the preview is a 1280×720 JPEG data URL within the 520,000-character cap; the text-only built-in engine refuses with an alert and keeps the image and the typed prompt; a discovered text-only model is refused too; SVG and corrupt JPEG files are rejected before any request; and a vision-stub provider (through the same `refine_http` bridge payload the desktop uses) receives the prompt plus one `image_url` part and its reply is shown. The saved chat keeps the reply and never stores image data. Screenshots: `docs/screenshots/studio-image-refusal.png` and `docs/screenshots/studio-image-vision.png`.
- **Docs and checks:** `npm test` 326 passed (18 files, including the new `tests/learning.test.mjs`); `npm run test:refine6` 189 passed; `npm run test:lessons` 179/179 code blocks, 44/44 practice solutions, 103/103 checks; Rust 57 passed, 1 ignored; App UI 174/174; Studio UI 67/67 (both on source and `dist/`); live model check 21/21; full benchmark 59/59. Rebuild report §17; contract version 2.6.3.
- Version 2.6.3 Kauri.

## What is new in 2.6.2

- **Natural conversation, no course matcher on small talk.** A new router (`js/refine6/conversation.js`) runs before retrieval, tools and the model in both the studio and the side panel. "Hey!" gets "Hey! How can I help with your study or code today?"; "Chicken" and "Bomboclat" are handled as single words (the real model explains them); "Refine AI", "What model are you?" and "No, what's your model, Refine AI?" answer from runtime metadata; "Help me with this script" asks for the script; "Can you calculate this?" asks for the numbers; "I don't understand" re-explains with a different example; "What is photosynthesis?" is answered as a general question. Greetings, thanks, farewells and those two missing-detail requests answer without loading the model, and general messages never trigger course retrieval in Study mode.
- **Benchmark fixed and re-measured, suite `refine6-3` (same 59 items):** **58/59 scored (98.3%)**, 0 skipped, up from 54/59 (91.5%) in the fresh `refine6-2` baseline. `res-03` now passes with a specific truthful report ("Source [1] could not be loaded (HTTP 403 Forbidden).") and the grader rejects generic refusals and guesses, so the suite tag moved to `refine6-3`. `res-04`, `rea-04` and `rea-05` now pass; bat-and-ball (`rea-03`) and `math-09` still pass. The benchmark harness now enables the model's thinking mode for `reasoning` items and hard maths word problems; the app's Think toggle stays off by default and is still manual. `rea-07` failed in the full run ("8") and passed in a focused 7/7 re-test, so one reasoning item remains variable. Full analysis: `docs/BENCHMARK_REPORT.md`.
- **Better tools for the right questions.** The datetime tool has a new `weekday` action (for example Wednesday + 10 days → Saturday), weekday-plus-days questions offer it, and multi-step money comparisons offer the calculator. The policy still gives no tools to the bat-and-ball and sheep-counting puzzles. Prompts now tell the model to call an enabled tool before mental arithmetic, read word problems and logic puzzles literally, draw only conclusions that must follow, and name a failed source and reason without guessing.
- **Model registry and hardware honesty.** Every model entry carries its exact identifier, family, format, quantisation, context length, chat template, runtime, licence, source, revision pin (file SHA-256) and capability flags (completion, tools, thinking, vision, embedding). Local unlisted GGUF files are marked unverified with every capability false. The Models tab shows capability chips, "Vision: not supported (text-only model)" for the built-in model, a RAM fit check from real memory, and a plain-language hardware assessment. A WebGL graphics-adapter hint is shown as a hint; VRAM, CPU model and free disk space are not detected and are labelled as such.
- **Real image attachments in the studio chat.** An Image button accepts JPEG, PNG, WebP or GIF up to 4 MB, shows a preview with name and size, and can be removed before sending. Previews are downscaled to at most 1280 px JPEG. The built-in Qwen3.5-4B is text-only: it refuses honestly and keeps the attachment. An external provider receives the image only when its discovered model reports vision support, as an OpenAI-style image part, and the message says that the image was uploaded. Chat storage keeps only the file name. A real vision model was not available on this PC, so the end-to-end vision request is untested.
- **Safer errors and small UI polish.** Error notices redact API-key-like tokens (`sk-…`, Bearer tokens, `api_key=…`) before display. Messages and attachment previews fade in with opacity/transform only, disabled under reduced motion and the app's motion setting. The chat thread has `role="log"` and attachment errors use `role="alert"`.
- **Docs and checks:** new `docs/BASELINE_AUDIT.md`, `docs/BENCHMARK_REPORT.md`, `docs/PERFORMANCE_REPORT.md`, `docs/REFERENCE_NOTES.md`; rebuild report §16. `npm test` 323 passed; `npm run test:refine6` 189 passed (12 files); Rust 57 passed, 1 ignored; Studio UI 46/46; App UI 59/59; live model check 21/21; memory lifecycle measured (worker working set 5,033–5,090 MB before and after, unload returns about 5 GB). Online reference pages could not be reached from this environment, so all references are labelled offline summaries.
- Version 2.6.2 Juniper.

## What was new in 2.6.1

- Per-message tool policy (ordinary chat gets no tool schemas), 512-token tool turns and a forced plain final answer, a real Think mode (256-token reasoning budget, off by default), suite `refine6-2` with a 300-token answer floor, and 306 tests. A full 2.6.1 `refine6-2` run scored 54/59 (91.5%).

## What was new in 2.6.0

- **A real local language model replaces the rule engine.** Refine AI 6 now runs **Qwen3.5-4B** (official GGUF `Qwen3.5-4B-Q4_K_M.gguf`, Apache-2.0, 3.03 GB) through a **llama.cpp worker that is bundled with the app and owned by it**. The worker starts on demand, listens only on 127.0.0.1 with a random key, and stops on Unload, after the idle timeout (10 minutes by default) or when the app closes. No third-party runtime is installed or contacted.
- **Models tab and one-click download.** The recommended model downloads from Hugging Face with a pinned SHA-256 check, shows real progress, and can be cancelled. The Models tab shows the engine status, the loaded model, measured and estimated RAM, load time, context size, threads and endpoint, and can unload the model to free RAM.
- **LLM-first chat.** The Chat tab opens in **General** mode: greetings, slang, general knowledge, Godot and Python code help, writing and follow-up questions like "I don't understand" go to the model. **Study** is an optional mode that adds course passages as supporting context; general chat never refuses because no course lesson matches. "What model are you?" is answered from live runtime metadata (app name, model, quantisation, licence and llama.cpp build).
- **UI.** New General/Study switch, engine chip, model cards with installed/verified states, download progress, loaded-model card, and reduced-motion support.
- **Honest labels.** With no model installed the header reads **Refine AI 6 · no model installed** and chat says what to install. The old rule-engine labels are gone; the old side panel routes identity and general questions to the local model when it is installed.
- **Removed:** the previous third-party local runtime integration is completely gone from app code, UI, tests and scripts (no calls, no preset, no free-RAM button). Optional external OpenAI-compatible providers (llama.cpp server, LM Studio, OpenAI, OpenRouter, custom) remain for advanced users.
- **Benchmarks.** New `npm run bench:refine6-native` runs the 59-item suite against the real local model; `npm run test:refine6-live` checks the conversation inputs live. Results and limits are in `docs/REFINE_AI_6_REBUILD.md`.
- Version 2.6.0 Linden.

## What was new in 2.5.4

- **Refine Local 6 replaces Refine Local 5** as the built-in offline engine of the Refine AI 6 studio. A new layer (`js/refine-local6.js`) answers fixed facts, arithmetic and word problems, logic, reading and memory, exact format rules, tool-style prompts and safety or opinion questions before the course model runs; anything it does not cover still goes to the course core. It keeps the course answers, the $0 cost and the offline guarantee.
- **Measured benchmark, old vs new engine.** On the same PC and the same 59-item Refine AI 6 suite (`npm run bench:refine6`), Refine Local 5 scored **17 of 53 scored items (32.1%)** and Refine Local 6 scores **53 of 53 scored items (100.0%)**. Six `code-python` items skip in Node because the bundled Python runner exists only in the app. The suite is fixed and known, so treat this as a capability and regression check, not a general intelligence score.
- **Clear offline label.** The studio header, chat header and offline replies now read **Refine AI 6 · offline (Refine Local 6 engine)**, and **Refine AI 6 · offline (Refine Local 6 fallback)** when a connected model fails. The studio name and the built-in engine name cannot be confused. Saved chats, notices and old benchmark rows move to the new name.
- **Tests.** Ten new engine tests in `tests/refine-local6.test.mjs` cover varied prompts for each capability, course questions that mention a note or ask how to change case, and a full suite run; `npm test` now runs 287 tests.
- Version 2.5.4 Linden.

## What is new in 2.5.3

- **Refine AI 6 studio.** A full-screen, local-first AI workspace opens from the sidebar entry **Refine AI 6 / Local-first AI studio** or from the studio button in the Refine AI panel header. It has eight tabs: Chat, Models, Knowledge, Research, Tools, Memory, Train and Bench. The old study panel and Refine Local 5 stay as they were.
- **Models and auto route.** Connect an external llama.cpp server, LM Studio, OpenAI, OpenRouter or any OpenAI-compatible server. Auto route picks a discovered model for each request, and the desktop app sends provider calls through the guarded Rust HTTP bridge.
- **Local knowledge and web research.** Import notes, docs, code, HTML, DOCX and PDF into a local knowledge base with citations. Hybrid search uses a separate embedding model when one is discovered, and stays keyword-only with a clear reason when no installed model can embed. File-picker imports now work for every selected file. Research works with Brave, Tavily, SearXNG or a custom endpoint. It blocks private and local network addresses, checks robots.txt and treats page text as untrusted data.
- **Checked tools and memory controls.** An agent loop runs checked tools with timeouts and permissions: calculator, datetime, knowledge search, memory search, web search, page fetch, JSON query and the bundled Python engine. Memory can be added, edited, forgotten, exported and imported.
- **Fine-tuning and benchmarks.** Train validates and splits datasets and runs real LoRA/QLoRA jobs with PEFT when Python and the needed packages are installed. Bench runs a real 59-item suite in 9 categories with deterministic graders, saved runs and comparison reports. Refine Local 5 also follows format rules such as "Reply with the number only."
- **Hardened research and plain-text tool calls.** Web research and the desktop HTTP bridge block more non-public address ranges, including multicast, reserved, benchmark and documentation ranges, plus deprecated site-local, IPv4-translated and NAT64 IPv6 forms and `.home.arpa` names. A local model that writes a tool call as plain text now runs it when it names a real tool, and the studio shows a notice when a reply is only a tool call.
- Version 2.5.3 Linden.

## What is new in 2.4.0

- **All 59 lessons teach step by step.** Every lesson has a plain outcome, three goals, numbered steps, at least three code examples with a worked example, two or more quick checks, a warning, and a short What to remember list.
- **Quick checks with instant feedback.** Each check asks one question with three answers and explains why the answer is right or wrong. There are 167 quick checks across the Python and Godot tracks.
- **Worked solutions for every Python practice.** Each of the 44 Python practices now has a worked solution. It stays locked until all four hints are open, then you can reveal it, copy it, or put it in the editor.
- **Python is bundled and works offline.** Pyodide 0.26.4 ships in `assets/pyodide/`, so lessons and the playground need no CDN.
- **A sharper learning assistant.** The guide adds a label, underline and arrow on the live page, diagrams step one part at a time, read-aloud adds pause, resume and replay, and hints and the worked solution open in their own panel.
- **Resizable practice editor and output.** Drag the handle or use the arrow keys; the editor height is kept for the browser. The output box can be resized by drag.
- **Headless UI checks are part of the project.** `npm run test:ui` checks the account gate, quick checks, worked solution flow, assistant, speech controls, diagram stepper, mobile layout and a real offline Python run in headless Edge.

## Refine AI 6 studio

Refine AI 6 is a local-first AI studio in Code Companion 2.9.0 Jasper. Open it from
the sidebar entry **Refine AI 6 / Local-first AI studio** or from the studio button in
the Refine AI panel header. It has eight tabs:

- **Chat** with the built-in local model (Qwen3.5-4B through the bundled llama.cpp
  worker) or an external provider, with streaming, citations, budgeted context and
  image attachments (the built-in model is text-only and says so; external models
  receive an image only when verified as vision-capable). General mode is the default;
  Study mode adds course passages as optional context.
- **Models** with the built-in engine status, the recommended model and verified
  download, a loaded-model card (RAM, load time, threads, endpoint), a capability
  registry (identifier, family, format, context, chat template, runtime, licence,
  tools/thinking/vision flags), honest RAM fit, real hardware data with a plain
  assessment, and optional external providers (llama.cpp server, LM Studio, OpenAI,
  OpenRouter, other OpenAI-compatible APIs) with per-request auto route.
- **Knowledge** for text, code, HTML, DOCX and best-effort PDF import with BM25 or
  hybrid search and citations (external embedding providers only; the built-in engine
  is chat-only, so document search uses keywords).
- **Research** through Brave, Tavily, SearXNG or a custom search endpoint, with
  `robots.txt` checks and untrusted-content handling. No key means a clear error, not
  fake results.
- **Tools** with eight schema-checked tools and a guarded agent loop.
- **Memory** controls with forget, export and import.
- **Train** for dataset checks and real LoRA/QLoRA jobs through PEFT when Python and
  the needed packages are present.
- **Bench** with a 59-item, 9-category suite (`refine6-4`), deterministic grading,
  saved runs, comparison and reports. The default engine is the built-in model.

Details, measured results and honest limits are in `docs/REFINE6.md` and
`docs/REFINE_AI_6_REBUILD.md`. The module contract is in `docs/REFINE6_CONTRACT.md`.

## What is new in 2.3.0

- **Lesson cards rebuilt as learning tiles.** Course and Godot cards show a real state pill (Not started, In progress, Needs revision, Completed), a two-line summary, five mastery pips with a real percentage, a Saved tag and a clear next action. Opening a lesson never counts as progress.
- **Lessons explain why the idea matters.** Each lesson adds why-it-matters and real-work rows under the big idea, and a Predict and check card: write what the example will print, then run the same Python engine and compare your guess with the real output.
- **The practice editor has a real error flow.** Undo and redo (Ctrl+Z, Ctrl+Y), copy, a saved-draft flash, current-line and error-line marks, and recent run chips that load earlier code back. A Python error now produces a card with the type, line, plain-language cause and concrete fix; one button opens it in the assistant.
- **A question-mark learning assistant in every lesson.** The Help me button and the Help with this practice button open six ways to learn without losing your place: a guided walkthrough that outlines the real page element and highlights code tokens, a diagram with a selectable code map, a written explanation, worked examples, curated videos and four progressive hints. Hints unlock one at a time and are remembered for that lesson. Read-aloud uses the browser voice when one exists and the full text is always on screen.
- **The sidebar moves as one system.** The rail width, content column, toggle, icons, labels, counters and footer share one timing curve. Labels fold instead of jumping, counters fade, the footer keeps its height, and repeated or rapid toggles settle cleanly. Reduced motion and the in-app switch still turn animation off.
- **Mastery comes from real activity.** Read, finish the practice, pass the check, explain it back and mark the lesson complete. The course page counts completed, in-progress, to-review and saved lessons. Version 2.3.0 Lumen.

## What is new in 2.2.0

- **Module cards rebuilt in light paper.** Module cards on Home and the course page
  share one build: a rounded paper panel, a thin accent top line, a soft accent aura,
  a tinted `MODULE n` label on Home and a filled accent `Mn` tile on the course page.
  Each module is now its own paper card with inset lesson rows, a lifted hover state
  and a filled accent tile for the next lesson.
- **Revision cards match.** The revision analysis panel has an accent border and aura.
  The three metric tiles have small accent icon tiles and serif numbers. Weak-spot
  rows are paper tiles with the actions grouped on the right, and assignment cards use
  the same accent top line and soft aura. Flashcards and grade buttons are layered paper.
- **Timetable blocks rebuilt.** Today's session is a paper panel with an accent aura.
  Session rows are tiles with a larger check box. The week day tiles, today tile and
  planner rows are layered paper, and the plan stats sit in inset tiles.
- **Settings panels rebuilt.** Every panel has an accent top line and a tinted icon
  tile in the header. Each setting row sits in its own paper tile, with matched tiles
  for vibes, typefaces, background choices, accent swatches, the live preview, the
  update card and the account strip. The four extra backgrounds (Ember, Tide, Bloom,
  Slate) now show their own colours.
- **Light paper and your accent stay.** No dark surfaces were added. Every new colour
  comes from the existing light paper tokens and the accent you choose, in light and
  dark themes.
- **No CSS layer added.** Every change is edited inside the existing owning rules in
  `assets/styles.css`; the token-pure Studio 2.0 slice is untouched.

## What is new in 2.1.0

- **Light paper restored everywhere.** 2.0.0 copied the dark colours from the design
  references. This release returns to the app's own palette: a light glass sidebar, a
  warm paper canvas, a light ring panel on Home and light paper dialogs. The accent
  colour, theme, background and all other appearance settings still apply.
- **Light floating sidebar.** The rail is light glass again: soft accent pill for the
  active page with an accent icon tile, an accent count chip, the glass level card and
  the Refine AI card. The collapse tab is light glass again too.
- **Layered ring panel on Home.** The course ring sits on a paper card with a soft
  accent and teal aura, an accent ring, ink labels and a glass caption pill.
- **Reference-style dialogs in app colours.** Dialogs keep light paper surfaces with
  28 px corners, a soft accent glow at the top and roomier headers and bodies. Daily 3
  question rows are larger rounded cards with 36 px letter tiles, an inner highlight,
  a tinted focus ring and clear correct/wrong states. The Daily 3 result is a summary
  panel with an accent icon tile and a tinted gradient, like the reference summary box.
- **Crafted cards and controls kept.** Big serif page titles, pill buttons and chips,
  colour-coded stat cards, art-band track cards, tone-tiled Arcade cards and the
  accent Daily 3 card remain, all in the app's own colours.
- **No CSS layer added.** Every change is edited inside the existing owning rules in
  `assets/styles.css`; the token-pure Studio 2.0 slice is untouched.

## What was new in 2.0.0

2.0.0 added the structural rebuild that 2.1.0 keeps: 24 px cards, larger serif page
titles, pill buttons, wider dialog proportions and bigger Home typography. It also
moved the sidebar, dialogs and ring panel to dark indigo colours taken from the design
references. 2.1.0 reverted those colours to the app's light paper palette.

## What was new in 1.0.5

- **A bold Home hero.** The course ring now sits in a dark indigo aurora panel: layered
  gradient, soft halo, glass caption pill and white type. It is the first thing you see
  and it changes the whole first screen.
- **Colour-coded stat cards.** Each stat card has its own accent (violet, amber, teal,
  rose): a top hairline, a tinted icon tile, a soft corner glow and a matching hover edge.
- **Track cards with art bands.** The Python and Godot cards have a tinted top band with
  the brand mark and percentage pill, a wider progress bar and a filled Continue button.
- **Arcade cards rebuilt.** Game cards now have large tone-coloured icon tiles, tag pills
  and filled Play buttons. Word Pop, Memory Flip and the rest pop off the page.
- **Firmer missions and Daily 3.** Mission tiles are larger with bigger icon chips, and
  the Daily 3 card has a warm accent panel.
- **One stylesheet behind it all.** The stacked layers are gone: cards, dialogs, buttons
  and chips share one set of tokens and motion. Details are in the 1.0.4 notes below.

## What was new in 1.0.4

- **New Studio look.** The visual language is rebuilt across the whole app: brighter
  surfaces, crisper cards, cleaner type and a page column that lines up with the top
  bar. It still follows every appearance setting (theme, accent, background, corners,
  glass, fonts, density, text size and motion).
- **One stylesheet, no stacked layers.** The old `app.css` and `revamp.css` layers are
  gone. Their tokens, components and animations now live in `assets/styles.css` as one
  design system: overridden rules and duplicate keyframes are removed, and the sign-in
  gate and admin rules sit in their own sheets (`cc-gate.css`, `cc-admin.css`).
- **Crafted cards and dialogs.** Cards, track tiles, game modes, search, toasts and
  dialogs share rounded shells, layered surfaces, inset highlights and one calm motion
  curve. Every dialog has a structured header, a scrollable body and a separated action
  row; multi-step flows show animated segment progress.
- **Rebuilt sidebar.** Clear navigation hierarchy, 40 px rows, a soft active marker with
  an accent icon tile, a centred compact icon rail and a tidy footer. In short windows
  (780 px or less) the rail compacts so every item stays visible without scrolling.
- **Desktop frame fixes.** The top bar now sticks below the title bar as the page scrolls,
  and the sidebar ends 10 px above the bottom edge of the window instead of running past
  it. The desktop layout is tuned for 1040 × 700 up to 1920 × 1080.
- **One component system.** Cards, buttons, chips, tabs, fields, switches, menus, dialogs,
  search, toasts, callouts, tables and glossaries share the same corners, spacing, focus
  rings and hover lifts on every page: Home, Course, lesson, Playground, Arcade, Revision,
  Timetable, Progress, Settings, Help, Godot track and Admin.
- **One motion system.** Pages rise in with a small stagger, dialogs, search and toasts
  pop in, tabs slide, and the sidebar animates its width. The Motion switch and the
  Windows reduced-motion setting turn all of it off.
- **Compact-rail tooltips.** In the collapsed sidebar, a floating tooltip now follows the
  hovered or focused item, so labels stay readable and nothing is cut off.

## What was new in 1.0.2

- **Rounded sign-in.** The sign-in and onboarding window is now a rounded card on a dark
  backdrop, and its entrance plays once instead of on every wizard step.
- **Rounded Refine AI.** The Refine AI panel is a floating rounded card that slides in
  smoothly at every window size and on touch screens.
- **Smooth tabs.** Refine AI, lesson Watch modes, Admin and the Playground have a sliding
  tab pill that follows clicks and the arrow keys (Home and End too), with a soft content
  fade and focus kept on the tab.
- **Rebuilt UI sounds.** Short, dry ticks and soft tones with no echo or long tails, so
  clicks, tabs and alerts sound clean and never stack up.
- **Calmer motion.** Bouncy and flashy effects are gone, hover lifts and presses are
  smaller, and tabs, panels and startup play faster and smoother.
- **Update fix.** The update helper now starts correctly on Windows, so Restart & install
  swaps in the new version and opens Code Companion again.

## What was new in 1.0 "Quill"

- **Desktop shell.** Rust + Tauri 2 window (1380 × 900, minimum 1040 × 700) with a custom
  title bar (drag, minimise, maximise, close), a new deep indigo rounded-tile icon with a
  cream "C" and a gold pencil, and a splash-free startup.
- **Local accounts.** Every launch starts at the sign-in screen. The first account becomes
  the **owner**. Passwords are hashed with Argon2id. Five failed sign-ins lock the account
  for 60 seconds; each further failure doubles the wait, up to 15 minutes. Each account gets
  a one-time recovery code (`CC-XXXX-XXXX-XXXX`). Lock with **Ctrl+L** or sign out from the
  account menu. Accounts, preferences and the audit log live in `%APPDATA%\Code Companion`.
- **Onboarding.** A five-step wizard: welcome, create the owner account, save the recovery
  code, pick a vibe and daily goal, then start. The chosen vibe (Studio, Midnight, Paper or
  Neon), goal and track are applied immediately.
- **Auto-updater.** The app checks an update feed on every launch. When a newer version
  exists it opens the "Software update" window: cream card, teal "SOFTWARE UPDATE" label,
  app icon, version, codename, publish date, size, SHA-256 badge, "What's new" list and
  Close / Update now actions. Downloads must match their SHA-256 checksum. A staged zip is
  swapped in by a small helper script that restarts the app. The owner can change the feed
  URL and channel and check on demand in **Admin → Updates**.
- **Security Lab (owner only, "hack test").** Runs 12 real checks against the app's own
  security code in an isolated sandbox: password hashing, password policy, brute-force
  lockout, credential enumeration timing, session-token forgery, session entropy, forged
  recovery codes, vault tamper detection, input injection, path traversal in update file
  names, update integrity and recovery-code strength. Results are shown as they are
  (pass, warn or fail) and saved to `hacklab-report.json`.
- **Owner Admin.** Open it with **Fn+5** (or **Ctrl+Shift+A**) and the owner account menu.
  Six tabs: Overview, People, Security Lab, Updates, Backups and Activity. Owners can
  create, reset and delete accounts, change roles, make vault backups, open the data
  folder and search the audit log.
- **Look and feel.** Vibe presets, new backgrounds, UI sounds with a volume slider, a compact density option,
  and the existing light/dark/auto themes, accents, fonts, corner radius, glass, eye saver,
  sizing, motion and focus-home controls.
- **A fresh home page.** First-name greeting, today's goal bar, quick tools (Playground,
  Refine AI, Revision, Make it yours) and a Byte Arcade teaser. Chess is gone.

## Learning tools

- **Python course.** 44 lessons in 8 modules, written for this app. Each lesson has a
  one-sentence outcome, objectives, short explanations, runnable examples with real output,
  tips, pitfalls, a practice task with automatic Python checks, a multiple-choice check and
  a key-terms list.
- **Godot track.** 15 lessons in 5 modules: install Godot, move a player, collect coins with
  signals, build a HUD, save a best score, add polish and export a Windows build. GDScript
  does not run in the page, so Godot practice gives exact editor steps, copy-ready code and
  a self-check list.
- **Playground.** Real Python 3 through Pyodide in a Web Worker, bundled with the app so it
  works offline. Run and Stop buttons, a live timer, output and input panes, saved snippets
  and eight loadable examples. Runaway loops stop after 15 seconds and the next run starts a
  fresh worker.
- **Byte Arcade.** Nine short games on eleven topics: Output Hunt, Bug Hunt, Term Rush,
  Word Pop, Match Up, Memory Flip, Bug Spotter, Code Breaker and Order It. Every answer
  explains itself; the first round each day pays XP.
- **Revision.** A learning curve, weak lessons, due flashcards with spaced repetition and
  ten graded assignments with requirements, hints, model answers and real Python checks.
  After a lesson check or Daily 3 set, Refine Local analyses the result and opens a
  flashcard plan.
- **Timetable, progress and Daily 3.** Plan study days around a target date, run a focus
  timer, track XP, levels, badges, a twelve-week heat map, bookmarks and notes. Daily 3
  gives three quick questions on Home; today's missions list four small steps.
- **Lesson extras.** A dockable Watch & learn pane (checked YouTube videos, a scrubbable
  code walkthrough and official docs), an inline SVG concept diagram for every lesson, a
  whiteboard with PNG export, Term match and a notes box.
- **Refine AI.** A study panel on every page. General questions and "what model are you?"
  go to the built-in **Refine AI 6** local model when it is installed, and to an honest
  no-model message when it is not. **Refine Local 6** (`js/refine-local.js`) remains as
  the course retrieval and study helper for lesson questions, code tracing, maths help
  and long-term memory. You can also connect an external OpenAI-compatible provider or a
  local llama.cpp server. Details are in `REFINE_LOCAL_6.md`.
- **Refine AI 6 studio.** The full-screen studio adds model providers, a local
  knowledge base, web research, checked tools, memory controls, LoRA/QLoRA training
  helpers and a real benchmark suite. See `docs/REFINE6.md`.

## Security and privacy

- Everything works offline by default. Progress, notes and settings are saved on this PC,
  per account. The Python engine is bundled, so running code needs no network. The only
  network requests are the update check, optional YouTube embeds and docs links, and any AI
  provider the user connects.
- The vault file carries an HMAC-SHA256 integrity check (`vault.key` beside it). This
  detects edits to the file; it is **not** disk encryption.
- The Security Lab runs only for the owner, uses an in-memory sandbox and never touches real
  accounts or the real vault. A failing check is shown as a failure.
- No pirating, licence bypassing or attacking other systems is built in. The lab tests this
  app's own code, and Refine AI refuses requests of that kind.

## Run it

Requirements: Node 20+, Rust (stable), and (on this PC) the MinGW binutils folder
`~/.mingw64/mingw64/bin`, which `scripts/cargo.mjs` adds to `PATH`. WebView2 is already
part of Windows 11.

```bash
npm run app:dev        # copy the web UI into dist/ and build a debug exe
npm run app:run        # copy dist/ and run the debug exe
npm run app:release    # copy dist/ and build the optimised exe
npm run app:installer  # copy dist/, build the release exe and the Windows setup exe
```

`cargo` writes `src-tauri/target/debug/code-companion.exe` or
`src-tauri/target/release/code-companion.exe`. `npm run app:installer` uses the Tauri CLI
(`npx @tauri-apps/cli@2 build --bundles nsis`, which downloads NSIS on first use) and
writes `src-tauri/target/release/Code Companion.exe` plus the setup exe in
`src-tauri/target/release/bundle/nsis/`. Tauri embeds `dist/` at compile time, so run
`npm run app:build` (or one of the commands above) after any change to `index.html`,
`assets/` or `js/`.

Ready-made files are in `releases/`. The 2.9.0 Jasper build is current:

- `Code Companion Setup 2.9.0.exe` — Windows installer, 22,940,317 bytes, SHA-256
  `e0d66ba1927d9b1dcfa416f5fc630ebded6442d89684fd5793a24e4e3bc80899` (unsigned).
- `Code Companion.exe` — portable release exe, 20,465,152 bytes, SHA-256
  `a0272b182d88a930aa5d4cc3d6b3be0395bc0da8a0856ec94057fa7f4f7eaba8`.
- `code-companion-2.9.0-windows-x64.zip` — zip package, 12,230,929 bytes, SHA-256
  `af49e9acd14cd68f1629f8e5b091cefa6cbd8c510d3735ba6ef6618dcc2397eb`.

Older 2.8.0 Ivy files are kept as history. The 2.8.0 installer had a themed setup wizard
  (`src-tauri/nsis/installer.nsi`: brand header and sidebar, cream welcome and finish pages, custom welcome,
  finish and update text, "Open Code Companion now" and "Add a desktop shortcut"
  options). Installs for the current user in `%LOCALAPPDATA%\Code Companion`, adds Start
  Menu and desktop shortcuts, registers in Settings → Apps, and includes an uninstaller.
  No admin rights needed. When Code Companion is already installed, Setup shows a simple
  update page (`src-tauri/nsis/cc-already-installed.nsh`) and installs over the current
  copy. It keeps accounts, lessons, notes and games, and does not prompt to uninstall.
- `Code Companion.exe` — the portable app.
- `code-companion-2.8.0-windows-x64.zip` — the zip layout the updater expects.

The app keeps its data in `%APPDATA%\Code Companion`, so the portable exe can be moved or
copied anywhere, and updates keep your accounts and progress.

Checks:

```bash
npm test                  # unit tests (29 files, including licence core, startup, piracy, routing polish and seven Learning/Godot 2.0 test files) + local model training checkining check
npm run test:learning     # Learning & Godot 2.0 unit tests (catalog, projects, revision, arcade, tutor, search, Godot curriculum)
npm run test:lessons      # run every lesson example and practice solution in Python 3
npm run test:ui           # headless Edge check of every route, launch check, licence page, admin tests and detection page, sidebar handle, admin support, themes, learning aids, lessons, assistant and offline Python (223 checks)
npm run test:ui -- --dist # the same checks against the built dist/ files
npm run test:refine6      # Refine AI 6 unit tests (13 files, including the routing polish tests)
npm run test:refine6-ui   # headless Edge check of the licence flow and the Refine AI 6 studio (114 checks, engine bridge and vision provider simulated)
npm run test:refine6-live # live check against the real local model (starts the bundled worker, or uses REFINE_LIVE_ENDPOINT)
npm run bench:refine6-native # real 59-item benchmark on the built-in local model
npm run measure:ram       # real memory lifecycle of the bundled worker (loaded, generating, unloaded)
# full Rust manager round trip (load, CORS, chat, unload):
# REFINE_REAL_ENGINE_TEST=1 node scripts/cargo.mjs test real_worker_load_chat_unload_roundtrip -- --ignored
# optional screenshots from either headless Edge check: set REFINE_UI_SHOTS=<folder>
npm run bench:refine6     # legacy Refine Local 6 rule-engine suite (kept for comparison)
npm run test:rust         # cargo test for the Rust backend
npm run test:local    # Refine Local 6 evaluation set
npm run test:benchmark
npm run test:stress
```

## Update feed

`updates-site/` holds a small worker site that serves `/updates/latest.json` and the
release page. The bundled feed URL is
`https://code-companion-updates-57erjf-preview.freebuff.site/updates/latest.json`; change
`DEFAULT_FEED_URL` in `src-tauri/src/updates.rs` to move it. The feed format and the full
backend ⇄ frontend contract are in `docs/CONTRACT.md`.

The live preview feed now serves **2.9.0 Jasper** (published 2027-01-01). Installer
`Code Companion Setup 2.9.0.exe` 22,940,317 bytes, SHA-256
`e0d66ba1927d9b1dcfa416f5fc630ebded6442d89684fd5793a24e4e3bc80899`; zip 12,230,929 bytes,
SHA-256 `af49e9acd14cd68f1629f8e5b091cefa6cbd8c510d3735ba6ef6618dcc2397eb`; portable exe
20,465,152 bytes, SHA-256 `a0272b182d88a930aa5d4cc3d6b3be0395bc0da8a0856ec94057fa7f4f7eaba8`;
feed `latest.json` 1,775 bytes, SHA-256
`5f07b7f50a6886832d36a538d05fbc09cfea6eeede0a7ae7d072e1aa4c68d99a`; release page 5,686
bytes, SHA-256 `fd9394b6731f2dc45ed1d2a3866d86dffa14873517d3ecbe3433ba9087564301`.
Preview deploy `38d05b19-0822-4815-bc35-fddb06f672e3` (requestId
`3e221ca3-0cf3-4bbc-b9fc-49854ac94e2a`, 2027-01-01 20:30:59–20:31:01 UTC, preview
`published: true`). HTTPS checks: feed, page and installer hashes match the local files;
old 2.8.0 setup link is no longer served from this site (404). Production stays
unpublished. Section 23 of `docs/REFINE_AI_6_REBUILD.md` records the 2.9.0 facts.

Release 2.8.0 (kept as history): installer `Code Companion Setup 2.8.0.exe` 22,802,668 bytes, SHA-256
`7ed924ac…30c29b`; zip 12,049,934 bytes, SHA-256 `31bd4f37…cc11ab`; portable exe 20,283,392
bytes, SHA-256 `4f15add2…7bfe2c`; feed `latest.json` 1,627 bytes, SHA-256 `f6328833…2f5088`;
release page 5,533 bytes, SHA-256 `7b0399a0…43063d9`. Preview deploy
`1db71dd8-beaf-45ca-96f5-a77c89454a26` (requestId `d4a17e6b-2f83-4c9a-8e51-7b69c0d2f3a4`,
2027-01-01 17:19:30–17:19:32 UTC, preview `published: true`; an earlier 2.8.0 build
`2ae632c7-dd24-403b-9bd2-133a6b72f444` at 17:11 was replaced by this final build). HTTPS check: feed, page and
installer hashes match the local files; the old 2.7.0 and 2.6.6 setup links return 404.
Section 22 of `docs/REFINE_AI_6_REBUILD.md` records the release facts.

Feed history: 2.9.0 operation `38d05b19-0822-4815-bc35-fddb06f672e3` (20:30:59–20:31:01 UTC);
2.8.0 final operation `1db71dd8-beaf-45ca-96f5-a77c89454a26` (17:19:30–17:19:32 UTC), first build `2ae632c7-dd24-403b-9bd2-133a6b72f444` (17:11:30–17:11:32 UTC);
2.7.0 operation `e5b445a0-8553-4714-8190-d54925b76c85` (14:29:08–14:29:10 UTC);
2.6.6 operation `5b0c89f3-ac4f-4966-92af-a08dcaea2fe5` (21:31:18–21:31:21 UTC);

2.6.5 operation `f1e03c37-c5fa-4746-a3d2-aaf928ac7a02` (20:19:17–20:19:19 UTC);
2.6.4 operations `32dffb7a-414b-4606-8808-91fc089c5963` (19:09:52 UTC) and
`3fc33748-19e0-4067-b7b2-6f60bd58b2a7` (19:37:40 UTC).

## Structure

```
code-companion/
  index.html               shell, icon sprite, overlays, boot screen
  assets/
    styles.css             the design system: tokens, desktop frame, sidebar, components,
                           cards, dialogs, motion, Studio 2.0/3.0 refinements
    cc-gate.css            onboarding wizard, sign-in gate, account menu, update window
    cc-admin.css           owner admin command center and admin components
    brand/                 app icon (svg, png sizes, ico) and mark
    fonts/                 bundled fonts + fonts.css
  js/
    app.js                 router, shortcuts (Ctrl+L, Fn+5), boot
    state.js               per-account persistence, XP, streak, reviews, planner
    cc/
      bridge.js            Tauri invoke / window / external link helpers
      gate-core.js         gate, onboarding and update-dialog logic (pure, tested)
      auth.js              onboarding, sign-in, lock screen, recovery, account menu
      updater.js           update check, update dialog, download and install flow
    views/
      home, course, lesson, playground, arcade, homework, timetable, progress,
      settings, help, godot, godot-practice, track-switch
      admin.js             owner admin page (tabs: Overview, People, Security Lab, Tests,
                           Updates, Backups, Support, Activity)
      admin-tests.js       Admin → Tests: simulated piracy detection tests
      detected.js          hidden detection page (#/detected?case=…) opened by a caught test
      hacklab.js           Security Lab UI       hacklab-core.js  its pure helpers
      updatecenter.js      Admin → Updates      updatecenter-core.js
    refine*.js             Refine AI, Refine Local 6 (refine-local6.js), reasoning, code tools, memory
    refine6/               Refine AI 6 studio modules: providers, router, hardware, kb,
                           kb-parse, research, research-extract, tools, agent, training,
                           bench-suite, benchmark, memory, context, settings, studio
    runner.js, editor.js, video.js, whiteboard.js, term-match.js, drill.js,
    revision.js, diagrams.js, focus.js, util.js, sound.js, run-session.js, web-facts.js
    data/                  course map, Python and Godot lessons, assignments,
                           challenges, arcade data, offline word bank
  src-tauri/               Rust shell
    src/
      lib.rs, main.rs      Tauri setup, commands, constants (version, codename, notes)
      local_ai.rs          built-in engine manager: on-demand llama.cpp worker, model
                           download with SHA-256, idle unload, RAM readings, Job Object
      auth.rs, vault.rs    accounts, Argon2id hashing, lockout, recovery codes, vault MAC
      core.rs              in-memory sessions (12 h idle expiry), shared state
      admin.rs, audit.rs   owner account management, backups, audit log
      security.rs          the 12 Security Lab tests in an isolated sandbox
      updates.rs           feed validation, download, SHA-256, zip staging, swap helper
      zipx.rs, crypto.rs, prefs.rs, paths.rs, core.rs, error.rs, commands.rs
    capabilities/          Tauri window permissions
    icons/                 exe icon set + installer header and sidebar images
  scripts/
    build-app.mjs          copy index.html, assets/, js/ into dist/ (with guards)
    cargo.mjs              run cargo with the MinGW PATH fix
    make-installer.mjs     build the release exe and the NSIS setup exe
    mingw-env.mjs          shared PATH helper for cargo and the Tauri CLI
    train-local-model.mjs, test-local-model.mjs, benchmark-local-model.mjs,
    stress-local-model.mjs, check-openrouter.mjs, verify-lessons.mjs, verify-ui.mjs,
    verify-refine6.mjs     headless Edge check of the Refine AI 6 studio
    verify-refine6-live.mjs  live conversation/tool/course check on the real local model
    bench-refine-native.mjs  real 59-item benchmark on the built-in local model
    measure-ram.mjs       real memory lifecycle of the bundled worker (loaded, generating, unloaded)
    bench-refine6-local.mjs  legacy Refine Local 6 rule-engine benchmark (comparison only)
    make-icons.py, fetch-fonts.py
  tests/                   regression, features, cc-gate, cc-admin, refine-local6 and refine6-* (node --test)
  updates-site/            update feed worker and static files
  docs/CONTRACT.md         backend ⇄ frontend contract
  docs/LEARNING_AUDIT.md   Learning 2.0 audit of the earlier Learning experience
  docs/LEARNING_ARCHITECTURE.md  how lessons, projects, revision, progress and the tutor fit together
  docs/LESSON_CONTENT_STANDARD.md  lesson structure and validation rules
  docs/PROJECT_BASED_LEARNING.md  projects, stages, milestones, validation and portfolio
  docs/REVISION_SYSTEM.md  spaced revision, question types, sessions and mini-projects
  docs/AI_TUTOR_REPORT.md  tutor context, prompts, feedback, levels and Stop handling
  docs/LEARNING_UI_AUDIT.md  screenshots, visual defects and verified fixes
  docs/SEARCH_AND_NAVIGATION_REPORT.md  lesson search, discovery, sidebar and navigation
  docs/APP_LAYOUT_FIXES.md  Settings, overlap, sizing, scrolling and responsive fixes
  docs/LEARNING_TEST_REPORT.md  Learning 2.0 tests and actual results
  docs/LEARNING_REFERENCES.md  sources consulted and unverified sources
  docs/REFINE6.md          Refine AI 6 studio: architecture, results, limits, setup
  docs/REFINE_AI_6_REBUILD.md  rebuild report: native engine, model, removal, measurements, limits
  docs/REFINE6_CONTRACT.md Refine AI 6 module and command contract
  REFINE_LOCAL_6.md        Refine Local 6 design notes and roadmap
```

## Notes

- Python runs on a bundled Pyodide runtime (`v0.26.4`) stored in `assets/pyodide/` and
  loaded from the app's own files. No download is needed: lessons, practice and playground
  code run offline from the first launch. `scripts/build-app.mjs` stops the build if a
  bundled Python file is missing.
- Offline word data: `js/data/offline-words.js` is generated by
  `scripts/build-offline-words.py` from Wordset (CC BY-SA 4.0, built on Princeton WordNet)
  and the Google Trillion Word Corpus list (`first20hours/google-10000-english`). The bank
  has 4,000 entries and 9,879 recognised words and loads only when Refine AI opens.
- The Godot banner, logo and screenshot come from the official Godot press kit and docs
  (CC BY 3.0 / 4.0). The Python logo is a trademark of the Python Software Foundation,
  used to label the Python course. Video thumbnails load from `i.ytimg.com` and link to
  the original YouTube videos.
- Test data from development lives in `%APPDATA%\Code Companion`. Delete that folder to
  see a fresh onboarding.
