# Handoff prompt — Daylight

Use this when opening the repository in a fresh chat on Windows.

---

You are continuing work on **Nexus Tweaking Utility v1.0.0**, a native WPF app
(`net8.0-windows`, .NET 8) that has been rebuilt with the warm-cream **Daylight**
design system. Read `AGENTS.md`, `PROJECT_STATUS.md`, `docs/DESIGN-BRIEF.md` and
`docs/REBUILD-CONTRACT.md` first.

Current state: the full shell, 15 lazy pages, services and Daylight dialogs are
in source; Linux build verification is 0 warnings / 0 errors and the logic
harness passes. The WPF UI has **not** been run or screenshotted yet, so visual
and Windows-integration verification is the priority.

Do this next:

1. Build and launch on Windows:
   `Nexus.bat -NoUpdate` (or
   `dotnet build src\NexusDebloater\NexusDebloater.csproj -c Release -warnaserror`).
2. Smoke-test every page in the sidebar; check Light, Dark and System themes,
   all five accents, reduced motion, 100/110/120% scale, window resize /
   maximise / restore, and Ctrl+K palette navigation.
3. Test installed-app scan/search/filter/details; test removal only in a
   disposable VM or on a throwaway app, and verify the failure message when an
   uninstaller fails. Confirm protected items cannot be removed.
4. Test Cleanup with harmless fixture files in your own Temp (never real
   documents): scan, preview totals, uncheck/check categories, confirm, verify
   the report counts and skipped items. Test Recycle Bin only if you accept it
   is emptied.
5. Check Overview cards show real values or `n/a`; no scores or fake states.
6. Capture screenshots at 1420×880, 1040×680 and 125% scaling in Light and Dark
   (update `tools/Capture-Nexus.ps1` for the new navigation or save manually
   into ignored `screenshots/`). Fix any visual defects found.
7. Keep the hard rules: version 1.0.0, 0 warnings with `-warnaserror`, motion
   through `MotionPolicy`, themed resource keys present in both
   `FluentDark.xaml` and `ThemeService.Push()`, no registry edits, no disabling
   security components, no personal-file deletion, confirmation before
   destructive actions, `Nexus.bat` as the only launcher.
8. Update `PROJECT_STATUS.md` with exactly what you ran and saw. Do not claim
   visuals are verified without inspecting screenshots.

---
