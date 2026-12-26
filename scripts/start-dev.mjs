#!/usr/bin/env node
/**
 * Unified zero-model, zero-Docker local launcher:
 * - Loads .env from project root if present (no error if missing)
 * - Auto-builds @voice-rag/shared & @voice-rag/mcp-server if dist outputs are missing
 * - Finds an available port for @voice-rag/orchestrator (default 3456)
 * - Starts @voice-rag/orchestrator (which also manages any installed Whisper servers via Settings)
 * - Starts @voice-rag/web (Vite React 19 dev server on :4173)
 * - Optionally opens the web UI in the default browser when --open is passed
 */
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");
const children = [];
let shuttingDown = false;
const shouldOpenBrowser = process.argv.includes("--open");

function loadDotEnvIfPresent() {
  const envPath = path.join(ROOT, ".env");
  if (!fs.existsSync(envPath)) return;
  try {
    const raw = fs.readFileSync(envPath, "utf8");
    for (const rawLine of raw.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch {
    // ignore malformed .env
  }
}

function ensureCorePackagesBuilt() {
  const sharedDist = path.join(ROOT, "packages", "shared", "dist", "index.js");
  const mcpDist = path.join(ROOT, "apps", "mcp-server", "dist", "index.js");

  if (!fs.existsSync(sharedDist)) {
    console.log("[start-dev] Building @voice-rag/shared for first run...");
    const tsbuild = path.join(ROOT, "packages", "shared", "tsconfig.tsbuildinfo");
    if (fs.existsSync(tsbuild)) fs.rmSync(tsbuild, { force: true });
    execFileSync("pnpm", ["--filter", "@voice-rag/shared", "build"], {
      cwd: ROOT,
      stdio: "inherit",
      shell: process.platform === "win32",
    });
  }

  if (!fs.existsSync(mcpDist)) {
    console.log("[start-dev] Building @voice-rag/mcp-server for first run...");
    execFileSync("pnpm", ["--filter", "@voice-rag/mcp-server", "build"], {
      cwd: ROOT,
      stdio: "inherit",
      shell: process.platform === "win32",
    });
  }
}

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

function openBrowserUrl(url) {
  try {
    if (process.platform === "win32") {
      spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
    } else if (process.platform === "darwin") {
      spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
    } else {
      spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
    }
  } catch {
    // non-fatal
  }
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

async function main() {
  loadDotEnvIfPresent();
  ensureCorePackagesBuilt();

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

  const webUrl = `http://127.0.0.1:${webPort}`;
  console.log(`[start-dev] Voice RAG Bot UI: ${webUrl} | Orchestrator: http://127.0.0.1:${orchPort}`);
  console.log("[start-dev] First run starts with zero heavy models and zero Docker.");
  console.log("[start-dev] Sign in at the web UI (default: superadmin@rag.lk / 12345678) to choose & download models/services.");

  if (shouldOpenBrowser) {
    setTimeout(() => openBrowserUrl(webUrl), 1800);
  }
}

main().catch((err) => {
  console.error("[start-dev] Startup error:", err);
  shutdown();
});
