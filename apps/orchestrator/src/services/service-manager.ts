import { execFile, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { promisify } from "node:util";
import {
  OPTIONAL_DOCKER_SERVICES,
  type DockerOverviewStatus,
  type ManagedServiceInfo,
  type OllamaModelSummary,
  type OllamaOverviewStatus,
  type OptionalDockerServiceId,
  type ServicesSnapshot,
  type SystemCapabilitiesSummary,
} from "@voice-rag/shared";

const execFileAsync = promisify(execFile);

interface WhisperServiceSpec {
  id: "whisper-si" | "whisper-ta" | "whisper-en";
  name: string;
  langTag: "si" | "ta" | "en";
  port: number;
  modelRelPath: string;
  description: string;
  whenNeeded: string;
}

const WHISPER_SERVICES: WhisperServiceSpec[] = [
  {
    id: "whisper-si",
    name: "Sinhala Speech Server (Whisper :8081)",
    langTag: "si",
    port: 8081,
    modelRelPath: path.join("asr", "ggml-small-sinhala-q8_0.bin"),
    description: "Offline Sinhala speech-to-text local server.",
    whenNeeded: "Needed when speaking Sinhala into your microphone offline.",
  },
  {
    id: "whisper-ta",
    name: "Tamil Speech Server (Whisper :8082)",
    langTag: "ta",
    port: 8082,
    modelRelPath: path.join("asr", "ggml-tamil-small-q5_1.bin"),
    description: "Offline Tamil speech-to-text local server.",
    whenNeeded: "Needed when speaking Tamil into your microphone offline.",
  },
  {
    id: "whisper-en",
    name: "English Speech Server (Whisper :8084)",
    langTag: "en",
    port: 8084,
    modelRelPath: path.join("asr", "ggml-base.en-q5_1.bin"),
    description: "Offline English speech-to-text local server.",
    whenNeeded: "Needed when speaking English into your microphone offline.",
  },
];

const DOCKER_ALLOWLIST = new Map(OPTIONAL_DOCKER_SERVICES.map((s) => [s.id, s]));

export interface DockerLayerState {
  state: "waiting" | "downloading" | "extracting" | "complete" | "exists";
  downloadedBytes: number;
  totalBytes: number;
}

export function parseSizeToBytes(raw: string): number {
  const m = raw.trim().match(/^([\d.]+)\s*(B|kB|KB|KiB|MB|MiB|GB|GiB)$/i);
  if (!m) return 0;
  const num = Number(m[1]);
  if (!Number.isFinite(num)) return 0;
  const unit = m[2]!.toLowerCase();
  if (unit === "b") return num;
  if (unit === "kb") return num * 1000;
  if (unit === "kib") return num * 1024;
  if (unit === "mb") return num * 1000 * 1000;
  if (unit === "mib") return num * 1024 * 1024;
  if (unit === "gb") return num * 1000 * 1000 * 1000;
  if (unit === "gib") return num * 1024 * 1024 * 1024;
  return num;
}

export function parseDockerPullLine(
  line: string,
  layers: Map<string, DockerLayerState>
): { percent: number; downloadedBytes: number; totalBytes: number; statusText: string } {
  const clean = line.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, "").trim();
  const layerMatch = clean.match(/^([a-f0-9]{6,20}):\s*(.+)$/i);
  if (layerMatch) {
    const layerId = layerMatch[1]!;
    const msg = layerMatch[2]!;
    const existing = layers.get(layerId) ?? {
      state: "waiting",
      downloadedBytes: 0,
      totalBytes: 0,
    };

    const sizeMatch = msg.match(/([\d.]+\s*(?:B|kB|KB|KiB|MB|MiB|GB|GiB))\s*\/\s*([\d.]+\s*(?:B|kB|KB|KiB|MB|MiB|GB|GiB))/i);
    if (/Downloading/i.test(msg)) {
      existing.state = "downloading";
      if (sizeMatch) {
        existing.downloadedBytes = parseSizeToBytes(sizeMatch[1]!);
        existing.totalBytes = Math.max(existing.downloadedBytes, parseSizeToBytes(sizeMatch[2]!));
      }
    } else if (/Extracting/i.test(msg)) {
      existing.state = "extracting";
      if (sizeMatch) {
        const tot = parseSizeToBytes(sizeMatch[2]!);
        if (tot > 0) {
          existing.totalBytes = tot;
          existing.downloadedBytes = tot;
        }
      }
    } else if (/Pull complete|Download complete/i.test(msg)) {
      existing.state = "complete";
      if (existing.totalBytes > 0) {
        existing.downloadedBytes = existing.totalBytes;
      }
    } else if (/Already exists/i.test(msg)) {
      existing.state = "exists";
    }
    layers.set(layerId, existing);
  }

  let downloadedBytes = 0;
  let totalBytes = 0;
  let completeLayers = 0;
  let trackedLayers = 0;

  for (const l of layers.values()) {
    if (l.state === "exists") {
      completeLayers++;
      trackedLayers++;
      continue;
    }
    trackedLayers++;
    if (l.state === "complete") completeLayers++;
    downloadedBytes += l.downloadedBytes;
    totalBytes += l.totalBytes;
  }

  let percent = 0;
  if (totalBytes > 0) {
    percent = Math.min(99, Math.round((downloadedBytes / totalBytes) * 1000) / 10);
  } else if (trackedLayers > 0) {
    percent = Math.min(99, Math.round((completeLayers / trackedLayers) * 100));
  }

  return {
    percent,
    downloadedBytes: Math.round(downloadedBytes),
    totalBytes: Math.round(totalBytes),
    statusText: clean || "Pulling container image...",
  };
}

function isPortOpen(port: number, host = "127.0.0.1"): Promise<boolean> {
  return new Promise((resolve) => {
    const sock = net.createConnection({ port, host });
    sock.setTimeout(350);
    sock.on("connect", () => {
      sock.destroy();
      resolve(true);
    });
    sock.on("error", () => resolve(false));
    sock.on("timeout", () => {
      sock.destroy();
      resolve(false);
    });
  });
}

async function checkHttpHealth(url: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 700);
  try {
    const res = await fetch(url, { signal: controller.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export interface ServiceManagerOptions {
  workspaceRoot: string;
  modelsDir: string;
  ollamaHost: string;
  onServicesChanged?: (snapshot: ServicesSnapshot) => void;
}

export class ServiceProcessManager {
  private readonly managedProcs = new Map<string, ChildProcess>();
  private readonly logs = new Map<string, string[]>();
  private readonly dockerPullProcs = new Map<string, ChildProcess>();
  private readonly dockerPullState = new Map<
    string,
    {
      pulling: boolean;
      paused: boolean;
      percent: number;
      downloadedBytes: number;
      totalBytes: number;
      statusText: string;
      error?: string;
    }
  >();
  private nvidiaGpuCached: boolean | null = null;
  private ollamaCliCached: boolean | null = null;
  private dockerCliCached: boolean | null = null;
  private lastEmitAt = 0;

  constructor(private readonly opts: ServiceManagerOptions) {}

  private appendLog(id: string, line: string): void {
    const clean = line.replace(/\x1b\[[0-9;]*[a-zA-Z]/g, "").trim();
    if (!clean) return;
    const arr = this.logs.get(id) ?? [];
    arr.push(clean);
    if (arr.length > 60) arr.splice(0, arr.length - 60);
    this.logs.set(id, arr);
  }

  private async emitUpdate(force = false): Promise<void> {
    const now = Date.now();
    if (!force && now - this.lastEmitAt < 300) return;
    this.lastEmitAt = now;
    if (this.opts.onServicesChanged) {
      const snap = await this.getSnapshot();
      this.opts.onServicesChanged(snap);
    }
  }

  private resolveWhisperBinary(): string | null {
    const exeName = process.platform === "win32" ? "whisper-server.exe" : "whisper-server";
    const localBin = path.join(this.opts.modelsDir, "bin", exeName);
    if (fs.existsSync(localBin)) return localBin;
    return null;
  }

  readWhisperHardware(): "cpu" | "cuda" {
    const marker = path.join(this.opts.modelsDir, "bin", ".variant");
    try {
      if (fs.existsSync(marker)) {
        const val = fs.readFileSync(marker, "utf8").trim();
        if (val === "cuda" || val === "cpu") return val;
      }
    } catch {
      // ignore
    }
    return "cpu";
  }

  async detectNvidiaGpu(): Promise<boolean> {
    if (this.nvidiaGpuCached !== null) return this.nvidiaGpuCached;
    try {
      const { stdout } = await execFileAsync("nvidia-smi", ["-L"], { timeout: 1500 });
      this.nvidiaGpuCached = /GPU \d+/i.test(stdout);
    } catch {
      this.nvidiaGpuCached = false;
    }
    return this.nvidiaGpuCached;
  }

  async getCapabilities(): Promise<SystemCapabilitiesSummary> {
    let diskFreeBytes: number | null = null;
    try {
      const target = fs.existsSync(this.opts.modelsDir)
        ? this.opts.modelsDir
        : this.opts.workspaceRoot;
      const stats = await fsp.statfs(target);
      diskFreeBytes = Number(stats.bavail) * Number(stats.bsize);
    } catch {
      diskFreeBytes = null;
    }
    const nvidiaGpuDetected = await this.detectNvidiaGpu();
    return {
      platform: process.platform,
      arch: process.arch,
      modelsDir: this.opts.modelsDir,
      diskFreeBytes,
      nvidiaGpuDetected,
    };
  }

  private async isOllamaCliInstalled(): Promise<boolean> {
    if (this.ollamaCliCached !== null) return this.ollamaCliCached;
    try {
      await execFileAsync("ollama", ["--version"], { timeout: 1500 });
      this.ollamaCliCached = true;
    } catch {
      this.ollamaCliCached = false;
    }
    return this.ollamaCliCached;
  }

  async getOllamaStatus(): Promise<OllamaOverviewStatus> {
    const host = this.opts.ollamaHost.replace(/\/$/, "");
    const cliInstalled = await this.isOllamaCliInstalled();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 900);
    try {
      const res = await fetch(`${host}/api/tags`, { signal: controller.signal });
      if (!res.ok) {
        return {
          cliInstalled,
          running: false,
          host,
          models: [],
          detail: `Ollama responded with HTTP ${res.status}`,
        };
      }
      const data = (await res.json()) as {
        models?: { name: string; size?: number; modified_at?: string }[];
      };
      const models: OllamaModelSummary[] = (data.models ?? []).map((m) => ({
        name: m.name,
        size: m.size ?? 0,
        modifiedAt: m.modified_at,
      }));
      return {
        cliInstalled: true,
        running: true,
        host,
        models,
        detail:
          models.length > 0
            ? `Running (${models.length} model${models.length === 1 ? "" : "s"} installed)`
            : "Running — no models downloaded yet",
      };
    } catch {
      return {
        cliInstalled,
        running: false,
        host,
        models: [],
        detail: cliInstalled
          ? "Ollama is installed on your PC but not running. Click Start Ollama."
          : "Ollama is optional. Install free from ollama.com only if you want offline local LLMs.",
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async getNativeServices(): Promise<ManagedServiceInfo[]> {
    const binPath = this.resolveWhisperBinary();
    const out: ManagedServiceInfo[] = [];

    for (const spec of WHISPER_SERVICES) {
      const modelPath = path.join(this.opts.modelsDir, spec.modelRelPath);
      const hasModel = fs.existsSync(modelPath) && fs.statSync(modelPath).size > 0;
      const missing: string[] = [];
      if (!binPath) missing.push("Whisper Engine Binary");
      if (!hasModel) missing.push(`${spec.name.split(" ")[0]} Whisper Model`);

      const managedProc = this.managedProcs.get(spec.id);
      const managedAlive = Boolean(managedProc && !managedProc.killed && managedProc.exitCode === null);
      const healthy = await checkHttpHealth(`http://127.0.0.1:${spec.port}/health`);
      const portBusy = healthy || (await isPortOpen(spec.port));

      let status: ManagedServiceInfo["status"] = "not_installed";
      let detail = "Not downloaded yet — download from Models & Downloads above.";
      if (healthy) {
        status = "running";
        detail = managedAlive
          ? `Running on port ${spec.port}`
          : `Running on port ${spec.port} (external process)`;
      } else if (managedAlive) {
        status = "starting";
        detail = `Loading model into memory on port ${spec.port}...`;
      } else if (missing.length === 0) {
        status = portBusy ? "error" : "stopped";
        detail = portBusy
          ? `Port ${spec.port} is occupied by another program`
          : `Model downloaded and ready to start on port ${spec.port}`;
      } else if (hasModel || binPath) {
        status = "not_installed";
        detail = `Missing: ${missing.join(", ")}`;
      }

      out.push({
        id: spec.id,
        kind: "native",
        name: spec.name,
        description: spec.description,
        whenNeeded: spec.whenNeeded,
        port: spec.port,
        portsText: `127.0.0.1:${spec.port}`,
        status,
        installed: missing.length === 0,
        canStart: missing.length === 0 && !healthy && !managedAlive,
        externalProcess: healthy && !managedAlive,
        detail,
        missingRequirements: missing.length > 0 ? missing : undefined,
        recentLogs: [...(this.logs.get(spec.id) ?? [])],
        updatedAt: Date.now(),
      });
    }

    const ollamaStatus = await this.getOllamaStatus();
    const managedOllama = this.managedProcs.get("ollama");
    const ollamaAlive = Boolean(managedOllama && !managedOllama.killed && managedOllama.exitCode === null);

    out.push({
      id: "ollama",
      kind: "native",
      name: "Ollama Local AI Server (:11434)",
      description: "Runs private AI chat models completely offline on your PC (zero Docker).",
      whenNeeded: "Needed only if you choose local offline AI instead of Cloud APIs (Gemini/OpenAI/etc.).",
      port: 11434,
      portsText: ollamaStatus.host,
      status: ollamaStatus.running
        ? "running"
        : ollamaAlive
          ? "starting"
          : ollamaStatus.cliInstalled
            ? "stopped"
            : "not_installed",
      installed: ollamaStatus.cliInstalled || ollamaStatus.running,
      canStart: ollamaStatus.cliInstalled && !ollamaStatus.running && !ollamaAlive,
      externalProcess: ollamaStatus.running && !ollamaAlive,
      detail: ollamaStatus.detail,
      recentLogs: [...(this.logs.get("ollama") ?? [])],
      updatedAt: Date.now(),
    });

    return out;
  }

  private getWindowsDockerDesktopPath(): string | null {
    if (process.platform !== "win32") return null;
    const candidates = [
      path.join(process.env["ProgramFiles"] ?? "C:\\Program Files", "Docker", "Docker", "Docker Desktop.exe"),
      "C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe",
    ];
    for (const c of candidates) {
      if (fs.existsSync(c)) return c;
    }
    return null;
  }

  private async isDockerCliInstalled(): Promise<boolean> {
    if (this.dockerCliCached !== null) return this.dockerCliCached;
    try {
      await execFileAsync("docker", ["--version"], { timeout: 1500 });
      this.dockerCliCached = true;
    } catch {
      this.dockerCliCached = false;
    }
    return this.dockerCliCached;
  }

  async getDockerOverview(): Promise<DockerOverviewStatus> {
    const cliInstalled = await this.isDockerCliInstalled();
    const desktopPath = this.getWindowsDockerDesktopPath();
    const composePath = path.join(this.opts.workspaceRoot, "docker-compose.yml");
    const composeFilePresent = fs.existsSync(composePath);

    let daemonRunning = false;
    let dockerInfoDetail = "Docker is optional and not installed. Browser Voice Chat & RAG work without Docker.";

    if (cliInstalled) {
      try {
        const { stdout } = await execFileAsync("docker", ["info", "--format", "{{.ServerVersion}}"], {
          timeout: 2200,
        });
        daemonRunning = true;
        dockerInfoDetail = `Docker Engine ${stdout.trim()} is running`;
      } catch (err) {
        daemonRunning = false;
        dockerInfoDetail = desktopPath
          ? "Docker Desktop is installed but not running. Click 'Start Docker Desktop' if you need optional SIP telephony containers."
          : err instanceof Error
            ? "Docker CLI is installed, but the Docker engine is not running."
            : "Docker daemon is not running.";
      }
    }

    const imageInstalledMap = new Map<string, boolean>();
    const containerStateMap = new Map<string, { running: boolean; statusText: string }>();

    if (daemonRunning) {
      await Promise.all(
        OPTIONAL_DOCKER_SERVICES.map(async (svc) => {
          try {
            await execFileAsync("docker", ["image", "inspect", svc.image], { timeout: 1500 });
            imageInstalledMap.set(svc.id, true);
          } catch {
            imageInstalledMap.set(svc.id, false);
          }
        })
      );

      if (composeFilePresent) {
        try {
          const { stdout } = await execFileAsync(
            "docker",
            [
              "compose",
              "-f",
              composePath,
              "--profile",
              "telephony",
              "--profile",
              "opensips",
              "ps",
              "-a",
              "--format",
              "json",
            ],
            { cwd: this.opts.workspaceRoot, timeout: 2500 }
          );
          const trimmed = stdout.trim();
          if (trimmed) {
            const items: { Service?: string; State?: string; Status?: string }[] = trimmed.startsWith("[")
              ? JSON.parse(trimmed)
              : trimmed
                  .split(/\r?\n/)
                  .map((l) => {
                    try {
                      return JSON.parse(l);
                    } catch {
                      return null;
                    }
                  })
                  .filter(Boolean);
            for (const c of items) {
              if (c.Service) {
                const stateLower = (c.State ?? "").toLowerCase();
                containerStateMap.set(c.Service, {
                  running: stateLower === "running",
                  statusText: c.Status || c.State || "unknown",
                });
              }
            }
          }
        } catch {
          // ignore compose ps errors when no containers created yet
        }
      }
    }

    const services: ManagedServiceInfo[] = OPTIONAL_DOCKER_SERVICES.map((svc) => {
      const pull = this.dockerPullState.get(svc.id);
      const imageReady = imageInstalledMap.get(svc.id) ?? false;
      const container = containerStateMap.get(svc.id);

      let status: ManagedServiceInfo["status"] = "unavailable";
      let detail = "Requires Docker Engine running (optional — skip unless using SIP telephony).";

      if (!cliInstalled) {
        status = "unavailable";
        detail = "Docker not installed (optional).";
      } else if (!daemonRunning) {
        status = "unavailable";
        detail = "Start Docker Desktop first to manage this container.";
      } else if (pull?.pulling) {
        status = "pulling";
        detail = pull.statusText || "Downloading Docker image...";
      } else if (container?.running) {
        status = "running";
        detail = `Running (${container.statusText})`;
      } else if (imageReady) {
        status = "stopped";
        detail = container
          ? `Stopped (${container.statusText})`
          : "Container image downloaded and ready to start.";
      } else if (pull?.paused) {
        status = "not_installed";
        detail = "Image pull paused — click Download Image to resume cached layers.";
      } else if (pull?.error) {
        status = "error";
        detail = pull.error;
      } else {
        status = "not_installed";
        detail = "Container image not downloaded yet.";
      }

      return {
        id: svc.id,
        kind: "docker",
        name: svc.name,
        description: svc.shortDescription,
        whenNeeded: svc.whenNeeded,
        portsText: svc.ports,
        status,
        installed: imageReady,
        canStart: daemonRunning && composeFilePresent && !container?.running && !pull?.pulling,
        detail,
        dockerImage: svc.image,
        dockerProfile: svc.profile,
        pullProgress: pull
          ? {
              percent: pull.percent,
              downloadedBytes: pull.downloadedBytes,
              totalBytes: pull.totalBytes,
              statusText: pull.statusText,
              paused: pull.paused,
            }
          : undefined,
        recentLogs: [...(this.logs.get(svc.id) ?? [])],
        updatedAt: Date.now(),
      };
    });

    return {
      cliInstalled,
      daemonRunning,
      desktopInstalled: Boolean(desktopPath),
      desktopPath: desktopPath ?? undefined,
      composeFilePresent,
      dockerInfoDetail,
      services,
    };
  }

  async getSnapshot(): Promise<ServicesSnapshot> {
    const [nativeServices, ollama, docker] = await Promise.all([
      this.getNativeServices(),
      this.getOllamaStatus(),
      this.getDockerOverview(),
    ]);
    return {
      nativeServices,
      ollama,
      docker,
      whisperHardware: this.readWhisperHardware(),
      platform: process.platform,
    };
  }

  async autoStartInstalledWhispers(): Promise<void> {
    const binPath = this.resolveWhisperBinary();
    if (!binPath) return;

    for (const spec of WHISPER_SERVICES) {
      const modelPath = path.join(this.opts.modelsDir, spec.modelRelPath);
      if (!fs.existsSync(modelPath) || fs.statSync(modelPath).size === 0) continue;
      if (await isPortOpen(spec.port)) continue;
      await this.startNativeService(spec.id).catch((err) => {
        console.warn(`[Services] Could not auto-start ${spec.id}:`, err);
      });
    }
  }

  async startService(id: string): Promise<ServicesSnapshot> {
    if (id === "docker-desktop") {
      const desktopPath = this.getWindowsDockerDesktopPath();
      if (!desktopPath) {
        throw new Error("Docker Desktop executable not found on this machine.");
      }
      const proc = spawn(desktopPath, [], {
        detached: true,
        stdio: "ignore",
      });
      proc.unref();
      return this.getSnapshot();
    }

    if (id === "whisper-si" || id === "whisper-ta" || id === "whisper-en" || id === "ollama") {
      await this.startNativeService(id);
      return this.getSnapshot();
    }

    if (DOCKER_ALLOWLIST.has(id as OptionalDockerServiceId)) {
      await this.startDockerService(id as OptionalDockerServiceId);
      return this.getSnapshot();
    }

    throw new Error(`Unknown service ID: ${id}`);
  }

  async stopService(id: string): Promise<ServicesSnapshot> {
    if (id === "whisper-si" || id === "whisper-ta" || id === "whisper-en" || id === "ollama") {
      await this.stopNativeService(id);
      return this.getSnapshot();
    }

    if (DOCKER_ALLOWLIST.has(id as OptionalDockerServiceId)) {
      await this.stopDockerService(id as OptionalDockerServiceId);
      return this.getSnapshot();
    }

    throw new Error(`Unknown service ID: ${id}`);
  }

  async restartService(id: string): Promise<ServicesSnapshot> {
    await this.stopService(id);
    await new Promise((r) => setTimeout(r, 300));
    return this.startService(id);
  }

  async startNativeService(
    id: "whisper-si" | "whisper-ta" | "whisper-en" | "ollama"
  ): Promise<void> {
    if (id === "ollama") {
      const status = await this.getOllamaStatus();
      if (status.running) return;
      if (!status.cliInstalled) {
        throw new Error("Ollama is not installed on this computer.");
      }
      const proc = spawn("ollama", ["serve"], {
        cwd: this.opts.workspaceRoot,
        stdio: ["ignore", "pipe", "pipe"],
      });
      this.managedProcs.set("ollama", proc);
      proc.stdout?.on("data", (d) => this.appendLog("ollama", String(d)));
      proc.stderr?.on("data", (d) => this.appendLog("ollama", String(d)));
      proc.on("exit", () => {
        this.managedProcs.delete("ollama");
        void this.emitUpdate(true);
      });
      for (let i = 0; i < 20; i++) {
        if ((await this.getOllamaStatus()).running) break;
        await new Promise((r) => setTimeout(r, 250));
      }
      await this.emitUpdate(true);
      return;
    }

    const spec = WHISPER_SERVICES.find((s) => s.id === id);
    if (!spec) throw new Error(`Unknown Whisper service ${id}`);
    const binPath = this.resolveWhisperBinary();
    if (!binPath) {
      throw new Error("Whisper server binary is not installed yet. Download it in Settings first.");
    }
    const modelPath = path.join(this.opts.modelsDir, spec.modelRelPath);
    if (!fs.existsSync(modelPath)) {
      throw new Error(`Model file missing for ${spec.name}. Download it in Settings first.`);
    }
    if (await checkHttpHealth(`http://127.0.0.1:${spec.port}/health`)) {
      return;
    }
    if (this.managedProcs.has(id)) {
      return;
    }

    const proc = spawn(
      binPath,
      ["-m", modelPath, "-l", spec.langTag, "--host", "127.0.0.1", "--port", String(spec.port)],
      {
        cwd: path.dirname(binPath),
        stdio: ["ignore", "pipe", "pipe"],
      }
    );
    this.managedProcs.set(id, proc);
    this.appendLog(id, `Starting ${spec.name} on port ${spec.port}...`);
    proc.stdout?.on("data", (d) => {
      for (const line of String(d).split(/\r?\n/)) this.appendLog(id, line);
    });
    proc.stderr?.on("data", (d) => {
      for (const line of String(d).split(/\r?\n/)) this.appendLog(id, line);
    });
    proc.on("exit", (code) => {
      this.managedProcs.delete(id);
      this.appendLog(id, `Exited with code ${code ?? "null"}`);
      void this.emitUpdate(true);
    });

    await this.emitUpdate(true);
    for (let i = 0; i < 30; i++) {
      if (await checkHttpHealth(`http://127.0.0.1:${spec.port}/health`)) break;
      if (!this.managedProcs.has(id)) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    await this.emitUpdate(true);
  }

  async stopNativeService(
    id: "whisper-si" | "whisper-ta" | "whisper-en" | "ollama"
  ): Promise<void> {
    const proc = this.managedProcs.get(id);
    if (proc && proc.pid) {
      await this.killProcTree(proc);
      this.managedProcs.delete(id);
      this.appendLog(id, "Stopped by user");
      await this.emitUpdate(true);
      return;
    }
    await this.emitUpdate(true);
  }

  async stopWhisperServicesUsingModel(modelId: string): Promise<void> {
    if (modelId === "whisper_bin_cpu" || modelId === "whisper_bin_cuda") {
      await Promise.all([
        this.stopNativeService("whisper-si"),
        this.stopNativeService("whisper-ta"),
        this.stopNativeService("whisper-en"),
      ]);
      return;
    }
    if (modelId === "whisper_si") await this.stopNativeService("whisper-si");
    if (modelId === "whisper_ta") await this.stopNativeService("whisper-ta");
    if (modelId === "whisper_en") await this.stopNativeService("whisper-en");
  }

  async pullDockerService(id: OptionalDockerServiceId): Promise<ServicesSnapshot> {
    const spec = DOCKER_ALLOWLIST.get(id);
    if (!spec) throw new Error(`Unknown Docker service: ${id}`);
    if (this.dockerPullProcs.has(id)) return this.getSnapshot();

    const overview = await this.getDockerOverview();
    if (!overview.daemonRunning) {
      throw new Error("Docker engine is not running. Start Docker Desktop first.");
    }

    const layers = new Map<string, DockerLayerState>();
    this.dockerPullState.set(id, {
      pulling: true,
      paused: false,
      percent: 0,
      downloadedBytes: 0,
      totalBytes: spec.estimatedBytes,
      statusText: `Pulling ${spec.image}...`,
    });
    this.appendLog(id, `docker pull ${spec.image}`);

    const proc = spawn("docker", ["pull", spec.image], {
      cwd: this.opts.workspaceRoot,
      stdio: ["ignore", "pipe", "pipe"],
    });
    this.dockerPullProcs.set(id, proc);
    await this.emitUpdate(true);

    const handleChunk = (chunk: Buffer) => {
      for (const line of chunk.toString("utf8").split(/[\r\n]+/)) {
        if (!line.trim()) continue;
        this.appendLog(id, line);
        const parsed = parseDockerPullLine(line, layers);
        const prev = this.dockerPullState.get(id);
        if (prev && prev.pulling) {
          this.dockerPullState.set(id, {
            ...prev,
            percent: parsed.percent,
            downloadedBytes: parsed.downloadedBytes,
            totalBytes: parsed.totalBytes || spec.estimatedBytes,
            statusText: parsed.statusText,
          });
        }
      }
      void this.emitUpdate(false);
    };

    proc.stdout?.on("data", handleChunk);
    proc.stderr?.on("data", handleChunk);

    proc.on("exit", (code, signal) => {
      this.dockerPullProcs.delete(id);
      const prev = this.dockerPullState.get(id);
      if (prev?.paused || signal === "SIGTERM" || signal === "SIGKILL") {
        this.dockerPullState.set(id, {
          ...(prev ?? {
            percent: 0,
            downloadedBytes: 0,
            totalBytes: spec.estimatedBytes,
          }),
          pulling: false,
          paused: true,
          statusText: "Image pull paused",
        });
      } else if (code === 0) {
        this.dockerPullState.delete(id);
        this.appendLog(id, `Image ${spec.image} downloaded cleanly`);
      } else {
        this.dockerPullState.set(id, {
          pulling: false,
          paused: false,
          percent: prev?.percent ?? 0,
          downloadedBytes: prev?.downloadedBytes ?? 0,
          totalBytes: prev?.totalBytes ?? spec.estimatedBytes,
          statusText: "Image pull failed",
          error: `docker pull exited with code ${code}`,
        });
      }
      void this.emitUpdate(true);
    });

    return this.getSnapshot();
  }

  async stopPullDockerService(id: OptionalDockerServiceId): Promise<ServicesSnapshot> {
    if (!DOCKER_ALLOWLIST.has(id)) throw new Error(`Unknown Docker service: ${id}`);
    const proc = this.dockerPullProcs.get(id);
    const prev = this.dockerPullState.get(id);
    if (prev) {
      this.dockerPullState.set(id, {
        ...prev,
        pulling: false,
        paused: true,
        statusText: "Pull paused by user",
      });
    }
    if (proc) {
      await this.killProcTree(proc);
      this.dockerPullProcs.delete(id);
    }
    return this.getSnapshot();
  }

  private async runDockerCompose(
    id: OptionalDockerServiceId,
    composeArgs: string[]
  ): Promise<void> {
    const composePath = path.join(this.opts.workspaceRoot, "docker-compose.yml");
    if (!fs.existsSync(composePath)) {
      throw new Error("docker-compose.yml not found in project root.");
    }
    const args = [
      "compose",
      "-f",
      composePath,
      "--profile",
      "telephony",
      "--profile",
      "opensips",
      ...composeArgs,
    ];
    this.appendLog(id, `docker ${args.join(" ")}`);
    const { stdout, stderr } = await execFileAsync("docker", args, {
      cwd: this.opts.workspaceRoot,
      timeout: 180_000,
    });
    for (const line of `${stdout}\n${stderr}`.split(/\r?\n/)) {
      this.appendLog(id, line);
    }
  }

  async startDockerService(id: OptionalDockerServiceId): Promise<void> {
    if (!DOCKER_ALLOWLIST.has(id)) throw new Error(`Unknown Docker service: ${id}`);
    await this.runDockerCompose(id, ["up", "-d", id]);
    await this.emitUpdate(true);
  }

  async stopDockerService(id: OptionalDockerServiceId): Promise<void> {
    if (!DOCKER_ALLOWLIST.has(id)) throw new Error(`Unknown Docker service: ${id}`);
    await this.runDockerCompose(id, ["stop", id]);
    await this.emitUpdate(true);
  }

  async removeDockerService(
    id: OptionalDockerServiceId,
    removeImage = false
  ): Promise<ServicesSnapshot> {
    const spec = DOCKER_ALLOWLIST.get(id);
    if (!spec) throw new Error(`Unknown Docker service: ${id}`);
    await this.runDockerCompose(id, ["rm", "-f", "-s", id]).catch(() => undefined);
    if (removeImage) {
      await execFileAsync("docker", ["rmi", spec.image], { timeout: 60_000 }).catch(
        () => undefined
      );
    }
    this.dockerPullState.delete(id);
    await this.emitUpdate(true);
    return this.getSnapshot();
  }

  private async killProcTree(proc: ChildProcess): Promise<void> {
    if (!proc.pid) return;
    try {
      if (process.platform === "win32") {
        await execFileAsync("taskkill", ["/PID", String(proc.pid), "/T", "/F"], {
          timeout: 5000,
        }).catch(() => undefined);
      } else {
        proc.kill("SIGTERM");
      }
    } catch {
      // already exited
    }
  }

  async stopAllManagedProcesses(): Promise<void> {
    for (const proc of this.dockerPullProcs.values()) {
      await this.killProcTree(proc);
    }
    this.dockerPullProcs.clear();
    for (const proc of this.managedProcs.values()) {
      await this.killProcTree(proc);
    }
    this.managedProcs.clear();
  }
}
