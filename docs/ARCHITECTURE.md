# Architecture

Nexus is one native WPF executable (`net8.0-windows`). It reads Windows state
through .NET and the vendored PowerShell catalogue, then presents it. Nothing is
installed as a service, nothing runs in a browser, and no reading leaves the
machine.

## Startup

`App.OnStartup` (`src/NexusDebloater/App.xaml.cs`) runs this sequence:

1. Recreate the startup log under `%LOCALAPPDATA%\NexusDebloater`.
2. `ThemeService.Initialize()` — restore the saved palette and glass level before
   any window exists, so the first frame already carries the user's theme.
3. Restore motion policy and interface state from `AppState`.
4. Verify the offline licence (`Services/Licensing`); an unlicensed copy opens
   `ActivationWindow` first.
5. Show `SplashWindow`, construct `MainWindow`, hand the splash real step labels,
   then fade the splash and play the shell's entrance.

`OnExit` flushes the debounced `AppState` cache. A construction failure is
caught, written to the startup log and shown through `NoticeDialog` instead of a
silent crash.

## Layers

- `Views/` — the shell (`MainWindow`) and the lazily created surfaces: Home is
  built into the shell; Review, Resources, Settings, Startup and Debloating are
  UserControls created the first time their destination is opened. `SplashWindow`,
  `ActivationWindow`, `WhatsNewDialog`, `NoticeDialog`, `SaveReportDialog` and
  `FolderBrowserDialog` are the modal surfaces.
- `Controls/` — owner-drawn and behaviour pieces: `RingGauge`, `Sparkline`,
  `AuroraField`, `LatticeField`, `NavRow`, `WindowFrame`,
  `InteractiveMotion`, `Curves` (shared Catmull-Rom smoothing) and
  `StringVisibilityConverter`.
- `Services/` — everything with a side effect:
  - `Detection/` samples hardware, GPU, memory, storage, startup entries and the
    installed-app inventory. `HardwareSampler` owns the 1 Hz loop.
  - `Catalog/AppCatalogue` turns the vendored Win11Debloat scripts into the
    selectable package list.
  - `Planning/DebloatPlanner` turns a selection into a previewable plan.
  - `Reporting/ReportExporter` writes the HTML/Markdown report.
  - `Licensing/` verifies the device-bound key offline.
  - `Theming/ThemeService` owns palettes, glass and the brush dictionary.
  - `AppState`, `MotionPolicy`, `TrayHost` hold persistence, the reduced-motion
    gate and the notification-area icon.
- `Models/` — observable records shared with the views (CommunityToolkit.Mvvm).
- `vendor/Win11Debloat/` — the upstream catalogue and scripts, kept unmodified;
  see `docs/ATTRIBUTION.md`.
- `tools/NexusKeyGen/` — the licence-key generator used by the distributor.

## Measured data

The app only publishes readings it actually measured. `double.NaN` is the
not-available sentinel: charts break the line, cards render **n/a** and empty
charts say **NO DATA** or name the warm-up instead of drawing a plausible flat
line. The optimisation index is a documented heuristic derived from free space,
startup entries, running services and installed-app count; it is labelled as
such. Sampling pauses while the window is inactive when that preference is on.

## Theming and glass

`ThemeService` declares six `ThemePreset`s (Ember Signal, Paragon Gold, Cyber Mint,
Violet Storm, Ice Blue, Selenite). `Push()` rebuilds the accent, gold, card,
hero, sidebar, glass, tile, avatar, chart and identity brushes in
`Application.Current.Resources`; views consume those keys with `DynamicResource`,
so a palette change repaints live. The 1.0 “Ember” defaults live in `Assets/Styles/FluentDark.xaml`; `Push()` repaints the same key set from carbon ink (`#08080C`) with the accent warming the surfaces, so every palette shares one ink family. `GlassMode` (Solid / Frosted / Liquid) changes the surface-film alphas in `ThemeService`. `WindowFrame` sets only the dark title bar and native rounded corners; it no longer asks DWM for a live acrylic backdrop or clips the window to a custom region, because both made input lag on ordinary hardware. Theme and glass are persisted as `theme` and `glass` in
`AppState`; backdrop and ambience are persisted alongside them.

## Motion and performance

- `MotionPolicy` is the single reduced-motion gate; it also follows the Windows
  animation setting. Views must ask it before starting an animation.
- Pages are created on first navigation; Home-only feeds (sparklines, chart
  history) are not drawn while another destination is visible.
- Chart geometry is built once per sample tick, frozen after construction and
  coalesced through a queued dispatcher call. The settings diagnostics report
  the measured geometry build time and redraw count — not a frame rate.
- Ambient layers are cached drawings with transform-only animation, and they
  stop while the window is paused or minimised. The hero bitmap no longer runs a
  perpetual opacity loop.
- Wheel scrolling is native. The former eased glide handled every notch on the
  UI thread; it is gone.
- `app.manifest` declares PerMonitorV2 DPI awareness, so Windows renders the
  window at the real scale of the monitor instead of stretching a bitmap.

## State and files

`%LOCALAPPDATA%\NexusDebloater\` holds `state.txt` (debounced key=value UI
state), `startup.log`, the licence file, cached scans and exported reports. No
configuration is written next to the executable; the repository stays clean.

## Build and release

```powershell
dotnet build src/NexusDebloater/NexusDebloater.csproj -c Release
```

On Linux/macOS the project compiles for inspection only:

```bash
dotnet build src/NexusDebloater/NexusDebloater.csproj -p:EnableWindowsTargeting=true
```

`Nexus.bat` runs `tools\Launch-Nexus.ps1`, which performs the Release build and launches the produced
`NexusDebloater.exe`. A framework-dependent publish (used for release checks)
is:

```bash
dotnet publish src/NexusDebloater/NexusDebloater.csproj -c Release -r win-x64 \
  --self-contained false -p:EnableWindowsTargeting=true
```

WPF cannot execute outside Windows, so runtime verification (glass, splash,
animations, hardware counters) requires a Windows launch.
