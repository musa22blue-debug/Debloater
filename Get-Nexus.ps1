# ===========================================================================
#  NEXUS - one-step download, install and launch
#
#  Use this when you do not have the project folder, or when PowerShell says
#  "not a git repository" because it is pointed at C:\WINDOWS\system32.
#
#  Paste this into PowerShell (no git, no admin, works from any folder):
#
#      irm https://raw.githubusercontent.com/musa22blue-debug/Debloater/main/Get-Nexus.ps1 | iex
#
#  It downloads the current source from GitHub into %USERPROFILE%\Nexus,
#  builds it with the .NET 8 SDK and starts Nexus. Nothing is published while
#  Nexus is being polished, so the SDK is required; without it the installer
#  says so instead of installing an old build.
# ===========================================================================

[CmdletBinding()]
param(
    [string]$InstallPath,
    [switch]$Prebuilt,
    [switch]$NoLaunch
)

# Run the whole install inside a child scope so a pasted one-liner
# leaves the caller's session exactly as it found it.
& {
    $ErrorActionPreference = 'Stop'

    $RepoZip     = 'https://codeload.github.com/musa22blue-debug/Debloater/zip/refs/heads/main'
    $ReleaseApi  = 'https://api.github.com/repos/musa22blue-debug/Debloater/releases/latest'
    $ProjectRel  = @('src', 'NexusDebloater', 'NexusDebloater.csproj')
    $LauncherRel = @('tools', 'Launch-Nexus.ps1')

    function Write-Line([string]$Text, [string]$Color = 'Gray') {
        Write-Host $Text -ForegroundColor $Color
    }

    function Write-Head {
        Write-Host ''
        Write-Host '  +--------------------------------------------------------------+' -ForegroundColor DarkGray
        Write-Host '  |  N E X U S   -   download, build, run                        |' -ForegroundColor White
        Write-Host '  +--------------------------------------------------------------+' -ForegroundColor DarkGray
    }

    function Resolve-InstallPath([string]$Requested) {
        if ($Requested) { return $Requested }

        $base = $env:USERPROFILE
        if (-not $base) { $base = $HOME }
        if (-not $base) { $base = [IO.Path]::GetTempPath() }

        return [IO.Path]::Combine($base, 'Nexus')
    }

    function Join-Segments([string]$Root, [string[]]$Segments) {
        $path = $Root
        foreach ($segment in $Segments) { $path = [IO.Path]::Combine($path, $segment) }
        return $path
    }

    function Enable-Tls12 {
        try {
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        }
        catch {
        }
    }

    function Save-Url([string]$Url, [string]$File) {
        Enable-Tls12
        Invoke-WebRequest -UseBasicParsing -Uri $Url -OutFile $File -TimeoutSec 180
    }

    function Read-Url([string]$Url) {
        Enable-Tls12
        return (Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 45).Content
    }

    # Copies every file from one tree into another, merging folders instead of
    # nesting them (Copy-Item -Recurse would create src\src on a second run).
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

    function Test-DotnetSdk {
        $dotnet = Get-Command dotnet -ErrorAction SilentlyContinue
        if (-not $dotnet) { return $false }

        # dotnet.exe exists on runtime-only machines too, so ask it for SDKs.
        try {
            $sdks = @(& dotnet --list-sdks 2>$null)
            foreach ($line in $sdks) {
                if ($line -match '^(\d+)\.' -and [int]$Matches[1] -ge 8) { return $true }
            }
        }
        catch {
        }

        return $false
    }

    function Test-DesktopRuntime {
        $dotnet = Get-Command dotnet -ErrorAction SilentlyContinue
        if (-not $dotnet) { return $false }

        # A framework-dependent Nexus needs the Windows Desktop runtime, not just
        # the base runtime, before Start-Process can do anything useful.
        try {
            $runtimes = @(& dotnet --list-runtimes 2>$null)
            foreach ($line in $runtimes) {
                if ($line -match '^Microsoft\.WindowsDesktop\.App\s+(\d+)\.' -and [int]$Matches[1] -ge 8) { return $true }
            }
        }
        catch {
        }

        return $false
    }

    function Get-RemoteStamp {
        $url = 'https://api.github.com/repos/musa22blue-debug/Debloater/git/ref/heads/main'

        try {
            Enable-Tls12
            $json = (Invoke-WebRequest -UseBasicParsing -Uri $url `
                -Headers @{ 'User-Agent' = 'NexusInstaller' } -TimeoutSec 25).Content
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

    function Install-Source([string]$Target) {
        $stage = [IO.Path]::Combine([IO.Path]::GetTempPath(), 'nexus-source-' + [Guid]::NewGuid().ToString('N'))

        try {
            New-Item -ItemType Directory -Path $stage -Force | Out-Null
            $zip = [IO.Path]::Combine($stage, 'main.zip')

            Write-Line '  [1/3] Downloading the current source from GitHub...' 'Cyan'
            Save-Url $RepoZip $zip

            Write-Line '  [2/3] Unpacking...' 'Cyan'
            $expanded = [IO.Path]::Combine($stage, 'expanded')
            Expand-Archive -LiteralPath $zip -DestinationPath $expanded -Force

            $inner = @(Get-ChildItem -LiteralPath $expanded -Directory)
            if ($inner.Count -eq 0) { throw 'The downloaded archive was empty.' }

            Write-Line ('  [3/3] Installing into ' + $Target) 'Cyan'
            Copy-Tree $inner[0].FullName $Target
            Remove-StaleSource ([IO.Path]::Combine($inner[0].FullName, 'src')) ([IO.Path]::Combine($Target, 'src'))

            # Remember which commit was unpacked so the launcher does not fetch the
            # same archive again on its first run.
            $stamp = Get-RemoteStamp
            if ($stamp) {
                Set-Content -LiteralPath ([IO.Path]::Combine($Target, '.nexus-source')) -Value $stamp -Encoding ascii
            }
        }
        finally {
            Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
        }
    }

    function Install-Prebuilt([string]$Target) {
        $stage = [IO.Path]::Combine([IO.Path]::GetTempPath(), 'nexus-release-' + [Guid]::NewGuid().ToString('N'))

        try {
            New-Item -ItemType Directory -Path $stage -Force | Out-Null

            Write-Line '  [1/3] Looking up the latest published build...' 'Cyan'
            try {
                $json = Read-Url $ReleaseApi
            }
            catch {
                if ([string]$_.Exception.Message -match '404') {
                    throw ('There is no published build to download yet - Nexus is still being polished. ' +
                        'Install the .NET 8 SDK and run this again to build it from source: ' +
                        'https://dotnet.microsoft.com/download/dotnet/8.0')
                }
                throw
            }
            $release = $json | ConvertFrom-Json

            $asset = @($release.assets | Where-Object { $_.name -like '*.zip' }) | Select-Object -First 1
            if (-not $asset) { throw 'No Windows package has been published yet.' }

            $zip = [IO.Path]::Combine($stage, 'nexus.zip')
            Write-Line ('  [2/3] Downloading ' + $release.tag_name + '...') 'Cyan'
            Save-Url $asset.browser_download_url $zip

            $checksumAsset = @($release.assets | Where-Object { $_.name -eq 'checksum.txt' }) | Select-Object -First 1
            if ($checksumAsset) {
                $checksumFile = [IO.Path]::Combine($stage, 'checksum.txt')
                Save-Url $checksumAsset.browser_download_url $checksumFile
                $text = [string](Get-Content -LiteralPath $checksumFile -Raw)

                # Only releases that publish a hash for the .zip are verified;
                # older releases hashed the exe instead.
                $hashMatch = [regex]::Match($text, '[0-9a-fA-F]{64}')
                if ($hashMatch.Success -and $text -match '\.zip') {
                    $expected = $hashMatch.Value
                    $actual = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash
                    if ($actual -ne $expected) {
                        throw 'The downloaded package failed its SHA-256 check, so nothing was installed.'
                    }
                }
            }

            Write-Line ('  [3/3] Installing into ' + $Target) 'Cyan'
            if (-not (Test-Path -LiteralPath $Target)) { New-Item -ItemType Directory -Path $Target -Force | Out-Null }
            Expand-Archive -LiteralPath $zip -DestinationPath $Target -Force

            return $release.tag_name
        }
        finally {
            Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
        }
    }

    # --------------------------------------------------------------------- main --

    try {
        Write-Head

        if (-not $NoLaunch -and (Get-Process -Name 'NexusDebloater' -ErrorAction SilentlyContinue)) {
            Write-Line '  Nexus is open. Close the Nexus window, then run this again.' 'Yellow'
            return
        }

        $target = Resolve-InstallPath $InstallPath
        if (Test-Path -LiteralPath $target -PathType Leaf) {
            throw ('"' + $target + '" is a file, not a folder. Delete or rename it, then run this again.')
        }

        Write-Line ('  Folder: ' + $target) 'DarkGray'

        $usePrebuilt = $Prebuilt -or (-not (Test-DotnetSdk))

        if ($usePrebuilt) {
            if (-not $Prebuilt) {
                Write-Line '  The .NET 8 SDK was not found, so this checks for a published build.' 'Yellow'
                Write-Line '  Install the SDK from https://dotnet.microsoft.com/download/dotnet/8.0 to build from source.' 'DarkGray'
            }

            $tag = Install-Prebuilt $target
            $exe = [IO.Path]::Combine($target, 'NexusDebloater.exe')

            if (-not (Test-Path -LiteralPath $exe)) { throw 'The package did not contain NexusDebloater.exe.' }

            $runtimeReady = Test-DesktopRuntime

            if ($NoLaunch) {
                Write-Line ('  Ready: ' + $exe) 'Green'
            }
            elseif ($runtimeReady) {
                Write-Line ('  Running ' + $tag) 'Green'
                Start-Process -FilePath $exe -WorkingDirectory $target | Out-Null
            }
            else {
                Write-Line '  The files are installed, but Nexus needs the .NET 8 Desktop Runtime to start.' 'Yellow'
                Write-Line '  Install it from the link below, then open NexusDebloater.exe again:' 'Gray'
                Write-Line '  https://dotnet.microsoft.com/download/dotnet/8.0' 'Gray'
            }
        }
        else {
            Install-Source $target

            $project = Join-Segments $target $ProjectRel
            $launcher = Join-Segments $target $LauncherRel

            if (-not (Test-Path -LiteralPath $project)) { throw 'The downloaded source is missing NexusDebloater.csproj.' }
            if (-not (Test-Path -LiteralPath $launcher)) { throw 'The downloaded source is missing tools\Launch-Nexus.ps1.' }

            if ($NoLaunch) {
                Write-Line ('  Source ready: ' + $project) 'Green'
            }
            else {
                Write-Line '  Building and starting Nexus...' 'Cyan'
                & powershell.exe -NoProfile -NoLogo -ExecutionPolicy Bypass -File $launcher -NoUpdate
                if ($LASTEXITCODE -ne 0) {
                    Write-Line ('  The launcher stopped with code ' + $LASTEXITCODE + '.') 'Red'
                }
            }
        }

        Write-Host ''
        if ($usePrebuilt) {
            Write-Line ('  Next time open: ' + [IO.Path]::Combine($target, 'NexusDebloater.exe')) 'DarkGray'
            Write-Line '  Updates live in Settings -> Updates inside Nexus.' 'DarkGray'
        }
        else {
            Write-Line ('  Next time just run: ' + [IO.Path]::Combine($target, 'Run-Nexus.cmd')) 'DarkGray'
            Write-Line '  That launcher pulls the newest version, rebuilds it and starts it.' 'DarkGray'
        }

        Write-Host ''
        Write-Line '  If you have an older Nexus folder, use this one from now on.' 'DarkGray'
        Write-Line '  The old folder still builds the old source.' 'DarkGray'
        Write-Host ''
    }
    catch {
        Write-Host ''
        Write-Line ('  [X] ' + $_.Exception.Message) 'Red'
        Write-Host ''
        Write-Line '  Try again, or download the project ZIP from:' 'Gray'
        Write-Line '  https://github.com/musa22blue-debug/Debloater' 'Gray'
        Write-Line '  and run Run-Nexus.cmd (or NexusDebloater.exe) from that folder.' 'Gray'
        Write-Host ''
    }
}
