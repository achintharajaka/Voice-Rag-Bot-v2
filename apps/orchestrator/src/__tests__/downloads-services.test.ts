import fs from "node:fs";
import fsp from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ModelDownloadManager } from "../models/download-manager.js";
import { NllbTranslator } from "../nmt/nllb-translator.js";
import {
  parseDockerPullLine,
  ServiceProcessManager,
  type DockerLayerState,
} from "../services/service-manager.js";

const tempDirs: string[] = [];

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

describe("ModelDownloadManager, Zero-Model Startup & ServiceProcessManager", () => {
  it("never downloads NLLB-200 remotely on startup when cache is empty", async () => {
    const cacheDir = await makeTempDir("voicerag-nmt-empty-");
    const nmt = new NllbTranslator(
      "Xenova/nllb-200-distilled-600M",
      "q8",
      cacheDir,
      false // even with HF_LOCAL_ONLY=false, boot must stay zero-download
    );
    expect(nmt.isCachedLocally()).toBe(false);
    await nmt.init();
    expect(nmt.isReady).toBe(false);
    expect(nmt.lastError).toMatch(/Not downloaded yet/i);

    const passthrough = await nmt.translate("Hello world", "eng_Latn", "sin_Sinh");
    expect(passthrough.usedFallbackPassThrough).toBe(true);
    expect(passthrough.draftText).toBe("Hello world");
  });

  it("supports downloading, pausing with Range resume, cancelling, and deleting models", async () => {
    const modelsDir = await makeTempDir("voicerag-dl-");
    const payload = Buffer.alloc(256 * 1024, 0x4a); // 256 KB
    const seenRanges: string[] = [];

    const server = http.createServer((req, res) => {
      const rangeHeader = req.headers.range;
      if (rangeHeader) {
        seenRanges.push(rangeHeader);
        const match = rangeHeader.match(/bytes=(\d+)-/);
        const start = match ? Number(match[1]) : 0;
        const chunk = payload.subarray(start);
        res.writeHead(206, {
          "Content-Type": "application/octet-stream",
          "Content-Range": `bytes ${start}-${payload.length - 1}/${payload.length}`,
          "Content-Length": String(chunk.length),
        });
        res.end(chunk);
        return;
      }

      res.writeHead(200, {
        "Content-Type": "application/octet-stream",
        "Content-Length": String(payload.length),
        "Accept-Ranges": "bytes",
      });
      // Stream slowly in slices so pause has time to intercept mid-flight
      let offset = 0;
      const timer = setInterval(() => {
        if (res.destroyed) {
          clearInterval(timer);
          return;
        }
        const nextEnd = Math.min(offset + 32 * 1024, payload.length);
        res.write(payload.subarray(offset, nextEnd));
        offset = nextEnd;
        if (offset >= payload.length) {
          clearInterval(timer);
          res.end();
        }
      }, 25);
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address() as { port: number };
    const testUrl = `http://127.0.0.1:${addr.port}/silero_vad.onnx`;
    const installedHooks: string[] = [];
    const deletedHooks: string[] = [];

    try {
      const mgr = new ModelDownloadManager(modelsDir, {
        onModelInstalled: (id) => {
          installedHooks.push(id);
        },
        onModelDeleted: (id) => {
          deletedHooks.push(id);
        },
        customFileSpecs: {
          silero_vad: {
            files: [
              {
                url: testUrl,
                relPath: path.join("vad", "silero_vad.onnx"),
                approxBytes: payload.length,
              },
            ],
          },
        },
      });

      expect(mgr.getState("silero_vad")?.status).toBe("not_installed");

      await mgr.startDownload("silero_vad");
      // Wait for at least one chunk before pausing
      await new Promise((r) => setTimeout(r, 95));
      const paused = mgr.pauseDownload("silero_vad");
      expect(paused?.status).toBe("paused");
      await new Promise((r) => setTimeout(r, 40));

      const partPath = path.join(modelsDir, "vad", "silero_vad.onnx.part");
      expect(fs.existsSync(partPath)).toBe(true);
      const partialSize = fs.statSync(partPath).size;
      expect(partialSize).toBeGreaterThan(0);
      expect(partialSize).toBeLessThan(payload.length);

      // Resume from partial bytes using Range header
      await mgr.startDownload("silero_vad");
      for (let i = 0; i < 40; i++) {
        if (mgr.getState("silero_vad")?.status === "installed") break;
        await new Promise((r) => setTimeout(r, 30));
      }

      const finalState = mgr.getState("silero_vad");
      expect(finalState?.status).toBe("installed");
      expect(finalState?.installedOnDisk).toBe(true);
      expect(seenRanges.some((r) => r.startsWith(`bytes=${partialSize}-`))).toBe(true);
      expect(installedHooks).toContain("silero_vad");

      const finalBytes = await fsp.readFile(path.join(modelsDir, "vad", "silero_vad.onnx"));
      expect(finalBytes.equals(payload)).toBe(true);

      // Delete cleanly
      const afterDelete = await mgr.deleteModel("silero_vad");
      expect(afterDelete?.status).toBe("not_installed");
      expect(afterDelete?.installedOnDisk).toBe(false);
      expect(deletedHooks).toContain("silero_vad");

      // Cancel discards .part file
      await mgr.startDownload("silero_vad");
      await new Promise((r) => setTimeout(r, 60));
      const cancelled = await mgr.cancelDownload("silero_vad");
      expect(cancelled?.status).toBe("not_installed");
      expect(fs.existsSync(partPath)).toBe(false);
    } finally {
      server.close();
    }
  });

  it("streams Ollama pull progress and supports deleting Ollama models", async () => {
    const modelsDir = await makeTempDir("voicerag-ollama-dl-");
    const mockFetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/pull")) {
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
          start(controller) {
            controller.enqueue(
              encoder.encode(
                JSON.stringify({
                  status: "pulling manifest",
                }) + "\n"
              )
            );
            controller.enqueue(
              encoder.encode(
                JSON.stringify({
                  status: "pulling abcdef",
                  digest: "sha256:111",
                  total: 1000,
                  completed: 500,
                }) + "\n"
              )
            );
            controller.enqueue(
              encoder.encode(
                JSON.stringify({
                  status: "pulling abcdef",
                  digest: "sha256:111",
                  total: 1000,
                  completed: 1000,
                }) + "\n"
              )
            );
            controller.enqueue(encoder.encode(JSON.stringify({ status: "success" }) + "\n"));
            controller.close();
          },
        });
        return new Response(stream, { status: 200 });
      }
      if (url.endsWith("/api/delete") && init?.method === "DELETE") {
        return new Response(JSON.stringify({ status: "ok" }), { status: 200 });
      }
      return new Response("Not found", { status: 404 });
    }) as typeof fetch;

    const mgr = new ModelDownloadManager(modelsDir, { fetchImpl: mockFetch });
    await mgr.startDownload("ollama:qwen2.5:3b-instruct-q4_K_M");
    for (let i = 0; i < 30; i++) {
      if (mgr.getState("ollama:qwen2.5:3b-instruct-q4_K_M")?.status === "installed") break;
      await new Promise((r) => setTimeout(r, 20));
    }

    const st = mgr.getState("ollama:qwen2.5:3b-instruct-q4_K_M");
    expect(st?.status).toBe("installed");
    expect(st?.percent).toBe(100);

    const removed = await mgr.deleteModel("ollama:qwen2.5:3b-instruct-q4_K_M");
    expect(removed?.status).toBe("not_installed");
  });

  it("parses Docker image pull progress and rejects non-allowlisted service IDs", async () => {
    const layers = new Map<string, DockerLayerState>();
    const p1 = parseDockerPullLine(
      "a1b2c3d4: Downloading [====>     ]  20MB/40MB",
      layers
    );
    expect(p1.downloadedBytes).toBe(20_000_000);
    expect(p1.totalBytes).toBe(40_000_000);
    expect(p1.percent).toBe(50);

    const p2 = parseDockerPullLine("a1b2c3d4: Pull complete", layers);
    expect(p2.downloadedBytes).toBe(40_000_000);
    expect(p2.percent).toBe(99);

    const rootDir = await makeTempDir("voicerag-svc-");
    const svcMgr = new ServiceProcessManager({
      workspaceRoot: rootDir,
      modelsDir: path.join(rootDir, "models"),
      ollamaHost: "http://127.0.0.1:59990",
    });

    await expect(svcMgr.startService("malicious; rm -rf /")).rejects.toThrow(
      /Unknown service ID/i
    );
    await expect(
      svcMgr.pullDockerService("bad_container" as unknown as "redis")
    ).rejects.toThrow(/Unknown Docker service/i);
  });
});
