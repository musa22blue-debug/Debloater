# Lesson Content Standard — Refine AI 6 Learning 2.0

Date: 2027-01-01. This standard describes the lesson format that already exists in the code and the rules the Learning 2.0 work now applies when showing and validating lessons.

## 1. Lesson data format

Lessons are plain data in `js/data/lessons/m1.js`–`m8.js`, built with helpers from `js/data/schema.js`.

```js
lesson("L01", 1, 1, "What programming actually means", {
  blurb,        // one-sentence summary for cards
  minutes,      // estimated study time
  outcome,      // one measurable "You can …" statement
  objectives,   // array of measurable objectives (3 on average across the 44 lessons)
  terms,        // glossary pairs { term, def }
  body,         // array of content blocks
  practice,     // { prompt, starter, solution, checks } (44/44 lessons)
  quiz,         // multiple-choice knowledge check (44/44 lessons)
  video,        // optional pointer used by the video data
})
```

Block helpers (`js/data/schema.js`): `p` (paragraph), `h` (heading, becomes a section in the lesson navigator), `ul`, `ol`, `steps`, `table`, `code(source, { title, output, caption, run, lang })`, `tip` / `warn` / `note` (`callout`), `terms`, `check(q, options, answer, why)`. Actual block types in use: `p, h, code, check, table, callout, ul, steps`.

All 44 Python lessons have: `id`, module number `m`, `number`, `title`, `blurb`, `minutes`, `outcome`, `objectives`, `body`, `practice`, `quiz`, `terms`; `video` is optional. The Godot track uses `GODOT_CONTENT` (`G01`–`G15`) in `js/data/godot-content.js` with its own step format and practice pages.

## 2. Objectives rule

Every lesson must state what the learner can do afterwards:

- `outcome` is one sentence starting with an observable capability ("You can break a task into ordered steps …").
- `objectives` are short, checkable statements ("Point to the input, the processing and the output in a small example"). Avoid vague goals such as "Understand Python".
- The lesson view shows the outcome and objectives at the top (`.lesson-outcome`) and repeats the objectives in the recap card (`#lessonRecap`) as a self-check ("Could you do these without notes?"). The recap does not mark objectives as passed by itself.

The schema does not enforce objective wording automatically; this is an editorial rule checked in review. Measurable objectives are required for new lessons.

## 3. Lesson structure and presentation

- Sections are created from `h()` headings. The lesson view builds "In this lesson" chips for Overview, each heading, Practice, Check yourself, Notes and Recap, with previous/next section buttons and a scroll spy.
- Lesson body keeps existing prose, worked code examples with real `output`, quick checks and diagrams (`js/diagrams.js`). The Learning 2.0 work did not rewrite lesson prose.
- A lesson is only marked complete through the existing completion logic (read/practice/quiz checks), not by reaching the bottom of the page. Finishing the quiz or the lesson schedules revision items.

## 4. Validation that actually exists

`npm run test:lessons` (`scripts/verify-lessons.mjs` + `scripts/verify-lessons.py`) executes real content:

| Check | Method | Latest observed result (docs run) |
| --- | --- | --- |
| Code examples with `output` | Extracts runnable Python code blocks (`run !== false`, not `gdscript`, `output` set) and runs them in Python; compares stdout to `output` | 179/179 match |
| Practice solutions | Extracts each lesson's `practice.solution` + `checks` and runs them; every check must pass | 44/44 solutions pass, 103/103 checks |
| Lesson data tests | `tests/learning.test.mjs` (part of `npm test`) checks lesson ids, neighbours, quiz options and related invariants | Passing inside the unit suite |

Additional structural checks in review: duplicate lesson ids (the index uses a `Map` by id), broken prerequisite references in skill mapping (filtered against real ids in the unit tests), and missing practice/quiz data (none missing in the 44 Python lessons).

## 5. Video standard

- Video picks live in `js/data/lesson-videos.js` (`LESSON_VIDEOS` per lesson plus curated full courses). The header comment records that each entry was checked with YouTube oEmbed, its thumbnail and embed URL. No new picks were added in Learning 2.0 and no titles, channels, durations or URLs were invented.
- The lesson video pane (`js/video.js`) uses a click-to-load facade: title, channel, duration, source link. Nothing loads from YouTube until the learner presses Play.
- Play loads the `youtube-nocookie.com` embed and shows a fallback bar ("Open on YouTube" / "Read the walkthrough"). Player controls such as pause and captions are the embedded player's controls; the app does not claim to control them.
- Offline (`navigator.onLine === false`) shows an offline notice instead of a Play button; the written walkthrough stays usable and resumes the last code step (`code-companion.walkpos.v1`).
- Lessons without a curated pick show an honest "no linked pick yet" message and still offer the written walkthrough and docs links.

Because the player is embedded cross-origin, resume-position and caption control are not implemented and are not claimed.

## 6. Editorial content rules

- Keep existing lesson content; corrections should be verified against official references (Python tutorial, Godot documentation — see `LEARNING_REFERENCES.md`).
- Code examples must be runnable and accurate; the lesson test runs Python examples, but Godot/GDScript examples are not executed by that test and need manual checking.
- Explain jargon when first used; use analogies and say where they stop being accurate.
- Do not present unfinished content as a completed lesson. New lessons need id, module, title, blurb, minutes, outcome, objectives, body sections, practice, quiz and terms.
