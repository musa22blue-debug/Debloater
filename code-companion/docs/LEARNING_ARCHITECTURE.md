# Learning Architecture — Refine AI 6 Learning 2.0

Date: 2027-01-01. The app is a Tauri v2 desktop shell with vanilla ES modules. Learning is local-first: every feature below works offline except click-to-load video embeds and learner-chosen AI providers.

## 1. Module map

| Layer | Module(s) | Responsibility |
| --- | --- | --- |
| Content | `js/data/lessons/index.js`, `m1.js`–`m8.js`, `js/data/schema.js`, `js/data/godot-content.js`, `js/data/glossary.js`, `js/data/course.js` | 44 Python lessons (8 modules) and 15 Godot steps `G01`–`G15`; block helpers `p, h, ul, ol, code, tip, warn, note, terms, steps, table, check`. |
| Catalog | `js/learning/catalog.js` | Pure search index over lessons + Godot steps: exact, partial, typo-fuzzy, concept aliases, lesson-code lookup (`L12`, `G04`), filters (subject, level, duration), explainable `recommendNext(state)` and `continueItem(state)`. |
| Learning home | `js/views/learning.js` (route `#/learn`) | Search panel, Continue learning, Revision summary, Explore subjects, Build something, progress snapshot. |
| Course | `js/views/course.js` (`#/course`) | Existing catalogue with all tested hooks (`#courseSearch`, `#courseResultLine`, `#courseClear`), plus a link to the Learning home. |
| Lesson | `js/views/lesson.js` (`#/lesson/:id`) | Lesson body, section navigator + scroll spy, resume position, diagrams, video pane, quiz, practice runner, recap card, next step. |
| Video | `js/video.js`, `js/data/lesson-videos.js` | Click-to-load video facade, docs/walkthrough tabs, offline notice, fallback links, walkthrough step resume. |
| Projects | `js/learning/projects-data.js`, `js/views/projects.js` (`#/projects`) | 7 runnable Python projects + 1 guided Godot project; stages, milestones, test cases, runner-based validation, saved code, portfolio. |
| Revision | `js/revision.js`, `js/learning/skills.js`, `js/views/homework.js` (`#/revision`) | Legacy flashcard/coach API kept, plus spaced revision schedule, item generation, grading, sessions, mini-projects and dashboards. |
| Progress | `js/views/progress.js` (`#/progress`) | Separate learning records, skill map with cautious labels, real learning-trend chart, review queue. |
| Arcade | `js/learning/arcade-helpers.js`, `js/views/arcade.js` (`#/arcade`) | Search/filter lobby, 9 existing games, honest scoring, per-account records, milestones. |
| AI tutor | `js/learning/tutor-context.js`, `js/learning/tutor-prompts.js`, `js/refine.js` | Shared lesson context, trimmed prompt building, quick actions, explanation levels, offline replies, stop control. |
| State | `js/state.js`, `js/mastery.js` | App store `code-companion.v1`, normalisation/migration, XP/streak helpers. |

## 2. Routes

| Hash | View | Sidebar item |
| --- | --- | --- |
| `#/learn` | `js/views/learning.js` | Learning (`data-nav="learn"`) |
| `#/course` | `js/views/course.js` | Course |
| `#/godot` | `js/views/godot.js` | Godot track |
| `#/projects` | `js/views/projects.js` | Projects (`data-nav="projects"`) |
| `#/lesson/:id` | `js/views/lesson.js` | (active nav: Course) |
| `#/revision` | `js/views/homework.js` | Revision |
| `#/progress` | `js/views/progress.js` | Progress |
| `#/arcade` | `js/views/arcade.js` | Arcade |
| `#/playground` | `js/views/playground.js` | Playground |

Routes `learn` and `projects` were added to `ROUTES` in `js/app.js`; the sidebar links are in `index.html`.

## 3. Data flow

```
Lesson view ──setTutorContext()──▶ tutor-context.js ◀── getTutorContext() ── refine.js (AI tutor)
     │                                   ▲
     │ quiz finish / lesson complete     │ context trimmed by tutor-prompts.js
     ▼                                   │
revision.js (scheduleLessonRevision) ──▶ state.revision.schedule ──▶ homework.js (Revision)
     │                                   │
     │ stable item ids (dedupe)          └──▶ skills.js computeSkillMastery ──▶ progress.js
     ▼
state.js normalisation (code-companion.v1 / code-companion.user.<id>.v1)

projects.js ──runner.js (bundled Pyodide)──▶ real stdout compared to test cases
     └──▶ localStorage code-companion.projects.v1 ──▶ portfolio + skills.js/progress.js summary

lesson.js ──▶ code-companion.lessonpos.v1 (section + scrollY)
video.js  ──▶ code-companion.walkpos.v1 (walkthrough step)
arcade.js ──▶ code-companion.arcade.v1 (per-game records)
```

ASCII view:

```
             ┌───────────── catalog.js ─────────────┐
             │ search / filters / recommendations   │
             ▼                                      ▼
  [Learning #/learn] ──▶ [Lesson #/lesson/:id] ──▶ [Projects #/projects]
          │                      │  │                     │
          │          tutor ctx   │  │ scheduleLesson      │ real tests (runner)
          │                      ▼  ▼ Revision            ▼
          │                [refine.js]  [schedule]    [portfolio]
          │                      │        │
          │                      ▼        ▼
          └──────────▶ [Progress #/progress ◀── skills.js mastery]
```

### Contracts between modules

- `js/learning/tutor-context.js` exports `setTutorContext(patch)`, `getTutorContext()`, `clearTutorContext()`, `subscribeTutorContext(listener)`. `lesson.js` writes `{ lessonId, title, module, track, outcome, objectives, section, question, lastAnswer, lastCorrect, wrongCount, mistakes }` on render, section change, quick check, quiz answer and practice run; it clears only its own lesson context on cleanup.
- `js/revision.js` exports `scheduleLessonRevision(lessonId, { lesson, result })`, `buildRevisionItems(lesson)`, `checkRevisionAnswer(item, answer)`, `gradeRevisionItem(lessonId, itemId, { correct, confidence })`, `recordRevisionSession(...)`, `revisionOverview()`, `revisionMiniProjects()`, `completeMiniProject(...)`, `revisionSummary()`, plus the original flashcard/coach exports. `lesson.js` calls `scheduleLessonRevision` via an optional call on quiz finish and on lesson completion.
- `js/views/projects.js` stores records under `code-companion.projects.v1`; `progress.js` and `skills.js` read that store defensively (no hard dependency).
- `js/views/learning.js` reads `revisionSummary()` and mastery helpers but does not write learning records.

## 4. Storage keys

| Key | Scope | Contents |
| --- | --- | --- |
| `code-companion.v1` / `code-companion.user.<id>.v1` | Main learner store per account | profile, settings, xp, streak, `completed`, `journey`, `quiz`, `notes`, `reviews`, `revision` (`cards`, `attempts`, `sessions`, `explanations`, `lastCoach`, `schedule`, `miniProjects`, `reviewSessions`), `arcade`, `homework`, `lastLesson`, `recent`, etc. |
| `code-companion.lessonpos.v1` | Device, last 80 lessons | `{ [lessonId]: { section, scrollY, updatedAt } }` |
| `code-companion.walkpos.v1` | Device | Last walkthrough code step per lesson |
| `code-companion.projects.v1` | Per profile id (`code-companion.lastAccount`, fallback `local`) | Saved code, inputs, milestones, completion timestamps, attempts, best test results |
| `code-companion.arcade.v1` | Per profile id | Per-game best score, plays, rounds, correct/total tracking |
| `code-companion.tutor.v1` | Device | Tutor explanation level (`simple` / `standard` / `detailed`) |
| `code-companion.sidebar` | Device | Sidebar collapsed state (existing) |

`js/state.js` normalises the new revision fields (`schedule`, `miniProjects`, `reviewSessions`) and keeps every older field. Unknown older data is preserved; malformed schedule entries are dropped rather than crashing. No migration deletes learner data.

## 5. Offline and local-first behaviour

- Lesson content, catalog, projects data, revision items and skill map are bundled JS modules. No network is needed.
- Python runs locally through the bundled Pyodide worker in `js/runner.js` (also used by Playground). Validation runs the learner's code, not a simulated output.
- Video embeds are click-to-load only. Before a click there are zero external requests; when offline the facade shows an offline notice and the written walkthrough stays available.
- Flashcards, revision review, projects, arcade and progress never call the network.
- The AI tutor works offline through `buildLocalTutorResponse()` when no model answers; connected/local model replies use the same trimmed tutor context.
