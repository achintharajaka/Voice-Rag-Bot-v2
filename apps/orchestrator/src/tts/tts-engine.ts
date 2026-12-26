import fs from "node:fs";
import path from "node:path";
import sherpaOnnx from "sherpa-onnx-node";
import * as piperPhonemize from "piper-phonemize-node";
import type { LangCode, VoiceAvailability, VoiceGender } from "@voice-rag/shared";
import type { VoiceModelPaths } from "../config.js";

export interface TtsSynthesizedAudio {
  samples: Float32Array;
  sampleRate: number;
  genderUsed: VoiceGender;
}

interface LoadedVoice {
  tts: sherpaOnnx.OfflineTts;
  spec: VoiceModelPaths;
  gender: VoiceGender;
}

export class DualTtsEngine {
  private voices: Record<LangCode, Partial<Record<VoiceGender, LoadedVoice>>> = {
    sin_Sinh: {},
    tam_Taml: {},
    eng_Latn: {},
  };
  private initPromise: Promise<void> | null = null;

  constructor(
    private readonly voiceConfigs: Record<LangCode, Record<VoiceGender, VoiceModelPaths>>,
    private readonly numThreads = 4,
    private readonly modelsDir?: string
  ) {}

  private resolveCandidates(lang: LangCode, gender: VoiceGender): VoiceModelPaths[] {
    const primary = this.voiceConfigs[lang][gender];
    const candidates: VoiceModelPaths[] = [primary];

    if (this.modelsDir) {
      const ttsRoot = path.join(this.modelsDir, "tts");
      if (lang === "sin_Sinh" && gender === "female") {
        candidates.unshift({
          modelPath: path.join(ttsRoot, "si", "female", "si_LK-sinhala-medium.onnx"),
          tokensPath: path.join(ttsRoot, "si", "female", "tokens.txt"),
          mode: "piper",
          espeakVoice: "si",
        });
        candidates.push({
          modelPath: path.join(ttsRoot, "si", "si_LK-sinhala-medium.onnx"),
          tokensPath: path.join(ttsRoot, "si", "tokens.txt"),
          mode: "piper",
          espeakVoice: "si",
        });
      } else if (lang === "tam_Taml" && gender === "female") {
        candidates.unshift({
          modelPath: path.join(ttsRoot, "ta", "female", "ta_IN-HemaLatha-medium.onnx"),
          tokensPath: path.join(ttsRoot, "ta", "female", "tokens.txt"),
          mode: "piper",
          espeakVoice: "ta",
        });
        candidates.push({
          modelPath: path.join(ttsRoot, "ta", "model.onnx"),
          tokensPath: path.join(ttsRoot, "ta", "tokens.txt"),
          mode: "mms",
          espeakVoice: "ta",
        });
      }
    }
    return candidates;
  }

  async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      const tasks: Promise<void>[] = [];
      for (const lang of ["sin_Sinh", "tam_Taml", "eng_Latn"] as LangCode[]) {
        for (const gender of ["female", "male"] as VoiceGender[]) {
          tasks.push(
            this.reloadVoice(lang, gender).then(() => undefined)
          );
        }
      }
      await Promise.all(tasks);
    })();
    return this.initPromise;
  }

  async reloadVoice(lang: LangCode, gender: VoiceGender): Promise<boolean> {
    const candidates = this.resolveCandidates(lang, gender);
    for (const spec of candidates) {
      const loaded = await this.loadModel(lang, gender, spec);
      if (loaded) {
        this.voices[lang][gender] = loaded;
        return true;
      }
    }
    delete this.voices[lang][gender];
    return false;
  }

  unloadVoice(lang: LangCode, gender: VoiceGender): void {
    delete this.voices[lang][gender];
  }

  async reloadAll(): Promise<void> {
    this.initPromise = null;
    await this.init();
  }

  getStatus(): {
    ttsSi: boolean;
    ttsTa: boolean;
    ttsEn: boolean;
    ttsVoices: Record<LangCode, VoiceAvailability>;
  } {
    const ttsVoices: Record<LangCode, VoiceAvailability> = {
      sin_Sinh: {
        female: Boolean(this.voices.sin_Sinh.female),
        male: Boolean(this.voices.sin_Sinh.male),
      },
      tam_Taml: {
        female: Boolean(this.voices.tam_Taml.female),
        male: Boolean(this.voices.tam_Taml.male),
      },
      eng_Latn: {
        female: Boolean(this.voices.eng_Latn.female),
        male: Boolean(this.voices.eng_Latn.male),
      },
    };
    return {
      ttsSi: ttsVoices.sin_Sinh.female || ttsVoices.sin_Sinh.male,
      ttsTa: ttsVoices.tam_Taml.female || ttsVoices.tam_Taml.male,
      ttsEn: ttsVoices.eng_Latn.female || ttsVoices.eng_Latn.male,
      ttsVoices,
    };
  }

  private async loadModel(
    lang: LangCode,
    gender: VoiceGender,
    spec: VoiceModelPaths
  ): Promise<LoadedVoice | null> {
    if (!fs.existsSync(spec.modelPath) || !fs.existsSync(spec.tokensPath)) {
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
        `[TTS] Loaded ${lang} (${gender}, ${spec.mode}) @ ${tts.sampleRate} Hz`
      );
      return { tts, spec, gender };
    } catch (err) {
      console.error(`[TTS] Failed to load ${lang} (${gender}) model:`, err);
      return null;
    }
  }

  async synthesize(
    text: string,
    lang: LangCode,
    signal?: AbortSignal,
    preferredGender: VoiceGender = "female"
  ): Promise<TtsSynthesizedAudio | null> {
    if (signal?.aborted) return null;
    const cleaned = text.trim();
    if (!cleaned) return null;

    await this.init();
    if (signal?.aborted) return null;

    const langBucket = this.voices[lang];
    const fallbackGender: VoiceGender = preferredGender === "female" ? "male" : "female";
    const loaded = langBucket[preferredGender] ?? langBucket[fallbackGender];
    if (!loaded) return null;

    try {
      let audio: sherpaOnnx.GeneratedAudio;

      if (loaded.spec.mode === "piper") {
        const phonemeCodepoints = piperPhonemize
          .phonemize(cleaned, loaded.spec.espeakVoice)
          .filter((sentence) => sentence.length > 0);

        if (phonemeCodepoints.length === 0) return null;

        const generationConfig = new sherpaOnnx.GenerationConfig({
          phonemeCodepoints,
          sid: 0,
          speed: 1.0,
          silenceScale: 0.15,
        });

        audio = await loaded.tts.generateAsync({
          text: "",
          enableExternalBuffer: true,
          generationConfig,
        });
      } else {
        const mmsText = cleaned
          .replace(/[.,?!;:"'“”‘’()[\]{}।]/g, " ")
          .replace(/[\u0D80-\u0DFF]+/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        if (!mmsText) return null;
        audio = await loaded.tts.generateAsync({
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
        genderUsed: loaded.gender,
      };
    } catch (err) {
      console.error(`[TTS] Synthesis error (${lang}/${loaded.gender}):`, err);
      return null;
    }
  }
}
