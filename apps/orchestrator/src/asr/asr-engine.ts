import {
  cleanWhisperTranscript,
  detectScript,
  encodeWav16kMono,
  resolveTurnTargetLanguage,
  type ChannelMode,
  type InteractionMode,
  type LangCode,
  type ReplyLanguageMode,
} from "@voice-rag/shared";

export interface AsrTranscription {
  text: string;
  srcLang: LangCode;
  tgtLang: LangCode;
  confidence: number;
  asrMs: number;
  provider: "whisper_cpp" | "onnx_fallback";
}

interface WhisperCppSegment {
  avg_logprob?: number;
  no_speech_prob?: number;
}

interface WhisperCppVerboseResponse {
  text?: string;
  language?: string;
  segments?: WhisperCppSegment[];
}

export class AsrEngine {
  private whisperSiStatus: "ready" | "onnx_fallback" | "offline" = "offline";
  private whisperTaStatus: "ready" | "onnx_fallback" | "offline" = "offline";
  private whisperEnStatus: "ready" | "shared_multilingual" | "onnx_fallback" | "offline" =
    "offline";
  private onnxFallbackPipe:
    | ((audio: Float32Array, opts?: Record<string, unknown>) => Promise<{ text: string }>)
    | null = null;
  private onnxInitAttempted = false;

  constructor(
    private readonly whisperSiUrl: string,
    private readonly whisperTaUrl: string,
    private readonly whisperEnUrl: string | undefined,
    private readonly timeoutMs: number,
    private readonly enableOnnxFallback: boolean
  ) {}

  async refreshHealth(): Promise<{
    whisperSi: "ready" | "onnx_fallback" | "offline";
    whisperTa: "ready" | "onnx_fallback" | "offline";
    whisperEn: "ready" | "shared_multilingual" | "onnx_fallback" | "offline";
  }> {
    const [siOk, taOk, enDedicatedOk] = await Promise.all([
      this.checkWhisperServer(this.whisperSiUrl),
      this.checkWhisperServer(this.whisperTaUrl),
      this.whisperEnUrl ? this.checkWhisperServer(this.whisperEnUrl) : Promise.resolve(false),
    ]);
    this.whisperSiStatus = siOk
      ? "ready"
      : this.enableOnnxFallback
        ? "onnx_fallback"
        : "offline";
    this.whisperTaStatus = taOk
      ? "ready"
      : this.enableOnnxFallback
        ? "onnx_fallback"
        : "offline";
    this.whisperEnStatus = enDedicatedOk
      ? "ready"
      : siOk || taOk
        ? "shared_multilingual"
        : this.enableOnnxFallback
          ? "onnx_fallback"
          : "offline";
    return {
      whisperSi: this.whisperSiStatus,
      whisperTa: this.whisperTaStatus,
      whisperEn: this.whisperEnStatus,
    };
  }

  private async checkWhisperServer(baseUrl: string): Promise<boolean> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 800);
    try {
      const res = await fetch(`${baseUrl.replace(/\/$/, "")}/health`, {
        signal: controller.signal,
      });
      return res.ok;
    } catch {
      try {
        const res = await fetch(baseUrl, { signal: controller.signal });
        return res.status < 500;
      } catch {
        return false;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  private getUrlAndLangTag(role: LangCode): { url: string; langTag: "si" | "ta" | "en" } {
    if (role === "sin_Sinh") return { url: this.whisperSiUrl, langTag: "si" };
    if (role === "tam_Taml") return { url: this.whisperTaUrl, langTag: "ta" };
    return {
      url: this.whisperEnUrl ?? this.whisperSiUrl,
      langTag: "en",
    };
  }

  async transcribeUtterance(
    samples: Float32Array,
    configuredRole: LangCode,
    targetLang: LangCode | undefined,
    channelMode: ChannelMode,
    interactionMode: InteractionMode = "translate",
    replyLangMode: ReplyLanguageMode = "auto"
  ): Promise<AsrTranscription | null> {
    const start = performance.now();
    const wavBytes = encodeWav16kMono(samples, 16000);

    if (channelMode === "dual") {
      if (configuredRole === "eng_Latn") {
        // Prefer dedicated English Whisper (:8084) so Sinhala-only ggml-small-sinhala never transliterates English into Sinhala glyphs.
        if (this.whisperEnUrl) {
          const enResult = await this.callWhisperCpp(this.whisperEnUrl, wavBytes, "en");
          const cleanEn = enResult ? cleanWhisperTranscript(enResult.text) : "";
          if (enResult && cleanEn) {
            const tgt = resolveTurnTargetLanguage({
              srcLang: "eng_Latn",
              configuredTargetLang: targetLang,
              interactionMode,
              replyLangMode,
            });
            return {
              text: cleanEn,
              srcLang: "eng_Latn",
              tgtLang: tgt,
              confidence: enResult.confidence,
              asrMs: Math.round(performance.now() - start),
              provider: "whisper_cpp",
            };
          }
        }

        if (this.enableOnnxFallback) {
          const onnxEn = await this.transcribeViaOnnx(
            samples,
            "eng_Latn",
            targetLang,
            interactionMode,
            replyLangMode
          );
          if (onnxEn && onnxEn.text.trim()) {
            return { ...onnxEn, asrMs: Math.round(performance.now() - start) };
          }
        }

        // Only accept fallback from whisperSiUrl if it is running a multilingual model producing non-Indic Latin text.
        const fallbackResult = await this.callWhisperCpp(this.whisperSiUrl, wavBytes, "en");
        const cleanFallback = fallbackResult ? cleanWhisperTranscript(fallbackResult.text) : "";
        const detected = cleanFallback ? detectScript(cleanFallback) : null;
        if (fallbackResult && cleanFallback && detected !== "sin_Sinh" && detected !== "tam_Taml") {
          const tgt = resolveTurnTargetLanguage({
            srcLang: "eng_Latn",
            configuredTargetLang: targetLang,
            interactionMode,
            replyLangMode,
          });
          return {
            text: cleanFallback,
            srcLang: "eng_Latn",
            tgtLang: tgt,
            confidence: fallbackResult.confidence,
            asrMs: Math.round(performance.now() - start),
            provider: "whisper_cpp",
          };
        }
        return null;
      }

      const { url, langTag } = this.getUrlAndLangTag(configuredRole);
      const result = await this.callWhisperCpp(url, wavBytes, langTag);
      const cleanText = result ? cleanWhisperTranscript(result.text) : "";
      if (result && cleanText) {
        const tgt = resolveTurnTargetLanguage({
          srcLang: configuredRole,
          configuredTargetLang: targetLang,
          interactionMode,
          replyLangMode,
        });
        return {
          text: cleanText,
          srcLang: configuredRole,
          tgtLang: tgt,
          confidence: result.confidence,
          asrMs: Math.round(performance.now() - start),
          provider: "whisper_cpp",
        };
      }

      if (this.enableOnnxFallback) {
        const fallback = await this.transcribeViaOnnx(
          samples,
          configuredRole,
          targetLang,
          interactionMode,
          replyLangMode
        );
        if (fallback && fallback.text.trim()) {
          return { ...fallback, asrMs: Math.round(performance.now() - start) };
        }
      }
      return null;
    }

    // Auto-detect mode across Sinhala, Tamil, and English
    const [siRes, taRes, enRes] = await Promise.all([
      this.callWhisperCpp(this.whisperSiUrl, wavBytes, "si"),
      this.callWhisperCpp(this.whisperTaUrl, wavBytes, "ta"),
      this.whisperEnUrl
        ? this.callWhisperCpp(this.whisperEnUrl, wavBytes, "en")
        : Promise.resolve(null),
    ]);

    const candidates: (AsrTranscription & { rawScore: number })[] = [];
    const pushCandidate = (
      res: { text: string; confidence: number } | null,
      lang: LangCode
    ) => {
      const cleaned = res ? cleanWhisperTranscript(res.text) : "";
      if (!res || !cleaned) return;
      const script = detectScript(cleaned);
      const bonus = script === lang ? 0.25 : 0;
      const rolePrior = lang === configuredRole ? 0.08 : 0;
      const rawScore = res.confidence + bonus + rolePrior;
      const tgt = resolveTurnTargetLanguage({
        srcLang: lang,
        configuredTargetLang: targetLang,
        interactionMode,
        replyLangMode,
      });
      candidates.push({
        text: cleaned,
        srcLang: lang,
        tgtLang: tgt,
        confidence: Math.min(1, res.confidence + bonus),
        asrMs: Math.round(performance.now() - start),
        provider: "whisper_cpp",
        rawScore,
      });
    };

    pushCandidate(siRes, "sin_Sinh");
    pushCandidate(taRes, "tam_Taml");
    if (enRes) {
      pushCandidate(enRes, "eng_Latn");
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => b.rawScore - a.rawScore);
      const best = candidates[0]!;
      return {
        text: best.text,
        srcLang: best.srcLang,
        tgtLang: best.tgtLang,
        confidence: best.confidence,
        asrMs: best.asrMs,
        provider: best.provider,
      };
    }

    if (this.enableOnnxFallback) {
      const fallback = await this.transcribeViaOnnx(
        samples,
        configuredRole,
        targetLang,
        interactionMode,
        replyLangMode
      );
      if (fallback && fallback.text.trim()) {
        return { ...fallback, asrMs: Math.round(performance.now() - start) };
      }
    }
    return null;
  }

  private async callWhisperCpp(
    baseUrl: string,
    wavBytes: Uint8Array,
    language: "si" | "ta" | "en"
  ): Promise<{ text: string; confidence: number } | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const form = new FormData();
      const copy = new Uint8Array(wavBytes.byteLength);
      copy.set(wavBytes);
      form.append("file", new Blob([copy.buffer], { type: "audio/wav" }), "audio.wav");
      form.append("temperature", "0.0");
      form.append("temperature_inc", "0.2");
      form.append("response_format", "verbose_json");
      form.append("language", language);

      const res = await fetch(`${baseUrl.replace(/\/$/, "")}/inference`, {
        method: "POST",
        body: form,
        signal: controller.signal,
      });

      if (!res.ok) return null;
      const json = (await res.json()) as WhisperCppVerboseResponse;
      const text = (json.text ?? "").trim();
      if (!text) return null;

      let confidence = 0.85;
      if (Array.isArray(json.segments) && json.segments.length > 0) {
        const logprobs = json.segments
          .map((s) => s.avg_logprob)
          .filter((v): v is number => typeof v === "number");
        if (logprobs.length > 0) {
          const avg = logprobs.reduce((a, b) => a + b, 0) / logprobs.length;
          confidence = Math.max(0.05, Math.min(0.99, Math.exp(avg)));
        }
      }
      return { text, confidence };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private async transcribeViaOnnx(
    samples: Float32Array,
    role: LangCode,
    targetLang?: LangCode,
    interactionMode: InteractionMode = "translate",
    replyLangMode: ReplyLanguageMode = "auto"
  ): Promise<Omit<AsrTranscription, "asrMs"> | null> {
    if (!this.onnxFallbackPipe && !this.onnxInitAttempted) {
      this.onnxInitAttempted = true;
      try {
        const { pipeline } = await import("@huggingface/transformers");
        const pipe = await pipeline(
          "automatic-speech-recognition",
          "Xenova/whisper-small",
          { dtype: "q8" }
        );
        this.onnxFallbackPipe = pipe as unknown as typeof this.onnxFallbackPipe;
      } catch (err) {
        console.warn(
          "[ASR] ONNX fallback unavailable:",
          err instanceof Error ? err.message : String(err)
        );
      }
    }
    if (!this.onnxFallbackPipe) return null;

    try {
      const lang =
        role === "sin_Sinh" ? "sinhala" : role === "tam_Taml" ? "tamil" : "english";
      const out = await this.onnxFallbackPipe(samples, {
        language: lang,
        task: "transcribe",
      });
      const text = cleanWhisperTranscript(out?.text ?? "");
      if (!text) return null;
      const detected = detectScript(text) ?? role;
      const tgt = resolveTurnTargetLanguage({
        srcLang: detected,
        configuredTargetLang: targetLang,
        interactionMode,
        replyLangMode,
      });
      return {
        text,
        srcLang: detected,
        tgtLang: tgt,
        confidence: 0.72,
        provider: "onnx_fallback",
      };
    } catch {
      return null;
    }
  }
}
