# NEXUS

A native WPF performance dashboard (`net8.0-windows`) over the vendored
Win11Debloat catalogue. The dashboard, system scan, Startup inventory and
catalogue preview are live and report measured values only.

Current build: **v1.0.0 — Obsidian**, not published yet. See [CHANGELOG.md](CHANGELOG.md)
or the in-app **What's New** dialog for the build log.

## Build

```powershell
dotnet build src/NexusDebloater/NexusDebloater.csproj
```

On Linux/macOS (compile check only, WPF still needs Windows to run):

```bash
dotnet build src/NexusDebloater/NexusDebloater.csproj -p:EnableWindowsTargeting=true
```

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

After that, double-click `%USERPROFILE%\Nexus\Nexus.bat` — it updates itself on
every launch.

If you already have the project folder, open PowerShell **in that folder**
(`Shift` + right-click inside it → *Open PowerShell window here*) and run
`git pull --ff-only` there; it updates the branch that is checked out. The 1.0
work lives on `ember-1.0`, not on `main`. Running it from `system32` can only
fail.

## Where your copies are, and what they cost

A clean `ember-1.0` checkout is about 9 MB; a built copy adds roughly 50 MB of
`bin\` and `obj\` and grows `screenshots\` on top. NuGet packages are stored
once in `%USERPROFILE%\.nuget\packages` and shared, not copied per clone. If you
are not sure where a clone landed, or you think you downloaded the source twice,
check these three first, then run the report (one-liner below):

- `%USERPROFILE%\Nexus-Ember` — clone run from your home folder
- `%USERPROFILE%\Nexus\Nexus-Ember` — clone run from inside the installed copy
- `C:\Windows\System32\Nexus-Ember` — clone run from an administrator PowerShell
  (the `system32` start the section above warns about), or deeper under
  `System32`, for example `System32\Nexus\Nexus-Ember`

Never build in place under `C:\Windows`. Re-clone into your profile instead: a
folder created under `System32` inherits permissions a normal, non-admin build
cannot write to, and moving it keeps them. Deleting the old copy needs an
elevated PowerShell; list the parent folder with `-Force` before removing
anything, and keep `%USERPROFILE%\Nexus` (the installer copy).

What is `%USERPROFILE%\Nexus` itself? Ask git:
`git -C "$env:USERPROFILE\Nexus" status -sb`. If it answers with a branch, that
folder is a checkout and `git -C "$env:USERPROFILE\Nexus" switch ember-1.0` uses
it; if it says "not a git repository", it is the installer copy.

```powershell
Get-ChildItem $env:USERPROFILE -Directory -Filter 'Nexus-Ember' -Recurse -Depth 3 `
  -ErrorAction SilentlyContinue | ForEach-Object { $_.FullName }
```

That one-liner searches your profile only; the report below also checks drive
roots and the `System32` start.

For the full report:

```powershell
powershell -ExecutionPolicy Bypass -File tools\Find-NexusCopies.ps1 -Detailed
```

It walks your profile (or `-Root D:\`), prints every `Nexus`, `Nexus-*` and
`Debloater` folder with its size, git branch and origin, flags folders that are
checkouts of the same repository, and lists stray `Nexus*.zip` / `Debloater*.zip`
files. For the folder it prints, `explorer.exe "<path>"` opens it. It is
read-only: nothing is deleted, moved or built. Keep one clone on `ember-1.0`; to
remove another, check `git status` in it is clean and delete the folder (Recycle
Bin is fine). `bin\` and `obj\` can be deleted from the one you keep at any
time; they are rebuilt.

Without a clone yet, the same report runs from GitHub:

```powershell
irm https://raw.githubusercontent.com/musa22blue-debug/Debloater/ember-1.0/tools/Find-NexusCopies.ps1 | iex
```

## One-click launch (recommended)

Double-click **Nexus.bat** at the repository root on Windows. It is the only
file you need to run. It verifies the machine, updates, builds and checks the
result:

1. reads the version **and update stamp** (short commit) of the executable
   already in `bin\Release`, and checks that Git and the .NET 8 SDK exist;
2. fetches the newest source from GitHub — a fast-forward merge of **the branch
   that is checked out** when the folder is a git checkout, or the `main`
   source archive when it is a plain download. It refuses an origin that is not
   `github.com/musa22blue-debug/Debloater` and never switches branches;
3. prints the old build in **red**, an arrow, and the new build in **green**,
   including both update stamps;
4. rebuilds, then checks that the fresh executable reports the new version and
   stamp before starting it.

The banner looks like this:

```
  +--------------------------------------------------------------+
   OLD   v1.0.0 (Update: 1ee2d2b)   built 2026-12-05 21:40
          \
           +-------------------------->  NEW   v1.0.0 (Update: 5c1abf3)   GitHub ember-1.0 @ 5c1abf3
  +--------------------------------------------------------------+
```

The semantic version stays **1.0.0**; Git and release builds carry a short
commit stamp when a revision is available, so two 1.0.0 builds cannot be
confused. A build with tracked local edits is marked `<commit>-dirty`, and a
manual build made outside Git shows `Update: local`. To inspect the installed,
source and GitHub stamps without updating or building anything:

```powershell
.\Nexus.bat -Status
```

Close any running Nexus window first. If the build fails, the launcher stops and
shows the errors — it never silently starts an older executable. After the build
it prints the source stamp and the executable's SHA-256, so the binary you run
is the binary that was just built.

Local edits are never discarded: untracked files (backups, notes) are ignored,
and if tracked files have edits, git refuses the fast-forward rather than
overwrite them. The launcher then says the update was skipped and builds what is
on disk. To keep those edits in a git stash, still update and launch:

```powershell
.\Nexus.bat -SaveLocalEdits
```

The stash keeps a dated entry (`git stash list` shows it); the launcher never
deletes it. If the build chip still shows your old commit, the update did not
happen.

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
git pull --ff-only
dotnet run --project src\NexusDebloater
```

That updates the branch you are on. `main` is the older quiet UI; the Obsidian
redesign is on `ember-1.0`. The title bar shows **v1.0.0** with the update stamp under it, and the sidebar
footer repeats `v1.0.0 · <short commit>` with the built clock, so two rebuilds
of the same stamp are distinguishable at a glance. Click either one
— or press **Ctrl K** and choose **Build info** — for a dialog with the version,
update stamp, build type (including what `-dirty` means), built time, executable
path and data folder. **Copy details** puts the whole identity on the clipboard. **Settings →
Build → Details** and **What's New → Build info** open the same dialog.

`git log -1 --oneline` should match the latest commit on GitHub for your branch;
if it does not, the pull did not update that branch.

If Git refuses the pull because tracked files have local changes, keep those
edits in a stash, then pull:

```powershell
git -c user.name="Nexus" -c user.email="nexus@local" stash push -m "local edits before update"
git pull --ff-only
```

`git stash list` shows the saved entry. The launcher does the same thing with
`.\Nexus.bat -SaveLocalEdits`. If git still refuses because of an untracked
file, rename that file first; the pull will not overwrite it.

## The 1.0 shell

- **Obsidian** is the 1.0 design system: one near-black room, one ember signal, one 24-unit stroked icon family and one type scale. Cards are flat 14px panels separated by hairlines; depth comes from light, not blooms. A page header is a title, a subtitle and its actions — no icon tiles, no coloured kicker, no page wash.
- **Nexus**, the palette engine underneath, still ships six complete themes — Ember Signal,
  Paragon Gold, Cyber Mint, Violet Storm, Ice Blue and Selenite — rebuild every
  accent, gold, card film, sidebar, hero, glow and chart brush live, with no
  restart. The whole shell reads those brushes dynamically.
- Every destination shares the active accent. The active nav row uses a quiet
  fill, a 2px signal bar and a white glyph, so the rail reads as navigation
  instead of a colour wheel.
- **Settings → Appearance** is a real studio: theme swatches, three glass
  finishes (Solid, Frosted, Liquid), three backdrops (Nebula, Ember, Bare),
  ambient glow and ambience motion. Glass changes the card film and surface
  alpha; the window frame keeps a dark, native title bar.
- The boot screen was rebuilt: flat carbon glass, one orbit ring, a quiet scan
  line, real step labels and a version/build lockup.
- Home is built around a live hierarchy: a gold score hero with review guidance,
  four dedicated **CPU / GPU / Memory / System drive** cards with live rings and
  sparklines, a 60-second CPU/GPU load monitor, health signals and a session
  card. GPU utilisation and temperature are real measured readings.
- The chart engine now draws a smoothed Catmull-Rom series with a matched area
  fill, a dashed average guide, and a hover crosshair that reports the value and
  its age. Geometry is frozen after each pass and the measured redraw cost is
  shown in Settings → Diagnostics.
- The title bar and 248 px sidebar carry the **NEXUS** identity, the version
  and its short update stamp, six bespoke stroke icons, an icon-only appearance
  swatch and a centered command search. The sidebar groups all six destinations
  without a machine header; the machine name, compact score and profile card sit
  pinned at the bottom of the rail. The brand mark is a crimson N, with dedicated
  16–256 px icon frames for the taskbar, tray, splash and title bar.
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
- Motion is one system: a 160–200ms fade and 6–8px rise on page transitions, a
  quiet destination hairline, background-only nav hovers, animated rings, a
  depleting toast countdown, animated switches and a single reduced-motion gate.
  Cards do not scale or lift under the pointer.
  When Windows or the in-app preference asks for less motion, every decorative
  animation snaps or stops, and the ambient field freezes.
- **Settings** owns the appearance studio (theme, glass, backdrop, ambience),
  pause-in-background, reduced motion, remembered section, default chart series,
  measured chart redraw cost, data folder, startup log, diagnostics, cache clearing
  and the interface reset. Theme, glass and ambience are also command-palette
  actions.

## Working on the UI

Three files keep a new session — human or agent — from starting blind:

- [AGENTS.md](AGENTS.md) — build/run commands, hard rules, the file map and the
  definition of done.
- [docs/DESIGN-BRIEF.md](docs/DESIGN-BRIEF.md) — the visual brief, why the
  earlier passes missed, the light/material spec and the phase plan.
- [docs/HANDOFF-PROMPT.md](docs/HANDOFF-PROMPT.md) — a ready-to-paste prompt for
  a fresh local chat.

`tools\Capture-Nexus.ps1` builds, launches, resizes and screenshots every
destination into `screenshots\`, so a visual change can be judged with eyes on
it instead of a description:

```powershell
powershell -ExecutionPolicy Bypass -File tools\Capture-Nexus.ps1
powershell -ExecutionPolicy Bypass -File tools\Capture-Nexus.ps1 -Pages Home -Width 1080 -Height 700 -Label small
powershell -ExecutionPolicy Bypass -File tools\Capture-Nexus.ps1 -Dialogs
```

It rebuilds when the source is newer than the executable, so a screenshot can
never show an older build than the code you just edited. `-Dialogs` also
captures Build info and What's New through the command palette (best effort;
inspect the files).

## Layout

- `src/NexusDebloater/Views/MainWindow.xaml` — shell, navigation, Home dashboard and command palette
- `src/NexusDebloater/Views/ReviewPage.xaml`, `ResourcesPage.xaml`, `SettingsPage.xaml` — lazy secondary surfaces
- `src/NexusDebloater/Views/StartupPage.xaml` and `DebloatPage.xaml` — lazy inventory and catalogue-preview surfaces
- `src/NexusDebloater/Assets/Styles/FluentDark.xaml` — the shared theme dictionary (surface, card, glass, tile and identity brushes are DynamicResource keys rebuilt by the theme service)
- `src/NexusDebloater/Services/Theming/ThemeService.cs` — the six palettes, glass modes and brush builder
- `src/NexusDebloater/Controls/AuroraField.cs`, `Sparkline.cs` — cached ambience field and live trend lines
- `src/NexusDebloater/Assets/nexus-atmosphere.jpg`, `nexus-ember.jpg` — layered workspace and hero atmosphere
- `Nexus.bat` — the single double-click entry point. It runs `tools\Launch-Nexus.ps1`, which verifies the machine, fast-forwards the current branch from the Nexus remote, builds Release, checks the executable stamp and starts Nexus. `-Status` prints the installed/source/GitHub update stamps without building; `-NoUpdate` and `-SaveLocalEdits` cover the offline and local-edits paths. `Run-Nexus.cmd` takes the same switches.
- `src/NexusDebloater/Controls/` — `LatticeField`, `AuroraField`, `Sparkline`, `NavRow`, `RingGauge`, `WindowFrame`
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

Wheel scrolling is native. The window does not ask DWM for a live acrylic
backdrop or clip itself to a custom rounded region, so moving and resizing stay
cheap. The app manifest declares PerMonitorV2 DPI awareness, so Windows renders
the window and its icons at the real scale of each monitor instead of stretching
a bitmap.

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
