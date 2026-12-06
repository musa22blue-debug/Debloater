# ===========================================================================
#  NEXUS - set up this project for a new local Freebuff chat
#
#  What it does:
#    1. clones https://github.com/musa22blue-debug/Debloater (main) into
#       %USERPROFILE%\Debloater, or updates an existing clone;
#    2. verifies the 1.0 rework commit 11b791c is in the checkout;
#    3. writes AGENTS.md with the project state so a new chat starts informed;
#    4. opens the folder in Explorer and builds/starts Nexus.
#
#  Quick start (nothing to save):
#      irm https://raw.githubusercontent.com/musa22blue-debug/Debloater/main/Setup-NexusLocal.ps1 | iex
#
#  Saved file:
#      powershell -NoProfile -ExecutionPolicy Bypass -File .\Setup-NexusLocal.ps1
#
#  Switches:
#      -Path <folder>    clone/update here (default: %USERPROFILE%\Debloater)
#      -NoLaunch         set up only; do not build or start Nexus
#      -InstallPrereqs   install Git and the .NET 8 SDK with winget if missing
#      -AllowDirty       keep local edits in an existing clone (skips the pull)
# ===========================================================================

[CmdletBinding()]
param(
    [string]$Path,
    [switch]$NoLaunch,
    [switch]$InstallPrereqs,
    [switch]$AllowDirty
)

# Keep every function and variable inside this scriptblock: running the script
# through "irm | iex" must not leave helpers in the caller's session, and it
# must never call exit (which would close their PowerShell window).
& {
$ErrorActionPreference = 'Stop'

$RepoUrl      = 'https://github.com/musa22blue-debug/Debloater.git'
$RepoSlug     = 'musa22blue-debug/Debloater'
$BaseCommit   = '11b791c'
$DownloadPage = 'https://github.com/musa22blue-debug/Debloater'

function Write-Head {
    Write-Host ''
    Write-Host '  +--------------------------------------------------------------+' -ForegroundColor DarkGray
    Write-Host '  |  N E X U S   -   local setup for a new Freebuff chat          |' -ForegroundColor White
    Write-Host '  +--------------------------------------------------------------+' -ForegroundColor DarkGray
}

function Write-Step([string]$Text) {
    Write-Host ''
    Write-Host ('  [*] ' + $Text) -ForegroundColor Cyan
}

function Write-Ok([string]$Text) {
    Write-Host ('  [ok] ' + $Text) -ForegroundColor Green
}

function Write-Warn([string]$Text) {
    Write-Host ('  [!] ' + $Text) -ForegroundColor Yellow
}

function Write-Info([string]$Text) {
    Write-Host ('      ' + $Text) -ForegroundColor DarkGray
}

function Write-Fail([string]$Text) {
    Write-Host ''
    Write-Host ('  [X] ' + $Text) -ForegroundColor Red
}

function Test-IsWindows {
    return ([Environment]::OSVersion.Platform -eq [PlatformID]::Win32NT)
}

function Add-KnownToolPath {
    $candidates = @()
    if ($env:ProgramFiles) {
        $candidates += (Join-Path $env:ProgramFiles 'Git\cmd')
        $candidates += (Join-Path $env:ProgramFiles 'dotnet')
    }

    $programFilesX86 = [Environment]::GetEnvironmentVariable('ProgramFiles(x86)')
    if ($programFilesX86) {
        $candidates += (Join-Path $programFilesX86 'Git\cmd')
    }

    if ($env:LOCALAPPDATA) {
        $candidates += (Join-Path $env:LOCALAPPDATA 'Programs\Git\cmd')
        $candidates += (Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links')
    }

    foreach ($candidate in $candidates) {
        if ((Test-Path -LiteralPath $candidate) -and ($env:PATH -notlike ('*' + $candidate + '*'))) {
            $env:PATH = $candidate + ';' + $env:PATH
        }
    }
}

function Get-GitCommand {
    $git = Get-Command git -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($git) { return $git.Source }
    return $null
}

function Test-DotnetSdk {
    $dotnet = Get-Command dotnet -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $dotnet) { return $false }

    try {
        $sdks = @(& $dotnet.Source --list-sdks 2>$null)
        foreach ($line in $sdks) {
            if ($line -match '^(\d+)\.' -and [int]$Matches[1] -ge 8) { return $true }
        }
    }
    catch {
        $null = $_
    }

    return $false
}

function Install-WingetPackage([string]$Id, [string]$Name) {
    $winget = Get-Command winget -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $winget) {
        throw ($Name + ' is missing and winget is not available. Install it from the link below, then run this again: ' + $DownloadPage)
    }

    Write-Step ('Installing ' + $Name + ' with winget...')
    & $winget.Source install --id $Id -e --silent --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) {
        throw ('winget could not install ' + $Name + ' (exit code ' + $LASTEXITCODE + ').')
    }
}

function Write-AgentsFile([string]$Target, [string]$Head, [string]$Git) {
    $agentsPath = Join-Path $Target 'AGENTS.md'
    $contextRel = 'AGENTS.md'

    $tracked = @(& $Git -C $Target ls-tree --name-only HEAD AGENTS.md 2>$null)
    if ($tracked.Count -gt 0) {
        Write-Info 'AGENTS.md is already tracked by the repository; using it for the new chat.'
        return $contextRel
    }

    if (Test-Path -LiteralPath $agentsPath) {
        $existing = [IO.File]::ReadAllText($agentsPath)
        if ($existing -notmatch 'Generated by Setup-NexusLocal\.ps1') {
            $contextRel = 'NEXUS-LOCAL-CONTEXT.md'
            $agentsPath = Join-Path $Target $contextRel
            Write-Warn 'AGENTS.md already exists and was not created by this script; leaving it alone.'
            Write-Info ('Writing the handoff to ' + $contextRel + ' instead.')
        }
    }

    $body = @'
# Nexus Tweaking Utility - local project context

> Generated by Setup-NexusLocal.ps1 for a new local Freebuff chat. Safe to edit;
> the script only refreshes a file carrying this marker.

## What this is

Nexus is a native WPF desktop app (net8.0-windows, C#) that shows system
inventory, Startup items, installed apps and the Win11Debloat catalogue. It is
version 1.0.0. The UI uses the Aurora design system: deep plum ink, coral,
champagne gold, one hue per screen, glass cards and measured data only.

## State at handoff

- The whole-app Aurora rework is complete: shell, Home hero, and the Review,
  Resources, Debloating, Startup and Settings page bodies.
- Launch auto-update is implemented: Settings -> Updates -> "Install updates
  automatically" (on by default), SHA-256 verification, a staged swap, a tried
  marker that prevents restart loops, and gates for busy scans, dialogs and
  exports. The applier reopens the executable.
- Version is 1.0.0 in the csproj and the UI. CHANGELOG, README and the What's
  New dialog describe it.
- This checkout is __COMMIT__ on main. The rework commit is 11b791c.
- No Windows runtime was available while this work was done, so rendering and
  layout were not visually verified. The build is clean; check the UI on
  Windows before calling it finished.
- No git tag or GitHub Release was created. Publishing needs explicit
  permission from the user.

## Build and run

- Double-click Run-Nexus.cmd, or run:
  dotnet build src\NexusDebloater\NexusDebloater.csproj -c Release
- The executable lands at:
  src\NexusDebloater\bin\Release\net8.0-windows\NexusDebloater.exe
- Requires the .NET 8 SDK on Windows. WPF only runs on Windows.
- Run-Nexus.cmd pulls main first, rebuilds, verifies the file version and
  starts the app.

## Rules that must not regress

- Native WPF; no new frameworks or fresh redesigns unless the user asks.
- Measured data only: unavailable readings show n/a or NO DATA, never a
  plausible-looking invented number.
- Keep the single reduced-motion gate; lazy pages stay lazy and their
  background work keeps pausing when the window is not active.
- Do not remove existing x:Name fields or event handlers: the code-behind
  binds to them.
- Do not commit Backup-NexusDebloater.ps1, backup zips, bin/ or obj/.
- Keep the version at 1.0.0 until the user asks for a bump.

## Where things are

- src/NexusDebloater/Views - MainWindow, Home, Review, Resources, Debloat,
  Startup and Settings.
- src/NexusDebloater/Assets/Styles/FluentDark.xaml - Aurora tokens and shared
  page-body styles.
- src/NexusDebloater/Services - detection, catalogue, theming and updates.
- tools/Launch-Nexus.ps1 - update -> build -> verify -> run.
- CHANGELOG.md and README.md - release notes and project guide.

## Next steps

1. Build and launch locally; click through the rebuilt pages and the
   Settings -> Updates switch.
2. Fix anything the Windows render exposes (spacing, clipping, contrast).
3. If the user asks for a release, run the manual release workflow; do not
   publish without permission.
'@

    $body = $body.Replace('__COMMIT__', $Head)
    $utf8 = New-Object System.Text.UTF8Encoding($false)
    [IO.File]::WriteAllText($agentsPath, $body, $utf8)
    Write-Ok ('Wrote ' + $contextRel + ' (project state for the new chat).')
    return $contextRel
}

# --------------------------------------------------------------------- main --

Write-Head

try {
    if (-not (Test-IsWindows)) {
        throw 'This setup targets Windows (WPF, winget and %USERPROFILE%). Run it on the Windows PC.'
    }

    Add-KnownToolPath

    $target = $Path
    if (-not $target) {
        $profileDir = [Environment]::GetFolderPath('UserProfile')
        if (-not $profileDir) { throw 'Could not resolve your user profile folder.' }
        $target = Join-Path $profileDir 'Debloater'
    }
    $target = [IO.Path]::GetFullPath($target)
    Write-Info ('Folder: ' + $target)

    if (Test-Path -LiteralPath $target -PathType Leaf) {
        throw ('"' + $target + '" is a file, not a folder. Choose another -Path.')
    }

    # ------------------------------------------------------------- git ----
    $git = Get-GitCommand
    if (-not $git -and $InstallPrereqs) {
        Install-WingetPackage 'Git.Git' 'Git'
        Add-KnownToolPath
        $git = Get-GitCommand
    }
    if (-not $git) {
        throw ('Git is not installed. Install it from https://git-scm.com/download/win, ' +
            'or run this script again with -InstallPrereqs.')
    }
    Write-Ok ('Git: ' + $git)

    # --------------------------------------------------------- checkout ----
    $gitDir = Join-Path $target '.git'
    $exists = Test-Path -LiteralPath $target

    if (-not $exists) {
        $parent = Split-Path -Parent $target
        if ($parent -and -not (Test-Path -LiteralPath $parent)) {
            New-Item -ItemType Directory -Path $parent -Force | Out-Null
        }

        Write-Step ('Cloning main into ' + $target + ' ...')
        & $git clone --branch main $RepoUrl $target
        if ($LASTEXITCODE -ne 0) {
            throw ('git clone failed with exit code ' + $LASTEXITCODE + '. Check your connection and try again.')
        }
    }
    elseif (-not (Test-Path -LiteralPath $gitDir)) {
        $entries = @(Get-ChildItem -LiteralPath $target -Force -ErrorAction SilentlyContinue)
        if ($entries.Count -gt 0) {
            throw ('"' + $target + '" already exists and is not a Git clone. ' +
                'Choose another folder with -Path, or move that folder away; nothing was deleted.')
        }

        Write-Step ('Cloning main into the empty folder ' + $target + ' ...')
        & $git clone --branch main $RepoUrl $target
        if ($LASTEXITCODE -ne 0) {
            throw ('git clone failed with exit code ' + $LASTEXITCODE + '. Check your connection and try again.')
        }
    }
    else {
        $origin = ([string](& $git -C $target remote get-url origin 2>$null)).Trim()
        if ($LASTEXITCODE -ne 0 -or -not $origin) {
            throw ('"' + $target + '" has no git origin remote. Choose the Nexus clone with -Path.')
        }
        if ($origin -notmatch 'musa22blue-debug/Debloater(\.git)?$') {
            throw ('"' + $target + '" points at ' + $origin + ', not ' + $RepoSlug + '. ' +
                'Choose another folder with -Path; nothing was changed.')
        }

        $dirty = @(& $git -C $target status --porcelain --untracked-files=no 2>$null)
        if ($dirty.Count -gt 0 -and -not $AllowDirty) {
            throw ('Tracked files in ' + $target + ' have local edits. Commit or stash them, ' +
                'or run again with -AllowDirty to build what is on disk without pulling.')
        }

        if ($dirty.Count -gt 0) {
            Write-Warn 'Local edits found; skipping the pull and using this checkout.'
        }
        else {
            $branch = ([string](& $git -C $target rev-parse --abbrev-ref HEAD 2>$null)).Trim()
            if ($branch -ne 'main') {
                Write-Step ('Switching ' + $branch + ' -> main ...')
                & $git -C $target switch main 2>$null
                if ($LASTEXITCODE -ne 0) {
                    & $git -C $target checkout main 2>$null
                }
                if ($LASTEXITCODE -ne 0) {
                    throw ('Could not switch ' + $target + ' to main. Resolve it with git status, ' +
                        'then run this again; nothing was discarded.')
                }
            }

            Write-Step 'Fetching the newest main from GitHub ...'
            & $git -C $target fetch --quiet origin main
            if ($LASTEXITCODE -ne 0) {
                throw ('git fetch failed with exit code ' + $LASTEXITCODE + '. Check your connection and try again.')
            }

            & $git -C $target merge --ff-only --quiet FETCH_HEAD
            if ($LASTEXITCODE -ne 0) {
                throw ('main could not fast-forward in ' + $target + '. The clone has diverged; ' +
                    'commit or stash its work, then run this again. Nothing was reset.')
            }
        }
    }

    # ---------------------------------------------------------- verify ----
    $head = ([string](& $git -C $target rev-parse HEAD 2>$null)).Trim()
    $subject = ([string](& $git -C $target log -1 --pretty=format:'%h %s' 2>$null)).Trim()
    $baseSha = ([string](& $git -C $target rev-parse --verify --quiet ($BaseCommit + '^{commit}') 2>$null)).Trim()
    if (-not $baseSha) {
        throw ('This checkout does not contain commit ' + $BaseCommit + '. It is on ' + $head + '; ' +
            'fetch main and try again.')
    }

    & $git -C $target merge-base --is-ancestor $BaseCommit HEAD
    if ($LASTEXITCODE -ne 0) {
        throw ('HEAD (' + $head + ') does not include the 1.0 rework commit ' + $BaseCommit + '. ' +
            'Switch the clone to main and try again; nothing was changed.')
    }

    Write-Ok ('Checkout: ' + $subject)
    Write-Info ('Full commit: ' + $head)

    # ------------------------------------------------------------- sdk ----
    $sdkReady = Test-DotnetSdk
    if (-not $sdkReady -and $InstallPrereqs) {
        Install-WingetPackage 'Microsoft.DotNet.SDK.8' '.NET 8 SDK'
        Add-KnownToolPath
        $sdkReady = Test-DotnetSdk
    }
    if ($sdkReady) {
        Write-Ok '.NET SDK 8+ found.'
    }
    else {
        Write-Warn 'The .NET 8 SDK was not found. The repository is ready, but Nexus cannot build yet.'
        Write-Info 'Install it from https://dotnet.microsoft.com/download/dotnet/8.0'
        Write-Info 'or run this script again with -InstallPrereqs.'
    }

    # --------------------------------------------------------- context ----
    $contextRel = Write-AgentsFile $target $head $git

    # ---------------------------------------------------------- launch ----
    if (-not $NoLaunch -and $sdkReady) {
        $launcher = Join-Path $target 'tools\Launch-Nexus.ps1'
        if (-not (Test-Path -LiteralPath $launcher)) {
            throw 'tools\Launch-Nexus.ps1 is missing from the checkout.'
        }

        Write-Step 'Building and starting Nexus (first build can take a minute) ...'
        & powershell.exe -NoProfile -NoLogo -ExecutionPolicy Bypass -File $launcher -NoUpdate
        $launchCode = $LASTEXITCODE
        if ($launchCode -ne 0) {
            Write-Warn ('The launcher exited with code ' + $launchCode + '. Read its output above.')
        }
        else {
            Write-Ok 'Nexus built and started.'
        }
    }
    elseif ($NoLaunch) {
        Write-Info 'Setup only (-NoLaunch); Nexus was not built or started.'
    }

    try {
        Start-Process -FilePath 'explorer.exe' -ArgumentList ('"' + $target + '"') | Out-Null
    }
    catch {
        $null = $_
    }

    Write-Host ''
    Write-Ok ('Repository: ' + $target)
    Write-Info ('App after build: ' + (Join-Path $target 'src\NexusDebloater\bin\Release\net8.0-windows\NexusDebloater.exe'))
    Write-Info ('Later launch:    ' + (Join-Path $target 'Run-Nexus.cmd'))
    Write-Host ''
    Write-Info 'In Freebuff Desktop: Open project -> select that folder -> New chat -> Local.'
    Write-Info ('First message: Read ' + $contextRel + ' and continue the Nexus work from main.')
    Write-Host ''
}
catch {
    Write-Fail $_.Exception.Message
    Write-Host ''
    Write-Info 'Nothing was deleted. Fix the message above and run the script again.'
    return
}
}
