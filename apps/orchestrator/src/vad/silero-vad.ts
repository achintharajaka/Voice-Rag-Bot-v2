import fs from "node:fs";
import { EventEmitter } from "node:events";
import sherpaOnnx from "sherpa-onnx-node";
import { int16ToFloat32 } from "@voice-rag/shared";

const SILERO_WINDOW_SAMPLES = 512;
const SAMPLE_RATE = 16000;

export interface VadEvents {
  speech_start: [{ rms: number; timestamp: number }];
  speech_end: [{ samples: Float32Array; durationMs: number; timestamp: number }];
  vad_frame: [{ speaking: boolean; rms: number }];
}

function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i]! * samples[i]!;
  }
  return Math.sqrt(sum / samples.length);
}

/**
 * Silero VAD processor backed by `sherpa-onnx-node` (`Vad`).
 * Falls back cleanly to a lightweight RMS energy endpointing gate only if
 * `silero_vad.onnx` has not yet been downloaded on disk.
 */
export class VoiceActivityDetector extends EventEmitter<VadEvents> {
  private vad: sherpaOnnx.Vad | null = null;
  private isSpeaking = false;
  private pending512: number[] = [];
  private fallbackBuffer: number[] = [];
  private silenceSamples = 0;
  private speechSamples = 0;
  public usingSileroOnnx: boolean;

  constructor(
    private readonly modelPath: string,
    private readonly threshold = 0.5,
    private readonly trailSilenceMs = 350
  ) {
    super();
    this.usingSileroOnnx = this.tryLoadSilero();
  }

  private tryLoadSilero(): boolean {
    if (!fs.existsSync(this.modelPath)) {
      return false;
    }
    try {
      this.vad = new sherpaOnnx.Vad(
        {
          sileroVad: {
            model: this.modelPath,
            threshold: this.threshold,
            minSilenceDuration: Math.max(0.1, this.trailSilenceMs / 1000),
            minSpeechDuration: 0.2,
            windowSize: SILERO_WINDOW_SAMPLES,
            maxSpeechDuration: 30,
          },
          sampleRate: SAMPLE_RATE,
          numThreads: 1,
          provider: "cpu",
          debug: false,
        },
        30
      );
      return true;
    } catch {
      this.vad = null;
      return false;
    }
  }

  reloadIfReady(): boolean {
    if (this.usingSileroOnnx && this.vad) return true;
    this.usingSileroOnnx = this.tryLoadSilero();
    return this.usingSileroOnnx;
  }

  pushInt16Frame(pcmBytes: Buffer | Uint8Array): void {
    const aligned = new Int16Array(
      pcmBytes.buffer,
      pcmBytes.byteOffset,
      Math.floor(pcmBytes.byteLength / 2)
    );
    const floatSamples = int16ToFloat32(aligned);
    this.pushFloat32Samples(floatSamples);
  }

  pushFloat32Samples(samples: Float32Array): void {
    const rms = computeRms(samples);

    if (this.vad) {
      for (let i = 0; i < samples.length; i++) {
        this.pending512.push(samples[i]!);
      }

      while (this.pending512.length >= SILERO_WINDOW_SAMPLES) {
        const chunk = new Float32Array(this.pending512.splice(0, SILERO_WINDOW_SAMPLES));
        this.vad.acceptWaveform(chunk);

        const detected = this.vad.isDetected();
        if (detected && !this.isSpeaking) {
          this.isSpeaking = true;
          this.emit("speech_start", { rms, timestamp: Date.now() });
        }

        this.drainSegments();
      }

      this.emit("vad_frame", { speaking: this.isSpeaking, rms });
      return;
    }

    // Lightweight energy fallback when silero_vad.onnx is absent
    const energyThreshold = Math.max(0.015, this.threshold * 0.04);
    const trailSamples = Math.round((this.trailSilenceMs / 1000) * SAMPLE_RATE);

    if (rms >= energyThreshold) {
      if (!this.isSpeaking) {
        this.isSpeaking = true;
        this.silenceSamples = 0;
        this.emit("speech_start", { rms, timestamp: Date.now() });
      }
      this.silenceSamples = 0;
    } else if (this.isSpeaking) {
      this.silenceSamples += samples.length;
    }

    if (this.isSpeaking) {
      for (let i = 0; i < samples.length; i++) {
        this.fallbackBuffer.push(samples[i]!);
      }
      this.speechSamples += samples.length;

      if (this.silenceSamples >= trailSamples) {
        this.emitFallbackSegment();
      }
    }

    this.emit("vad_frame", { speaking: this.isSpeaking, rms });
  }

  flush(): void {
    if (this.vad) {
      if (this.pending512.length > 0) {
        const padded = new Float32Array(SILERO_WINDOW_SAMPLES);
        padded.set(this.pending512);
        this.pending512 = [];
        this.vad.acceptWaveform(padded);
      }
      this.vad.flush();
      this.drainSegments();
      if (this.isSpeaking) {
        this.isSpeaking = false;
      }
      return;
    }

    if (this.fallbackBuffer.length > 0) {
      this.emitFallbackSegment();
    }
  }

  reset(): void {
    this.pending512 = [];
    this.fallbackBuffer = [];
    this.silenceSamples = 0;
    this.speechSamples = 0;
    this.isSpeaking = false;
    this.vad?.reset();
  }

  private drainSegments(): void {
    if (!this.vad) return;
    while (!this.vad.isEmpty()) {
      const seg = this.vad.front(false);
      this.vad.pop();
      this.isSpeaking = false;
      if (seg.samples.length > 0) {
        const copied = new Float32Array(seg.samples);
        this.emit("speech_end", {
          samples: copied,
          durationMs: Math.round((copied.length / SAMPLE_RATE) * 1000),
          timestamp: Date.now(),
        });
      }
    }
  }

  private emitFallbackSegment(): void {
    const out = new Float32Array(this.fallbackBuffer);
    this.fallbackBuffer = [];
    this.silenceSamples = 0;
    const minSamples = Math.round(0.2 * SAMPLE_RATE);
    this.isSpeaking = false;
    this.speechSamples = 0;
    if (out.length >= minSamples) {
      this.emit("speech_end", {
        samples: out,
        durationMs: Math.round((out.length / SAMPLE_RATE) * 1000),
        timestamp: Date.now(),
      });
    }
  }
}
