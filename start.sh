#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

echo "============================================================"
echo "  Voice RAG Bot - Easy Zero-Model, Zero-Docker Launcher"
echo "============================================================"

if ! command -v node >/dev/null 2>&1; then
  echo "[Error] Node.js 22+ is not installed. Download from https://nodejs.org/"
  exit 1
fi

if ! command -v pnpm >/dev/null 2>&1; then
  echo "[Setup] Installing pnpm..."
  npm install -g pnpm
fi

if [ ! -d "node_modules" ]; then
  echo "[Setup] Installing application packages for the first time..."
  pnpm install
fi

echo "[Start] Launching Voice RAG Bot and opening browser..."
node scripts/start-dev.mjs --open
