# Search and Navigation Report — Refine AI 6 Learning 2.0

Date: 2027-01-01. Covers lesson discovery, the global search panel, sidebar navigation and resume behaviour.

## 1. Lesson search and discovery (`js/learning/catalog.js`)

Pure, Node-testable module used by the Learning home (`#/learn`). It indexes the 44 Python lessons and 15 Godot steps from bundled data.

### Query syntax

- Normalises case and whitespace, removes stop words.
- Recognises **lesson codes**: `L12`, `G04`.
- Matches **concept phrases** through an alias table (`CONCEPTS`); e.g. "how variables work" maps to variables, "Godot movement" to movement terms.
- Remaining words become **tokens**. Every query group must match somewhere in the item (title, module, blurb, outcome, objectives, headings, terms, body text), so adding words narrows results.
- **Typo tolerance:** tokens of length 3+ also match by bounded edit distance (`editDistance(a, b, max = 2)`) and prefix matching; short tokens require prefix matches.
- Ranking: exact title, title prefix, title contains, module/kicker, objective/term hits. Each result carries a `matchReason`/matched group.

### Filters and browse

`searchCatalog(query, filters)` and `browseCatalog(filters)` support `subject` (`all` / `python` / `godot`), `level` (`all` / `beginner` / `intermediate` / `advanced`), `duration` (`all` / short / medium / long buckets), `project` (lessons that a real project lists in its `lessonIds`) and `video` (lessons with a curated video pick). `hasProject` is true for 19 lessons linked to the 8 projects; the UI shows a **Has project** chip. Every one of the 59 lessons has a curated video pick, so a visible "Has video" chip would not narrow the list; the `video` filter stays in the pure module and is tested. `catalogStats()` returns real counts.

### Learning home interface (`js/views/learning.js`)

- Inline search field `#learnSearch` with results directly under the field, result count, suggestion chips and an honest no-results message that states the app teaches Python and Godot only.
- Keyboard: Up/Down/Home/End move the active result, Enter opens it (`#/lesson/<id>` or Godot step), Escape clears/closes results.
- Result cards show title, lesson code, module, level, minutes, outcome/blurb and badges derived from real data. Selecting a lesson opens it directly.
- Continue learning uses real `lastLesson`/`completed` state; recommendations come from `recommendNext(state)` with an explainable reason.
- Lead check: typing "variabls" returned 5 lessons; Enter opened `#/lesson/G04`.

### Tests (`tests/learning-core.test.mjs`, 21 pass)

Exact title, partial title, typo (`variabls`), concept phrases, lesson code, subject search, filter combinations, has-project/has-video filters over real data, no results, empty query, ranking order and recommendation/continue honesty.

## 2. Global search panel (`js/app.js`)

- Searches lessons, Godot track, revision, glossary and pages, with category tabs (All / Lessons / Godot track / Revision / Glossary / Pages) and "Showing the top 40".
- **Highlight fix (landed):** `highlightSearch()` no longer wraps single-character matches; gaps are escaped separately; `.sr-copy mark` in `assets/cc-layout-28.css` has zero padding/margin and inherits font and letter-spacing. Observed by the lead: query "E" → 0 marks, titles render normally (253 results); query "loops" → 5 marks, padding 0 px, width 34 px.
- Overlay raised to `z-index: 9994`; opening search closes the Refine panel first. The overlay stays inside the viewport, scrolls, supports keyboard Up/Down/Enter/Esc and closes on click outside; existing checks are in `scripts/verify-ui.mjs`. The Pages index now includes Learning and Projects.
- The tab row (`.search-filters`) scrolls horizontally with a hidden scrollbar; at 1280 px the last tab is partly visible as the scroll cue.

## 3. Navigation and routes

- New sidebar items in `index.html`: **Learning** (`#/learn`, `data-nav="learn"`, graduation icon) at the top of the Learn group, and **Projects** (`#/projects`, `data-nav="projects"`, rocket icon) after Godot track. Existing items and icons are kept.
- New routes in `js/app.js` `ROUTES`: `learn` and `projects`. The Lesson route still marks the Course nav item active (existing tested behaviour).
- Learning home links directly to lessons, `#/revision`, `#/projects`, `#/course`, `#/godot`, `#/playground`.
- Section navigation inside lessons ("In this lesson" strip with Overview, headings, Practice, Check yourself, Notes, Recap; previous/next buttons; scroll spy) and resume:
  - Position saved per lesson in `localStorage` `code-companion.lessonpos.v1` (last 80 lessons: `{ section, scrollY, updatedAt }`), throttled on scroll and saved on section click.
  - Restored on return after the router resets scroll; fresh visits start at the top.
  - Written walkthrough step saved in `code-companion.walkpos.v1`.

## 4. Sidebar arrow defect

Root cause: sticky `.sidebar`/`.topbar` stopped sticking while `body.refine-open { overflow: hidden }` made `body` the scroll container, while fixed `.sb-toggle` stayed in place. Fixed in `assets/cc-layout-28.css` (scroll lock only ≤1024 px; arrow attached to the sidebar edge, hidden when the sidebar is not on screen). Measurements and checks are in `APP_LAYOUT_FIXES.md`.

## 5. Verified checks

- `tests/learning-core.test.mjs` 21/21; `tests/learning-projects.test.mjs` 9/9; `tests/learning-revision.test.mjs` 16/16; `tests/learning-arcade.test.mjs` 8/8; `tests/learning-tutor.test.mjs` 14/14; `tests/learning-search.test.mjs` 3/3 (lead run: part of `npm test` 454/454).
- Lead headless run at 1280×800: Learning search "variabls" → 5 results, Enter opened G04; global search "E" → 0 marks, 253 results; "loops" → 5 marks with zero padding; sidebar nav shows 13 links at 1280×800 and the arrow sits on the sidebar edge.
- Lesson sub-agent headless run (reported): section chips, click/scroll spy, save, resume, recap links all passed; 390 px overflow audit passed.
- `npm run test:ui` 236/236 source and dist, `npm run test:refine6-ui` 114/114 source and dist, 0 console errors, 0 external requests.
