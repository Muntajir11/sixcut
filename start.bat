@echo off
rem Sixcut launcher for Windows. Double-click to start.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Sixcut needs Node.js 22 or newer. Download it from https://nodejs.org and run this again.
  pause
  exit /b 1
)
where ffmpeg >nul 2>nul
if errorlevel 1 (
  echo Sixcut needs FFmpeg. Install it with:  winget install Gyan.FFmpeg
  echo Then close this window and run start.bat again.
  pause
  exit /b 1
)
node server.mjs
pause
