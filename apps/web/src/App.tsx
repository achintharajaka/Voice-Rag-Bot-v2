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
  type ChannelMode,
  type DialectHint,
  type DomainMode,
  type GlossaryRecord,
  type KnowledgeDocumentSummary,
  type LangCode,
  type LatencyMetrics,
  type MemoryRecord,
  type ServerControlEvent,
  type SubsystemHealth,
  type VoiceGender,
} from "@voice-rag/shared";
import { BrandIcon } from "./components/BrandIcon.js";
import { MemoryView } from "./components/MemoryView.js";
import { ModelsView } from "./components/ModelsView.js";
import { StudioView } from "./components/StudioView.js";
import { VoiceWebSocketClient, type SessionSettings } from "./lib/audio-client.js";
import type { AppTab, ConversationTurn } from "./lib/ui-types.js";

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

  const [activeTab, setActiveTab] = useState<AppTab>("studio");
  const [connected, setConnected] = useState(false);
  const [sessionId, setSessionId] = useState<string>(() => createUuid());

  const [speakerRole, setSpeakerRole] = useState<LangCode>("sin_Sinh");
  const [targetLang, setTargetLang] = useState<LangCode>("tam_Taml");
  const [channelMode, setChannelMode] = useState<ChannelMode>("dual");
  const [domain, setDomain] = useState<DomainMode>("medical");
  const [dialect, setDialect] = useState<DialectHint>("jaffna_ta");
  const [voiceGender, setVoiceGender] = useState<VoiceGender>("female");
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [halfDuplexGuard, setHalfDuplexGuard] = useState(false);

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
      activeAiConfig,
    ]
  );

  const showToast = useCallback((msg: string) => {
    setStatusToast(msg);
    window.setTimeout(() => setStatusToast(null), 2800);
  }, []);

  const handleServerEvent = useCallback((evt: ServerControlEvent) => {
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
        break;

      case "session_cleared":
        setTurns([]);
        setLastMetrics(null);
        break;

      case "error":
        setBannerError(`${evt.code}: ${evt.message}`);
        break;
    }
  }, []);

  useEffect(() => {
    const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${wsProtocol}//${window.location.host}/ws`;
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
        await client.connect(wsUrl, sessionConfig);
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
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handleServerEvent]);

  useEffect(() => {
    clientRef.current?.sendSessionConfig(sessionConfig);
  }, [sessionConfig]);

  useEffect(() => {
    clientRef.current?.setHalfDuplexGuard(halfDuplexGuard);
  }, [halfDuplexGuard]);

  const loadKnowledgeAndMemories = useCallback(async () => {
    try {
      const [kRes, mRes] = await Promise.all([
        fetch("/api/knowledge"),
        fetch("/api/memories"),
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
  }, []);

  const loadGlossaries = useCallback(async () => {
    try {
      const res = await fetch("/api/glossaries");
      if (!res.ok) return;
      const data = (await res.json()) as { items: GlossaryRecord[] };
      setGlossaries(data.items ?? []);
    } catch {
      // ignore offline
    }
  }, []);

  useEffect(() => {
    void loadKnowledgeAndMemories();
    void loadGlossaries();
  }, [loadKnowledgeAndMemories, loadGlossaries]);

  useEffect(() => {
    if (activeTab === "memory") {
      void loadKnowledgeAndMemories();
      void loadGlossaries();
    }
  }, [activeTab, loadKnowledgeAndMemories, loadGlossaries]);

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

  const handlePinTurnMemory = async (turn: ConversationTurn) => {
    try {
      const res = await fetch("/api/memories", {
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
      const res = await fetch("/api/ai/models", {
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
    const res = await fetch("/api/ai/config", {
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
        const res = await fetch("/api/knowledge/ingest", {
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
      const res = await fetch("/api/knowledge/ingest", {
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
    await fetch(`/api/knowledge/${sourceId}`, { method: "DELETE" });
    await loadKnowledgeAndMemories();
  };

  const handleSaveMemory = async (
    title: string,
    content: string,
    tagsCsv: string
  ): Promise<boolean> => {
    const res = await fetch("/api/memories", {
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
    await fetch(`/api/memories/${memoryId}`, { method: "DELETE" });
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
    const res = await fetch("/api/glossaries", {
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
              {PROVIDER_CATALOG[aiProvider].isLocal ? "Local" : "Cloud"} · {activeAiModel}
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
            onPurgeSession={() => {
              clientRef.current?.clearSession();
              setSessionId(createUuid());
            }}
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
    </div>
  );
}
