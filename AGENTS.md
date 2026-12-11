# AGENTS.md — operating memory for Nexus

Read this before you change code. It is the project's memory: what Nexus is, how
to build it, what the visual system is, what has already been tried, and how a
change is allowed to be called "done". It is written to be read by a coding
agent on Windows **and** by a human in a hurry.

Nexus Tweaking Utility is a single native WPF app (`net8.0-windows`, .NET 8)
over the vendored Win11Debloat catalogue. The version stays **1.0.0**; builds are
told apart by the **update stamp** (short commit, `-dirty` when the tree has
source edits) and by the **build clock** shown in the app. The UI is the product.

**Before any design work, read [docs/DESIGN-BRIEF.md](docs/DESIGN-BRIEF.md).**
It holds the owner's brief in his own words, the diagnosis of why earlier passes
missed, the light/material spec, and the phase plan. Do not invent a different
direction and do not start again from zero.

---

## Hard rules

1. **Compiling is not seeing.** WPF cannot run on Linux or macOS. Never write
   "looks right", "fixed", "smooth", "immersive", "matches the screenshots" or
   "polished" unless you have a Windows screenshot of that exact screen in front
   of you (see the capture loop below). If you could not look, say so plainly.
2. **A duplicate `x:Key` crashes WPF at startup.** Before finishing any XAML
   edit, scan every `x:Key` you touched. `Run-Nexus.cmd` will start, then the app
   dies on the first resource lookup with no useful message.
3. **The build must stay at 0 warnings / 0 errors** with `-warnaserror`.
4. **Every number on screen must be measured.** `double.NaN` is the "not
   available" sentinel. No random values, no plausible-looking fallbacks, no
   invented telemetry. The optimisation index is a labelled heuristic; keep it
   labelled.
5. **Motion goes through `MotionPolicy`.** It is the single reduced-motion gate
   and it follows the Windows animation setting. Never start a decorative
   animation without asking it first.
6. **One accent, used as a signal.** Ember is carbon-black + ember red +
   champagne gold. Page hues exist but are not free paint: see the brief. Adding
   a seventh hue is a regression, not a decoration.
7. **Never commit or push unless the owner asks.** Never commit
   `Backup-NexusDebloater.ps1`, `NexusDebloater_backup_*.zip`, `icon-preview.png`,
   `bin/`, `obj/`, `.freebuff/`. They are local-only (and ignored).
8. **Keep the palette contract.** Any brush a view consumes with
   `DynamicResource` must exist in `Assets/Styles/FluentDark.xaml` **and** be
   rebuilt in `ThemeService.Push()`, or a theme switch leaves it stale. When in
   doubt, check both files.
9. **Version stays 1.0.0** unless the owner explicitly asks for a bump. Build
   identity is `AppInfo` (`v1.0.0 · <stamp> · built HH:mm:ss`); do not add a
   second source of truth.

---

## Build, run, see

Requirements: Windows 10/11, .NET 8 SDK, PowerShell 5.1+ (7 preferred).

```powershell
# fast build (what CI and the launcher use)
dotnet build src\NexusDebloater\NexusDebloater.csproj -c Release -warnaserror

# update -> build -> verify -> launch; -NoUpdate skips the git pull
.\Run-Nexus.cmd -NoUpdate

# print installed / source / GitHub stamps without building
.\Run-Nexus.cmd -Status
```

`Run-Nexus.cmd` fast-forwards the branch that is checked out, and only from the
Nexus remote. It never switches branches, resets work or force-updates. On a
branch with local commits it builds what is on disk and says so. With
`-SaveLocalEdits` it puts tracked edits in a dated git stash before retrying;
the stash is kept, not deleted.

On Linux/macOS (compile check only; the app still cannot run there):

```bash
dotnet build src/NexusDebloater/NexusDebloater.csproj -c Release -p:EnableWindowsTargeting=true -warnaserror
```

Output: `src/NexusDebloater/bin/Release/net8.0-windows/NexusDebloater.exe`.
Runtime data: `%LOCALAPPDATA%\NexusDebloater\` (`state.txt`, `startup.log`,
licence, scan cache, exported reports). Nothing is written next to the exe.

The build stamp comes from `<Target Name="NexusBuildStampFromGit">` in the
csproj: it reads `git rev-parse --short=7 HEAD`, appends `-dirty` when `src`,
`vendor` or `tools` have uncommitted changes, and injects `NexusBuildStamp` plus
`InformationalVersion=1.0.0+<stamp>`. `AppInfo` reads that metadata, so a build
from a ZIP without `.git` shows `Update: local`.

### The screenshot loop (the important part)

```powershell
powershell -ExecutionPolicy Bypass -File tools\Capture-Nexus.ps1
# or a focused pass:
powershell -ExecutionPolicy Bypass -File tools\Capture-Nexus.ps1 -Pages Home,Settings -Width 1080 -Height 700
```

It rebuilds whenever a `.cs`/`.xaml`/`.csproj` file is newer than the executable
(or with `-Rebuild`), starts Nexus, resizes the window, walks every destination
with `Ctrl+1…6`, captures each window into
`screenshots\<label>-<timestamp>\<page>-<w>x<h>.png`, prints the real window size
and DPI, and closes the app again (unless `-KeepOpen`). Add `-Dialogs` to capture
Build info and What's New through the command palette. Read the PNGs. Compare
before/after runs side by side. Nothing about the visuals is verified until you
do this.

Look for, in this order: **one focal point**, **squint test** (does any card
lead?), **contrast of body text**, **spacing rhythm**, **alignment**, **material
consistency**, **motion continuity**, and finally whether it still holds at
**1080×700** and **125% display scaling**.

---

## Where things live

| Path | What it owns |
| --- | --- |
| `src/NexusDebloater/Views/MainWindow.xaml` | Shell, 248 px sidebar, title bar, Home dashboard, command palette |
| `src/NexusDebloater/Views/MainWindow.xaml.cs` | Navigation, build identity chips, toast, palette, theme/glass actions |
| `src/NexusDebloater/Views/BuildInfoDialog.xaml(.cs)` | Build identity dialog (version, stamp, age, exe, data folder, copy) |
| `src/NexusDebloater/Views/{Review,Resources,Settings,Startup,Debloat}Page.xaml` | Lazy secondary surfaces |
| `src/NexusDebloater/Views/WhatsNewDialog.xaml(.cs)` | Release notes + build info entry point |
| `src/NexusDebloater/Assets/Styles/FluentDark.xaml` | Ember design system: tokens, type scale, cards, buttons, icons, page-header styles |
| `src/NexusDebloater/Services/Theming/ThemeService.cs` | Six palettes, glass modes, every runtime brush in `Push()` |
| `src/NexusDebloater/Services/AppInfo.cs` | Build identity, clock, age, token, data folder |
| `src/NexusDebloater/Controls/` | `RingGauge`, `Sparkline`, `AuroraField`, `LatticeField`, `NavRow`, `SmoothScroll`, `NativeBlur`, `HoverMotion`, `Curves` |
| `src/NexusDebloater/Services/Detection/` | WMI inventory, live CPU/GPU/RAM/disk, processes, Appx + winget scan |
| `vendor/Win11Debloat/` | Unmodified upstream catalogue and scripts (see `docs/ATTRIBUTION.md`) |
| `tools/Capture-Nexus.ps1` | Windows screenshot harness used for visual QA |
| `tools/Find-NexusCopies.ps1` | Read-only disk report: every Nexus folder, its size, branch and duplicates |
| `docs/DESIGN-BRIEF.md` | The visual brief, diagnosis, spec and phase plan |
| `docs/HANDOFF-PROMPT.md` | Ready-to-paste prompt for a fresh local chat |

---

## Ember, in one screen

Canonical values live in `FluentDark.xaml`; `ThemeService.Push()` overrides
every themed key at runtime. Do not hardcode a hex that a theme should own.

- Ink: `#07070A` app, `#09090D` backdrop, border `#26262F`, hover `#1D1D25`.
- Text: primary `#F9F8F5`, secondary `#BDBBC7`, muted `#86838F`, faint `#7C7986`.
- Accent: `#FF4334`, soft `#FFA394`, deep `#C11B10`. Gold `#FFC978`.
- Metrics: CPU ember, GPU `#74B8FF`, memory `#C2A6FF`, disk `#4FE0B2`.
- Page identities: Home ember, Review gold, Resources blue, Debloating rose,
  Startup mint, Settings violet.
- Type: `H0` 30 / `H1` 22 / `H2` 16 / score 38 (Segoe UI Variable Display),
  body 11.5–12.5, `Caption` 11.5, `Eyebrow` 10, `Micro` 10.5. `PageKicker` 9.5,
  `TileLabel`/`PillText` 10 and the 9 px build clock already exist and are part
  of the visual debt: raise them per the brief, and add nothing smaller.
- Shape: 16 px cards, 9–12 px controls/chips, 1 px rims, 26 px page padding.
- Six palettes: Ember Signal (default), Paragon Gold, Cyber Mint, Violet Storm,
  Ice Blue, Selenite. Glass: Solid / Frosted / Liquid.

---

## Current state

- v1.0.0 **Ember** redesign is in the tree: shell, sidebar, Home, secondary
  pages, splash, dialogs, palette engine.
- Build identity is shipped: clickable title and sidebar chips
  (`v1.0.0 · <stamp>` + `built HH:mm:ss`), a Build info dialog, Settings →
  Build → Details, What's New → Build info, Ctrl K → Build info, and a launch
  toast keyed to `BuildToken` so every rebuild announces itself.
- Known visual debt is written down in `docs/DESIGN-BRIEF.md` ("Diagnosis" and
  "Phase plan"). Do not treat that list as optional polish; it is the work.
- The Phase 1 atmosphere/elevation pass (one bloom, quieter wash, E1 rim, E2
  hero) is in the tree but has never been seen on Windows. Verify it with the
  capture loop before calling it done.
- The cloud agent that produced this tree **never saw it run**. Every visual
  claim in the README is a design intent, not a verified result.

---

## Definition of done for a visual change

1. It targets one item from the phase plan and does not smuggle in a restyle of
   unrelated screens.
2. `dotnet build -c Release -warnaserror` is clean.
3. `x:Key` scan is clean.
4. The screenshot loop ran for every touched destination at 1440×900 **and**
   1080×700; the after images were actually inspected.
5. Reduced motion still snaps or stops the same animations.
6. A theme switch (Ctrl+Shift+T) and a glass change (Ctrl+Shift+G) do not reveal
   a stale brush.
7. If a claim depends on running hardware (GPU, temperature, DPI), the limit is
   stated instead of guessed.
