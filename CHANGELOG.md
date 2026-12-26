# Changelog

All notable changes to Nexus Tweaking Utility. The in-app **What's New** dialog highlights the current release; this file is the complete history.

## v1.0.0 — Daylight, 26 December 2026

Not published. Working tree on `ember-1.0`. The Daylight source compiles with 0 warnings / 0 errors and passes the Linux logic harness; it has not yet been launched on Windows, so visuals and Windows integrations remain to be verified there.

### Daylight reconstruction (26 December 2026)
- **New design system:** replaced the dark-only Obsidian tokens with the warm-cream Daylight palette (canvas `#F5F2E9`, cards `#FFFDF8`, sidebar `#F0EDE3`, ink `#30352F`, Harbour blue `#478CCB`). `ThemeService` now owns Light, Dark and System themes plus five accent presets (Harbour blue, Sage green, Warm amber, Soft brick, Muted iris), all persisted and pushed live.
- **New shell:** custom title bar with real save status, grouped 256px sidebar with 15 lazy destinations, dotted content canvas with 100/110/120% content scale, bottom status bar, Ctrl+K command palette (pages, actions, settings, installed apps, recent searches) and toasts.
- **Dashboard rebuilt:** four measured cards (System Status, Storage, Installed Apps, Cleanup Opportunities), the "Ready to tidy up your system?" action panel, system summary and real recent activity with an empty state. The heuristic optimisation score and fake connected states are retired.
- **New pages:** Installed Applications, App Removal planner, Windows Components, Cleanup Centre, Startup Apps, System Health, Performance, Privacy & Settings, Storage Explorer, System Information, Activity & History, Restore Centre, Diagnostics and Settings.
- **Real installed-app workflow:** desktop uninstall entries and Store packages are inventoried separately with risk classification; removal uses only the registered uninstaller, MSI product code or `Remove-AppxPackage`, requires confirmation and is verified by re-scan. Protected Windows/security/runtime items cannot be removed.
- **Cleanup Centre:** real scan of current-user Temp, Windows Temp, Explorer thumbnail/icon caches and opt-in Recycle Bin; preview, confirmation, progress, skipped-file and error accounting, actual reclaimed bytes and report.
- **Restore Centre and history:** local JSON activity log (retention-aware), app-data zip backups that need no admin rights, and undo for reversible setting changes via stored old values.
- **Safety preserved and tightened:** no registry edits, no Defender/Firewall/Update/SmartScreen/UAC/service disabling, no personal-file deletion. Startup, Privacy and Components are read-only with Windows Settings/Features shortcuts. Confirmations remain mandatory and are kept always on.
- **Motion:** all code-driven animation goes through `MotionPolicy`; global button hover/press feedback became static so reduced motion is always respected. Saved reduced-motion preference applies before the splash paints. `RingGauge.Animate` is a DP for safe XAML use.
- **Dialogs/splash/activation restyled:** ConfirmDialog (new), NoticeDialog, BuildInfoDialog, WhatsNewDialog, SaveReportDialog, FolderBrowserDialog, SplashWindow and ActivationWindow share Daylight surfaces.
- **Reports:** Markdown/HTML updated to Daylight styling; score/grade fields and CSS removed from `ReportSnapshot` and exports.
- **Cleanup of dead code:** removed ReviewPage, ResourcesPage, AuroraField, LatticeField, HoverMotion, TrayHost, ResourceSampler, ResourceRow, PaletteCommand, unused Obsidian images and the unused Hardcodet.NotifyIcon.Wpf package reference.
- **Checks:** Release build with `EnableWindowsTargeting=true -warnaserror` is 0 warnings / 0 errors; static XAML checks find no malformed files, duplicate `x:Key`, missing resource keys or unpushed themed keys; `tools/QaHarness` passes 46 checks across cleanup, state persistence, activity undo and backup.
- **Not yet verified:** WPF visuals, animation feel, window chrome/DPI, live Windows scans, uninstallers, Recycle Bin P/Invoke, Windows Features, hardware sensors and update helper require a Windows run.

### Obsidian: identity, notifications and the release log (12 December 2026)
- **Page identity returned, with one accent:** Home and the five secondary pages lead with a 42px lit accent tile and a 20px `Ico.*` glyph. The tile is the only decorative colour on the header; titles stay plain.
- **Dots and depth:** the shell dot lattice is back at 3% (it was 1.2%), cards keep hairline rims, hover lift and top accent caps. No live blur, no tinted page wash.
- **Motion with a sequence:** secondary-page sections rise in order at 30 ms intervals through `MotionPolicy`; reduced motion still cancels every animation. The Home entrance is unchanged.
- **What's New rebuilt:** an 880px release log with a version rail, a current-release hero, a four-stat strip, New / Improved / Fixed groups, copyable notes and a Build details action. The notes are shipped in the build and work offline.
- **Notifications rebuilt:** `NoticeDialog` now has an accent edge, a 46px icon well, a kicker, a scrollable message, a copyable detail panel with Open folder, and a build line. The toast has a 30px icon well, a NEXUS / NEEDS ATTENTION label and a real check or warning path instead of a Segoe glyph.
- **One launcher:** `Run-Nexus.cmd` is gone. `Nexus.bat` is the only Nexus launcher; it updates the current branch, builds Release, verifies the stamp and starts the app, with `-Status`, `-NoUpdate`, `-SaveLocalEdits`, `-NoBuild` and `-NoLaunch`.

### Obsidian — total interface rework (12 December 2026)
- **A new room:** the red-brown page wash, hero texture, coloured blooms, oversized dot lattice and the six page-identity hues are gone. Every screen now sits on one neutral near-black canvas with flat panels, hairlines and one ember signal; the identity pass above brings back a quiet 3% dot field.
- **One type scale and one icon family:** page titles lead at 28px with a 13px subtitle; smallest text is 10.5px. Primary navigation, dashboard, page-action and window-chrome icons are 24-unit, 1.6px round-capped paths; small status marks remain in Segoe Fluent Icons at one size.
- **Shell:** a 48px title bar with a compact brand lockup, centred command field and drawn caption buttons. The sidebar is grouped, 36px rows, no icon wells, a quiet active fill with a 2px ember bar, and a denser footer (build chip, health row, profile).
- **Home:** the hero is a flat panel with a clean score dial (no tick ring, bloom or hot cap), a single 4px progress rail, grade chip and a next-move rail. The four readings share one surface with hairline separators, 34px values, 34px dials and plain sparklines. The load monitor and health/session cards follow the same grammar.
- **Every page:** the first pass retired icon-tile headers and coloured kickers in favour of one title/subtitle/actions rhythm; decorative tinted chips neutralised; card colour strips removed; type raised to a readable minimum; dialogs share one 30px shadow and no photographic wash. The identity pass above adds one lit icon tile back to each header.
- **Secondary pages rebuilt:** Review, Resources, Debloating, Startup and Settings now use the same flat language as Home: a measured strip, hairline tables, plain section headers, quiet insets and one accent. The old page-wide icon tiles, page hues, marketing rails and coloured chip rows are gone; Settings is one card stack with the same type and spacing. The identity pass above restores a single lit tile per header.
- **Motion:** one transition per navigation (the host fade/rise; the first pass removed the per-child stagger), shorter travel, no bounce on switches, no icon scaling, calmer hover lift and no glow passes in gauges or sparklines. The identity pass above restores a 30 ms page-section stagger behind `MotionPolicy`.
- **Fixes:** the score progress bar was placed so it could collapse to zero width; it now stretches in its column. The switch thumb is positioned by code, so a switch created checked paints correctly and its slide is gated by reduced motion. Chart time labels no longer use overlapping centre spans. The palette item style lost in the rewrite was restored before release.
- **Faster frame path:** the window no longer asks DWM for a live acrylic backdrop or clips itself to a rounded window region on every resize, and wheel scrolling is native instead of a 280 ms UI-thread glide. The glass setting now changes the surface film only, and ambient drift stops while the window is paused or minimised.
- **Sharp at every scale:** the app manifest declares PerMonitorV2 DPI awareness, so Windows no longer bitmap-stretches the window on a monitor with another scale. Every 24-unit icon now scales its 1.6 stroke to the size it is drawn at (16px reads as 1.07, 17px as 1.13) instead of carrying a 1.6 stroke at every size, so small glyphs no longer look heavy and muddy.
- **One launcher:** double-click `Nexus.bat` to update this branch, build Release, verify the executable stamp and start Nexus. `-NoUpdate`, `-Status` and `-SaveLocalEdits` still work.
- Reading and behaviour are unchanged; build identity and version stay the same.
### Ember — a sharper, calmer visual system
- Replaced the plum Aurora palette with **Ember**: carbon-black ink, one hot ember-red accent, warm champagne gold and cooler support hues. Surfaces now carry a lit top rim (`Card.Rim`), a deeper card gradient and a bottom-edge bloom, so panels read as glass instead of flat rectangles.
- **New icon set:** the six destinations, every page header, the Home readings and the Review/Resources rows share one 24-unit, 1.7px round-capped geometry set (`Ico.*` in `FluentDark.xaml`). The thin 16px strokes are gone. Remaining platform glyphs inside small chips use Segoe Fluent Icons at a consistent size.
- **Sidebar:** grouped navigation (Workspace / Toolkit / System), taller rows with a 26px icon well, a tinted active pill, a glowing 3px indicator and the accent hue on the active icon. The score and profile cards were rebuilt around the new rail.
- **Dashboard:** the hero now has a 150px ticked score dial with an arc bloom and hot end cap, a stronger hierarchy (kicker, 30px greeting, 18px statement, gold action rail) and a hot gradient rim with an ambient shadow. Reading cards gained corner blooms, 34px values, larger hue-matched dials and glowing sparklines that lift 4px on hover. The load monitor has a deeper inset plot, a dot lattice, a brighter line with an 8px bloom, an illuminated end dot and glass stat tiles.
- **Motion:** page changes now rise 12px over 260ms, content staggers over 30ms steps, and the four reading cards use a shared `HoverMotion` lift that respects reduced-motion settings. Ring dials gained a machined tick ring and a white-hot cap. Each destination also washes the page corner in its identity hue, crossfading from the previous screen.
- **Dialogs and shell:** the splash, command palette, toast, notice, update and folder dialogs moved from plum to carbon; the splash lost the leftover “PRISM” branding. Titles use the 30px display scale and page headers share one 46px tile treatment.
- **Build identity in the app:** the version chip in the title bar and the new stamp in the sidebar footer show the update stamp plus the build clock (`14:32:07`), so successive dirty rebuilds of the same commit are distinguishable at a glance and the launch notice fires once per rebuild. Both are clickable and open a **Build info** dialog with the semantic version, update stamp, build type (`-dirty` explained in place), built time, executable path and data folder. **Copy details** puts the whole identity on the clipboard; **Settings → Build → Details**, **What's New → Build info** and **Ctrl K → Build info** reach the same dialog. What's New now describes Ember instead of the previous Aurora release.
- `v1.0.0` and the update stamp are unchanged; all readings and behaviour are unchanged.

### Aurora — a new design language for the whole app
- Replaced the charcoal theme with **Aurora**: deep plum ink, coral heat, champagne gold and four metric hues (coral, sky, lilac, mint). Panels are tinted glass with 12px corners and a quiet rim; the flat grey boxes and hard corners are gone.
- **Shell:** a compact brand mark and gradient wordmark, a centered glass command-search pill, an icon-only appearance swatch, and a flat plum sidebar with all six destinations in one group, neutral nav icons that take the page hue when active, and a compact score/profile footer with the machine name.
- **Home:** the hero is a 16px radius panel with a 118px gold score ring, the grade chip, last-scan and review pills, and a gold review action on a hairline rail. Each of the four readings now has a glyph tile, a hue-matched ring, a large value and a coloured sparkline. The load monitor sits in a rounded plot with glass stat pills, and health signals carry coloured dots and bars.
- **Every page body rebuilt:** Review, Resources, Debloating, Startup and Settings were rebuilt on the card grammar, not recoloured. Each page now has an identity header, hairline section cards with a 28px glyph chip and one caption, glass signal tiles, rounded hover rows and a purposeful rail. Review turns its five readings into an inventory list beside a profile-note rail; Resources leads with four measurement tiles above the process card; Debloating pairs a search field and match list with a numbered safety rail; Startup folds its census into one glass card; Settings is a section-card studio with a dedicated updates card.
- **Clean pass:** one 10–32px type scale, 8px controls, 12px cards and 40px page icons replace the mixed 7.5–34px sizes, 20–24px cards and dot pills. The shell lost its stacked blooms, lattice, card hover scale/lift and page-scale spring; transitions now run 160–200ms with a 6–8px rise.
- **Top and side rails:** removed the breadcrumb and the sidebar machine header; page headers lead with their title instead of repeating a kicker; appearance is one swatch instead of a named pill; Settings sits in the main nav; the score card is a compact one-line summary; the content-sized hero no longer leaves a large empty panel.
- **Build identity:** the version stays **v1.0.0**, but Git and release builds now carry `v1.0.0 (Update: <short commit>)` in the title bar, splash, Settings → Build, What's New and diagnostics. A build with tracked local edits is marked `<commit>-dirty`; a manual build outside Git says `Update: local`. `Nexus.bat` compares the old and new stamps, passes the source revision into the build even for a ZIP install, and `Nexus.bat -Status` shows the installed, source and GitHub stamps without building. It is the only Nexus launcher in the repository.
- **Home hero readability:** the hero scrim is deeper and its two secondary lines use full-strength text, so nothing washes out on the coral.
- **Updates that install themselves:** on launch Nexus checks GitHub, and when a newer published build exists it is downloaded, SHA-256 verified, copied over the app folder and reopened automatically. Settings → Updates has an **Install updates automatically** switch (on by default); the manual check and confirm-to-install path remain.
- **Every surface:** separators, chips, inputs, list rows, the splash and all dialogs moved from charcoal to plum; gold labels, alert text and button states were retuned for the new background. Six palettes still repaint the whole app instantly.
- Functionality is unchanged: the same sampler, six pages, lazy loading, reduced-motion gate, pause-in-background and honest `n/a` / NO DATA readings.

## v0.9.3 — 5 December 2026

Not published. The preview releases from 0.9.0–0.9.2 were withdrawn so nobody installs a build that is still changing; `main` is the only source until Nexus ships.

### A smaller shell
- The sidebar lists only the six screens that exist: **Home, Review, Resources, Debloating, Startup and Settings**. The eleven “read-only design preview” rows, their “DESIGN PREVIEWS” heading and the placeholder page behind them are gone.
- Removed the LIVE chrome: the title-bar LIVE/PAUSED pill, the four per-card LIVE badges, the “LIVE SERIES” caption and the “LIVE PREVIEW” tag in Settings. The sampler is unchanged, so the numbers still update once a second.
- Removed the remaining status decoration (“SYSTEM ONLINE”, “LOCAL TELEMETRY”, “LOCAL ONLY”, the sidebar READY dot and the four-line workspace header), so each screen leads with data instead of labels.
- The rail is one flat column now: no OVERVIEW/OPTIMIZE headings, six links, then the score and profile cards instead of a pinned footer, so a short list no longer floats above an empty gap. The whole column scrolls together when the window is short.
- **Home** got the same pass: one label per card instead of an icon tile plus an eyebrow, the duplicate score progress bar and the repeated honesty notes gone, equal-width reading cards, and a load monitor that fills its column with a single aligned time axis.
- **What's New** shows this build only — the hero plus one card with four bullets — instead of the full 0.9 history; older builds stay in this file.

### Publishing
- `.github/workflows/release.yml` now builds the Windows package and keeps it as a workflow artifact on every push; a GitHub Release is created only from a manual run with **publish** checked.
- **Settings → Updates** treats a missing release as a normal state: it reads “v0.9.3 · not published yet” with a neutral note instead of reporting a failed check, and never offers a download.

## v0.9.2 — 5 December 2026

- The release workflow no longer replaces the assets of an existing version: a pushed tag is immutable, so a correction always ships as a new version. The guard checks `gh release view` before publishing.
- A successful install now removes the downloaded zip and the staged copy from `%LOCALAPPDATA%\NexusDebloater\updates` once the new build is running.
- The Settings “Open release notes” shortcut only appears after a successful check, not after a failed one that fell back to the releases list.

## v0.9.1 — 5 December 2026

### Updates that arrive
- `Run-Nexus.cmd` is now a launcher rather than a plain build: it reads the executable already sitting in `bin\Release`, fetches GitHub `main` (a fast-forward merge in a git checkout, or the source archive when the folder is not one), prints the old version in **red** with an arrow to the new version in **green**, rebuilds, then verifies that the fresh executable really reports the new version before it starts. A failed build no longer leaves an older binary running, which is what made an update look like it never happened.
- Added an in-app updater. **Settings → Updates** reads the repository's latest GitHub release, reports the version difference, downloads the Windows package, copies it over the application folder and reopens Nexus. A gold **UPDATE** chip appears in the title bar whenever a newer release exists.
- Added `.github/workflows/release.yml`: every push to `main` builds the Windows x64 package and publishes it as a versioned GitHub Release with a SHA-256 checksum, so the in-app updater always has a real, published target.
- The published package now carries the Win11Debloat catalogue (`vendor\Win11Debloat`) beside the executable, so a build that lives outside the repository still resolves the full 162-entry list.
- Settings → Build now shows the running version *and* the executable's build time, and What's New was rebuilt around the update path.
- Hardened the install path in 0.9.1: the downloaded package is checked against the release's published SHA-256 before anything is replaced, the copy is retried until the new executable really reports the expected version, and a failed swap shows a warning and reopens the existing build instead of restarting into a half-copied folder. The title-bar UPDATE chip is explicitly clickable through the window chrome, and Settings → Updates can open the release notes.

### Preserved
- Every Prism feature from 0.8 — six palettes, per-section identity colours, liquid glass, backdrops, ambience, the rebuilt splash, the smoothed chart and honest `n/a` / NO DATA readings — is unchanged.

## v0.9.0 — 5 December 2026

First release of the updater. `Run-Nexus.cmd` fetches GitHub before it builds and prints the old build beside the new one; Settings → Updates checks and installs the published release; `.github/workflows/release.yml` publishes the Windows package. Superseded by 0.9.1, which hardened the install path.

## v0.8.0 — 5 December 2026

### Prism themes
- Added a live theme engine with six complete palettes — **Signal Red**, **Paragon Gold**, **Cyber Mint**, **Violet Storm**, **Ice Blue** and **Selenite**. Each palette rebuilds the accent, gold, card film, sidebar, hero, chart, wash, glass, title-bar, tile, avatar, vital-card and score brushes in the application dictionary, and the shell, dialogs, splash and appearance studio resolve them through `DynamicResource`, so a palette change repaints the app immediately.
- Gave every primary destination its own theme colour: Home follows the active accent, Review is antique gold, Resources blue, Debloating rose, Startup mint and Settings violet, while the eleven read-only previews share a quiet slate identity. The hue reaches the sidebar row (active edge, indicator bar and icon), the page badge, the eyebrow label and the breadcrumb.
- Replaced the six primary sidebar glyphs with a bespoke stroke icon set (home, gauge, layers, funnel, rocket, sliders) drawn as theme-tinted vector paths, with the icon-state animation kept intact.
- Added the **Appearance** studio to Settings: six swatch cards, three glass finishes, three backdrops, ambient glow and ambience motion. Theme, glass, backdrop and appearance navigation were also added to the command palette; a title-bar chip opens the studio from anywhere.

### Liquid glass
- Added Solid, Frosted and Liquid finishes. The mode changes the native window backdrop (DWM blur / acrylic), the window and sidebar alpha, the card film and the floating surfaces together, with no restart. The title bar and command palette use the new glass brushes.
- Added a layered ambient aurora: three cached radial blooms in the current palette drift behind the workspace. It freezes with reduced motion, can be dimmed off, and never re-rasterises the window per frame.
- The backdrop can be the graphite nebula, hot ember metal or a bare surface. Crossfades honour the motion gate.

### Boot and navigation
- Rebuilt the splash screen: ember glass, layered gradients, counter-rotating orbit rings, a travelling scan line, a sweeping rail highlight, three real boot steps, a version chip and a PRISM lockup.
- Navigation rows animate their accent edge, indicator bar and icon scale; a destination-coloured beam sweeps the top of the content area on every page change. The breadcrumb picks up the section colour.
- Added a breathing live pill, a depleting toast countdown rail, animated toggle switches, a title-bar theme chip and a fresher glass treatment for tooltips, context menus and dialogs.

### Charts and detail
- The load monitor now draws a Catmull-Rom smoothed series and a matching smoothed area fill, with a dashed average guide and a hover crosshair that reports the sampled value and its age. Geometry is frozen after each pass.
- Added live sparklines to the CPU, GPU, memory and system-drive cards, fed by the same one-second sampler and showing an honest empty state before there is data.
- Added a measured chart redraw readout to Settings → Diagnostics; it reports the last geometry build and redraw count rather than a claimed FPS.
- Extended the What's New dialog into a Prism release page and updated the README, changelog and version metadata to 0.8.0.

### Preserved
- Measured-data honesty, the single reduced-motion gate, pause-in-background, lazy secondary pages, coalesced chart drawing and the 162-entry bundled catalogue are unchanged. Unavailable counters still render **n/a** / **NO DATA**.

## v0.7.0 — 4 December 2026

### Signal Red
- Replaced the graphite/ivory/copper System Studio with a near-black **Signal Red** language: obsidian surfaces, fine warm borders, restrained crimson light and a gold score treatment. The new tokens, typography, cards, buttons, toggles, scrollbars, dialogs, splash and activation window are shared from one theme file.
- Rebuilt the Home dashboard into a clearer hierarchy: a gold score hero with review guidance, four independent CPU/GPU/Memory/System drive cards with live rings, a 60-second load monitor, health signals and a session card. Added GPU utilisation and temperature as measured readings.
- Added a layered cinematic atmosphere to the workspace: two original dark crimson/gold textures, a lit score hero, colour-washed metric cards with edge lights and ring halos, brighter bevel buttons, and a chart with a live glow, vertical guides and a real warm-up state. The chart also reports peak, average and sample count from the same live window, and an empty chart distinguishes warm-up from an unavailable counter with **NO DATA**.
- Renamed the score-card timestamp to **Last scan** because it reflects the system probe, and routed the recommendation to the actual matched-package workspace. The load monitor now says **COLLECTING · n / 60 s** until its first full window, so an early launch no longer reads as a broken graph.
- Rebuilt the title bar and 252 px sidebar around the NEXUS / Performance Studio identity, with the machine name, readiness signal, pinned score card and richer identity card. Added a new crimson N brand mark with dedicated ICO frames from 16 to 256 px.
- Replaced every remaining orange/copper literal in the pages and dialogs with the new palette and updated the exported HTML report to the same system.

### Surfaces
- Rebuilt the read-only concept pages into finished-looking design surfaces: page-specific intent headlines, capability cards, an illustrative preview canvas and direct handoffs to the live pages. General, Services, Networking, Advanced, App Optimizer, Game Profiles, BIOS, Storage Cleaner, PowerShell Engine, System Restore and Fixes each get their own story instead of the same paragraph.
- Startup gained a four-part inventory summary (total, enabled, disabled, missing target) and inline **MISSING TARGET** badges on affected rows. Rows are slightly tighter so the table and explanatory note fit the working viewport.
- Debloating was rebuilt as a two-column workspace: the match list beside a safety rail that explains local matching, inspection and report export. Catalogue and match cards now explain what their numbers mean. The page still never removes or disables a package.
- Review, Resources and Settings inherit the new cards, icon tiles, chip language and hover treatment. Settings now reports the running v0.7.0 build and keeps all existing data and motion controls.
- Updated What's New, the splash identity, README and image exports for the Signal Red release.

### Motion and memory
- Added the new summary and safety-rail surfaces without adding blur or drop-shadow effects. Page entrances, hover lift, rings, shimmer, toasts and dialogs continue to read the same reduced-motion gate; pause-in-background still stops sampling, chart drawing and shimmer. The two new atmosphere textures are shared resources, not live surfaces.
- Kept the lazy page trees and compact retained rows. Startup and Debloat release their control trees on window close; the dashboard still paints before the automatic profile scan and reuses the cached profile on a warm start.
- Chart drawing remains coalesced at render priority and stops when Home is not visible. No infinite live-pill or health-bar animation was added.

### Accuracy
- Fixed the catalogue parser. String-form `AppId` values were skipped because a dangling `else` attached to the inner array loop, leaving only the two array-form entries visible. The full **162-entry** bundled catalogue now loads, and the navigation badge uses a count-only read so it no longer materialises the list merely to show a number.
- The Startup summary now badges both a missing target and a disabled state at the full 150 px status width instead of clipping the first chip.
- The four Home vitals now follow the real sampling state: `LIVE` only while sampling, `PAUSED` when the window is inactive, and `NO DATA` on Graphics when the GPU counter is unavailable. The header pill and all four cards can no longer contradict each other.
- Unavailable CPU, GPU, memory, disk, service, startup or package values still render as `n/a`; a partial startup read is labelled partial. The Startup summary counts the same rows shown in the table, and the GPU card never substitutes a plausible number.
- Debloating remains a catalogue match and export preview, with its safety model stated in the interface rather than implied by a button.

## v0.6.0 — 3 December 2026

### System Studio
- Replaced the orange/red dashboard style with a graphite, ivory and copper system-studio palette, a display face for editorial headings and a metric face for measured readings. The theme now covers the shell, cards, controls, menus, scrollbars, dialogs, splash and activation window.
- Added a technical `LatticeField` background, consistent icon tiles, a new score ring and a unified live telemetry card on Home. Cards lift subtly on hover, page changes settle with a restrained spring, and the score and health bars keep their one-time entrance.
- Rebuilt the sidebar into Overview, Optimize, Design previews and Nexus groups, with the score and signed-in identity pinned at the bottom. The eleven read-only concept rows are grouped under a visible **DESIGN PREVIEWS · READ ONLY** heading with per-row tooltips. Added a global **Ctrl+K** command palette that searches pages and actions with keyboard navigation and visible shortcuts.
- Made Review, Resources and Settings lazy views alongside Startup, Debloat and the design-preview pages. Home remains eager because it is the live landing surface.
- Added the Experience, Data & Diagnostics, This PC, About and Reset sections in Settings: remember the last section, choose the dashboard chart series, copy diagnostics, open the data and log folders, clear the scan cache and reset interface preferences.
- Clamped the restored window to the usable work area so the title bar and right-side controls cannot sit off-screen at 125% scaling or on smaller displays.
- Closed the accessibility gaps in the new shell: one motion gate now covers page entrances, hover scale, navbar state, toasts, gauge sweeps and dialog fades; palette results expose real readable names; the palette traps focus and blocks page/export shortcuts while open; window controls and sidebar cards are keyboard reachable with UI Automation names; and muted labels were lifted to at least 4.5:1 contrast.
- Completed the multi-size icon: the ICO now carries dedicated 16, 24, 32, 48, 64, 128 and 256 px frames, with a simplified monogram at the smallest sizes. The title bar, splash and activation window use the high-resolution brand mark for crisp non-integer scaling.
- Rewrote the What's New dialog for the new release and updated the README, build instructions and version references.

### Lazy-page quality
- Startup and Debloat retain their mounted rows through a background pause while their timers and shimmer stop. This fixes the empty-table state where the header counted nine startup entries but the paused window showed no rows; returning still rebinds instantly without a rescan.
- The Resources sampler ignores duplicate activation, still refreshes only while visible, and keeps its row set when the window loses focus. Report export continues to load unseen inventories off-screen with unavailable sections marked honestly.

### Accuracy and retention
- Unchanged measured-data rules: unavailable CPU, memory, disk, service or package values remain `n/a`; a partial startup read is labelled partial; no plausible-looking fallback is invented.
- Kept the cached profile, parallel system probes, process grouping and CPU system-time deltas introduced in the v0.5 series. The redesigned Home surface reads the same measured values rather than introducing a second source.

## v0.5.1 — 1 December 2026

### Lazy pages
- Split Startup and Debloating into `StartupPage` and `DebloatPage` user controls. The window no longer constructs either page tree, their templates or their skeleton rows until the page is first opened.
- Each page now owns its load, refresh, filter, error and visibility lifecycle. Returning rebinds the retained data; leaving or backgrounding releases the generated rows. The window no longer coordinates a second copy of that state.
- Report export loads both lazy inventories off-screen when they have not been visited. Its first frame is immediate and has a visible "Preparing…" state; a 20-second cap opens the report with unavailable sections marked rather than leaving the command looking dead.
- If either scan is unavailable, the report marks it as not read instead of printing `0` entries or `No matches`. A partial startup read is labelled `(partial)` and is not used as a complete score count.
- Report export also shows `n/a` for unavailable service and installed-app counts rather than `-1`.

### Accuracy
- Replaced the system CPU `PerformanceCounter` with a delta of `GetSystemTimes`. It covers all cores, avoids a counter handle and leaves the reading unavailable only when Windows cannot supply comparable samples.
- The dashboard startup count now reads the same registry inventory used by the Startup page, so the score, health bar and page cannot count different things. The reader reports which of its five sources were readable: a failed read is unavailable, a partly failed read is marked partial, and only a complete read contributes to the score.
- Added live system uptime to the Session card and the copied session summary.

### Interface and features
- Redrew the Nexus app icon as a graphite rounded tile with an ember interlocking-nexus mark. The same multi-size ICO is used by the title bar, splash, activation window, taskbar and tray.
- Added a Copy button to Resources for the visible top-process rows, including memory, CPU share and instance count.
- Bumped the application version to **v0.5.1**, so existing installations see the What's New prompt after updating.

## v0.5.0 — 1 December 2026

### Responsiveness
- Removed the fixed boot padding. The splash now stays for construction time plus a short fade minimum (200 ms) instead of a fixed sequence of delays.
- Deferred the automatic WMI/package scan until after the first frame, so the dashboard paints before the expensive probe starts. A cached profile still appears first on warm starts.
- Deferred Startup and Debloating inventory loads until their pages are actually opened, and staggered them so they do not race the dashboard scan.
- Added a background-monitoring setting. By default the live sampler and chart stop when another window is active, not only when Nexus is minimized. The title-bar pill changes from LIVE to PAUSED, and skeleton sweeps and the score count stop with it.
- Removed the shared card `DropShadowEffect`, the formerly retained hero shadow, the chart-line/dot glow, the button glows and the splash shadow/blur. Depth now comes from borders, gradients and the existing sheen; gauges animate once and then snap.
- Cached navigation rows instead of walking the entire visual tree for every click or badge update.
- Moved the score count to a 30 fps timer and made it snap when reduced motion is on.

### Memory and retention
- Released generated Startup and Debloat row containers when leaving those pages or when Nexus is inactive. The compact plan and startup data stay available for reports; returning rebinds them immediately, without re-running PowerShell, WMI or winget unless Refresh is pressed. Resources keeps only its ten small rows so that table never goes blank.
- Shared the installed-app inventory instead of copying the entire set for every consumer, dropped an expired inventory before a new probe, and parsed child-process output line by line instead of allocating a second array of lines.
- Reused the process-group and CPU dictionaries in the Resources sampler, and reused the toast timer instead of creating one per notification.
- These are retention and allocation reductions in code, not a measured MB claim; the Windows working set is shown on the Resources page for local verification.

### New tabs
- **Resources** reads the real process table, groups it by process name, and shows the top memory users, instance counts, total/available memory, process count and Nexus's own working set. It refreshes every three seconds only while visible. CPU is a share of all logical processors; groups in which a process joined, left or could not be read are marked `~` as a lower bound.
- **Settings** exposes pause-in-background and reduce-motion preferences, the local data folder, the current device/session and the running version.

### Loading and interface
- The splash now shows `step / 3`, respects the Windows animation setting and removes the animated glow from the progress fill.
- Startup and Debloating skeletons explain that PowerShell, winget and WMI can take a few seconds on a busy PC; the scan is not a frozen UI.
- Replaced the generic welcome headline with a direct system-overview heading.
- Kept the card gradients, borders and hover feedback while removing the most expensive effect from every surface.
- Finished the in-design pages: each one now states that no controls are connected, carries its own watermark and offers direct links to the working dashboard, Resources, Settings and Debloat preview instead of ending at a bare paragraph.
- Gave the four Resources tiles the same icon language as the dashboard, replaced the repeated `1 s sample` labels with compact `1s` chips, and used the Windows display face for headings and large readings. The splash gained a subtle glass edge and consistent text rendering.

## v0.4.0 — 30 November 2026

### Performance
- Moved GPU counter polling and CPU/GPU temperature sampling into a dedicated `HardwareSampler` service with one pausable background loop. The window reads an immutable snapshot instead of waiting on driver calls.
- Paused live sampling, hardware polling and chart drawing while the window is minimized or hidden. Resuming starts a fresh 60-second chart window instead of faking continuity.
- Coalesced chart redraws at render priority and skipped them entirely when the dashboard is not visible.
- Ran the independent system-scan probes (OS, CPU, GPU, memory, storage, domain, Appx/winget, startup, services) in parallel instead of serialising them.
- Reused one installed-app inventory for 30 seconds so the dashboard scan and the Debloat planner do not launch PowerShell and winget twice for the same answer.
- Cached the last successful profile. The dashboard paints real cached values immediately and keeps their real scan time on the score card while the refresh runs.
- Cached UI state in memory and flushed it through a debounced, serialized background write, removing synchronous disk IO from navigation and chart toggles.

### Motion and cards
- Added a subtle scale-and-rise page transition and a glowing live point at the newest real chart sample.
- Gave every card a stronger hover elevation and added a running-version chip to the title bar.

### Fixes
- Anchored the chart's newest sample at "now" and replaced the polyline with path geometry, so a missing sample renders as a real gap instead of a false connection.
- Refreshed disk readings after a scan await, so a rescan started from the tray no longer scores a stale hidden-window reading.
- Made domain membership tri-state. A failed WMI query now shows "unavailable" instead of "not joined" and is not cached as a false negative.
- Kept the cached profile's "cached HH:mm" label visible on the score card for the whole refresh.
- A failed refresh now keeps the previous profile and names the scan time it came from.
- Cleared GPU and temperature readings on hide, so the first visible frame after resume cannot show values from before the pause.
- Serialized state-file flushes, preventing an older snapshot from overwriting a newer one.
- Disposed the WMI searchers and result collections used by each scan probe.

## v0.3.0

- Animated splash with real step pips, progress and a brand arc.
- Skeleton loading cards with a responsive shimmer for Startup and Debloating.
- Eased wheel scrolling across the dashboard, side rail, notice text and folder picker.
- Dialog entrance fades, richer card gradients, tinted icon tiles and corrected glyphs.
- Restored window position, size and maximized state reliably.
- Made the folder picker scroll in real pixels instead of jumping to the bottom.
- Removed the rescan button width shift and restored its accessible name.
- Fixed the "None areas" rescan toast grammar.
- Removed UI-thread stalls when opening sensors and reduced close-time blocking.
- Stopped chart temperatures from rendering `NaN` when a sensor is unavailable.
- Kept scan failures on the score card as a tooltip instead of leaking the error into an unrelated page.
- Brought the placeholder pages onto the same header, icon-tile and card system.

## v0.2.0

- Themed folder browser with keyboard support and remembered export location.
- Themed export dialog and report actions.
- Removed fixed boot padding and tightened shell spacing.

## v0.1.0

- Dashboard with measured CPU, memory, disk and score readings.
- Read-only Windows profile scan and Review page.
- Bundled Win11Debloat catalogue preview with installed-app matching.
- Licence activation, session summary, report export and startup log.