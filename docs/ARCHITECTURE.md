# Architecture

Nexus is one native WPF executable (`net8.0-windows`, .NET 8). It reads Windows
state through .NET, WMI, registry read APIs, PowerShell read-only probes and
LibreHardwareMonitor, then presents it in a Daylight workspace. Nothing is
installed as a service, nothing runs in a browser, and no reading leaves the
machine.

## Startup

`App.OnStartup` (`src/NexusDebloater/App.xaml.cs`):

1. Single-instance mutex; second instances show a notice and exit.
2. Recreate `startup.log` under `%LOCALAPPDATA%\NexusDebloater`.
3. `ThemeService.Initialize()` restores `themeMode` and `accent` before any
   window exists; `MotionPolicy.SetReduced(...)` restores the saved motion
   preference before the splash paints.
4. Platform check (`PlatformDetector`: Windows 10/11).
5. Offline licence check (`Services/Licensing`); unlicensed copies open
   `ActivationWindow`.
6. `SplashWindow` shows real boot steps while `MainWindow` is constructed.
7. `MainWindow.Show()`, splash fades out, `MainWindow.PlayIntro()` runs a short
   `MotionPolicy`-gated entrance.
8. `DispatcherUnhandledException` and domain exceptions are written to the log;
   the UI path shows `NoticeDialog` and shuts down rather than failing silently.

`OnExit` flushes the debounced `AppState` cache.

## Shell

`Views/MainWindow.xaml(.cs)` and `MainWindow.Commands.cs` own:

- Custom `WindowChrome` title bar (logo, page context, real save-status chip,
  update chip, min/max/restore/close), native DWM caption colour and rounded
  corners via `WindowFrame`, geometry persistence in `window.txt`.
- 256px grouped sidebar: DISCOVER (Overview, System Health), DEBLOAT (Installed
  Apps, App Removal, Windows Components, Cleanup), OPTIMISE (Startup Apps,
  Performance, Privacy & Settings), TOOLS (Storage Explorer, System Information,
  Activity & History), SYSTEM (Restore Centre, Diagnostics, Settings).
- Dotted `PageHost` inside a `ScrollViewer`; `PageSurface` carries a
  `LayoutTransform` for 100/110/120% content scale. Pages are created on first
  visit and cached; navigation calls `SetActive(true/false)` so pages pause
  work while hidden.
- Shell scan (`F5` / Scan System) runs `SystemDetector`, `InstalledAppsService`,
  `CleanupService` and `ProtectionProbe` in parallel, writes one manual scan
  entry to `ActivityLog`, and updates Overview and any loaded pages.
- Live sampling: `LiveMetrics` + `HardwareSampler` at 1 Hz, paused when the
  window is hidden/deactivated if `pauseInactive` is on, or when the user
  pauses on the Performance page. Cross-thread `MotionPolicy` and sampling
  state are updated on activation.
- `Ctrl+K` command palette: pages, actions, settings, installed apps (if
  `searchApps` is on), recent searches, arrow/Enter/Escape, grouping.
- Toast host: `ShowToast(message, error)` — `error=true` means failure. Pages
  raise `ToastRequested(message, success)` and the shell maps
  `ShowToast(message, !success)`.
- Undo: settings log payload `key=oldValue` (semicolon-separated). The shell
  parses it, restores each value, calls `ThemeService` / `MotionPolicy` /
  `ApplyPreferences`, marks the record consumed and logs the result.
- Report export, quick app-data backup, clear scan cache, clear activity
  history, update check/install, Build info, What's New.

## Pages and page contract

Every page is a `UserControl` under `Views/` and never references `MainWindow`.
The shared contract is documented in `docs/REBUILD-CONTRACT.md`. Typical events:

- `ToastRequested(string message, bool success)`
- `NavigateRequested(string pageKey)`
- page-specific requests (e.g. `PreferencesChanged`, `SaveStateChanged`,
  `ClearCacheRequested`, `CheckUpdatesRequested`, `InstallUpdateRequested`,
  `OpenInstalledRequested`, `UndoRequested`, `BackupRequested`), wired by
  `MainWindow.CreatePage`.

Pages:

| Key | View | Purpose |
| --- | --- | --- |
| `overview` | `OverviewPage` | 4 real-data cards, action panel, system summary, recent activity |
| `health` | `HealthPage` | CPU, memory, disk, Windows, architecture, protection warnings |
| `installed` | `InstalledAppsPage` | Inventory, filters, detail, confirmed verified removal |
| `debloat` | `DebloatPage` | Win11Debloat catalogue planner with SAFE/CAUTION/PROTECTED |
| `components` | `ComponentsPage` | Read-only optional features + protected services summary |
| `cleanup` | `CleanupPage` | Scan, preview, confirm, delete, report |
| `startup` | `StartupPage` | Read-only startup inventory + ms-settings shortcut |
| `performance` | `PerformancePage` | Live rings, charts, pause control |
| `privacy` | `PrivacyPage` | Privacy explanations + ms-settings shortcuts (read-only) |
| `storage` | `StoragePage` | Drive cards + read-only folder browser |
| `sysinfo` | `SystemInfoPage` | Hardware, Windows and build details |
| `activity` | `ActivityPage` | Searchable history, group/filter, clear |
| `restore` | `RestorePage` | Backups, setting undo, recovery notes |
| `diagnostics` | `DiagnosticsPage` | Build identity, environment checks, paths, log viewer |
| `settings` | `SettingsPage` | General, Appearance, Behaviour, Storage, Privacy, Updates, About |

## Services (`src/NexusDebloater/Services/`)

- `Detection/SystemDetector`, `HardwareSampler`, `LiveMetrics`, `GpuMetrics`,
  `HardwareSensors`, `StartupInventory`, `InstalledAppsService`,
  `InstalledAppScanner`, `ScanCache`, `PlatformDetector`: read-only detectors.
  `double.NaN` is the not-available sentinel.
- `InstalledAppsService`: reads uninstall registry keys and Store packages
  (`Get-AppxPackage` via PowerShell), classifies protected/caution/safe items,
  and removes only through:
  - Store: `Remove-AppxPackage` for the exact package, then checks presence.
  - Desktop: registered MSI product code through `msiexec /x /passive`, or the
    registered uninstall executable. Verifies the registry entry disappears.
  No folder force-deletion; failures return honest messages.
- `CleanupService`: scans current-user Temp, Windows Temp, Explorer
  `thumbcache_*.db` / `iconcache_*.db`, and Recycle Bin (Windows Shell P/Invoke
  on an STA thread; unavailable outside Windows). Deletion validates each full
  path starts with the category root, skips reparse/system entries, uses
  `IgnoreInaccessible`, records per-file skips/errors and actual deleted bytes.
- `AppState`: debounced `key=value` store in `state.txt`; `SaveNow()` reports
  real success.
- `ActivityLog`: JSON list (max 250, retention from `historyDays`), undo
  metadata, `Changed` event, `RemoveUndo(id)`.
- `BackupService`: zips local `state.txt`, `activity.json`, `startup.log`,
  `last-scan.json` plus a manifest into `%LOCALAPPDATA%\NexusDebloater\backups\`
  with no admin rights.
- `StorageService`, `SystemDetails`, `ProtectionProbe` (Windows Security Center
  via WMI read), `WindowsComponentsService` (PowerShell read of optional
  features/services), `CommandRunner` (bounded process runner), `ReportExporter`
  (Markdown/HTML, Daylight colours, measured rows only), `Updates/UpdateService`
  (GitHub release check, SHA-256 verification when provided, staging, helper
  script), `Licensing/` (offline device-bound key), `Theming/ThemeService`,
  `MotionPolicy`, `AppInfo`.

## Theming and motion

`ThemeService.Push()` computes Light or Dark palette (System reads the Windows
theme on activation), applies the selected accent (lightened for dark mode),
and writes frozen brushes/colours into `Application.Current.Resources`. Views
use `DynamicResource`, so switching mode or accent repaints live. `WindowFrame`
updates the DWM caption colour and rounded corners. `AppState` keys:
`themeMode`, `accent`, `reduceMotion`, `uiScale`, `startupPage`, `lastPage`,
`notifications`, `autoScan`, `pauseInactive`, `searchApps`, `chart`,
`autoUpdate`, `historyDays`, `searchRecent`.

`MotionPolicy.Enabled = !Reduced && SystemParameters.ClientAreaAnimation`. Every
animation in code asks it first; XAML button hover/press feedback is static.
`SplashWindow`, `ConfirmDialog`, `NoticeDialog`, `WhatsNewDialog`,
`BuildInfoDialog`, palette, toast, `NavRow`, `SwitchToggle`, `RingGauge`,
`Sparkline` and page transitions respect it. `RingGauge.Animate="False"` on live
readings prevents a new 560 ms animation every second.

## State and files

`%LOCALAPPDATA%\NexusDebloater\` holds `state.txt`, `activity.json`,
`window.txt`, `startup.log`, `last-scan.json`, `license.dat`, `backups\` and
exported reports. No configuration is written next to the executable.

## Build and release

```powershell
dotnet build src\NexusDebloater\NexusDebloater.csproj -c Release -warnaserror
```

Linux compile check:

```bash
dotnet build src/NexusDebloater/NexusDebloater.csproj -c Release \
  -p:EnableWindowsTargeting=true -warnaserror
```

`Nexus.bat` runs `tools/Launch-Nexus.ps1` (update current branch fast-forward
only, Release build, verify stamp, launch). A framework-dependent publish for
releases:

```bash
dotnet publish src/NexusDebloater/NexusDebloater.csproj -c Release -r win-x64 \
  --self-contained false -p:EnableWindowsTargeting=true
```

WPF cannot execute outside Windows; visual, animation, hardware and Windows API
verification requires a Windows launch.
