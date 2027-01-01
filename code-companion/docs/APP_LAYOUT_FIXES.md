# App Layout Fixes — Refine AI 6 Learning 2.0

Date: 2027-01-01. Scope: sidebar and collapse arrow, Settings layout and sticky navigation, global search presentation, customisation, and app-wide overlap checks. Implemented in `js/app.js`, `js/views/settings.js`, `js/util.js` and the new `assets/cc-layout-28.css` (loaded last in `index.html`).

## 1. Sidebar and the floating arrow

### Root cause

- `.sidebar` (`assets/styles.css:234`) and `.topbar` (`assets/styles.css:346`) use `position: sticky`, while opening the Refine panel added `body.refine-open { overflow: hidden }` (`assets/styles.css:2949`) with `html`/`body` also using `overflow-x: clip`.
- `overflow: hidden` on `body` turns `body` into a scroll container. The sticky sidebar and top bar then stuck to the unscrolled `body` box, while `.sb-toggle` (`position: fixed`, `left: calc(var(--sb-w) - 16px)`) stayed on screen over the lesson text.
- `.sidebar` also used `overflow: hidden`, so navigation items could be clipped on short windows.

### Fix

- The body scroll lock for the Refine panel now applies only at ≤1024 px, where the panel is a full overlay (rule in `assets/cc-layout-28.css`). On desktop the page keeps scrolling while the panel is open and the sticky sidebar/topbar keep working.
- `.sb-toggle` stays attached to the sidebar edge; it is hidden behind the panel at 1025–1180 px and hidden on mobile when the drawer is closed, and remains a keyboard-focusable button.
- The sidebar navigation scrolls inside itself on short windows, so all 13 links plus the footer fit (checked at 1280×720).

### Measured (headless Edge, lead harness, lesson `#/lesson/G01` scrolled to `scrollY=700`)

- Sidebar: top 10, bottom 890; topbar: top 10, bottom 68; collapse arrow: left 248–280, vertically centred on the sidebar edge. No float over content.
- Layout sub-agent's before/after with the real Refine panel open (licence unlocked): before, at `scrollY=700`, sidebar top −690, topbar −690, arrow 361; after, sidebar 10–790, topbar 10–68, arrow 248–280 centred on the sidebar edge.

## 2. Settings layout and sticky navigation

### Root cause

- `.settings-grid` used two `minmax(0, 1fr)` columns with `align-items: start`, producing ragged heights and blank space.
- `#view[data-page="settings"] .settings-nav` (`assets/cc-general-27.css:359`) was a translucent, blurred sticky bar at `top: calc(var(--tb-h, 38px) + 58px)`, so content ghosted through it and card tops looked clipped; `scroll-margin-top` did not match the real bar.

### Fix (overrides in `assets/cc-layout-28.css`, markup/behaviour in `js/views/settings.js`)

- Single balanced content column (max width 1020 px); cards size to their content; no fixed heights.
- Sticky section bar uses an opaque card-coloured gradient surface, sits directly below the top bar (measured: top 78 px, height 52 px, top bar bottom 68 px), and is one horizontally scrollable row on narrow screens; it is static at ≤760 px.
- Jump buttons and scroll-spy use the real stuck bar height. Jumping to Feel lands directly under the bar (desktop: bar 116–168, Feel heading top 184, active tab Feel).
- All settings ids and `data-jump` hooks are unchanged.

## 3. Global search presentation

- Root cause of the "E" letter-spacing bug: `highlightSearch()` wrapped every single-letter match in `<mark>` and `.sr-copy mark` added `padding: 0 2px`.
- Fix in `js/app.js` + `assets/cc-layout-28.css`: single-character query words are not marked; gaps are escaped separately; marks have zero padding/margin and inherit font and letter spacing. Observed: query "E" → 0 marks, titles render normally (253 results listed); query "loops" → 5 marks, padding 0 px, normal word width (34 px).
- Search overlay raised to `z-index: 9994`; opening search closes the Refine panel first so dialogs never stack. The Pages index now includes Learning and Projects.
- Overlay geometry and keyboard checks are in `scripts/verify-ui.mjs`; the panel stays inside the viewport, scrolls, and closes with Esc or the close button.

## 4. Customisation

- **Shape preference:** Settings → Appearance now has Sharp / Balanced / Rounded. It writes the existing `settings.corner` value (8 / 18 / 28) plus a `shape` key, keeps the corner slider in sync, updates the radius tokens live (`--r-xl`, `--r-lg`, `--r-md`, `--r-sm` through `applyAppearance`), persists in the account store and is cleared by Reset appearance.
- **Contrast guard:** `js/util.js` adds `contrastRatio`, `accentContrast` and `readableAccent`. For a custom accent, the UI shows the contrast ratio against the current theme surface and white/dark button text, sets `--accent-ink` for text on accent, and adjusts a low-contrast custom accent toward black or white until links reach 4.5:1 (for example `#ffee00` becomes `#7a7200`, 5.0:1). Preset accents are unchanged and reset removes the overrides.
- **Reset:** "Reset appearance" restores the appearance fields (theme, accent, custom accent, font, background, corner, glass) without touching other settings.
- Existing vibes, theme, accent presets/custom hex, typeface, corner radius, eye comfort and density remain.

## 5. Responsive and app-wide audit

- Route sweep over 12 routes at 1280×800, 1024×768 and 390×844: 0 horizontal overflow; sidebar toggle shown at 1280, hidden at 1024 and 390 (layout sub-agent).
- Screens viewed by the lead at 1280×800: Learning home, Learning search, Projects home and workspace, Revision, Progress, Arcade, Settings top and scrolled, search overlay with "E". No overlap, clipping or blank column was seen.
- Not viewed: every route at every intermediate width, dark theme on every screen, and the Refine-open scrolled lesson in the lead's run (the licence dialog blocked opening the real panel in the preview harness; that state was measured and viewed by the layout sub-agent with the licence unlocked).

## 6. Known limits

- `.search-filters` is a horizontally scrollable tab row with a hidden scrollbar; at 1280 px the last tab ("Pages") is partly visible as the scroll cue.
- The Settings Vibe card keeps its two-column internals; the left description column is empty while scrolling through the preset grid.
