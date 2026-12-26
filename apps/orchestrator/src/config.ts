import fs from "node:fs";
import path from "node:path";
import type {
  AiProviderId,
  LangCode,
  VoiceGender,
  VoiceTransportId,
  VoiceTransportRuntimeConfig,
} from "@voice-rag/shared";

export interface VoiceModelPaths {
  modelPath: string;
  tokensPath: string;
  mode: "piper" | "mms";
  espeakVoice: "si" | "ta" | "en-us";
}

export interface OrchestratorConfig {
  host: string;
  port: number;
  modelsDir?: string;
  hfCacheDir: string;
  hfLocalOnly: boolean;

  vadModelPath: string;
  vadThreshold: number;
  vadTrailSilenceMs: number;

  whisperSiUrl: string;
  whisperTaUrl: string;
  whisperEnUrl?: string;
  asrTimeoutMs: number;
  asrFallbackOnnx: boolean;

  nllbModel: string;
  nllbDtype: string;

  llmProvider: AiProviderId;
  aiModel: string;
  ollamaHost: string;
  llamaCppUrl: string;
  providerApiKeys: Partial<Record<AiProviderId, string>>;
  providerBaseUrls: Partial<Record<AiProviderId, string>>;

  mcpTimeoutMs: number;
  llmFirstTokenTimeoutMs: number;
  maxClauseChars: number;

  mcpHttpUrl?: string;
  mcpServerEntry: string;

  ttsVoices: Record<LangCode, Record<VoiceGender, VoiceModelPaths>>;
  ttsNumThreads: number;

  localDbPath?: string;
  authSecret?: string;
  googleClientId?: string;
  googleClientSecret?: string;
  voiceTransport?: VoiceTransportRuntimeConfig;
}

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, "../../..");

let dotEnvLoaded = false;
function loadRootDotEnvIfPresent(): void {
  if (dotEnvLoaded) return;
  dotEnvLoaded = true;
  const envPath = path.join(WORKSPACE_ROOT, ".env");
  if (!fs.existsSync(envPath)) return;
  try {
    const raw = fs.readFileSync(envPath, "utf8");
    for (const rawLine of raw.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch {
    // ignore malformed .env
  }
}

function resolveWorkspacePath(
  rawPath: string | undefined,
  fallbackSubpath: string
): string {
  const candidate = (rawPath ?? "").trim();
  if (candidate) {
    const fromCwd = path.resolve(process.cwd(), candidate);
    if (fs.existsSync(fromCwd)) return fromCwd;
    if (!path.isAbsolute(candidate)) {
      const fromRoot = path.resolve(WORKSPACE_ROOT, candidate);
      if (fs.existsSync(fromRoot)) return fromRoot;
      return fromRoot;
    }
    return fromCwd;
  }
  return path.resolve(WORKSPACE_ROOT, fallbackSubpath);
}

function firstExisting(candidates: string[], fallback: string): string {
  for (const c of candidates) {
    if (c && fs.existsSync(c)) return c;
  }
  return fallback;
}

export function loadOrchestratorConfig(): OrchestratorConfig {
  loadRootDotEnvIfPresent();
  const rawProvider = (process.env.LLM_PROVIDER ?? "ollama").toLowerCase() as AiProviderId;
  const validProviders: AiProviderId[] = [
    "ollama",
    "llama_cpp",
    "local_nllb",
    "gemini",
    "claude",
    "openai",
    "grok",
    "openai_compatible",
  ];
  const llmProvider: AiProviderId = validProviders.includes(rawProvider)
    ? rawProvider
    : "ollama";

  const modelsRoot = resolveWorkspacePath(process.env.MODELS_DIR, "models");
  const ttsRoot = path.join(modelsRoot, "tts");

  const siFemaleModel = firstExisting(
    [
      process.env.TTS_SI_FEMALE_MODEL ?? "",
      path.join(ttsRoot, "si", "female", "si_LK-sinhala-medium.onnx"),
      process.env.TTS_SI_MODEL ?? "",
      path.join(ttsRoot, "si", "si_LK-sinhala-medium.onnx"),
    ],
    path.join(ttsRoot, "si", "female", "si_LK-sinhala-medium.onnx")
  );
  const siFemaleTokens = firstExisting(
    [
      process.env.TTS_SI_FEMALE_TOKENS ?? "",
      path.join(ttsRoot, "si", "female", "tokens.txt"),
      process.env.TTS_SI_TOKENS ?? "",
      path.join(ttsRoot, "si", "tokens.txt"),
    ],
    path.join(ttsRoot, "si", "female", "tokens.txt")
  );

  const siMaleModel = path.resolve(
    process.env.TTS_SI_MALE_MODEL ?? path.join(ttsRoot, "si", "male", "model.onnx")
  );
  const siMaleTokens = path.resolve(
    process.env.TTS_SI_MALE_TOKENS ?? path.join(ttsRoot, "si", "male", "tokens.txt")
  );

  const taFemalePiperModel = path.join(
    ttsRoot,
    "ta",
    "female",
    "ta_IN-HemaLatha-medium.onnx"
  );
  const taFemalePiperTokens = path.join(ttsRoot, "ta", "female", "tokens.txt");
  const taFallbackMmsModel = path.resolve(
    process.env.TTS_TA_MODEL ?? path.join(ttsRoot, "ta", "model.onnx")
  );
  const taFallbackMmsTokens = path.resolve(
    process.env.TTS_TA_TOKENS ?? path.join(ttsRoot, "ta", "tokens.txt")
  );
  const taFemaleUsesPiper =
    fs.existsSync(taFemalePiperModel) && fs.existsSync(taFemalePiperTokens);

  const taMaleModel = path.resolve(
    process.env.TTS_TA_MALE_MODEL ??
      path.join(ttsRoot, "ta", "male", "ta_IN-ValluvarNeural-medium.onnx")
  );
  const taMaleTokens = path.resolve(
    process.env.TTS_TA_MALE_TOKENS ?? path.join(ttsRoot, "ta", "male", "tokens.txt")
  );

  const enFemaleModel = path.resolve(
    process.env.TTS_EN_FEMALE_MODEL ??
      path.join(ttsRoot, "en", "female", "en_US-amy-medium.onnx")
  );
  const enFemaleTokens = path.resolve(
    process.env.TTS_EN_FEMALE_TOKENS ?? path.join(ttsRoot, "en", "female", "tokens.txt")
  );

  const enMaleModel = path.resolve(
    process.env.TTS_EN_MALE_MODEL ??
      path.join(ttsRoot, "en", "male", "en_US-ryan-medium.onnx")
  );
  const enMaleTokens = path.resolve(
    process.env.TTS_EN_MALE_TOKENS ?? path.join(ttsRoot, "en", "male", "tokens.txt")
  );

  const rawTransport = (process.env.VOICE_TRANSPORT ?? "browser_ws")
    .split("#")[0]!
    .trim()
    .toLowerCase() as VoiceTransportId;
  const validTransports: VoiceTransportId[] = [
    "livekit",
    "asterisk",
    "freeswitch",
    "opensips",
    "pipecat",
    "jambonz",
    "browser_ws",
  ];
  const voiceTransportId: VoiceTransportId = validTransports.includes(rawTransport)
    ? rawTransport
    : "browser_ws";
  const parsedSipPort = Number(process.env.SIP_PORT ?? "5060");

  return {
    host: process.env.ORCHESTRATOR_HOST ?? "127.0.0.1",
    port: Number(process.env.ORCHESTRATOR_PORT ?? "3456"),
    modelsDir: modelsRoot,
    hfCacheDir: resolveWorkspacePath(
      process.env.HF_CACHE_DIR,
      path.join("models", "hf-cache")
    ),
    hfLocalOnly: process.env.HF_LOCAL_ONLY === "true",

    vadModelPath: resolveWorkspacePath(
      process.env.VAD_MODEL_PATH,
      path.join("models", "vad", "silero_vad.onnx")
    ),
    vadThreshold: Number(process.env.VAD_THRESHOLD ?? "0.5"),
    vadTrailSilenceMs: Number(process.env.VAD_TRAIL_SILENCE_MS ?? "350"),

    whisperSiUrl: process.env.WHISPER_SI_URL ?? "http://127.0.0.1:8081",
    whisperTaUrl: process.env.WHISPER_TA_URL ?? "http://127.0.0.1:8082",
    whisperEnUrl: process.env.WHISPER_EN_URL?.trim() || "http://127.0.0.1:8084",
    asrTimeoutMs: Number(process.env.ASR_TIMEOUT_MS ?? "10000"),
    asrFallbackOnnx: process.env.ASR_FALLBACK_ONNX === "true",

    nllbModel: process.env.NLLB_MODEL ?? "Xenova/nllb-200-distilled-600M",
    nllbDtype: process.env.NLLB_DTYPE ?? "q8",

    llmProvider,
    aiModel:
      process.env.AI_MODEL ??
      process.env.OLLAMA_MODEL ??
      "qwen2.5:3b-instruct-q4_K_M",
    ollamaHost: process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434",
    llamaCppUrl: process.env.LLAMA_CPP_URL ?? "http://127.0.0.1:8083",
    providerApiKeys: {
      gemini: process.env.GEMINI_API_KEY || undefined,
      claude: process.env.ANTHROPIC_API_KEY || undefined,
      openai: process.env.OPENAI_API_KEY || undefined,
      grok: process.env.XAI_API_KEY || undefined,
      openai_compatible: process.env.OPENAI_COMPATIBLE_API_KEY || undefined,
    },
    providerBaseUrls: {
      ollama: process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434",
      llama_cpp: process.env.LLAMA_CPP_URL ?? "http://127.0.0.1:8083",
      openai_compatible:
        process.env.OPENAI_COMPATIBLE_BASE_URL ?? "https://openrouter.ai/api/v1",
    },

    mcpTimeoutMs: Number(process.env.MCP_TIMEOUT_MS ?? "800"),
    llmFirstTokenTimeoutMs: Number(process.env.LLM_FIRST_TOKEN_TIMEOUT_MS ?? "800"),
    maxClauseChars: Number(process.env.MAX_CLAUSE_CHARS ?? "65"),

    mcpHttpUrl: process.env.MCP_HTTP_URL || undefined,
    mcpServerEntry: resolveWorkspacePath(
      process.env.MCP_SERVER_ENTRY,
      path.join("apps", "mcp-server", "dist", "index.js")
    ),

    ttsVoices: {
      sin_Sinh: {
        female: {
          modelPath: siFemaleModel,
          tokensPath: siFemaleTokens,
          mode: process.env.TTS_SI_MODE === "mms" ? "mms" : "piper",
          espeakVoice: "si",
        },
        male: {
          modelPath: siMaleModel,
          tokensPath: siMaleTokens,
          mode: "piper",
          espeakVoice: "si",
        },
      },
      tam_Taml: {
        female: {
          modelPath: taFemaleUsesPiper
            ? taFemalePiperModel
            : taFallbackMmsModel,
          tokensPath: taFemaleUsesPiper
            ? taFemalePiperTokens
            : taFallbackMmsTokens,
          mode: taFemaleUsesPiper
            ? "piper"
            : process.env.TTS_TA_MODE === "piper"
              ? "piper"
              : "mms",
          espeakVoice: "ta",
        },
        male: {
          modelPath: taMaleModel,
          tokensPath: taMaleTokens,
          mode: "piper",
          espeakVoice: "ta",
        },
      },
      eng_Latn: {
        female: {
          modelPath: enFemaleModel,
          tokensPath: enFemaleTokens,
          mode: "piper",
          espeakVoice: "en-us",
        },
        male: {
          modelPath: enMaleModel,
          tokensPath: enMaleTokens,
          mode: "piper",
          espeakVoice: "en-us",
        },
      },
    },
    ttsNumThreads: Number(process.env.TTS_NUM_THREADS ?? "4"),
    localDbPath: path.resolve(process.env.LOCAL_DB_PATH ?? "./data/voicerag-local.db"),
    authSecret: process.env.AUTH_SECRET?.trim() || undefined,
    googleClientId: process.env.GOOGLE_CLIENT_ID?.trim() || undefined,
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() || undefined,
    voiceTransport: {
      transport: voiceTransportId,
      livekitUrl: process.env.LIVEKIT_URL?.trim() || "ws://127.0.0.1:7880",
      livekitApiKey: process.env.LIVEKIT_API_KEY?.trim() || "devkey",
      livekitApiSecret: process.env.LIVEKIT_API_SECRET?.trim() || "secret",
      sipPort: Number.isFinite(parsedSipPort) && parsedSipPort > 0 ? parsedSipPort : 5060,
      sipRtpPortRange: process.env.SIP_RTP_PORT_RANGE?.trim() || "10000-20000",
      pbxSipDomain: process.env.PBX_SIP_DOMAIN?.trim() || "",
      pbxSipUsername: process.env.PBX_SIP_USERNAME?.trim() || "",
      pbxSipPassword: process.env.PBX_SIP_PASSWORD?.trim() || "",
      pbxFallbackExtension: process.env.PBX_FALLBACK_EXTENSION?.trim() || "100",
      pipecatUrl: process.env.PIPECAT_URL?.trim() || "ws://127.0.0.1:8765",
      jambonzWsUrl: process.env.JAMBONZ_WS_URL?.trim() || "ws://127.0.0.1:3001",
      codecPreference: "opus",
      asteriskAudiosocketPort: Number(process.env.ASTERISK_AUDIOSOCKET_PORT ?? "9092") || 9092,
      asteriskAriUrl: process.env.ASTERISK_ARI_URL?.trim() || "",
      asteriskAriUsername: process.env.ASTERISK_ARI_USERNAME?.trim() || "",
      asteriskAriPassword: process.env.ASTERISK_ARI_PASSWORD?.trim() || "",
      freeswitchEslHost: process.env.FREESWITCH_ESL_HOST?.trim() || "127.0.0.1",
      freeswitchEslPort: Number(process.env.FREESWITCH_ESL_PORT ?? "8021") || 8021,
      freeswitchEslPassword: process.env.FREESWITCH_ESL_PASSWORD?.trim() || "ClueCon",
      opensipsMiUrl: process.env.OPENSIPS_MI_URL?.trim() || "http://127.0.0.1:8888/mi",
    },
  };
}
