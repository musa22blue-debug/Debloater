# Handoff — start the local chat here

The cloud chat could compile Nexus but never run it. A local Windows chat can run
it, screenshot it and fix what is actually wrong. This file carries the memory
across so the new chat does not start from zero.

## 1. Get the code (once, on Windows)

The work is on the `ember-1.0` branch. Clone it, or switch to it in an existing
checkout:

```powershell
$target = Join-Path $env:USERPROFILE 'Nexus-Ember'
git clone https://github.com/musa22blue-debug/Debloater.git $target
Set-Location $target
git switch ember-1.0

# build the current source without pulling main over it
.\Nexus.bat -NoUpdate
```

The one-line installer (`Get-Nexus.ps1`) already uses `%USERPROFILE%\Nexus`, so
clone into `Nexus-Ember`; cloning over that existing folder fails. The absolute
`$target` is deliberate: a relative `git clone ... Nexus-Ember` run from inside
`%USERPROFILE%\Nexus` creates `%USERPROFILE%\Nexus\Nexus-Ember`, which is easy
to lose. With `$target` the clone is always `%USERPROFILE%\Nexus-Ember`.

Never clone under `C:\Windows\System32` — an administrator PowerShell starts
there. If a clone is already inside `C:\Windows`, re-clone it into your profile
rather than moving it: a folder created there inherits permissions that a
normal, non-admin build cannot write to.

If `Nexus.bat` complains that Nexus is running, close the app first. On a
non-`main` branch the launcher builds the source on disk and never switches
branches. If the folder is not a git checkout, `-NoUpdate` still builds what is
on disk.

## 2. Open the chat in that folder

Freebuff Desktop works on the folder it is given; a Cloud chat only sees its own
copy. Open the **new clone** — the one that contains `AGENTS.md` and
`docs\DESIGN-BRIEF.md`, not an older checkout:

1. Press **Ctrl+O** (**Open project**) — or use the project selector above the
   composer — and choose that `Nexus-Ember` folder.
2. Press **Ctrl+T** for a new chat. In the composer, the Local/Cloud selector
   next to the model picker must read **Local**.
3. Have it prove where it is before anything else:
   `git rev-parse --show-toplevel; git branch --show-current; git status -sb`
   It should print the Nexus-Ember folder and `ember-1.0`.
4. Paste the prompt from section 3.

If you cannot find the folder, check the three places listed under "Where your
copies are" in README.md, then run `tools\Find-NexusCopies.ps1` (read-only; it
lists every Nexus folder with its size and branch).

Freebuff keeps its project database and settings in `.freebuff\` inside the
project; git ignores that folder.

Terminal alternative (the same agent, started in the folder; needs Node 16+):

```powershell
npm install -g freebuff
cd C:\path\to\Nexus-Ember
freebuff
```

## 3. Paste this prompt into the new local chat

```text
You are taking over Nexus Tweaking Utility (WPF, .NET 8) in this local Windows
checkout. I am the owner. The previous agent could compile the app but never saw
it run, so the UI still reads as flat, not immersive, realistic, smooth or
clean. You are in the Nexus-Ember folder; prove it before anything else:

    git rev-parse --show-toplevel; git branch --show-current; git status -sb

It must print the Nexus-Ember path and ember-1.0. If it does not, stop and tell
me.

Do this now, in order — real commands and edits, not a plan:
1. Read AGENTS.md, docs/DESIGN-BRIEF.md and docs/ARCHITECTURE.md, in that order.
   AGENTS.md is the project memory. docs/DESIGN-BRIEF.md is the visual contract:
   it contains my complaint, the diagnosis, the light/material spec and the
   phase plan. Do not invent a different direction and do not restart Ember.
2. Build it:
   dotnet --list-sdks
   dotnet build src\NexusDebloater\NexusDebloater.csproj -c Release -warnaserror
   If no 8.x SDK is listed, install the .NET 8 SDK, reopen this chat and continue.
   Close Nexus first if it is open; a running exe blocks the build. If the build
   fails, fix it before any visual work.
3. Capture the real UI:
   powershell -ExecutionPolicy Bypass -File tools\Capture-Nexus.ps1
   powershell -ExecutionPolicy Bypass -File tools\Capture-Nexus.ps1 -Pages Home -Width 1080 -Height 700 -Label small
   If the harness fails, fix tools\Capture-Nexus.ps1 first; it has never run on
   this machine. If it still fails, report the exact error and stop. Do not
   guess and do not skip the screenshots.
   Then OPEN every PNG it writes with your image tool. Describe honestly what is
   wrong: focal point, contrast, spacing, type sizes, material, light direction,
   motion cues. No compliments, no guessing. If you cannot open the images, say
   so and stop. Embed the PNGs as images in your reply: ![before](path), not just
   file names.
4. Work through the phases in docs/DESIGN-BRIEF.md one at a time, starting with
   Phase 1 (environment and elevation). Make the edits, build, capture, and put
   the before/after screenshots side by side before saying anything is better.
   Phase 1 is done only when Home has one focal card, no fog behind text, and
   holds at both sizes.

If Nexus opens the activation window or a notice dialog instead of the shell,
activate or close it first; the harness needs the main window and will refuse to
send navigation keys when Nexus is not in the foreground.

Rules:
- Never say "looks good", "smooth", "immersive" or "fixed" without a screenshot
  you actually looked at in this conversation.
- Keep the build at 0 warnings / 0 errors. A duplicate x:Key crashes WPF at
  startup, so scan keys after every XAML edit.
- Keep Obsidian: one near-black room, one accent signal, six palettes for that
  accent only. Page hues are retired; do not add a seventh hue. One light
  direction, flat panels, hairlines and no decorative bloom.
- Motion must go through MotionPolicy and must still snap with reduced motion.
- Do not commit or push until I say so. Version stays 1.0.0; the build stamp
  identifies builds.
- If a change needs hardware or DPI you cannot verify, say so instead of
  claiming it works.

Everything else in AGENTS.md applies.

What I care about, in order:
1. It must feel like one lit room, not a black web page with coloured fog.
2. Premium type and spacing: fewer, bigger, better aligned.
3. Motion that feels expensive, not decorative.
4. Zero visual noise: one focal point per screen, no stray glow, no mixed icons.

Start with Phase 1 now. Show me Home at 1440x900 and at 1080x700 before you move
to Phase 2. Finish your reply with: the files you changed, the exact screenshot
paths you opened, the build result, and what still looks wrong.
```

## 4. What already exists (do not rebuild it)

- v1.0.0 **Ember** shell: 248 px grouped sidebar, title bar, Home hero dial,
  metric cards, load monitor, five secondary pages, splash, six dialogs.
- Build identity: clickable title and sidebar chips with the update stamp and
  build clock, a Build info dialog, Settings → Build → Details, What's New →
  Build info, Ctrl K → Build info, and a per-build launch toast.
- Six palettes (Ember Signal, Paragon Gold, Cyber Mint, Violet Storm, Ice Blue,
  Selenite), three glass modes, three backdrops, reduced-motion gate.
- Measured-only data policy with `n/a` sentinels.

## 5. What is still unverified

- Every visual claim in the README. The cloud agent wrote them as intent.
- 1080×700 layout, 125 % display scaling, dialog overflow, live glass.
- The capture script itself has never been run against a live window; if it
  fails, fix the script first (it is a dev tool, not app code).
