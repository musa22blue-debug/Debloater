# Learning UI Audit — Refine AI 6 Learning 2.0

Date: 2027-01-01. This audit covers the visual defects shown in the task screenshots and the Learning screens built or changed in this task. Code references are real; implementation status states what was verified and by whom.

## 1. Defects from the task screenshots

### 1.1 Sidebar arrow floating over content while scrolling

- **Screenshot:** a Godot lesson scrolled down with the Refine AI panel open. The 250 px sidebar column and top bar were not visible, but the pill collapse arrow sat over the lesson text.
- **Root cause:** `body.refine-open { overflow: hidden }` (`assets/styles.css:2949`) together with `html`/`body { overflow-x: clip }` made `body` the scroll container, so sticky `.sidebar`/`.topbar` stuck to the unscrolled body box. `.sb-toggle` is `position: fixed` (`assets/styles.css:5854`) and stayed on screen.
- **Fix (landed):** `assets/cc-layout-28.css` limits the Refine body scroll lock to ≤1024 px overlay mode, keeps the desktop page scrollable with the panel open, attaches the arrow to the sidebar edge, hides it behind the panel at 1025–1180 px and on mobile when the drawer is closed, and makes the sidebar nav scroll on short windows. See `APP_LAYOUT_FIXES.md` for measurements (before: sidebar top −690 at `scrollY=700`; after: sidebar 10–790, topbar 10–68, arrow 248–280).

### 1.2 Settings sizing and sticky navigation overlap

- **Screenshot:** Settings scrolled; the pill nav overlaid card content, card tops were clipped, and the two content columns had uneven heights with blank space.
- **Root cause:** translucent sticky `.settings-nav` with a fixed offset (`assets/cc-general-27.css:359`) plus two-column `.settings-grid` with `align-items: start`.
- **Fix (landed):** single column (max 1020 px), opaque sticky bar directly below the top bar (top 78 px, height 52 px vs top bar bottom 68 px), horizontally scrollable single row, static at ≤760 px, matching scroll-spy offsets. Viewed at top and mid-scroll: no ghosting, no overlap, no blank side column.

### 1.3 Search highlight letter spacing ("E" query)

- **Screenshot:** search for "E" showed "Enumerat e" / "l oops" because every letter was wrapped in `<mark>` with `padding: 0 2px`.
- **Fix (landed):** `highlightSearch()` skips one-character words; marks have zero padding/margin and inherit font/spacing. Observed: "E" → 0 marks, normal titles; "loops" → 5 marks, padding 0 px, width 34 px. Overlay z-index raised to 9994 and Refine closes when search opens.

## 2. Learning screens built or changed

| Screen | Route | What is new | Visual checks |
| --- | --- | --- | --- |
| Learning home | `#/learn` | Header, inline live search above the fold, subject/level/length filters, suggestion chips, Continue learning, Revision summary, Explore subjects, Build something, progress snapshot | Viewed by learn-home sub-agent at 1280 px; 390 px overflow check passed; lead viewed final 1280 px home and search results |
| Lesson | `#/lesson/:id` | "In this lesson" section strip with scroll spy, previous/next, resume, recap card, next step, Tutor context wiring | Viewed by lesson sub-agent (strip, recap, video pane); 390 px route audit passed; dark theme and small-window visuals not viewed by eye |
| Video pane | lesson Videos tab | Click-to-load facade with title/channel/duration/source, fallback bar, offline notice, walkthrough resume | Viewed by lesson sub-agent (facade, fallback) |
| Projects | `#/projects` | Project cards, workspace (brief, stages, milestones, editor, Run/Check, hints, example, save/reset), portfolio | Viewed by projects sub-agent (desktop home, workspace, 390 px home) and by the lead (home, workspace at 1280 px) |
| Revision | `#/revision` | Revision 2.0 dashboard (due, upcoming 7 days, needs practice, recent sessions), review dialog, mini-project cards | Viewed by revision sub-agent (dashboard, session summary, mini-project, 390 px) and by the lead (dashboard at 1280 px) |
| Progress | `#/progress` | Separate records, skill map, real trend chart / honest empty state, module mastery and review queue | Viewed by revision sub-agent (skill map, 390 px) and by the lead (records at 1280 px) |
| Arcade | `#/arcade` | Search box, difficulty chips, enriched game cards, real records strip, milestones, result explanation | Viewed by arcade sub-agent (lobby empty/with records, result, 390 px) and by the lead (lobby at 1280 px); tracking in the other 8 games code-reviewed only |
| Global search | overlay | Highlight fix, z-index, Pages index additions | Viewed by the lead at 1280 px with query "E" and "loops"; layout sub-agent checked overlay with Refine panel open |

## 3. Implementation status

All three P0 defects are fixed and verified: layout sub-agent headless measurements with the real Refine panel open, lead measurements of the scrolled lesson, Settings bar and search marks, and screenshot review of the final screens listed above. Remaining visual limits: dark theme was checked by CSS/token review and one settings screenshot, not a full screenshot matrix; small-width (390 px) visuals were checked by sub-agent screenshots and overflow audits, not viewed for every new screen by the lead. No WCAG conformance is claimed.
