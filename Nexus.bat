@echo off
setlocal
title Nexus - update, build, verify, run
cd /d "%~dp0"

rem Double-click entry point. The work is in Run-Nexus.cmd and
rem tools\Launch-Nexus.ps1: check the machine and the .NET 8 SDK, update this
rem branch from the Nexus remote (fast-forward only), build with warnings as
rem errors, verify the build stamp, then launch. It never switches branches,
rem resets local work or force-updates.

call "%~dp0Run-Nexus.cmd" %*
set "NEXUS_EXIT=%ERRORLEVEL%"
exit /b %NEXUS_EXIT%
