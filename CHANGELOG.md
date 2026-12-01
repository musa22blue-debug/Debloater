# Changelog

All notable changes to Nexus Tweaking Utility. The in-app **What's New** dialog highlights the current release; this file is the complete history.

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