# NEXUS

A native WPF performance dashboard (`net8.0-windows`) over the vendored
Win11Debloat catalogue. The dashboard, system scan, Startup inventory and
catalogue preview are live and report measured values only.

Current build: **v1.0.0 — Aurora**, not published yet. See [CHANGELOG.md](CHANGELOG.md)
or the in-app **What's New** dialog for the build log.

## Build

```powershell
dotnet build src/NexusDebloater/NexusDebloater.csproj
```

On Linux/macOS (compile check only, WPF still needs Windows to run):

```bash
dotnet build src/NexusDebloater/NexusDebloater.csproj -p:EnableWindowsTargeting=true
```

## Set up a local Freebuff chat (Windows)

Run this once from any PowerShell window:

```powershell
irm https://raw.githubusercontent.com/musa22blue-debug/Debloater/main/Setup-NexusLocal.ps1 | iex
```

It clones `main` into `%USERPROFILE%\Debloater` (or `-Path`), writes an `AGENTS.md`
with the project state so a new chat starts informed, opens the folder in Explorer,
then builds and launches Nexus. In Freebuff Desktop, open that folder and start a
**Local** chat; the first message can be:
`Read AGENTS.md and continue the Nexus work from main.`

Use `-NoLaunch` to set up without building, `-InstallPrereqs` to install Git and
the .NET 8 SDK with winget, or `-AllowDirty` to keep local edits in an existing
clone. Save the script and run it with `powershell -ExecutionPolicy Bypass -File
.\Setup-NexusLocal.ps1` when you need those switches.

## Start here if git says "not a git repository"

That message only means PowerShell is pointed at another folder — usually
`C:\WINDOWS\system32` because the window was opened as administrator. You do not
need git to run Nexus. Paste this into PowerShell from any folder:

```powershell
irm https://raw.githubusercontent.com/musa22blue-debug/Debloater/main/Get-Nexus.ps1 | iex
```

It downloads the current source into `%USERPROFILE%\Nexus`, builds it with the
.NET 8 SDK and launches it. Nothing is published while Nexus is being polished,
so the SDK is required: without it the installer says so instead of installing
an old build.

After that, launch `%USERPROFILE%\Nexus\Run-Nexus.cmd` — it updates itself on
every launch.

If you already have the project folder, open PowerShell **in that folder**
(`Shift` + right-click inside it → *Open PowerShell window here*) and run
`git pull --ff-only origin main` there. Running it from `system32` can only fail.

## One-click launch (recommended)

Double-click **Run-Nexus.cmd** at the repository root on Windows. It now updates
before it builds:

1. reads the version of the executable already in `bin\Release`;
2. fetches the newest source from GitHub — a fast-forward merge when the folder
   is a git checkout, or the `main` source archive when it is a plain download;
3. prints the old build in **red**, an arrow, and the new build in **green**;
4. rebuilds, then checks that the fresh executable reports the new version
   before starting it.

The banner looks like this:

```
  +--------------------------------------------------------------+
   OLD   v0.7.0          built 2026-12-02 14:11
          \
           +-------------------------->  NEW   v1.0.0   GitHub main @ 11b791c
  +--------------------------------------------------------------+
```

Close any running Nexus window first. If the build fails, the launcher stops and
shows the errors — it never silently starts an older executable.

Local edits are never discarded: untracked files (backups, notes) are ignored,
and if tracked files have edits, git refuses the fast-forward rather than
overwrite them — the launcher reports that and builds what is on disk.

## Updates from inside the app

Nexus checks the repository's latest GitHub release once on launch. When a
newer build is published it downloads the package, verifies the release's
SHA-256, copies it over the application folder and reopens into it, so a normal
launch keeps the app current. **Settings → Updates** has an **Install updates
automatically** switch (on by default) and a manual **Check for updates** /
**Install update** path with a confirm step.

Pushing to `main` runs `.github/workflows/release.yml`, which builds the Windows
x64 package and keeps it as a workflow artifact. A GitHub Release is created
only by running that workflow by hand with **publish** checked.

## Manual update

From the repository root on Windows. Close any running Nexus window first so the
build can replace the binaries:

```powershell
git switch main
git pull --ff-only origin main
dotnet run --project src\NexusDebloater
```

The title bar should read **v1.0.0**, and **Settings → Build** shows the
version plus the executable's build time. `git log -1 --oneline` should match the
latest commit on GitHub `main`; if it does not, the pull did not update `main`.

If Git refuses the branch switch or the pull because of local changes, run
`git status` and commit or stash anything you want to keep before retrying.

## The 1.0 shell

- **Aurora** is the 1.0 design system: deep plum ink, coral heat, champagne gold and one hue per screen. Panels are 20–24px tinted glass with a light rim and a coloured bloom behind each reading; the shell, Home and every page header were rebuilt on it.
- **Prism**, the palette engine underneath, still ships six complete themes — Signal Coral,
  Paragon Gold, Cyber Mint, Violet Storm, Ice Blue and Selenite — rebuild every
  accent, gold, card film, sidebar, hero, glow and chart brush live, with no
  restart. The whole shell reads those brushes dynamically.
- Every primary destination owns a theme colour: Home follows the active palette,
  Review antique gold, Resources blue, Debloating rose, Startup mint and Settings
  violet. The colour reaches the sidebar row, active bar, bespoke stroke icon,
  page header and the breadcrumb.
- **Settings → Appearance** is a real studio: theme swatches, three glass
  finishes (Solid, Frosted, Liquid), three backdrops (Nebula, Ember, Bare),
  ambient glow and ambience motion. Glass changes the native window backdrop,
  card alpha and title-bar film together.
- The boot screen was rebuilt: ember glass, counter-rotating orbit rings, a
  travelling scan line, a sweeping rail highlight, real step labels and a
  version/build lockup.
- Home is built around a live hierarchy: a gold score hero with review guidance,
  four dedicated **CPU / GPU / Memory / System drive** cards with live rings and
  sparklines, a 60-second CPU/GPU load monitor, health signals and a session
  card. GPU utilisation and temperature are real measured readings.
- The chart engine now draws a smoothed Catmull-Rom series with a matched area
  fill, a dashed average guide, and a hover crosshair that reports the value and
  its age. Geometry is frozen after each pass and the measured redraw cost is
  shown in Settings → Diagnostics.
- The title bar and 252 px sidebar carry the **NEXUS / Prism Studio**
  identity, six bespoke stroke icons, a theme chip that opens the appearance
  studio, the machine name and the score and profile cards, which sit directly
  under the links so a short list never floats above an empty rail. The brand mark
  is a crimson N, with dedicated 16–256 px icon frames for the taskbar, tray,
  splash and title bar.
- **Ctrl+K** opens the command palette. It searches every section and action,
  supports arrow keys and Enter, and shows direct shortcuts. **Ctrl+1…6** jump to
  the main surfaces; **F5**, **Ctrl+R**, **Ctrl+E** and **Ctrl+F** remain
  available.
- **Startup** now opens with a four-part inventory summary and inline
  **MISSING TARGET** badges. **Debloating** has a real workspace layout with a
  safety rail explaining matching, inspection and report export; it remains a
  preview and never removes a package.
- Review, Resources and Settings are created on first visit.
  Home stays eager because it is the live landing dashboard. Startup and
  Debloating retain compact rows through a background pause so a paused window
  cannot show a summary above an empty table; shimmer and sampling stop until
  the window is active again.
- Motion is one system: a restrained spring on page transitions, a destination
  beam that sweeps the content edge, animated nav edges and icon scale, a small
  card lift under the pointer, animated rings, a depleting toast countdown,
  animated switches and a single reduced-motion gate.
  When Windows or the in-app preference asks for less motion, every decorative
  animation snaps or stops, and the ambient field freezes.
- **Settings** owns the appearance studio (theme, glass, backdrop, ambience),
  pause-in-background, reduced motion, remembered section, default chart series,
  measured chart redraw cost, data folder, startup log, diagnostics, cache clearing
  and the interface reset. Theme, glass and ambience are also command-palette
  actions.

## Layout

- `src/NexusDebloater/Views/MainWindow.xaml` — shell, navigation, Home dashboard and command palette
- `src/NexusDebloater/Views/ReviewPage.xaml`, `ResourcesPage.xaml`, `SettingsPage.xaml` — lazy secondary surfaces
- `src/NexusDebloater/Views/StartupPage.xaml` and `DebloatPage.xaml` — lazy inventory and catalogue-preview surfaces
- `src/NexusDebloater/Assets/Styles/FluentDark.xaml` — the shared theme dictionary (surface, card, glass, tile and identity brushes are DynamicResource keys rebuilt by the theme service)
- `src/NexusDebloater/Services/Theming/ThemeService.cs` — the six palettes, glass modes and brush builder
- `src/NexusDebloater/Controls/AuroraField.cs`, `Sparkline.cs` — cached ambience field and live trend lines
- `src/NexusDebloater/Assets/nexus-atmosphere.jpg`, `nexus-ember.jpg` — layered workspace and hero atmosphere
- `Run-Nexus.cmd` — double-click launcher; builds the current Release source on every launch, then starts Nexus
- `src/NexusDebloater/Controls/` — `LatticeField`, `AuroraField`, `Sparkline`, `NavRow`, `RingGauge`, `InteractiveMotion`, `NativeBlur`
- `src/NexusDebloater/Services/Detection/` — WMI inventory, live CPU/GPU/RAM/disk, process table, Appx+winget scan
- `src/NexusDebloater/Services/Catalog/` — reads the bundled Win11Debloat catalogue
- `vendor/Win11Debloat/` — unmodified upstream engine (see `docs/ATTRIBUTION.md`)

## Performance and memory

GPU and temperature sampling run in one pausable background sampler. Live
monitoring, chart drawing and hardware polling stop when Nexus is minimized or
in the background (configurable). Chart redraws are coalesced at render
priority. The first frame paints before the automatic profile scan starts, and
the last successful profile is cached for an instant warm start labelled with
its real scan time.

The heavy Startup, Debloating and concept pages are separate lazy views. Their
control trees and row templates are not created when the window opens. While a
page is in the background its timer and shimmer stop, but compact rows remain
mounted so returning is immediate. Report export loads unseen inventories
off-screen when needed, with unavailable sections marked honestly.

Depth still comes primarily from borders, gradients and sheen, not from stacked
effects. The ambient field is three cached radial blobs moved with transform
animations only, it stops entirely with reduced motion, and it never rasterises
the window per frame. The splash uses a single drop shadow on its shell; cards
remain effect-free so chart redraws stay cheap. Gauges snap after their one-time
entrance and sparklines render at one sample per second. Startup and Debloat controls are released when the window closes;
compact data remains available for reports. Resources keeps only its ten small
rows. The installed-app inventory is shared without a full copy per request, and
Resources reuses its process dictionaries. Navigation resolves through a cached
row map. These are runtime and allocation reductions, not benchmark claims: no
Windows memory or FPS measurement is available in this build environment.

## Data honesty

Every number on screen is measured. Unavailable readings render as `n/a` instead
of a plausible-looking value; the UI has no random or hardcoded telemetry.
The bundled Win11Debloat catalogue resolves all 162 entries; the Debloating
badge is the catalogue size, while the page separates catalogue entries from
installed matches. Startup, services and package totals are read from this PC.
The Score is a transparent heuristic over those readings, not a benchmark.
