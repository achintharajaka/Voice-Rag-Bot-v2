@echo off
setlocal
cd /d "%~dp0"

echo ============================================================
echo   Voice RAG Bot - Easy Zero-Model, Zero-Docker Launcher
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [Error] Node.js 22+ is not installed.
  echo Please install Node.js LTS from https://nodejs.org/ and run this again.
  pause
  exit /b 1
)

where pnpm >nul 2>nul
if errorlevel 1 (
  echo [Setup] Installing pnpm package manager...
  call npm install -g pnpm
)

if not exist "node_modules" (
  echo [Setup] Installing application packages for the first time...
  call pnpm install
  if errorlevel 1 (
    echo [Error] Package installation failed.
    pause
    exit /b 1
  )
)

echo [Start] Launching Voice RAG Bot and opening browser...
node scripts\start-dev.mjs --open
pause
