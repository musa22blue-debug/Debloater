# ===========================================================================
#  NEXUS LAUNCHER
#
#  What this does, in order:
#    1. reads the version of the build that is currently sitting in bin\
#    2. pulls the newest source from GitHub (git when possible, zip otherwise)
#    3. prints the version you had in red, an arrow, and the version you are
#       about to run in green
#    4. rebuilds, then verifies the fresh executable really reports the new
#       version before launching anything
#
#  A failed build never falls through to an old executable.
#
#  Switches: -NoUpdate  -NoBuild  -NoLaunch  -Offline
# ===========================================================================

[CmdletBinding()]
param(
    [switch]$NoUpdate,
    [switch]$NoBuild,
    [switch]$NoLaunch,
    [switch]$Offline
)

$ErrorActionPreference = 'Stop'

$Root        = Split-Path -Parent $PSScriptRoot
$ProjectPath = [IO.Path]::Combine($Root, 'src', 'NexusDebloater', 'NexusDebloater.csproj')
$ExePath     = [IO.Path]::Combine($Root, 'src', 'NexusDebloater', 'bin', 'Release', 'net8.0-windows', 'NexusDebloater.exe')
$BinPath     = [IO.Path]::Combine($Root, 'src', 'NexusDebloater', 'bin')
$RepoZip     = 'https://codeload.github.com/musa22blue-debug/Debloater/zip/refs/heads/main'
$GitBranch   = 'main'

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

function Show-VersionBanner([string]$OldVersion, [string]$OldWhere, [string]$NewVersion, [string]$NewWhere) {
    $oldDisplay = 'no build yet'
    if ($OldVersion) { $oldDisplay = 'v' + $OldVersion }
    $newDisplay = 'v' + $NewVersion

    Write-Host ''
    Write-Host '  +--------------------------------------------------------------+' -ForegroundColor DarkGray
    Write-Host '   OLD   ' -NoNewline -ForegroundColor DarkGray
    Write-Host ($oldDisplay.PadRight(18)) -NoNewline -ForegroundColor Red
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

    $env:GIT_TERMINAL_PROMPT = '0'

    try {
        $branch = (& git -C $Root rev-parse --abbrev-ref HEAD 2>$null)
        if ($LASTEXITCODE -ne 0) { return $null }
        $branch = ([string]$branch).Trim()

        # Untracked files (backups, notes, screenshots) must never block an
        # update. Only edits to tracked files can, and git itself refuses a
        # fast-forward it would have to overwrite, so the merge is the guard.
        $tracked = @(& git -C $Root status --porcelain --untracked-files=no 2>$null)
        if ($tracked.Count -gt 0) {
            Write-Warn 'Tracked files have local edits. Trying the fast-forward anyway;'
            Write-Warn 'git refuses rather than overwrite them.'
        }

        & git -C $Root fetch --quiet origin $GitBranch 2>$null
        if ($LASTEXITCODE -ne 0) {
            Write-Warn 'git fetch failed (offline or no credentials). Building the local source.'
            return 'offline'
        }

        $before = ([string](& git -C $Root rev-parse HEAD 2>$null)).Trim()

        if ($branch -ne $GitBranch) {
            & git -C $Root switch --quiet $GitBranch 2>$null
            if ($LASTEXITCODE -ne 0) { & git -C $Root checkout --quiet $GitBranch 2>$null }
            if ($LASTEXITCODE -ne 0) {
                Write-Warn ('Could not switch from ' + $branch + ' to ' + $GitBranch + '. Building what is here.')
                return 'local'
            }
        }

        $mergeOutput = @(& git -C $Root merge --ff-only --quiet ('origin/' + $GitBranch) 2>&1)
        if ($LASTEXITCODE -ne 0) {
            if ($tracked.Count -gt 0) {
                Write-Warn 'Your local edits block the update. Commit or stash them, then run this again.'
                return 'dirty'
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
            $script:SourceWhere = 'GitHub ' + $GitBranch + ' @ ' + $after.Substring(0, [Math]::Min(7, $after.Length)) + ' (already current)'
            return 'current'
        }

        $script:SourceWhere = 'GitHub ' + $GitBranch + ' @ ' + $after.Substring(0, [Math]::Min(7, $after.Length))
        return 'updated'
    }
    catch {
        Write-Warn ('git update skipped: ' + $_.Exception.Message)
        return 'offline'
    }
}

function Get-RemoteVersion {
    $raw = 'https://raw.githubusercontent.com/musa22blue-debug/Debloater/main/src/NexusDebloater/NexusDebloater.csproj'

    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    }
    catch {
    }

    try {
        $text = (Invoke-WebRequest -UseBasicParsing -Uri $raw -TimeoutSec 25).Content
        if ($text -match '<Version>\s*([0-9]+\.[0-9]+\.[0-9]+)') { return $Matches[1] }
    }
    catch {
    }

    return $null
}

function Get-RemoteStamp {
    $url = 'https://api.github.com/repos/musa22blue-debug/Debloater/git/ref/heads/main'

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

    return $null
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
    $remoteStamp = Get-RemoteStamp

    if ($remoteStamp -and (Test-Path -LiteralPath $stampFile)) {
        $localStamp = ([string](Get-Content -LiteralPath $stampFile -Raw)).Trim()
        if ($localStamp -eq $remoteStamp) {
            $short = $remoteStamp.Substring(0, [Math]::Min(7, $remoteStamp.Length))
            $script:SourceWhere = 'GitHub main @ ' + $short + ' (already current)'
            return 'current'
        }
    }

    # Commit API unavailable? Fall back to the published version.
    if (-not $remoteStamp) {
        $remote = Get-RemoteVersion
        $localVersion = Get-SourceVersion
        if ($remote -and $localVersion -and (Compare-AppVersion $remote $localVersion) -le 0) {
            $script:SourceWhere = 'GitHub main (already current)'
            return 'current'
        }
    }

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

        $script:SourceWhere = 'GitHub main (downloaded archive)'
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

    if (-not (Test-Path -LiteralPath $ProjectPath)) {
        Write-Fail 'src\NexusDebloater\NexusDebloater.csproj was not found next to this launcher.'
        Write-Plain '        Run Run-Nexus.cmd from the repository root.' 'Gray'
        exit $script:ExitError
    }

    if (Test-NexusRunning) {
        Write-Fail 'Nexus is already open.'
        Write-Plain '        Close the Nexus window, then run this again so the build can replace the files.' 'Gray'
        exit $script:ExitRunning
    }

    $oldVersion = Get-BuildVersion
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
                if ($oldVersion) {
                    Write-Ok ('Source updated: v' + $oldVersion + ' -> v' + (Get-SourceVersion) + '  (' + $script:SourceWhere + ')')
                }
                else {
                    Write-Ok ('Source ready: v' + (Get-SourceVersion) + '  (' + $script:SourceWhere + ')')
                }
            }
            'current'  { Write-Ok ('Source already current: v' + (Get-SourceVersion) + '  (' + $script:SourceWhere + ')') }
            'dirty'    { Write-Info ('Building your working copy: v' + (Get-SourceVersion)) }
            'diverged' { Write-Info ('Building your local branch: v' + (Get-SourceVersion)) }
            'offline'  { Write-Info ('Building the source already on disk: v' + (Get-SourceVersion)) }
            default    { Write-Info ('Building the source already on disk: v' + (Get-SourceVersion)) }
        }
    }

    $number++

    # ---- 2. banner ---------------------------------------------------------
    $newVersion = Get-SourceVersion
    if ($null -eq $newVersion) { $newVersion = '0.0.0' }

    Show-VersionBanner $oldVersion $oldWhere $newVersion $script:SourceWhere

    if ($sourceBefore -and $newVersion -and (Compare-AppVersion $sourceBefore $newVersion) -eq 0 -and
        $oldVersion -and (Compare-AppVersion $oldVersion $newVersion) -eq 0) {
        Write-Plain '  Same version on disk and in the source; the build below refreshes the executable.' 'DarkGray'
    }

    # ---- 3. build ----------------------------------------------------------
    if ($NoBuild) {
        Write-Step $number $total 'Skipping the build (-NoBuild).'
    }
    else {
        Write-Step $number $total ('Building v' + $newVersion + ' in Release...')

        $dotnet = Get-Command dotnet -ErrorAction SilentlyContinue
        if (-not $dotnet) {
            Write-Fail 'dotnet was not found. Nexus needs the .NET 8 SDK to build.'
            Write-Plain '        Install it from https://dotnet.microsoft.com/download/dotnet/8.0 and run this again.' 'Gray'
            exit $script:ExitNoSdk
        }

        $env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
        $env:DOTNET_NOLOGO = '1'

        Push-Location -LiteralPath $Root
        try {
            & dotnet build $ProjectPath -c Release --nologo -v minimal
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
        Write-Fail ('The new executable reports v' + $builtVersion + ' but the source says v' + $newVersion + '.')
        Write-Plain '        Windows kept an older binary. Close every Nexus window, delete' 'Gray'
        Write-Plain ('        ' + $BinPath + ' and obj, then run this again.') 'Gray'
        exit $script:ExitError
    }

    Write-Step $number $total ('Verified executable: v' + $builtVersion)

    if ($NoLaunch) {
        Write-Ok ('Ready: ' + $ExePath)
        exit $script:ExitOk
    }

    Write-Host ''
    Write-Host '  RUNNING  ' -NoNewline -ForegroundColor DarkGray
    Write-Host ('v' + $builtVersion) -NoNewline -ForegroundColor Green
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
