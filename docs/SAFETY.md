# Safety policy

Nexus is a Windows maintenance utility. Reliability and user safety come before
aggressive cleaning or debloating.

## Nexus never does these by default or silently

- Modify the Windows registry.
- Disable Microsoft Defender, Windows Firewall, Windows Update, SmartScreen,
  UAC or Windows services.
- Remove essential or security-related Windows components.
- Delete user documents, Downloads, Desktop files, personal photos, browser
  data, saved passwords or unknown folders.
- Run undocumented destructive PowerShell or execute unverified downloads.
- Change drivers.
- Make system-wide changes silently.

## What Nexus actually does

- **Read-only detection:** WMI, registry read keys, installed package listings,
  optional feature/service status, startup entries, hardware sensors, drive
  usage, protection state (Windows Security Center read).
- **Installed-app removal:** only after the user picks one app and confirms.
  - Store packages: `Remove-AppxPackage` for the exact package full name, then a
    presence check.
  - Desktop apps: registered MSI product code through `msiexec /x /passive`, or
    the registered uninstall command. Nexus verifies the uninstall entry is
    gone. It never force-deletes application folders and never guesses an
    uninstaller.
  - Windows, security and shared runtime packages are marked **Protected** and
    cannot be selected for removal.
  - Uninstalling is not automatically reversible; the confirmation says so.
- **Cleanup:** only current-user Temp, Windows Temp, Explorer
  `thumbcache_*.db` / `iconcache_*.db`, and Recycle Bin when the user explicitly
  ticks it. Every deletion path is validated against the category root; reparse
  points and system files are skipped; inaccessible/locked files are skipped
  and counted. Folders are not deleted. Reports show actual deleted counts,
  skipped files, errors and reclaimed bytes.
- **Startup, Privacy, Windows Components:** read-only views with shortcuts to
  Windows' own Settings / Optional Features dialogs. Changes there are confirmed
  by Windows, not faked by Nexus.
- **Restore Centre:** application-data backups zip Nexus's own local state,
  history, log and scan cache without administrator rights. Reversible setting
  changes keep the previous value and offer undo. Removing an app is explicitly
  not undoable.
- **Elevation:** the manifest requests `asInvoker`; Nexus does not elevate
  itself. Operations that need rights Windows has not granted fail or skip with
  an honest message.

## Confirmation and logging

Every destructive or state-changing action (removal, cleanup run, history
clear, cache clear, backup/report actions where relevant, updates) requires an
explicit confirmation or user action. Operations are recorded in
`activity.json` with their real result. Errors are shown, not swallowed.
