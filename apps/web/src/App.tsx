import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpenCheck,
  Database,
  Mic,
  Moon,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
} from "lucide-react";
import {
  MEMORY_ENGINE_CATALOG,
  PROVIDER_CATALOG,
  type AiProviderId,
  type AiRuntimeConfig,
  type AuthSessionResponse,
  type AuthUser,
  type BackupImportResult,
  type BackupRestoreMode,
  type ChannelMode,
  type ConversationSessionSummary,
  type DialectHint,
  type DomainMode,
  type GlossaryRecord,
  type InteractionMode,
  type KnowledgeDocumentSummary,
  type LangCode,
  type LatencyMetrics,
  type MemoryEngineId,
  type MemoryEngineInsights,
  type MemoryEngineMode,
  type MemoryRecord,
  type ModelDownloadState,
  type OptionalDockerServiceId,
  type ReplyLanguageMode,
  type SavedConversationTurn,
  type ServerControlEvent,
  type ServicesSnapshot,
  type SubsystemHealth,
  type SystemCapabilitiesSummary,
  type UiLanguage,
  type UserPreferences,
  type VoiceGender,
  type VoiceRagBackupBundle,
  type VoiceTransportHealth,
  type VoiceTransportId,
  type VoiceTransportPublicConfig,
} from "@voice-rag/shared";
import { AboutInfoView } from "./components/AboutInfoView.js";
import { AccountModal } from "./components/AccountModal.js";
import { AuthScreen } from "./components/AuthScreen.js";
import type {
  BackupExportActionResult,
  BackupImportActionResult,
} from "./components/BackupRestorePanel.js";
import { BrandIcon } from "./components/BrandIcon.js";
import { MemoryView } from "./components/MemoryView.js";
import {
  ModelsView,
  type MemoryCredentialHint,
  type ProviderCredentialHint,
} from "./components/ModelsView.js";
import {
  ConfettiBurst,
  SkeletonLines,
  SuccessCheck,
} from "./components/MotionPrimitives.js";
import { SettingsView } from "./components/SettingsView.js";
import { SetupWizardModal } from "./components/SetupWizardModal.js";
import { StudioView } from "./components/StudioView.js";
import { VoiceWebSocketClient, type SessionSettings } from "./lib/audio-client.js";
import { getCopy } from "./lib/i18n.js";
import {
  DEFAULT_HOME_SECTION_ORDER,
  DEFAULT_MODELS_SECTION_ORDER,
  normalizeSectionOrder,
  type HomeSectionId,
  type ModelsSectionId,
} from "./lib/layout-order.js";
import {
  formatByteSize,
  type AppTab,
  type ConversationTurn,
  type InfoTopicId,
  type UploadProgressState,
} from "./lib/ui-types.js";

const AUTH_TOKEN_KEY = "voicerag.authToken.v1";
const UI_LANG_KEY = "voicerag.uiLang.v1";
const HOME_ORDER_STORAGE_KEY = "voicerag.homeSectionOrder.v1";
const HOME_STACK_STORAGE_KEY = "voicerag.homeStackLayout.v1";
const DIAG_MINIMIZED_STORAGE_KEY = "voicerag.diagnosticsMinimized.v1";
const MODELS_ORDER_STORAGE_KEY = "voicerag.modelsSectionOrder.v1";

function readStoredHomeOrder(): HomeSectionId[] {
  try {
    const raw = localStorage.getItem(HOME_ORDER_STORAGE_KEY);
    return raw
      ? normalizeSectionOrder(JSON.parse(raw), DEFAULT_HOME_SECTION_ORDER)
      : [...DEFAULT_HOME_SECTION_ORDER];
  } catch {
    return [...DEFAULT_HOME_SECTION_ORDER];
  }
}

function readStoredModelsOrder(): ModelsSectionId[] {
  try {
    const raw = localStorage.getItem(MODELS_ORDER_STORAGE_KEY);
    return raw
      ? normalizeSectionOrder(JSON.parse(raw), DEFAULT_MODELS_SECTION_ORDER)
      : [...DEFAULT_MODELS_SECTION_ORDER];
  } catch {
    return [...DEFAULT_MODELS_SECTION_ORDER];
  }
}

function readStoredBool(key: string, fallback: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === "true") return true;
    if (raw === "false") return false;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

function createUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `sess-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

// Non-secret UI provider defaults only; API keys remain strictly server-side
function readStoredAiPrefs(): {
  activeProvider: AiProviderId;
  models: Partial<Record<AiProviderId, string>>;
  baseUrls: Partial<Record<AiProviderId, string>>;
} {
  try {
    const raw =
      localStorage.getItem("voicerag.aiSettings.v1") ??
      localStorage.getItem("lankavoice.aiSettings.v1");
    if (raw) {
      const parsed = JSON.parse(raw) as {
        activeProvider?: AiProviderId;
        models?: Partial<Record<AiProviderId, string>>;
        baseUrls?: Partial<Record<AiProviderId, string>>;
        keys?: unknown;
      };
      // Scrub legacy keys if any existed in local storage previously
      if (parsed.keys) {
        localStorage.setItem(
          "voicerag.aiSettings.v1",
          JSON.stringify({
            activeProvider: parsed.activeProvider ?? "ollama",
            models: parsed.models ?? {},
            baseUrls: parsed.baseUrls ?? {},
          })
        );
      }
      return {
        activeProvider: parsed.activeProvider ?? "ollama",
        models: parsed.models ?? {},
        baseUrls: parsed.baseUrls ?? {},
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    activeProvider: "ollama",
    models: { ollama: PROVIDER_CATALOG.ollama.defaultModels[0] },
    baseUrls: {},
  };
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function toConversationTurn(saved: SavedConversationTurn): ConversationTurn {
  return {
    turnId: saved.turnId,
    srcLang: saved.srcLang,
    tgtLang: saved.tgtLang,
    sourceText: saved.sourceText,
    confidence: saved.confidence,
    targetText: saved.targetText,
    baselineDraft: saved.baselineDraft,
    interactionMode: saved.interactionMode,
    interrupted: saved.interrupted,
    isFinal: true,
    appliedGlossaries: saved.appliedGlossaries ?? [],
    appliedKnowledge: saved.appliedKnowledge ?? [],
    appliedMemories: saved.appliedMemories ?? [],
    metrics: saved.metrics,
    timestamp: saved.timestamp,
  };
}

function getUserInitials(user: AuthUser): string {
  const parts = (user.displayName || user.email).trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return (user.displayName || user.email).slice(0, 2).toUpperCase();
}

export function App() {
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    const saved =
      localStorage.getItem("voicerag.theme") ??
      localStorage.getItem("lankavoice.theme");
    if (saved === "light" || saved === "dark") return saved;
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("voicerag.theme", theme);
  }, [theme]);

  // Auth State
  const [authToken, setAuthToken] = useState<string | null>(() =>
    localStorage.getItem(AUTH_TOKEN_KEY)
  );
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [googleOAuthEnabled, setGoogleOAuthEnabled] = useState(false);
  const [initialAuthError, setInitialAuthError] = useState<string | null>(null);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [setupCompleted, setSetupCompleted] = useState<boolean>(true);
  const [showSetupWizard, setShowSetupWizard] = useState(false);
  const [downloadStates, setDownloadStates] = useState<ModelDownloadState[]>([]);
  const [servicesSnapshot, setServicesSnapshot] = useState<ServicesSnapshot | null>(null);
  const [capabilities, setCapabilities] = useState<SystemCapabilitiesSummary | null>(null);
  const browserRecognitionRef = useRef<{ stop: () => void } | null>(null);

  const [uiLanguage, setUiLanguage] = useState<UiLanguage>(() => {
    const saved = localStorage.getItem(UI_LANG_KEY);
    return saved === "si" || saved === "ta" ? saved : "en";
  });
  const [focusedInfoTopic, setFocusedInfoTopic] = useState<InfoTopicId | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>("studio");
  const [homeSectionOrder, setHomeSectionOrder] = useState<HomeSectionId[]>(readStoredHomeOrder);
  const [homeStackLayout, setHomeStackLayout] = useState<boolean>(() =>
    readStoredBool(HOME_STACK_STORAGE_KEY, false)
  );
  const [diagnosticsMinimized, setDiagnosticsMinimized] = useState<boolean>(() =>
    readStoredBool(DIAG_MINIMIZED_STORAGE_KEY, false)
  );
  const [modelsSectionOrder, setModelsSectionOrder] = useState<ModelsSectionId[]>(
    readStoredModelsOrder
  );

  const updateHomeSectionOrder = useCallback((next: HomeSectionId[]) => {
    const normalized = normalizeSectionOrder(next, DEFAULT_HOME_SECTION_ORDER);
    setHomeSectionOrder(normalized);
    try {
      localStorage.setItem(HOME_ORDER_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // ignore storage errors
    }
  }, []);

  const updateHomeStackLayout = useCallback((stacked: boolean) => {
    setHomeStackLayout(stacked);
    try {
      localStorage.setItem(HOME_STACK_STORAGE_KEY, String(stacked));
    } catch {
      // ignore storage errors
    }
  }, []);

  const updateDiagnosticsMinimized = useCallback((minimized: boolean) => {
    setDiagnosticsMinimized(minimized);
    try {
      localStorage.setItem(DIAG_MINIMIZED_STORAGE_KEY, String(minimized));
    } catch {
      // ignore storage errors
    }
  }, []);

  const updateModelsSectionOrder = useCallback((next: ModelsSectionId[]) => {
    const normalized = normalizeSectionOrder(next, DEFAULT_MODELS_SECTION_ORDER);
    setModelsSectionOrder(normalized);
    try {
      localStorage.setItem(MODELS_ORDER_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // ignore storage errors
    }
  }, []);

  const [connected, setConnected] = useState(false);

  useEffect(() => {
    localStorage.setItem(UI_LANG_KEY, uiLanguage);
    document.documentElement.lang = uiLanguage;
  }, [uiLanguage]);
  const [sessionId, setSessionId] = useState<string>(() => createUuid());
  const [savedSessions, setSavedSessions] = useState<ConversationSessionSummary[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);

  const [interactionMode, setInteractionMode] = useState<InteractionMode>("conversation");
  const [replyLangMode, setReplyLangMode] = useState<ReplyLanguageMode>("auto");
  const [speakerRole, setSpeakerRole] = useState<LangCode>("sin_Sinh");
  const [targetLang, setTargetLang] = useState<LangCode>("tam_Taml");
  const [channelMode, setChannelMode] = useState<ChannelMode>("dual");
  const [domain, setDomain] = useState<DomainMode>("medical");
  const [dialect, setDialect] = useState<DialectHint>("jaffna_ta");
  const [voiceGender, setVoiceGender] = useState<VoiceGender>("female");
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [halfDuplexGuard, setHalfDuplexGuard] = useState(false);
  const [autoLearnEnabled, setAutoLearnEnabled] = useState(true);
  const prefsHydratedRef = useRef(false);

  // Free MIT Memory Engine State (OpenViking | Hindsight | Supermemory)
  const [memoryEngine, setMemoryEngine] = useState<MemoryEngineId>("openviking");
  const [memoryEngineMode, setMemoryEngineMode] = useState<MemoryEngineMode>("embedded");
  const [memoryExternalUrls, setMemoryExternalUrls] = useState<Record<MemoryEngineId, string>>({
    openviking: MEMORY_ENGINE_CATALOG.openviking.defaultExternalUrl,
    hindsight: MEMORY_ENGINE_CATALOG.hindsight.defaultExternalUrl,
    supermemory:
      MEMORY_ENGINE_CATALOG.supermemory.defaultCloudUrl ??
      MEMORY_ENGINE_CATALOG.supermemory.defaultExternalUrl,
  });
  const [memoryNamespace, setMemoryNamespace] = useState("default");
  const [memoryHints, setMemoryHints] = useState<
    Partial<Record<MemoryEngineId, MemoryCredentialHint>>
  >({});
  const [memoryCheckMessage, setMemoryCheckMessage] = useState<string | null>(null);
  const [memoryCheckOk, setMemoryCheckOk] = useState(false);
  const [memoryInsights, setMemoryInsights] = useState<MemoryEngineInsights | null>(null);

  // Voice Transport & SIP / PBX State
  const [voiceTransportConfig, setVoiceTransportConfig] =
    useState<VoiceTransportPublicConfig>({
      transport: "browser_ws",
      livekitUrl: "ws://127.0.0.1:7880",
      livekitApiKey: "devkey",
      hasLivekitSecret: true,
      livekitSecretHint: "••••••••",
      sipPort: 5060,
      sipRtpPortRange: "10000-20000",
      pbxSipDomain: "",
      pbxSipUsername: "",
      hasPbxPassword: false,
      pbxPasswordHint: "",
      pbxFallbackExtension: "100",
      pipecatUrl: "ws://127.0.0.1:8765",
      jambonzWsUrl: "ws://127.0.0.1:3001",
      asteriskAriUrl: "http://127.0.0.1:8088/ari",
      asteriskAriUsername: "",
      hasAsteriskAriPassword: false,
      asteriskAriPasswordHint: "",
      asteriskAudiosocketPort: 9092,
      freeswitchEslHost: "127.0.0.1",
      freeswitchEslPort: 8021,
      hasFreeswitchEslPassword: false,
      freeswitchEslPasswordHint: "",
      opensipsMiUrl: "http://127.0.0.1:8888/mi",
      codecPreference: "opus",
    });
  const [voiceTransportHealth, setVoiceTransportHealth] =
    useState<VoiceTransportHealth | null>(null);
  const [transportCheckMessage, setTransportCheckMessage] = useState<string | null>(null);
  const [transportCheckOk, setTransportCheckOk] = useState(false);
  const [testingTransport, setTestingTransport] = useState(false);
  const [refreshingHealth, setRefreshingHealth] = useState(false);

  const [micActive, setMicActive] = useState(false);
  const [vadSpeaking, setVadSpeaking] = useState(false);
  const [vadRms, setVadRms] = useState(0);
  const [ttsPlaying, setTtsPlaying] = useState(false);

  const [turns, setTurns] = useState<ConversationTurn[]>([]);
  const [lastMetrics, setLastMetrics] = useState<LatencyMetrics | null>(null);
  const [health, setHealth] = useState<SubsystemHealth | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [confettiKey, setConfettiKey] = useState(0);

  // Non-secret Multi-Provider AI UI State (Keys held server-side only)
  const storedAi = useMemo(() => readStoredAiPrefs(), []);
  const [aiProvider, setAiProvider] = useState<AiProviderId>(storedAi.activeProvider);
  const [providerModelsMap, setProviderModelsMap] = useState<
    Partial<Record<AiProviderId, string>>
  >(storedAi.models);
  const [providerBaseUrlsMap, setProviderBaseUrlsMap] = useState<
    Partial<Record<AiProviderId, string>>
  >(storedAi.baseUrls);
  const [providerHints, setProviderHints] = useState<
    Partial<Record<AiProviderId, ProviderCredentialHint>>
  >({});
  const [availableModels, setAvailableModels] = useState<string[]>(
    PROVIDER_CATALOG[storedAi.activeProvider].defaultModels
  );
  const [fetchingModels, setFetchingModels] = useState(false);
  const [aiCheckMessage, setAiCheckMessage] = useState<string | null>(null);
  const [aiCheckSuccess, setAiCheckSuccess] = useState(false);

  // Knowledge, Memory and Glossaries
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDocumentSummary[]>([]);
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [glossaries, setGlossaries] = useState<GlossaryRecord[]>([]);
  const [ingesting, setIngesting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<UploadProgressState | null>(null);
  const uploadClearTimerRef = useRef<number | null>(null);

  const clientRef = useRef<VoiceWebSocketClient | null>(null);

  const activeAiModel =
    providerModelsMap[aiProvider] || PROVIDER_CATALOG[aiProvider].defaultModels[0] || "";

  const activeAiConfig: AiRuntimeConfig = useMemo(
    () => ({
      provider: aiProvider,
      model: activeAiModel,
      baseUrl:
        providerBaseUrlsMap[aiProvider] || PROVIDER_CATALOG[aiProvider].defaultBaseUrl,
      temperature: 0.1,
    }),
    [aiProvider, activeAiModel, providerBaseUrlsMap]
  );

  useEffect(() => {
    try {
      localStorage.setItem(
        "voicerag.aiSettings.v1",
        JSON.stringify({
          activeProvider: aiProvider,
          models: providerModelsMap,
          baseUrls: providerBaseUrlsMap,
        })
      );
    } catch {
      // ignore storage errors
    }
  }, [aiProvider, providerModelsMap, providerBaseUrlsMap]);

  const sessionConfig: SessionSettings = useMemo(
    () => ({
      sessionId,
      interactionMode,
      replyLangMode,
      speakerRole,
      targetLang,
      channelMode,
      domain,
      dialect,
      voiceGender,
      ttsEnabled,
      autoLearnEnabled,
      aiConfig: authUser?.role === "superadmin" ? activeAiConfig : undefined,
    }),
    [
      sessionId,
      interactionMode,
      replyLangMode,
      speakerRole,
      targetLang,
      channelMode,
      domain,
      dialect,
      voiceGender,
      ttsEnabled,
      autoLearnEnabled,
      authUser?.role,
      activeAiConfig,
    ]
  );
  const latestSessionConfigRef = useRef(sessionConfig);
  latestSessionConfigRef.current = sessionConfig;

  const showToast = useCallback((msg: string, celebrate = false) => {
    setStatusToast(msg);
    if (celebrate) {
      setConfettiKey((k) => k + 1);
    }
    window.setTimeout(() => setStatusToast(null), 3000);
  }, []);

  const clearAuthState = useCallback(() => {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    setAuthToken(null);
    setAuthUser(null);
    setConnected(false);
    setShowAccountModal(false);
    setTurns([]);
    setSavedSessions([]);
    setProviderHints({});
    prefsHydratedRef.current = false;
  }, []);

  const authFetch = useCallback(
    async (input: string, init: RequestInit = {}): Promise<Response> => {
      const headers = new Headers(init.headers);
      if (authToken) {
        headers.set("Authorization", `Bearer ${authToken}`);
      }
      const res = await fetch(input, { ...init, headers });
      if (res.status === 401) {
        clearAuthState();
      }
      return res;
    },
    [authToken, clearAuthState]
  );

  // Verify token / handle Google OAuth callback query on initial load
  useEffect(() => {
    let active = true;
    const bootstrapAuth = async () => {
      const params = new URLSearchParams(window.location.search);
      const urlToken = params.get("auth_token");
      const urlError = params.get("auth_error");
      if (urlToken || urlError) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
      if (urlError && active) {
        setInitialAuthError(`Gmail login error: ${urlError}`);
      }

      const candidateToken = urlToken || localStorage.getItem(AUTH_TOKEN_KEY);
      if (urlToken) {
        localStorage.setItem(AUTH_TOKEN_KEY, urlToken);
        if (active) setAuthToken(urlToken);
      }

      try {
        const cfgRes = await fetch("/api/auth/config");
        if (cfgRes.ok && active) {
          const cfg = (await cfgRes.json()) as { googleOAuthEnabled?: boolean };
          setGoogleOAuthEnabled(Boolean(cfg.googleOAuthEnabled));
        }

        if (candidateToken) {
          const meRes = await fetch("/api/auth/me", {
            headers: { Authorization: `Bearer ${candidateToken}` },
          });
          if (meRes.ok && active) {
            const me = (await meRes.json()) as {
              user: AuthUser;
              googleOAuthEnabled?: boolean;
            };
            setAuthUser(me.user);
            if (typeof me.googleOAuthEnabled === "boolean") {
              setGoogleOAuthEnabled(me.googleOAuthEnabled);
            }
          } else if (active) {
            localStorage.removeItem(AUTH_TOKEN_KEY);
            setAuthToken(null);
            setAuthUser(null);
          }
        }
      } catch {
        // backend unavailable
      } finally {
        if (active) setAuthChecking(false);
      }
    };

    void bootstrapAuth();
    return () => {
      active = false;
    };
  }, []);

  const handleAuthenticated = (session: AuthSessionResponse) => {
    localStorage.setItem(AUTH_TOKEN_KEY, session.token);
    setAuthToken(session.token);
    setAuthUser(session.user);
    setGoogleOAuthEnabled(session.googleOAuthEnabled);
    setInitialAuthError(null);
    setBannerError(null);
    showToast(`Signed in as ${session.user.email}`, true);
  };

  const loadConversations = useCallback(
    async (restoreLatest = false) => {
      setLoadingSessions(true);
      try {
        const res = await authFetch("/api/conversations");
        if (!res.ok) return;
        const data = (await res.json()) as { sessions: ConversationSessionSummary[] };
        const list = data.sessions ?? [];
        setSavedSessions(list);
        if (restoreLatest && list.length > 0) {
          const latest = list[0]!;
          const turnsRes = await authFetch(`/api/conversations/${latest.sessionId}`);
          if (turnsRes.ok) {
            const tData = (await turnsRes.json()) as { turns: SavedConversationTurn[] };
            setSessionId(latest.sessionId);
            setSpeakerRole(latest.srcLang);
            setTargetLang(latest.tgtLang);
            setTurns((tData.turns ?? []).map(toConversationTurn));
          }
        }
      } catch {
        // ignore offline
      } finally {
        setLoadingSessions(false);
      }
    },
    [authFetch]
  );

  const loadKnowledgeAndMemories = useCallback(async () => {
    try {
      const [kRes, mRes] = await Promise.all([
        authFetch("/api/knowledge"),
        authFetch("/api/memories"),
      ]);
      if (kRes.ok) {
        const kd = (await kRes.json()) as { items: KnowledgeDocumentSummary[] };
        setKnowledgeDocs(kd.items ?? []);
      }
      if (mRes.ok) {
        const md = (await mRes.json()) as { items: MemoryRecord[] };
        setMemories(md.items ?? []);
      }
    } catch {
      // ignore offline
    }
  }, [authFetch]);

  const loadGlossaries = useCallback(async () => {
    try {
      const res = await authFetch("/api/glossaries");
      if (!res.ok) return;
      const data = (await res.json()) as { items: GlossaryRecord[] };
      setGlossaries(data.items ?? []);
    } catch {
      // ignore offline
    }
  }, [authFetch]);

  const loadProviderHints = useCallback(async () => {
    try {
      const res = await authFetch("/api/ai/providers");
      if (!res.ok) return;
      const data = (await res.json()) as {
        active?: {
          provider: AiProviderId;
          model: string;
          baseUrl?: string;
          hasApiKey?: boolean;
        };
        hints?: Partial<Record<AiProviderId, ProviderCredentialHint>>;
      };
      if (data.hints) {
        setProviderHints(data.hints);
        setProviderModelsMap((prev) => {
          const next = { ...prev };
          for (const [prov, hint] of Object.entries(data.hints!)) {
            if (hint?.model && !next[prov as AiProviderId]) {
              next[prov as AiProviderId] = hint.model;
            }
          }
          if (data.active?.model) {
            next[data.active.provider] = data.active.model;
          }
          return next;
        });
        setProviderBaseUrlsMap((prev) => {
          const next = { ...prev };
          for (const [prov, hint] of Object.entries(data.hints!)) {
            if (hint?.baseUrl && !next[prov as AiProviderId]) {
              next[prov as AiProviderId] = hint.baseUrl;
            }
          }
          return next;
        });
      }
      if (
        data.active?.provider &&
        (data.active.hasApiKey || PROVIDER_CATALOG[data.active.provider].isLocal)
      ) {
        setAiProvider(data.active.provider);
        const defaults = PROVIDER_CATALOG[data.active.provider].defaultModels;
        setAvailableModels(
          data.active.model && !defaults.includes(data.active.model)
            ? [data.active.model, ...defaults]
            : defaults
        );
      }
    } catch {
      // ignore offline
    }
  }, [authFetch]);

  const loadMemoryEngineStatus = useCallback(async () => {
    try {
      const res = await authFetch("/api/memory-engine");
      if (!res.ok) return;
      const data = (await res.json()) as {
        status?: {
          engine: MemoryEngineId;
          mode: MemoryEngineMode;
          externalUrl?: string;
          externalUrls?: Record<MemoryEngineId, string>;
          namespace?: string;
          hasApiKey?: boolean;
        };
        hints?: Partial<Record<MemoryEngineId, MemoryCredentialHint>>;
        insights?: MemoryEngineInsights;
      };
      if (data.status) {
        setMemoryEngine(data.status.engine);
        setMemoryEngineMode(data.status.mode);
        if (data.status.externalUrls) {
          setMemoryExternalUrls(data.status.externalUrls);
        }
        if (data.status.namespace) {
          setMemoryNamespace(data.status.namespace);
        }
      }
      if (data.hints) {
        setMemoryHints(data.hints);
      }
      if (data.insights) {
        setMemoryInsights(data.insights);
      }
    } catch {
      // ignore offline
    }
  }, [authFetch]);

  const loadVoiceTransport = useCallback(async () => {
    try {
      const res = await authFetch("/api/voice-transport");
      if (!res.ok) return;
      const data = (await res.json()) as {
        config?: VoiceTransportPublicConfig;
        health?: VoiceTransportHealth;
      };
      if (data.config) setVoiceTransportConfig(data.config);
      if (data.health) setVoiceTransportHealth(data.health);
    } catch {
      // ignore offline
    }
  }, [authFetch]);

  const loadDownloadsAndServices = useCallback(async () => {
    try {
      const [catRes, svcRes] = await Promise.all([
        authFetch("/api/models/catalog"),
        authFetch("/api/services"),
      ]);
      if (catRes.ok) {
        const cat = (await catRes.json()) as {
          downloads?: ModelDownloadState[];
          capabilities?: SystemCapabilitiesSummary;
        };
        if (cat.downloads) setDownloadStates(cat.downloads);
        if (cat.capabilities) setCapabilities(cat.capabilities);
      }
      if (svcRes.ok) {
        const svc = (await svcRes.json()) as ServicesSnapshot & {
          capabilities?: SystemCapabilitiesSummary;
        };
        setServicesSnapshot({
          nativeServices: svc.nativeServices ?? [],
          ollama: svc.ollama,
          docker: svc.docker,
          whisperHardware: svc.whisperHardware ?? "cpu",
          platform: svc.platform ?? "",
        });
        if (svc.capabilities) setCapabilities(svc.capabilities);
      }
    } catch {
      // ignore offline
    }
  }, [authFetch]);

  const applyServerPreferences = useCallback(
    (p: UserPreferences) => {
      if (p.theme === "light" || p.theme === "dark") setTheme(p.theme);
      if (p.uiLanguage === "en" || p.uiLanguage === "si" || p.uiLanguage === "ta") {
        setUiLanguage(p.uiLanguage);
      }
      if (p.interactionMode) setInteractionMode(p.interactionMode);
      if (p.replyLangMode) setReplyLangMode(p.replyLangMode);
      if (p.speakerRole) setSpeakerRole(p.speakerRole);
      if (p.targetLang) setTargetLang(p.targetLang);
      if (p.channelMode) setChannelMode(p.channelMode);
      if (p.domain) setDomain(p.domain);
      if (p.dialect) setDialect(p.dialect);
      if (p.voiceGender) setVoiceGender(p.voiceGender);
      if (typeof p.ttsEnabled === "boolean") setTtsEnabled(p.ttsEnabled);
      if (typeof p.halfDuplexGuard === "boolean") {
        setHalfDuplexGuard(p.halfDuplexGuard);
      }
      if (typeof p.autoLearnEnabled === "boolean") {
        setAutoLearnEnabled(p.autoLearnEnabled);
      }
      if (p.memoryEngine) setMemoryEngine(p.memoryEngine);
      if (Array.isArray(p.homeSectionOrder) && p.homeSectionOrder.length > 0) {
        updateHomeSectionOrder(
          normalizeSectionOrder(p.homeSectionOrder, DEFAULT_HOME_SECTION_ORDER)
        );
      }
      if (typeof p.homeStackLayout === "boolean") {
        updateHomeStackLayout(p.homeStackLayout);
      }
      if (typeof p.diagnosticsMinimized === "boolean") {
        updateDiagnosticsMinimized(p.diagnosticsMinimized);
      }
      if (Array.isArray(p.modelsSectionOrder) && p.modelsSectionOrder.length > 0) {
        updateModelsSectionOrder(
          normalizeSectionOrder(p.modelsSectionOrder, DEFAULT_MODELS_SECTION_ORDER)
        );
      }
      if (typeof p.setupCompleted === "boolean") {
        setSetupCompleted(p.setupCompleted);
      }
    },
    [
      updateDiagnosticsMinimized,
      updateHomeSectionOrder,
      updateHomeStackLayout,
      updateModelsSectionOrder,
    ]
  );

  const reloadFullWorkspace = useCallback(async () => {
    try {
      const prefsRes = await authFetch("/api/preferences");
      if (prefsRes.ok) {
        const { preferences: p } = (await prefsRes.json()) as {
          preferences?: UserPreferences;
        };
        if (p) {
          applyServerPreferences(p);
        }
      }
    } catch {
      // ignore offline
    }

    await Promise.all([
      loadConversations(true),
      loadKnowledgeAndMemories(),
      loadGlossaries(),
      loadProviderHints(),
      loadMemoryEngineStatus(),
      loadVoiceTransport(),
      loadDownloadsAndServices(),
    ]);
  }, [
    applyServerPreferences,
    authFetch,
    loadConversations,
    loadDownloadsAndServices,
    loadGlossaries,
    loadKnowledgeAndMemories,
    loadMemoryEngineStatus,
    loadProviderHints,
    loadVoiceTransport,
  ]);

  useEffect(() => {
    if (!authToken || !authUser) return;
    let active = true;

    const hydrateWorkspace = async () => {
      let loadedSetupDone = false;
      try {
        const prefsRes = await authFetch("/api/preferences");
        if (prefsRes.ok && active) {
          const { preferences: p } = (await prefsRes.json()) as {
            preferences?: UserPreferences;
          };
          if (p) {
            applyServerPreferences(p);
            loadedSetupDone = p.setupCompleted === true;
          }
        }
      } catch {
        // ignore
      } finally {
        if (active) {
          prefsHydratedRef.current = true;
          setSetupCompleted(loadedSetupDone);
          if (!loadedSetupDone) {
            setShowSetupWizard(true);
          }
        }
      }

      await Promise.all([
        loadConversations(true),
        loadKnowledgeAndMemories(),
        loadGlossaries(),
        loadProviderHints(),
        loadMemoryEngineStatus(),
        loadVoiceTransport(),
        loadDownloadsAndServices(),
      ]);
    };

    void hydrateWorkspace();
    return () => {
      active = false;
    };
  }, [
    authToken,
    authUser,
    authFetch,
    applyServerPreferences,
    loadConversations,
    loadDownloadsAndServices,
    loadGlossaries,
    loadKnowledgeAndMemories,
    loadMemoryEngineStatus,
    loadProviderHints,
    loadVoiceTransport,
  ]);

  useEffect(() => {
    if (!authToken || !authUser || !prefsHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void authFetch("/api/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          theme,
          uiLanguage,
          interactionMode,
          replyLangMode,
          speakerRole,
          targetLang,
          channelMode,
          domain,
          dialect,
          voiceGender,
          ttsEnabled,
          halfDuplexGuard,
          autoLearnEnabled,
          memoryEngine,
          homeSectionOrder,
          homeStackLayout,
          diagnosticsMinimized,
          modelsSectionOrder,
          setupCompleted,
        } satisfies UserPreferences),
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    authToken,
    authUser,
    authFetch,
    theme,
    uiLanguage,
    interactionMode,
    replyLangMode,
    speakerRole,
    targetLang,
    channelMode,
    domain,
    dialect,
    voiceGender,
    ttsEnabled,
    halfDuplexGuard,
    autoLearnEnabled,
    memoryEngine,
    homeSectionOrder,
    homeStackLayout,
    diagnosticsMinimized,
    modelsSectionOrder,
    setupCompleted,
  ]);

  const refreshHealth = useCallback(async () => {
    setRefreshingHealth(true);
    try {
      const res = await fetch("/health");
      if (res.ok) {
        const data = (await res.json()) as { services?: SubsystemHealth };
        if (data.services) {
          setHealth(data.services);
        }
      }
    } catch {
      // ignore temporary offline errors
    } finally {
      setRefreshingHealth(false);
    }
  }, []);

  useEffect(() => {
    if (!authToken || !authUser) return;
    if (activeTab === "memory") {
      void loadKnowledgeAndMemories();
      void loadGlossaries();
      void loadMemoryEngineStatus();
    } else if (activeTab === "models") {
      void loadProviderHints();
      void loadMemoryEngineStatus();
      void loadVoiceTransport();
      void loadDownloadsAndServices();
    } else if (activeTab === "settings") {
      void loadDownloadsAndServices();
      void refreshHealth();
    } else if (activeTab === "studio" || activeTab === "info") {
      void refreshHealth();
    }
  }, [
    authToken,
    authUser,
    activeTab,
    loadDownloadsAndServices,
    loadKnowledgeAndMemories,
    loadGlossaries,
    loadProviderHints,
    loadMemoryEngineStatus,
    loadVoiceTransport,
    refreshHealth,
  ]);

  const handleServerEvent = useCallback(
    (evt: ServerControlEvent) => {
      switch (evt.type) {
        case "vad_state":
          setVadSpeaking(evt.state === "speaking");
          setVadRms(evt.rms ?? 0);
          break;

        case "system_status":
          setHealth(evt.services);
          break;

        case "downloads_update":
          setDownloadStates(evt.items);
          break;

        case "services_update":
          setServicesSnapshot((prev) => ({
            nativeServices: evt.nativeServices,
            docker: evt.docker,
            ollama: prev?.ollama ?? {
              cliInstalled: false,
              running: false,
              host: "http://127.0.0.1:11434",
              models: [],
              detail: "",
            },
            whisperHardware: prev?.whisperHardware ?? "cpu",
            platform: prev?.platform ?? "",
          }));
          break;

        case "transcript_source":
          setTurns((prev) => {
            const existing = prev.find((t) => t.turnId === evt.turnId);
            if (existing) {
              return prev.map((t) =>
                t.turnId === evt.turnId
                  ? {
                      ...t,
                      sourceText: evt.text,
                      confidence: evt.confidence,
                      srcLang: evt.srcLang,
                      tgtLang: evt.tgtLang,
                      interactionMode: evt.interactionMode ?? t.interactionMode,
                    }
                  : t
              );
            }
            return [
              {
                turnId: evt.turnId,
                srcLang: evt.srcLang,
                tgtLang: evt.tgtLang,
                sourceText: evt.text,
                confidence: evt.confidence,
                targetText: "",
                interactionMode: evt.interactionMode,
                isFinal: false,
                appliedGlossaries: [],
                appliedKnowledge: [],
                appliedMemories: [],
                timestamp: evt.timestamp,
              },
              ...prev,
            ];
          });
          break;

        case "transcript_target_delta":
          setTurns((prev) =>
            prev.map((t) =>
              t.turnId === evt.turnId
                ? {
                    ...t,
                    targetText: evt.accumulated,
                    baselineDraft: evt.baselineDraft ?? t.baselineDraft,
                    interactionMode: evt.interactionMode ?? t.interactionMode,
                    memoryEngine: evt.memoryEngine ?? t.memoryEngine,
                    profileSummary: evt.profileSummary ?? t.profileSummary,
                    reflectiveInsights: evt.reflectiveInsights ?? t.reflectiveInsights,
                    isFinal: evt.isFinal,
                    fallbackUsed: evt.fallbackUsed ?? t.fallbackUsed,
                    appliedGlossaries: evt.appliedGlossaries ?? t.appliedGlossaries,
                    appliedKnowledge: evt.appliedKnowledge ?? t.appliedKnowledge,
                    appliedMemories: evt.appliedMemories ?? t.appliedMemories,
                  }
                : t
            )
          );
          break;

        case "interrupt_playback":
          setTurns((prev) =>
            prev.map((t) => {
              const matchesTarget = evt.turnId ? t.turnId === evt.turnId : !t.isFinal;
              if (!matchesTarget || t.isFinal) return t;
              return {
                ...t,
                isFinal: true,
                interrupted: evt.reason === "barge_in",
              };
            })
          );
          break;

        case "latency_metrics":
          setLastMetrics(evt);
          setTurns((prev) =>
            prev.map((t) => (t.turnId === evt.turnId ? { ...t, metrics: evt } : t))
          );
          void loadConversations(false);
          void loadMemoryEngineStatus();
          break;

        case "self_update_learned":
          setMemories((prev) => {
            if (prev.some((m) => m.memory_id === evt.memory.memory_id)) return prev;
            return [evt.memory, ...prev];
          });
          showToast(`Memory updated: "${evt.memory.title}"`);
          break;

        case "session_cleared":
          setTurns([]);
          setLastMetrics(null);
          void loadConversations(false);
          break;

        case "error":
          setBannerError(`${evt.code}: ${evt.message}`);
          break;
      }
    },
    [loadConversations, loadMemoryEngineStatus, showToast]
  );

  useEffect(() => {
    if (!authToken || !authUser) {
      return;
    }

    const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${wsProtocol}//${window.location.host}/ws?token=${encodeURIComponent(
      authToken
    )}`;
    let cancelled = false;
    let connecting = false;
    let retryTimer: number | undefined;
    let attempt = 0;

    const clearRetry = () => {
      if (retryTimer !== undefined) {
        window.clearTimeout(retryTimer);
        retryTimer = undefined;
      }
    };

    const scheduleRetry = (delayMs: number) => {
      if (cancelled || connecting || retryTimer !== undefined) return;
      retryTimer = window.setTimeout(() => {
        retryTimer = undefined;
        void tryConnect();
      }, delayMs);
    };

    const client = new VoiceWebSocketClient(
      handleServerEvent,
      (isConn) => {
        if (cancelled) return;
        setConnected(isConn);
        if (isConn) {
          attempt = 0;
          clearRetry();
          setBannerError(null);
        } else {
          scheduleRetry(1500);
        }
      },
      setTtsPlaying
    );
    clientRef.current = client;

    const tryConnect = async () => {
      if (cancelled || connecting) return;
      clearRetry();
      connecting = true;
      try {
        await client.connect(wsUrl, latestSessionConfigRef.current);
      } catch (err) {
        if (cancelled) return;
        attempt++;
        if (attempt >= 3) {
          setBannerError(err instanceof Error ? err.message : String(err));
        }
        connecting = false;
        scheduleRetry(1800);
        return;
      }
      connecting = false;
    };

    void tryConnect();

    return () => {
      cancelled = true;
      clearRetry();
      client.disconnect(true);
      clientRef.current = null;
    };
  }, [handleServerEvent, authToken, authUser]);

  useEffect(() => {
    clientRef.current?.sendSessionConfig(sessionConfig);
  }, [sessionConfig]);

  useEffect(() => {
    clientRef.current?.setHalfDuplexGuard(halfDuplexGuard);
  }, [halfDuplexGuard]);

  const getAnalysers = useCallback(
    () =>
      clientRef.current?.getAnalysers() ?? {
        micAnalyser: null,
        ttsAnalyser: null,
      },
    []
  );

  const speakWithBrowserFallback = useCallback(
    (text: string, lang: LangCode) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang =
          lang === "sin_Sinh" ? "si-LK" : lang === "tam_Taml" ? "ta-LK" : "en-US";
        window.speechSynthesis.speak(utter);
        return true;
      } catch {
        return false;
      }
    },
    []
  );

  const isServerTtsReadyForLang = useCallback(
    (lang: LangCode): boolean => {
      if (!health) return false;
      if (lang === "sin_Sinh") return Boolean(health.ttsSi);
      if (lang === "tam_Taml") return Boolean(health.ttsTa);
      return Boolean(health.ttsEn);
    },
    [health]
  );

  const isServerWhisperReadyForLang = useCallback(
    (lang: LangCode): boolean => {
      if (!health) return true;
      if (lang === "sin_Sinh") return health.whisperSi !== "offline";
      if (lang === "tam_Taml") return health.whisperTa !== "offline";
      return health.whisperEn !== "offline";
    },
    [health]
  );

  const toggleSpeakerMic = async (role: LangCode, tgt: LangCode) => {
    const client = clientRef.current;
    if (!client) return;
    setBannerError(null);

    if (browserRecognitionRef.current) {
      browserRecognitionRef.current.stop();
      browserRecognitionRef.current = null;
      setMicActive(false);
      return;
    }

    if (micActive && speakerRole === role) {
      await client.stopMicrophone();
      setMicActive(false);
      return;
    }

    setSpeakerRole(role);
    setTargetLang(tgt);

    // Zero-model friendly fallback: if local Whisper for this language is offline,
    // use browser SpeechRecognition if available so non-technical users can still speak immediately.
    if (!isServerWhisperReadyForLang(role)) {
      const win = window as unknown as {
        SpeechRecognition?: new () => {
          lang: string;
          continuous: boolean;
          interimResults: boolean;
          onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
          onerror: ((e: { error?: string }) => void) | null;
          onend: (() => void) | null;
          start: () => void;
          stop: () => void;
        };
        webkitSpeechRecognition?: new () => {
          lang: string;
          continuous: boolean;
          interimResults: boolean;
          onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
          onerror: ((e: { error?: string }) => void) | null;
          onend: (() => void) | null;
          start: () => void;
          stop: () => void;
        };
      };
      const SpeechRec = win.SpeechRecognition ?? win.webkitSpeechRecognition;
      if (SpeechRec) {
        try {
          const rec = new SpeechRec();
          rec.lang =
            role === "sin_Sinh" ? "si-LK" : role === "tam_Taml" ? "ta-LK" : "en-US";
          rec.continuous = interactionMode === "conversation";
          rec.interimResults = false;
          rec.onresult = (event) => {
            const idx = event.results.length - 1;
            const res = event.results[idx];
            const transcript = res?.[0]?.transcript?.trim();
            if (transcript) {
              client.sendTextTurn(transcript, role, tgt, interactionMode, replyLangMode);
            }
          };
          rec.onerror = (err) => {
            setMicActive(false);
            browserRecognitionRef.current = null;
            if (err.error && err.error !== "aborted" && err.error !== "no-speech") {
              setBannerError(
                `Browser speech error (${err.error}). Download local Whisper in Settings for offline mic.`
              );
            }
          };
          rec.onend = () => {
            setMicActive(false);
            browserRecognitionRef.current = null;
          };
          rec.start();
          browserRecognitionRef.current = rec;
          setMicActive(true);
          showToast(
            "Using browser speech recognition (download Whisper in Settings for 100% offline use)."
          );
          return;
        } catch {
          // fall through to helpful error below
        }
      }
      setBannerError(
        "Local Whisper speech recognition is not downloaded yet. Open Settings -> Models & Downloads to download Whisper, or type your message below."
      );
      return;
    }

    if (!micActive) {
      try {
        await client.startMicrophone();
        setMicActive(true);
      } catch (err) {
        setBannerError(
          `Microphone error: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  };

  const handleSwapLanguages = () => {
    setSpeakerRole(targetLang);
    setTargetLang(speakerRole);
  };

  const handleTextSend = (src: LangCode, tgt: LangCode, text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setBannerError(null);
    setSpeakerRole(src);
    if (interactionMode === "translate") {
      setTargetLang(tgt);
    }
    clientRef.current?.sendTextTurn(
      trimmed,
      src,
      tgt,
      interactionMode,
      replyLangMode
    );
  };

  const handleInterruptAi = () => {
    clientRef.current?.triggerBargeIn("manual_stop");
  };

  const handleSpeakText = (text: string, lang: LangCode) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setBannerError(null);
    if (!isServerTtsReadyForLang(lang)) {
      if (!speakWithBrowserFallback(trimmed, lang)) {
        setBannerError(
          "No offline voice downloaded for this language yet. Download it in Settings -> Models & Downloads."
        );
      }
      return;
    }
    clientRef.current?.speakText(trimmed, lang, voiceGender);
  };

  const handleSelectSession = async (targetSessId: string) => {
    const res = await authFetch(`/api/conversations/${targetSessId}`);
    if (!res.ok) return;
    const data = (await res.json()) as { turns: SavedConversationTurn[] };
    const meta = savedSessions.find((s) => s.sessionId === targetSessId);
    setSessionId(targetSessId);
    if (meta) {
      setSpeakerRole(meta.srcLang);
      setTargetLang(meta.tgtLang);
    }
    setTurns((data.turns ?? []).map(toConversationTurn));
  };

  const handleNewSession = () => {
    setSessionId(createUuid());
    setTurns([]);
    setLastMetrics(null);
  };

  const handlePinTurnMemory = async (turn: ConversationTurn) => {
    try {
      const res = await authFetch("/api/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          title: `${turn.srcLang} -> ${turn.tgtLang} note`,
          content: `${turn.sourceText} => ${turn.targetText}`,
          tags: [domain, dialect],
          lang: turn.srcLang,
        }),
      });
      if (res.ok) {
        await loadKnowledgeAndMemories();
        showToast(`Saved turn to ${MEMORY_ENGINE_CATALOG[memoryEngine].label}.`);
      }
    } catch {
      setBannerError("Failed to save memory.");
    }
  };

  const handleSelectProvider = (provider: AiProviderId) => {
    setAiProvider(provider);
    const defaults = PROVIDER_CATALOG[provider].defaultModels;
    const savedModel = providerModelsMap[provider] || providerHints[provider]?.model;
    setAvailableModels(
      savedModel && !defaults.includes(savedModel) ? [savedModel, ...defaults] : defaults
    );
    setAiCheckMessage(null);
    setAiCheckSuccess(false);
  };

  const saveMemoryEngineSelection = async (
    engine: MemoryEngineId,
    mode: MemoryEngineMode,
    externalUrl: string,
    options?: { apiKey?: string; namespace?: string }
  ) => {
    setMemoryCheckMessage(null);
    const res = await authFetch("/api/memory-engine/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        engine,
        mode,
        externalUrl,
        namespace: (options?.namespace ?? memoryNamespace).trim() || "default",
        ...(options?.apiKey ? { apiKey: options.apiKey } : {}),
      }),
    });
    const data = await res.json().catch(() => ({ message: "Failed to save memory engine" }));
    if (res.ok) {
      setMemoryEngine(data.status.engine);
      setMemoryEngineMode(data.status.mode);
      if (data.status.externalUrls) {
        setMemoryExternalUrls(data.status.externalUrls);
      }
      if (data.status.namespace) {
        setMemoryNamespace(data.status.namespace);
      }
      if (data.hints) setMemoryHints(data.hints);
      if (data.insights) setMemoryInsights(data.insights);
      const label = MEMORY_ENGINE_CATALOG[data.status.engine as MemoryEngineId].label;
      const connected = Boolean(data.status.externalConnected);
      setMemoryCheckOk(connected);
      setMemoryCheckMessage(
        data.status.mode === "external_local" && !connected
          ? `Active: ${label} (external check failed — MIT fallback active)`
          : `Active engine: ${label} (${data.status.mode})`
      );
      showToast(`Memory engine switched to ${label}`, true);
      clientRef.current?.sendSessionConfig(sessionConfig);
    } else {
      setMemoryCheckOk(false);
      setMemoryCheckMessage(data.message ?? "Failed to update memory engine");
    }
  };

  const handleTestMemoryEngine = async (pendingApiKey?: string) => {
    setMemoryCheckMessage(null);
    const url = memoryExternalUrls[memoryEngine];
    const res = await authFetch("/api/memory-engine/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        engine: memoryEngine,
        externalUrl: url,
        namespace: memoryNamespace.trim() || "default",
        ...(pendingApiKey ? { apiKey: pendingApiKey } : {}),
      }),
    });
    const data = (await res.json().catch(() => ({ ok: false, detail: "Request failed" }))) as {
      ok: boolean;
      detail: string;
    };
    setMemoryCheckOk(Boolean(data.ok));
    setMemoryCheckMessage(data.detail);
  };

  const buildTransportPayload = (secrets?: {
    livekitApiSecret?: string;
    pbxSipPassword?: string;
    asteriskAriPassword?: string;
    freeswitchEslPassword?: string;
  }) => ({
    transport: voiceTransportConfig.transport,
    livekitUrl: voiceTransportConfig.livekitUrl,
    livekitApiKey: voiceTransportConfig.livekitApiKey,
    ...(secrets?.livekitApiSecret ? { livekitApiSecret: secrets.livekitApiSecret } : {}),
    sipPort: voiceTransportConfig.sipPort,
    sipRtpPortRange: voiceTransportConfig.sipRtpPortRange,
    pbxSipDomain: voiceTransportConfig.pbxSipDomain,
    pbxSipUsername: voiceTransportConfig.pbxSipUsername,
    ...(secrets?.pbxSipPassword ? { pbxSipPassword: secrets.pbxSipPassword } : {}),
    pbxFallbackExtension: voiceTransportConfig.pbxFallbackExtension,
    pipecatUrl: voiceTransportConfig.pipecatUrl,
    jambonzWsUrl: voiceTransportConfig.jambonzWsUrl,
    asteriskAriUrl: voiceTransportConfig.asteriskAriUrl,
    asteriskAriUsername: voiceTransportConfig.asteriskAriUsername,
    ...(secrets?.asteriskAriPassword ? { asteriskAriPassword: secrets.asteriskAriPassword } : {}),
    asteriskAudiosocketPort: voiceTransportConfig.asteriskAudiosocketPort,
    freeswitchEslHost: voiceTransportConfig.freeswitchEslHost,
    freeswitchEslPort: voiceTransportConfig.freeswitchEslPort,
    ...(secrets?.freeswitchEslPassword
      ? { freeswitchEslPassword: secrets.freeswitchEslPassword }
      : {}),
    opensipsMiUrl: voiceTransportConfig.opensipsMiUrl,
    codecPreference: voiceTransportConfig.codecPreference,
  });

  const handleTestVoiceTransport = async (secrets?: {
    livekitApiSecret?: string;
    pbxSipPassword?: string;
    asteriskAriPassword?: string;
    freeswitchEslPassword?: string;
  }) => {
    setTestingTransport(true);
    setTransportCheckMessage(null);
    try {
      const res = await authFetch("/api/voice-transport/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildTransportPayload(secrets)),
      });
      const data = (await res.json().catch(() => ({ message: "Connection test failed" }))) as {
        health?: VoiceTransportHealth;
        message?: string;
      };
      if (res.ok && data.health) {
        setVoiceTransportHealth(data.health);
        setTransportCheckOk(data.health.connected);
        setTransportCheckMessage(
          data.health.connected
            ? `${data.health.transport} online (${data.health.latencyMs}ms)`
            : data.health.livekit.ok
              ? data.health.sipBridge.detail
              : data.health.sipBridge.detail || data.health.livekit.detail
        );
      } else {
        setTransportCheckOk(false);
        setTransportCheckMessage(data.message ?? "Transport test failed");
      }
    } finally {
      setTestingTransport(false);
    }
  };

  const handleSaveVoiceTransport = async (secrets?: {
    livekitApiSecret?: string;
    pbxSipPassword?: string;
    asteriskAriPassword?: string;
    freeswitchEslPassword?: string;
  }) => {
    setTransportCheckMessage(null);
    const res = await authFetch("/api/voice-transport/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildTransportPayload(secrets)),
    });
    const data = (await res.json().catch(() => ({ message: "Failed saving transport config" }))) as {
      config?: VoiceTransportPublicConfig;
      health?: VoiceTransportHealth;
      message?: string;
    };
    if (res.ok && data.config) {
      setVoiceTransportConfig(data.config);
      if (data.health) setVoiceTransportHealth(data.health);
      setTransportCheckOk(Boolean(data.health?.connected));
      setTransportCheckMessage(
        `Saved ${data.config.transport} (${data.health?.connected ? "Connected" : "Saved; awaiting server"})`
      );
      showToast(`Voice transport set to ${data.config.transport}`, true);
    } else {
      setTransportCheckOk(false);
      setTransportCheckMessage(data.message ?? "Failed saving transport config");
    }
  };

  const handleQuickSwitchProvider = (provider: AiProviderId) => {
    handleSelectProvider(provider);
    const preset = PROVIDER_CATALOG[provider];
    const hasKeyOnServer = Boolean(providerHints[provider]?.hasKey);
    if (preset.requiresApiKey && !hasKeyOnServer) {
      setAiCheckMessage(`Enter API key in Models to activate ${preset.label}.`);
      setActiveTab("models");
    } else {
      showToast(`Switched AI Engine to ${preset.label}`);
    }
  };

  const handleFetchProviderModels = async (pendingApiKey?: string) => {
    setFetchingModels(true);
    setAiCheckMessage(null);
    setAiCheckSuccess(false);
    try {
      const res = await authFetch("/api/ai/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: aiProvider,
          apiKey: pendingApiKey,
          baseUrl:
            providerBaseUrlsMap[aiProvider] ||
            PROVIDER_CATALOG[aiProvider].defaultBaseUrl,
        }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({ message: "" }));
        setAiCheckMessage(errBody.message || `HTTP ${res.status}`);
        return;
      }
      const data = (await res.json()) as {
        models: string[];
        live: boolean;
        error?: string;
      };
      setAvailableModels(data.models);
      if (data.models.length > 0 && !data.models.includes(activeAiModel)) {
        setProviderModelsMap((p) => ({ ...p, [aiProvider]: data.models[0]! }));
      }
      setAiCheckSuccess(data.live);
      setAiCheckMessage(
        data.live
          ? `Connected: found ${data.models.length} models`
          : data.error ?? "Loaded preset models"
      );
      await loadProviderHints();
    } catch (err) {
      setAiCheckMessage(
        err instanceof Error ? err.message : "Failed to query provider models"
      );
    } finally {
      setFetchingModels(false);
    }
  };

  const handleSaveAiConfig = async (pendingApiKey?: string): Promise<boolean> => {
    const cleanKey = pendingApiKey?.trim();
    const payload: AiRuntimeConfig = {
      ...activeAiConfig,
      ...(cleanKey ? { apiKey: cleanKey } : {}),
    };
    setAiCheckMessage(null);
    try {
      const res = await authFetch("/api/ai/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          active?: { provider: AiProviderId; model: string; baseUrl?: string };
          hints?: Partial<Record<AiProviderId, ProviderCredentialHint>>;
          verified?: boolean;
          verificationWarning?: string;
        };
        if (data.hints) setProviderHints(data.hints);
        if (data.active) {
          setProviderModelsMap((p) => ({ ...p, [data.active!.provider]: data.active!.model }));
        }
        clientRef.current?.sendSessionConfig(sessionConfig);
        const msg =
          data.verified === false && data.verificationWarning
            ? `Saved ${PROVIDER_CATALOG[aiProvider].label} (${activeAiModel}) — check: ${data.verificationWarning}`
            : `Saved & Activated ${PROVIDER_CATALOG[aiProvider].label} (${activeAiModel})`;
        setAiCheckSuccess(data.verified !== false);
        setAiCheckMessage(msg);
        showToast(msg, data.verified !== false);
        return true;
      }
      const errData = await res
        .json()
        .catch(() => ({ message: `Failed saving config (HTTP ${res.status})` }));
      setAiCheckSuccess(false);
      setAiCheckMessage(errData.message ?? `Failed saving config (HTTP ${res.status})`);
      return false;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Network error saving API key";
      setAiCheckSuccess(false);
      setAiCheckMessage(errMsg);
      return false;
    }
  };

  const postJsonWithProgress = useCallback(
    (
      url: string,
      payloadJson: string,
      label: string,
      onProgress?: (ratio: number, uploadedComplete: boolean) => void
    ): Promise<{ status: number; responseText: string }> =>
      new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", url, true);
        xhr.timeout = 600_000;
        xhr.setRequestHeader("Content-Type", "application/json");
        if (authToken) {
          xhr.setRequestHeader("Authorization", `Bearer ${authToken}`);
        }

        xhr.upload.onprogress = (event) => {
          const ratio =
            event.lengthComputable && event.total > 0
              ? Math.min(1, event.loaded / event.total)
              : 0;
          onProgress?.(ratio, ratio >= 1);
        };

        xhr.upload.onload = () => {
          onProgress?.(1, true);
        };

        xhr.onload = () => {
          if (xhr.status === 401) {
            clearAuthState();
          }
          resolve({ status: xhr.status, responseText: xhr.responseText ?? "" });
        };

        xhr.onerror = () => {
          reject(new Error(`Network error sending ${label}.`));
        };

        xhr.ontimeout = () => {
          reject(new Error(`Request timed out for ${label}.`));
        };

        xhr.send(payloadJson);
      }),
    [authToken, clearAuthState]
  );

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (uploadClearTimerRef.current !== null) {
      window.clearTimeout(uploadClearTimerRef.current);
      uploadClearTimerRef.current = null;
    }
    const fileList = Array.from(files);
    let totalBytesSum = 0;
    setIngesting(true);
    setBannerError(null);
    try {
      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i]!;
        totalBytesSum += file.size;
        setUploadProgress({
          active: true,
          fileName: file.name,
          fileIndex: i + 1,
          totalFiles: fileList.length,
          loadedBytes: 0,
          totalBytes: file.size,
          percent: 0,
          phase: "uploading",
        });

        const bufferBase64 = await fileToBase64(file);
        const payloadJson = JSON.stringify({
          sourceName: file.name,
          bufferBase64,
        });
        const res = await postJsonWithProgress(
          "/api/knowledge/ingest",
          payloadJson,
          file.name,
          (ratio, doneUpload) => {
            setUploadProgress({
              active: true,
              fileName: file.name,
              fileIndex: i + 1,
              totalFiles: fileList.length,
              loadedBytes: doneUpload ? file.size : Math.round(file.size * ratio),
              totalBytes: file.size,
              percent: doneUpload ? 100 : Math.round(ratio * 100),
              phase: doneUpload ? "indexing" : "uploading",
            });
          }
        );
        if (res.status < 200 || res.status >= 300) {
          let errMsg = `Failed ingesting ${file.name} (${res.status})`;
          try {
            const parsed = JSON.parse(res.responseText) as { message?: string };
            if (parsed.message) errMsg = parsed.message;
          } catch {
            // ignore non-JSON error text
          }
          throw new Error(errMsg);
        }
      }
      await loadKnowledgeAndMemories();
      const lastFile = fileList[fileList.length - 1]!;
      setUploadProgress({
        active: true,
        fileName: lastFile.name,
        fileIndex: fileList.length,
        totalFiles: fileList.length,
        loadedBytes: totalBytesSum,
        totalBytes: totalBytesSum,
        percent: 100,
        phase: "done",
      });
      showToast(
        `Indexed ${fileList.length} file(s) (${formatByteSize(totalBytesSum)}) into ${MEMORY_ENGINE_CATALOG[memoryEngine].label}.`,
        true
      );
      uploadClearTimerRef.current = window.setTimeout(() => {
        setUploadProgress(null);
        uploadClearTimerRef.current = null;
      }, 5000);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setBannerError(message);
      setUploadProgress((prev) => ({
        active: true,
        fileName: prev?.fileName ?? fileList[0]?.name ?? "",
        fileIndex: prev?.fileIndex ?? 1,
        totalFiles: fileList.length,
        loadedBytes: prev?.loadedBytes ?? 0,
        totalBytes: prev?.totalBytes ?? fileList[0]?.size ?? 0,
        percent: prev?.percent ?? 0,
        phase: "error",
        message,
      }));
    } finally {
      setIngesting(false);
    }
  };

  const handleIngestPastedText = async (title: string, content: string): Promise<boolean> => {
    setIngesting(true);
    try {
      const res = await authFetch("/api/knowledge/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceName: title,
          textContent: content,
        }),
      });
      if (res.ok) {
        await loadKnowledgeAndMemories();
        showToast(`Indexed "${title}" into ${MEMORY_ENGINE_CATALOG[memoryEngine].label}.`, true);
        return true;
      }
      const errJson = await res.json().catch(() => ({ message: "" }));
      setBannerError(errJson.message || "Failed to index text.");
      return false;
    } finally {
      setIngesting(false);
    }
  };

  const handleDeleteKnowledge = async (sourceId: string) => {
    await authFetch(`/api/knowledge/${sourceId}`, { method: "DELETE" });
    await loadKnowledgeAndMemories();
  };

  const handleSaveMemory = async (
    title: string,
    content: string,
    tagsCsv: string
  ): Promise<boolean> => {
    const res = await authFetch("/api/memories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        title,
        content,
        tags: tagsCsv
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      }),
    });
    if (res.ok) {
      await loadKnowledgeAndMemories();
      showToast("Saved persistent user memory.", true);
      return true;
    }
    return false;
  };

  const handleReorderMemories = async (orderedIds: string[]) => {
    // Optimistically apply new order immediately so drag slide stays snappy
    setMemories((prev) => {
      const byId = new Map(prev.map((m) => [m.memory_id, m]));
      return orderedIds.map((id) => byId.get(id)).filter((m): m is MemoryRecord => Boolean(m));
    });
    await authFetch("/api/memories/reorder", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderedIds }),
    });
  };

  const handleDeleteMemory = async (memoryId: string) => {
    await authFetch(`/api/memories/${memoryId}`, { method: "DELETE" });
    await loadKnowledgeAndMemories();
  };

  const handleCreateGlossary = async (entry: {
    id: string;
    domain: DomainMode;
    dialect: DialectHint;
    sinhala_term: string;
    tamil_standard: string;
    tamil_dialect: string;
    english_alias: string;
    context_note: string;
  }): Promise<boolean> => {
    const res = await authFetch("/api/glossaries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(entry),
    });
    if (res.ok) {
      await loadGlossaries();
      showToast("Added glossary term.");
      return true;
    }
    return false;
  };

  const handleExportBackup = async (opts: {
    includeSecrets: boolean;
    passphrase?: string;
  }): Promise<BackupExportActionResult> => {
    setBannerError(null);
    try {
      const res = await authFetch("/api/backup/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(opts),
      });
      const data = (await res.json().catch(() => ({}))) as {
        bundle?: VoiceRagBackupBundle;
        message?: string;
      };
      if (!res.ok || !data.bundle) {
        return {
          ok: false,
          message: data.message ?? "Failed to create backup file.",
        };
      }
      const serialized = JSON.stringify(data.bundle, null, 2);
      const blob = new Blob([serialized], { type: "application/json" });
      const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 16);
      const fileName = `voicerag-backup-${stamp}.voicerag-backup.json`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`${copy.backup.exportSuccess} (${formatByteSize(blob.size)})`, true);
      return {
        ok: true,
        message: `${copy.backup.exportSuccess}: ${fileName}`,
        fileName,
        byteSize: blob.size,
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  };

  const handleImportBackup = async (
    opts: {
      bundle: VoiceRagBackupBundle;
      mode: BackupRestoreMode;
      passphrase?: string;
      restoreSettings: boolean;
      restoreMemory: boolean;
    },
    onProgress?: (percent: number, phase: "uploading" | "restoring") => void
  ): Promise<BackupImportActionResult> => {
    setBannerError(null);
    try {
      const payloadJson = JSON.stringify(opts);
      const res = await postJsonWithProgress(
        "/api/backup/import",
        payloadJson,
        "backup bundle",
        (ratio, doneUpload) => {
          onProgress?.(
            doneUpload ? 100 : Math.round(ratio * 100),
            doneUpload ? "restoring" : "uploading"
          );
        }
      );
      const parsed = JSON.parse(res.responseText || "{}") as Partial<BackupImportResult> & {
        message?: string;
      };
      if (res.status < 200 || res.status >= 300 || !parsed.ok) {
        const msg = parsed.message || `Backup restore failed (${res.status})`;
        setBannerError(msg);
        return { ok: false, message: msg };
      }
      if (
        opts.mode === "replace" &&
        opts.restoreMemory &&
        (parsed.restored?.sessionsRestored ?? 0) === 0
      ) {
        setTurns([]);
        setLastMetrics(null);
        setSessionId(createUuid());
      }
      await reloadFullWorkspace();
      void refreshHealth();
      showToast(copy.backup.restoreSuccess, true);
      return {
        ok: true,
        message: copy.backup.restoreSuccess,
        result: parsed as BackupImportResult,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setBannerError(msg);
      return { ok: false, message: msg };
    }
  };

  const handleClearAllData = async () => {
    const res = await authFetch("/api/data/all", { method: "DELETE" });
    if (res.ok) {
      setTurns([]);
      setSavedSessions([]);
      if (authUser?.role === "superadmin") {
        setKnowledgeDocs([]);
      }
      setMemories([]);
      setLastMetrics(null);
      setSessionId(createUuid());
      await loadGlossaries();
      showToast("Cleared all saved conversations and user data.");
    } else {
      setBannerError("Failed to clear data.");
    }
  };

  const handleUpdateEmail = async (
    newEmail: string,
    currentPassword?: string
  ): Promise<{ ok: boolean; message: string }> => {
    const res = await authFetch("/api/auth/update-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ newEmail, currentPassword }),
    });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, message: data.message ?? "Failed to update email." };
    }
    setAuthUser(data.user as AuthUser);
    showToast(`Email updated to ${(data.user as AuthUser).email}`);
    return { ok: true, message: "Email updated successfully." };
  };

  const handleChangePassword = async (
    currentPassword: string | undefined,
    newPassword: string
  ): Promise<{ ok: boolean; message: string }> => {
    const res = await authFetch("/api/auth/change-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, message: data.message ?? "Failed to update password." };
    }
    setAuthUser(data.user as AuthUser);
    showToast("Password updated.");
    return { ok: true, message: "Password updated successfully." };
  };

  const handleLogout = async () => {
    try {
      await authFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore network error
    }
    clearAuthState();
  };

  const handleExportTranscript = () => {
    const blob = new Blob([JSON.stringify({ sessionId, turns }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `session-${sessionId.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleTestVoice = (lang: LangCode, gender: VoiceGender) => {
    setTargetLang(lang);
    setVoiceGender(gender);
    setTtsEnabled(true);
    const samplePhrase =
      lang === "sin_Sinh"
        ? "ආයුබෝවන්, හඬ පරීක්ෂාව සාර්ථකයි"
        : lang === "tam_Taml"
          ? "வணக்கம், குரல் சோதனை வெற்றிகரமாக உள்ளது"
          : "Hello, neural voice synthesis test completed.";
    if (!isServerTtsReadyForLang(lang)) {
      if (speakWithBrowserFallback(samplePhrase, lang)) {
        showToast("Playing browser fallback voice (download Piper voice in Settings for offline quality).");
      } else {
        setBannerError("Voice model not downloaded yet. Open Settings to download this voice.");
      }
      return;
    }
    if (connected) {
      clientRef.current?.speakText(samplePhrase, lang, gender);
      showToast(`Testing ${gender} voice (${lang})`);
    } else {
      setBannerError("WebSocket disconnected; cannot test voice right now.");
    }
  };

  // Download & Service Manager Handlers
  const postDownloadAction = async (
    endpoint: string,
    body?: Record<string, unknown>
  ) => {
    setBannerError(null);
    const res = await authFetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
    const data = (await res.json().catch(() => ({}))) as {
      items?: ModelDownloadState[];
      message?: string;
    };
    if (!res.ok) {
      setBannerError(data.message ?? `Request failed (${res.status})`);
      return;
    }
    if (data.items) setDownloadStates(data.items);
  };

  const handleStartDownload = (id: string) =>
    postDownloadAction("/api/downloads/start", { id });
  const handlePauseDownload = (id: string) =>
    postDownloadAction("/api/downloads/pause", { id });
  const handleCancelDownload = (id: string) =>
    postDownloadAction("/api/downloads/cancel", { id });
  const handleDeleteModel = async (id: string) => {
    await postDownloadAction("/api/downloads/delete", { id });
    await loadDownloadsAndServices();
    await refreshHealth();
  };
  const handlePauseAllDownloads = () => postDownloadAction("/api/downloads/pause-all");
  const handleResumeAllDownloads = () => postDownloadAction("/api/downloads/resume-all");
  const handleCancelAllDownloads = () => postDownloadAction("/api/downloads/cancel-all");

  const postServiceAction = async (
    endpoint: string,
    body?: Record<string, unknown>
  ) => {
    setBannerError(null);
    const res = await authFetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
    const data = (await res.json().catch(() => ({}))) as Partial<ServicesSnapshot> & {
      message?: string;
    };
    if (!res.ok) {
      setBannerError(data.message ?? `Service action failed (${res.status})`);
      return;
    }
    if (data.nativeServices && data.docker && data.ollama) {
      setServicesSnapshot({
        nativeServices: data.nativeServices,
        ollama: data.ollama,
        docker: data.docker,
        whisperHardware: data.whisperHardware ?? "cpu",
        platform: data.platform ?? "",
      });
    }
    await refreshHealth();
  };

  const handleStartService = (id: string) =>
    postServiceAction(`/api/services/${encodeURIComponent(id)}/start`);
  const handleStopService = (id: string) =>
    postServiceAction(`/api/services/${encodeURIComponent(id)}/stop`);
  const handleRestartService = (id: string) =>
    postServiceAction(`/api/services/${encodeURIComponent(id)}/restart`);
  const handlePullDockerService = (id: OptionalDockerServiceId) =>
    postServiceAction(`/api/services/docker/${encodeURIComponent(id)}/pull`);
  const handleStopPullDockerService = (id: OptionalDockerServiceId) =>
    postServiceAction(`/api/services/docker/${encodeURIComponent(id)}/pull-stop`);
  const handleRemoveDockerService = (id: OptionalDockerServiceId, removeImage: boolean) =>
    postServiceAction(`/api/services/docker/${encodeURIComponent(id)}/remove`, {
      removeImage,
    });

  const handleCompleteSetupWizard = async (plan: {
    aiProvider?: AiProviderId;
    aiModel?: string;
    aiApiKey?: string;
    memoryEngine?: MemoryEngineId;
    voiceTransport?: VoiceTransportId;
    selectedLanguages: LangCode[];
    whisperHardware: "cpu" | "cuda";
    downloadIds: string[];
    openSettingsAfter: boolean;
  }) => {
    setSetupCompleted(true);
    setShowSetupWizard(false);
    if (plan.selectedLanguages.length > 0 && !plan.selectedLanguages.includes(speakerRole)) {
      setSpeakerRole(plan.selectedLanguages[0]!);
    }

    if (authUser?.role === "superadmin") {
      if (plan.aiProvider) {
        setAiProvider(plan.aiProvider);
        if (plan.aiModel) {
          setProviderModelsMap((p) => ({ ...p, [plan.aiProvider!]: plan.aiModel! }));
        }
        const preset = PROVIDER_CATALOG[plan.aiProvider];
        if (!preset.requiresApiKey || plan.aiApiKey) {
          await authFetch("/api/ai/config", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              provider: plan.aiProvider,
              model: plan.aiModel || preset.defaultModels[0] || "",
              ...(plan.aiApiKey ? { apiKey: plan.aiApiKey } : {}),
            }),
          }).catch(() => undefined);
          await loadProviderHints();
        }
      }

      if (plan.memoryEngine && plan.memoryEngine !== memoryEngine) {
        await saveMemoryEngineSelection(
          plan.memoryEngine,
          "embedded",
          memoryExternalUrls[plan.memoryEngine]
        );
      }

      if (plan.voiceTransport && plan.voiceTransport !== voiceTransportConfig.transport) {
        await authFetch("/api/voice-transport/config", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transport: plan.voiceTransport }),
        }).catch(() => undefined);
        await loadVoiceTransport();
      }

      if (plan.downloadIds.length > 0) {
        await postDownloadAction("/api/downloads/batch", { ids: plan.downloadIds });
      }
    }

    await authFetch("/api/preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        setupCompleted: true,
        selectedLanguages: plan.selectedLanguages,
        whisperHardware: plan.whisperHardware,
      } satisfies UserPreferences),
    }).catch(() => undefined);

    if (plan.openSettingsAfter) {
      setActiveTab("settings");
      showToast("Setup saved! Downloading your selected models in Settings.", true);
    } else {
      showToast("Setup completed — ready to start!", true);
    }
    await refreshHealth();
  };

  const handleSkipSetupWizard = async () => {
    setSetupCompleted(true);
    setShowSetupWizard(false);
    await authFetch("/api/preferences", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ setupCompleted: true } satisfies UserPreferences),
    }).catch(() => undefined);
  };

  if (authChecking) {
    return (
      <div className="auth-page">
        <div className="m3-card auth-card" style={{ gap: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <BrandIcon size={40} />
            <strong>Voice RAG Bot</strong>
          </div>
          <SkeletonLines rows={3} />
        </div>
      </div>
    );
  }

  if (!authUser || !authToken) {
    return (
      <AuthScreen
        theme={theme}
        uiLang={uiLanguage}
        onChangeUiLang={setUiLanguage}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
        googleOAuthEnabled={googleOAuthEnabled}
        initialError={initialAuthError}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const copy = getCopy(uiLanguage);
  const userInitials = getUserInitials(authUser);

  return (
    <div className="m3-layout">
      <ConfettiBurst burstKey={confettiKey} />

      {/* Desktop Material Navigation Rail */}
      <aside className="m3-rail" aria-label="Workspace navigation">
        <div className="m3-rail-top">
          <BrandIcon size={38} />
          <nav className="m3-rail-destinations">
            <button
              type="button"
              className={`m3-rail-item ${activeTab === "studio" ? "active" : ""}`}
              onClick={() => setActiveTab("studio")}
            >
              <span className="m3-rail-pill">
                <Mic size={19} />
              </span>
              <span>{copy.nav.studio}</span>
            </button>

            <button
              type="button"
              className={`m3-rail-item ${activeTab === "models" ? "active" : ""}`}
              onClick={() => setActiveTab("models")}
            >
              <span className="m3-rail-pill">
                <SlidersHorizontal size={19} />
              </span>
              <span>{copy.nav.models}</span>
            </button>

            <button
              type="button"
              className={`m3-rail-item ${activeTab === "settings" ? "active" : ""}`}
              onClick={() => setActiveTab("settings")}
            >
              <span className="m3-rail-pill">
                <Settings size={19} />
              </span>
              <span>{copy.nav.settings}</span>
            </button>

            <button
              type="button"
              className={`m3-rail-item ${activeTab === "memory" ? "active" : ""}`}
              onClick={() => setActiveTab("memory")}
            >
              <span className="m3-rail-pill">
                <Database size={19} />
              </span>
              <span>{copy.nav.memory}</span>
            </button>

            <button
              type="button"
              className={`m3-rail-item ${activeTab === "info" ? "active" : ""}`}
              onClick={() => setActiveTab("info")}
            >
              <span className="m3-rail-pill">
                <BookOpenCheck size={19} />
              </span>
              <span>{copy.nav.info}</span>
            </button>
          </nav>
        </div>

        <div className="m3-rail-bottom">
          <button
            type="button"
            className="account-avatar-btn"
            onClick={() => setShowAccountModal(true)}
            title={`${copy.nav.accountSettings}: ${authUser.email}`}
            aria-label={copy.nav.accountSettings}
          >
            {userInitials}
          </button>
          <span
            className={`m3-ws-badge ${connected ? "ok" : "err"}`}
            title={connected ? copy.nav.connected : copy.nav.reconnecting}
          >
            {connected ? copy.nav.connected : copy.nav.reconnecting}
          </span>
          <button
            type="button"
            className="m3-btn m3-icon-btn"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            title={theme === "dark" ? copy.nav.themeLight : copy.nav.themeDark}
            aria-label="Toggle color theme"
          >
            <span key={theme} className="icon-swap">
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </span>
          </button>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="m3-mobile-bar">
        <div className="m3-mobile-brand">
          <BrandIcon size={32} />
          <div style={{ minWidth: 0 }}>
            <div className="m3-mobile-title">Voice RAG Bot</div>
            <div className="m3-mobile-sub">
              {authUser.email} ({activeAiModel})
            </div>
          </div>
        </div>
        <div className="chips-row">
          <span className={`m3-ws-badge ${connected ? "ok" : "err"}`}>
            {connected ? "Online" : "Offline"}
          </span>
          <button
            type="button"
            className="account-avatar-btn"
            style={{ width: 34, height: 34, fontSize: "0.78rem" }}
            onClick={() => setShowAccountModal(true)}
            aria-label="Account settings"
          >
            {userInitials}
          </button>
          <button
            type="button"
            className="m3-btn m3-icon-btn"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            aria-label="Toggle color theme"
          >
            <span key={theme} className="icon-swap">
              {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </span>
          </button>
        </div>
      </header>

      {/* Main Fluid Workspace */}
      <main className="m3-main">
        {bannerError && (
          <div className="error-banner">
            <span>
              <ShieldAlert size={16} style={{ verticalAlign: "middle", marginRight: 6 }} />
              {bannerError}
            </span>
            <button type="button" className="m3-btn" onClick={() => setBannerError(null)}>
              Dismiss
            </button>
          </div>
        )}

        {statusToast && (
          <div className="m3-toast">
            <SuccessCheck size={17} />
            <span>{statusToast}</span>
          </div>
        )}

        {activeTab === "studio" && (
          <StudioView
            uiLang={uiLanguage}
            connected={connected}
            theme={theme}
            interactionMode={interactionMode}
            onChangeInteractionMode={setInteractionMode}
            replyLangMode={replyLangMode}
            onChangeReplyLangMode={setReplyLangMode}
            speakerRole={speakerRole}
            targetLang={targetLang}
            onChangeSpeakerRole={(next) => {
              setSpeakerRole(next);
              setChannelMode("dual");
              if (interactionMode === "translate" && next === targetLang) {
                setTargetLang(next === "sin_Sinh" ? "tam_Taml" : "sin_Sinh");
              }
            }}
            onChangeTargetLang={(next) => {
              setTargetLang(next);
              if (interactionMode === "translate" && next === speakerRole) {
                setSpeakerRole(next === "sin_Sinh" ? "tam_Taml" : "sin_Sinh");
              }
            }}
            onSwapLanguages={handleSwapLanguages}
            aiProvider={aiProvider}
            activeAiModel={activeAiModel}
            memoryEngine={memoryEngine}
            onQuickSwitchProvider={handleQuickSwitchProvider}
            onOpenModels={() => setActiveTab("models")}
            onOpenSettings={() => setActiveTab("settings")}
            onOpenMemory={() => setActiveTab("memory")}
            onOpenSetupGuide={(topic) => {
              setFocusedInfoTopic(topic);
              setActiveTab("info");
            }}
            onRefreshHealth={refreshHealth}
            refreshingHealth={refreshingHealth}
            voiceGender={voiceGender}
            onChangeVoiceGender={setVoiceGender}
            domain={domain}
            onChangeDomain={setDomain}
            dialect={dialect}
            onChangeDialect={setDialect}
            channelMode={channelMode}
            onChangeChannelMode={setChannelMode}
            ttsEnabled={ttsEnabled}
            onToggleTts={() => setTtsEnabled((v) => !v)}
            halfDuplexGuard={halfDuplexGuard}
            onToggleHalfDuplex={() => setHalfDuplexGuard((v) => !v)}
            autoLearnEnabled={autoLearnEnabled}
            onToggleAutoLearn={() => setAutoLearnEnabled((v) => !v)}
            onPurgeSession={() => {
              clientRef.current?.clearSession();
              setSessionId(createUuid());
            }}
            sessionId={sessionId}
            savedSessions={savedSessions}
            loadingSessions={loadingSessions}
            onSelectSession={(id) => void handleSelectSession(id)}
            onRefreshSessions={() => loadConversations(false)}
            onNewSession={handleNewSession}
            micActive={micActive}
            vadSpeaking={vadSpeaking}
            vadRms={vadRms}
            ttsPlaying={ttsPlaying}
            getAnalysers={getAnalysers}
            onToggleSpeakerMic={toggleSpeakerMic}
            onInterruptAi={handleInterruptAi}
            onSendTextTurn={handleTextSend}
            onSpeakText={handleSpeakText}
            turns={turns}
            onPinTurnMemory={handlePinTurnMemory}
            onExportTranscript={handleExportTranscript}
            health={health}
            lastMetrics={lastMetrics}
            sectionOrder={homeSectionOrder}
            onChangeSectionOrder={updateHomeSectionOrder}
            stackLayout={homeStackLayout}
            onChangeStackLayout={updateHomeStackLayout}
            diagnosticsMinimized={diagnosticsMinimized}
            onChangeDiagnosticsMinimized={updateDiagnosticsMinimized}
          />
        )}

        {activeTab === "models" && (
          <ModelsView
            uiLang={uiLanguage}
            userRole={authUser.role}
            aiProvider={aiProvider}
            activeAiModel={activeAiModel}
            availableModels={availableModels}
            providerHints={providerHints}
            providerBaseUrlsMap={providerBaseUrlsMap}
            fetchingModels={fetchingModels}
            aiCheckMessage={aiCheckMessage}
            aiCheckSuccess={aiCheckSuccess}
            onSelectProvider={handleSelectProvider}
            onChangeModel={(prov, model) =>
              setProviderModelsMap((prev) => ({ ...prev, [prov]: model }))
            }
            onChangeBaseUrl={(prov, url) =>
              setProviderBaseUrlsMap((prev) => ({ ...prev, [prov]: url }))
            }
            onFetchModels={handleFetchProviderModels}
            onSaveAiConfig={handleSaveAiConfig}
            memoryEngine={memoryEngine}
            memoryEngineMode={memoryEngineMode}
            memoryExternalUrl={memoryExternalUrls[memoryEngine]}
            memoryNamespace={memoryNamespace}
            memoryHints={memoryHints}
            memoryCheckMessage={memoryCheckMessage}
            memoryCheckOk={memoryCheckOk}
            onSelectMemoryEngine={(engine) => {
              setMemoryEngine(engine);
              if (memoryHints[engine]?.namespace) {
                setMemoryNamespace(memoryHints[engine]!.namespace!);
              }
              setMemoryCheckMessage(null);
            }}
            onChangeMemoryMode={setMemoryEngineMode}
            onChangeMemoryUrl={(url) =>
              setMemoryExternalUrls((prev) => ({ ...prev, [memoryEngine]: url }))
            }
            onChangeMemoryNamespace={setMemoryNamespace}
            onTestMemoryEngine={handleTestMemoryEngine}
            onSaveMemoryEngine={(pendingKey) =>
              saveMemoryEngineSelection(
                memoryEngine,
                memoryEngineMode,
                memoryExternalUrls[memoryEngine],
                { apiKey: pendingKey, namespace: memoryNamespace }
              )
            }
            voiceTransportConfig={voiceTransportConfig}
            voiceTransportHealth={voiceTransportHealth}
            transportCheckMessage={transportCheckMessage}
            transportCheckOk={transportCheckOk}
            testingTransport={testingTransport}
            onChangeVoiceTransportConfig={(patch) => {
              setVoiceTransportConfig((prev) => ({ ...prev, ...patch }));
              setTransportCheckMessage(null);
            }}
            onTestVoiceTransport={handleTestVoiceTransport}
            onSaveVoiceTransport={handleSaveVoiceTransport}
            targetLang={targetLang}
            voiceGender={voiceGender}
            ttsEnabled={ttsEnabled}
            halfDuplexGuard={halfDuplexGuard}
            onSelectVoice={(lang, gender) => {
              setTargetLang(lang);
              if (interactionMode === "translate" && speakerRole === lang) {
                setSpeakerRole(lang === "sin_Sinh" ? "eng_Latn" : "sin_Sinh");
              }
              if (interactionMode === "conversation") {
                setReplyLangMode(lang);
              }
              setVoiceGender(gender);
              showToast(`Active voice set to ${lang} (${gender})`);
            }}
            onTestVoice={handleTestVoice}
            onToggleTts={() => setTtsEnabled((v) => !v)}
            onToggleHalfDuplex={() => setHalfDuplexGuard((v) => !v)}
            health={health}
            sectionOrder={modelsSectionOrder}
            onChangeSectionOrder={updateModelsSectionOrder}
            onOpenSettings={() => setActiveTab("settings")}
            onReturnToStudio={() => setActiveTab("studio")}
          />
        )}

        {activeTab === "settings" && (
          <SettingsView
            uiLang={uiLanguage}
            onChangeUiLang={setUiLanguage}
            theme={theme}
            onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            userRole={authUser.role}
            downloads={downloadStates}
            services={servicesSnapshot}
            capabilities={capabilities}
            autoLearnEnabled={autoLearnEnabled}
            onToggleAutoLearn={() => setAutoLearnEnabled((v) => !v)}
            onStartDownload={handleStartDownload}
            onPauseDownload={handlePauseDownload}
            onCancelDownload={handleCancelDownload}
            onDeleteModel={handleDeleteModel}
            onPauseAll={handlePauseAllDownloads}
            onResumeAll={handleResumeAllDownloads}
            onCancelAll={handleCancelAllDownloads}
            onStartService={handleStartService}
            onStopService={handleStopService}
            onRestartService={handleRestartService}
            onPullDockerService={handlePullDockerService}
            onStopPullDockerService={handleStopPullDockerService}
            onRemoveDockerService={handleRemoveDockerService}
            onRefreshAll={async () => {
              await Promise.all([loadDownloadsAndServices(), refreshHealth()]);
            }}
            onOpenWizard={() => setShowSetupWizard(true)}
            onOpenAccountModal={() => setShowAccountModal(true)}
            onOpenModelsTab={() => setActiveTab("models")}
          />
        )}

        {activeTab === "memory" && (
          <MemoryView
            uiLang={uiLanguage}
            userRole={authUser.role}
            memoryEngine={memoryEngine}
            memoryInsights={memoryInsights}
            onQuickSwitchMemoryEngine={(engine) =>
              saveMemoryEngineSelection(
                engine,
                memoryEngineMode,
                memoryExternalUrls[engine]
              )
            }
            knowledgeDocs={knowledgeDocs}
            memories={memories}
            glossaries={glossaries}
            turnCount={turns.length}
            sessionCount={savedSessions.length}
            ingesting={ingesting}
            uploadProgress={uploadProgress}
            onRefresh={async () => {
              await Promise.all([loadKnowledgeAndMemories(), loadMemoryEngineStatus()]);
            }}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onFilesSelected={handleFilesSelected}
            onIngestPastedText={handleIngestPastedText}
            onDeleteKnowledge={handleDeleteKnowledge}
            onSaveMemory={handleSaveMemory}
            onReorderMemories={handleReorderMemories}
            onDeleteMemory={handleDeleteMemory}
            onCreateGlossary={handleCreateGlossary}
            onClearAllData={handleClearAllData}
            onReturnToStudio={() => setActiveTab("studio")}
          />
        )}

        {activeTab === "info" && (
          <AboutInfoView
            uiLang={uiLanguage}
            health={health}
            focusedTopic={focusedInfoTopic}
            onClearFocus={() => setFocusedInfoTopic(null)}
            onNavigateTab={(tab) => setActiveTab(tab)}
          />
        )}
      </main>

      {/* Mobile Material Bottom Navigation Bar */}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        <button
          type="button"
          className={`mobile-nav-item ${activeTab === "studio" ? "active" : ""}`}
          onClick={() => setActiveTab("studio")}
        >
          <Mic size={18} />
          <span>{copy.nav.studio}</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-item ${activeTab === "models" ? "active" : ""}`}
          onClick={() => setActiveTab("models")}
        >
          <SlidersHorizontal size={18} />
          <span>{copy.nav.models}</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-item ${activeTab === "settings" ? "active" : ""}`}
          onClick={() => setActiveTab("settings")}
        >
          <Settings size={18} />
          <span>{copy.nav.settings}</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-item ${activeTab === "memory" ? "active" : ""}`}
          onClick={() => setActiveTab("memory")}
        >
          <Database size={18} />
          <span>{copy.nav.memory}</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-item ${activeTab === "info" ? "active" : ""}`}
          onClick={() => setActiveTab("info")}
        >
          <BookOpenCheck size={18} />
          <span>{copy.nav.info}</span>
        </button>
      </nav>

      {showAccountModal && (
        <AccountModal
          user={authUser}
          uiLang={uiLanguage}
          onChangeUiLang={setUiLanguage}
          autoLearnEnabled={autoLearnEnabled}
          onToggleAutoLearn={() => setAutoLearnEnabled((v) => !v)}
          sessionCount={savedSessions.length}
          docCount={knowledgeDocs.length}
          memoryCount={memories.length}
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
          onClose={() => setShowAccountModal(false)}
          onUpdateEmail={handleUpdateEmail}
          onChangePassword={handleChangePassword}
          onClearAllData={handleClearAllData}
          onOpenSettings={() => setActiveTab("settings")}
          onLogout={handleLogout}
        />
      )}

      {showSetupWizard && (
        <SetupWizardModal
          uiLang={uiLanguage}
          userRole={authUser.role}
          currentAiProvider={aiProvider}
          currentMemoryEngine={memoryEngine}
          currentTransport={voiceTransportConfig.transport}
          downloads={downloadStates}
          services={servicesSnapshot}
          capabilities={capabilities}
          onStartOllamaService={() => handleStartService("ollama")}
          onComplete={handleCompleteSetupWizard}
          onSkip={handleSkipSetupWizard}
        />
      )}
    </div>
  );
}
