#!/usr/bin/env node
/**
 * Unified local dev launcher:
 * - Starts local whisper.cpp HTTP servers (:8081 SI, :8082 TA) if models/bin/whisper-server(.exe) and GGML models exist
 * - Starts @voice-rag/orchestrator (which also spawns @voice-rag/mcp-server over stdio)
 * - Starts @voice-rag/web (Vite React 19 dev server on :5173)
 */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const MODELS_DIR = path.join(ROOT, "models");
const children = [];

function launch(label, cmd, args, cwd = ROOT, extraEnv = {}) {
  const proc = spawn(cmd, args, {
    cwd,
    env: { ...process.env, ...extraEnv },
    stdio: ["ignore", "pipe", "pipe"],
    shell: process.platform === "win32" && cmd === "pnpm",
  });

  const prefix = `[${label}] `;
  proc.stdout?.on("data", (d) => {
    for (const line of String(d).split(/\r?\n/)) {
      if (line) process.stdout.write(`${prefix}${line}\n`);
    }
  });
  proc.stderr?.on("data", (d) => {
    for (const line of String(d).split(/\r?\n/)) {
      if (line) process.stderr.write(`${prefix}${line}\n`);
    }
  });

  proc.on("exit", (code) => {
    if (code !== null && code !== 0) {
      console.error(`${prefix}exited with code ${code}`);
    }
  });

  children.push(proc);
  return proc;
}

function shutdown() {
  for (const child of children) {
    if (!child.killed) {
      child.kill("SIGTERM");
    }
  }
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

const whisperBin = path.join(
  MODELS_DIR,
  "bin",
  process.platform === "win32" ? "whisper-server.exe" : "whisper-server"
);
const siModel = path.join(MODELS_DIR, "asr", "ggml-small-sinhala-q8_0.bin");
const taModel = path.join(MODELS_DIR, "asr", "ggml-tamil-small-q5_1.bin");

if (fs.existsSync(whisperBin) && fs.existsSync(siModel)) {
  launch("whisper-si", whisperBin, ["-m", siModel, "-l", "si", "--port", "8081"]);
} else {
  console.log("[start-dev] whisper-si not found locally (run `node scripts/setup-models.mjs --asr` to enable)");
}

if (fs.existsSync(whisperBin) && fs.existsSync(taModel)) {
  launch("whisper-ta", whisperBin, ["-m", taModel, "-l", "ta", "--port", "8082"]);
} else {
  console.log("[start-dev] whisper-ta not found locally (run `node scripts/setup-models.mjs --asr` to enable)");
}

launch(
  "orchestrator",
  "pnpm",
  ["--filter", "@voice-rag/orchestrator", "dev"],
  ROOT,
  {
    OPENVIKING_DB_PATH: path.join(ROOT, "data", "openviking-lancedb"),
    HF_CACHE_DIR: path.join(ROOT, "models", "hf-cache"),
    VAD_MODEL_PATH: path.join(ROOT, "models", "vad", "silero_vad.onnx"),
    TTS_SI_MODEL: path.join(ROOT, "models", "tts", "si", "si_LK-sinhala-medium.onnx"),
    TTS_SI_TOKENS: path.join(ROOT, "models", "tts", "si", "tokens.txt"),
    TTS_TA_MODEL: path.join(ROOT, "models", "tts", "ta", "model.onnx"),
    TTS_TA_TOKENS: path.join(ROOT, "models", "tts", "ta", "tokens.txt"),
    MCP_SERVER_ENTRY: path.join(ROOT, "apps", "mcp-server", "dist", "index.js"),
  }
);

launch("web", "pnpm", ["--filter", "@voice-rag/web", "dev"], ROOT);

console.log("[start-dev] UI: http://127.0.0.1:5173 | Orchestrator: http://127.0.0.1:3000");
