import { execFile } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import {
  MODEL_CATALOG,
  OLLAMA_RECOMMENDED_MODELS,
  type DownloadableModelId,
  type DownloadStatus,
  type LangCode,
  type ModelCatalogItem,
  type ModelDownloadState,
  type VoiceGender,
} from "@voice-rag/shared";
import { generatePiperTokensTxt, patchOnnxMetadata } from "./piper-utils.js";

const execFileAsync = promisify(execFile);

export interface ModelFileSpec {
  url: string;
  relPath: string;
  approxBytes?: number;
}

interface PiperMetaSpec {
  relDir: string;
  onnxFile: string;
  jsonFile: string;
  languageName: string;
  defaultEspeakVoice: string;
  langCode: LangCode;
  gender: VoiceGender;
}

interface InternalDownloadSpec {
  files: ModelFileSpec[];
  piperMeta?: PiperMetaSpec;
  extractZip?: {
    zipRelPath: string;
    destRelDir: string;
    variantMarker: "cpu" | "cuda";
  };
  legacyPaths?: string[];
  checkAllFilesPresent?: boolean;
}

const MB = 1024 * 1024;

function buildFileSpecs(): Record<DownloadableModelId, InternalDownloadSpec> {
  return {
    silero_vad: {
      files: [
        {
          url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx",
          relPath: path.join("vad", "silero_vad.onnx"),
          approxBytes: 2 * MB,
        },
      ],
    },
    whisper_bin_cpu: {
      files: [
        {
          url: "https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-x64.zip",
          relPath: path.join("bin", "whisper-bin-x64.zip"),
          approxBytes: 14 * MB,
        },
      ],
      extractZip: {
        zipRelPath: path.join("bin", "whisper-bin-x64.zip"),
        destRelDir: "bin",
        variantMarker: "cpu",
      },
    },
    whisper_bin_cuda: {
      files: [
        {
          url: "https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-win-cuda-12.4.0-x64.zip",
          relPath: path.join("bin", "whisper-bin-win-cuda-12.4.0-x64.zip"),
          approxBytes: 195 * MB,
        },
      ],
      extractZip: {
        zipRelPath: path.join("bin", "whisper-bin-win-cuda-12.4.0-x64.zip"),
        destRelDir: "bin",
        variantMarker: "cuda",
      },
    },
    whisper_si: {
      files: [
        {
          url: "https://huggingface.co/ceylonailabs/whisper-small-sinhala-ggml/resolve/main/ggml-small-sinhala-q8_0.bin",
          relPath: path.join("asr", "ggml-small-sinhala-q8_0.bin"),
          approxBytes: 264 * MB,
        },
      ],
    },
    whisper_ta: {
      files: [
        {
          url: "https://huggingface.co/Pomni/whisper-tamil-small-ggml-allquants/resolve/main/ggml-tamil-small-q5_1.bin",
          relPath: path.join("asr", "ggml-tamil-small-q5_1.bin"),
          approxBytes: 190 * MB,
        },
      ],
    },
    whisper_en: {
      files: [
        {
          url: "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.en-q5_1.bin",
          relPath: path.join("asr", "ggml-base.en-q5_1.bin"),
          approxBytes: 60 * MB,
        },
      ],
    },
    tts_si_female: {
      files: [
        {
          url: "https://huggingface.co/chan4lk/piper-tts-sinhala/resolve/main/si_LK-sinhala-medium.onnx",
          relPath: path.join("tts", "si", "female", "si_LK-sinhala-medium.onnx"),
          approxBytes: 63 * MB,
        },
        {
          url: "https://huggingface.co/chan4lk/piper-tts-sinhala/resolve/main/si_LK-sinhala-medium.onnx.json",
          relPath: path.join("tts", "si", "female", "si_LK-sinhala-medium.onnx.json"),
          approxBytes: 25 * 1024,
        },
      ],
      piperMeta: {
        relDir: path.join("tts", "si", "female"),
        onnxFile: "si_LK-sinhala-medium.onnx",
        jsonFile: "si_LK-sinhala-medium.onnx.json",
        languageName: "Sinhala",
        defaultEspeakVoice: "si",
        langCode: "sin_Sinh",
        gender: "female",
      },
      legacyPaths: [path.join("tts", "si", "si_LK-sinhala-medium.onnx")],
    },
    tts_si_male: {
      files: [
        {
          url: "https://huggingface.co/intellisr/sinhala-tts-piper-v1/resolve/main/model.onnx",
          relPath: path.join("tts", "si", "male", "model.onnx"),
          approxBytes: 63 * MB,
        },
        {
          url: "https://huggingface.co/intellisr/sinhala-tts-piper-v1/resolve/main/model.onnx.json",
          relPath: path.join("tts", "si", "male", "model.onnx.json"),
          approxBytes: 25 * 1024,
        },
      ],
      piperMeta: {
        relDir: path.join("tts", "si", "male"),
        onnxFile: "model.onnx",
        jsonFile: "model.onnx.json",
        languageName: "Sinhala",
        defaultEspeakVoice: "si",
        langCode: "sin_Sinh",
        gender: "male",
      },
    },
    tts_ta_female: {
      files: [
        {
          url: "https://huggingface.co/Jeyaram-K/piper-tamil-voices/resolve/main/ta_IN-HemaLatha-medium/ta_IN-HemaLatha-medium.onnx",
          relPath: path.join("tts", "ta", "female", "ta_IN-HemaLatha-medium.onnx"),
          approxBytes: 63 * MB,
        },
        {
          url: "https://huggingface.co/Jeyaram-K/piper-tamil-voices/resolve/main/ta_IN-HemaLatha-medium/ta_IN-HemaLatha-medium.onnx.json",
          relPath: path.join("tts", "ta", "female", "ta_IN-HemaLatha-medium.onnx.json"),
          approxBytes: 25 * 1024,
        },
      ],
      piperMeta: {
        relDir: path.join("tts", "ta", "female"),
        onnxFile: "ta_IN-HemaLatha-medium.onnx",
        jsonFile: "ta_IN-HemaLatha-medium.onnx.json",
        languageName: "Tamil",
        defaultEspeakVoice: "ta",
        langCode: "tam_Taml",
        gender: "female",
      },
    },
    tts_ta_male: {
      files: [
        {
          url: "https://huggingface.co/Jeyaram-K/piper-tamil-voices/resolve/main/ta_IN-ValluvarNeural-medium/ta_IN-ValluvarNeural-medium.onnx",
          relPath: path.join("tts", "ta", "male", "ta_IN-ValluvarNeural-medium.onnx"),
          approxBytes: 63 * MB,
        },
        {
          url: "https://huggingface.co/Jeyaram-K/piper-tamil-voices/resolve/main/ta_IN-ValluvarNeural-medium/ta_IN-ValluvarNeural-medium.onnx.json",
          relPath: path.join("tts", "ta", "male", "ta_IN-ValluvarNeural-medium.onnx.json"),
          approxBytes: 25 * 1024,
        },
      ],
      piperMeta: {
        relDir: path.join("tts", "ta", "male"),
        onnxFile: "ta_IN-ValluvarNeural-medium.onnx",
        jsonFile: "ta_IN-ValluvarNeural-medium.onnx.json",
        languageName: "Tamil",
        defaultEspeakVoice: "ta",
        langCode: "tam_Taml",
        gender: "male",
      },
    },
    tts_ta_mms: {
      files: [
        {
          url: "https://huggingface.co/willwade/mms-tts-multilingual-models-onnx/resolve/main/tam/model.onnx",
          relPath: path.join("tts", "ta", "model.onnx"),
          approxBytes: 105 * MB,
        },
        {
          url: "https://huggingface.co/willwade/mms-tts-multilingual-models-onnx/resolve/main/tam/tokens.txt",
          relPath: path.join("tts", "ta", "tokens.txt"),
          approxBytes: 12 * 1024,
        },
      ],
    },
    tts_en_female: {
      files: [
        {
          url: "https://huggingface.co/speaches-ai/piper-en_US-amy-medium/resolve/main/model.onnx",
          relPath: path.join("tts", "en", "female", "en_US-amy-medium.onnx"),
          approxBytes: 63 * MB,
        },
        {
          url: "https://huggingface.co/speaches-ai/piper-en_US-amy-medium/resolve/main/config.json",
          relPath: path.join("tts", "en", "female", "en_US-amy-medium.onnx.json"),
          approxBytes: 25 * 1024,
        },
      ],
      piperMeta: {
        relDir: path.join("tts", "en", "female"),
        onnxFile: "en_US-amy-medium.onnx",
        jsonFile: "en_US-amy-medium.onnx.json",
        languageName: "English",
        defaultEspeakVoice: "en-us",
        langCode: "eng_Latn",
        gender: "female",
      },
    },
    tts_en_male: {
      files: [
        {
          url: "https://huggingface.co/speaches-ai/piper-en_US-ryan-medium/resolve/main/model.onnx",
          relPath: path.join("tts", "en", "male", "en_US-ryan-medium.onnx"),
          approxBytes: 63 * MB,
        },
        {
          url: "https://huggingface.co/speaches-ai/piper-en_US-ryan-medium/resolve/main/config.json",
          relPath: path.join("tts", "en", "male", "en_US-ryan-medium.onnx.json"),
          approxBytes: 25 * 1024,
        },
      ],
      piperMeta: {
        relDir: path.join("tts", "en", "male"),
        onnxFile: "en_US-ryan-medium.onnx",
        jsonFile: "en_US-ryan-medium.onnx.json",
        languageName: "English",
        defaultEspeakVoice: "en-us",
        langCode: "eng_Latn",
        gender: "male",
      },
    },
    nllb_200: {
      checkAllFilesPresent: true,
      files: [
        {
          url: "https://huggingface.co/Xenova/nllb-200-distilled-600M/resolve/main/config.json",
          relPath: path.join("hf-cache", "Xenova", "nllb-200-distilled-600M", "config.json"),
          approxBytes: 1024,
        },
        {
          url: "https://huggingface.co/Xenova/nllb-200-distilled-600M/resolve/main/generation_config.json",
          relPath: path.join(
            "hf-cache",
            "Xenova",
            "nllb-200-distilled-600M",
            "generation_config.json"
          ),
          approxBytes: 512,
        },
        {
          url: "https://huggingface.co/Xenova/nllb-200-distilled-600M/resolve/main/tokenizer_config.json",
          relPath: path.join(
            "hf-cache",
            "Xenova",
            "nllb-200-distilled-600M",
            "tokenizer_config.json"
          ),
          approxBytes: 1024,
        },
        {
          url: "https://huggingface.co/Xenova/nllb-200-distilled-600M/resolve/main/special_tokens_map.json",
          relPath: path.join(
            "hf-cache",
            "Xenova",
            "nllb-200-distilled-600M",
            "special_tokens_map.json"
          ),
          approxBytes: 4096,
        },
        {
          url: "https://huggingface.co/Xenova/nllb-200-distilled-600M/resolve/main/quantize_config.json",
          relPath: path.join(
            "hf-cache",
            "Xenova",
            "nllb-200-distilled-600M",
            "quantize_config.json"
          ),
          approxBytes: 4096,
        },
        {
          url: "https://huggingface.co/Xenova/nllb-200-distilled-600M/resolve/main/tokenizer.json",
          relPath: path.join("hf-cache", "Xenova", "nllb-200-distilled-600M", "tokenizer.json"),
          approxBytes: 17 * MB,
        },
        {
          url: "https://huggingface.co/Xenova/nllb-200-distilled-600M/resolve/main/onnx/encoder_model_quantized.onnx",
          relPath: path.join(
            "hf-cache",
            "Xenova",
            "nllb-200-distilled-600M",
            "onnx",
            "encoder_model_quantized.onnx"
          ),
          approxBytes: 419 * MB,
        },
        {
          url: "https://huggingface.co/Xenova/nllb-200-distilled-600M/resolve/main/onnx/decoder_model_merged_quantized.onnx",
          relPath: path.join(
            "hf-cache",
            "Xenova",
            "nllb-200-distilled-600M",
            "onnx",
            "decoder_model_merged_quantized.onnx"
          ),
          approxBytes: 475 * MB,
        },
      ],
    },
    bge_m3: {
      checkAllFilesPresent: true,
      files: [
        {
          url: "https://huggingface.co/Xenova/bge-m3/resolve/main/config.json",
          relPath: path.join("hf-cache", "Xenova", "bge-m3", "config.json"),
          approxBytes: 1024,
        },
        {
          url: "https://huggingface.co/Xenova/bge-m3/resolve/main/tokenizer_config.json",
          relPath: path.join("hf-cache", "Xenova", "bge-m3", "tokenizer_config.json"),
          approxBytes: 2048,
        },
        {
          url: "https://huggingface.co/Xenova/bge-m3/resolve/main/special_tokens_map.json",
          relPath: path.join("hf-cache", "Xenova", "bge-m3", "special_tokens_map.json"),
          approxBytes: 1024,
        },
        {
          url: "https://huggingface.co/Xenova/bge-m3/resolve/main/quantize_config.json",
          relPath: path.join("hf-cache", "Xenova", "bge-m3", "quantize_config.json"),
          approxBytes: 1024,
        },
        {
          url: "https://huggingface.co/Xenova/bge-m3/resolve/main/tokenizer.json",
          relPath: path.join("hf-cache", "Xenova", "bge-m3", "tokenizer.json"),
          approxBytes: 17 * MB,
        },
        {
          url: "https://huggingface.co/Xenova/bge-m3/resolve/main/onnx/model_quantized.onnx",
          relPath: path.join("hf-cache", "Xenova", "bge-m3", "onnx", "model_quantized.onnx"),
          approxBytes: 570 * MB,
        },
      ],
    },
  };
}

interface ActiveJob {
  id: string;
  abortController: AbortController;
  intent: "running" | "pause" | "cancel";
}

interface PersistedMetaMap {
  totals: Record<string, number>;
}

export interface DownloadManagerHooks {
  onModelInstalled?: (id: string) => Promise<void> | void;
  onModelDeleted?: (id: string) => Promise<void> | void;
  isModelActiveInMemory?: (id: string) => boolean;
  onStateChanged?: (items: ModelDownloadState[]) => void;
  fetchImpl?: typeof fetch;
  ollamaHost?: string;
  maxConcurrent?: number;
  customFileSpecs?: Partial<Record<DownloadableModelId, InternalDownloadSpec>>;
}

function friendlyDownloadError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/ENOTFOUND|ECONNREFUSED|fetch failed|EAI_AGAIN|ETIMEDOUT/i.test(msg)) {
    return "Cannot reach download server. Check your internet connection or Ollama service and click Retry.";
  }
  if (/ENOSPC/i.test(msg)) {
    return "Not enough free disk space in the models folder.";
  }
  if (/EBUSY|EPERM/i.test(msg)) {
    return "File is currently in use by a running service. Stop the service in Settings and retry.";
  }
  return msg;
}

export class ModelDownloadManager {
  private readonly fileSpecs: Record<DownloadableModelId, InternalDownloadSpec>;
  private readonly catalogMap = new Map<string, ModelCatalogItem>(
    MODEL_CATALOG.map((c) => [c.id, c])
  );
  private readonly jobs = new Map<string, ActiveJob>();
  private readonly queue: string[] = [];
  private readonly states = new Map<string, ModelDownloadState>();
  private readonly fetchFn: typeof fetch;
  private readonly ollamaHost: string;
  private readonly maxConcurrent: number;
  private readonly metaPath: string;
  private persistedMeta: PersistedMetaMap = { totals: {} };
  private ollamaInstalledTags = new Set<string>();
  private lastEmitAt = 0;

  constructor(
    private readonly modelsDir: string,
    private readonly hooks: DownloadManagerHooks = {}
  ) {
    this.fileSpecs = {
      ...buildFileSpecs(),
      ...(hooks.customFileSpecs ?? {}),
    };
    this.fetchFn = hooks.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.ollamaHost = (hooks.ollamaHost ?? "http://127.0.0.1:11434").replace(/\/$/, "");
    this.maxConcurrent = hooks.maxConcurrent ?? 2;
    this.metaPath = path.join(this.modelsDir, ".download-meta.json");
    this.loadMetaSync();
    this.refreshDiskStatesSync();
  }

  private loadMetaSync(): void {
    try {
      if (fs.existsSync(this.metaPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.metaPath, "utf8")) as PersistedMetaMap;
        if (parsed && typeof parsed.totals === "object") {
          this.persistedMeta = { totals: { ...parsed.totals } };
        }
      }
    } catch {
      this.persistedMeta = { totals: {} };
    }
  }

  private async saveMeta(): Promise<void> {
    try {
      await fsp.mkdir(this.modelsDir, { recursive: true });
      await fsp.writeFile(this.metaPath, JSON.stringify(this.persistedMeta, null, 2), "utf8");
    } catch {
      // non-fatal
    }
  }

  setOllamaInstalledTags(tags: string[]): void {
    this.ollamaInstalledTags = new Set(tags);
  }

  private readWhisperBinVariant(): "cpu" | "cuda" | null {
    const markerPath = path.join(this.modelsDir, "bin", ".variant");
    try {
      if (fs.existsSync(markerPath)) {
        const v = fs.readFileSync(markerPath, "utf8").trim();
        if (v === "cpu" || v === "cuda") return v;
      }
    } catch {
      // ignore
    }
    const exeName = process.platform === "win32" ? "whisper-server.exe" : "whisper-server";
    if (fs.existsSync(path.join(this.modelsDir, "bin", exeName))) {
      return "cpu";
    }
    return null;
  }

  isModelInstalledOnDisk(id: DownloadableModelId): boolean {
    if (id === "whisper_bin_cpu" || id === "whisper_bin_cuda") {
      const exeName = process.platform === "win32" ? "whisper-server.exe" : "whisper-server";
      const exeExists = fs.existsSync(path.join(this.modelsDir, "bin", exeName));
      if (!exeExists) return false;
      const variant = this.readWhisperBinVariant();
      if (id === "whisper_bin_cuda") return variant === "cuda";
      return variant === "cpu" || variant === null;
    }

    const spec = this.fileSpecs[id];
    if (!spec) return false;

    const mainComplete = spec.files.every((f) => {
      const full = path.join(this.modelsDir, f.relPath);
      return fs.existsSync(full) && fs.statSync(full).size > 0;
    });
    if (mainComplete) {
      if (spec.piperMeta) {
        const tok = path.join(this.modelsDir, spec.piperMeta.relDir, "tokens.txt");
        return fs.existsSync(tok) && fs.statSync(tok).size > 0;
      }
      return true;
    }

    if (spec.legacyPaths?.length) {
      return spec.legacyPaths.some((rel) => {
        const full = path.join(this.modelsDir, rel);
        return fs.existsSync(full) && fs.statSync(full).size > 0;
      });
    }
    return false;
  }

  private measureDiskProgress(id: DownloadableModelId): {
    completedAndPartBytes: number;
    hasPart: boolean;
  } {
    const spec = this.fileSpecs[id];
    if (!spec) return { completedAndPartBytes: 0, hasPart: false };
    let total = 0;
    let hasPart = false;
    for (const f of spec.files) {
      const dest = path.join(this.modelsDir, f.relPath);
      const part = `${dest}.part`;
      try {
        if (fs.existsSync(dest)) {
          total += fs.statSync(dest).size;
        } else if (fs.existsSync(part)) {
          const sz = fs.statSync(part).size;
          if (sz > 0) hasPart = true;
          total += sz;
        }
      } catch {
        // ignore stat errors
      }
    }
    return { completedAndPartBytes: total, hasPart };
  }

  private refreshDiskStatesSync(): void {
    for (const item of MODEL_CATALOG) {
      const existing = this.states.get(item.id);
      if (existing && (existing.status === "downloading" || existing.status === "queued" || existing.status === "processing")) {
        continue;
      }
      const installed = this.isModelInstalledOnDisk(item.id);
      const { completedAndPartBytes, hasPart } = this.measureDiskProgress(item.id);
      const knownTotal = this.persistedMeta.totals[item.id] ?? item.estimatedBytes;

      let status: DownloadStatus = "not_installed";
      let downloadedBytes = 0;
      let percent = 0;

      if (installed) {
        status = "installed";
        downloadedBytes = completedAndPartBytes || knownTotal;
        percent = 100;
      } else if (hasPart) {
        status = "paused";
        downloadedBytes = completedAndPartBytes;
        percent = knownTotal > 0 ? Math.min(99, Math.round((downloadedBytes / knownTotal) * 1000) / 10) : 0;
      } else if (existing?.status === "error") {
        status = "error";
      }

      this.states.set(item.id, {
        id: item.id,
        kind: "model",
        name: item.name,
        category: item.category,
        status,
        downloadedBytes,
        totalBytes: installed ? downloadedBytes || knownTotal : knownTotal,
        percent,
        speedBytesPerSec: 0,
        etaSeconds: null,
        currentFile: existing?.currentFile,
        filesCompleted: installed ? this.fileSpecs[item.id].files.length : existing?.filesCompleted,
        filesTotal: this.fileSpecs[item.id].files.length,
        partBytesOnDisk: hasPart ? completedAndPartBytes : 0,
        installedOnDisk: installed,
        activeInMemory: this.hooks.isModelActiveInMemory?.(item.id) ?? installed,
        statusMessage: existing?.statusMessage,
        error: status === "error" ? existing?.error : undefined,
        updatedAt: Date.now(),
      });
    }
  }

  getAllStates(): ModelDownloadState[] {
    this.refreshDiskStatesSync();
    const out: ModelDownloadState[] = [];
    for (const item of MODEL_CATALOG) {
      const st = this.states.get(item.id);
      if (st) out.push({ ...st });
    }
    // Include active/paused/errored Ollama pull states too
    for (const [id, st] of this.states.entries()) {
      if (id.startsWith("ollama:")) {
        out.push({
          ...st,
          installedOnDisk: this.ollamaInstalledTags.has(id.slice("ollama:".length)) || st.installedOnDisk,
        });
      }
    }
    return out;
  }

  getState(id: string): ModelDownloadState | null {
    this.refreshDiskStatesSync();
    const st = this.states.get(id);
    return st ? { ...st } : null;
  }

  private emitStates(force = false): void {
    const now = Date.now();
    if (!force && now - this.lastEmitAt < 220) return;
    this.lastEmitAt = now;
    this.hooks.onStateChanged?.(this.getAllStates());
  }

  private ensureOllamaStateEntry(id: string): ModelDownloadState {
    const tag = id.slice("ollama:".length);
    const rec = OLLAMA_RECOMMENDED_MODELS.find((m) => m.tag === tag);
    const existing = this.states.get(id);
    if (existing) return existing;
    const created: ModelDownloadState = {
      id,
      kind: "ollama",
      name: rec ? `${rec.name} (${tag})` : `Ollama Model: ${tag}`,
      category: "llm",
      status: this.ollamaInstalledTags.has(tag) ? "installed" : "not_installed",
      downloadedBytes: 0,
      totalBytes: rec?.estimatedBytes ?? 0,
      percent: this.ollamaInstalledTags.has(tag) ? 100 : 0,
      speedBytesPerSec: 0,
      etaSeconds: null,
      partBytesOnDisk: 0,
      installedOnDisk: this.ollamaInstalledTags.has(tag),
      activeInMemory: this.ollamaInstalledTags.has(tag),
      updatedAt: Date.now(),
    };
    this.states.set(id, created);
    return created;
  }

  async startDownload(id: string): Promise<ModelDownloadState> {
    if (id.startsWith("ollama:")) {
      const tag = id.slice("ollama:".length).trim();
      if (!tag) throw new Error("Missing Ollama model tag.");
      const st = this.ensureOllamaStateEntry(id);
      if (this.jobs.has(id)) return { ...st };
      st.status = "queued";
      st.error = undefined;
      st.statusMessage = "Queued for Ollama pull...";
      st.updatedAt = Date.now();
      if (!this.queue.includes(id)) this.queue.push(id);
      this.emitStates(true);
      this.pumpQueue();
      return { ...st };
    }

    const catalogItem = this.catalogMap.get(id);
    if (!catalogItem) {
      throw new Error(`Unknown downloadable model ID: ${id}`);
    }

    const typedId = id as DownloadableModelId;
    if (this.isModelInstalledOnDisk(typedId)) {
      this.refreshDiskStatesSync();
      return { ...this.states.get(id)! };
    }

    // Automatically queue whisper binary on Windows when user selects a Whisper language model
    if (
      process.platform === "win32" &&
      (typedId === "whisper_si" || typedId === "whisper_ta" || typedId === "whisper_en") &&
      !this.isModelInstalledOnDisk("whisper_bin_cpu") &&
      !this.isModelInstalledOnDisk("whisper_bin_cuda") &&
      !this.jobs.has("whisper_bin_cpu") &&
      !this.jobs.has("whisper_bin_cuda") &&
      !this.queue.includes("whisper_bin_cpu")
    ) {
      await this.startDownload("whisper_bin_cpu");
    }

    if (this.jobs.has(id) || this.queue.includes(id)) {
      return { ...this.states.get(id)! };
    }

    this.refreshDiskStatesSync();
    const st = this.states.get(id)!;
    st.status = "queued";
    st.error = undefined;
    st.statusMessage =
      st.partBytesOnDisk > 0
        ? "Queued to resume download..."
        : "Queued for download...";
    st.updatedAt = Date.now();
    this.queue.push(id);
    this.emitStates(true);
    this.pumpQueue();
    return { ...st };
  }

  async startBatch(ids: string[]): Promise<ModelDownloadState[]> {
    const out: ModelDownloadState[] = [];
    for (const id of ids) {
      try {
        out.push(await this.startDownload(id));
      } catch {
        // skip unknown IDs safely
      }
    }
    return out;
  }

  pauseDownload(id: string): ModelDownloadState | null {
    const qIdx = this.queue.indexOf(id);
    if (qIdx >= 0) {
      this.queue.splice(qIdx, 1);
      const st = this.states.get(id);
      if (st) {
        st.status = "paused";
        st.speedBytesPerSec = 0;
        st.etaSeconds = null;
        st.statusMessage = "Paused by user";
        st.updatedAt = Date.now();
        this.emitStates(true);
        return { ...st };
      }
    }

    const job = this.jobs.get(id);
    if (job) {
      job.intent = "pause";
      job.abortController.abort();
      const st = this.states.get(id);
      if (st) {
        st.status = "paused";
        st.speedBytesPerSec = 0;
        st.etaSeconds = null;
        st.statusMessage = "Pausing (keeping partial bytes for resume)...";
        st.updatedAt = Date.now();
        this.emitStates(true);
        return { ...st };
      }
    }
    return this.getState(id);
  }

  async cancelDownload(id: string): Promise<ModelDownloadState | null> {
    const qIdx = this.queue.indexOf(id);
    if (qIdx >= 0) {
      this.queue.splice(qIdx, 1);
    }

    const job = this.jobs.get(id);
    if (job) {
      job.intent = "cancel";
      job.abortController.abort();
    }

    if (!id.startsWith("ollama:")) {
      const spec = this.fileSpecs[id as DownloadableModelId];
      if (spec) {
        for (const f of spec.files) {
          const part = path.join(this.modelsDir, `${f.relPath}.part`);
          await fsp.rm(part, { force: true }).catch(() => undefined);
        }
      }
    }

    const st = this.states.get(id);
    if (st) {
      const catalogItem = this.catalogMap.get(id);
      st.status = "not_installed";
      st.downloadedBytes = 0;
      st.partBytesOnDisk = 0;
      st.percent = 0;
      st.speedBytesPerSec = 0;
      st.etaSeconds = null;
      st.totalBytes = catalogItem?.estimatedBytes ?? st.totalBytes;
      st.error = undefined;
      st.statusMessage = "Download cancelled";
      st.updatedAt = Date.now();
      this.emitStates(true);
      return { ...st };
    }
    return null;
  }

  async deleteModel(id: string): Promise<ModelDownloadState | null> {
    await this.cancelDownload(id);

    if (id.startsWith("ollama:")) {
      const tag = id.slice("ollama:".length);
      const res = await this.fetchFn(`${this.ollamaHost}/api/delete`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: tag }),
      });
      if (!res.ok) {
        throw new Error(`Ollama returned HTTP ${res.status} removing ${tag}`);
      }
      this.ollamaInstalledTags.delete(tag);
      const st = this.ensureOllamaStateEntry(id);
      st.status = "not_installed";
      st.installedOnDisk = false;
      st.activeInMemory = false;
      st.downloadedBytes = 0;
      st.percent = 0;
      st.statusMessage = "Removed from Ollama";
      st.updatedAt = Date.now();
      this.emitStates(true);
      await this.hooks.onModelDeleted?.(id);
      return { ...st };
    }

    const typedId = id as DownloadableModelId;
    const spec = this.fileSpecs[typedId];
    if (!spec) throw new Error(`Unknown model ID: ${id}`);

    // Invoke pre-delete / post-delete hook so running Whisper/TTS/NMT releases file locks first
    await this.hooks.onModelDeleted?.(id);

    if (typedId === "whisper_bin_cpu" || typedId === "whisper_bin_cuda") {
      const binDir = path.join(this.modelsDir, "bin");
      await fsp.rm(binDir, { recursive: true, force: true });
    } else {
      for (const f of spec.files) {
        const dest = path.join(this.modelsDir, f.relPath);
        await fsp.rm(dest, { force: true }).catch(() => undefined);
        await fsp.rm(`${dest}.part`, { force: true }).catch(() => undefined);
      }
      if (spec.piperMeta) {
        await fsp
          .rm(path.join(this.modelsDir, spec.piperMeta.relDir, "tokens.txt"), {
            force: true,
          })
          .catch(() => undefined);
      }
      if (spec.legacyPaths?.length) {
        for (const rel of spec.legacyPaths) {
          await fsp.rm(path.join(this.modelsDir, rel), { force: true }).catch(() => undefined);
        }
      }
    }

    delete this.persistedMeta.totals[id];
    await this.saveMeta();
    this.refreshDiskStatesSync();
    this.emitStates(true);
    return this.getState(id);
  }

  pauseAll(): void {
    for (const id of [...this.queue]) {
      this.pauseDownload(id);
    }
    for (const id of [...this.jobs.keys()]) {
      this.pauseDownload(id);
    }
  }

  async resumeAll(): Promise<void> {
    this.refreshDiskStatesSync();
    for (const [id, st] of this.states.entries()) {
      if (st.status === "paused") {
        await this.startDownload(id);
      }
    }
  }

  async cancelAll(): Promise<void> {
    for (const id of [...this.queue]) {
      await this.cancelDownload(id);
    }
    for (const id of [...this.jobs.keys()]) {
      await this.cancelDownload(id);
    }
  }

  shutdownPauseAll(): void {
    for (const job of this.jobs.values()) {
      job.intent = "pause";
      job.abortController.abort();
    }
    this.queue.length = 0;
  }

  private pumpQueue(): void {
    while (this.jobs.size < this.maxConcurrent && this.queue.length > 0) {
      const nextId = this.queue.shift()!;
      if (this.jobs.has(nextId)) continue;
      const controller = new AbortController();
      const job: ActiveJob = {
        id: nextId,
        abortController: controller,
        intent: "running",
      };
      this.jobs.set(nextId, job);
      void this.executeJob(job);
    }
  }

  private async executeJob(job: ActiveJob): Promise<void> {
    try {
      if (job.id.startsWith("ollama:")) {
        await this.executeOllamaPull(job);
      } else {
        await this.executeModelFilesDownload(job);
      }
    } catch (err) {
      const st = this.states.get(job.id);
      if (job.intent === "pause") {
        if (st) {
          st.status = "paused";
          st.speedBytesPerSec = 0;
          st.etaSeconds = null;
          st.statusMessage = "Paused — resume anytime";
          st.updatedAt = Date.now();
        }
      } else if (job.intent === "cancel") {
        if (st) {
          st.status = "not_installed";
          st.downloadedBytes = 0;
          st.percent = 0;
          st.speedBytesPerSec = 0;
          st.etaSeconds = null;
          st.statusMessage = "Cancelled";
          st.updatedAt = Date.now();
        }
      } else if (st) {
        st.status = "error";
        st.speedBytesPerSec = 0;
        st.etaSeconds = null;
        st.error = friendlyDownloadError(err);
        st.statusMessage = st.error;
        st.updatedAt = Date.now();
      }
    } finally {
      this.jobs.delete(job.id);
      this.refreshDiskStatesSync();
      this.emitStates(true);
      this.pumpQueue();
    }
  }

  private async executeModelFilesDownload(job: ActiveJob): Promise<void> {
    const id = job.id as DownloadableModelId;
    const spec = this.fileSpecs[id];
    const catalogItem = this.catalogMap.get(id)!;
    const st = this.states.get(id)!;

    // Resolve per-file sizes (known from disk / previous metadata / approx)
    const fileTotals = new Map<string, number>();
    for (const f of spec.files) {
      const dest = path.join(this.modelsDir, f.relPath);
      if (fs.existsSync(dest) && fs.statSync(dest).size > 0) {
        fileTotals.set(f.relPath, fs.statSync(dest).size);
      } else {
        fileTotals.set(f.relPath, f.approxBytes ?? 0);
      }
    }

    const computeTotals = () => {
      let sum = 0;
      for (const v of fileTotals.values()) sum += v;
      return Math.max(sum, catalogItem.estimatedBytes);
    };

    st.status = "downloading";
    st.error = undefined;
    st.filesTotal = spec.files.length;
    st.filesCompleted = 0;
    st.totalBytes = this.persistedMeta.totals[id] ?? computeTotals();
    st.statusMessage = "Connecting to download mirror...";
    st.updatedAt = Date.now();
    this.emitStates(true);

    let completedFilesBytes = 0;
    for (let idx = 0; idx < spec.files.length; idx++) {
      if (job.abortController.signal.aborted) {
        throw new Error("Aborted");
      }

      const f = spec.files[idx]!;
      const destPath = path.join(this.modelsDir, f.relPath);
      const partPath = `${destPath}.part`;
      await fsp.mkdir(path.dirname(destPath), { recursive: true });

      if (fs.existsSync(destPath) && fs.statSync(destPath).size > 0) {
        const size = fs.statSync(destPath).size;
        fileTotals.set(f.relPath, size);
        completedFilesBytes += size;
        st.filesCompleted = idx + 1;
        continue;
      }

      let existingBytes = fs.existsSync(partPath) ? fs.statSync(partPath).size : 0;
      const headers: Record<string, string> = {};
      if (existingBytes > 0) {
        headers["Range"] = `bytes=${existingBytes}-`;
      }

      st.currentFile = path.basename(f.relPath);
      st.statusMessage = `Downloading ${st.currentFile} (${idx + 1}/${spec.files.length})...`;
      this.emitStates(true);

      let res = await this.fetchFn(f.url, {
        headers,
        redirect: "follow",
        signal: job.abortController.signal,
      });

      if (res.status === 416 && existingBytes > 0) {
        // Check if .part already matches full size or is stale
        await fsp.rm(partPath, { force: true }).catch(() => undefined);
        existingBytes = 0;
        res = await this.fetchFn(f.url, {
          redirect: "follow",
          signal: job.abortController.signal,
        });
      }

      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status} downloading ${f.url}`);
      }

      let fileExpectedTotal = f.approxBytes ?? 0;
      const isPartial = res.status === 206;
      if (isPartial) {
        const contentRange = res.headers.get("content-range");
        const match = contentRange?.match(/\/(\d+)$/);
        if (match) {
          fileExpectedTotal = Number(match[1]);
        } else {
          const cl = Number(res.headers.get("content-length") ?? "0");
          if (cl > 0) fileExpectedTotal = existingBytes + cl;
        }
      } else {
        // Server ignored Range or fresh 200 OK -> overwrite .part from byte 0
        existingBytes = 0;
        const cl = Number(res.headers.get("content-length") ?? "0");
        if (cl > 0) fileExpectedTotal = cl;
      }

      if (fileExpectedTotal > 0) {
        fileTotals.set(f.relPath, fileExpectedTotal);
        const aggregateTotal = computeTotals();
        this.persistedMeta.totals[id] = aggregateTotal;
        st.totalBytes = aggregateTotal;
        void this.saveMeta();
      }

      const writeStream = fs.createWriteStream(partPath, {
        flags: isPartial && existingBytes > 0 ? "a" : "w",
      });

      let fileDownloaded = existingBytes;
      let speedSampleBytes = 0;
      let speedWindowStart = Date.now();
      let smoothedSpeed = 0;

      const reader = res.body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (job.abortController.signal.aborted) {
            throw new Error("Aborted");
          }

          await new Promise<void>((resolve, reject) => {
            writeStream.write(value, (err) => (err ? reject(err) : resolve()));
          });

          fileDownloaded += value.byteLength;
          speedSampleBytes += value.byteLength;

          const now = Date.now();
          const elapsedMs = now - speedWindowStart;
          if (elapsedMs >= 450) {
            const instant = (speedSampleBytes / elapsedMs) * 1000;
            smoothedSpeed =
              smoothedSpeed === 0 ? instant : smoothedSpeed * 0.65 + instant * 0.35;
            speedSampleBytes = 0;
            speedWindowStart = now;
          }

          const aggDownloaded = completedFilesBytes + fileDownloaded;
          const aggTotal = Math.max(st.totalBytes, aggDownloaded);
          st.downloadedBytes = aggDownloaded;
          st.partBytesOnDisk = fileDownloaded;
          st.totalBytes = aggTotal;
          st.percent =
            aggTotal > 0
              ? Math.min(99.9, Math.round((aggDownloaded / aggTotal) * 1000) / 10)
              : 0;
          st.speedBytesPerSec = Math.round(smoothedSpeed);
          st.etaSeconds =
            smoothedSpeed > 1024 && aggTotal > aggDownloaded
              ? Math.ceil((aggTotal - aggDownloaded) / smoothedSpeed)
              : null;
          st.updatedAt = now;
          this.emitStates(false);
        }

        await new Promise<void>((resolve, reject) => {
          writeStream.end((err?: Error | null) => (err ? reject(err) : resolve()));
        });
      } catch (err) {
        await new Promise<void>((resolve) => {
          writeStream.close(() => resolve());
        });
        await reader.cancel().catch(() => undefined);
        if (job.intent === "cancel") {
          await fsp.rm(partPath, { force: true }).catch(() => undefined);
        }
        throw err;
      }

      await fsp.rename(partPath, destPath);
      const finalFileSize = fs.statSync(destPath).size;
      fileTotals.set(f.relPath, finalFileSize);
      completedFilesBytes += finalFileSize;
      st.filesCompleted = idx + 1;
    }

    // Post-download setup (Piper ONNX metadata / Zip extraction)
    if (spec.piperMeta) {
      st.status = "processing";
      st.speedBytesPerSec = 0;
      st.etaSeconds = null;
      st.statusMessage = "Configuring Piper ONNX voice metadata...";
      this.emitStates(true);

      const onnxPath = path.join(this.modelsDir, spec.piperMeta.relDir, spec.piperMeta.onnxFile);
      const jsonPath = path.join(this.modelsDir, spec.piperMeta.relDir, spec.piperMeta.jsonFile);
      const tokensPath = path.join(this.modelsDir, spec.piperMeta.relDir, "tokens.txt");
      const cfg = await generatePiperTokensTxt(jsonPath, tokensPath);
      await patchOnnxMetadata(onnxPath, {
        model_type: "vits",
        comment: "piper",
        language: spec.piperMeta.languageName,
        voice: cfg.espeak?.voice ?? spec.piperMeta.defaultEspeakVoice,
        version: 1,
        has_espeak: 1,
        has_g2pw: 0,
        n_speakers: cfg.num_speakers ?? 1,
        sample_rate: cfg.audio?.sample_rate ?? 22050,
      });
    }

    if (spec.extractZip) {
      st.status = "processing";
      st.speedBytesPerSec = 0;
      st.etaSeconds = null;
      st.statusMessage = "Extracting Whisper server binary...";
      this.emitStates(true);

      const zipPath = path.join(this.modelsDir, spec.extractZip.zipRelPath);
      const binDir = path.join(this.modelsDir, spec.extractZip.destRelDir);
      await fsp.mkdir(binDir, { recursive: true });

      if (process.platform === "win32") {
        await execFileAsync(
          "powershell",
          [
            "-NoProfile",
            "-Command",
            `Expand-Archive -Path '${zipPath.replace(/'/g, "''")}' -DestinationPath '${binDir.replace(/'/g, "''")}' -Force`,
          ],
          { timeout: 120_000 }
        );
      } else {
        await execFileAsync("unzip", ["-o", zipPath, "-d", binDir], { timeout: 120_000 });
      }

      const nestedRelease = path.join(binDir, "Release");
      if (fs.existsSync(nestedRelease)) {
        for (const entry of await fsp.readdir(nestedRelease)) {
          const target = path.join(binDir, entry);
          await fsp.rm(target, { recursive: true, force: true }).catch(() => undefined);
          await fsp.rename(path.join(nestedRelease, entry), target);
        }
        await fsp.rm(nestedRelease, { recursive: true, force: true }).catch(() => undefined);
      }
      await fsp.writeFile(
        path.join(binDir, ".variant"),
        spec.extractZip.variantMarker,
        "utf8"
      );
      await fsp.rm(zipPath, { force: true }).catch(() => undefined);
    }

    st.status = "installed";
    st.downloadedBytes = completedFilesBytes;
    st.totalBytes = completedFilesBytes || st.totalBytes;
    st.partBytesOnDisk = 0;
    st.percent = 100;
    st.speedBytesPerSec = 0;
    st.etaSeconds = 0;
    st.installedOnDisk = true;
    st.statusMessage = "Ready to use";
    st.updatedAt = Date.now();
    this.emitStates(true);

    await this.hooks.onModelInstalled?.(id);
    this.refreshDiskStatesSync();
    this.emitStates(true);
  }

  private async executeOllamaPull(job: ActiveJob): Promise<void> {
    const tag = job.id.slice("ollama:".length);
    const st = this.ensureOllamaStateEntry(job.id);
    st.status = "downloading";
    st.error = undefined;
    st.statusMessage = `Requesting ${tag} from Ollama...`;
    st.updatedAt = Date.now();
    this.emitStates(true);

    const res = await this.fetchFn(`${this.ollamaHost}/api/pull`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: tag, stream: true }),
      signal: job.abortController.signal,
    });

    if (!res.ok || !res.body) {
      throw new Error(`Ollama returned HTTP ${res.status} pulling ${tag}`);
    }

    const layerMap = new Map<string, { total: number; completed: number }>();
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let speedSampleBytes = 0;
    let speedWindowStart = Date.now();
    let lastCompletedSum = 0;
    let smoothedSpeed = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (job.abortController.signal.aborted) {
          throw new Error("Aborted");
        }

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          let evt: {
            status?: string;
            digest?: string;
            total?: number;
            completed?: number;
            error?: string;
          };
          try {
            evt = JSON.parse(line);
          } catch {
            continue;
          }

          if (evt.error) {
            throw new Error(evt.error);
          }

          if (evt.digest && typeof evt.total === "number" && evt.total > 0) {
            layerMap.set(evt.digest, {
              total: evt.total,
              completed: typeof evt.completed === "number" ? evt.completed : 0,
            });
          }

          let totalSum = 0;
          let completedSum = 0;
          for (const l of layerMap.values()) {
            totalSum += l.total;
            completedSum += l.completed;
          }

          const delta = Math.max(0, completedSum - lastCompletedSum);
          lastCompletedSum = completedSum;
          speedSampleBytes += delta;

          const now = Date.now();
          const elapsedMs = now - speedWindowStart;
          if (elapsedMs >= 450) {
            const instant = (speedSampleBytes / elapsedMs) * 1000;
            smoothedSpeed =
              smoothedSpeed === 0 ? instant : smoothedSpeed * 0.65 + instant * 0.35;
            speedSampleBytes = 0;
            speedWindowStart = now;
          }

          st.statusMessage = evt.status || "Pulling model...";
          if (totalSum > 0) {
            st.totalBytes = totalSum;
            st.downloadedBytes = completedSum;
            st.percent = Math.min(99.9, Math.round((completedSum / totalSum) * 1000) / 10);
            st.speedBytesPerSec = Math.round(smoothedSpeed);
            st.etaSeconds =
              smoothedSpeed > 1024 && totalSum > completedSum
                ? Math.ceil((totalSum - completedSum) / smoothedSpeed)
                : null;
          }
          st.updatedAt = now;
          this.emitStates(false);
        }
      }
    } catch (err) {
      await reader.cancel().catch(() => undefined);
      throw err;
    }

    this.ollamaInstalledTags.add(tag);
    st.status = "installed";
    st.installedOnDisk = true;
    st.activeInMemory = true;
    st.percent = 100;
    st.speedBytesPerSec = 0;
    st.etaSeconds = 0;
    st.statusMessage = "Installed in Ollama";
    st.updatedAt = Date.now();
    this.emitStates(true);
    await this.hooks.onModelInstalled?.(job.id);
  }
}
