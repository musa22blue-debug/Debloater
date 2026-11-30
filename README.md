# NEXUS DEBLOATER

WPF front-end (`net8.0-windows`) over the vendored Win11Debloat engine. The dashboard,
system scan and catalogue are live and report measured values only. Current release:
**v0.4.0** — see [CHANGELOG.md](CHANGELOG.md) or the in-app **What's New** dialog.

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

The title bar should read **v0.4.0**. `git log -1 --oneline` should match the
latest commit on GitHub `main`; if it does not, the pull did not update `main`.

If Git refuses the branch switch or the pull because of local changes, run
`git status` and commit or stash anything you want to keep before retrying.

## Layout

- `src/NexusDebloater/Views/MainWindow.xaml` - shell, dashboard, review page
- `src/NexusDebloater/Services/Detection/` - WMI inventory, live CPU/RAM/disk, Appx+winget scan
- `src/NexusDebloater/Services/Catalog/` - reads the bundled Win11Debloat catalogue
- `vendor/Win11Debloat/` - unmodified upstream engine (see `docs/ATTRIBUTION.md`)

## Performance

GPU and temperature sampling run in a dedicated pausable background sampler; chart
redraws are coalesced and pause while the window is hidden. The system scan runs its probes
in parallel, shares one installed-app inventory with the Debloat page, and caches
the last successful profile for an instant first paint (labelled with its real scan
time). UI state is flushed in the background.

## Data honesty

Every number on screen is measured. Unavailable readings render as `n/a` instead of a
plausible-looking value; the UI has no random or hardcoded telemetry.
