# PROJECT_AUDIT.md

Audit of the existing Nexus Tweaking Utility (v1.0.0) before the Daylight
reconstruction, followed by the rebuild strategy that was executed.

Method: source inspection of the repository on the Linux build VM. The WPF
application could not be launched or screenshotted in this environment, so the
audit is based on code, XAML, project files, docs and build behaviour, not on a
runtime recording.

## 1. What existed

### Technology and entry point
- C# / WPF desktop application targeting `net8.0-windows`, SDK style project
  `src/NexusDebloater/NexusDebloater.csproj`.
- Entry point `App.xaml.cs`: single-instance mutex, startup log, theme
  initialisation, platform check, offline licence gate (`LicenseService`),
  splash window, then `MainWindow`.
- `app.manifest`: `asInvoker`, PerMonitorV2 DPI awareness.
- Output was a framework-dependent Windows executable.

### UI structure (Obsidian, dark-only)
- `MainWindow.xaml` carried the shell, title bar, sidebar, command palette and
  the Home dashboard in one large file; `MainWindow.xaml.cs` and
  `MainWindow.Commands.cs` carried navigation, sampling, palette, updates,
  exports and dialogs.
- Secondary pages were `ReviewPage`, `ResourcesPage`, `StartupPage`,
  `DebloatPage` and `SettingsPage`, created lazily.
- Dialog/window set: `NoticeDialog`, `BuildInfoDialog`, `WhatsNewDialog`,
  `SaveReportDialog`, `FolderBrowserDialog`, `SplashWindow`, `ActivationWindow`.
- Design system: `Assets/Styles/FluentDark.xaml` and
  `Services/Theming/ThemeService.cs` — near-black surfaces, ember-red accent,
  gold support colour, six palettes, Solid/Frosted/Liquid "glass" modes and
  backdrop settings. Motion was gated by `MotionPolicy`.

### Existing features
- Home dashboard with live CPU/GPU/memory/disk readings, rings, sparklines and
  a 60-second chart, plus an optimisation **score/grade** heuristic.
- System scan via WMI/registry/PowerShell-backed detectors
  (`Services/Detection/`): platform, hardware, live metrics, startup inventory,
  installed-app ID scanner, GPU metrics, scan cache.
- Startup inventory page (read-only listing, missing-target flags).
- Debloating planner over the vendored Win11Debloat catalogue
  (`Services/Catalog/AppCatalogue.cs`, `Services/Planning/DebloatPlanner.cs`) —
  preview only, no removal itself.
- Startup/process/service/system facts and a Markdown/HTML report exporter
  (`Services/Reporting/ReportExporter.cs`).
- Settings persistence in `state.txt` (`Services/AppState.cs`), window geometry
  in `window.txt`, scan cache in `last-scan.json`.
- GitHub release update check and staged PowerShell updater
  (`Services/Updates/UpdateService.cs`).
- Offline device-bound licence activation (`Services/Licensing/`).
- `Nexus.bat` + `tools/Launch-Nexus.ps1` launcher (update current branch,
  Release build, verify stamp, start).

### Dependencies in the old project
- `CommunityToolkit.Mvvm` 8.3.2
- `System.Management` 9.0.0
- `System.Diagnostics.PerformanceCounter` 8.0.0
- `LibreHardwareMonitorLib` 0.9.4
- `System.Security.Cryptography.ProtectedData` 8.0.0
- `Hardcodet.NotifyIcon.Wpf` 1.1.0 (unused once the tray host was removed)
- Vendored `vendor/Win11Debloat/` catalogue/scripts (unmodified upstream).

### State and files
- `%LOCALAPPDATA%\NexusDebloater\`: `state.txt`, `window.txt`, `startup.log`,
  `last-scan.json`, licence data, exports, backups.
- No database, no service installation, no telemetry.

## 2. Problems found

### Visual / UX
- Dark-only Obsidian interface; no light theme, so the requested warm cream
  "Daylight" workspace did not exist.
- Old shell mixed many responsibilities; pages were inconsistent in spacing,
  headers, cards and dialog styling.
- "Glass" settings and atmospheric imagery added visual complexity and runtime
  cost without clear user value.
- `ReviewPage` and `ResourcesPage` overlapped newer surfaces and were no longer
  part of the intended navigation; the required 15-destination information
  architecture (Overview, Health, Installed Apps, App Removal, Components,
  Cleanup, Startup, Performance, Privacy, Storage, System Info, Activity,
  Restore, Diagnostics, Settings) did not exist.
- Sidebar had only a few destinations and no grouped organisation.
- Settings lacked theme mode, accent selection, content scale, retention,
  storage locations, privacy explanation and reset-to-defaults.

### Functionality
- Home showed a heuristic optimisation score/grade and "connected" style
  status chips even when no service was checked. That conflicted with the
  measured-data-only rule.
- No installed-application inventory with uninstall workflows, publisher/version
  details, risk classification or removal verification.
- No Cleanup Centre: no real scan/preview/confirm/report flow for temporary
  files.
- No Restore Centre, application-data backup, activity history or undo for
  setting changes.
- Startup and privacy information was limited; no Windows Features or
  protection overview page.
- Command palette covered only a small set of destinations/actions and did not
  search settings or installed apps.
- Report exporter embedded the old dark styling and score/grade fields.

### Code / maintainability
- Large code-behind files and multiple overlapping models (`RemovableApp`,
  `ResourceRow`, `PaletteCommand`) left behind by earlier redesigns.
- Dead controls/services were still compiled: `AuroraField`, `LatticeField`,
  `HoverMotion`, `TrayHost`, `ResourceSampler`.
- Unused assets (`nexus-atmosphere.jpg`, `nexus-ember.jpg`, `nexus-glyph.png`)
  and package reference (`Hardcodet.NotifyIcon.Wpf`) remained.
- Settings/undo payload support was missing; activity history did not exist.
- No tests existed, and no warning-free build guarantee beyond the launcher's
  own command.
- Some XAML button hover/press animations ran via `Storyboard` without checking
  `MotionPolicy`, so reduced motion was not fully respected.

## 3. Rebuild strategy (executed)

1. **Keep the platform and proven backend.** Stay on C#/WPF/.NET 8. Preserve
   licence, update, Win11Debloat catalogue, hardware sampling, scan cache,
   launcher and elevation-free manifest. Do not migrate frameworks.
2. **Replace the design foundation first.** Define Daylight tokens in
   `FluentDark.xaml`; make `ThemeService` the single owner of Light/Dark/System
   plus accents and rebuild every themed brush in `Push()`; add a shared
   confirmation dialog, component styles and page header patterns.
3. **Rebuild the shell.** Custom title bar, 256px grouped sidebar with 15
   destinations, dotted canvas, bottom status bar, command palette, toasts,
   content scale, lazy page creation and a shell↔page contract (events such as
   `ToastRequested(message, success)`, `NavigateRequested`, pages never touch
   `MainWindow`).
4. **Rebuild the dashboard.** Four measured cards, action panel, summary and
   real activity with empty state; remove score/grade UI and fake statuses.
5. **Add missing real functionality.** Installed-app inventory and verified
   removal; safe cleanup scan/preview/delete/report; read-only
   startup/privacy/components; live performance; storage explorer; system
   information; activity history; backups; restore/undo; diagnostics.
6. **Centralise safety.** Protected-item classification for Windows, runtime
   and security apps; removal only via registered uninstaller/MSI/`Remove-AppxPackage`;
   no registry writes, no security-service changes, no personal-file deletion;
   confirmation before destructive actions; operation logging.
7. **Clean up and verify.** Remove dead pages/controls/assets/package; gate
   motion through `MotionPolicy`; update reports; fix all warnings/errors;
   statically validate XAML resources; add a Linux-runnable QA harness for
   cleanup/state/activity/backup; write honest docs and limitations.

## 4. Result and residual risk

Completed in source on branch `ember-1.0`: full Daylight shell, 15 pages, new
services, safety flows, settings/undo/activity/backup and updated docs. Release
build succeeds with 0 warnings / 0 errors; 46 harness checks pass.

Residual risk is runtime-only: WPF visuals, animation feel, Windows API calls
(Appx, WMI, sensors, Recycle Bin, uninstallers, Windows Features, update helper)
and DPI/window-chrome behaviour were not executed here. The Windows checklist in
[PROJECT_STATUS.md](PROJECT_STATUS.md) lists the required verification before
calling the product finished.
