# Revision System — Refine AI 6 Learning 2.0

Date: 2027-01-01. Engine: `js/revision.js`. Skill/mastery helpers: `js/learning/skills.js`. UI: `js/views/homework.js` (route `#/revision`) and `js/views/progress.js`. Styles: `assets/cc-learn-revision-28.css`.

## 1. Automatic generation

When a Python lesson's quiz finishes or the lesson is marked complete, `js/views/lesson.js` calls:

```js
revisionApi.scheduleLessonRevision?.(lessonId, { lesson, result })
```

`result` is `{ correct, total, wrong }` on quiz finish, or `{ completed: true, quiz }` on completion. The optional call keeps the view working if the export is absent. `scheduleLessonRevision()` in `js/revision.js`:

1. Reads the real lesson object (bundled data).
2. Calls `buildRevisionItems(lesson)` to derive 3–5 items strictly from existing lesson content: objectives, `check`/quiz facts, code examples, glossary terms and practice hints. No facts are invented.
3. Assigns each item a stable id (`revisionItemId(lessonId, type, prompt)`, FNV-style hash) so completing, revisiting or re-quizzing never duplicates items; existing item state is kept.
4. Schedules items into `state.revision.schedule[lessonId]` with `box: 0` and due date today (or sooner/later based on `result.wrong`? Wrong quiz items only bias the initial note count; the schedule itself starts at box 0, due immediately for first review, then spaced by grading).
5. Response format/quiz wrong answers are stored as `mistakes` labels (max 160 chars) for the "needs practice" view and tutor context.

Item types (`revisionTypeLabel`): recall, understanding, application and practical. Each item carries `{ id, type, prompt, criteria, keywords?, options?, answer? }`. Choice items use `options` + `answer`; open items use `checkRevisionAnswer()` keyword-coverage against lesson-derived key words; practical items are labelled self-checks ("Try it: … Then tick the box.").

## 2. Scheduling table

`REVISION_INTERVALS = [1, 3, 7, 16, 35]` days.

| Box before grading | Result | Box after | Next interval |
| --- | --- | --- | --- |
| 0 (new item, due today) | correct, confidence medium/high | 1 | 1 day |
| 1 | correct, confidence medium/high | 2 | 3 days |
| 2 | correct | 3 | 7 days |
| 3 | correct | 4 | 16 days |
| 4 | correct | 5 | 35 days |
| 5 | correct | 5 | 35 days |
| any | correct but confidence `low` | box held at `max(1, box)` | half the interval for that box (min 1 day) |
| any | wrong | 1 | 1 day |

Grading is done by `gradeRevisionItem(lessonId, itemId, { correct, confidence })`. Each grade updates `box`, `due`, `lastReviewed`, `history`, correct/wrong counts. Wrong answers increment `mistakes`. Confidence is supporting evidence only; it is never treated as proof of understanding.

`dueRevision(state, now)` returns items due today or earlier. `upcomingRevision(state, now, days = 7)` groups future items by date. Passing time alone never marks anything as retained.

## 3. Revision dashboard and sessions (`#/revision`)

`revisionOverview(state, now)` powers the Revision 2.0 section on `js/views/homework.js`:

- **Due now** count + Start review session (disabled/honest empty state when nothing is scheduled).
- **Upcoming** next 7 days.
- **Needs practice** — topics with wrong items/mistakes and weak lessons.
- **Practice by lesson** and **recent sessions** from `state.revision.reviewSessions`.
- **Mini-projects** (below).

Review session dialog (keyboard accessible, Esc/close, focus return):
1. Shows one due item at a time with lesson title and type badge.
2. Choice items: buttons; open items: text box; practical: self-check.
3. Submit → feedback shows what was correct, missing criteria/keywords and the lesson link. Wrong items are re-queued once in the same session.
4. Confidence selector (Low / Medium / High) before or with grading.
5. Session summary at the end; `recordRevisionSession({ results, startedAt })` appends to `state.revision.reviewSessions`. Completing a session does **not** change lesson `completed`, `quiz` or XP from lessons.

Existing flashcard deck, quiz coach and weak-lesson tools keep their old API and tests. Labels now say "Flashcards"/"Flashcard deck" for the seeded term deck; `revisionSummary().due` reports the real Revision 2.0 due count (plus a separate `flashcards` count) so a new learner no longer sees "all terms due".

## 4. Mini-projects

`REVISION_MINI_PROJECTS` contains six grounded challenges:

| Id | Title | Built from |
| --- | --- | --- |
| `mp-guess-number` | Build a number guessing game | variables, conditions, loops |
| `mp-shopping-total` | Shopping total calculator | input, numbers, f-strings |
| `mp-word-counter` | Word counter | loops, dictionaries/strings |
| `mp-quiz-app` | Mini quiz with a score | conditions, loops, input |
| `mp-save-notes` | Notes that survive a restart | files/JSON |
| `mp-godot-player` | Godot: make a player move | scenes, nodes, input |

`revisionMiniProjects(state)` returns only suggestions unlocked by completed lessons (matching `lessonIds`). Each has steps, a rubric checklist and a reflection field. `completeMiniProject(id, { stepsChecked, reflection })` records completion in `state.revision.miniProjects` — a separate record from lesson completion and from Projects workspace projects.

## 5. Separate records and progress

`js/learning/skills.js` exports `MASTERY_STATUSES = ["Not started", "Learning", "Practising", "Demonstrated", "Needs revision"]`, `SKILL_MAP` (Python Foundations: output, variables, conditions, loops, collections, dictionaries, functions, errors, files, objects, ship; Godot: basics, movement, physics, game) with acyclic prerequisites and real lesson ids, and `computeSkillMastery(state)`. Evidence used:

| Label | Evidence rule (summary) |
| --- | --- |
| Not started | no completed lesson, quiz, practice or revision activity in the skill's lessons |
| Learning | at least one completed lesson in the skill |
| Practising | completed lesson plus practice/journey or quiz attempts |
| Demonstrated | strong quiz/check results plus successful spaced revision on later boxes (never permanent) |
| Needs revision | wrong revision items or recorded mistakes, or a review item overdue after earlier success |

`learningTrend(state)` returns real dated points from quiz/attempt/session timestamps; `progress.js` draws a chart only when enough points exist, otherwise shows "Not enough evidence yet".

## 6. Storage and migration

`state.revision` normalisation (`js/state.js`) adds `schedule: {}`, `miniProjects: {}`, `reviewSessions: []` while keeping `cards`, `attempts`, `sessions`, `explanations`, `lastCoach` intact. Saved data from 2.7.0 loads unchanged.

## 7. Limitations

- Open-answer grading is keyword coverage against lesson-derived words (threshold applied in `checkRevisionAnswer`), with criteria shown; it is a rubric aid, not semantic grading.
- Practical items are self-checks.
- The schedule is device-local in the learner's account store; there are no notifications or reminders outside the app.
- Retention is never claimed from elapsed time; "Demonstrated" only summarises recent evidence and can drop to "Needs revision".
