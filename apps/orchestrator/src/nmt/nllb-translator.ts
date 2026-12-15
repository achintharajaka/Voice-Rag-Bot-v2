import { env, pipeline } from "@huggingface/transformers";
import type { LangCode } from "@voice-rag/shared";

type TranslationPipeline = (
  text: string,
  options?: { src_lang: string; tgt_lang: string; max_new_tokens?: number }
) => Promise<{ translation_text: string }[]>;

export interface NmtResult {
  draftText: string;
  nllbMs: number;
  usedFallbackPassThrough: boolean;
}

export class NllbTranslator {
  private translator: TranslationPipeline | null = null;
  private initPromise: Promise<void> | null = null;
  public isReady = false;
  public lastError: string | null = null;

  constructor(
    private readonly modelId: string,
    private readonly dtype: string,
    private readonly cacheDir: string,
    private readonly localOnly: boolean
  ) {}

  async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      env.cacheDir = this.cacheDir;
      env.localModelPath = this.cacheDir;
      env.allowRemoteModels = !this.localOnly;
      env.allowLocalModels = true;

      try {
        const pipe = await pipeline("translation", this.modelId, {
          dtype: this.dtype as "q8" | "fp32" | "fp16" | "int8",
        });
        this.translator = pipe as unknown as TranslationPipeline;
        this.isReady = true;
        this.lastError = null;
        console.log(`[NMT] Loaded ${this.modelId} (${this.dtype})`);
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : String(err);
        this.isReady = false;
        console.warn(`[NMT] ${this.modelId} unavailable (${this.lastError})`);
      }
    })();
    return this.initPromise;
  }

  async translate(
    sourceText: string,
    srcLang: LangCode,
    tgtLang: LangCode
  ): Promise<NmtResult> {
    const start = performance.now();
    if (srcLang === tgtLang) {
      return {
        draftText: sourceText,
        nllbMs: 0,
        usedFallbackPassThrough: false,
      };
    }

    if (!this.translator && !this.initPromise) {
      await this.init();
    } else if (this.initPromise && !this.isReady && !this.lastError) {
      await this.initPromise;
    }

    if (!this.translator) {
      return {
        draftText: sourceText,
        nllbMs: Math.round(performance.now() - start),
        usedFallbackPassThrough: true,
      };
    }

    try {
      const output = await this.translator(sourceText, {
        src_lang: srcLang,
        tgt_lang: tgtLang,
        max_new_tokens: 160,
      });
      const text = output[0]?.translation_text?.trim() || sourceText;
      return {
        draftText: text,
        nllbMs: Math.round(performance.now() - start),
        usedFallbackPassThrough: false,
      };
    } catch (err) {
      console.error("[NMT] Translation failed:", err);
      return {
        draftText: sourceText,
        nllbMs: Math.round(performance.now() - start),
        usedFallbackPassThrough: true,
      };
    }
  }
}
