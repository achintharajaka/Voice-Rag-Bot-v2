import path from "node:path";

export interface OrchestratorConfig {
  host: string;
  port: number;
  hfCacheDir: string;
  hfLocalOnly: boolean;

  vadModelPath: string;
  vadThreshold: number;
  vadTrailSilenceMs: number;

  whisperSiUrl: string;
  whisperTaUrl: string;
  asrTimeoutMs: number;
  asrFallbackOnnx: boolean;

  nllbModel: string;
  nllbDtype: string;

  llmProvider: "ollama" | "llama_cpp";
  ollamaHost: string;
  ollamaModel: string;
  llamaCppUrl: string;

  mcpTimeoutMs: number;
  llmFirstTokenTimeoutMs: number;
  maxClauseChars: number;

  mcpHttpUrl?: string;
  mcpServerEntry: string;

  ttsSiModel: string;
  ttsSiTokens: string;
  ttsSiMode: "piper" | "mms";
  ttsTaModel: string;
  ttsTaTokens: string;
  ttsTaMode: "piper" | "mms";
  ttsNumThreads: number;
}

export function loadOrchestratorConfig(): OrchestratorConfig {
  const llmProviderRaw = (process.env.LLM_PROVIDER ?? "ollama").toLowerCase();
  const llmProvider: OrchestratorConfig["llmProvider"] =
    llmProviderRaw === "llama_cpp" ? "llama_cpp" : "ollama";

  return {
    host: process.env.ORCHESTRATOR_HOST ?? "127.0.0.1",
    port: Number(process.env.ORCHESTRATOR_PORT ?? "3000"),
    hfCacheDir: path.resolve(process.env.HF_CACHE_DIR ?? "./models/hf-cache"),
    hfLocalOnly: process.env.HF_LOCAL_ONLY === "true",

    vadModelPath: path.resolve(process.env.VAD_MODEL_PATH ?? "./models/vad/silero_vad.onnx"),
    vadThreshold: Number(process.env.VAD_THRESHOLD ?? "0.5"),
    vadTrailSilenceMs: Number(process.env.VAD_TRAIL_SILENCE_MS ?? "350"),

    whisperSiUrl: process.env.WHISPER_SI_URL ?? "http://127.0.0.1:8081",
    whisperTaUrl: process.env.WHISPER_TA_URL ?? "http://127.0.0.1:8082",
    asrTimeoutMs: Number(process.env.ASR_TIMEOUT_MS ?? "2500"),
    asrFallbackOnnx: process.env.ASR_FALLBACK_ONNX !== "false",

    nllbModel: process.env.NLLB_MODEL ?? "Xenova/nllb-200-distilled-600M",
    nllbDtype: process.env.NLLB_DTYPE ?? "q8",

    llmProvider,
    ollamaHost: process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434",
    ollamaModel: process.env.OLLAMA_MODEL ?? "qwen2.5:3b-instruct-q4_K_M",
    llamaCppUrl: process.env.LLAMA_CPP_URL ?? "http://127.0.0.1:8083",

    mcpTimeoutMs: Number(process.env.MCP_TIMEOUT_MS ?? "200"),
    llmFirstTokenTimeoutMs: Number(process.env.LLM_FIRST_TOKEN_TIMEOUT_MS ?? "800"),
    maxClauseChars: Number(process.env.MAX_CLAUSE_CHARS ?? "65"),

    mcpHttpUrl: process.env.MCP_HTTP_URL || undefined,
    mcpServerEntry: path.resolve(
      process.env.MCP_SERVER_ENTRY ?? "../mcp-server/dist/index.js"
    ),

    ttsSiModel: path.resolve(
      process.env.TTS_SI_MODEL ?? "./models/tts/si/si_LK-sinhala-medium.onnx"
    ),
    ttsSiTokens: path.resolve(
      process.env.TTS_SI_TOKENS ?? "./models/tts/si/tokens.txt"
    ),
    ttsSiMode: process.env.TTS_SI_MODE === "mms" ? "mms" : "piper",
    ttsTaModel: path.resolve(process.env.TTS_TA_MODEL ?? "./models/tts/ta/model.onnx"),
    ttsTaTokens: path.resolve(process.env.TTS_TA_TOKENS ?? "./models/tts/ta/tokens.txt"),
    ttsTaMode: process.env.TTS_TA_MODE === "piper" ? "piper" : "mms",
    ttsNumThreads: Number(process.env.TTS_NUM_THREADS ?? "4"),
  };
}
