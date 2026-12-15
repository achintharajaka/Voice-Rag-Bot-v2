declare module "sherpa-onnx-node" {
  export interface SileroVadModelConfig {
    model?: string;
    threshold?: number;
    minSilenceDuration?: number;
    minSpeechDuration?: number;
    windowSize?: number;
    maxSpeechDuration?: number;
  }

  export interface VadConfig {
    sileroVad?: SileroVadModelConfig;
    sampleRate?: number;
    numThreads?: number;
    provider?: string;
    debug?: boolean | number;
  }

  export interface SpeechSegment {
    start: number;
    samples: Float32Array;
  }

  export class Vad {
    constructor(config: VadConfig, bufferSizeInSeconds: number);
    acceptWaveform(samples: Float32Array): void;
    isEmpty(): boolean;
    isDetected(): boolean;
    pop(): void;
    clear(): void;
    front(enableExternalBuffer?: boolean): SpeechSegment;
    reset(): void;
    flush(): void;
  }

  export interface OfflineTtsVitsModelConfig {
    model?: string;
    lexicon?: string;
    tokens?: string;
    noiseScale?: number;
    noiseScaleW?: number;
    lengthScale?: number;
  }

  export interface OfflineTtsModelConfig {
    vits?: OfflineTtsVitsModelConfig;
    numThreads?: number;
    debug?: boolean | number;
    provider?: string;
  }

  export interface OfflineTtsConfig {
    model?: OfflineTtsModelConfig;
    maxNumSentences?: number;
    silenceScale?: number;
    numThreads?: number;
    provider?: string;
  }

  export interface GeneratedAudio {
    samples: Float32Array;
    sampleRate: number;
  }

  export class GenerationConfig {
    silenceScale?: number;
    speed?: number;
    sid?: number;
    phonemeCodepoints?: number[][];
    tokens?: string[][];
    constructor(opts?: Partial<GenerationConfig>);
  }

  export interface TtsRequest {
    text: string;
    sid?: number;
    speed?: number;
    enableExternalBuffer?: boolean;
    generationConfig?: GenerationConfig;
    onProgress?: (info: { samples: Float32Array; progress: number }) => number | boolean | void;
  }

  export class OfflineTts {
    numSpeakers: number;
    sampleRate: number;
    lang: string;
    constructor(config: OfflineTtsConfig);
    static createAsync(config: OfflineTtsConfig): Promise<OfflineTts>;
    generate(req: TtsRequest): GeneratedAudio;
    generateAsync(req: TtsRequest): Promise<GeneratedAudio>;
  }

  export interface SpokenLanguageIdentificationConfig {
    whisper?: {
      encoder?: string;
      decoder?: string;
      tailPaddings?: number;
    };
    numThreads?: number;
    debug?: boolean | number;
    provider?: string;
  }

  export class SpokenLanguageIdentification {
    constructor(config: SpokenLanguageIdentificationConfig);
    createStream(): { acceptWaveform: (w: { samples: Float32Array; sampleRate: number }) => void };
    compute(stream: unknown): string;
  }

  export function readWave(filename: string): { samples: Float32Array; sampleRate: number };
  export function writeWave(
    filename: string,
    wave: { samples: Float32Array; sampleRate: number }
  ): void;
}

declare module "piper-phonemize-node" {
  export function initialize(dataDir?: string): void;
  export function phonemize(text: string, voice: string): number[][];
  export function phonemizeToString(text: string, voice: string): string;
  export const version: string;
}
