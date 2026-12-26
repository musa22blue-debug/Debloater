# AGENTS.md — operating memory for Nexus

Read this before changing code. It records what Nexus is, how to build and
check it, the non-negotiable safety rules, and where things live.

Nexus Tweaking Utility is a single native WPF app (`net8.0-windows`, .NET 8)
over the vendored Win11Debloat catalogue. The version stays **1.0.0**; builds
are told apart by the **update stamp** (short commit, `-dirty` when the tree has
source edits) and the **build clock** shown in the app.

The current UI is **Daylight** (warm cream Light theme first, plus Dark and
System and five accent presets). The old Obsidian dark UI and its design notes
are superseded. See [docs/DESIGN-BRIEF.md](docs/DESIGN-BRIEF.md) and
[docs/REBUILD-CONTRACT.md](docs/REBUILD-CONTRACT.md).

---

## Hard rules

1. **Compiling is not seeing.** WPF cannot run on Linux or macOS. Never write
   "looks right", "fixed", "smooth", "matches the reference" or "polished"
   unless you have a Windows screenshot of that exact screen. If you could not
   look, say so plainly.
2. **A duplicate `x:Key` breaks WPF resource lookup.** After any XAML edit,
   check for duplicate keys and for missing `StaticResource` / `DynamicResource`
   keys.
3. **The build must stay at 0 warnings / 0 errors** with `-warnaserror`.
4. **Every number on screen must be measured.** Unavailable readings show `n/a`
   (or `—` where the page already uses it). No random values, no invented
   telemetry, no fake connected states, no health score.
5. **Motion goes through `MotionPolicy`.** Never start a decorative animation
   without checking it. Button style hover/press states are static on purpose so
   reduced motion is always respected.
6. **Palette contract.** Any themed brush consumed with `DynamicResource` must
   exist in `Assets/Styles/FluentDark.xaml` **and** be rebuilt in
   `ThemeService.Push()`, or a theme switch leaves it stale. Use Daylight tokens
   (cream `#F5F2E9`, card `#FFFDF8`, sidebar `#F0EDE3`, ink `#30352F`, accent
   `#478CCB` and its pushed variants); do not hardcode colours a theme owns.
7. **Safety is non-negotiable.** Never edit the registry, disable Defender,
   Firewall, Windows Update, SmartScreen, UAC or Windows services, run
   undocumented destructive PowerShell, force-delete app folders, delete
   personal folders, or silently change OS settings. Removal only through
   registered uninstallers / MSI / `Remove-AppxPackage` with confirmation and
   verification. Startup, Privacy and Components stay read-only.
8. **Page contract.** Pages are lazy `UserControl`s that never reference
   `MainWindow`. They raise events: `ToastRequested(string message, bool success)`
   (true = success), `NavigateRequested(string pageKey)`, and page-specific
   requests handled by the shell. The shell maps `success=true` to a non-error
   toast.
9. **Never commit or push unless the owner asks.** Never commit
   `Backup-NexusDebloater.ps1`, `NexusDebloater_backup_*.zip`, `icon-preview.png`,
   `bin/`, `obj/`, `.freebuff/`. They are local-only and ignored.
10. **Version stays 1.0.0** unless the owner explicitly asks for a bump. Build
    identity is owned by `AppInfo`; do not add a second source of truth.
11. **One launcher.** `Nexus.bat` is the only Windows launcher. Do not add a
    second `.cmd`/`.bat`/`.ps1` launcher at the repository root.

---

## Build and checks

Requirements on Windows: Windows 10/11, .NET 8 SDK, PowerShell 5.1+ (7 preferred).

```powershell
# Release build with warnings as errors
dotnet build src\NexusDebloater\NexusDebloater.csproj -c Release -warnaserror

# launch/update/build/verify (the only launcher)
.\Nexus.bat -NoUpdate
.\Nexus.bat -Status
```

On Linux/macOS (compile check only; the app cannot run there):

```bash
export DOTNET_ROOT=$HOME/.dotnet
export PATH=$HOME/.dotnet:$HOME/.dotnet/tools:$PATH
dotnet build src/NexusDebloater/NexusDebloater.csproj -c Release \
  -p:EnableWindowsTargeting=true -warnaserror
```

Linux-runnable logic harness (cleanup, state, activity, backup):

```bash
dotnet build tools/QaHarness/Harness.csproj -c Release
QA="$PWD/.qa-run"; rm -rf "$QA"; mkdir -p "$QA/temp" "$QA/data"
export XDG_DATA_HOME="$QA/data" TMPDIR="$QA/temp" DOTNET_EnableDiagnostics=0
dotnet tools/QaHarness/bin/Release/net8.0/Harness.dll phase1
dotnet tools/QaHarness/bin/Release/net8.0/Harness.dll phase2
rm -rf "$QA"
```

Expected: 38 + 8 PASS, 0 FAIL. Clean up the scratch `.qa-run` directory.

Runtime data: `%LOCALAPPDATA%\NexusDebloater\` (`state.txt`, `activity.json`,
`window.txt`, `startup.log`, `last-scan.json`, licence, `backups\`). Nothing is
written next to the exe.

Build stamp: `<Target Name="NexusBuildStampFromGit">` reads
`git rev-parse --short=7 HEAD`, appends `-dirty` for uncommitted changes under
`src`, `vendor` or `tools`, and injects `NexusBuildStamp` and
`InformationalVersion=1.0.0+<stamp>`. A ZIP build without `.git` shows
`Update: local`.

### Windows visual/QA loop

`tools/Capture-Nexus.ps1` is the legacy screenshot harness. It was written for
the old six-page navigation and may need selector/shortcut updates for the
Daylight sidebar. Until it is updated, take manual screenshots into
`screenshots/` (ignored by git) at 1420×880, 1040×680 and 125% scaling, in
Light and Dark, and inspect them. Nothing visual is verified until then.

---

## Where things live

| Path | What it owns |
| --- | --- |
| `src/NexusDebloater/App.xaml.cs` | Startup, single instance, licence gate, splash, `MainWindow`, crash notices |
| `src/NexusDebloater/Views/MainWindow.xaml(.cs)` | Shell: title bar, grouped 15-item sidebar, dotted page host, status bar, geometry, scanning, sampling |
| `src/NexusDebloater/Views/MainWindow.Commands.cs` | Palette, toast, updates, report export, quick backup, cache/history clearing, undo, theme toggle helper |
| `src/NexusDebloater/Views/*Page.xaml(.cs)` | Overview, Health, InstalledApps, Debloat, Components, Cleanup, Startup, Performance, Privacy, Storage, SystemInfo, Activity, Restore, Diagnostics, Settings |
| `src/NexusDebloater/Views/ConfirmDialog.xaml(.cs)` | Shared confirmation dialog (`Ask(...)`) |
| `src/NexusDebloater/Views/{NoticeDialog,BuildInfoDialog,WhatsNewDialog,SaveReportDialog,FolderBrowserDialog,SplashWindow,ActivationWindow}.*` | Daylight dialogs/windows |
| `src/NexusDebloater/Assets/Styles/FluentDark.xaml` | Daylight tokens, component styles, `Ico.*` geometry (file name kept for compatibility) |
| `src/NexusDebloater/Services/Theming/ThemeService.cs` | Light/Dark/System palette, five accents, every runtime brush in `Push()` |
| `src/NexusDebloater/Controls/` | `NavRow`, `RingGauge`, `Sparkline`, `SwitchToggle`, `WindowFrame`, `Curves`, `StringVisibilityConverter` |
| `src/NexusDebloater/Services/` | `CleanupService`, `InstalledAppsService` (Detection), `ActivityLog`, `BackupService`, `StorageService`, `SystemDetails`, `ProtectionProbe`, `WindowsComponentsService`, `CommandRunner`, `ReportExporter`, `UpdateService`, `AppInfo`, `AppState`, `MotionPolicy`, licensing |
| `src/NexusDebloater/Services/Detection/` | System/hardware/live metrics, startup inventory, app scanner, scan cache |
| `src/NexusDebloater/Models/` | `InstalledApp`, `LiveSnapshot`, `SystemSpecs`, `RemovableApp` |
| `tools/QaHarness/` | Linux-runnable logic checks |
| `tools/Launch-Nexus.ps1`, `Nexus.bat` | Launcher |
| `vendor/Win11Debloat/` | Unmodified upstream catalogue and scripts |
| `docs/` | Architecture, design brief, safety, rebuild contract, attribution |

Removed in the rebuild: `ReviewPage`, `ResourcesPage`, `AuroraField`,
`LatticeField`, `HoverMotion`, `TrayHost`, `ResourceSampler`, `ResourceRow`,
`PaletteCommand`, unused Obsidian images, `Hardcodet.NotifyIcon.Wpf`.

---

## Daylight in one screen

Canonical tokens live in `FluentDark.xaml`; `ThemeService.Push()` overrides
every themed key at runtime.

- Canvas `#F5F2E9`, cards `#FFFDF8`, sidebar `#F0EDE3`, panels `#F7F4EC`.
- Text primary `#30352F`, secondary `#77796F`, muted `#99998D`.
- Borders `#E7E2D7` / card outline `#E4DFD3`.
- Accent default Harbour blue `#478CCB`, soft `#E5EFF9`; green `#739273`,
  soft `#E9F0E5`; status success `#5C9569`, warning `#D3A04F`, danger `#C96666`,
  info `#558CC3`.
- Accents: Harbour blue, Sage green, Warm amber, Soft brick, Muted iris.
- Type: Segoe UI Variable; page title `H0`, section head, 12–13px body, small
  captions ≥ 10.5px. Cards use 14–16px radius, 1px hairlines, subtle shadows.
- Icons: 24-unit stroked `Ico.*` geometry with round caps/joins.
- Motion: page fade/rise 180–280 ms; nav hover 140–180 ms; palette/dialog fade
  and scale 160–240 ms; all behind `MotionPolicy`. Hover/press button states are
  static.

Current state: see [PROJECT_STATUS.md](PROJECT_STATUS.md). The WPF UI has never
been seen running in the cloud build environment; verify on Windows before
making visual claims.
