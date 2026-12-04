# NEXUS

A native WPF performance dashboard (`net8.0-windows`) over the vendored
Win11Debloat catalogue. The dashboard, system scan, Startup inventory and
catalogue preview are live and report measured values only.

Current release: **v0.7.0 — Signal Red**. See [CHANGELOG.md](CHANGELOG.md) or
the in-app **What's New** dialog for the release log.

## Build

```powershell
dotnet build src/NexusDebloater/NexusDebloater.csproj
```

On Linux/macOS (compile check only, WPF still needs Windows to run):

```bash
dotnet build src/NexusDebloater/NexusDebloater.csproj -p:EnableWindowsTargeting=true
```

## One-click launch

Double-click **Run-Nexus.cmd** at the repository root on Windows. It builds the
current Release source, then opens the new executable. Close any running Nexus
window first. The first build may take a few seconds; later runs are incremental.

## Update and run

From the repository root on Windows. Close any running Nexus window first so the
build can replace the binaries:

```powershell
git switch main
git pull --ff-only origin main
dotnet run --project src\NexusDebloater
```

The title bar should read **v0.7.0**. `git log -1 --oneline` should match the
latest commit on GitHub `main`; if it does not, the pull did not update `main`.

If Git refuses the branch switch or the pull because of local changes, run
`git status` and commit or stash anything you want to keep before retrying.

## The 0.7 shell

- **Signal Red** is the new design language: near-black graphite surfaces, fine
  warm borders, a restrained crimson glow and a gold score treatment. It covers
  the shell, dashboard, Review, Resources, Settings, Startup, Debloating,
  preview sections, dialogs, splash, activation and the exported report.
- Home is built around a live hierarchy: a gold score hero with review guidance,
  four dedicated **CPU / GPU / Memory / System drive** cards with live rings, a
  60-second CPU/GPU load monitor, health signals and a session card. GPU
  utilisation and temperature are real measured readings.
- The title bar and 252 px sidebar carry the **NEXUS / Performance Studio**
  identity, the machine name, a live readiness signal and the pinned score and
  identity cards. The brand mark is a new crimson N, with dedicated 16–256 px
  icon frames for the taskbar, tray, splash and title bar.
- **Ctrl+K** opens the command palette. It searches every section and action,
  supports arrow keys and Enter, and shows direct shortcuts. **Ctrl+1…6** jump to
  the main surfaces; **F5**, **Ctrl+R**, **Ctrl+E** and **Ctrl+F** remain
  available.
- The eleven read-only concept pages are no longer blank placeholders. Each has
  its own headline, intent, capability cards and illustrative canvas, grouped
  under a visible **DESIGN PREVIEWS · READ ONLY** heading. They hand off to the
  live Review, Resources, Settings, Startup or Debloating surfaces where useful.
- **Startup** now opens with a four-part inventory summary and inline
  **MISSING TARGET** badges. **Debloating** has a real workspace layout with a
  safety rail explaining matching, inspection and report export; it remains a
  preview and never removes a package.
- Review, Resources, Settings and the preview pages are created on first visit.
  Home stays eager because it is the live landing dashboard. Startup and
  Debloating retain compact rows through a background pause so a paused window
  cannot show a summary above an empty table; shimmer and sampling stop until
  the window is active again.
- Motion is one system: a restrained spring on page transitions, a small card
  lift under the pointer, animated rings, toast and dialog fades, and a single
  reduced-motion gate. When Windows or the in-app preference asks for less
  motion, every decorative animation snaps or stops.
- **Settings** owns pause-in-background, reduced motion, remembered section,
  default chart series, data folder, startup log, diagnostics, cache clearing
  and the interface reset.

## Layout

- `src/NexusDebloater/Views/MainWindow.xaml` — shell, navigation, Home dashboard and command palette
- `src/NexusDebloater/Views/ReviewPage.xaml`, `ResourcesPage.xaml`, `SettingsPage.xaml` — lazy secondary surfaces
- `src/NexusDebloater/Views/StartupPage.xaml` and `DebloatPage.xaml` — lazy inventory and catalogue-preview surfaces
- `src/NexusDebloater/Views/PlaceholderPage.xaml` — shared read-only concept surface for the eleven design-preview sections
- `src/NexusDebloater/Assets/Styles/FluentDark.xaml` — the shared Signal Red theme
- `src/NexusDebloater/Assets/nexus-atmosphere.jpg`, `nexus-ember.jpg` — layered workspace and hero atmosphere
- `Run-Nexus.cmd` — double-click launcher; builds the current Release source on every launch, then starts Nexus
- `src/NexusDebloater/Controls/` — `LatticeField`, `NavRow`, `RingGauge`, `ToggleSwitch`, `InteractiveMotion`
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

Cards, the chart, buttons and splash carry no drop-shadow or blur effect
surfaces; depth comes from borders, gradients and sheen. The live pill and
health bars do not run infinite animations, and gauges snap after their one-time
entrance. Startup and Debloat controls are released when the window closes;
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
