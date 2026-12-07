# ===========================================================================
#  NEXUS DISK CHECK - where every copy is, how big it is, what is a duplicate
#
#  Read-only. It prints folders, sizes, git branches, duplicate checkouts and
#  stray Nexus/Debloater zip files. It never deletes, moves, builds or downloads.
#
#  Usage:
#    powershell -ExecutionPolicy Bypass -File tools\Find-NexusCopies.ps1
#    powershell -ExecutionPolicy Bypass -File tools\Find-NexusCopies.ps1 -Detailed
#    powershell -ExecutionPolicy Bypass -File tools\Find-NexusCopies.ps1 -Root D:\ -MaxDepth 3
#
#  Or, without a clone:
#    irm https://raw.githubusercontent.com/musa22blue-debug/Debloater/ember-1.0/tools/Find-NexusCopies.ps1 | iex
# ===========================================================================

[CmdletBinding()]
param(
    [string[]]$Root,
    [ValidateRange(1, 8)][int]$MaxDepth = 4,
    [switch]$Detailed
)

$ErrorActionPreference = 'Continue'

function Format-Size {
    param([double]$Bytes)

    if ($Bytes -ge 1GB) { return ('{0:N2} GB' -f ($Bytes / 1GB)) }
    if ($Bytes -ge 1MB) { return ('{0:N1} MB' -f ($Bytes / 1MB)) }
    if ($Bytes -ge 1KB) { return ('{0:N0} KB' -f ($Bytes / 1KB)) }
    return ('{0:N0} B' -f $Bytes)
}

function Get-FolderSize {
    param([string]$LiteralPath)

    if (Test-Path -LiteralPath $LiteralPath -PathType Leaf) {
        return [double](Get-Item -LiteralPath $LiteralPath -Force -ErrorAction SilentlyContinue).Length
    }

    $files = @(Get-ChildItem -LiteralPath $LiteralPath -Recurse -File -Force -ErrorAction SilentlyContinue)
    if ($files.Count -eq 0) { return [double]0 }

    $sum = ($files | Measure-Object -Property Length -Sum).Sum
    if ($null -eq $sum) { return [double]0 }
    return [double]$sum
}

# https://github.com/org/repo, git@github.com:org/repo and ssh://git@... are
# the same checkout; compare them without the transport.
function Get-OriginKey {
    param([string]$Remote)

    if (-not $Remote) { return '' }
    $key = $Remote.Trim().ToLowerInvariant()
    $key = $key -replace '^git@([^:]+):', '$1/'
    $key = $key -replace '^(https?|ssh)://', ''
    $key = $key -replace '^[^@/]+@', ''
    $key = $key -replace '\.git$', ''
    return $key
}

function Get-GitValue {
    param([string]$Repo, [string[]]$Arguments)

    if (-not (Get-Command git -ErrorAction SilentlyContinue)) { return '' }

    $value = & git -C $Repo @Arguments 2>$null
    if ($LASTEXITCODE -ne 0 -or $null -eq $value) { return '' }
    return ([string]$value).Trim()
}

# ------------------------------------------------------------------- roots --

$roots = @()
if ($Root -and $Root.Count -gt 0) {
    $roots = @($Root)
}
elseif ($env:USERPROFILE) {
    $roots = @($env:USERPROFILE)
}
elseif ($env:HOME) {
    $roots = @($env:HOME)
}

if ($roots.Count -eq 0) {
    Write-Host 'Could not work out your home folder. Pass one explicitly, for example:' -ForegroundColor Red
    Write-Host '  powershell -ExecutionPolicy Bypass -File tools\Find-NexusCopies.ps1 -Root C:\Users\you' -ForegroundColor Gray
    exit 1
}

Write-Host ''
Write-Host '  +--------------------------------------------------------------+' -ForegroundColor DarkGray
Write-Host '  |  N E X U S   -   disk check                                   |' -ForegroundColor White
Write-Host '  |  read-only: nothing is deleted, moved or built               |' -ForegroundColor DarkGray
Write-Host '  +--------------------------------------------------------------+' -ForegroundColor DarkGray

# ------------------------------------------------------------------- scan --

# Walk one level at a time so huge machine-only folders are never entered:
# descending into AppData or a package cache would make this take minutes.
$skipNames = @('AppData', 'node_modules', '.git', '$Recycle.Bin', 'Windows', 'ProgramData',
    'Microsoft', 'Packages', 'Temp', '.nuget', '.dotnet', 'bin', 'obj')
$names = New-Object System.Collections.Generic.List[string]

function Find-NexusUnder {
    param([string]$Start, [int]$Depth, [string[]]$Skip, [System.Collections.Generic.List[string]]$Into)

    $queue = New-Object System.Collections.Generic.Queue[object]
    $queue.Enqueue([pscustomobject]@{ Path = $Start; Depth = 0 })

    while ($queue.Count -gt 0) {
        $current = $queue.Dequeue()
        if ($current.Depth -ge $Depth) { continue }

        $children = @(Get-ChildItem -LiteralPath $current.Path -Directory -Force -ErrorAction SilentlyContinue |
            Where-Object { -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) })

        foreach ($child in $children) {
            if ($child.Name -match '^(Nexus$|Nexus-|Debloater$)') {
                if (-not $Into.Contains($child.FullName)) {
                    $Into.Add($child.FullName) | Out-Null
                }
            }

            if ($Skip -contains $child.Name) { continue }
            $queue.Enqueue([pscustomobject]@{ Path = $child.FullName; Depth = ($current.Depth + 1) })
        }
    }
}

foreach ($rootPath in $roots) {
    if (-not (Test-Path -LiteralPath $rootPath)) {
        Write-Host ('  skipping missing folder: ' + $rootPath) -ForegroundColor DarkGray
        continue
    }

    $resolved = (Resolve-Path -LiteralPath $rootPath).Path
    Write-Host ('  scanning ' + $resolved + ' (depth ' + $MaxDepth + ') ...') -ForegroundColor DarkGray
    Find-NexusUnder -Start $resolved -Depth $MaxDepth -Skip $skipNames -Into $names
}

# A clone made from C:\ or D:\ is outside the profile. Check the top of each
# fixed drive as well, so "nothing found" really means nothing found.
if (-not $Root -and $env:OS -eq 'Windows_NT') {
    $driveSkip = @($skipNames + @('Users', 'Program Files', 'Program Files (x86)'))

    # Fixed disks only: a disconnected mapped drive must not stall the scan.
    foreach ($drive in @([IO.DriveInfo]::GetDrives())) {
        if ($drive.DriveType -ne [IO.DriveType]::Fixed) { continue }

        $driveRoot = $drive.RootDirectory.FullName
        Write-Host ('  checking ' + $driveRoot + ' ...') -ForegroundColor DarkGray
        Find-NexusUnder -Start $driveRoot -Depth 2 -Skip $driveSkip -Into $names
    }

    # Windows is pruned from the drive walk; check the system32 start the README
    # warns about explicitly, or a clone made there would never be listed.
    if ($env:SystemRoot) {
        $system32 = [IO.Path]::Combine($env:SystemRoot, 'System32')
        if (Test-Path -LiteralPath $system32) {
            Write-Host ('  checking ' + $system32 + ' ...') -ForegroundColor DarkGray
            Find-NexusUnder -Start $system32 -Depth 2 -Skip $skipNames -Into $names
        }
    }
}

# ------------------------------------------------------------------ report --

$copies = @()

foreach ($path in $names) {
    $hasAgents = Test-Path -LiteralPath ([IO.Path]::Combine($path, 'AGENTS.md'))
    $hasBrief = Test-Path -LiteralPath ([IO.Path]::Combine($path, 'docs', 'DESIGN-BRIEF.md'))
    $hasProject = Test-Path -LiteralPath ([IO.Path]::Combine($path, 'src', 'NexusDebloater', 'NexusDebloater.csproj'))
    $hasRunner = Test-Path -LiteralPath ([IO.Path]::Combine($path, 'Run-Nexus.cmd'))
    $hasGit = Test-Path -LiteralPath ([IO.Path]::Combine($path, '.git'))
    $hasSourceRecord = Test-Path -LiteralPath ([IO.Path]::Combine($path, '.nexus-source'))

    # Order matters: a downloaded install has both .nexus-source and src\, so
    # the record has to win or the installer copy is misread as a source copy.
    $kind = 'folder'
    if ($hasAgents -and $hasBrief) { $kind = 'handoff clone' }
    elseif ($hasSourceRecord) { $kind = 'downloaded install' }
    elseif ($hasProject) { $kind = 'source copy' }
    elseif ($hasRunner) { $kind = 'installer copy' }

    $branch = ''
    $remote = ''
    if ($hasGit) {
        $branch = Get-GitValue -Repo $path -Arguments @('rev-parse', '--abbrev-ref', 'HEAD')
        $remote = Get-GitValue -Repo $path -Arguments @('config', '--get', 'remote.origin.url')
    }

    $stamp = ''
    if ($hasSourceRecord) {
        $stampFile = [IO.Path]::Combine($path, '.nexus-source')
        if (Test-Path -LiteralPath $stampFile) {
            $rawStamp = Get-Content -LiteralPath $stampFile -Raw -ErrorAction SilentlyContinue
            if ($rawStamp) { $stamp = ([string]$rawStamp).Trim() }
        }
    }

    $modified = [datetime]::MinValue
    $item = Get-Item -LiteralPath $path -ErrorAction SilentlyContinue
    if ($null -ne $item) { $modified = $item.LastWriteTime }

    $copies += [pscustomobject]@{
        Path = $path
        Kind = $kind
        Branch = $branch
        Remote = $remote
        Origin = (Get-OriginKey $remote)
        Stamp = $stamp
        HasGit = $hasGit
        Size = [double](Get-FolderSize $path)
        Modified = $modified
    }
}

$copies = @($copies | Sort-Object -Property Size -Descending)

Write-Host ''
Write-Host ('NEXUS FOLDERS  (' + $copies.Count + ' found)') -ForegroundColor Cyan
Write-Host ''

if ($copies.Count -eq 0) {
    Write-Host '  Nothing named Nexus, Nexus-* or Debloater was found.' -ForegroundColor Yellow
    Write-Host ''
    Write-Host ('  The clone may be on another drive or deeper than ' + $MaxDepth + ' folders:') -ForegroundColor Gray
    Write-Host '    -Root D:\ -MaxDepth 5' -ForegroundColor Gray
    Write-Host '    -Root C:\Users\you\Projects -MaxDepth 6' -ForegroundColor Gray
    Write-Host '  If you never ran the git clone, Nexus-Ember does not exist yet; only' -ForegroundColor Gray
    Write-Host '  %USERPROFILE%\Nexus from the one-line installer would be there.' -ForegroundColor Gray
}

foreach ($copy in $copies) {
    $sizeText = ('{0,10}' -f (Format-Size $copy.Size))
    $kindText = $copy.Kind.PadRight(18)
    $branchText = 'no git'
    if ($copy.Branch) { $branchText = $copy.Branch }
    $modifiedText = ''
    if ($copy.Modified -ne [datetime]::MinValue) { $modifiedText = $copy.Modified.ToString('yyyy-MM-dd HH:mm') }

    Write-Host ('  ' + $sizeText + '  ' + $kindText + '  ' + $branchText.PadRight(14) + '  ' + $modifiedText) -ForegroundColor White
    Write-Host ('            ' + $copy.Path) -ForegroundColor Gray

    if ($env:SystemRoot -and $copy.Path.StartsWith($env:SystemRoot, [StringComparison]::OrdinalIgnoreCase)) {
        Write-Host '              inside Windows - move this folder to your profile before building.' -ForegroundColor Yellow
    }

    if ($Detailed) {
        $detailPaths = @(
            [IO.Path]::Combine($copy.Path, '.git'),
            [IO.Path]::Combine($copy.Path, 'src', 'NexusDebloater', 'bin'),
            [IO.Path]::Combine($copy.Path, 'src', 'NexusDebloater', 'obj'),
            [IO.Path]::Combine($copy.Path, 'screenshots'),
            [IO.Path]::Combine($copy.Path, 'vendor'),
            [IO.Path]::Combine($copy.Path, 'src')
        )

        foreach ($detailPath in $detailPaths) {
            if (-not (Test-Path -LiteralPath $detailPath)) { continue }
            $label = $detailPath.Substring($copy.Path.Length).TrimStart(
                [IO.Path]::DirectorySeparatorChar, [IO.Path]::AltDirectorySeparatorChar)
            if ($detailPath -eq [IO.Path]::Combine($copy.Path, 'src')) { $label += ' (with bin/obj)' }
            Write-Host ('              ' + $label.PadRight(24) + (Format-Size (Get-FolderSize $detailPath))) -ForegroundColor DarkGray
        }
    }
}

if ($copies.Count -gt 0) {
    # A copy inside another copy is already part of the parent's size.
    $topLevel = @()
    foreach ($copy in $copies) {
        $isNested = $false
        foreach ($other in $copies) {
            if ($other.Path -eq $copy.Path) { continue }
            $prefix = $other.Path + [IO.Path]::DirectorySeparatorChar
            if ($copy.Path.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) {
                $isNested = $true
                break
            }
        }
        if (-not $isNested) { $topLevel += $copy }
    }

    $total = ($topLevel | Measure-Object -Property Size -Sum).Sum
    Write-Host ''
    Write-Host ('  TOTAL  ' + (Format-Size ([double]$total))) -ForegroundColor White
    $nestedCount = $copies.Count - $topLevel.Count
    if ($nestedCount -gt 0) {
        Write-Host ('  (' + $nestedCount + ' nested copy counted inside its parent, not twice)') -ForegroundColor DarkGray
    }
}

# -------------------------------------------------------------- duplicates --

Write-Host ''
Write-Host 'DUPLICATES' -ForegroundColor Cyan

$duplicateSets = @()

foreach ($group in @($copies | Where-Object { $_.Origin } |
        Group-Object -Property Origin | Where-Object { $_.Count -gt 1 })) {
    $duplicateSets += [pscustomobject]@{
        Label = ('checkouts of ' + $group.Name)
        Copies = @($group.Group)
    }
}

foreach ($group in @($copies | Where-Object { -not $_.Remote -and $_.Stamp } |
        Group-Object -Property Stamp | Where-Object { $_.Count -gt 1 })) {
    $duplicateSets += [pscustomobject]@{
        Label = ('downloads from ' + $group.Name)
        Copies = @($group.Group)
    }
}

if ($duplicateSets.Count -eq 0) {
    Write-Host '  No two folders hold the same source. A copied folder without' -ForegroundColor DarkGray
    Write-Host '  .nexus-source has no record to compare, so check sizes by eye.' -ForegroundColor DarkGray
}
else {
    foreach ($set in $duplicateSets) {
        Write-Host ('  ' + $set.Copies.Count + ' ' + $set.Label) -ForegroundColor Yellow
        foreach ($copy in $set.Copies) {
            $copyBranch = 'no git'
            if ($copy.Branch) { $copyBranch = $copy.Branch }
            Write-Host ('    ' + $copy.Path + '   (' + (Format-Size $copy.Size) + ', ' + $copyBranch + ')') -ForegroundColor Gray
        }
    }
    Write-Host '  Keep one. Delete the other only after git status in it is clean.' -ForegroundColor DarkGray
}

$noGit = @($copies | Where-Object { -not $_.HasGit -and $_.Kind -ne 'folder' })
if ($noGit.Count -gt 0) {
    Write-Host ''
    Write-Host '  Without .git: Run-Nexus compares the .nexus-source stamp and only' -ForegroundColor DarkGray
    Write-Host '  downloads when GitHub has moved.' -ForegroundColor DarkGray
}

# --------------------------------------------------------------- leftovers --

Write-Host ''
Write-Host 'ZIPS AND LEFTOVERS' -ForegroundColor Cyan

$leftoverDirs = @()
foreach ($rootPath in $roots) {
    $leftoverDirs += $rootPath
    $leftoverDirs += [IO.Path]::Combine($rootPath, 'Downloads')
    $leftoverDirs += [IO.Path]::Combine($rootPath, 'Desktop')
    $leftoverDirs += [IO.Path]::Combine($rootPath, 'Documents')
}
$leftoverDirs = @($leftoverDirs | Select-Object -Unique)

$zips = @()
foreach ($dirPath in $leftoverDirs) {
    if (-not (Test-Path -LiteralPath $dirPath)) { continue }

    # GitHub names the archive after the repository: Debloater-main.zip.
    $found = @(Get-ChildItem -LiteralPath $dirPath -File -Filter '*.zip' -Force -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match '^(Nexus|Debloater)' })
    if ($found.Count -gt 0) { $zips += $found }
}

if ($zips.Count -eq 0) {
    Write-Host '  No Nexus zip files in your profile, Downloads, Desktop or Documents.' -ForegroundColor DarkGray
}
else {
    $zipTotal = [double]0
    foreach ($zip in ($zips | Sort-Object -Property Length -Descending)) {
        $zipTotal += $zip.Length
        Write-Host ('  ' + ('{0,10}' -f (Format-Size ([double]$zip.Length))) + '  ' + $zip.FullName) -ForegroundColor Gray
    }
    Write-Host ('  ' + ('{0,10}' -f (Format-Size $zipTotal)) + '  total in zip files') -ForegroundColor White
    Write-Host '  Keep at most one backup; the rest are duplicates of source you have.' -ForegroundColor DarkGray
}

if ($env:LOCALAPPDATA) {
    $runtime = [IO.Path]::Combine($env:LOCALAPPDATA, 'NexusDebloater')
    if (Test-Path -LiteralPath $runtime) {
        Write-Host ''
        Write-Host ('  Runtime data  ' + $runtime) -ForegroundColor Gray
        Write-Host ('                ' + (Format-Size (Get-FolderSize $runtime)) + '  (state, logs, scan cache, reports)') -ForegroundColor DarkGray
    }
}

# --------------------------------------------------------------- disk space --

Write-Host ''
Write-Host 'DISK SPACE' -ForegroundColor Cyan

$seenDrives = @{}
foreach ($rootPath in $roots) {
    try {
        $full = [IO.Path]::GetFullPath($rootPath)
        $driveRoot = [IO.Path]::GetPathRoot($full)
        if (-not $driveRoot -or $seenDrives.ContainsKey($driveRoot)) { continue }
        $seenDrives[$driveRoot] = $true

        $disk = New-Object IO.DriveInfo($driveRoot)
        Write-Host ('  ' + $driveRoot.PadRight(4) + ('{0,10}' -f (Format-Size ([double]$disk.AvailableFreeSpace))) + ' free of ' + (Format-Size ([double]$disk.TotalSize))) -ForegroundColor Gray
    }
    catch {
    }
}

if ($env:USERPROFILE) {
    $nuget = [IO.Path]::Combine($env:USERPROFILE, '.nuget', 'packages')
    if (Test-Path -LiteralPath $nuget) {
        Write-Host ''
        Write-Host ('  NuGet cache  ' + $nuget) -ForegroundColor Gray
        Write-Host ('               ' + (Format-Size (Get-FolderSize $nuget)) + '  shared by every .NET project, not copied per clone') -ForegroundColor DarkGray
    }
}

# -------------------------------------------------------------------- tips --

Write-Host ''
Write-Host 'WHAT TO KEEP' -ForegroundColor Cyan
Write-Host '  One clone: the folder with AGENTS.md and docs\DESIGN-BRIEF.md, on ember-1.0.' -ForegroundColor Gray
$keep = @($copies | Where-Object { $_.Kind -eq 'handoff clone' } | Sort-Object -Property Size -Descending)
if ($keep.Count -gt 0 -and $env:OS -eq 'Windows_NT') {
    Write-Host ('  Open it: explorer.exe "' + $keep[0].Path + '"') -ForegroundColor Gray
}
Write-Host '  bin\ and obj\ are rebuilt from source; deleting them reclaims space safely.' -ForegroundColor Gray
Write-Host '  One backup zip at most. Everything else here is a duplicate.' -ForegroundColor Gray
Write-Host '  This script changed nothing.' -ForegroundColor DarkGray
Write-Host ''
