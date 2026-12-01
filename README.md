# NEXUS DEBLOATER

WPF front-end (`net8.0-windows`) over the vendored Win11Debloat engine. The dashboard,
system scan and catalogue are live and report measured values only. Current release:
**v0.5.1** — see [CHANGELOG.md](CHANGELOG.md) or the in-app **What's New** dialog.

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

The title bar should read **v0.5.1**. `git log -1 --oneline` should match the
latest commit on GitHub `main`; if it does not, the pull did not update `main`.

If Git refuses the branch switch or the pull because of local changes, run
`git status` and commit or stash anything you want to keep before retrying.

## Layout

- `src/NexusDebloater/Views/MainWindow.xaml` - shell, dashboard, review, resources, settings
- `src/NexusDebloater/Views/StartupPage.xaml` and `DebloatPage.xaml` - lazy Startup and Debloat views, created on first visit
- `src/NexusDebloater/Services/Detection/` - WMI inventory, live CPU/RAM/disk, process table, Appx+winget scan
- `src/NexusDebloater/Services/Catalog/` - reads the bundled Win11Debloat catalogue
- `vendor/Win11Debloat/` - unmodified upstream engine (see `docs/ATTRIBUTION.md`)

## Performance

GPU and temperature sampling run in a dedicated pausable background sampler. Live monitoring
and chart drawing pause when Nexus is minimized or in the background (configurable), and chart
redraws are coalesced. The first frame paints before the automatic profile scan starts, and
the last successful profile is cached for an instant warm start labelled with its real scan
time.

The heavy Startup and Debloat pages are separate lazy views. Their control trees and row
templates are not created when the window opens; they are built on the first visit, then
retain compact data and release generated rows when inactive. Report export loads those
inventories off-screen when needed. The dashboard's CPU load comes from Windows system-time
deltas, and its startup count uses the same registry inventory as the Startup page.

Cards, the chart, buttons and splash no longer carry drop-shadow or blur effect surfaces;
depth comes from borders, gradients and sheen. The live pill and health bars do not run
infinite animations, and gauges snap after their one-time entrance. Startup and Debloat
row containers are released when their page is left or Nexus goes to the background;
compact data remains for reports and rebinds without another scan. Resources keeps only
its ten small rows. The installed-app inventory is shared without a full copy per request,
and Resources reuses its process dictionaries. Navigation resolves through a cached row map
instead of walking the visual tree. These are runtime reductions, not benchmark claims: no
Windows memory or FPS measurement is available in this build environment.

## Data honesty

Every number on screen is measured. Unavailable readings render as `n/a` instead of a
plausible-looking value; the UI has no random or hardcoded telemetry.
