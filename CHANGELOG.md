# Changelog

All notable changes to Nexus Tweaking Utility. The in-app **What's New** dialog highlights the current release; this file is the complete history.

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