# NEXUS DEBLOATER

WPF front-end (`net8.0-windows`) over the vendored Win11Debloat engine. The dashboard,
system scan and catalogue are live and report measured values only. Current release:
**v0.6.0 — System Studio**. See [CHANGELOG.md](CHANGELOG.md) or the in-app
**What's New** dialog for the full release log.

## Build

```powershell
dotnet build src/NexusDebloater/NexusDebloater.csproj
```

On Linux/macOS (compile check only, WPF still needs Windows to run):

```bash
dotnet build src/NexusDebloater/NexusDebloater.csproj -p:EnableWindowsTargeting=true
```

## Update and run

From the repository root on Windows. Close any running Nexus window first so the
build can replace the binaries:

```powershell
git switch main
git pull --ff-only origin main
dotnet run --project src\NexusDebloater
```

The title bar should read **v0.6.0**. `git log -1 --oneline` should match the
latest commit on GitHub `main`; if it does not, the pull did not update `main`.

If Git refuses the branch switch or the pull because of local changes, run
`git status` and commit or stash anything you want to keep before retrying.

## The 0.6 shell

- The graphite, ivory and copper design language is shared by the dashboard, Review,
  Resources, Settings, dialogs and loading surfaces. Type is split between a display face
  for headings and a text face for controls, with a metric face for measured readings.
- The sidebar is grouped into **Overview**, **Optimize**, **Design previews** and **Nexus**.
  The eleven read-only concept pages sit together under a visible **DESIGN PREVIEWS · READ ONLY**
  heading, with a tooltip on every row, so no one has to click a dead end to discover it. The
  score and signed-in identity stay pinned at the bottom instead of scrolling away.
- **Ctrl+K** opens the command palette. It searches every section and action, supports
  arrow keys and Enter, and shows the direct shortcut on each row. **Ctrl+1…6** jump to
  the main surfaces; **F5**, **Ctrl+R**, **Ctrl+E** and **Ctrl+F** remain available.
- Secondary surfaces are lazy: Review, Resources, Settings, Startup, Debloat and the
  design-preview pages are created on first visit. Home is eager because it is the live
  landing dashboard. Startup and Debloat keep their rows mounted through a background
  pause so a table cannot look empty while its summary still has real counts; sampling
  and shimmer stop until the window is active again.
- **Settings** owns pause-in-background, reduced motion, remembered section, default chart
  series, data folder, startup log, diagnostics, cache clearing and the interface reset.
- Motion is a single system: a restrained spring on page transitions, a small card lift
  under the pointer, and no app-driven motion when Windows or the in-app reduced-motion
  preference asks for it. Page entrances, hover scale, nav transitions, toasts, gauge
  sweeps and dialog fades all read the same motion gate. A custom `LatticeField`
  replaces repeated dot textures.
- The app icon has dedicated 16, 24, 32, 48, 64, 128 and 256 px frames. The title bar,
  splash and activation window use the high-resolution brand mark so they stay sharp at
  non-integer DPI scales.

## Layout

- `src/NexusDebloater/Views/MainWindow.xaml` — shell, navigation, Home dashboard and command palette
- `src/NexusDebloater/Views/ReviewPage.xaml`, `ResourcesPage.xaml`, `SettingsPage.xaml` — lazy secondary surfaces
- `src/NexusDebloater/Views/StartupPage.xaml` and `DebloatPage.xaml` — lazy Startup and Debloat views
- `src/NexusDebloater/Controls/` — `LatticeField`, `NavRow`, `ScoreRing`, `ToggleSwitch`, `InteractiveMotion`
- `src/NexusDebloater/Services/Detection/` — WMI inventory, live CPU/RAM/disk, process table, Appx+winget scan
- `src/NexusDebloater/Services/Catalog/` — reads the bundled Win11Debloat catalogue
- `vendor/Win11Debloat/` — unmodified upstream engine (see `docs/ATTRIBUTION.md`)

## Performance

GPU and temperature sampling run in a dedicated pausable background sampler. Live monitoring
and chart drawing pause when Nexus is minimized or in the background (configurable), and chart
redraws are coalesced. The first frame paints before the automatic profile scan starts, and
the last successful profile is cached for an instant warm start labelled with its real scan
time.

The heavy Startup and Debloat pages are separate lazy views. Their control trees and row
templates are not created when the window opens; they are built on the first visit. While a
page is in the background its timer and shimmer stop, but the compact rows remain mounted so
returning is immediate and an inactive page never reads as an empty table. Report export loads
those inventories off-screen when needed. The dashboard's CPU load comes from Windows
system-time deltas, and its startup count uses the same registry inventory as the Startup page.

Cards, the chart, buttons and splash do not carry drop-shadow or blur effect surfaces; depth
comes from borders, gradients and sheen. The live pill and health bars do not run infinite
animations, and gauges snap after their one-time entrance. Startup and Debloat controls are
released when the window closes; compact data remains available for reports. Resources keeps
only its ten small rows. The installed-app inventory is shared without a full copy per request,
and Resources reuses its process dictionaries. Navigation resolves through a cached row map.
These are runtime reductions, not benchmark claims: no Windows memory or FPS measurement is
available in this build environment.

## Data honesty

Every number on screen is measured. Unavailable readings render as `n/a` instead of a
plausible-looking value; the UI has no random or hardcoded telemetry.
