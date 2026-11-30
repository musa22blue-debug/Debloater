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
