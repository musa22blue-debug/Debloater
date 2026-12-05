@echo off
setlocal
title Nexus Tweaking Utility - launcher
cd /d "%~dp0"

if not exist "tools\Launch-Nexus.ps1" goto missing_launcher
where powershell >nul 2>nul
if errorlevel 1 goto missing_powershell

powershell -NoProfile -NoLogo -ExecutionPolicy Bypass -File "tools\Launch-Nexus.ps1" %*
set "NEXUS_EXIT=%ERRORLEVEL%"
if not "%NEXUS_EXIT%"=="0" goto failed
exit /b %NEXUS_EXIT%

:missing_launcher
echo.
echo   [X] tools\Launch-Nexus.ps1 is missing.
echo       Re-download the repository, then run this file again.
echo.
pause
exit /b 1

:missing_powershell
echo.
echo   [X] Windows PowerShell was not found. It ships with Windows 10 and 11.
echo.
pause
exit /b 1

:failed
echo.
echo   Launcher stopped with code %NEXUS_EXIT%.
echo.
pause
exit /b %NEXUS_EXIT%
