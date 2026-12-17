import * as alawmulawNs from "alawmulaw";
import * as waveResamplerNs from "wave-resampler";
import { float32ToInt16, int16ToFloat32, type TelephonyCodec } from "@voice-rag/shared";

const alawmulawMod =
  (alawmulawNs as unknown as { default?: typeof alawmulawNs }).default ?? alawmulawNs;
const waveResamplerMod =
  (waveResamplerNs as unknown as { default?: typeof waveResamplerNs }).default ??
  waveResamplerNs;

const { alaw, mulaw } = alawmulawMod;
const { resample } = waveResamplerMod;

export const VAD_ASR_SAMPLE_RATE = 16000;
export const TELEPHONY_PCM_8K_RATE = 8000;
export const OPUS_SAMPLE_RATE = 48000;

/**
 * Resamples mono Float32 PCM between sample rates using anti-aliased cubic interpolation
 * via `wave-resampler`.
 */
export function resamplePcmFloat32(
  samples: Float32Array,
  fromRate: number,
  toRate: number
): Float32Array {
  if (samples.length === 0 || fromRate === toRate || fromRate <= 0 || toRate <= 0) {
    return samples;
  }

  const resampled = resample(samples, fromRate, toRate, { method: "cubic" });
  const out = new Float32Array(resampled.length);
  for (let i = 0; i < resampled.length; i++) {
    const v = Number(resampled[i] ?? 0);
    out[i] = v > 1 ? 1 : v < -1 ? -1 : v;
  }
  return out;
}

export function resamplePcmInt16(
  samples: Int16Array,
  fromRate: number,
  toRate: number
): Int16Array {
  if (samples.length === 0 || fromRate === toRate) return samples;
  const f32 = int16ToFloat32(samples);
  const resampled = resamplePcmFloat32(f32, fromRate, toRate);
  return float32ToInt16(resampled);
}

/**
 * Decodes inbound telephony frames (PCMU 8kHz, PCMA 8kHz, Opus-decoded 48kHz PCM,
 * or raw PCM16 at arbitrary rate) and normalizes to 16 kHz Float32 mono for Silero VAD & Whisper.
 */
export function decodeTelephonyAudioTo16k(
  payload: Uint8Array | Int16Array | Float32Array,
  codec: TelephonyCodec,
  sourceSampleRate: number
): Float32Array {
  if (payload.length === 0) return new Float32Array(0);

  if (codec === "pcmu") {
    const bytes =
      payload instanceof Uint8Array
        ? payload
        : new Uint8Array(payload.buffer, payload.byteOffset, payload.byteLength);
    const int16 = mulaw.decode(bytes);
    const float8k = int16ToFloat32(int16);
    return resamplePcmFloat32(
      float8k,
      sourceSampleRate > 0 ? sourceSampleRate : TELEPHONY_PCM_8K_RATE,
      VAD_ASR_SAMPLE_RATE
    );
  }

  if (codec === "pcma") {
    const bytes =
      payload instanceof Uint8Array
        ? payload
        : new Uint8Array(payload.buffer, payload.byteOffset, payload.byteLength);
    const int16 = alaw.decode(bytes);
    const float8k = int16ToFloat32(int16);
    return resamplePcmFloat32(
      float8k,
      sourceSampleRate > 0 ? sourceSampleRate : TELEPHONY_PCM_8K_RATE,
      VAD_ASR_SAMPLE_RATE
    );
  }

  if (payload instanceof Float32Array) {
    return resamplePcmFloat32(payload, sourceSampleRate, VAD_ASR_SAMPLE_RATE);
  }

  const int16 =
    payload instanceof Int16Array
      ? payload
      : new Int16Array(
          payload.buffer,
          payload.byteOffset,
          Math.floor(payload.byteLength / 2)
        );
  const f32 = int16ToFloat32(int16);
  const rate =
    sourceSampleRate > 0
      ? sourceSampleRate
      : codec === "opus"
        ? OPUS_SAMPLE_RATE
        : VAD_ASR_SAMPLE_RATE;
  return resamplePcmFloat32(f32, rate, VAD_ASR_SAMPLE_RATE);
}

/**
 * Converts synthesized Piper/MMS TTS Float32 audio into the target call stream codec
 * and sample rate (8 kHz G.711 PCMU/PCMA, 48 kHz PCM for LiveKit Opus, or 16 kHz PCM16).
 */
export function encodeTtsAudioForTelephony(
  samples: Float32Array,
  ttsSampleRate: number,
  targetCodec: TelephonyCodec,
  explicitTargetRate?: number
): { payload: Uint8Array; int16Samples: Int16Array; sampleRate: number } {
  const targetRate =
    explicitTargetRate ??
    (targetCodec === "pcmu" || targetCodec === "pcma"
      ? TELEPHONY_PCM_8K_RATE
      : targetCodec === "opus"
        ? OPUS_SAMPLE_RATE
        : VAD_ASR_SAMPLE_RATE);

  const resampled = resamplePcmFloat32(samples, ttsSampleRate, targetRate);
  const int16Samples = float32ToInt16(resampled);

  if (targetCodec === "pcmu") {
    return {
      payload: mulaw.encode(int16Samples),
      int16Samples,
      sampleRate: targetRate,
    };
  }

  if (targetCodec === "pcma") {
    return {
      payload: alaw.encode(int16Samples),
      int16Samples,
      sampleRate: targetRate,
    };
  }

  return {
    payload: new Uint8Array(
      int16Samples.buffer,
      int16Samples.byteOffset,
      int16Samples.byteLength
    ),
    int16Samples,
    sampleRate: targetRate,
  };
}
