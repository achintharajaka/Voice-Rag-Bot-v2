import type { LangCode } from "./types.js";

export type ModelCategory =
  | "vad"
  | "asr"
  | "tts"
  | "translation"
  | "embeddings"
  | "llm";

export type DownloadableModelId =
  | "silero_vad"
  | "whisper_bin_cpu"
  | "whisper_bin_cuda"
  | "whisper_si"
  | "whisper_ta"
  | "whisper_en"
  | "tts_si_female"
  | "tts_si_male"
  | "tts_ta_female"
  | "tts_ta_mms"
  | "tts_ta_male"
  | "tts_en_female"
  | "tts_en_male"
  | "nllb_200"
  | "bge_m3";

export type DownloadStatus =
  | "not_installed"
  | "queued"
  | "downloading"
  | "paused"
  | "processing"
  | "installed"
  | "error"
  | "cancelled";

export interface ModelCatalogItem {
  id: DownloadableModelId;
  name: string;
  category: ModelCategory;
  languages: LangCode[];
  estimatedBytes: number;
  shortDescription: string;
  friendlyPurpose: string;
  whenNeeded: string;
  requirementsNote: string;
  license: string;
  optional: boolean;
  recommendedStarter?: boolean;
  requiresIds?: DownloadableModelId[];
  platformFilter?: "win32" | "all";
  serviceToStart?: "whisper-si" | "whisper-ta" | "whisper-en";
}

export interface ModelDownloadState {
  id: string;
  kind: "model" | "ollama";
  name: string;
  category: ModelCategory;
  status: DownloadStatus;
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  currentFile?: string;
  filesCompleted?: number;
  filesTotal?: number;
  partBytesOnDisk: number;
  installedOnDisk: boolean;
  activeInMemory: boolean;
  statusMessage?: string;
  error?: string;
  updatedAt: number;
}

export interface OllamaRecommendedModel {
  tag: string;
  name: string;
  estimatedBytes: number;
  description: string;
  ramRequirement: string;
}

export type OptionalDockerServiceId =
  | "redis"
  | "livekit-server"
  | "livekit-sip"
  | "opensips";

export interface OptionalDockerServiceCatalogItem {
  id: OptionalDockerServiceId;
  name: string;
  image: string;
  profile: string;
  ports: string;
  estimatedBytes: number;
  shortDescription: string;
  whenNeeded: string;
}

export interface ManagedServiceInfo {
  id: string;
  kind: "native" | "docker";
  name: string;
  description: string;
  whenNeeded: string;
  port?: number;
  portsText?: string;
  status:
    | "running"
    | "stopped"
    | "starting"
    | "stopping"
    | "pulling"
    | "not_installed"
    | "unavailable"
    | "error";
  installed: boolean;
  canStart: boolean;
  externalProcess?: boolean;
  detail: string;
  missingRequirements?: string[];
  dockerImage?: string;
  dockerProfile?: string;
  pullProgress?: {
    percent: number;
    downloadedBytes: number;
    totalBytes: number;
    statusText: string;
    paused?: boolean;
  };
  recentLogs: string[];
  updatedAt: number;
}

export interface DockerOverviewStatus {
  cliInstalled: boolean;
  daemonRunning: boolean;
  desktopInstalled: boolean;
  desktopPath?: string;
  composeFilePresent: boolean;
  dockerInfoDetail?: string;
  services: ManagedServiceInfo[];
}

export interface OllamaModelSummary {
  name: string;
  size: number;
  modifiedAt?: string;
}

export interface OllamaOverviewStatus {
  cliInstalled: boolean;
  running: boolean;
  host: string;
  models: OllamaModelSummary[];
  detail: string;
}

export interface ServicesSnapshot {
  nativeServices: ManagedServiceInfo[];
  ollama: OllamaOverviewStatus;
  docker: DockerOverviewStatus;
  whisperHardware: "cpu" | "cuda";
  platform: string;
}

export interface SystemCapabilitiesSummary {
  platform: string;
  arch: string;
  modelsDir: string;
  diskFreeBytes: number | null;
  nvidiaGpuDetected: boolean;
}

const MB = 1024 * 1024;
const GB = 1024 * 1024 * 1024;

export const MODEL_CATALOG: ModelCatalogItem[] = [
  {
    id: "silero_vad",
    name: "Smart Speech & Interrupt Detector (Silero VAD)",
    category: "vad",
    languages: ["sin_Sinh", "tam_Taml", "eng_Latn"],
    estimatedBytes: 2 * MB,
    shortDescription: "Tiny neural detector that knows when you start or finish speaking.",
    friendlyPurpose:
      "Lets you interrupt the AI naturally mid-sentence while using your microphone, and ignores background room noise.",
    whenNeeded:
      "Recommended if you plan to use your microphone. Without it, a simpler volume detector is used automatically.",
    requirementsNote: "2 MB disk • Works on every PC (CPU)",
    license: "MIT",
    optional: true,
    recommendedStarter: true,
    platformFilter: "all",
  },
  {
    id: "whisper_bin_cpu",
    name: "Whisper Speech Engine (Standard CPU)",
    category: "asr",
    languages: ["sin_Sinh", "tam_Taml", "eng_Latn"],
    estimatedBytes: 14 * MB,
    shortDescription: "Core offline speech-to-text program that works on every Windows PC.",
    friendlyPurpose:
      "Runs local speech recognition models privately on your computer without sending voice recordings to the cloud.",
    whenNeeded:
      "Required only if you want offline microphone transcription with Whisper models. Not needed for typing or browser fallback.",
    requirementsNote: "14 MB disk • Works on any CPU (No GPU needed)",
    license: "MIT (whisper.cpp)",
    optional: true,
    recommendedStarter: true,
    platformFilter: "win32",
  },
  {
    id: "whisper_bin_cuda",
    name: "Whisper Speech Engine (NVIDIA GPU CUDA)",
    category: "asr",
    languages: ["sin_Sinh", "tam_Taml", "eng_Latn"],
    estimatedBytes: 195 * MB,
    shortDescription: "GPU-accelerated speech engine for PCs with an NVIDIA graphics card.",
    friendlyPurpose:
      "Makes Sinhala, Tamil, and English speech recognition faster using your NVIDIA GPU.",
    whenNeeded:
      "Optional alternative to the Standard CPU engine — choose this only if your Windows PC has an NVIDIA GPU.",
    requirementsNote: "195 MB disk • Requires NVIDIA GPU (CUDA 12.x)",
    license: "MIT (whisper.cpp)",
    optional: true,
    platformFilter: "win32",
  },
  {
    id: "whisper_en",
    name: "English Speech-to-Text Model (Whisper Base EN)",
    category: "asr",
    languages: ["eng_Latn"],
    estimatedBytes: 60 * MB,
    shortDescription: "Fast, lightweight offline speech recognition for English.",
    friendlyPurpose:
      "Converts your spoken English words into accurate text completely offline on port 8084.",
    whenNeeded:
      "Download this if you want to talk to the AI in English offline.",
    requirementsNote: "60 MB disk • ~250 MB RAM",
    license: "MIT (whisper.cpp)",
    optional: true,
    recommendedStarter: true,
    requiresIds: ["whisper_bin_cpu"],
    serviceToStart: "whisper-en",
  },
  {
    id: "whisper_si",
    name: "Sinhala Speech-to-Text Model (Whisper Small SI)",
    category: "asr",
    languages: ["sin_Sinh"],
    estimatedBytes: 264 * MB,
    shortDescription: "Offline Sinhala (සිංහල) speech recognition tuned for Sri Lankan speech.",
    friendlyPurpose:
      "Listens to spoken Sinhala into your microphone and types accurate Sinhala script privately on port 8081.",
    whenNeeded:
      "Download this if you plan to speak Sinhala into your microphone.",
    requirementsNote: "264 MB disk • ~500 MB RAM",
    license: "Open Weights",
    optional: true,
    requiresIds: ["whisper_bin_cpu"],
    serviceToStart: "whisper-si",
  },
  {
    id: "whisper_ta",
    name: "Tamil Speech-to-Text Model (Whisper Small TA)",
    category: "asr",
    languages: ["tam_Taml"],
    estimatedBytes: 190 * MB,
    shortDescription: "Offline Tamil (தமிழ்) speech recognition model.",
    friendlyPurpose:
      "Listens to spoken Tamil into your microphone and types accurate Tamil script privately on port 8082.",
    whenNeeded:
      "Download this if you plan to speak Tamil into your microphone.",
    requirementsNote: "190 MB disk • ~450 MB RAM",
    license: "Open Weights",
    optional: true,
    requiresIds: ["whisper_bin_cpu"],
    serviceToStart: "whisper-ta",
  },
  {
    id: "tts_en_female",
    name: "English Female Voice — Amy (Piper Neural)",
    category: "tts",
    languages: ["eng_Latn"],
    estimatedBytes: 63 * MB,
    shortDescription: "Clear, natural offline English female voice.",
    friendlyPurpose:
      "Reads AI answers aloud in a natural female English voice with zero cloud fees.",
    whenNeeded:
      "Optional. Without it, your browser's built-in voice or text-only reading can still be used.",
    requirementsNote: "63 MB disk • Fast CPU synthesis",
    license: "MIT (Piper)",
    optional: true,
    recommendedStarter: true,
  },
  {
    id: "tts_en_male",
    name: "English Male Voice — Ryan (Piper Neural)",
    category: "tts",
    languages: ["eng_Latn"],
    estimatedBytes: 63 * MB,
    shortDescription: "Clear, natural offline English male voice.",
    friendlyPurpose:
      "Reads AI answers aloud in a natural male English voice completely offline.",
    whenNeeded:
      "Download only if you want the Male English voice option.",
    requirementsNote: "63 MB disk • Fast CPU synthesis",
    license: "MIT (Piper)",
    optional: true,
  },
  {
    id: "tts_si_female",
    name: "Sinhala Female Voice — Kavya (Piper Neural)",
    category: "tts",
    languages: ["sin_Sinh"],
    estimatedBytes: 63 * MB,
    shortDescription: "Natural Sri Lankan Sinhala (සිංහල) female spoken voice.",
    friendlyPurpose:
      "Speaks Sinhala answers and translations aloud clearly offline.",
    whenNeeded:
      "Download if you want the bot to speak Sinhala aloud in a female voice.",
    requirementsNote: "63 MB disk • Fast CPU synthesis",
    license: "Open Weights (OpenSLR-30 / Piper)",
    optional: true,
  },
  {
    id: "tts_si_male",
    name: "Sinhala Male Voice — Kasun (Piper Neural)",
    category: "tts",
    languages: ["sin_Sinh"],
    estimatedBytes: 63 * MB,
    shortDescription: "Natural Sri Lankan Sinhala (සිංහල) male spoken voice.",
    friendlyPurpose:
      "Speaks Sinhala answers and translations aloud in a male voice completely offline.",
    whenNeeded:
      "Download only if you want the Male Sinhala voice option.",
    requirementsNote: "63 MB disk • Fast CPU synthesis",
    license: "Open Weights",
    optional: true,
  },
  {
    id: "tts_ta_female",
    name: "Tamil Female Voice — Nila (Piper Neural)",
    category: "tts",
    languages: ["tam_Taml"],
    estimatedBytes: 63 * MB,
    shortDescription: "Natural Tamil (தமிழ்) female spoken voice.",
    friendlyPurpose:
      "Speaks Tamil answers and translations aloud clearly offline.",
    whenNeeded:
      "Download if you want the bot to speak Tamil aloud in a female voice.",
    requirementsNote: "63 MB disk • Fast CPU synthesis",
    license: "Open Weights (Piper)",
    optional: true,
  },
  {
    id: "tts_ta_male",
    name: "Tamil Male Voice — Valluvar (Piper Neural)",
    category: "tts",
    languages: ["tam_Taml"],
    estimatedBytes: 63 * MB,
    shortDescription: "Natural Tamil (தமிழ்) male spoken voice.",
    friendlyPurpose:
      "Speaks Tamil answers and translations aloud in a male voice completely offline.",
    whenNeeded:
      "Download only if you want the Male Tamil voice option.",
    requirementsNote: "63 MB disk • Fast CPU synthesis",
    license: "Open Weights (Piper)",
    optional: true,
  },
  {
    id: "tts_ta_mms",
    name: "Tamil Backup Voice (Meta MMS-TTS ONNX)",
    category: "tts",
    languages: ["tam_Taml"],
    estimatedBytes: 105 * MB,
    shortDescription: "Alternative Meta MMS Tamil voice engine.",
    friendlyPurpose:
      "Acts as an extra offline fallback voice for Tamil if Nila/Valluvar are not installed.",
    whenNeeded:
      "Optional — skip if you download Nila or Valluvar above.",
    requirementsNote: "105 MB disk • CPU synthesis",
    license: "CC-BY-NC 4.0 (Meta MMS)",
    optional: true,
  },
  {
    id: "nllb_200",
    name: "Offline Translation Bridge (Meta NLLB-200 600M)",
    category: "translation",
    languages: ["sin_Sinh", "tam_Taml", "eng_Latn"],
    estimatedBytes: 917 * MB,
    shortDescription:
      "Large offline Sinhala <-> Tamil <-> English neural translator.",
    friendlyPurpose:
      "Translates sentences between Sinhala, Tamil, and English completely offline without needing Gemini, OpenAI, or Ollama.",
    whenNeeded:
      "Optional! Skip if you use Gemini/OpenAI/Claude/Ollama. Download only if you want 100% offline translation without an LLM or as an offline safety net.",
    requirementsNote: "917 MB disk • ~1.5 GB RAM",
    license: "CC-BY-NC 4.0 (Meta)",
    optional: true,
  },
  {
    id: "bge_m3",
    name: "High-Accuracy Document Search (BGE-M3 Embeddings)",
    category: "embeddings",
    languages: ["sin_Sinh", "tam_Taml", "eng_Latn"],
    estimatedBytes: 592 * MB,
    shortDescription:
      "Deep multilingual AI search model for uploaded PDFs, Excel, and memories.",
    friendlyPurpose:
      "Improves semantic search meaning across Sinhala, Tamil, and English documents (for example matching synonyms).",
    whenNeeded:
      "Optional! The app already includes a fast, zero-download built-in local search engine that works immediately.",
    requirementsNote: "592 MB disk • ~900 MB RAM",
    license: "MIT (BAAI)",
    optional: true,
  },
];

export const OLLAMA_RECOMMENDED_MODELS: OllamaRecommendedModel[] = [
  {
    tag: "qwen2.5:3b-instruct-q4_K_M",
    name: "Qwen 2.5 (3B) — Fast Starter",
    estimatedBytes: Math.round(1.9 * GB),
    description:
      "Best balance of speed and Sinhala / Tamil / English quality for everyday laptops.",
    ramRequirement: "4+ GB free RAM",
  },
  {
    tag: "gemma2:2b",
    name: "Gemma 2 (2B) — Ultra Light",
    estimatedBytes: Math.round(1.6 * GB),
    description: "Very compact offline AI model for PCs with limited memory.",
    ramRequirement: "3+ GB free RAM",
  },
  {
    tag: "llama3.2:3b",
    name: "Llama 3.2 (3B) — English & Chat",
    estimatedBytes: Math.round(2.0 * GB),
    description: "Responsive general conversational model from Meta.",
    ramRequirement: "4+ GB free RAM",
  },
  {
    tag: "qwen2.5:7b-instruct-q4_K_M",
    name: "Qwen 2.5 (7B) — High Accuracy",
    estimatedBytes: Math.round(4.7 * GB),
    description:
      "Richer reasoning and smoother Sinhala/Tamil phrasing when your PC has 8+ GB RAM or a GPU.",
    ramRequirement: "8+ GB free RAM / GPU",
  },
];

export const OPTIONAL_DOCKER_SERVICES: OptionalDockerServiceCatalogItem[] = [
  {
    id: "redis",
    name: "Redis State Store (Optional Telephony)",
    image: "redis:7-alpine",
    profile: "telephony",
    ports: "6379",
    estimatedBytes: 40 * MB,
    shortDescription: "Lightweight memory store used only by LiveKit SIP phone bridging.",
    whenNeeded:
      "Only needed if you run self-hosted LiveKit + SIP telephony containers.",
  },
  {
    id: "livekit-server",
    name: "LiveKit WebRTC Server (Optional Telephony)",
    image: "livekit/livekit-server:latest",
    profile: "telephony",
    ports: "7880, 7881",
    estimatedBytes: 85 * MB,
    shortDescription: "Self-hosted real-time audio/video room server.",
    whenNeeded:
      "Not needed for normal browser voice chat (Browser WebSocket works without Docker). Needed only for LiveKit SIP or multi-party WebRTC rooms.",
  },
  {
    id: "livekit-sip",
    name: "LiveKit SIP Phone Bridge (Optional Telephony)",
    image: "livekit/sip:latest",
    profile: "telephony",
    ports: "5060, 10000-10100/udp",
    estimatedBytes: 180 * MB,
    shortDescription: "Connects real PBX / SIP phone trunks into LiveKit rooms.",
    whenNeeded:
      "Only needed if you connect IP phones or a SIP trunk via LiveKit.",
  },
  {
    id: "opensips",
    name: "OpenSIPS Carrier SIP Proxy (Optional Telephony)",
    image: "opensips/opensips:latest",
    profile: "opensips",
    ports: "5062, 8888",
    estimatedBytes: 120 * MB,
    shortDescription: "Carrier-grade SIP router / registrar in front of LiveKit SIP.",
    whenNeeded:
      "Advanced telecom setups only. Skip for normal desktop/browser usage.",
  },
];

export function formatCatalogBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
