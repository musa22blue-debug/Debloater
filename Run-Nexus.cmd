@echo off
setlocal
title Nexus Tweaking Utility
cd /d "%~dp0"

set "NEXUS_EXE=src\NexusDebloater\bin\Release\net8.0-windows\NexusDebloater.exe"

tasklist /FI "IMAGENAME eq NexusDebloater.exe" 2>nul | find /I "NexusDebloater.exe" >nul
if not errorlevel 1 (
    echo Nexus is already open. Close it before launching a fresh build.
    timeout /t 3 >nul
    exit /b 1
)

where dotnet >nul 2>nul
if errorlevel 1 (
    echo Nexus needs the .NET 8 SDK to build the current version.
    echo Install it from https://dotnet.microsoft.com/download/dotnet/8.0
    echo.
    pause
    exit /b 1
)

echo Preparing the current Nexus build...
dotnet build "src\NexusDebloater\NexusDebloater.csproj" -c Release -v q >"%TEMP%\nexus-launch-build.log" 2>&1
if errorlevel 1 (
    echo.
    echo The build failed. Details:
    type "%TEMP%\nexus-launch-build.log"
    echo.
    pause
    exit /b 1
)

if not exist "%NEXUS_EXE%" (
    echo The build finished but NexusDebloater.exe was not produced.
    echo Open the log below for details:
    echo %TEMP%\nexus-launch-build.log
    pause
    exit /b 1
)

start "" "%NEXUS_EXE%"
exit /b 0
