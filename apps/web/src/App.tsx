import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Database,
  Mic,
  Moon,
  ShieldAlert,
  Sparkles,
  Sun,
} from "lucide-react";
import {
  PROVIDER_CATALOG,
  type AiProviderId,
  type AiRuntimeConfig,
  type AuthSessionResponse,
  type AuthUser,
  type ChannelMode,
  type ConversationSessionSummary,
  type DialectHint,
  type DomainMode,
  type GlossaryRecord,
  type KnowledgeDocumentSummary,
  type LangCode,
  type LatencyMetrics,
  type MemoryRecord,
  type SavedConversationTurn,
  type ServerControlEvent,
  type SubsystemHealth,
  type UserPreferences,
  type VoiceGender,
} from "@voice-rag/shared";
import { AccountModal } from "./components/AccountModal.js";
import { AuthScreen } from "./components/AuthScreen.js";
import { BrandIcon } from "./components/BrandIcon.js";
import { MemoryView } from "./components/MemoryView.js";
import { ModelsView } from "./components/ModelsView.js";
import { StudioView } from "./components/StudioView.js";
import { VoiceWebSocketClient, type SessionSettings } from "./lib/audio-client.js";
import type { AppTab, ConversationTurn } from "./lib/ui-types.js";

const AUTH_TOKEN_KEY = "voicerag.authToken.v1";

function createUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `sess-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function readStoredAiConfigs(): {
  activeProvider: AiProviderId;
  models: Partial<Record<AiProviderId, string>>;
  keys: Partial<Record<AiProviderId, string>>;
  baseUrls: Partial<Record<AiProviderId, string>>;
} {
  try {
    const raw =
      localStorage.getItem("voicerag.aiSettings.v1") ??
      localStorage.getItem("lankavoice.aiSettings.v1");
    if (raw) {
      return JSON.parse(raw);
    }
  } catch {
    // ignore storage errors
  }
  return {
    activeProvider: "ollama",
    models: { ollama: PROVIDER_CATALOG.ollama.defaultModels[0] },
    keys: {},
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

  const [activeTab, setActiveTab] = useState<AppTab>("studio");
  const [connected, setConnected] = useState(false);
  const [sessionId, setSessionId] = useState<string>(() => createUuid());
  const [savedSessions, setSavedSessions] = useState<ConversationSessionSummary[]>([]);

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

  const [micActive, setMicActive] = useState(false);
  const [vadSpeaking, setVadSpeaking] = useState(false);
  const [vadRms, setVadRms] = useState(0);
  const [ttsPlaying, setTtsPlaying] = useState(false);

  const [turns, setTurns] = useState<ConversationTurn[]>([]);
  const [lastMetrics, setLastMetrics] = useState<LatencyMetrics | null>(null);
  const [health, setHealth] = useState<SubsystemHealth | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  // Multi-provider AI state
  const storedAi = useMemo(() => readStoredAiConfigs(), []);
  const [aiProvider, setAiProvider] = useState<AiProviderId>(storedAi.activeProvider);
  const [providerModelsMap, setProviderModelsMap] = useState<
    Partial<Record<AiProviderId, string>>
  >(storedAi.models);
  const [providerKeysMap, setProviderKeysMap] = useState<
    Partial<Record<AiProviderId, string>>
  >(storedAi.keys);
  const [providerBaseUrlsMap, setProviderBaseUrlsMap] = useState<
    Partial<Record<AiProviderId, string>>
  >(storedAi.baseUrls);
  const [availableModels, setAvailableModels] = useState<string[]>(
    PROVIDER_CATALOG[storedAi.activeProvider].defaultModels
  );
  const [fetchingModels, setFetchingModels] = useState(false);
  const [aiCheckMessage, setAiCheckMessage] = useState<string | null>(null);

  // Knowledge, Memory & Glossaries state
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDocumentSummary[]>([]);
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [glossaries, setGlossaries] = useState<GlossaryRecord[]>([]);
  const [ingesting, setIngesting] = useState(false);

  const clientRef = useRef<VoiceWebSocketClient | null>(null);

  const activeAiModel =
    providerModelsMap[aiProvider] || PROVIDER_CATALOG[aiProvider].defaultModels[0] || "";

  const activeAiConfig: AiRuntimeConfig = useMemo(
    () => ({
      provider: aiProvider,
      model: activeAiModel,
      apiKey: providerKeysMap[aiProvider] || undefined,
      baseUrl:
        providerBaseUrlsMap[aiProvider] || PROVIDER_CATALOG[aiProvider].defaultBaseUrl,
      temperature: 0.1,
    }),
    [aiProvider, activeAiModel, providerKeysMap, providerBaseUrlsMap]
  );

  useEffect(() => {
    try {
      localStorage.setItem(
        "voicerag.aiSettings.v1",
        JSON.stringify({
          activeProvider: aiProvider,
          models: providerModelsMap,
          keys: providerKeysMap,
          baseUrls: providerBaseUrlsMap,
        })
      );
    } catch {
      // ignore storage errors
    }
  }, [aiProvider, providerModelsMap, providerKeysMap, providerBaseUrlsMap]);

  const sessionConfig: SessionSettings = useMemo(
    () => ({
      sessionId,
      speakerRole,
      targetLang,
      channelMode,
      domain,
      dialect,
      voiceGender,
      ttsEnabled,
      autoLearnEnabled,
      aiConfig: activeAiConfig,
    }),
    [
      sessionId,
      speakerRole,
      targetLang,
      channelMode,
      domain,
      dialect,
      voiceGender,
      ttsEnabled,
      autoLearnEnabled,
      activeAiConfig,
    ]
  );
  const latestSessionConfigRef = useRef(sessionConfig);
  latestSessionConfigRef.current = sessionConfig;

  const showToast = useCallback((msg: string) => {
    setStatusToast(msg);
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

  // Verify stored token or handle Google OAuth callback params on startup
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
        // orchestrator offline yet; let retry on login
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
    showToast(`Signed in as ${session.user.email}`);
  };

  const loadConversations = useCallback(async (restoreLatest = false) => {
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
    }
  }, [authFetch]);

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

  // Hydrate all saved conversations, preferences, memories, docs, and glossaries when logged in
  useEffect(() => {
    if (!authToken || !authUser) return;
    let active = true;

    const hydrateWorkspace = async () => {
      try {
        const prefsRes = await authFetch("/api/preferences");
        if (prefsRes.ok && active) {
          const { preferences: p } = (await prefsRes.json()) as {
            preferences?: UserPreferences;
          };
          if (p) {
            if (p.theme === "light" || p.theme === "dark") setTheme(p.theme);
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
          }
        }
      } catch {
        // ignore
      } finally {
        if (active) prefsHydratedRef.current = true;
      }

      await Promise.all([
        loadConversations(true),
        loadKnowledgeAndMemories(),
        loadGlossaries(),
      ]);
    };

    void hydrateWorkspace();
    return () => {
      active = false;
    };
  }, [authToken, authUser, authFetch, loadConversations, loadKnowledgeAndMemories, loadGlossaries]);

  // Persist user studio preferences locally to backend
  useEffect(() => {
    if (!authToken || !authUser || !prefsHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void authFetch("/api/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          theme,
          speakerRole,
          targetLang,
          channelMode,
          domain,
          dialect,
          voiceGender,
          ttsEnabled,
          halfDuplexGuard,
          autoLearnEnabled,
        } satisfies UserPreferences),
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    authToken,
    authUser,
    authFetch,
    theme,
    speakerRole,
    targetLang,
    channelMode,
    domain,
    dialect,
    voiceGender,
    ttsEnabled,
    halfDuplexGuard,
    autoLearnEnabled,
  ]);

  useEffect(() => {
    if (!authToken || !authUser) return;
    if (activeTab === "memory") {
      void loadKnowledgeAndMemories();
      void loadGlossaries();
    }
  }, [authToken, authUser, activeTab, loadKnowledgeAndMemories, loadGlossaries]);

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

        case "latency_metrics":
          setLastMetrics(evt);
          setTurns((prev) =>
            prev.map((t) => (t.turnId === evt.turnId ? { ...t, metrics: evt } : t))
          );
          void loadConversations(false);
          break;

        case "self_update_learned":
          setMemories((prev) => {
            if (prev.some((m) => m.memory_id === evt.memory.memory_id)) return prev;
            return [evt.memory, ...prev];
          });
          showToast(`System self-updated RAG memory: "${evt.memory.title}"`);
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
    [loadConversations, showToast]
  );

  // Authenticated WebSocket Connection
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

  const toggleSpeakerMic = async (role: LangCode, tgt: LangCode) => {
    const client = clientRef.current;
    if (!client) return;
    setBannerError(null);

    if (micActive && speakerRole === role) {
      await client.stopMicrophone();
      setMicActive(false);
      return;
    }

    setSpeakerRole(role);
    setTargetLang(tgt);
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
    setTargetLang(tgt);
    clientRef.current?.sendTextTurn(trimmed, src, tgt);
  };

  const handleSpeakText = (text: string, lang: LangCode) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setBannerError(null);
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
        showToast("Saved turn to persistent OpenViking memory.");
      }
    } catch {
      setBannerError("Failed to save memory.");
    }
  };

  const handleSelectProvider = (provider: AiProviderId) => {
    setAiProvider(provider);
    setAvailableModels(PROVIDER_CATALOG[provider].defaultModels);
    setAiCheckMessage(null);
  };

  const handleQuickSwitchProvider = (provider: AiProviderId) => {
    handleSelectProvider(provider);
    const preset = PROVIDER_CATALOG[provider];
    if (preset.requiresApiKey && !providerKeysMap[provider]?.trim()) {
      setAiCheckMessage(`Enter API key to activate ${preset.label}.`);
      setActiveTab("models");
    } else {
      showToast(`Switched AI Engine to ${preset.label}`);
    }
  };

  const handleFetchProviderModels = async () => {
    setFetchingModels(true);
    setAiCheckMessage(null);
    try {
      const res = await authFetch("/api/ai/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: aiProvider,
          apiKey: providerKeysMap[aiProvider] || undefined,
          baseUrl:
            providerBaseUrlsMap[aiProvider] ||
            PROVIDER_CATALOG[aiProvider].defaultBaseUrl,
        }),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        setAiCheckMessage(
          `Backend HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 140)}` : ""}`
        );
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
      setAiCheckMessage(
        data.live
          ? `Connected · Found ${data.models.length} models from ${PROVIDER_CATALOG[aiProvider].label}`
          : data.error ?? "Loaded preset models"
      );
    } catch (err) {
      setAiCheckMessage(
        err instanceof Error ? err.message : "Failed to query provider models"
      );
    } finally {
      setFetchingModels(false);
    }
  };

  const handleSaveAiConfig = async () => {
    const res = await authFetch("/api/ai/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(activeAiConfig),
    });
    if (res.ok) {
      clientRef.current?.sendSessionConfig(sessionConfig);
      const msg = `Activated ${PROVIDER_CATALOG[aiProvider].label} (${activeAiModel})`;
      setAiCheckMessage(msg);
      showToast(msg);
    }
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIngesting(true);
    setBannerError(null);
    try {
      for (const file of Array.from(files)) {
        const bufferBase64 = await fileToBase64(file);
        const res = await authFetch("/api/knowledge/ingest", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sourceName: file.name,
            bufferBase64,
          }),
        });
        if (!res.ok) {
          throw new Error(`Failed ingesting ${file.name} (${res.status})`);
        }
      }
      await loadKnowledgeAndMemories();
      showToast(`Ingested ${files.length} file(s) into OpenViking RAG.`);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : String(err));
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
        showToast(`Indexed "${title}" into OpenViking RAG.`);
        return true;
      }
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
      showToast("Saved persistent user memory.");
      return true;
    }
    return false;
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

  const handleClearAllData = async () => {
    const res = await authFetch("/api/data/all", { method: "DELETE" });
    if (res.ok) {
      setTurns([]);
      setSavedSessions([]);
      setKnowledgeDocs([]);
      setMemories([]);
      setLastMetrics(null);
      setSessionId(createUuid());
      await loadGlossaries();
      showToast("Cleared all saved conversations, documents, and learned memories.");
    } else {
      setBannerError("Failed to clear all data.");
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
    showToast(`Updated account email to ${(data.user as AuthUser).email}`);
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
    showToast("Password changed successfully.");
    return { ok: true, message: "Password updated successfully." };
  };

  const handleLogout = async () => {
    try {
      await authFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // ignore network error on logout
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
          : "Hello, testing trilingual neural voice synthesis.";
    if (connected) {
      clientRef.current?.speakText(samplePhrase, lang, gender);
      showToast(`Testing ${gender} voice for ${lang}…`);
    } else {
      setBannerError("WebSocket disconnected; cannot test voice right now.");
    }
  };

  if (authChecking) {
    return (
      <div className="auth-page">
        <div className="m3-card auth-card" style={{ alignItems: "center", textAlign: "center" }}>
          <BrandIcon size={44} />
          <div style={{ fontWeight: 700 }}>Voice RAG AI</div>
          <div className="section-caption">Verifying local session…</div>
        </div>
      </div>
    );
  }

  if (!authUser || !authToken) {
    return (
      <AuthScreen
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
        googleOAuthEnabled={googleOAuthEnabled}
        initialError={initialAuthError}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const userInitials = getUserInitials(authUser);

  return (
    <div className="m3-layout">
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
              <span>Studio</span>
            </button>

            <button
              type="button"
              className={`m3-rail-item ${activeTab === "models" ? "active" : ""}`}
              onClick={() => setActiveTab("models")}
            >
              <span className="m3-rail-pill">
                <Sparkles size={19} />
              </span>
              <span>Models</span>
            </button>

            <button
              type="button"
              className={`m3-rail-item ${activeTab === "memory" ? "active" : ""}`}
              onClick={() => setActiveTab("memory")}
            >
              <span className="m3-rail-pill">
                <Database size={19} />
              </span>
              <span>Memory</span>
            </button>
          </nav>
        </div>

        <div className="m3-rail-bottom">
          <button
            type="button"
            className="account-avatar-btn"
            onClick={() => setShowAccountModal(true)}
            title={`Account: ${authUser.email}`}
            aria-label="Account and data settings"
          >
            {userInitials}
          </button>
          <span
            className={`m3-ws-indicator ${connected ? "ok" : "err"}`}
            title={connected ? "WebSocket Live" : "WebSocket Disconnected"}
          >
            <span className="ws-dot" />
            WS
          </span>
          <button
            type="button"
            className="m3-btn m3-icon-btn"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            aria-label="Toggle color theme"
          >
            {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
      </aside>

      {/* Mobile Compact Header */}
      <header className="m3-mobile-bar">
        <div className="m3-mobile-brand">
          <BrandIcon size={32} />
          <div style={{ minWidth: 0 }}>
            <div className="m3-mobile-title">Voice RAG AI</div>
            <div className="m3-mobile-sub">
              {authUser.email} · {activeAiModel}
            </div>
          </div>
        </div>
        <div className="chips-row">
          <span className={`m3-ws-indicator ${connected ? "ok" : "err"}`}>
            <span className="ws-dot" />
            {connected ? "Live" : "Off"}
          </span>
          <button
            type="button"
            className="account-avatar-btn"
            style={{ width: 34, height: 34, fontSize: "0.76rem" }}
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
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>
      </header>

      {/* Main Fluid Material Workspace */}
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
          <div className="m3-badge ok" style={{ padding: "8px 14px", fontSize: "0.84rem" }}>
            {statusToast}
          </div>
        )}

        {activeTab === "studio" && (
          <StudioView
            connected={connected}
            theme={theme}
            speakerRole={speakerRole}
            targetLang={targetLang}
            onChangeSpeakerRole={(next) => {
              setSpeakerRole(next);
              if (next === targetLang) {
                setTargetLang(next === "sin_Sinh" ? "tam_Taml" : "sin_Sinh");
              }
            }}
            onChangeTargetLang={(next) => {
              setTargetLang(next);
              if (next === speakerRole) {
                setSpeakerRole(next === "sin_Sinh" ? "tam_Taml" : "sin_Sinh");
              }
            }}
            onSwapLanguages={handleSwapLanguages}
            aiProvider={aiProvider}
            activeAiModel={activeAiModel}
            onQuickSwitchProvider={handleQuickSwitchProvider}
            onOpenModels={() => setActiveTab("models")}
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
            onSelectSession={(id) => void handleSelectSession(id)}
            onNewSession={handleNewSession}
            micActive={micActive}
            vadSpeaking={vadSpeaking}
            vadRms={vadRms}
            ttsPlaying={ttsPlaying}
            getAnalysers={getAnalysers}
            onToggleSpeakerMic={toggleSpeakerMic}
            onSendTextTurn={handleTextSend}
            onSpeakText={handleSpeakText}
            turns={turns}
            onPinTurnMemory={handlePinTurnMemory}
            onExportTranscript={handleExportTranscript}
            health={health}
            lastMetrics={lastMetrics}
          />
        )}

        {activeTab === "models" && (
          <ModelsView
            aiProvider={aiProvider}
            activeAiModel={activeAiModel}
            availableModels={availableModels}
            providerKeysMap={providerKeysMap}
            providerBaseUrlsMap={providerBaseUrlsMap}
            fetchingModels={fetchingModels}
            aiCheckMessage={aiCheckMessage}
            onSelectProvider={handleSelectProvider}
            onChangeModel={(prov, model) =>
              setProviderModelsMap((prev) => ({ ...prev, [prov]: model }))
            }
            onChangeKey={(prov, key) =>
              setProviderKeysMap((prev) => ({ ...prev, [prov]: key }))
            }
            onChangeBaseUrl={(prov, url) =>
              setProviderBaseUrlsMap((prev) => ({ ...prev, [prov]: url }))
            }
            onFetchModels={handleFetchProviderModels}
            onSaveAiConfig={handleSaveAiConfig}
            targetLang={targetLang}
            voiceGender={voiceGender}
            ttsEnabled={ttsEnabled}
            halfDuplexGuard={halfDuplexGuard}
            onSelectVoice={(lang, gender) => {
              setTargetLang(lang);
              if (speakerRole === lang) {
                setSpeakerRole(lang === "sin_Sinh" ? "eng_Latn" : "sin_Sinh");
              }
              setVoiceGender(gender);
              showToast(`Active voice set to ${lang} (${gender})`);
            }}
            onTestVoice={handleTestVoice}
            onToggleTts={() => setTtsEnabled((v) => !v)}
            onToggleHalfDuplex={() => setHalfDuplexGuard((v) => !v)}
            health={health}
            onReturnToStudio={() => setActiveTab("studio")}
          />
        )}

        {activeTab === "memory" && (
          <MemoryView
            knowledgeDocs={knowledgeDocs}
            memories={memories}
            glossaries={glossaries}
            turnCount={turns.length}
            ingesting={ingesting}
            onFilesSelected={handleFilesSelected}
            onIngestPastedText={handleIngestPastedText}
            onDeleteKnowledge={handleDeleteKnowledge}
            onSaveMemory={handleSaveMemory}
            onDeleteMemory={handleDeleteMemory}
            onCreateGlossary={handleCreateGlossary}
            onClearAllData={handleClearAllData}
            onReturnToStudio={() => setActiveTab("studio")}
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
          <span>Voice</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-item ${activeTab === "models" ? "active" : ""}`}
          onClick={() => setActiveTab("models")}
        >
          <Sparkles size={18} />
          <span>AI APIs</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-item ${activeTab === "memory" ? "active" : ""}`}
          onClick={() => setActiveTab("memory")}
        >
          <Database size={18} />
          <span>Memory</span>
        </button>
      </nav>

      {showAccountModal && (
        <AccountModal
          user={authUser}
          autoLearnEnabled={autoLearnEnabled}
          onToggleAutoLearn={() => setAutoLearnEnabled((v) => !v)}
          sessionCount={savedSessions.length}
          docCount={knowledgeDocs.length}
          memoryCount={memories.length}
          onClose={() => setShowAccountModal(false)}
          onUpdateEmail={handleUpdateEmail}
          onChangePassword={handleChangePassword}
          onClearAllData={handleClearAllData}
          onLogout={handleLogout}
        />
      )}
    </div>
  );
}
