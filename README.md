# NEXUS — Daylight

A native Windows desktop utility built with WPF on .NET 8 (`net8.0-windows`).
Nexus inventories installed software, previews safe temporary-file cleanup,
reads live hardware and Windows information, and keeps a local history of what
it did. Version **1.0.0**; the UI is the **Daylight** workspace: warm cream
surfaces, a grouped sidebar, a dotted content canvas, a custom title bar and a
persistent status bar, with Light, Dark and System themes.

The rebuild is complete in source and verified at build level. WPF cannot run
on Linux, so the visual result and Windows-only operations still need a
Windows smoke test; see [Testing status](#testing-status).

## What is in the app

- **Overview** — System Status, Storage, Installed Apps and Cleanup
  Opportunities cards built from measured data; an action panel; a system
  summary; and real recent activity with an empty state.
- **System Health** — CPU, memory, storage, Windows version, architecture and
  protection state, with `n/a` for anything that could not be measured. No
  health score.
- **Installed Applications** — desktop registry uninstall entries and Store
  packages are scanned separately; search, source/risk filters, sorting, card
  and compact views, a details pane, and removal through the registered
  uninstaller or `Remove-AppxPackage` after confirmation and a re-scan.
- **App Removal** — a planner over the vendored Win11Debloat catalogue with
  SAFE / CAUTION / PROTECTED classification. It never removes anything itself;
  selected items open Installed Applications for the confirmed workflow.
- **Windows Components** — read-only optional-feature and protection summary
  with a shortcut to Windows' own Optional Features dialog.
- **Cleanup Centre** — real scan and preview of current-user Temp, Windows
  Temp, Explorer thumbnail/icon caches and an explicitly opt-in Recycle Bin.
  Confirmation is always required and the report shows actual deleted counts,
  skipped files, errors and reclaimed bytes.
- **Startup Apps / Privacy & Settings** — read-only inventories with
  `ms-settings:` shortcuts. They do not edit the registry or disable security.
- **Performance** — live CPU, memory, disk and optional GPU readings, sparkline
  charts, pause control and the existing pausable 1 Hz sampler.
- **Storage Explorer** — drive usage cards and a read-only folder browser.
- **System Information** — hardware, Windows and build details.
- **Activity & History / Restore Centre / Diagnostics** — local action log,
  application-data backups, undo for reversible setting changes, build and
  environment diagnostics, and startup log viewing/copying.
- **Settings** — General, Appearance, Behaviour, Storage, Privacy, Updates and
  About. Theme, accent, content scale, reduced motion, startup page, notifications,
  scan/search/chart preferences, history retention and update preference persist
  in `state.txt`.
- **Command palette** — `Ctrl+K` searches pages, actions, settings and (when
  enabled) installed apps, with keyboard selection, recent searches and
  navigation that actually runs.

## Safety

Nexus does not edit the registry, disable Defender, Firewall, Windows Update,
SmartScreen, UAC or Windows services, run undocumented destructive scripts, or
delete personal files. Removal uses only registered uninstallers or the
documented Store package command and verifies the result by re-scanning.
Cleanup never includes Downloads, Documents, Desktop, browser data or Windows
component stores. Operations require confirmation and are logged locally. The
manifest requests `asInvoker`; the app never asks for elevation for itself.

See [docs/SAFETY.md](docs/SAFETY.md) and [PROJECT_AUDIT.md](PROJECT_AUDIT.md).

## Build

Requirements on Windows: Windows 10/11, .NET 8 SDK, PowerShell 5.1+ (7 preferred).

```powershell
dotnet build src\NexusDebloater\NexusDebloater.csproj -c Release -warnaserror
```

Compile check on Linux/macOS (WPF still needs Windows to run):

```bash
dotnet build src/NexusDebloater/NexusDebloater.csproj -c Release -p:EnableWindowsTargeting=true -warnaserror
```

Current result: **0 warnings, 0 errors**. Output on Windows is under
`src\NexusDebloater\bin\Release\net8.0-windows\NexusDebloater.exe` (an RID
subfolder is also produced on some SDKs). A fresh framework-dependent win-x64
publish was also produced at `dist\win-x64\NexusDebloater.exe`; it has not been
run on Windows yet. `dist/` is ignored by git.

## Launch

Double-click **Nexus.bat** in the repository root. It is the only launcher:

- updates the checked-out branch from the Nexus remote (fast-forward only),
- builds Release and verifies the executable's version/update stamp,
- starts Nexus.

Options: `Nexus.bat -NoUpdate`, `-Status`, `-NoBuild`, `-NoLaunch`,
`-SaveLocalEdits` (keeps tracked edits in a dated git stash before updating).
The launcher never resets work or switches branches.

The existing offline licence gate is unchanged: if `license.dat` is missing, the
activation window opens before the main window. Data lives in
`%LOCALAPPDATA%\NexusDebloater\` (`state.txt`, `activity.json`, `window.txt`,
`startup.log`, `last-scan.json`, licence, backups, exported reports).

## Updates

The app can check published GitHub releases. **Settings → Updates** has
automatic update checks (on by default; checks only, nothing downloads without
an action), a manual check, and an explicit install step. The downloader
verifies the release SHA-256 when a checksum asset is available, stages the
archive and only then starts the helper. Release publishing is controlled by
`.github/workflows/release.yml`.

## Project layout

| Path | Purpose |
| --- | --- |
| `src/NexusDebloater/Views/MainWindow.xaml(.cs)` | Shell: title bar, grouped sidebar, dotted page host, status bar, toasts |
| `src/NexusDebloater/Views/MainWindow.Commands.cs` | Palette, toast, updates, reports, backup, cache/history clearing, undo |
| `src/NexusDebloater/Views/*Page.xaml(.cs)` | 15 lazy pages: Overview, Health, InstalledApps, Debloat, Components, Cleanup, Startup, Performance, Privacy, Storage, SystemInfo, Activity, Restore, Diagnostics, Settings |
| `src/NexusDebloater/Views/*Dialog.xaml(.cs)`, `SplashWindow`, `ActivationWindow` | Restyled Daylight dialogs, splash and activation |
| `src/NexusDebloater/Assets/Styles/FluentDark.xaml` | Daylight tokens, component styles, Ico.* geometry |
| `src/NexusDebloater/Services/Theming/ThemeService.cs` | Light/Dark/System palette, five accents, runtime brush push |
| `src/NexusDebloater/Services/` | Cleanup, InstalledApps, ActivityLog, Backup, Storage, SystemDetails, ProtectionProbe, WindowsComponents, CommandRunner, reports, updates, licensing |
| `src/NexusDebloater/Services/Detection/` | System/hardware/live metrics, startup inventory, app scanner |
| `src/NexusDebloater/Controls/` | `NavRow`, `RingGauge`, `Sparkline`, `SwitchToggle`, `WindowFrame`, `Curves` |
| `tools/QaHarness/` | Linux-runnable logic checks for cleanup, state, activity and backup |
| `docs/REBUILD-CONTRACT.md` | Page/shell contract used by the rebuild |
| `vendor/Win11Debloat/` | Unmodified upstream catalogue and scripts (see `docs/ATTRIBUTION.md`) |

The old Obsidian-only pages (`ReviewPage`, `ResourcesPage`) and unused controls
(`AuroraField`, `LatticeField`, `HoverMotion`, `TrayHost`, `ResourceSampler`,
`PaletteCommand`) were removed in the rebuild.

## Testing status

What was checked in this Linux environment:

- `dotnet build ... -c Release -p:EnableWindowsTargeting=true -warnaserror`:
  **0 warnings, 0 errors**.
- Static XAML checks across every file: all files are well-formed XML; no
  duplicate `x:Key`; every `StaticResource`/`DynamicResource` key used in XAML
  exists; every `DynamicResource` key that maps to a themed resource is rebuilt
  by `ThemeService.Push()`.
- `tools/QaHarness` (net8.0 console harness linked against the real service
  source): **46 checks passed** covering `CleanupService` scan/delete with
  fixtures and protected-path checks, empty-selection guard, thumbnail/icon
  cache handling, recycle-bin unavailability reporting, `AppState` save/restart
  persistence, `ActivityLog` add/undo/persistence, and `BackupService` archive
  contents/listing.
- `dotnet publish -c Release -r win-x64 --self-contained false
  -p:EnableWindowsTargeting=true` completed and produced
  `dist/win-x64/NexusDebloater.exe` with the vendor catalogue.
- C# compile and XAML compile cover every page, dialog, event handler and
  binding target at the type level.

What was **not** checked: no WPF window was started, no screenshot was taken,
and no Windows API was exercised live. Visual polish, animations, window
chrome, DPI behaviour, Store/registry scanning, hardware sensors, Recycle Bin
P/Invoke, Windows Features, uninstallers, `ms-settings:` shortcuts and update
installation must be verified on Windows. Use `Nexus.bat -NoUpdate` and
`tools\Capture-Nexus.ps1` (legacy capture script; selectors may need updating
for the new sidebar) for that pass. See [PROJECT_STATUS.md](PROJECT_STATUS.md).

## Known limitations

- WPF is Windows-only; this rebuild was compiled, not run.
- The in-app language is English only; there is no language switch.
- Startup Apps and Privacy & Settings are read-only by design.
- Recycle Bin cleanup and Windows Temp need the rights Windows grants the
  current session; skipped files are reported honestly.
- Hardware temperature/GPU readings depend on drivers and
  LibreHardwareMonitor; unavailable readings show `n/a`.
- Removal is one app at a time with explicit confirmation; uninstalling is not
  reversible by Nexus.
- The offline licence activation flow is preserved from the existing app.

## More docs

- [PROJECT_AUDIT.md](PROJECT_AUDIT.md) — what existed, what was wrong, rebuild strategy.
- [PROJECT_STATUS.md](PROJECT_STATUS.md) — completed work, checks, limitations, next steps.
- [CHANGELOG.md](CHANGELOG.md) — full history, including the Daylight entry.
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — startup, layers, data flow.
- [docs/DESIGN-BRIEF.md](docs/DESIGN-BRIEF.md) — Daylight design system.
- [docs/REBUILD-CONTRACT.md](docs/REBUILD-CONTRACT.md) — page/shell contract.
- [AGENTS.md](AGENTS.md) — rules and file map for future coding sessions.
