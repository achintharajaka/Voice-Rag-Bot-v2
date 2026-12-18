import type {
  AiProviderId,
  MemoryEngineId,
  MemoryEnginePreset,
  ProviderPreset,
  VoiceTransportId,
  VoiceTransportPreset,
} from "./types.js";

export const VOICE_TRANSPORT_CATALOG: Record<VoiceTransportId, VoiceTransportPreset> = {
  livekit: {
    id: "livekit",
    label: "LiveKit (Self-Hosted) + SIP",
    license: "Apache-2.0 Self-Hosted",
    defaultUrl: "ws://127.0.0.1:7880",
    tagline: "Self-hosted LiveKit SFU + SIP Bridge + Redis (Zero Cloud)",
    description:
      "Connects local livekit/livekit-server and livekit/sip containers or binaries for WebRTC media, SIP trunking (OPUS/PCMU/PCMA), DTMF, and PBX call transfers.",
    features: [
      "Self-hosted WebRTC SFU",
      "SIP INVITE / REFER / DTMF",
      "OPUS 48kHz & PCMU/PCMA 8kHz",
    ],
    supportsSip: true,
  },
  asterisk: {
    id: "asterisk",
    label: "Asterisk / FreePBX (AudioSocket + ARI)",
    license: "GPLv2 Open Telephony",
    defaultUrl: "tcp://127.0.0.1:9092",
    tagline: "Direct Asterisk chan_audiosocket PCM + ARI Call Control",
    description:
      "Streams low-latency 8kHz/16kHz PCM directly from Asterisk or FreePBX AudioSocket(uuid, host:port) dialplan plus ARI HTTP call transfer, DTMF, and hangup — or trunks via LiveKit SIP.",
    features: [
      "Asterisk chan_audiosocket TCP",
      "ARI redirect / hangup / DTMF",
      "PJSIP & FreePBX compatible",
    ],
    supportsSip: true,
  },
  freeswitch: {
    id: "freeswitch",
    label: "FreeSWITCH (mod_audio_stream + ESL)",
    license: "MPL-1.1 Open Telephony",
    defaultUrl: "ws://127.0.0.1:3456/ws/freeswitch",
    tagline: "Dedicated FreeSWITCH mod_audio_stream WS + ESL TCP Control",
    description:
      "Receives bidirectional 8kHz/16kHz audio streams from FreeSWITCH mod_audio_stream and executes uuid_transfer, uuid_kill, and uuid_send_dtmf over FreeSWITCH Event Socket (ESL).",
    features: [
      "FreeSWITCH mod_audio_stream",
      "ESL TCP :8021 call control",
      "PCMU/PCMA 8kHz & L16 16kHz",
    ],
    supportsSip: true,
  },
  opensips: {
    id: "opensips",
    label: "OpenSIPS SIP Proxy / SBC + Media Bridge",
    license: "GPLv2 Carrier SIP Proxy",
    defaultUrl: "http://127.0.0.1:8888/mi",
    tagline: "OpenSIPS Signaling Proxy / Registrar + mi_http + LiveKit SIP",
    description:
      "Integrates OpenSIPS as an upstream SIP proxy, registrar, and DID router via mi_http JSON-RPC in front of LiveKit SIP (or FreeSWITCH/Asterisk) for carrier-scale SIP routing.",
    features: [
      "OpenSIPS mi_http monitoring",
      "DID routing & SIP registrar",
      "Dialogs & REFER call control",
    ],
    supportsSip: true,
  },
  pipecat: {
    id: "pipecat",
    label: "Pipecat Voice Pipeline",
    license: "BSD-2-Clause Self-Hosted",
    defaultUrl: "ws://127.0.0.1:8765",
    tagline: "Local Pipecat WebRTC / WebSocket Voice Bridge",
    description:
      "Streams bidirectional 16kHz PCM audio and interruption signals with a local open-source Pipecat voice pipeline server.",
    features: [
      "WebSocket / WebRTC audio bridge",
      "Barge-in interrupt signaling",
      "16kHz PCM streaming",
    ],
    supportsSip: true,
  },
  jambonz: {
    id: "jambonz",
    label: "Jambonz WebSocket Listen",
    license: "MIT Open Telephony",
    defaultUrl: "ws://127.0.0.1:3001",
    tagline: "Jambonz WebSocket Audio & Call Verbs",
    description:
      "Bridges SIP/PSTN calls from self-hosted Jambonz listen verbs with L16/PCMU/PCMA resampling, transfer, hangup, and DTMF control.",
    features: [
      "Jambonz WS listen bridge",
      "PCMU/PCMA 8kHz <-> 16kHz",
      "SIP transfer & DTMF hooks",
    ],
    supportsSip: true,
  },
  browser_ws: {
    id: "browser_ws",
    label: "Browser WebSocket (Studio Fallback)",
    license: "Built-In MIT Local",
    defaultUrl: "ws://127.0.0.1:3456/ws",
    tagline: "Direct Browser AudioWorklet WebSocket Transport",
    description:
      "Uses the built-in Fastify WebSocket endpoint directly from the web Studio UI with zero external media servers or SIP containers.",
    features: [
      "Zero extra daemons",
      "Direct 16kHz AudioWorklet PCM",
      "Instant local Studio mode",
    ],
    supportsSip: false,
  },
};

export const MEMORY_ENGINE_CATALOG: Record<MemoryEngineId, MemoryEnginePreset> = {
  openviking: {
    id: "openviking",
    label: "OpenViking Context DB",
    license: "Apache-2.0 / MIT Local",
    defaultExternalUrl: "http://127.0.0.1:3333",
    tagline: "Virtual URI Filesystem + L0/L1/L2 Progressive Hybrid RAG",
    description:
      "Runs natively over LanceDB + Xenova/bge-m3 with structured viking:// namespaces, domain glossaries, and instant document retrieval.",
    features: [
      "viking:// URI namespaces",
      "LanceDB vector + keyword search",
      "Trilingual glossaries & knowledge docs",
    ],
  },
  hindsight: {
    id: "hindsight",
    label: "Hindsight Agent Memory",
    license: "MIT Open Source (vectorize-io/hindsight)",
    defaultExternalUrl: "http://127.0.0.1:8888",
    tagline: "Retain, TEMPR 4-Way Recall & Reflect Mental Models",
    description:
      "MIT-licensed Hindsight architecture using Memory Banks, Retain (World Facts & Experiences), 4-way TEMPR RRF Recall (Semantic + BM25 + Entity Graph + Time), and Reflect insights.",
    features: [
      "Retain world, experience & opinion units",
      "TEMPR 4-way RRF recall + entity linking",
      "Reflect observations & optional MIT Docker bridge",
    ],
  },
  supermemory: {
    id: "supermemory",
    label: "Supermemory Graph",
    license: "MIT Open Source / Cloud API",
    defaultExternalUrl: "http://127.0.0.1:6767",
    defaultCloudUrl: "https://api.supermemory.ai",
    supportsApiKey: true,
    tagline: "Memory Graph, Static+Dynamic User Profile & Contradiction Superseding",
    description:
      "Connect to Supermemory Cloud (api.supermemory.ai) using your Supermemory API key, run a self-hosted daemon, or use the built-in MIT Memory Graph offline.",
    features: [
      "Supermemory Cloud API key & v5 /ns/*",
      "Static + Dynamic user profile synthesis",
      "Fact graph & automatic superseding",
    ],
  },
};

export const PROVIDER_CATALOG: Record<AiProviderId, ProviderPreset> = {
  ollama: {
    id: "ollama",
    label: "Ollama (Local GPU / CPU)",
    isLocal: true,
    requiresApiKey: false,
    defaultBaseUrl: "http://127.0.0.1:11434",
    defaultModels: [
      "qwen2.5:3b-instruct-q4_K_M",
      "qwen2.5:7b-instruct-q4_K_M",
      "llama3.1:8b",
      "gemma2:9b",
    ],
    description: "Zero-cost private local LLM inference via Ollama daemon.",
  },
  llama_cpp: {
    id: "llama_cpp",
    label: "llama.cpp Server (Local)",
    isLocal: true,
    requiresApiKey: false,
    defaultBaseUrl: "http://127.0.0.1:8083",
    defaultModels: ["qwen2.5-7b-instruct-q4_k_m.gguf", "local-gguf"],
    description: "Local OpenAI-compatible GGUF server (llama-server).",
  },
  local_nllb: {
    id: "local_nllb",
    label: "Local NLLB-200 ONNX Only",
    isLocal: true,
    requiresApiKey: false,
    defaultModels: ["Xenova/nllb-200-distilled-600M"],
    description: "Offline ONNX neural machine translation without an LLM.",
  },
  gemini: {
    id: "gemini",
    label: "Google Gemini API",
    isLocal: false,
    requiresApiKey: true,
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    defaultModels: [
      "gemini-3.5-flash-lite",
      "gemini-3.5-flash",
      "gemini-3-flash-preview",
      "gemini-4-hydrogen",
      "gemini-2.5-pro",
    ],
    description: "Google Gemini models via Gemini REST streaming API.",
  },
  claude: {
    id: "claude",
    label: "Anthropic Claude API",
    isLocal: false,
    requiresApiKey: true,
    defaultBaseUrl: "https://api.anthropic.com/v1",
    defaultModels: [
      "claude-sonnet-4-20250514",
      "claude-3-7-sonnet-latest",
      "claude-3-5-haiku-latest",
    ],
    description: "Anthropic Claude models via Messages SSE API.",
  },
  openai: {
    id: "openai",
    label: "OpenAI API",
    isLocal: false,
    requiresApiKey: true,
    defaultBaseUrl: "https://api.openai.com/v1",
    defaultModels: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini", "gpt-4.1"],
    description: "OpenAI GPT models via Chat Completions streaming API.",
  },
  grok: {
    id: "grok",
    label: "xAI Grok API",
    isLocal: false,
    requiresApiKey: true,
    defaultBaseUrl: "https://api.x.ai/v1",
    defaultModels: ["grok-3-mini", "grok-3", "grok-2-latest"],
    description: "xAI Grok models via xAI OpenAI-compatible API.",
  },
  openai_compatible: {
    id: "openai_compatible",
    label: "Custom OpenAI-Compatible (OpenRouter / Groq / vLLM)",
    isLocal: false,
    requiresApiKey: true,
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    defaultModels: [
      "meta-llama/llama-3.3-70b-instruct",
      "deepseek/deepseek-chat-v3-0324",
      "llama-3.3-70b-versatile",
    ],
    description: "Any OpenAI-compatible endpoint with custom Base URL & model ID.",
  },
};
