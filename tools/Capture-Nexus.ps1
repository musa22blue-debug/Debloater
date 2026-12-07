<#
.SYNOPSIS
    Screenshot harness for Nexus visual QA.

.DESCRIPTION
    Builds Nexus if needed, starts it, resizes the window, walks the six
    destinations with Ctrl+1..6 and saves one PNG per page. This exists so a
    change can be judged with eyes on the real UI instead of a guess.

    Output: screenshots\<label>-<timestamp>\<page>-<width>x<height>.png
    The window DPI scale is printed with every run.

.PARAMETER Exe
    Explicit path to NexusDebloater.exe. Defaults to the Release build output.

.PARAMETER Pages
    Any of Home, Review, Resources, Debloating, Startup, Settings.

.PARAMETER Width
    Outer window width in physical pixels (default 1440).

.PARAMETER Height
    Outer window height in physical pixels (default 900).

.PARAMETER Label
    Folder label, e.g. "before" or "phase1". Defaults to a timestamp.

.PARAMETER WaitMs
    Settle time after each page switch, in milliseconds (default 900).

.PARAMETER Rebuild
    Force a Release build before capturing.

.PARAMETER KeepOpen
    Leave the app running after the capture pass.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File tools\Capture-Nexus.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File tools\Capture-Nexus.ps1 -Pages Home,Settings -Width 1080 -Height 700 -Label small
#>
[CmdletBinding()]
param(
    [string]$Exe,
    [string[]]$Pages = @('Home', 'Review', 'Resources', 'Debloating', 'Startup', 'Settings'),
    [int]$Width = 1440,
    [int]$Height = 900,
    [string]$Label,
    [int]$WaitMs = 900,
    [string]$OutDir,
    [switch]$Rebuild,
    [switch]$KeepOpen
)

$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
$Project = [IO.Path]::Combine($Root, 'src', 'NexusDebloater', 'NexusDebloater.csproj')
if (-not $Exe) {
    $Exe = [IO.Path]::Combine($Root, 'src', 'NexusDebloater', 'bin', 'Release', 'net8.0-windows', 'NexusDebloater.exe')
}
if (-not $OutDir) {
    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $name = if ($Label) { "$Label-$stamp" } else { $stamp }
    $OutDir = [IO.Path]::Combine($Root, 'screenshots', $name)
}

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

$source = @'
using System;
using System.Runtime.InteropServices;

namespace NexusCapture
{
    public static class Native
    {
        [StructLayout(LayoutKind.Sequential)]
        public struct RECT
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [DllImport("user32.dll")]
        public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);

        [DllImport("user32.dll")]
        public static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint flags);

        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool ShowWindow(IntPtr hWnd, int command);

        [DllImport("user32.dll")]
        public static extern bool MoveWindow(IntPtr hWnd, int x, int y, int width, int height, bool repaint);

        [DllImport("user32.dll")]
        public static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        public static extern uint GetDpiForWindow(IntPtr hWnd);
    }
}
'@

if (-not ('NexusCapture.Native' -as [type])) {
    Add-Type -TypeDefinition $source
}

try { [void][NexusCapture.Native]::SetProcessDPIAware() } catch { }

function Step([string]$Text) {
    Write-Host ''
    Write-Host ('  ' + $Text) -ForegroundColor Cyan
}

function Detail([string]$Text) {
    Write-Host ('    ' + $Text) -ForegroundColor DarkGray
}

function Fail([string]$Text) {
    Write-Host ''
    Write-Host ('  [X] ' + $Text) -ForegroundColor Red
    exit 1
}

function Test-FlatFrame {
    param([System.Drawing.Bitmap]$Bitmap)

    $stepX = [Math]::Max(1, [int]($Bitmap.Width / 12))
    $stepY = [Math]::Max(1, [int]($Bitmap.Height / 12))
    $first = $Bitmap.GetPixel(0, 0).ToArgb()

    for ($x = 0; $x -lt $Bitmap.Width; $x += $stepX) {
        for ($y = 0; $y -lt $Bitmap.Height; $y += $stepY) {
            if ($Bitmap.GetPixel($x, $y).ToArgb() -ne $first) { return $false }
        }
    }

    return $true
}

function Save-WindowShot {
    param([IntPtr]$Handle, [string]$Path)

    $rect = New-Object 'NexusCapture.Native+RECT'
    if (-not [NexusCapture.Native]::GetWindowRect($Handle, [ref]$rect)) {
        throw 'GetWindowRect failed.'
    }

    $bitmapWidth = [Math]::Max(1, $rect.Right - $rect.Left)
    $bitmapHeight = [Math]::Max(1, $rect.Bottom - $rect.Top)
    $bitmap = New-Object -TypeName System.Drawing.Bitmap -ArgumentList $bitmapWidth, $bitmapHeight
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)

    $printed = $false
    try {
        $dc = $graphics.GetHdc()
        try {
            $printed = [NexusCapture.Native]::PrintWindow($Handle, $dc, 2)
        }
        finally {
            $graphics.ReleaseHdc($dc)
        }
    }
    finally {
        $graphics.Dispose()
    }

    $flat = Test-FlatFrame -Bitmap $bitmap
    if ((-not $printed) -or $flat) {
        # Hardware-accelerated WPF often returns a black frame from PrintWindow.
        # A screen copy of the foreground window is the honest fallback.
        $bitmap.Dispose()
        $bitmap = New-Object -TypeName System.Drawing.Bitmap -ArgumentList $bitmapWidth, $bitmapHeight
        $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
        try {
            $size = New-Object System.Drawing.Size -ArgumentList $bitmapWidth, $bitmapHeight
            $graphics.CopyFromScreen($rect.Left, $rect.Top, 0, 0, $size)
        }
        finally {
            $graphics.Dispose()
        }
    }

    try {
        $bitmap.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
    }
    finally {
        $bitmap.Dispose()
    }
}

$pageKeys = [ordered]@{
    Home       = '1'
    Review     = '2'
    Resources  = '3'
    Debloating = '4'
    Startup    = '5'
    Settings   = '6'
}

foreach ($page in $Pages) {
    if (-not $pageKeys.Contains($page)) {
        Fail ("Unknown page '" + $page + "'. Use: " + ($pageKeys.Keys -join ', '))
    }
}

Step 'Nexus capture'

if ($Rebuild -or -not (Test-Path -LiteralPath $Exe)) {
    $dotnet = Get-Command dotnet -ErrorAction SilentlyContinue
    if (-not $dotnet) { Fail 'The .NET 8 SDK (dotnet) was not found on PATH.' }

    Detail 'building Release...'
    & $dotnet.Source build $Project -c Release -warnaserror --nologo -v minimal
    if ($LASTEXITCODE -ne 0) { Fail 'The Release build failed; nothing was captured.' }
}

if (-not (Test-Path -LiteralPath $Exe)) { Fail ('Executable not found: ' + $Exe) }

[void](New-Item -ItemType Directory -Path $OutDir -Force)

$started = $false
$mainTitle = 'Nexus Tweaking Utility'
$process = Get-Process -Name 'NexusDebloater' -ErrorAction SilentlyContinue |
    Where-Object { $_.MainWindowTitle -eq $mainTitle } |
    Select-Object -First 1

if ($process) {
    Detail ('attaching to running Nexus (pid ' + $process.Id + ')')
}
else {
    Detail ('starting ' + $Exe)
    $process = Start-Process -FilePath $Exe -WorkingDirectory (Split-Path -Parent $Exe) -PassThru
    $started = $true
}

$deadline = (Get-Date).AddSeconds(60)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 300
    $process.Refresh()
    if ($process.HasExited) { Fail 'Nexus exited before its window appeared.' }
    if ($process.MainWindowTitle -eq $mainTitle) { break }
}

if ($process.MainWindowTitle -ne $mainTitle) {
    $openTitle = $process.MainWindowTitle
    if ($openTitle) {
        Fail ("Nexus is showing '" + $openTitle + "'. Activate or close that window (a licence or notice dialog blocks the shell) and run again.")
    }

    Fail 'Timed out waiting for the Nexus shell window.'
}

$handle = $process.MainWindowHandle
Start-Sleep -Milliseconds 1200
$process.Refresh()
$handle = $process.MainWindowHandle

$dpi = 96
try { $dpi = [int][NexusCapture.Native]::GetDpiForWindow($handle) } catch { }
$scale = [Math]::Round(($dpi / 96.0) * 100)

$windowRect = New-Object 'NexusCapture.Native+RECT'
[void][NexusCapture.Native]::GetWindowRect($handle, [ref]$windowRect)
$x = [Math]::Max(0, $windowRect.Left)
$y = [Math]::Max(0, $windowRect.Top)

[void][NexusCapture.Native]::ShowWindow($handle, 9)
[void][NexusCapture.Native]::MoveWindow($handle, $x, $y, $Width, $Height, $true)
Start-Sleep -Milliseconds 600
$focused = [NexusCapture.Native]::SetForegroundWindow($handle)
if (-not $focused) {
    Write-Host '    ! could not raise the window; screenshots may repeat a page' -ForegroundColor Yellow
}

Detail ("window " + $Width + 'x' + $Height + ' at ' + $scale + '% DPI scale')
Detail ('output ' + $OutDir)

$files = @()
$lastHash = $null
foreach ($page in $Pages) {
    [void][NexusCapture.Native]::SetForegroundWindow($handle)
    Start-Sleep -Milliseconds 120

    [System.Windows.Forms.SendKeys]::SendWait('^' + $pageKeys[$page])
    Start-Sleep -Milliseconds $WaitMs

    $file = [IO.Path]::Combine($OutDir, ($page.ToLowerInvariant() + '-' + $Width + 'x' + $Height + '.png'))
    Save-WindowShot -Handle $handle -Path $file
    $files += $file

    $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash
    if ($lastHash -and $hash -eq $lastHash) {
        Write-Host ('    ! ' + $page + ' is identical to the previous shot: the page switch probably did not happen. Click the window once and rerun.') -ForegroundColor Yellow
    }
    $lastHash = $hash

    $size = [Math]::Round((Get-Item -LiteralPath $file).Length / 1KB)
    Write-Host ('    captured ' + $page) -NoNewline -ForegroundColor Green
    Write-Host ('  ' + $file + '  (' + $size + ' KB)') -ForegroundColor DarkGray
}

if ($started -and -not $KeepOpen) {
    [void]$process.CloseMainWindow()
    if (-not $process.WaitForExit(5000)) {
        Stop-Process -Id $process.Id -Force
    }
}

Write-Host ''
Write-Host ('  ' + $files.Count + ' screenshot(s) in ' + $OutDir) -ForegroundColor Cyan
Write-Host '  Open them before judging any visual change.' -ForegroundColor DarkGray
