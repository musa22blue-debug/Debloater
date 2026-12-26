# Design brief — Daylight

This brief supersedes the earlier Obsidian/Ember notes. The RIFT screenshots
provided by the owner were the visual reference for **philosophy** (warm cream
workspace, refined sidebar, calm cards, dotted canvas, bottom status bar), not
an asset source. No RIFT, Roblox, Bee Swarm or game-inventory assets, names or
icons are used.

## 1. Personality

Premium, refined, calm, sophisticated, distinctive, clean, modern and
comfortable. It should read as a carefully designed Windows desktop workspace,
not a generic generated dashboard and not a game overlay.

Avoid: oversized headings, unnecessary gradients, decorative glows, random
icons, empty cards, excessive rounding, all-blue/all-green washes, fake data,
fake connected states and fake scores.

## 2. Colour system

Canonical values live in `Assets/Styles/FluentDark.xaml` and are overridden at
runtime by `ThemeService.Push()`.

| Role | Light value |
| --- | --- |
| Application background | `#F5F2E9` |
| Secondary background | `#FBF9F2` |
| Main cards | `#FFFDF8` |
| Sidebar | `#F0EDE3` |
| Secondary panels | `#F7F4EC` |
| Primary text | `#30352F` |
| Secondary text | `#77796F` |
| Muted text | `#99998D` |
| Subtle border | `#E7E2D7` |
| Card outline | `#E4DFD3` |
| Primary blue | `#478CCB` |
| Soft blue | `#E5EFF9` |
| Muted green | `#739273` |
| Soft green | `#E9F0E5` |
| Success | `#5C9569` |
| Warning | `#D3A04F` |
| Danger | `#C96666` |
| Information | `#558CC3` |

- Light is the default and primary theme.
- Dark is a designed warm charcoal palette, not an inversion; text, cards,
  borders, menus, dialogs, overlays and controls all read from pushed tokens.
- System follows the Windows app theme and re-checks on window activation.
- Accents (five): Harbour blue (default), Sage green, Warm amber, Soft brick,
  Muted iris. Accent colours communicate selection and primary action only;
  status colours communicate state.
- Every themed `DynamicResource` key that appears in XAML must be rebuilt in
  `ThemeService.Push()`.

## 3. Shell layout

- **Title bar (52 px):** logo tile, "Nexus", divider, current page context,
  centred search field (Ctrl+K), right-side real save-status chip, update chip
  when available, minimize / maximize-restore / close. Dragging the bar moves
  the window; buttons are hit-test visible in chrome. No fake buttons.
- **Sidebar (256 px, scrollable):** grouped navigation with icon tile, title,
  optional subtitle and live badge; active state uses accent tint, accent bar
  and semi-bold title; hover wash animated through `MotionPolicy`; keyboard
  focus ring; automation peers expose selection.
  - DISCOVER: Overview, System Health
  - DEBLOAT: Installed Apps, App Removal, Windows Components, Cleanup
  - OPTIMISE: Startup Apps, Performance, Privacy & Settings
  - TOOLS: Storage Explorer, System Information, Activity & History
  - SYSTEM: Restore Centre, Diagnostics, Settings
- **Content host:** dotted cream canvas with max content width (1240 px),
  28px page padding, scrollable host, optional 100/110/120% content scale
  (`LayoutTransform` inside the ScrollViewer). Pages are created lazily.
- **Status bar:** left = detection/operation status, centre = active scan or
  sampling status, right = protection status (only after a real probe),
  background task indicator and Settings shortcut. No green "connected" when
  nothing was checked.

## 4. Dashboard

- Heading **System Overview**, subtitle "Your Windows system, organised and
  under control."
- Four equal cards: System Status (edition, version, build, detection state),
  Storage (total/used/free + bar), Installed Apps (detected, removable count,
  last scan), Cleanup Opportunities (real scanned size, last scan, preview
  availability). Unavailable values show `n/a` / `—`.
- Action panel: "Ready to tidy up your system?" with description and four
  actions: Scan System (primary), Review Installed Apps, Open Cleanup, View
  System Health.
- System summary: processor, memory, Windows edition, architecture, system
  drive, app status.
- Recent activity: real `ActivityLog` entries with timestamps and an illustrated
  empty state.

## 5. Pages (structure varies, language stays shared)

- **Installed Applications:** header, summary strip, search/source/risk/sort
  controls, card/list toggle, card grid and compact list, right details panel
  with risk pill, metadata, removal method, warnings, Remove and Open folder.
  Protected items disable removal with an explanation.
- **App Removal (Debloat Centre):** heading "Debloat Centre", subtitle "Review
  unnecessary software and manage your installed applications."; SAFE /
  CAUTION / PROTECTED classification, individual checkboxes, clear selection,
  selection summary, preview info, primary action opens Installed Apps for the
  confirmed workflow. Never mass-removes.
- **Cleanup Centre:** scan state, four category rows with size/count/notes,
  select-all, preview totals, confirm, progress with honest indeterminate
  motion where needed, completion report (deleted, skipped, errors, bytes,
  duration).
- **Startup Apps / Privacy & Settings / Windows Components:** read-only cards,
  explained status, Windows Settings/Features shortcuts; protected components
  called out.
- **System Health / Performance:** measured rings, sparklines, charts, status
  dots, `n/a` for missing sensors, pause control; no scores.
- **Storage Explorer / System Information:** drive cards, read-only folder
  browser, hardware/Windows/build rows.
- **Activity & History / Restore Centre / Diagnostics:** timeline cards,
  search/filter, backups, undo list, build/environment/file checks, log viewer.
- **Settings:** General, Appearance, Behaviour, Storage, Privacy, Updates,
  About; all interactive controls persist; always-on safeguards are labelled
  pills, not dead switches; reset-to-defaults restores the listed preferences.

## 6. Components

One library in `FluentDark.xaml`: PrimaryButtonStyle, GhostButton,
DangerButtonStyle, IconButton, MicroButton, BuildChipButton, CaptionButton,
inputs (SoftComboBox, text box style), SwitchToggle, ChipToggle, checkbox and
radio styles, Pill / PillText, SectionCard, InfoNote, DataRow, Hairline, Kbd,
page header styles (H0, PageKicker, PageSub, PageIconTile), SectionHead,
SectionNote, Eyebrow, Micro, Mono, SoftProgress/SlimBar, EmptyState, ErrorState,
ConfirmDialog, NoticeDialog, toasts, tooltips. A control must look and behave
the same on every page.

## 7. Motion

- Motion policy: `MotionPolicy.Enabled` = not reduced by user and Windows
  `ClientAreaAnimation` enabled. Splash reads the saved preference before it
  paints.
- Timings: hover 140–180 ms, button feedback static or ≤ 100 ms, sidebar hover
  140–180 ms, page transition 220–260 ms (fade + 8px rise), dialog 160–240 ms
  (fade + 0.985→1 scale), toast fade/slide ~180 ms, small confirmation 150–220
  ms.
- Physics-inspired easing: `CubicEase`/`QuadraticEase` `EaseOut`; no bouncing
  cards, no unstable movement, no excessive glow.
- Cards do not jitter; live readings snap (`RingGauge.Animate="False"`).
- Reduced motion: decorative animations stop or snap; no content is left
  hidden. Button hover/press states in global styles are static.

## 8. Typography and density

Segoe UI Variable. Page title `H0` ~30 px, section heads 15–16 px, card values
20–24 px, body 12–13 px, captions 11–11.5 px, minimum 10.5 px. Comfortable
spacing, 12–16 px card padding, 14–18 px gaps, 14 px card radius, 1px borders,
subtle soft shadows (not on every control).

## 9. Data honesty and safety

- Every number shown is measured; otherwise `n/a`.
- No fake health/performance scores, no invented telemetry, no "connected"
  states before a probe.
- Destructive actions always confirm and report real outcomes.
- No registry edits, no security component changes, no personal-file
  deletion, no silent system changes.

## 10. Review rubric

Before calling a visual change done on Windows: check one focal point per
screen, text contrast, alignment, spacing rhythm, consistent cards/buttons,
complete empty/loading/error states, readable Light and Dark, 1420×880 and
1040×680, 110/120% scale, reduced motion, theme/accent persistence, and that
every visible control actually does something.
