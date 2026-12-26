# PROJECT_STATUS.md

Last updated: 26 December 2026
Branch: `ember-1.0` (working tree uncommitted)
Version: **1.0.0** — Daylight reconstruction
Workspace: `/workspace/chats/bea7507e31e1db8214a0f1a9`

## Current state: source-complete, build verified, runtime unverified on Windows

The application compiles to 0 warnings / 0 errors with `-warnaserror` for
`net8.0-windows`. Linux-compatible logic checks pass. No WPF window has been
launched in this environment, so visual quality, animations and all Windows
integrations still need the Windows checklist at the end of this file.

## What was completed

### Phase 0 — Audit
- Inventoried the v1.0.0 WPF/Obsidian codebase, services, dependencies, pages,
  state files and dead code; wrote [PROJECT_AUDIT.md](PROJECT_AUDIT.md).
- Recorded the page/shell contract in [docs/REBUILD-CONTRACT.md](docs/REBUILD-CONTRACT.md).

### Phase 1 — Design foundation and shell
- Replaced the dark-only Obsidian tokens with the warm Daylight system in
  `Assets/Styles/FluentDark.xaml`: cream canvas, ivory cards, grouped sidebar,
  blue accent, status colours, component styles and one `Ico.*` stroke family.
- `ThemeService` now owns Light / Dark / System themes and five accents
  (`harbour`, `sage`, `amber`, `brick`, `iris`), persisted as `themeMode` and
  `accent`. Every themed `DynamicResource` key is rebuilt in `Push()`.
- New shell in `MainWindow.xaml(.cs)` + `MainWindow.Commands.cs`: custom title
  bar with real save status, 256px grouped sidebar with 15 lazy destinations,
  dotted canvas, content-scale transform (100/110/120%), bottom status bar,
  Ctrl+K command palette, toasts, geometry persistence and keyboard shortcuts.
- `MotionPolicy` gates every code-driven animation; XAML button styles now use
  static hover/press states so reduced motion is always respected. Splash reads
  the saved reduced-motion preference before it paints.
- `RingGauge.Animate` is a dependency property so `Animate="False"` in XAML is
  safe.
- Dialogs/splash/activation restyled: `ConfirmDialog` (new shared confirmation),
  `NoticeDialog`, `BuildInfoDialog`, `WhatsNewDialog`, `SaveReportDialog`,
  `FolderBrowserDialog`, `SplashWindow`, `ActivationWindow`.

### Phase 2 — Dashboard
- `OverviewPage` rebuilt with four real-data cards (System Status, Storage,
  Installed Apps, Cleanup Opportunities), the four-action panel
  ("Ready to tidy up your system?"), system summary and recent activity with an
  empty state. No scores or invented values.

### Phase 3 — Functional pages
- Rebuilt all feature pages as lazy `UserControl`s: Installed Applications,
  App Removal (Debloat Centre planner), Windows Components, Cleanup Centre,
  Startup Apps, System Health, Performance, Privacy & Settings, Storage
  Explorer, System Information.
- New services:
  - `InstalledAppsService` — registry uninstall entries and Store packages,
    protected-item rules, removal via registered uninstaller / MSI /
    `Remove-AppxPackage`, re-scan verification, failure honesty.
  - `CleanupService` — safe four-category scan/delete with root-prefix checks,
    reparse/system skipping, progress, skip/error accounting and an opt-in
    Recycle Bin through Shell P/Invoke on an STA thread.
  - `StorageService`, `SystemDetails`, `ProtectionProbe`,
    `WindowsComponentsService`, `CommandRunner`.
- `DebloatPage` classifies catalogue matches as SAFE / CAUTION / PROTECTED and
  never removes items; it opens Installed Applications for the confirmed flow.
- Startup Apps, Privacy & Settings and Windows Components are read-only and use
  `ms-settings:` / Windows Features shortcuts.

### Phase 4 — History, search, recovery
- `ActivityLog` (JSON, 250-record cap, retention days) records real operations.
- `BackupService` zips local state/history/log/cache without admin rights.
- `RestorePage` lists backups and undoable setting changes; reversible settings
  (theme, accent, motion, scale, etc.) store `key=oldValue` payloads and undo
  through `MainWindow`.
- `Palette` searches pages, actions, settings and optionally installed apps,
  with recent searches, grouped results and keyboard execution.
- `ReportExporter` Markdown/HTML updated to Daylight colours; the fake
  Score/Grade fields and CSS were removed from reports entirely.
- Settings page rebuilt with General (including honest English-only language
  note), Appearance, Behaviour, Storage, Privacy, Updates and About sections.

### Phase 5 — QA
- Build: **0 warnings, 0 errors** (Release, Windows targeting, `-warnaserror`).
- Publish: framework-dependent win-x64 publish succeeded; output at
  `dist/win-x64/NexusDebloater.exe` (ignored by git, not runtime-tested).
- Static XAML scan: well-formed XML, no duplicate `x:Key`, no missing
  `StaticResource`/`DynamicResource` keys, no themed `DynamicResource` key
  missing from `ThemeService.Push()`.
- Logic harness in `tools/QaHarness`: **46 checks passed** (38 + 8 across two
  processes) for cleanup fixtures, state persistence, activity undo, backup.
- Removed dead code and unused dependencies: `ReviewPage`, `ResourcesPage`,
  `AuroraField`, `LatticeField`, `HoverMotion`, `TrayHost`, `ResourceSampler`,
  `ResourceRow`, `PaletteCommand`, unused Obsidian images, and the
  `Hardcodet.NotifyIcon.Wpf` package reference.

### Phase 6 — Delivery docs
- `PROJECT_AUDIT.md`, `PROJECT_STATUS.md`, `README.md`, `AGENTS.md`,
  `docs/ARCHITECTURE.md`, `docs/DESIGN-BRIEF.md`, `docs/SAFETY.md`,
  `docs/HANDOFF-PROMPT.md`, `CHANGELOG.md` updated for Daylight.
- `Nexus.bat` remains the only launcher.

## Checks run (exact commands and results)

```bash
export DOTNET_ROOT=$HOME/.dotnet
export PATH=$HOME/.dotnet:$HOME/.dotnet/tools:$PATH
dotnet build src/NexusDebloater/NexusDebloater.csproj -c Release \
  -p:EnableWindowsTargeting=true -warnaserror
# Build succeeded. 0 Warning(s), 0 Error(s)

dotnet build tools/QaHarness/Harness.csproj -c Release
# Build succeeded. 0 Warning(s), 0 Error(s)
# phase1: 38 PASS / 0 FAIL, phase2: 8 PASS / 0 FAIL
```

## Not verified (must be done on Windows)

| Area | Why it is unverified |
| --- | --- |
| Entire visual UI, layout, spacing, contrast, animations | No WPF runtime or screenshots on Linux |
| Title bar drag / resize / maximise / restore, DPI, theme caption | Windows-only window chrome |
| Light/Dark/System live switching, accent push, reduced motion live | Needs interactive run |
| Installed-app registry scan, Appx PowerShell scan | Windows APIs / PowerShell |
| Uninstaller execution, MSI, `Remove-AppxPackage`, re-scan | Destructive on a real machine; needs a test VM |
| Cleanup on real Temp, Windows Temp ACLs, locked thumbnails, Recycle Bin P/Invoke | Windows-only paths/Shell |
| Hardware sampling, sensors, GPU readings, WMI | Windows drivers / API |
| Windows Features PowerShell read, ProtectionProbe | Windows-only |
| Startup/Privacy shortcuts, `ms-settings:` | Windows shell |
| Update download/stage/helper | GitHub release + Windows process |
| License activation flow | Windows / existing licence files |

## Known limitations and honest notes

- WPF app cannot run on Linux; compile + static checks are not visual proof.
- Language is English only; the Settings page states this instead of offering a
  dead switch.
- Cleanup categories are deliberately narrow; Recycle Bin is opt-in and
  Windows-only; files needing elevation are skipped and counted.
- Removal is app-by-app and not automatically reversible; the UI says so.
- Startup and Privacy pages do not modify Windows settings.
- `ReportSnapshot` no longer has a score/grade; reports contain measured rows
  only.
- Existing offline activation remains part of startup.
- Working tree is uncommitted; commit/push was not requested.

## Windows verification checklist (next step)

1. Run `Nexus.bat -NoUpdate` on Windows with the .NET 8 SDK.
2. Log in past activation if prompted.
3. Check the Overview cards, empty activity state, then press F5 and confirm
   real values appear; verify no card shows a fabricated fallback.
4. Visit all 15 sidebar destinations; check selected state, scrolling at
   1040×680 and 1420×880, and content scale at 110% / 120%.
5. Toggle Light / Dark / System and each accent; restart and confirm persistence.
   Toggle reduced motion and confirm decorative animations snap/stop.
6. Open Ctrl+K; test page, action, setting and app search; press Enter/Escape.
7. Installed Apps: filter/search/sort, inspect details, verify a protected item
   cannot be removed. Test removal only on a disposable VM/app.
8. Cleanup: scan, inspect preview sizes, uncheck/check categories, run on safe
   fixture files in your own Temp, verify report counts and skipped items.
9. Test ConfirmDialog/NoticeDialog/WhatsNew/BuildInfo/FolderBrowser/SaveReport.
10. Run `tools\Capture-Nexus.ps1` if it still matches the new navigation; fix
    selectors or take manual screenshots into `screenshots\`.
