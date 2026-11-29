# NEXUS DEBLOATER

WPF front-end (`net8.0-windows`) over the vendored Win11Debloat engine. Phase 2:
the dashboard, system scan and catalogue are live and report measured values only.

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

## Data honesty

Every number on screen is measured. Unavailable readings render as `n/a` instead of a
plausible-looking value; the UI has no random or hardcoded telemetry.
