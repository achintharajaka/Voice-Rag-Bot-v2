import type {
  AiProviderId,
  MemoryEngineId,
  SubsystemHealth,
  UiLanguage,
  VoiceTransportId,
} from "@voice-rag/shared";
import { getCopy, type UiCopy } from "./i18n";
import type { InfoTopicId } from "./ui-types";

export type DiagnosticStatus = "ok" | "warn" | "error" | "checking";

export interface ServiceDiagnosticItem {
  id: "llm" | "whisper" | "vad" | "nllb" | "tts" | "memory" | "telephony";
  label: string;
  status: DiagnosticStatus;
  statusBadge: string;
  detail: string;
  setupTopic: InfoTopicId;
  actionTab?: "models" | "memory" | "settings";
  canManageInSettings?: boolean;
}

export interface SystemDiagnosticsSummary {
  overallStatus: DiagnosticStatus;
  overallLabel: string;
  readyCount: number;
  warnCount: number;
  errorCount: number;
  totalCount: number;
  items: ServiceDiagnosticItem[];
}

function mapProviderToTopic(provider?: AiProviderId | "fallback_nllb"): InfoTopicId {
  if (provider === "gemini") return "gemini";
  if (provider === "ollama" || provider === "llama_cpp") return "ollama";
  return "cloud_ai";
}

function mapMemoryToTopic(engine?: MemoryEngineId): InfoTopicId {
  if (engine === "hindsight") return "hindsight";
  if (engine === "supermemory") return "supermemory";
  return "openviking";
}

function mapTransportToTopic(transport?: VoiceTransportId): InfoTopicId {
  switch (transport) {
    case "asterisk":
      return "asterisk";
    case "freeswitch":
      return "freeswitch";
    case "opensips":
      return "opensips";
    case "pipecat":
    case "jambonz":
      return "pipecat_jambonz";
    case "livekit":
    case "browser_ws":
    default:
      return "livekit_sip";
  }
}

export function computeServiceDiagnostics(
  health: SubsystemHealth | null | undefined,
  uiLang: UiLanguage = "en"
): SystemDiagnosticsSummary {
  const copy: UiCopy = getCopy(uiLang);
  const d = copy.diagnostics;

  if (!health) {
    const ids: ServiceDiagnosticItem["id"][] = [
      "llm",
      "whisper",
      "vad",
      "nllb",
      "tts",
      "memory",
      "telephony",
    ];
    return {
      overallStatus: "checking",
      overallLabel: d.overallChecking,
      readyCount: 0,
      warnCount: 0,
      errorCount: 0,
      totalCount: ids.length,
      items: ids.map((id) => ({
        id,
        label: d.serviceLabels[id],
        status: "checking",
        statusBadge: d.badgeChecking,
        detail: d.messages.checkingHealth,
        setupTopic: id === "llm" ? "gemini" : id === "telephony" ? "livekit_sip" : id === "memory" ? "openviking" : id,
      })),
    };
  }

  const items: ServiceDiagnosticItem[] = [];

  // 1. AI Brain (LLM)
  const configuredProvider = health.llmProviderConfigured ?? (health.llm !== "fallback_nllb" ? health.llm : undefined);
  const llmOk = health.llmOk ?? health.llm !== "fallback_nllb";
  const llmStatus: DiagnosticStatus = llmOk ? "ok" : "error";
  items.push({
    id: "llm",
    label: d.serviceLabels.llm,
    status: llmStatus,
    statusBadge: llmOk ? d.badgeReady : d.badgeSetupNeeded,
    detail: llmOk
      ? health.llmDetail || `${d.messages.llmReady} (${health.llmModel ?? configuredProvider ?? "AI"})`
      : health.llmDetail || d.messages.llmFallback,
    setupTopic: mapProviderToTopic(configuredProvider),
    actionTab: "models",
  });

  // 2. Whisper STT (SI :8081, TA :8082, EN :8084)
  const siReady = health.whisperSi === "ready";
  const taReady = health.whisperTa === "ready";
  const enReady = health.whisperEn === "ready";
  const missingWhispers: string[] = [];
  if (!siReady) missingWhispers.push("Sinhala (:8081)");
  if (!taReady) missingWhispers.push("Tamil (:8082)");
  if (!enReady) missingWhispers.push(`English (:8084 — ${health.whisperEn})`);

  const whisperStatus: DiagnosticStatus =
    siReady && taReady && enReady
      ? "ok"
      : siReady || taReady || enReady
        ? "warn"
        : "error";
  items.push({
    id: "whisper",
    label: d.serviceLabels.whisper,
    status: whisperStatus,
    statusBadge:
      whisperStatus === "ok"
        ? d.badgeReady
        : whisperStatus === "warn"
          ? d.badgeWarn
          : d.badgeSetupNeeded,
    detail:
      whisperStatus === "ok"
        ? health.asrDetail || d.messages.whisperAllReady
        : `${
            whisperStatus === "warn" ? d.messages.whisperPartial : d.messages.whisperOffline
          } (${missingWhispers.join(", ")})`,
    setupTopic: "whisper",
    actionTab: "models",
    canManageInSettings: true,
  });

  // 3. Silero VAD
  const vadStatus: DiagnosticStatus = health.vad ? "ok" : "warn";
  items.push({
    id: "vad",
    label: d.serviceLabels.vad,
    status: vadStatus,
    statusBadge: health.vad ? d.badgeReady : d.badgeWarn,
    detail: health.vad ? d.messages.vadOnnx : d.messages.vadFallback,
    setupTopic: "vad",
    actionTab: "models",
    canManageInSettings: true,
  });

  // 4. NLLB-200 Translation Bridge
  const nllbStatus: DiagnosticStatus = health.nllb ? "ok" : "warn";
  items.push({
    id: "nllb",
    label: d.serviceLabels.nllb,
    status: nllbStatus,
    statusBadge: health.nllb ? d.badgeReady : d.badgeWarn,
    detail: health.nllb ? d.messages.nllbReady : d.messages.nllbMissing,
    setupTopic: "nllb",
    actionTab: "models",
    canManageInSettings: true,
  });

  // 5. Neural TTS Voices
  const ttsAllLangs = Boolean(health.ttsSi && health.ttsTa && health.ttsEn);
  const allVoicesReady = health.ttsVoices
    ? (["sin_Sinh", "tam_Taml", "eng_Latn"] as const).every(
        (lang) => health.ttsVoices[lang]?.female || health.ttsVoices[lang]?.male
      )
    : ttsAllLangs;
  const ttsStatus: DiagnosticStatus = ttsAllLangs
    ? allVoicesReady
      ? "ok"
      : "warn"
    : health.ttsSi || health.ttsTa || health.ttsEn
      ? "warn"
      : "error";
  items.push({
    id: "tts",
    label: d.serviceLabels.tts,
    status: ttsStatus,
    statusBadge:
      ttsStatus === "ok"
        ? d.badgeReady
        : ttsStatus === "warn"
          ? d.badgeWarn
          : d.badgeSetupNeeded,
    detail: ttsStatus === "ok" ? d.messages.ttsReady : d.messages.ttsPartial,
    setupTopic: "tts",
    actionTab: "models",
    canManageInSettings: true,
  });

  // 6. Memory & RAG Engine
  const memEngine = health.memoryEngine ?? "openviking";
  const memTopic = mapMemoryToTopic(memEngine);
  let memStatus: DiagnosticStatus = "ok";
  let memDetail = d.messages.memoryLocalOk;
  if (!health.mcp) {
    memStatus = "error";
    memDetail = health.memoryDetail || d.messages.memoryOffline;
  } else if (health.memoryEngineMode === "external_local" && health.memoryExternalOk === false) {
    memStatus = "warn";
    memDetail = health.memoryDetail || d.messages.memoryExternalDown;
  } else {
    memStatus = "ok";
    memDetail =
      health.memoryDetail ||
      (health.memoryEngineMode === "external_local" && health.memoryExternalOk
        ? d.messages.memoryExternalOk
        : d.messages.memoryLocalOk);
  }
  items.push({
    id: "memory",
    label: `${d.serviceLabels.memory} (${memEngine})`,
    status: memStatus,
    statusBadge:
      memStatus === "ok"
        ? d.badgeReady
        : memStatus === "warn"
          ? d.badgeWarn
          : d.badgeSetupNeeded,
    detail: memDetail,
    setupTopic: memTopic,
    actionTab: "memory",
  });

  // 7. Voice Transport & Telephony (LiveKit / Asterisk / FreeSWITCH / OpenSIPS / Browser WS)
  const transport = health.voiceTransport ?? "browser_ws";
  const transportTopic = mapTransportToTopic(transport);
  let transportStatus: DiagnosticStatus = "ok";
  let transportDetail = d.messages.transportBrowserOk;

  if (transport !== "browser_ws") {
    if (!health.voiceTransportOk) {
      transportStatus = "error";
      transportDetail = health.voiceTransportDetail || d.messages.transportOffline;
    } else if (
      (transport === "livekit" ||
        transport === "opensips" ||
        transport === "asterisk") &&
      health.sipBridgeOk === false
    ) {
      transportStatus = "warn";
      transportDetail = health.voiceTransportDetail || d.messages.transportPartial;
    } else {
      transportStatus = "ok";
      transportDetail = health.voiceTransportDetail || d.messages.transportConnected;
    }
  } else if (health.voiceTransportDetail) {
    transportDetail = `${d.messages.transportBrowserOk} (${health.voiceTransportDetail})`;
  }

  items.push({
    id: "telephony",
    label: `${d.serviceLabels.telephony} (${transport})`,
    status: transportStatus,
    statusBadge:
      transportStatus === "ok"
        ? d.badgeReady
        : transportStatus === "warn"
          ? d.badgeWarn
          : d.badgeSetupNeeded,
    detail: transportDetail,
    setupTopic: transportTopic,
    actionTab: "models",
  });

  const readyCount = items.filter((i) => i.status === "ok").length;
  const warnCount = items.filter((i) => i.status === "warn").length;
  const errorCount = items.filter((i) => i.status === "error").length;

  let overallStatus: DiagnosticStatus = "ok";
  let overallLabel = d.overallReady;
  if (errorCount > 0) {
    overallStatus = "error";
    overallLabel = d.overallActionNeeded;
  } else if (warnCount > 0) {
    overallStatus = "warn";
    overallLabel = d.overallPartial;
  }

  return {
    overallStatus,
    overallLabel,
    readyCount,
    warnCount,
    errorCount,
    totalCount: items.length,
    items,
  };
}
