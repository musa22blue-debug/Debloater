@echo off
setlocal
title Nexus Tweaking Utility - launcher
cd /d "%~dp0"

if /i "%~1"=="-Help" goto help
if /i "%~1"=="--help" goto help
if /i "%~1"=="/?" goto help

if not exist "tools\Launch-Nexus.ps1" goto missing_launcher

rem Prefer PowerShell 7 when it actually starts; Windows PowerShell is the fallback.
set "NEXUS_PS="
where pwsh >nul 2>nul
if not errorlevel 1 pwsh -NoProfile -NoLogo -Command "exit 0" >nul 2>nul
if not errorlevel 1 set "NEXUS_PS=pwsh"
if not defined NEXUS_PS if exist "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" set "NEXUS_PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
if not defined NEXUS_PS where powershell >nul 2>nul
if not errorlevel 1 if not defined NEXUS_PS set "NEXUS_PS=powershell"
if not defined NEXUS_PS goto missing_powershell

"%NEXUS_PS%" -NoProfile -NoLogo -ExecutionPolicy Bypass -File "tools\Launch-Nexus.ps1" %*
set "NEXUS_EXIT=%ERRORLEVEL%"
if not "%NEXUS_EXIT%"=="0" goto failed

exit /b %NEXUS_EXIT%

:help
echo.
echo   NEXUS launcher
echo.
echo   Run-Nexus.cmd                 update this branch, build, verify, start
echo   Run-Nexus.cmd -Status         show installed, source and GitHub update stamps
echo                                 without changing or building anything
echo.
echo   Options passed to tools\Launch-Nexus.ps1:
echo     -NoUpdate                   build the source already on disk
echo     -NoBuild                    verify and start the existing executable
echo     -NoLaunch                   build and verify, but do not start Nexus
echo     -Offline                    same as -NoUpdate
echo     -SaveLocalEdits             keep local edits in a git stash, then update
echo.
echo   Version stays 1.0.0; the update stamp identifies the exact build.
exit /b 0

:missing_launcher
echo.
echo   [X] tools\Launch-Nexus.ps1 is missing.
echo       Re-download the repository, then run this file again.
echo.
pause
exit /b 1

:missing_powershell
echo.
echo   [X] PowerShell was not found.
echo       Windows PowerShell ships with Windows 10 and 11.
echo       If it was removed, install PowerShell 7 from:
echo       https://github.com/PowerShell/PowerShell
echo.
pause
exit /b 1

:failed
echo.
echo   Launcher stopped with code %NEXUS_EXIT%.
if "%NEXUS_EXIT%"=="2" echo   Close every Nexus window, then run this again.
if "%NEXUS_EXIT%"=="3" echo   Install the .NET 8 SDK: https://dotnet.microsoft.com/download/dotnet/8.0
echo.
pause
exit /b %NEXUS_EXIT%
