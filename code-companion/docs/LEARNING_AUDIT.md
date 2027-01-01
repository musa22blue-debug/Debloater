# Learning Audit — Refine AI 6 Learning 2.0

Date: 2027-01-01. This audit records what existed in `code-companion/` before the Learning 2.0 work and what the work changed. All file paths are under `code-companion/`.

## 1. What existed before

| Area | Before Learning 2.0 | Files |
| --- | --- | --- |
| Python lessons | 44 lessons in 8 modules ("First steps", "Values & operators", "Control flow", "Collections", "Functions", "Files, errors & modules", "Objects & structure", "Real Python"). Each lesson has `blurb`, `minutes`, `outcome`, `objectives`, a block `body`, `practice`, `quiz` and `terms`. | `js/data/lessons/m1.js`–`m8.js`, `js/data/lessons/index.js`, `js/data/schema.js` |
| Godot track | 15 guided steps `G01`–`G15` with separate practice pages. | `js/data/godot-content.js`, `js/views/godot.js`, `js/views/godot-practice.js` |
| Lesson view | Long single page with prose, diagrams, quiz, practice editor (bundled Python runner), stretch tasks, teach-back, study help and a "Refine" button. No section navigation and no resume position. | `js/views/lesson.js` |
| Video | Curated, hand-checked YouTube links per lesson shown in a `Walkthrough` pane with video / docs / written walkthrough tabs. Some lessons have no pick. | `js/video.js`, `js/data/lesson-videos.js` |
| Revision | Spaced flashcard deck built from all lesson terms (`ensureAllCards()` seeds every term), quiz coach and weak-lesson list inside a "Revision" page that mixed homework assignments and flashcards. No automatic schedule tied to lesson completion. | `js/revision.js`, `js/views/homework.js` |
| Progress | Level/XP bar, streak, completed count, module mastery estimate. No skill map, no cautious mastery labels, no separate project/revision records. | `js/views/progress.js`, `js/mastery.js` |
| Arcade | 9 mini-games under `#/arcade` with basic best-score tracking; no search, no filters, no difficulty or skill labels, no per-game records page. | `js/views/arcade.js`, `js/data/arcade.js` |
| AI | "Refine AI" side panel with page context, quick chips and a local/connected model switch. Context for lessons was coarse (page-level, not section/answer-level); no teaching-first prompt for exercises. | `js/refine.js`, `js/refine6/*` |
| Learning entry | Home page was the general dashboard; `#/course` was a course catalogue. There was no dedicated Learning home, no lesson search and no project workspace. | `js/views/home.js`, `js/views/course.js`, `js/app.js` |
| Application shell | Sticky sidebar + top bar, global search overlay, Settings page with a sticky pill navigation bar. | `index.html`, `assets/styles.css`, `assets/cc-shell-27.css`, `assets/cc-general-27.css`, `js/app.js`, `js/views/settings.js` |

## 2. Defects and gaps found (against the Learning 2.0 brief)

### P0 — broken or misleading behaviour

1. **Sidebar arrow floated over content after scrolling.** With a long page (lesson) scrolled and the Refine side panel open, the sidebar and top bar left the viewport (sticky positioning was broken by the open-panel scroll handling), while the fixed collapse arrow `.sb-toggle` stayed at its viewport position, floating over the lesson text.
2. **Settings layout overlap.** `#view[data-page="settings"] .settings-nav` used a translucent, blurred sticky pill bar positioned with a hard-coded offset (`top: calc(var(--tb-h) + 58px)`). Scrolled section content showed through the bar, card tops were clipped, and the two-column `.settings-grid` left large uneven gaps.
3. **Search highlight letter spacing.** `highlightSearch()` wrapped every single-character regex match in `<mark>`. Global `mark` styling added padding/margin, so a one-letter query such as "E" split words apart ("Enumerate" rendered as "Enumerat e").
4. **No resume of lesson position.** Leaving a lesson and coming back restarted at the top.
5. **Fresh-state revision count was inflated.** `revisionSummary().due` counted the seeded flashcard deck (all lesson terms), so a new learner saw a large "due" number before doing anything.
6. **Video pane loaded embeds directly** (network request as soon as the pane opened) and had no offline or broken-video path. Some lessons have no curated video pick.
7. **Search and filters did not exist for lessons**; discovery relied on walking a long course page.

### P1 — educational gaps

- No dedicated Learning home, no explainable next-step recommendation, no lesson search (exact, typo, concept), no per-lesson skill map.
- No automatic revision material created from a completed lesson, no spaced schedule, no mixed activity types beyond flashcards and quizzes, no revision mini-projects, no confidence input.
- No project-based learning: learners could run snippets in Playground but could not build, validate, save or show a project.
- The AI tutor received page text but not the current section, the learner's last answer or mistake count; it had no hint-first teaching rule, no explanation-level control, no "why is this wrong?" action and no offline fallback answer.
- Progress showed XP/level and module scores only; a lesson visit could look like progress, and mastery was not separated from completion.
- Arcade had no search/filters and scoring was not tied to demonstrated performance.

## 3. What was preserved

- **All 44 Python lessons and 15 Godot steps**, their text, quizzes, practice tasks and checks. `npm run test:lessons` still executes every code example (179/179), every Python practice solution (44/44) and all checks (103/103).
- **Main learner store** `code-companion.v1` (and per-account key `code-companion.user.<id>.v1`) and the existing storage shape. `js/state.js` still normalises old fields (`revision.cards`, `attempts`, `sessions`, `explanations`, `lastCoach`, `completed`, `quiz`, `journey`, `arcade`, `homework`) and now also normalises the new revision fields without dropping old data.
- **Curated videos** in `js/data/lesson-videos.js` were kept; no new video metadata was invented.
- **Existing tested selectors and hooks** in `scripts/verify-ui.mjs` and `scripts/verify-refine6.mjs` (for example `#lessonHelpBtn`, `#refineLessonBtn`, `.lesson-outcome`, `#watchBtn`, `#courseSearch`, revision and arcade hooks).
- **Benchmark graders and licence/gate code** were not touched by the learning work.

## 4. Summary of the Learning 2.0 response

New learning modules and views were added (`js/learning/*`, `#/learn`, `#/projects`, extended Revision/Progress/Arcade/lesson/tutor views) and the three P0 visual defects were fixed at their cause. Details are in `LEARNING_ARCHITECTURE.md`, `APP_LAYOUT_FIXES.md`, `LEARNING_UI_AUDIT.md`, `SEARCH_AND_NAVIGATION_REPORT.md`, `PROJECT_BASED_LEARNING.md`, `REVISION_SYSTEM.md`, `AI_TUTOR_REPORT.md`, `LESSON_CONTENT_STANDARD.md`, `LEARNING_TEST_REPORT.md` and `LEARNING_REFERENCES.md`.
