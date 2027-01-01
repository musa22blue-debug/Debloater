# Project-Based Learning — Refine AI 6 Learning 2.0

Date: 2027-01-01. Route `#/projects` (`js/views/projects.js`), data in `js/learning/projects-data.js`, styles in `assets/cc-learn-projects-28.css`.

## 1. Stage model

Every project has five stages stored under `project.stages` (5 keys per project):

1. **Observe** — read a small example program and its output.
2. **Guided build** — build the project step by step; milestones unlock as real checks pass or self-checks are ticked.
3. **Complete the code** — a partially finished version with TODOs.
4. **Build independently** — a brief for rewriting the core behaviour in the learner's own editor buffer.
5. **Extend** — optional variations (add a feature, improve input handling, change output).

The workspace also shows the project brief: what you build, why, skills used, prerequisites, finished behaviour, milestones, how to test and success criteria. Hints and an example solution are available (the learner can compare).

## 2. Projects in the catalogue

`PROJECTS` currently holds 8 projects (7 runnable Python + 1 guided Godot). Counts read from the data module:

| Id | Title | Subject | Level | Kind | Test cases | Milestones | Skills |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `p-about` | First program: About me | Python | Beginner | runnable | 3 | 3 | print(), variables, strings, numbers, f-strings |
| `p-snack` | Snack budget calculator | Python | Beginner | runnable | 4 | 3 | input(), float(), maths, f-string formatting |
| `p-guess` | Number guessing game | Python | Beginner | runnable | 3 | 3 | while loops, if/elif/else, break, int() |
| `p-calc` | Calculator with functions | Python | Intermediate | runnable | 6 | 3 | functions, conditions, return values, edge cases, string checks |
| `p-times` | Times-table practice | Python | Beginner | runnable | 3 | 3 | for loops, range(), f-strings, int() |
| `p-tasks` | Task list | Python | Intermediate | runnable | 4 | 4 | lists, append(), while loops, enumerate(), empty input |
| `p-words` | Word counter | Python | Intermediate | runnable | 4 | 3 | dictionaries, split(), lower(), sorted(), loops |
| `p-player` | Player on a platform | Godot | Beginner | guided (`runnable: false`) | 0 | 3 | Godot scenes, CharacterBody2D, collision shapes, GDScript, move_and_slide() |

## 2.1 Lesson links

Each project lists `lessonIds` that name real lessons in the catalogue (Python lessons `L01` and up for the runnable projects, Godot lessons `G01`–`G06` for the guided Godot project). `projectsForLesson(lessonId)` and the Learning catalogue's `hasProject` flag read this list, so the **Has project** filter only finds lessons that a real project practises, and the tests check that every linked id exists.

## 3. Real validation

- Each test case has `{ id, label, inputs: [strings], expect: { mode, value } }` where `mode` is `regex` or `contains` (helpers in `projects-data.js`: `normalizeOutput`, `checkOutput`).
- "Check my work" runs the learner's **actual editor code** in the bundled Python runner (`js/runner.js`, Pyodide worker also used by Playground) once per test case with the case's stdin lines (`analyzeInputCalls`, `inputFields`, `joinInputLines` from `js/playground-input.js`). Stdout is normalised and compared to the expectation; results show pass/fail with actual vs expected and a hint. Nothing is hardcoded or simulated.
- Output and errors from ordinary "Run" come from the same runner. A Stop button is available for long-running or looping programs.
- Completion rule (`isProjectComplete(project, record, testResults)`): **all required test cases pass AND all milestones are checked** (milestones linked to tests tick automatically when those tests pass; self-check milestones need a deliberate tick). Pressing a button alone never completes a project.
- The Godot project cannot be executed in the workspace. It is marked `runnable: false`, states clearly that "Godot runs on your PC, not in this browser", and uses saved script copy plus self-check milestones. Its completion is honestly recorded as a guided checklist, not as executed code.

## 4. Saving, resume and portfolio

- Storage key: `code-companion.projects.v1`, scoped per profile (`code-companion.lastAccount`, fallback `local`):
  `{ version: 1, profiles: { <id>: { activeId, projects: { <projectId>: { code, inputs, milestones, completed, completedAt, lastEdited, attempts, tests } } } } }`.
- Code, stdin values, milestone ticks and results auto-save while working; the last open project is remembered. Reset asks for confirmation.
- The portfolio section lists **only genuinely completed projects**: name, subject, skills, completion date, last edited, saved code and what was built. No placeholder achievements are shown.
- `progress.js` and `skills.js` read this store defensively to count completed projects alongside separate lesson and revision records.

## 5. Tests and limits

- `tests/learning-projects.test.mjs` (7 tests) checks: unique ids; 5 stages per project; >= 2 test cases per runnable project; starter code is not already complete; example code passes the helper-level expectations; completion requires tests + milestones; the Godot project is non-runnable; data integrity for skills/milestones.
- Sub-agent headless run (reported, not re-run by the docs agent) covered: wrong code fails with real hints, example passes, milestones tick from tests, completion waits for the self-check, portfolio display, reload persistence, Godot self-check completion and Stop on an endless loop.
- Timing of Pyodide on slow machines is not fixed; the UI shows a loading state. HTML/CSS/maths projects are not offered because the app teaches Python and Godot only.

## 6. Adding a project

Add an entry to `PROJECTS` in `js/learning/projects-data.js` with a unique `id`, `title`, `subject`, `level`, `minutes`, `summary`, `why`, `skills`, `prerequisites`, five stages, `milestones` (link `tests: [...]` where auto-checkable), `starterCode`, `exampleCode`, `solutionCode`, and at least two `tests` with real `inputs` and `expect`. Add it to the unit test expectations if the counts change. Keep the Godot/non-runnable case clearly labelled.
