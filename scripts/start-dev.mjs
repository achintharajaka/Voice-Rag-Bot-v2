#!/usr/bin/env node
/**
 * Unified local dev launcher:
 * - Starts local whisper.cpp HTTP servers (:8081 SI, :8082 TA) if models/bin/whisper-server(.exe) exists
 * - Finds an available port for @voice-rag/orchestrator (default 3456, avoiding port 3000 conflicts)
 * - Starts @voice-rag/orchestrator (spawning @voice-rag/mcp-server over stdio)
 * - Starts @voice-rag/web (Vite React 19 dev server on :4173) wired to ORCHESTRATOR_PORT
 */
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const MODELS_DIR = path.join(ROOT, "models");
const children = [];
let shuttingDown = false;

function isPortListening(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    socket.setTimeout(300);
    socket.on("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.on("error", () => resolve(false));
    socket.on("timeout", () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function isVoiceRagHealthy(port) {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 500);
    const res = await fetch(`http://127.0.0.1:${port}/health`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return false;
    const json = await res.json();
    return Boolean(json && json.services && typeof json.services.mcp === "boolean");
  } catch {
    return false;
  }
}

async function resolveOrchestratorPort(preferredPort = 3456) {
  for (let p = preferredPort; p < preferredPort + 25; p++) {
    const busy = await isPortListening(p);
    if (!busy) return { port: p, alreadyRunning: false };
    if (await isVoiceRagHealthy(p)) return { port: p, alreadyRunning: true };
  }
  return { port: preferredPort, alreadyRunning: false };
}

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
    if (code !== null && code !== 0 && !shuttingDown) {
      console.error(`${prefix}exited with code ${code}`);
    }
  });

  children.push(proc);
  return proc;
}

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.pid || child.killed) continue;
    try {
      if (process.platform === "win32") {
        execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
          stdio: "ignore",
        });
      } else {
        child.kill("SIGTERM");
      }
    } catch {
      // already exited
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
const enModel = path.join(MODELS_DIR, "asr", "ggml-base.en-q5_1.bin");

async function main() {
  if (fs.existsSync(whisperBin) && fs.existsSync(siModel)) {
    if (await isPortListening(8081)) {
      console.log("[start-dev] Port 8081 already in use (reusing existing whisper-si)");
    } else {
      launch("whisper-si", whisperBin, ["-m", siModel, "-l", "si", "--port", "8081"]);
    }
  } else {
    console.log("[start-dev] whisper-si not found locally (run `node scripts/setup-models.mjs --asr` to enable)");
  }

  if (fs.existsSync(whisperBin) && fs.existsSync(taModel)) {
    if (await isPortListening(8082)) {
      console.log("[start-dev] Port 8082 already in use (reusing existing whisper-ta)");
    } else {
      launch("whisper-ta", whisperBin, ["-m", taModel, "-l", "ta", "--port", "8082"]);
    }
  } else {
    console.log("[start-dev] whisper-ta not found locally (run `node scripts/setup-models.mjs --asr` to enable)");
  }

  if (fs.existsSync(whisperBin) && fs.existsSync(enModel)) {
    if (await isPortListening(8084)) {
      console.log("[start-dev] Port 8084 already in use (reusing existing whisper-en)");
    } else {
      launch("whisper-en", whisperBin, ["-m", enModel, "-l", "en", "--port", "8084"]);
    }
  } else {
    console.log("[start-dev] whisper-en not found locally (run `node scripts/setup-models.mjs --asr` to enable English ASR)");
  }

  const preferredOrchPort = Number(process.env.ORCHESTRATOR_PORT ?? "3456");
  const { port: orchPort, alreadyRunning } = await resolveOrchestratorPort(preferredOrchPort);

  if (alreadyRunning) {
    console.log(`[start-dev] Voice RAG Orchestrator already running on :${orchPort}`);
  } else {
    launch(
      "orchestrator",
      "pnpm",
      ["--filter", "@voice-rag/orchestrator", "dev"],
      ROOT,
      {
        ORCHESTRATOR_PORT: String(orchPort),
        MODELS_DIR: path.join(ROOT, "models"),
        WHISPER_EN_URL: process.env.WHISPER_EN_URL ?? "http://127.0.0.1:8084",
        OPENVIKING_DB_PATH: path.join(ROOT, "data", "openviking-lancedb"),
        HF_CACHE_DIR: path.join(ROOT, "models", "hf-cache"),
        VAD_MODEL_PATH: path.join(ROOT, "models", "vad", "silero_vad.onnx"),
        MCP_SERVER_ENTRY: path.join(ROOT, "apps", "mcp-server", "dist", "index.js"),
      }
    );

    // Wait for Orchestrator /health so Vite proxy doesn't return empty 502s during cold startup
    let orchReady = false;
    for (let i = 0; i < 120; i++) {
      if (await isVoiceRagHealthy(orchPort)) {
        orchReady = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    if (!orchReady) {
      console.warn(
        `[start-dev] Orchestrator did not report healthy on :${orchPort} within 30s; starting web UI anyway.`
      );
    }
  }

  const webPort = Number(process.env.WEB_PORT ?? "4173");
  launch("web", "pnpm", ["--filter", "@voice-rag/web", "dev"], ROOT, {
    ORCHESTRATOR_PORT: String(orchPort),
    WEB_PORT: String(webPort),
  });

  console.log(`[start-dev] Voice RAG Bot UI: http://127.0.0.1:${webPort} | Orchestrator: http://127.0.0.1:${orchPort}`);
}

main().catch((err) => {
  console.error("[start-dev] Startup error:", err);
  shutdown();
});
