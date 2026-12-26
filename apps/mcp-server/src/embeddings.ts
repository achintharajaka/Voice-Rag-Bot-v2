import fs from "node:fs";
import path from "node:path";
import { env, pipeline } from "@huggingface/transformers";

export const BGE_M3_DIMENSIONS = 1024;

type FeatureExtractionPipeline = ((
  texts: string | string[],
  options?: { pooling?: "mean" | "cls" | "none"; normalize?: boolean }
) => Promise<{ data: Float32Array | number[]; dims: number[] }>) & {
  dispose?: () => Promise<void>;
};

export interface EmbeddingProvider {
  readonly mode: "bge_m3" | "hashed_fallback";
  init(): Promise<void>;
  reload?(): Promise<"bge_m3" | "hashed_fallback">;
  embed(text: string): Promise<number[]>;
  embedBatch(texts: string[]): Promise<number[][]>;
}

/**
 * Deterministic 1024-dim character n-gram + word projection vector.
 * Used only when BGE-M3 ONNX weights are unavailable (e.g., offline unit tests
 * before running `pnpm setup:models`), preserving LanceDB 1024-dim schema compatibility.
 */
export function computeDeterministicFallbackEmbedding(text: string): number[] {
  const vec = new Float32Array(BGE_M3_DIMENSIONS);
  const normalized = text.normalize("NFC").toLowerCase().trim();
  if (!normalized) {
    vec[0] = 1;
    return Array.from(vec);
  }

  const tokens = normalized.split(/\s+/).filter(Boolean);
  for (const token of tokens) {
    addFeature(vec, `w:${token}`, 2.0);
    const chars = Array.from(token);
    for (let n = 2; n <= 4; n++) {
      for (let i = 0; i <= chars.length - n; i++) {
        addFeature(vec, `g${n}:${chars.slice(i, i + n).join("")}`, 1.0);
      }
    }
  }

  let normSq = 0;
  for (let i = 0; i < vec.length; i++) {
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq) || 1;
  for (let i = 0; i < vec.length; i++) {
    vec[i] /= norm;
  }
  return Array.from(vec);
}

function addFeature(vec: Float32Array, feat: string, weight: number): void {
  let h1 = 2166136261;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < feat.length; i++) {
    const c = feat.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619);
    h2 ^= c + i;
    h2 = Math.imul(h2, 16777619);
  }
  const idx = (h1 >>> 0) % BGE_M3_DIMENSIONS;
  const sign = (h2 & 1) === 0 ? 1 : -1;
  vec[idx] += sign * weight;
}

export class MultilingualEmbeddingEngine implements EmbeddingProvider {
  private extractor: FeatureExtractionPipeline | null = null;
  private initPromise: Promise<void> | null = null;
  private cache = new Map<string, number[]>();
  private readonly maxCacheSize = 2048;
  public mode: "bge_m3" | "hashed_fallback" = "hashed_fallback";

  constructor(
    private readonly modelId: string,
    private readonly cacheDir: string,
    private readonly localOnly: boolean,
    private readonly disableRemoteDownload = false
  ) {}

  hasLocalCache(): boolean {
    if (this.disableRemoteDownload) return false;
    const modelDir = path.join(this.cacheDir, ...this.modelId.split("/"));
    const requiredFiles = [
      "config.json",
      "tokenizer.json",
      path.join("onnx", "model_quantized.onnx"),
    ];
    return requiredFiles.every((rel) => {
      const full = path.join(modelDir, rel);
      try {
        return fs.existsSync(full) && fs.statSync(full).size > 0;
      } catch {
        return false;
      }
    });
  }

  async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      if (this.disableRemoteDownload) {
        this.mode = "hashed_fallback";
        return;
      }

      // First-run simplicity: do not auto-download ~590 MB from HuggingFace on boot.
      // Load BGE-M3 only when already cached locally in models/hf-cache/.
      if (!this.hasLocalCache()) {
        this.extractor = null;
        this.mode = "hashed_fallback";
        console.error(
          `[MCP:Embeddings] ${this.modelId} not downloaded yet; using fast built-in local vectors (zero download).`
        );
        return;
      }

      env.cacheDir = this.cacheDir;
      env.localModelPath = this.cacheDir;
      env.allowRemoteModels = false;
      env.allowLocalModels = true;

      try {
        const pipe = await pipeline("feature-extraction", this.modelId, {
          dtype: "q8",
          local_files_only: true,
        });
        this.extractor = pipe as unknown as FeatureExtractionPipeline;
        this.mode = "bge_m3";
        console.error(`[MCP:Embeddings] Loaded ${this.modelId} (ONNX q8, local cache)`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(
          `[MCP:Embeddings] Falling back to deterministic n-gram vectors (${msg})`
        );
        this.extractor = null;
        this.mode = "hashed_fallback";
      }
    })();
    return this.initPromise;
  }

  async reload(): Promise<"bge_m3" | "hashed_fallback"> {
    if (this.extractor?.dispose) {
      await this.extractor.dispose().catch(() => undefined);
    }
    this.extractor = null;
    this.initPromise = null;
    this.cache.clear();
    await this.init();
    return this.mode;
  }

  async embed(text: string): Promise<number[]> {
    const key = text.trim();
    const cached = this.cache.get(key);
    if (cached) return cached;

    await this.init();
    let vector: number[];

    if (this.extractor) {
      const out = await this.extractor(key || " ", {
        pooling: "cls",
        normalize: true,
      });
      vector = Array.from(out.data.slice(0, BGE_M3_DIMENSIONS));
    } else {
      vector = computeDeterministicFallbackEmbedding(key);
    }

    if (this.cache.size >= this.maxCacheSize) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) this.cache.delete(firstKey);
    }
    this.cache.set(key, vector);
    return vector;
  }

  async embedBatch(texts: string[]): Promise<number[][]> {
    await this.init();
    if (!this.extractor) {
      return texts.map((t) => computeDeterministicFallbackEmbedding(t));
    }
    const BATCH_SIZE = 16;
    const results: number[][] = [];
    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const slice = texts.slice(i, i + BATCH_SIZE).map((t) => t.trim() || " ");
      try {
        const out = await this.extractor(slice, {
          pooling: "cls",
          normalize: true,
        });
        if (out.data && out.data.length >= slice.length * BGE_M3_DIMENSIONS) {
          for (let j = 0; j < slice.length; j++) {
            const startIdx = j * BGE_M3_DIMENSIONS;
            const vec = Array.from(out.data.slice(startIdx, startIdx + BGE_M3_DIMENSIONS));
            results.push(vec);
          }
          continue;
        }
      } catch {
        // Fallback to single-item inference if batch slice fails
      }
      for (const t of slice) {
        results.push(await this.embed(t));
      }
    }
    return results;
  }
}
