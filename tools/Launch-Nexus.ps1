# ===========================================================================
#  NEXUS LAUNCHER
#
#  What this does, in order:
#    1. reads the version and update stamp (short commit) of the build that is
#       currently sitting in bin\
#    2. pulls the newest source from GitHub (git when possible, zip otherwise)
#    3. prints the build you had in red, an arrow, and the build you are about
#       to run in green — including the update stamp, because the semantic
#       version stays 1.0.0 while main moves
#    4. rebuilds, then verifies the fresh executable really reports the new
#       version and stamp before launching anything
#
#  A failed build never falls through to an old executable.
#
#  Switches: -Status  -Help  -NoUpdate  -NoBuild  -NoLaunch  -Offline
#            -SaveLocalEdits
# ===========================================================================

[CmdletBinding()]
param(
    [switch]$Status,
    [switch]$Help,
    [switch]$NoUpdate,
    [switch]$NoBuild,
    [switch]$NoLaunch,
    [switch]$Offline,
    [switch]$SaveLocalEdits
)

$ErrorActionPreference = 'Stop'

$Root        = Split-Path -Parent $PSScriptRoot
$ProjectPath = [IO.Path]::Combine($Root, 'src', 'NexusDebloater', 'NexusDebloater.csproj')
$ExePath     = [IO.Path]::Combine($Root, 'src', 'NexusDebloater', 'bin', 'Release', 'net8.0-windows', 'NexusDebloater.exe')
$BinPath     = [IO.Path]::Combine($Root, 'src', 'NexusDebloater', 'bin')
$RepoZip     = 'https://codeload.github.com/musa22blue-debug/Debloater/zip/refs/heads/main'
$GitBranch   = 'main'
$ExpectedRemote = 'https://github.com/musa22blue-debug/Debloater.git'

$script:ExitOk      = 0
$script:ExitError   = 1
$script:ExitRunning = 2
$script:ExitNoSdk   = 3

# ---------------------------------------------------------------- rendering --

function Write-Plain([string]$Text, [string]$Color = 'Gray') {
    Write-Host $Text -ForegroundColor $Color
}

function Write-Step([int]$Number, [int]$Total, [string]$Text) {
    Write-Host ''
    Write-Host ("  [" + $Number + "/" + $Total + "] ") -NoNewline -ForegroundColor DarkGray
    Write-Host $Text -ForegroundColor Cyan
}

function Write-Ok([string]$Text) {
    Write-Host ("       " + $Text) -ForegroundColor Green
}

function Write-Info([string]$Text) {
    Write-Host ("       " + $Text) -ForegroundColor DarkGray
}

function Write-Warn([string]$Text) {
    Write-Host ("       ! " + $Text) -ForegroundColor Yellow
}

function Write-Fail([string]$Text) {
    Write-Host ''
    Write-Host ("  [X] " + $Text) -ForegroundColor Red
}

function Show-Header {
    Write-Host ''
    Write-Host '  +--------------------------------------------------------------+' -ForegroundColor DarkGray
    Write-Host '  |  N E X U S     T W E A K I N G     U T I L I T Y             |' -ForegroundColor White
    Write-Host '  |  launcher: update -> build -> verify -> run                  |' -ForegroundColor DarkGray
    Write-Host '  +--------------------------------------------------------------+' -ForegroundColor DarkGray
}

function Show-VersionBanner([string]$OldVersion, [string]$OldStamp, [string]$OldWhere,
    [string]$NewVersion, [string]$NewStamp, [string]$NewWhere) {
    $oldDisplay = 'no build yet'
    if ($OldVersion) { $oldDisplay = Format-BuildLabel $OldVersion $OldStamp }
    $newDisplay = Format-BuildLabel $NewVersion $NewStamp

    Write-Host ''
    Write-Host '  +--------------------------------------------------------------+' -ForegroundColor DarkGray
    Write-Host '   OLD   ' -NoNewline -ForegroundColor DarkGray
    Write-Host ($oldDisplay.PadRight(32)) -NoNewline -ForegroundColor Red
    Write-Host $OldWhere -ForegroundColor DarkGray
    Write-Host '          \' -ForegroundColor DarkGray
    Write-Host '           +-------------------------->  ' -NoNewline -ForegroundColor DarkGray
    Write-Host ('NEW   ' + $newDisplay) -NoNewline -ForegroundColor Green
    Write-Host ('   ' + $NewWhere) -ForegroundColor DarkGray
    Write-Host '  +--------------------------------------------------------------+' -ForegroundColor DarkGray
}

# ------------------------------------------------------------------ helpers --

function Format-VersionText([string]$Value) {
    if ([string]::IsNullOrWhiteSpace($Value)) { return $null }

    $clean = $Value.Trim()
    if ($clean.StartsWith('v') -or $clean.StartsWith('V')) { $clean = $clean.Substring(1) }
    $dash = $clean.IndexOf('-')
    if ($dash -gt 0) { $clean = $clean.Substring(0, $dash) }
    $plus = $clean.IndexOf('+')
    if ($plus -gt 0) { $clean = $clean.Substring(0, $plus) }

    $parts = $clean.Split('.')
    if ($parts.Count -ge 3) { return ($parts[0] + '.' + $parts[1] + '.' + $parts[2]) }
    if ($parts.Count -eq 2) { return ($parts[0] + '.' + $parts[1] + '.0') }
    return $clean
}

function Get-ShortStamp([string]$Value) {
    if ([string]::IsNullOrWhiteSpace($Value)) { return $null }

    $text = $Value.Trim()
    $plus = $text.IndexOf('+')
    if ($plus -ge 0 -and $plus -lt ($text.Length - 1)) {
        $text = $text.Substring($plus + 1)
    }

    $match = [regex]::Match($text, '^([0-9a-fA-F]{4,40})(-dirty)?')
    if (-not $match.Success) { return $null }

    $stamp = $match.Groups[1].Value.ToLowerInvariant()
    if ($stamp.Length -gt 7) { $stamp = $stamp.Substring(0, 7) }
    if ($match.Groups[2].Success) { $stamp += '-dirty' }
    return $stamp
}

function Format-BuildLabel([string]$Version, [string]$Stamp) {
    $label = 'v?'
    if ($Version) { $label = 'v' + $Version }
    if ($Stamp) { return ($label + ' (Update: ' + $Stamp + ')') }
    return ($label + ' (Update: local)')
}

function Get-GitRevision {
    $git = Get-Command git -ErrorAction SilentlyContinue
    if (-not $git) { return $null }
    if (-not (Test-Path -LiteralPath (Join-Path $Root '.git'))) { return $null }

    $stamp = & git -C $Root rev-parse --short=7 HEAD 2>$null
    if ($LASTEXITCODE -ne 0) { return $null }

    $clean = ([string]$stamp).Trim()
    if ($clean -match '^[0-9a-fA-F]{4,40}$') { return (Get-ShortStamp $clean) }
    return $null
}

function Test-GitDirty {
    if (-not (Test-Path -LiteralPath (Join-Path $Root '.git'))) { return $false }

    try {
        # Only source-bearing folders count. The user's backup scripts and notes
        # at the repository root must not make every build look dirty.
        $changes = @(& git -C $Root status --porcelain --untracked-files=normal -- src vendor tools 2>$null)
        return ($changes.Count -gt 0)
    }
    catch {
        return $false
    }
}

function Get-SourceStamp {
    $gitStamp = Get-GitRevision
    if ($gitStamp) {
        if (Test-GitDirty) { return ($gitStamp + '-dirty') }
        return $gitStamp
    }

    # A downloaded source archive has no .git. The launcher records the commit
    # it unpacked there, so the next build still has a real update stamp.
    $stampFile = Join-Path $Root '.nexus-source'
    if (Test-Path -LiteralPath $stampFile) {
        try {
            $raw = [string](Get-Content -LiteralPath $stampFile -Raw)
            $stamp = Get-ShortStamp $raw
            if ($stamp) { return $stamp }
        }
        catch {
        }
    }

    return $null
}

function Get-BuildStamp {
    if (-not (Test-Path -LiteralPath $ExePath)) { return $null }

    try {
        $info = (Get-Item -LiteralPath $ExePath).VersionInfo
        $stamp = Get-ShortStamp ([string]$info.ProductVersion)
        if ($stamp) { return $stamp }

        # If the apphost has no product version, the managed DLL beside it does.
        $dll = [IO.Path]::ChangeExtension($ExePath, '.dll')
        if (Test-Path -LiteralPath $dll) {
            return (Get-ShortStamp ([string](Get-Item -LiteralPath $dll).VersionInfo.ProductVersion))
        }
    }
    catch {
    }

    return $null
}

function Get-SourceVersion {
    if (-not (Test-Path -LiteralPath $ProjectPath)) { return $null }

    try {
        [xml]$project = Get-Content -LiteralPath $ProjectPath
        $values = @($project.Project.PropertyGroup | ForEach-Object { $_.Version } | Where-Object { $_ })
        if ($values.Count -eq 0) { return $null }
        return (Format-VersionText ([string]$values[0]))
    }
    catch {
        return $null
    }
}

function Get-BuildVersion {
    if (-not (Test-Path -LiteralPath $ExePath)) { return $null }

    try {
        $info = (Get-Item -LiteralPath $ExePath).VersionInfo
        $raw = $info.FileVersion
        if ([string]::IsNullOrWhiteSpace($raw)) { $raw = $info.ProductVersion }

        # The managed DLL carries the same version and is available even when a
        # freshly generated apphost has no readable version resource yet.
        if ([string]::IsNullOrWhiteSpace($raw)) {
            $dll = [IO.Path]::ChangeExtension($ExePath, '.dll')
            if (Test-Path -LiteralPath $dll) {
                $dllInfo = (Get-Item -LiteralPath $dll).VersionInfo
                $raw = $dllInfo.FileVersion
                if ([string]::IsNullOrWhiteSpace($raw)) { $raw = $dllInfo.ProductVersion }
            }
        }

        return (Format-VersionText $raw)
    }
    catch {
        return $null
    }
}

function Get-BuildAge {
    if (-not (Test-Path -LiteralPath $ExePath)) { return 'bin\Release is empty' }

    try {
        return ('built ' + (Get-Item -LiteralPath $ExePath).LastWriteTime.ToString('yyyy-MM-dd HH:mm'))
    }
    catch {
        return 'build time unknown'
    }
}

function Compare-AppVersion([string]$Left, [string]$Right) {
    if ([string]::IsNullOrWhiteSpace($Left) -or [string]::IsNullOrWhiteSpace($Right)) { return 0 }

    try {
        return ([version]$Left).CompareTo([version]$Right)
    }
    catch {
        return 0
    }
}

function Test-NexusRunning {
    try {
        $processes = @(Get-Process -Name 'NexusDebloater' -ErrorAction SilentlyContinue)
        return ($processes.Count -gt 0)
    }
    catch {
        return $false
    }
}

function Invoke-GitUpdate {
    $git = Get-Command git -ErrorAction SilentlyContinue
    if (-not $git) { return $null }
    if (-not (Test-Path -LiteralPath (Join-Path $Root '.git'))) { return $null }

    # Windows PowerShell 5.1 turns native stderr into a terminating error while
    # ErrorActionPreference is Stop. A blocked merge writes to stderr, so this
    # function judges every git call by $LASTEXITCODE and lets stderr be captured.
    $ErrorActionPreference = 'Continue'
    $env:GIT_TERMINAL_PROMPT = '0'

    try {
        $branch = (& git -C $Root rev-parse --abbrev-ref HEAD 2>$null)
        if ($LASTEXITCODE -ne 0) { return $null }
        $branch = ([string]$branch).Trim()
        if (-not $branch -or $branch -eq 'HEAD') {
            Write-Warn 'This checkout is detached. The launcher will build the source on disk.'
            return 'local'
        }

        # Never fetch from an origin that is not the Nexus repository. A swapped
        # remote is the one way an "update" could run someone else's code.
        $remoteUrl = ([string](& git -C $Root config --get remote.origin.url 2>$null)).Trim()
        $normalized = $remoteUrl.TrimEnd('/') -replace '\.git$', ''
        $expected = $ExpectedRemote.TrimEnd('/') -replace '\.git$', ''
        $normalized = $normalized -replace '^git@github\.com:', 'https://github.com/'
        if ($remoteUrl -and $normalized -ne $expected) {
            Write-Warn ('remote.origin.url points at ' + $remoteUrl + '.')
            Write-Warn 'Refusing to update from a remote that is not the Nexus repository.'
            return 'local'
        }

        # Untracked files (backups, notes, screenshots) must never block an
        # update. Only edits to tracked files can, and git itself refuses a
        # fast-forward it would have to overwrite, so the merge is the guard.
        $tracked = @(& git -C $Root status --porcelain --untracked-files=no 2>$null)

        & git -C $Root fetch --quiet --prune origin $branch 2>$null
        if ($LASTEXITCODE -ne 0) {
            Write-Warn 'git fetch failed (offline or no credentials). Building the local source.'
            return 'offline'
        }

        $before = ([string](& git -C $Root rev-parse HEAD 2>$null)).Trim()
        $stashed = $false

        # A fast-forward needs HEAD to be behind the remote. If this branch has
        # its own commits, no stash can make the update apply, so leave every
        # edit in place and build the local branch.
        & git -C $Root merge-base --is-ancestor HEAD ('origin/' + $branch) 2>$null
        if ($LASTEXITCODE -ne 0) {
            Write-Warn 'This branch has local commits that are not on GitHub, so it cannot fast-forward.'
            Write-Warn 'Building the local branch; your files are not touched.'
            return 'diverged'
        }

        # Update the branch that is checked out, and only by fast-forward. The
        # launcher never switches branches and never resets local work.
        $mergeOutput = @(& git -C $Root merge --ff-only --quiet ('origin/' + $branch) 2>&1)
        $mergeCode = $LASTEXITCODE

        # A fast-forward never overwrites tracked edits. With -SaveLocalEdits the
        # launcher puts those edits in a git stash first (a dated entry, never
        # deleted) and retries the fast-forward once.
        if ($mergeCode -ne 0 -and $tracked.Count -gt 0 -and $SaveLocalEdits) {
            $stashName = 'Nexus edits before update ' + (Get-Date -Format 'yyyy-MM-dd HH:mm')
            $stashOutput = @(& git -c 'user.name=Nexus Launcher' -c 'user.email=launcher@localhost' -C $Root stash push -m $stashName 2>&1)
            if ($LASTEXITCODE -eq 0) {
                Write-Ok ('Saved ' + $tracked.Count + ' edited file(s) in a git stash: "' + $stashName + '"')
                $tracked = @()
                $stashed = $true
                $mergeOutput = @(& git -C $Root merge --ff-only --quiet ('origin/' + $branch) 2>&1)
                $mergeCode = $LASTEXITCODE
            }
            else {
                $detail = ''
                if ($stashOutput.Count -gt 0) { $detail = ([string]$stashOutput[0]).Trim() }
                Write-Warn ('Could not save the local edits, so the update was skipped. ' + $detail)
            }
        }

        if ($mergeCode -ne 0) {
            if ($tracked.Count -gt 0) {
                Write-Warn ('The update was skipped: ' + $tracked.Count + ' tracked file(s) have local edits.')
                Write-Warn 'Nothing was overwritten, and Nexus will build the OLD source next.'
                if (-not $SaveLocalEdits) {
                    Write-Warn 'To keep those edits in a git stash and still update, run: Nexus.bat -SaveLocalEdits'
                }
                return 'dirty'
            }

            if ($stashed) {
                Write-Warn 'Your edits are safe in a git stash, but the update still did not apply.'
            }

            $detail = ''
            if ($mergeOutput.Count -gt 0) { $detail = ([string]$mergeOutput[0]).Trim() }
            if ($detail) { Write-Warn $detail }

            Write-Warn 'Git could not fast-forward this folder, so Nexus builds the source that is here.'
            Write-Warn 'A local commit, a colliding file or a lock can cause this; keep untracked files out of src\ and tools\.'
            return 'diverged'
        }

        $after = ([string](& git -C $Root rev-parse HEAD 2>$null)).Trim()
        if ($before -eq $after) {
            $script:SourceWhere = 'GitHub ' + $branch + ' @ ' + $after.Substring(0, [Math]::Min(7, $after.Length)) + ' (already current)'
            return 'current'
        }

        $script:SourceWhere = 'GitHub ' + $branch + ' @ ' + $after.Substring(0, [Math]::Min(7, $after.Length))
        return 'updated'
    }
    catch {
        Write-Warn ('git update skipped: ' + $_.Exception.Message)
        return 'offline'
    }
}

function Get-RemoteGitRevision([string]$Branch = $GitBranch) {
    $git = Get-Command git -ErrorAction SilentlyContinue
    if (-not $git) { return $null }

    $env:GIT_TERMINAL_PROMPT = '0'
    $refs = & git -c credential.interactive=never ls-remote https://github.com/musa22blue-debug/Debloater.git ('refs/heads/' + $Branch) 2>$null
    if ($LASTEXITCODE -ne 0) { return $null }

    $line = ([string](@($refs)[0])).Trim()
    $pattern = '^([0-9a-fA-F]{40})\s+refs/heads/' + [regex]::Escape($Branch) + '$'
    if ($line -match $pattern) {
        return (Get-ShortStamp $Matches[1])
    }

    return $null
}

function Get-RemoteStamp([string]$Branch = $GitBranch) {
    $url = 'https://api.github.com/repos/musa22blue-debug/Debloater/git/ref/heads/' + $Branch

    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    }
    catch {
    }

    try {
        $json = (Invoke-WebRequest -UseBasicParsing -Uri $url `
            -Headers @{ 'User-Agent' = 'NexusLauncher' } -TimeoutSec 25).Content
        if ($json -match '"sha"\s*:\s*"([0-9a-f]{40})"') { return $Matches[1] }
    }
    catch {
    }

    # The REST API is rate-limited per IP. A plain git read needs no checkout
    # and gives the same commit, so a ZIP install can still identify its source.
    return (Get-RemoteGitRevision $Branch)
}

# A renamed or deleted source file must not survive in a downloaded copy, or the
# next build fails with duplicate types. bin\ and obj\ are left alone.
function Remove-StaleSource([string]$SourceRoot, [string]$TargetRoot) {
    if (-not (Test-Path -LiteralPath $SourceRoot) -or -not (Test-Path -LiteralPath $TargetRoot)) { return }

    $extensions = @('.cs', '.xaml', '.csproj', '.manifest', '.resx')
    $keep = @{}

    Get-ChildItem -LiteralPath $SourceRoot -Recurse -File -Force | Where-Object {
        $extensions -contains $_.Extension
    } | ForEach-Object {
        $keep[$_.FullName.Substring($SourceRoot.Length).TrimStart('\', '/')] = $true
    }

    Get-ChildItem -LiteralPath $TargetRoot -Recurse -File -Force | Where-Object {
        $extensions -contains $_.Extension -and $_.FullName -notmatch '[\\/](bin|obj)[\\/]'
    } | ForEach-Object {
        $relative = $_.FullName.Substring($TargetRoot.Length).TrimStart('\', '/')
        if (-not $keep.ContainsKey($relative)) {
            Remove-Item -LiteralPath $_.FullName -Force -ErrorAction SilentlyContinue
        }
    }
}

# Merges every file from one tree into another without nesting folders on a
# second run, and without depending on robocopy.
function Copy-Tree([string]$From, [string]$To) {
    if (-not (Test-Path -LiteralPath $To)) { New-Item -ItemType Directory -Path $To -Force | Out-Null }

    $trim = $From.TrimEnd([IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar)
    Get-ChildItem -LiteralPath $trim -Recurse -Force | ForEach-Object {
        $relative = $_.FullName.Substring($trim.Length).TrimStart('\', '/')
        $destination = [IO.Path]::Combine($To, $relative)

        if ($_.PSIsContainer) {
            if (-not (Test-Path -LiteralPath $destination)) {
                New-Item -ItemType Directory -Path $destination -Force | Out-Null
            }
            return
        }

        $parent = Split-Path -Parent $destination
        if ($parent -and -not (Test-Path -LiteralPath $parent)) {
            New-Item -ItemType Directory -Path $parent -Force | Out-Null
        }

        Copy-Item -LiteralPath $_.FullName -Destination $destination -Force
    }
}

function Invoke-ZipUpdate {
    # A downloaded copy has no .git. Compare the commit it was unpacked from, so
    # a launcher-only fix is collected even when the app version did not change.
    $stampFile = Join-Path $Root '.nexus-source'

    # A plain folder with no source record could be a ZIP of any branch. The
    # only archive this launcher can fetch is main, so refuse to replace an
    # unknown tree rather than silently swapping ember-1.0 for main.
    if (-not (Test-Path -LiteralPath $stampFile)) {
        Write-Warn 'No .nexus-source record in this folder.'
        Write-Warn 'Refusing to replace it with the main archive; use a git clone or re-download the branch you want.'
        $script:SourceWhere = 'local source (unverified download)'
        return 'local'
    }

    $remoteStamp = Get-RemoteStamp
    $remoteShort = Get-ShortStamp $remoteStamp

    if ($remoteShort -and (Test-Path -LiteralPath $stampFile)) {
        $localStamp = Get-ShortStamp ([string](Get-Content -LiteralPath $stampFile -Raw))
        if ($localStamp -eq $remoteShort) {
            $script:SourceWhere = 'GitHub main @ ' + $remoteShort + ' (already current)'
            return 'current'
        }
    }

    # Do not compare semantic versions here: the version is deliberately pinned
    # at 1.0.0 while main moves. Without a commit stamp the archive is downloaded
    # and any old .nexus-source record is cleared, so it cannot claim an older
    # commit than the files it just unpacked.

    $stage = $null

    try {
        $stage = Join-Path ([IO.Path]::GetTempPath()) ('nexus-source-' + [Guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Path $stage -Force | Out-Null
        $zip = Join-Path $stage 'main.zip'

        try {
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        }
        catch {
        }

        Write-Info 'Downloading the latest source archive from GitHub...'
        Invoke-WebRequest -UseBasicParsing -Uri $RepoZip -OutFile $zip -TimeoutSec 120

        $expanded = Join-Path $stage 'expanded'
        Expand-Archive -LiteralPath $zip -DestinationPath $expanded -Force
        $inner = @(Get-ChildItem -LiteralPath $expanded -Directory)
        if ($inner.Count -eq 0) { throw 'The downloaded archive was empty.' }

        $source = $inner[0].FullName
        foreach ($folder in @('src', 'vendor', 'tools')) {
            $from = Join-Path $source $folder
            if (-not (Test-Path -LiteralPath $from)) { continue }

            $to = Join-Path $Root $folder
            if (-not (Test-Path -LiteralPath $to)) { New-Item -ItemType Directory -Path $to -Force | Out-Null }

            try {
                Copy-Tree $from $to
            }
            catch {
                if ($folder -eq 'tools') {
                    Write-Warn 'Could not refresh tools\ while it is running; the program source is updated.'
                }
                else {
                    throw
                }
            }
        }

        Remove-StaleSource ([IO.Path]::Combine($source, 'src')) ([IO.Path]::Combine($Root, 'src'))

        if ($remoteStamp) {
            Set-Content -LiteralPath $stampFile -Value $remoteStamp -Encoding ascii
        }
        else {
            Remove-Item -LiteralPath $stampFile -Force -ErrorAction SilentlyContinue
        }

        if ($remoteShort) {
            $script:SourceWhere = 'GitHub main @ ' + $remoteShort + ' (downloaded)'
        }
        else {
            $script:SourceWhere = 'GitHub main (downloaded, stamp unavailable)'
        }
        return 'updated'
    }
    catch {
        Write-Warn ('GitHub download failed: ' + $_.Exception.Message)
        return 'offline'
    }
    finally {
        if ($stage) { Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue }
    }
}

# --------------------------------------------------------------------- main --

$script:SourceWhere = 'local source'

try {
    Show-Header

    if ($Help) {
        Write-Host ''
        Write-Host '  Run-Nexus.cmd              update this branch, build, verify, start'
        Write-Host '  Run-Nexus.cmd -Status      show installed, source and GitHub update stamps'
        Write-Host '  Run-Nexus.cmd -NoUpdate    build the source already on disk'
        Write-Host '  Run-Nexus.cmd -NoBuild     verify and start the existing executable'
        Write-Host '  Run-Nexus.cmd -NoLaunch    build and verify, but do not start Nexus'
        Write-Host '  Run-Nexus.cmd -Offline     same as -NoUpdate'
        Write-Host '  Run-Nexus.cmd -SaveLocalEdits  keep local edits in a git stash, then update'
        Write-Host ''
        exit $script:ExitOk
    }

    if (-not (Test-Path -LiteralPath $ProjectPath)) {
        Write-Fail 'src\NexusDebloater\NexusDebloater.csproj was not found next to this launcher.'
        Write-Plain '        Run Run-Nexus.cmd from the repository root.' 'Gray'
        exit $script:ExitError
    }

    if ($Status) {
        $installedVersion = Get-BuildVersion
        $installedStamp = Get-BuildStamp
        $installedWhere = 'no build in bin\Release'
        $installedDisplay = 'no build yet'
        if ($installedVersion) {
            $installedDisplay = Format-BuildLabel $installedVersion $installedStamp
            $installedWhere = Get-BuildAge
        }

        $sourceVersion = Get-SourceVersion
        $sourceStamp = Get-SourceStamp
        $sourceLabel = Format-BuildLabel $sourceVersion $sourceStamp
        $statusBranch = ''
        if (Test-Path -LiteralPath (Join-Path $Root '.git')) {
            try {
                $statusBranch = ([string](& git -C $Root rev-parse --abbrev-ref HEAD 2>$null)).Trim()
            }
            catch {
            }
        }

        $sourceWhere = 'source on disk'
        if ($statusBranch) { $sourceWhere = 'git branch ' + $statusBranch }
        elseif (Test-Path -LiteralPath (Join-Path $Root '.git')) { $sourceWhere = 'git checkout' }
        elseif (Test-Path -LiteralPath (Join-Path $Root '.nexus-source')) { $sourceWhere = 'downloaded source' }

        $remoteBranch = if ($statusBranch) { $statusBranch } else { $GitBranch }
        $remote = Get-ShortStamp (Get-RemoteStamp $remoteBranch)

        Write-Host ''
        Write-Host '  BUILD STATUS' -ForegroundColor Cyan
        Write-Host ('   Installed  ' + $installedDisplay) -ForegroundColor White
        Write-Host ('              ' + $installedWhere) -ForegroundColor DarkGray
        if ($installedVersion) { Write-Host ('              ' + $ExePath) -ForegroundColor DarkGray }
        Write-Host ('   Source     ' + $sourceLabel + '   (' + $sourceWhere + ')') -ForegroundColor Gray
        if ($remote) {
            Write-Host ('   GitHub     Update: ' + $remote + '   (' + $remoteBranch + ')') -ForegroundColor Gray
        }
        else {
            Write-Host '   GitHub     could not be read (offline or rate-limited)' -ForegroundColor DarkGray
        }
        Write-Host ''

        if (-not $installedVersion) {
            Write-Plain '   No installed build yet. Run Run-Nexus.cmd to create one.' 'Yellow'
        }
        elseif ($sourceVersion -and $installedVersion -and
            (Compare-AppVersion $sourceVersion $installedVersion) -eq 0 -and
            $sourceStamp -and $installedStamp -and $sourceStamp -eq $installedStamp) {
            Write-Plain ('   Installed build matches the source on disk (Update: ' + $sourceStamp + ').') 'Green'
        }
        elseif (($sourceVersion -and $installedVersion -and
            (Compare-AppVersion $sourceVersion $installedVersion) -ne 0) -or
            ($sourceStamp -and $installedStamp -and $sourceStamp -ne $installedStamp)) {
            Write-Plain ('   Installed build is stale: source is ' + $sourceLabel + '. Run Run-Nexus.cmd to rebuild.') 'Yellow'
        }
        elseif ($sourceStamp -and -not $installedStamp) {
            Write-Plain '   Installed build has no update stamp. Run Run-Nexus.cmd to rebuild it.' 'Yellow'
        }
        elseif (-not $sourceStamp) {
            Write-Plain '   Source has no update stamp (no git checkout and no .nexus-source record).' 'Yellow'
        }
        else {
            Write-Plain '   Build stamps match the source.' 'Green'
        }

        if ($sourceStamp -match '-dirty$') {
            Write-Plain '   Local tracked edits are included in this build (dirty update stamp).' 'Yellow'
        }

        $installedCleanStamp = $installedStamp -replace '-dirty$', ''
        if ($remote -and $installedCleanStamp -and $remote -ne $installedCleanStamp) {
            Write-Plain ('   GitHub ' + $remoteBranch + ' is newer (Update: ' + $remote + '); the launcher will fetch it fast-forward only.') 'Yellow'
        }
        Write-Host ''
        exit $script:ExitOk
    }

    if (Test-NexusRunning) {
        Write-Fail 'Nexus is already open.'
        Write-Plain '        Close the Nexus window, then run this again so the build can replace the files.' 'Gray'
        exit $script:ExitRunning
    }

    $oldVersion = Get-BuildVersion
    $oldStamp = Get-BuildStamp
    $oldWhere = Get-BuildAge
    $sourceBefore = Get-SourceVersion

    if ($null -eq $oldVersion) {
        Write-Plain '  No previous Release build found - this run creates the first one.' 'DarkGray'
    }

    $total = 3
    $number = 1

    # ---- 1. update ---------------------------------------------------------
    if ($NoUpdate) {
        Write-Step $number $total 'Skipping the GitHub update (-NoUpdate).'
    }
    elseif ($Offline) {
        Write-Step $number $total 'Skipping the GitHub update (-Offline).'
    }
    else {
        Write-Step $number $total 'Checking GitHub for the newest source...'

        $result = Invoke-GitUpdate
        if ($null -eq $result) { $result = Invoke-ZipUpdate }

        switch ($result) {
            'updated'  {
                $newLabel = Format-BuildLabel (Get-SourceVersion) (Get-SourceStamp)
                if ($oldVersion) {
                    Write-Ok ('Source updated: ' + (Format-BuildLabel $oldVersion $oldStamp) + ' -> ' + $newLabel + '  (' + $script:SourceWhere + ')')
                }
                else {
                    Write-Ok ('Source ready: ' + $newLabel + '  (' + $script:SourceWhere + ')')
                }
            }
            'current'  { Write-Ok ('Source already current: ' + (Format-BuildLabel (Get-SourceVersion) (Get-SourceStamp)) + '  (' + $script:SourceWhere + ')') }
            'dirty'    { Write-Info ('Building your working copy: ' + (Format-BuildLabel (Get-SourceVersion) (Get-SourceStamp))) }
            'diverged' { Write-Info ('Building your local branch: ' + (Format-BuildLabel (Get-SourceVersion) (Get-SourceStamp))) }
            'offline'  { Write-Info ('Building the source already on disk: ' + (Format-BuildLabel (Get-SourceVersion) (Get-SourceStamp))) }
            default    { Write-Info ('Building the source already on disk: ' + (Format-BuildLabel (Get-SourceVersion) (Get-SourceStamp))) }
        }
    }

    $number++

    # ---- 2. banner ---------------------------------------------------------
    $newVersion = Get-SourceVersion
    if ($null -eq $newVersion) { $newVersion = '0.0.0' }
    $newStamp = Get-SourceStamp
    $newDisplay = Format-BuildLabel $newVersion $newStamp

    Show-VersionBanner $oldVersion $oldStamp $oldWhere $newVersion $newStamp $script:SourceWhere

    if ($sourceBefore -and $newVersion -and (Compare-AppVersion $sourceBefore $newVersion) -eq 0 -and
        $oldVersion -and (Compare-AppVersion $oldVersion $newVersion) -eq 0) {
        if ($oldStamp -and $newStamp -and $oldStamp -ne $newStamp) {
            Write-Plain ('  Update stamp moved: ' + $oldStamp + ' -> ' + $newStamp + '.') 'DarkGray'
            if (-not $NoBuild) { Write-Plain '  The build below refreshes the executable.' 'DarkGray' }
        }
        elseif ($oldStamp -and $newStamp) {
            Write-Plain ('  Version and update stamp are already current (' + $newStamp + ').') 'DarkGray'
            if (-not $NoBuild) { Write-Plain '  The build below refreshes the executable.' 'DarkGray' }
        }
        else {
            Write-Plain '  Same version; the update stamp above identifies which source this build contains.' 'DarkGray'
        }
    }

    # ---- 3. build ----------------------------------------------------------
    if ($NoBuild) {
        Write-Step $number $total 'Skipping the build (-NoBuild).'
    }
    else {
        Write-Step $number $total ('Building ' + $newDisplay + ' in Release...')

        $dotnet = Get-Command dotnet -ErrorAction SilentlyContinue
        if (-not $dotnet) {
            Write-Fail 'dotnet was not found. Nexus needs the .NET 8 SDK to build.'
            Write-Plain '        Install it from https://dotnet.microsoft.com/download/dotnet/8.0 and run this again.' 'Gray'
            exit $script:ExitNoSdk
        }

        $env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
        $env:DOTNET_NOLOGO = '1'

        $buildArgs = @($ProjectPath, '-c', 'Release', '--nologo', '-v', 'minimal')
        if ($newStamp) {
            $buildArgs += ('-p:SourceRevisionId=' + $newStamp)
            $buildArgs += ('-p:NexusBuildStamp=' + $newStamp)
        }

        Push-Location -LiteralPath $Root
        try {
            & dotnet build @buildArgs
            $buildCode = $LASTEXITCODE
        }
        finally {
            Pop-Location
        }

        if ($buildCode -ne 0) {
            Write-Fail ('The build failed with exit code ' + $buildCode + '. Nexus was NOT started.')
            Write-Plain '        Nothing old was launched. Fix the errors above and run this again.' 'Gray'
            exit $script:ExitError
        }

        Write-Ok 'Build succeeded.'
    }

    $number++

    # ---- 3. verify + launch ------------------------------------------------
    if (-not (Test-Path -LiteralPath $ExePath)) {
        if ($NoBuild) {
            Write-Fail 'No build was produced (-NoBuild) and bin\Release has no executable.'
        }
        else {
            Write-Fail 'The build finished but NexusDebloater.exe is missing from bin\Release.'
        }
        exit $script:ExitError
    }

    $builtVersion = Get-BuildVersion
    if ($null -eq $builtVersion) {
        Write-Fail 'The executable has no readable version stamp. Delete bin\ and obj\, then run this again.'
        exit $script:ExitError
    }

    if ($newVersion -and (Compare-AppVersion $builtVersion $newVersion) -ne 0) {
        Write-Fail ('The executable reports v' + $builtVersion + ' but the source says v' + $newVersion + '.')
        if ($NoBuild) {
            Write-Plain '        -NoBuild was used, so the existing executable was not rebuilt.' 'Gray'
            Write-Plain '        Run Run-Nexus.cmd without -NoBuild to produce the current source.' 'Gray'
        }
        else {
            Write-Plain '        Windows kept an older binary. Close every Nexus window, delete' 'Gray'
            Write-Plain ('        ' + $BinPath + ' and obj, then run this again.') 'Gray'
        }
        exit $script:ExitError
    }

    $builtStamp = Get-BuildStamp
    if ($newStamp -and $builtStamp -and $builtStamp -ne $newStamp) {
        Write-Fail ('The executable reports Update: ' + $builtStamp + ' but the source is Update: ' + $newStamp + '.')
        if ($NoBuild) {
            Write-Plain '        -NoBuild was used, so the existing executable was not rebuilt.' 'Gray'
            Write-Plain '        Run Run-Nexus.cmd without -NoBuild to produce the current source.' 'Gray'
        }
        else {
            Write-Plain '        Windows kept an older binary. Close every Nexus window, delete' 'Gray'
            Write-Plain ('        ' + $BinPath + ' and obj, then run this again.') 'Gray'
        }
        exit $script:ExitError
    }
    if ($newStamp -and -not $builtStamp) {
        Write-Warn 'The executable has no readable update stamp; the version is correct, so Nexus will still start.'
    }

    $builtDisplay = Format-BuildLabel $builtVersion $builtStamp
    Write-Step $number $total ('Verified executable: ' + $builtDisplay)

    try {
        $hash = (Get-FileHash -LiteralPath $ExePath -Algorithm SHA256).Hash
        Write-Info ('SHA256 ' + $hash)
    }
    catch {
    }

    if ($NoLaunch) {
        Write-Ok ('Ready: ' + $ExePath)
        exit $script:ExitOk
    }

    Write-Host ''
    Write-Host '  RUNNING  ' -NoNewline -ForegroundColor DarkGray
    Write-Host $builtDisplay -NoNewline -ForegroundColor Green
    Write-Host ('   ' + $ExePath) -ForegroundColor DarkGray

    $started = Start-Process -FilePath $ExePath -WorkingDirectory (Split-Path -Parent $ExePath) -PassThru
    Write-Info ('Process started (PID ' + $started.Id + ').')
    Write-Host ''

    Start-Sleep -Milliseconds 1400
    exit $script:ExitOk
}
catch {
    Write-Fail ('Launcher error: ' + $_.Exception.Message)
    Write-Plain ('        ' + $_.InvocationInfo.PositionMessage) 'DarkGray'
    exit $script:ExitError
}
