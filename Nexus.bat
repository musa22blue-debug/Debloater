@echo off
setlocal EnableExtensions
title Nexus - update, build, verify, run
cd /d "%~dp0"

rem The only file to run. It updates the checked-out branch from GitHub
rem (fast-forward only), builds Release, verifies the executable stamp and
rem starts Nexus. It never resets local work and never switches branches.
rem
rem   Nexus.bat                  update, build, verify, start
rem   Nexus.bat -NoUpdate        build the source already on disk
rem   Nexus.bat -Status          show installed, source and GitHub stamps
rem   Nexus.bat -SaveLocalEdits  keep local edits in a git stash, then update
rem   Nexus.bat -NoBuild         start the current Release build
rem   Nexus.bat -NoLaunch        update and build, then stop

if not exist "tools\Launch-Nexus.ps1" goto missing_launcher

set "NEXUS_PS="
where pwsh >nul 2>nul
if not errorlevel 1 pwsh -NoProfile -NoLogo -Command "exit 0" >nul 2>nul
if not errorlevel 1 set "NEXUS_PS=pwsh"

if not defined NEXUS_PS if exist "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" set "NEXUS_PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
if not defined NEXUS_PS where powershell >nul 2>nul
if not errorlevel 1 if not defined NEXUS_PS set "NEXUS_PS=powershell"
if not defined NEXUS_PS goto missing_powershell

echo.
echo   Close every Nexus window before an update.
echo.

"%NEXUS_PS%" -NoProfile -NoLogo -ExecutionPolicy Bypass -File "tools\Launch-Nexus.ps1" %*
set "NEXUS_EXIT=%ERRORLEVEL%"
if not "%NEXUS_EXIT%"=="0" goto failed

exit /b 0

:failed
echo.
echo   +------------------------------------------------------+
echo   ^|  Nexus did not start (code %NEXUS_EXIT%)                 ^|
echo   +------------------------------------------------------+
echo.
if "%NEXUS_EXIT%"=="1" echo   A build, verification or launcher step failed. Read the output above.
if "%NEXUS_EXIT%"=="2" echo   Close every Nexus window, then run this file again.
if "%NEXUS_EXIT%"=="3" echo   Install the .NET 8 SDK: https://dotnet.microsoft.com/download/dotnet/8.0
echo.
echo   Nothing was reset. If -SaveLocalEdits was used, Git keeps those edits in a stash.
echo.
pause
exit /b %NEXUS_EXIT%

:missing_launcher
echo.
echo   [X] tools\Launch-Nexus.ps1 is missing.
echo       Pull this branch again, then run Nexus.bat.
echo.
pause
exit /b 1

:missing_powershell
echo.
echo   [X] PowerShell was not found.
echo       Windows 10 and 11 include Windows PowerShell. If it was removed,
echo       install PowerShell 7 from https://github.com/PowerShell/PowerShell
echo.
pause
exit /b 1
