import fs from "node:fs";
import sherpaOnnx from "sherpa-onnx-node";
import * as piperPhonemize from "piper-phonemize-node";
import type { LangCode } from "@voice-rag/shared";

export interface TtsSynthesizedAudio {
  samples: Float32Array;
  sampleRate: number;
}

export interface TtsModelSpec {
  modelPath: string;
  tokensPath: string;
  mode: "piper" | "mms";
  espeakVoice: "si" | "ta";
}

export class DualTtsEngine {
  private siTts: sherpaOnnx.OfflineTts | null = null;
  private taTts: sherpaOnnx.OfflineTts | null = null;
  private initPromise: Promise<void> | null = null;

  constructor(
    private readonly siSpec: TtsModelSpec,
    private readonly taSpec: TtsModelSpec,
    private readonly numThreads = 4
  ) {}

  async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      const [si, ta] = await Promise.all([
        this.loadModel("sin_Sinh", this.siSpec),
        this.loadModel("tam_Taml", this.taSpec),
      ]);
      this.siTts = si;
      this.taTts = ta;
    })();
    return this.initPromise;
  }

  getStatus(): { ttsSi: boolean; ttsTa: boolean } {
    return {
      ttsSi: this.siTts !== null,
      ttsTa: this.taTts !== null,
    };
  }

  private async loadModel(
    lang: LangCode,
    spec: TtsModelSpec
  ): Promise<sherpaOnnx.OfflineTts | null> {
    if (!fs.existsSync(spec.modelPath) || !fs.existsSync(spec.tokensPath)) {
      console.warn(
        `[TTS] ${lang} model missing (${spec.modelPath}); run pnpm setup:models to enable ${lang} voice.`
      );
      return null;
    }

    try {
      const tts = await sherpaOnnx.OfflineTts.createAsync({
        model: {
          vits: {
            model: spec.modelPath,
            tokens: spec.tokensPath,
          },
          numThreads: this.numThreads,
          debug: false,
          provider: "cpu",
        },
        maxNumSentences: 1,
      });
      console.log(
        `[TTS] Loaded ${lang} (${spec.mode}) @ ${tts.sampleRate} Hz`
      );
      return tts;
    } catch (err) {
      console.error(`[TTS] Failed to load ${lang} model:`, err);
      return null;
    }
  }

  async synthesize(
    text: string,
    lang: LangCode,
    signal?: AbortSignal
  ): Promise<TtsSynthesizedAudio | null> {
    if (signal?.aborted) return null;
    const cleaned = text.trim();
    if (!cleaned) return null;

    await this.init();
    if (signal?.aborted) return null;

    const tts = lang === "sin_Sinh" ? this.siTts : this.taTts;
    const spec = lang === "sin_Sinh" ? this.siSpec : this.taSpec;
    if (!tts) return null;

    try {
      let audio: sherpaOnnx.GeneratedAudio;

      if (spec.mode === "piper") {
        const phonemeCodepoints = piperPhonemize
          .phonemize(cleaned, spec.espeakVoice)
          .filter((sentence) => sentence.length > 0);

        if (phonemeCodepoints.length === 0) return null;

        const generationConfig = new sherpaOnnx.GenerationConfig({
          phonemeCodepoints,
          sid: 0,
          speed: 1.0,
          silenceScale: 0.15,
        });

        audio = await tts.generateAsync({
          text: "",
          enableExternalBuffer: true,
          generationConfig,
        });
      } else {
        // MMS-TTS character vocabularies omit punctuation and unsupported Indic blocks.
        const mmsText = cleaned
          .replace(/[.,?!;:"'“”‘’()[\]{}।]/g, " ")
          .replace(/[\u0D80-\u0DFF]+/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        if (!mmsText) return null;
        audio = await tts.generateAsync({
          text: mmsText,
          sid: 0,
          speed: 1.0,
          enableExternalBuffer: true,
        });
      }

      if (signal?.aborted || audio.samples.length === 0) return null;
      return {
        samples: new Float32Array(audio.samples),
        sampleRate: audio.sampleRate,
      };
    } catch (err) {
      console.error(`[TTS] Synthesis error (${lang}):`, err);
      return null;
    }
  }
}
