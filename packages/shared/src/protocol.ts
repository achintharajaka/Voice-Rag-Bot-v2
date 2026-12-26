import { z } from "zod";
import type {
  GlossaryMatchSummary,
  InteractionMode,
  KnowledgeChunkMatch,
  LangCode,
  LatencyMetrics,
  MemoryEngineId,
  MemoryRecord,
  ReplyLanguageMode,
  SubsystemHealth,
} from "./types.js";
import type {
  DockerOverviewStatus,
  ManagedServiceInfo,
  ModelDownloadState,
} from "./models-catalog.js";

export const LangCodeSchema = z.enum(["sin_Sinh", "tam_Taml", "eng_Latn"]);
export const UiLanguageSchema = z.enum(["en", "si", "ta"]);
export const DomainModeSchema = z.enum(["medical", "legal", "civic", "general"]);
export const DialectHintSchema = z.enum(["standard", "jaffna_ta", "upcountry"]);
export const ChannelModeSchema = z.enum(["dual", "auto"]);
export const VoiceGenderSchema = z.enum(["female", "male"]);
export const InteractionModeSchema = z.enum(["conversation", "translate"]);
export const ReplyLanguageModeSchema = z.enum(["auto", "sin_Sinh", "tam_Taml", "eng_Latn"]);
export const MemoryEngineIdSchema = z.enum(["openviking", "hindsight", "supermemory"]);
export const MemoryEngineModeSchema = z.enum(["embedded", "external_local"]);
export const MemoryEngineRuntimeConfigSchema = z.object({
  engine: MemoryEngineIdSchema,
  mode: MemoryEngineModeSchema.optional().default("embedded"),
  externalUrl: z.string().max(400).optional(),
  apiKey: z.string().max(400).optional(),
  namespace: z.string().max(120).optional(),
});
export const VoiceTransportIdSchema = z.enum([
  "livekit",
  "asterisk",
  "freeswitch",
  "opensips",
  "pipecat",
  "jambonz",
  "browser_ws",
]);
export const TelephonyCodecSchema = z.enum(["opus", "pcmu", "pcma", "pcm16"]);
export const VoiceTransportConfigSchema = z.object({
  transport: VoiceTransportIdSchema,
  livekitUrl: z.string().max(400).optional(),
  livekitApiKey: z.string().max(200).optional(),
  livekitApiSecret: z.string().max(400).optional(),
  sipPort: z.number().int().min(1).max(65535).optional(),
  sipRtpPortRange: z.string().max(40).optional(),
  pbxSipDomain: z.string().max(250).optional(),
  pbxSipUsername: z.string().max(160).optional(),
  pbxSipPassword: z.string().max(400).optional(),
  pbxFallbackExtension: z.string().max(64).optional(),
  pipecatUrl: z.string().max(400).optional(),
  jambonzWsUrl: z.string().max(400).optional(),
  codecPreference: TelephonyCodecSchema.optional(),
  asteriskAudiosocketPort: z.number().int().min(1).max(65535).optional(),
  asteriskAriUrl: z.string().max(400).optional(),
  asteriskAriUsername: z.string().max(160).optional(),
  asteriskAriPassword: z.string().max(400).optional(),
  freeswitchEslHost: z.string().max(250).optional(),
  freeswitchEslPort: z.number().int().min(1).max(65535).optional(),
  freeswitchEslPassword: z.string().max(400).optional(),
  opensipsMiUrl: z.string().max(400).optional(),
});
export const AiProviderIdSchema = z.enum([
  "ollama",
  "llama_cpp",
  "local_nllb",
  "gemini",
  "claude",
  "openai",
  "grok",
  "openai_compatible",
]);

export const AiRuntimeConfigSchema = z.object({
  provider: AiProviderIdSchema,
  model: z.string().min(1),
  apiKey: z.string().optional(),
  baseUrl: z.string().optional(),
  temperature: z.number().min(0).max(2).optional(),
});

export const SessionConfigMessageSchema = z.object({
  type: z.literal("session_config"),
  sessionId: z.string().min(1),
  interactionMode: InteractionModeSchema.optional().default("translate"),
  replyLangMode: ReplyLanguageModeSchema.optional().default("auto"),
  speakerRole: LangCodeSchema,
  targetLang: LangCodeSchema.optional(),
  channelMode: ChannelModeSchema.optional().default("dual"),
  domain: DomainModeSchema.default("medical"),
  dialect: DialectHintSchema.default("standard"),
  voiceGender: VoiceGenderSchema.optional().default("female"),
  ttsEnabled: z.boolean().optional().default(true),
  autoLearnEnabled: z.boolean().optional().default(true),
  aiConfig: AiRuntimeConfigSchema.optional(),
});

export const TextTurnMessageSchema = z.object({
  type: z.literal("text_turn"),
  text: z.string().min(1).max(4000),
  speakerRole: LangCodeSchema.optional(),
  targetLang: LangCodeSchema.optional(),
  interactionMode: InteractionModeSchema.optional(),
  replyLangMode: ReplyLanguageModeSchema.optional(),
});

export const BargeInMessageSchema = z.object({
  type: z.literal("barge_in"),
  reason: z.enum(["voice_barge_in", "manual_stop"]).optional().default("voice_barge_in"),
});

export const FlushAudioMessageSchema = z.object({
  type: z.literal("flush_audio"),
});

export const ClearSessionMessageSchema = z.object({
  type: z.literal("clear_session"),
});

export const SpeakTextMessageSchema = z.object({
  type: z.literal("speak_text"),
  text: z.string().min(1).max(4000),
  lang: LangCodeSchema,
  voiceGender: VoiceGenderSchema.optional(),
});

export const PingMessageSchema = z.object({
  type: z.literal("ping"),
  timestamp: z.number().optional(),
});

export const ClientControlMessageSchema = z.discriminatedUnion("type", [
  SessionConfigMessageSchema,
  TextTurnMessageSchema,
  SpeakTextMessageSchema,
  BargeInMessageSchema,
  FlushAudioMessageSchema,
  ClearSessionMessageSchema,
  PingMessageSchema,
]);

export type SessionConfigMessage = z.infer<typeof SessionConfigMessageSchema>;
export type ClientControlMessage = z.infer<typeof ClientControlMessageSchema>;

export type ServerControlEvent =
  | {
      type: "vad_state";
      state: "speaking" | "silence" | "idle";
      speakerRole: LangCode;
      rms?: number;
      timestamp: number;
    }
  | {
      type: "transcript_source";
      turnId: string;
      sessionId: string;
      text: string;
      srcLang: LangCode;
      tgtLang: LangCode;
      confidence: number;
      isPartial: boolean;
      interactionMode?: InteractionMode;
      timestamp: number;
    }
  | {
      type: "transcript_target_delta";
      turnId: string;
      delta: string;
      accumulated: string;
      baselineDraft?: string;
      isFinal: boolean;
      interrupted?: boolean;
      fallbackUsed?: boolean;
      interactionMode?: InteractionMode;
      memoryEngine?: MemoryEngineId;
      profileSummary?: string;
      reflectiveInsights?: string[];
      appliedGlossaries?: GlossaryMatchSummary[];
      appliedKnowledge?: KnowledgeChunkMatch[];
      appliedMemories?: MemoryRecord[];
      timestamp: number;
    }
  | {
      type: "interrupt_playback";
      reason: "barge_in" | "reset";
      turnId?: string;
      timestamp: number;
    }
  | ({
      type: "latency_metrics";
    } & LatencyMetrics)
  | {
      type: "system_status";
      services: SubsystemHealth;
      timestamp: number;
    }
  | {
      type: "downloads_update";
      items: ModelDownloadState[];
      timestamp: number;
    }
  | {
      type: "services_update";
      nativeServices: ManagedServiceInfo[];
      docker: DockerOverviewStatus;
      timestamp: number;
    }
  | {
      type: "session_cleared";
      sessionId: string;
      removedTurns: number;
      timestamp: number;
    }
  | {
      type: "self_update_learned";
      memory: MemoryRecord;
      timestamp: number;
    }
  | {
      type: "pong";
      timestamp: number;
    }
  | {
      type: "error";
      code: string;
      message: string;
      recoverable: boolean;
      timestamp: number;
    };

export const TTS_FRAME_HEADER_BYTES = 8;

/**
 * Encodes synthesized TTS audio as a binary frame per SRS 5.1:
 * [4-byte sequence uint32 LE][4-byte sampleRate uint32 LE][Float32 LE PCM samples]
 */
export function encodeTtsAudioFrame(
  sequence: number,
  sampleRate: number,
  samples: Float32Array
): Uint8Array {
  const byteLength = TTS_FRAME_HEADER_BYTES + samples.byteLength;
  const buffer = new ArrayBuffer(byteLength);
  const view = new DataView(buffer);
  view.setUint32(0, sequence >>> 0, true);
  view.setUint32(4, sampleRate >>> 0, true);
  new Float32Array(buffer, TTS_FRAME_HEADER_BYTES, samples.length).set(samples);
  return new Uint8Array(buffer);
}

export interface DecodedTtsAudioFrame {
  sequence: number;
  sampleRate: number;
  samples: Float32Array;
}

export function decodeTtsAudioFrame(data: ArrayBuffer | Uint8Array): DecodedTtsAudioFrame {
  const u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (u8.byteLength < TTS_FRAME_HEADER_BYTES) {
    throw new Error(`Invalid TTS audio frame: expected >= 8 bytes, got ${u8.byteLength}`);
  }
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const sequence = view.getUint32(0, true);
  const sampleRate = view.getUint32(4, true);
  const payloadBytes = u8.byteLength - TTS_FRAME_HEADER_BYTES;
  const sampleCount = Math.floor(payloadBytes / 4);
  const samples = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    samples[i] = view.getFloat32(TTS_FRAME_HEADER_BYTES + i * 4, true);
  }
  return { sequence, sampleRate, samples };
}

export function int16ToFloat32(pcm: Int16Array): Float32Array {
  const out = new Float32Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) {
    const s = pcm[i]!;
    out[i] = s < 0 ? s / 32768 : s / 32767;
  }
  return out;
}

export function float32ToInt16(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]!));
    out[i] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
  }
  return out;
}

/**
 * Wraps raw 16kHz mono Float32/Int16 PCM into a standard RIFF WAV container for whisper.cpp HTTP POST.
 */
export function encodeWav16kMono(samples: Float32Array | Int16Array, sampleRate = 16000): Uint8Array {
  const int16 = samples instanceof Int16Array ? samples : float32ToInt16(samples);
  const dataSize = int16.byteLength;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, dataSize, true);

  new Uint8Array(buffer, 44).set(
    new Uint8Array(int16.buffer, int16.byteOffset, int16.byteLength)
  );
  return new Uint8Array(buffer);
}

/**
 * Detects Sinhala (\u0D80-\u0DFF), Tamil (\u0B80-\u0BFF), or English/Latin ([A-Za-z]).
 */
export function detectScript(text: string): LangCode | null {
  let sinhalaCount = 0;
  let tamilCount = 0;
  let latinCount = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0x0d80 && code <= 0x0dff) {
      sinhalaCount++;
    } else if (code >= 0x0b80 && code <= 0x0bff) {
      tamilCount++;
    } else if ((code >= 0x41 && code <= 0x5a) || (code >= 0x61 && code <= 0x7a)) {
      latinCount++;
    }
  }
  if (sinhalaCount === 0 && tamilCount === 0 && latinCount === 0) return null;
  if (sinhalaCount >= tamilCount && sinhalaCount >= latinCount && sinhalaCount > 0) {
    return "sin_Sinh";
  }
  if (tamilCount >= sinhalaCount && tamilCount >= latinCount && tamilCount > 0) {
    return "tam_Taml";
  }
  return "eng_Latn";
}

/**
 * Preserved alias matching original indic-only detection signature (returns null for Latin-only).
 */
export function detectIndicScript(text: string): "sin_Sinh" | "tam_Taml" | null {
  const s = detectScript(text);
  return s === "sin_Sinh" || s === "tam_Taml" ? s : null;
}

export function resolveDefaultTargetLang(srcLang: LangCode): LangCode {
  if (srcLang === "sin_Sinh") return "tam_Taml";
  if (srcLang === "tam_Taml") return "sin_Sinh";
  return "sin_Sinh";
}

const WHISPER_NOISE_REGEX =
  /^(?:\[.*?\]|\(.*?\)|\.+|,+|thank you\.?|thanks for watching\.?|you)$/i;

export function cleanWhisperTranscript(raw: string): string {
  const cleaned = raw
    .replace(/\[(?:BLANK_AUDIO|Silence|Music|Pause|Noise|Inaudible)\]/gi, " ")
    .replace(/\((?:silence|music|noise|pause|inaudible)\)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned || WHISPER_NOISE_REGEX.test(cleaned)) return "";
  return cleaned;
}

export function resolveTurnTargetLanguage(params: {
  srcLang: LangCode;
  configuredTargetLang?: LangCode;
  interactionMode: InteractionMode;
  replyLangMode: ReplyLanguageMode;
}): LangCode {
  if (params.interactionMode === "conversation") {
    return params.replyLangMode === "auto" ? params.srcLang : params.replyLangMode;
  }
  if (params.configuredTargetLang && params.configuredTargetLang !== params.srcLang) {
    return params.configuredTargetLang;
  }
  return resolveDefaultTargetLang(params.srcLang);
}

/**
 * Enforces voice-only telephony guardrails before passing LLM output to TTS:
 * - Strips fenced/inline code blocks, Markdown links/formatting, bullet/numbered list markers,
 *   URLs, and emojis while preserving Sinhala/Tamil ZWJ conjuncts.
 * - Limits spoken output to concise 1-3 sentences.
 */
export function sanitizeVoiceOnlyText(raw: string, maxSentences = 3): string {
  if (!raw) return "";

  let cleaned = raw
    // Remove fenced code blocks completely
    .replace(/```[\s\S]*?```/g, " ")
    // Replace Markdown links [label](url) with just label
    .replace(/\[([^\]]+)\]\((?:https?:\/\/|www\.|mailto:|tel:)[^)]+\)/gi, "$1")
    // Strip bare URLs
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, " ")
    // Strip inline code backticks while keeping spoken word inside
    .replace(/`([^`]*)`/g, "$1")
    // Strip Markdown headings and blockquote markers at line start
    .replace(/^\s{0,3}(?:#{1,6}|>+)\s*/gm, "")
    // Strip bullet and numbered list markers at line start
    .replace(/^\s*(?:[-*+•]|\d+[.)])\s+/gm, "")
    // Strip emphasis / strikethrough tokens
    .replace(/[*_~]+/g, "")
    // Strip emojis & pictographic variation selectors without breaking Sinhala ZWJ (\u200D)
    .replace(/\p{Extended_Pictographic}|\uFE0F|\uFE0E/gu, " ")
    // Preserve natural pauses across line breaks (add period if line has no ending punctuation)
    .replace(/([.!?।,:;])\s*[\r\n]+/g, "$1 ")
    .replace(/([^\s.!?।,:;])\s*[\r\n]+/g, "$1. ")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "";

  if (maxSentences > 0) {
    const sentences = cleaned.match(/[^.!?।]+(?:[.!?।]+|$)/g);
    if (sentences && sentences.length > maxSentences) {
      cleaned = sentences.slice(0, maxSentences).join(" ").trim();
    }
  }

  return cleaned;
}

export const BackupRestoreModeSchema = z.enum(["replace", "merge"]);

export const BackupExportRequestSchema = z.object({
  includeSecrets: z.boolean().optional().default(false),
  passphrase: z.string().max(200).optional(),
});

export const EncryptedSecretsEnvelopeSchema = z.object({
  algorithm: z.literal("aes-256-gcm-scrypt"),
  salt: z.string().min(1),
  iv: z.string().min(1),
  authTag: z.string().min(1),
  ciphertext: z.string().min(1),
});

export const BackupImportRequestSchema = z.object({
  mode: BackupRestoreModeSchema.optional().default("replace"),
  passphrase: z.string().max(200).optional(),
  restoreSettings: z.boolean().optional().default(true),
  restoreMemory: z.boolean().optional().default(true),
  bundle: z.object({
    format: z.literal("voicerag-backup"),
    version: z.literal(1),
    exportedAt: z.number(),
    scope: z.enum(["system", "user"]),
    exportedBy: z
      .object({
        email: z.string(),
        role: z.enum(["superadmin", "user"]),
      })
      .optional(),
    summary: z.record(z.string(), z.unknown()).optional(),
    settings: z.record(z.string(), z.unknown()),
    memory: z.record(z.string(), z.unknown()),
  }),
});

export const SAFE_DOWNLOAD_ID_REGEX = /^(?:[a-z0-9_]+|ollama:[a-zA-Z0-9._:/-]{1,120})$/;

export const BatchDownloadBodySchema = z
  .object({
    ids: z.array(z.string().regex(SAFE_DOWNLOAD_ID_REGEX)).max(30),
    autoStartServices: z.boolean().optional().default(true),
  })
  .strict();

export const WhisperHardwareBodySchema = z
  .object({
    hardware: z.enum(["cpu", "cuda"]),
  })
  .strict();

export const DockerPullBodySchema = z
  .object({
    removeImage: z.boolean().optional().default(false),
  })
  .strict();
