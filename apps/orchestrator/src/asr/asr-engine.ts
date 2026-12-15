import { pipeline } from "@huggingface/transformers";
import {
  detectIndicScript,
  encodeWav16kMono,
  type ChannelMode,
  type LangCode,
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
  private onnxFallbackPipe: ((audio: Float32Array, opts?: Record<string, unknown>) => Promise<{ text: string }>) | null = null;
  private onnxInitAttempted = false;

  constructor(
    private readonly whisperSiUrl: string,
    private readonly whisperTaUrl: string,
    private readonly timeoutMs: number,
    private readonly enableOnnxFallback: boolean
  ) {}

  async refreshHealth(): Promise<{
    whisperSi: "ready" | "onnx_fallback" | "offline";
    whisperTa: "ready" | "onnx_fallback" | "offline";
  }> {
    const [siOk, taOk] = await Promise.all([
      this.checkWhisperServer(this.whisperSiUrl),
      this.checkWhisperServer(this.whisperTaUrl),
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
    return { whisperSi: this.whisperSiStatus, whisperTa: this.whisperTaStatus };
  }

  getStatus() {
    return { whisperSi: this.whisperSiStatus, whisperTa: this.whisperTaStatus };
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

  async transcribeUtterance(
    samples: Float32Array,
    configuredRole: LangCode,
    channelMode: ChannelMode
  ): Promise<AsrTranscription | null> {
    const start = performance.now();
    const wavBytes = encodeWav16kMono(samples, 16000);

    if (channelMode === "dual") {
      const targetUrl =
        configuredRole === "sin_Sinh" ? this.whisperSiUrl : this.whisperTaUrl;
      const langTag = configuredRole === "sin_Sinh" ? "si" : "ta";

      const result = await this.callWhisperCpp(targetUrl, wavBytes, langTag);
      if (result && result.text.trim()) {
        if (configuredRole === "sin_Sinh") this.whisperSiStatus = "ready";
        else this.whisperTaStatus = "ready";

        return {
          text: result.text.trim(),
          srcLang: configuredRole,
          tgtLang: configuredRole === "sin_Sinh" ? "tam_Taml" : "sin_Sinh",
          confidence: result.confidence,
          asrMs: Math.round(performance.now() - start),
          provider: "whisper_cpp",
        };
      }

      if (this.enableOnnxFallback) {
        const fallback = await this.transcribeViaOnnx(samples, configuredRole);
        if (fallback && fallback.text.trim()) {
          return {
            ...fallback,
            asrMs: Math.round(performance.now() - start),
          };
        }
      }
      return null;
    }

    // Auto-detect single-mic mode: query both whisper.cpp workers concurrently
    // and select by script match + token confidence.
    const [siRes, taRes] = await Promise.all([
      this.callWhisperCpp(this.whisperSiUrl, wavBytes, "si"),
      this.callWhisperCpp(this.whisperTaUrl, wavBytes, "ta"),
    ]);

    const candidates: AsrTranscription[] = [];
    if (siRes && siRes.text.trim()) {
      const script = detectIndicScript(siRes.text);
      const bonus = script === "sin_Sinh" ? 0.25 : 0;
      candidates.push({
        text: siRes.text.trim(),
        srcLang: "sin_Sinh",
        tgtLang: "tam_Taml",
        confidence: Math.min(1, siRes.confidence + bonus),
        asrMs: Math.round(performance.now() - start),
        provider: "whisper_cpp",
      });
    }
    if (taRes && taRes.text.trim()) {
      const script = detectIndicScript(taRes.text);
      const bonus = script === "tam_Taml" ? 0.25 : 0;
      candidates.push({
        text: taRes.text.trim(),
        srcLang: "tam_Taml",
        tgtLang: "sin_Sinh",
        confidence: Math.min(1, taRes.confidence + bonus),
        asrMs: Math.round(performance.now() - start),
        provider: "whisper_cpp",
      });
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => b.confidence - a.confidence);
      return candidates[0]!;
    }

    if (this.enableOnnxFallback) {
      const fallback = await this.transcribeViaOnnx(samples, configuredRole);
      if (fallback && fallback.text.trim()) {
        return {
          ...fallback,
          asrMs: Math.round(performance.now() - start),
        };
      }
    }
    return null;
  }

  private async callWhisperCpp(
    baseUrl: string,
    wavBytes: Uint8Array,
    language: "si" | "ta"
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
    role: LangCode
  ): Promise<Omit<AsrTranscription, "asrMs"> | null> {
    if (!this.onnxFallbackPipe && !this.onnxInitAttempted) {
      this.onnxInitAttempted = true;
      try {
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
      const lang = role === "sin_Sinh" ? "sinhala" : "tamil";
      const out = await this.onnxFallbackPipe(samples, {
        language: lang,
        task: "transcribe",
      });
      const text = (out?.text ?? "").trim();
      if (!text) return null;
      const detected = detectIndicScript(text) ?? role;
      return {
        text,
        srcLang: detected,
        tgtLang: detected === "sin_Sinh" ? "tam_Taml" : "sin_Sinh",
        confidence: 0.72,
        provider: "onnx_fallback",
      };
    } catch {
      return null;
    }
  }
}
