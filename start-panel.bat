@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo ERROR: Node.js is not installed or is not in PATH.
  echo Install Node.js 20 or newer, then run this file again.
  pause
  exit /b 1
)

start "" http://127.0.0.1:8765
node server.js
pause
