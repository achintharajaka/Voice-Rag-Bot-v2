import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BookOpen,
  Database,
  Languages,
  Mic,
  MicOff,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  ChannelMode,
  DialectHint,
  DomainMode,
  GlossaryMatchSummary,
  GlossaryRecord,
  LangCode,
  LatencyMetrics,
  ServerControlEvent,
  SubsystemHealth,
} from "@voice-rag/shared";
import { VoiceWebSocketClient, type SessionSettings } from "./lib/audio-client.js";

interface ConversationTurn {
  turnId: string;
  srcLang: LangCode;
  tgtLang: LangCode;
  sourceText: string;
  confidence: number;
  targetText: string;
  baselineDraft?: string;
  isFinal: boolean;
  fallbackUsed?: boolean;
  appliedGlossaries: GlossaryMatchSummary[];
  metrics?: LatencyMetrics;
  timestamp: number;
}

const SI_PRESETS = [
  "මට පපුවේ මහන්සිය තියෙනවා",
  "බෙහෙත් පෙති දවසට කී වරක් ගන්න ඕනෑද?",
  "ග්‍රාම නිලධාරී පදිංචි සහතිකය ගන්න ආවා",
  "මහේස්ත්‍රාත් අධිකරණයට දිවුරුම් ප්‍රකාශය ඉදිරිපත් කරන්න",
];

const TA_PRESETS = [
  "எனக்கு நெஞ்சு அடைப்பும் மூச்சு வாங்குதலும் இருக்கு",
  "குளிசை எப்ப சாப்பிட வேணும்?",
  "பிரதேச செயலகத்தில் பிறப்புச் சான்றிதழ் வேண்டும்",
  "நீதவான் நீதிமன்றத்தில் சத்தியக் கடதாசி தாக்கல் செய்ய வேண்டும்",
];

function createUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `sess-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function App() {
  const [activeTab, setActiveTab] = useState<"interpreter" | "glossaries">("interpreter");
  const [connected, setConnected] = useState(false);
  const [sessionId, setSessionId] = useState<string>(() => createUuid());
  const [speakerRole, setSpeakerRole] = useState<LangCode>("sin_Sinh");
  const [channelMode, setChannelMode] = useState<ChannelMode>("dual");
  const [domain, setDomain] = useState<DomainMode>("medical");
  const [dialect, setDialect] = useState<DialectHint>("jaffna_ta");
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [halfDuplexGuard, setHalfDuplexGuard] = useState(false);

  const [micActive, setMicActive] = useState(false);
  const [vadSpeaking, setVadSpeaking] = useState(false);
  const [vadRms, setVadRms] = useState(0);
  const [ttsPlaying, setTtsPlaying] = useState(false);

  const [siInput, setSiInput] = useState("");
  const [taInput, setTaInput] = useState("");
  const [turns, setTurns] = useState<ConversationTurn[]>([]);
  const [lastMetrics, setLastMetrics] = useState<LatencyMetrics | null>(null);
  const [health, setHealth] = useState<SubsystemHealth | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  // Glossaries tab state
  const [glossaries, setGlossaries] = useState<GlossaryRecord[]>([]);
  const [glossarySearch, setGlossarySearch] = useState("");
  const [newGlossary, setNewGlossary] = useState({
    id: "",
    domain: "medical" as DomainMode,
    dialect: "jaffna_ta" as DialectHint,
    sinhala_term: "",
    tamil_standard: "",
    tamil_dialect: "",
    english_alias: "",
    context_note: "",
  });

  const clientRef = useRef<VoiceWebSocketClient | null>(null);

  const sessionConfig: SessionSettings = useMemo(
    () => ({
      sessionId,
      speakerRole,
      channelMode,
      domain,
      dialect,
      ttsEnabled,
    }),
    [sessionId, speakerRole, channelMode, domain, dialect, ttsEnabled]
  );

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
                  appliedGlossaries:
                    evt.appliedGlossaries ?? t.appliedGlossaries,
                }
              : t
          )
        );
        break;

      case "latency_metrics":
        setLastMetrics(evt);
        setTurns((prev) =>
          prev.map((t) =>
            t.turnId === evt.turnId ? { ...t, metrics: evt } : t
          )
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
    const client = new VoiceWebSocketClient(
      handleServerEvent,
      setConnected,
      setTtsPlaying
    );
    clientRef.current = client;

    void client.connect(wsUrl, sessionConfig).catch((err) => {
      setBannerError(err instanceof Error ? err.message : String(err));
    });

    return () => {
      client.disconnect();
    };
    // Connect once on mount; config updates go via sendSessionConfig below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handleServerEvent]);

  useEffect(() => {
    clientRef.current?.sendSessionConfig(sessionConfig);
  }, [sessionConfig]);

  useEffect(() => {
    clientRef.current?.setHalfDuplexGuard(halfDuplexGuard);
  }, [halfDuplexGuard]);

  const loadGlossaries = useCallback(async () => {
    try {
      const res = await fetch("/api/glossaries");
      if (!res.ok) return;
      const data = (await res.json()) as { items: GlossaryRecord[] };
      setGlossaries(data.items ?? []);
    } catch {
      // ignore if backend starting
    }
  }, []);

  useEffect(() => {
    if (activeTab === "glossaries") {
      void loadGlossaries();
    }
  }, [activeTab, loadGlossaries]);

  const toggleSpeakerMic = async (role: LangCode) => {
    const client = clientRef.current;
    if (!client) return;
    setBannerError(null);

    if (micActive && speakerRole === role) {
      await client.stopMicrophone();
      setMicActive(false);
      return;
    }

    setSpeakerRole(role);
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

  const handleTextSend = (role: LangCode, text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setBannerError(null);
    setSpeakerRole(role);
    clientRef.current?.sendTextTurn(trimmed, role);
    if (role === "sin_Sinh") setSiInput("");
    else setTaInput("");
  };

  const handlePurgeSession = () => {
    clientRef.current?.clearSession();
    const nextId = createUuid();
    setSessionId(nextId);
    setTurns([]);
    setLastMetrics(null);
  };

  const handleCreateGlossary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGlossary.sinhala_term.trim() || !newGlossary.tamil_standard.trim()) return;
    const payload = {
      ...newGlossary,
      id: newGlossary.id.trim() || `custom_${Date.now()}`,
    };
    const res = await fetch("/api/glossaries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      setNewGlossary((prev) => ({
        ...prev,
        id: "",
        sinhala_term: "",
        tamil_standard: "",
        tamil_dialect: "",
        english_alias: "",
        context_note: "",
      }));
      await loadGlossaries();
    }
  };

  const filteredGlossaries = useMemo(() => {
    const q = glossarySearch.trim().toLowerCase();
    return glossaries.filter((g) => {
      if (!q) return true;
      return (
        g.sinhala_term.toLowerCase().includes(q) ||
        g.tamil_standard.toLowerCase().includes(q) ||
        g.tamil_dialect.toLowerCase().includes(q) ||
        g.english_alias.toLowerCase().includes(q) ||
        g.domain.includes(q) ||
        g.dialect.includes(q)
      );
    });
  }, [glossaries, glossarySearch]);

  const vuPercent = Math.min(100, Math.round(vadRms * 450));

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-title">
            <Languages size={20} color="#2dd4bf" />
            <span>Sinhala ↔ Tamil Voice RAG Translator</span>
            <span className={`pill ${connected ? "ok" : "err"}`}>
              {connected ? "WS Live" : "Disconnected"}
            </span>
            {ttsPlaying && <span className="pill warn">TTS Playing</span>}
          </div>
          <div className="brand-sub mono">
            Local-First Open-Source · MCP + OpenViking LanceDB · Session{" "}
            {sessionId.slice(0, 8)}…
          </div>
        </div>

        <div className="tabs">
          <button
            type="button"
            className={`tab-btn ${activeTab === "interpreter" ? "active" : ""}`}
            onClick={() => setActiveTab("interpreter")}
          >
            <Activity size={15} /> Live Interpreter
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "glossaries" ? "active" : ""}`}
            onClick={() => setActiveTab("glossaries")}
          >
            <BookOpen size={15} /> OpenViking Glossaries
          </button>
        </div>
      </header>

      {bannerError && (
        <div className="error-banner">
          <span>
            <ShieldAlert size={15} style={{ verticalAlign: "middle", marginRight: 6 }} />
            {bannerError}
          </span>
          <button
            type="button"
            className="btn"
            onClick={() => setBannerError(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {activeTab === "interpreter" ? (
        <>
          <section className="controls-bar">
            <div className="field">
              <label>Domain Context</label>
              <select
                value={domain}
                onChange={(e) => setDomain(e.target.value as DomainMode)}
              >
                <option value="medical">Medical (Hospital / OPD)</option>
                <option value="legal">Legal (Magistrate / Police)</option>
                <option value="civic">Civic (Divisional Secretariat / GN)</option>
                <option value="general">General Conversation</option>
              </select>
            </div>

            <div className="field">
              <label>Sri Lankan Dialect Hint</label>
              <select
                value={dialect}
                onChange={(e) => setDialect(e.target.value as DialectHint)}
              >
                <option value="jaffna_ta">Jaffna Tamil (யாழ்ப்பாணம்)</option>
                <option value="upcountry">Up-Country (மலையகம்)</option>
                <option value="standard">Standard Written/Spoken</option>
              </select>
            </div>

            <div className="field">
              <label>Channel Routing</label>
              <select
                value={channelMode}
                onChange={(e) => setChannelMode(e.target.value as ChannelMode)}
              >
                <option value="dual">Dual-Channel (Explicit Role · 0ms)</option>
                <option value="auto">Auto-Detect Single Mic</option>
              </select>
            </div>

            <div className="toggles-row">
              <button
                type="button"
                className="btn"
                onClick={() => setTtsEnabled((v) => !v)}
                title="Toggle synthesized TTS audio output"
              >
                {ttsEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
                {ttsEnabled ? "TTS On" : "TTS Muted"}
              </button>

              <button
                type="button"
                className="btn"
                onClick={() => setHalfDuplexGuard((v) => !v)}
                title="Mute microphone capture while TTS audio plays"
              >
                {halfDuplexGuard ? "Echo Guard: On" : "Full-Duplex"}
              </button>

              <button
                type="button"
                className="btn danger"
                onClick={handlePurgeSession}
                title="Purge viking://sessions/{id}/turns privacy record"
              >
                <Trash2 size={15} /> Purge Session
              </button>
            </div>
          </section>

          <section className="speakers-grid">
            {/* SINHALA SPEAKER PANEL */}
            <div
              className={`speaker-card si-card ${
                micActive && speakerRole === "sin_Sinh" ? "listening" : ""
              }`}
            >
              <div className="speaker-header">
                <div className="lang-tag">
                  <span className="lang-dot si" />
                  <span>Sinhala Speaker (සිංහල · sin_Sinh)</span>
                </div>
                <button
                  type="button"
                  className={`btn ${
                    micActive && speakerRole === "sin_Sinh" ? "si-active" : ""
                  }`}
                  onClick={() => void toggleSpeakerMic("sin_Sinh")}
                  disabled={!connected}
                >
                  {micActive && speakerRole === "sin_Sinh" ? (
                    <>
                      <Mic size={15} /> Listening… (Click to Stop)
                    </>
                  ) : (
                    <>
                      <MicOff size={15} /> Speak Sinhala
                    </>
                  )}
                </button>
              </div>

              <div className="vu-track">
                <div
                  className="vu-fill si"
                  style={{
                    width:
                      micActive && speakerRole === "sin_Sinh"
                        ? `${vadSpeaking ? Math.max(25, vuPercent) : vuPercent}%`
                        : "0%",
                  }}
                />
              </div>

              <form
                className="text-input-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleTextSend("sin_Sinh", siInput);
                }}
              >
                <input
                  value={siInput}
                  onChange={(e) => setSiInput(e.target.value)}
                  placeholder="Type Sinhala utterance to translate & synthesize…"
                />
                <button type="submit" className="btn" disabled={!connected}>
                  <Send size={14} /> Translate
                </button>
              </form>

              <div className="presets-row">
                {SI_PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className="preset-chip"
                    onClick={() => handleTextSend("sin_Sinh", p)}
                    disabled={!connected}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            {/* TAMIL SPEAKER PANEL */}
            <div
              className={`speaker-card ta-card ${
                micActive && speakerRole === "tam_Taml" ? "listening" : ""
              }`}
            >
              <div className="speaker-header">
                <div className="lang-tag">
                  <span className="lang-dot ta" />
                  <span>Tamil Speaker (தமிழ் · tam_Taml)</span>
                </div>
                <button
                  type="button"
                  className={`btn ${
                    micActive && speakerRole === "tam_Taml" ? "ta-active" : ""
                  }`}
                  onClick={() => void toggleSpeakerMic("tam_Taml")}
                  disabled={!connected}
                >
                  {micActive && speakerRole === "tam_Taml" ? (
                    <>
                      <Mic size={15} /> Listening… (Click to Stop)
                    </>
                  ) : (
                    <>
                      <MicOff size={15} /> Speak Tamil
                    </>
                  )}
                </button>
              </div>

              <div className="vu-track">
                <div
                  className="vu-fill ta"
                  style={{
                    width:
                      micActive && speakerRole === "tam_Taml"
                        ? `${vadSpeaking ? Math.max(25, vuPercent) : vuPercent}%`
                        : "0%",
                  }}
                />
              </div>

              <form
                className="text-input-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleTextSend("tam_Taml", taInput);
                }}
              >
                <input
                  value={taInput}
                  onChange={(e) => setTaInput(e.target.value)}
                  placeholder="Type Tamil utterance to translate & synthesize…"
                />
                <button type="submit" className="btn" disabled={!connected}>
                  <Send size={14} /> Translate
                </button>
              </form>

              <div className="presets-row">
                {TA_PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className="preset-chip"
                    onClick={() => handleTextSend("tam_Taml", p)}
                    disabled={!connected}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </section>

          <section className="main-columns">
            <div className="panel">
              <div className="panel-title">
                <span>Live Bidirectional Transcript & RAG Context</span>
                <span className="mono" style={{ fontSize: "0.76rem", color: "var(--muted)" }}>
                  {turns.length} turns in session
                </span>
              </div>

              <div className="turns-list">
                {turns.length === 0 ? (
                  <div style={{ color: "var(--muted)", fontSize: "0.88rem", padding: "24px 6px" }}>
                    Speak into either channel or click a Sri Lankan Medical/Legal/Civic phrase
                    above to test live MCP glossary injection, NLLB-200 baseline translation,
                    Qwen 2.5 refinement, and `sherpa-onnx` streaming TTS.
                  </div>
                ) : (
                  turns.map((t) => (
                    <article key={t.turnId} className="turn-card">
                      <div className="turn-meta">
                        <span>
                          <strong>
                            {t.srcLang === "sin_Sinh" ? "සිංහල → தமிழ்" : "தமிழ் → සිංහල"}
                          </strong>{" "}
                          · ASR conf {(t.confidence * 100).toFixed(0)}%
                        </span>
                        <span className="mono">
                          {t.metrics ? (
                            <span
                              className={`pill ${
                                t.metrics.ttfaMs <= 2500 ? "ok" : "warn"
                              }`}
                            >
                              TTFA {t.metrics.ttfaMs}ms
                              {t.metrics.fallbackMode !== "none"
                                ? ` (${t.metrics.fallbackMode})`
                                : ""}
                            </span>
                          ) : (
                            "Streaming…"
                          )}
                        </span>
                      </div>

                      <div className="turn-source">{t.sourceText}</div>
                      <div className="turn-target">
                        {t.targetText || "Refining translation…"}
                      </div>

                      {t.baselineDraft && t.baselineDraft !== t.targetText && (
                        <div className="turn-baseline">
                          NLLB-200 baseline: {t.baselineDraft}
                        </div>
                      )}

                      {t.appliedGlossaries.length > 0 && (
                        <div className="glossary-chips">
                          {t.appliedGlossaries.map((g) => (
                            <span
                              key={g.id}
                              className="glossary-chip"
                              title={`${g.uri} (${g.match_type})`}
                            >
                              {g.source_term} ⇒ {g.target_term}
                            </span>
                          ))}
                        </div>
                      )}
                    </article>
                  ))
                )}
              </div>
            </div>

            <aside className="panel">
              <div className="panel-title">
                <span>Local Runtime Health & Latency Budget</span>
              </div>

              <div className="health-grid">
                <div className="health-item">
                  <span>Silero VAD</span>
                  <span className={`pill ${health?.vad ? "ok" : "warn"}`}>
                    {health?.vad ? "ONNX" : "RMS Gate"}
                  </span>
                </div>
                <div className="health-item">
                  <span>MCP OpenViking</span>
                  <span className={`pill ${health?.mcp ? "ok" : "err"}`}>
                    {health?.mcp ? "Connected" : "Offline"}
                  </span>
                </div>
                <div className="health-item">
                  <span>NLLB-200 (600M)</span>
                  <span className={`pill ${health?.nllb ? "ok" : "warn"}`}>
                    {health?.nllb ? "ONNX Ready" : "Loading/Off"}
                  </span>
                </div>
                <div className="health-item">
                  <span>LLM Refiner</span>
                  <span
                    className={`pill ${
                      health?.llm === "ollama" || health?.llm === "llama_cpp"
                        ? "ok"
                        : "warn"
                    }`}
                  >
                    {health?.llm ?? "Checking"}
                  </span>
                </div>
                <div className="health-item">
                  <span>Whisper SI (:8081)</span>
                  <span
                    className={`pill ${
                      health?.whisperSi === "ready" ? "ok" : "warn"
                    }`}
                  >
                    {health?.whisperSi ?? "Checking"}
                  </span>
                </div>
                <div className="health-item">
                  <span>Whisper TA (:8082)</span>
                  <span
                    className={`pill ${
                      health?.whisperTa === "ready" ? "ok" : "warn"
                    }`}
                  >
                    {health?.whisperTa ?? "Checking"}
                  </span>
                </div>
                <div className="health-item">
                  <span>TTS Sinhala</span>
                  <span className={`pill ${health?.ttsSi ? "ok" : "warn"}`}>
                    {health?.ttsSi ? "Piper ONNX" : "Not Loaded"}
                  </span>
                </div>
                <div className="health-item">
                  <span>TTS Tamil</span>
                  <span className={`pill ${health?.ttsTa ? "ok" : "warn"}`}>
                    {health?.ttsTa ? "MMS ONNX" : "Not Loaded"}
                  </span>
                </div>
              </div>

              <div className="panel-title" style={{ marginTop: 6 }}>
                <span>Latest Turn Latency Breakdown</span>
                <span className="mono" style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                  Target &lt; 2500ms
                </span>
              </div>

              <div className="latency-table">
                <div className="latency-cell">
                  <span>VAD Endpoint</span>
                  <span>{lastMetrics?.vadEndpointMs ?? 0}ms</span>
                </div>
                <div className="latency-cell">
                  <span>Whisper ASR</span>
                  <span>{lastMetrics?.asrMs ?? 0}ms</span>
                </div>
                <div className="latency-cell">
                  <span>MCP OpenViking</span>
                  <span>{lastMetrics?.mcpMs ?? 0}ms</span>
                </div>
                <div className="latency-cell">
                  <span>NLLB-200 Draft</span>
                  <span>{lastMetrics?.nllbMs ?? 0}ms</span>
                </div>
                <div className="latency-cell">
                  <span>LLM 1st Token</span>
                  <span>{lastMetrics?.llmFirstTokenMs ?? 0}ms</span>
                </div>
                <div className="latency-cell">
                  <span>TTS 1st Chunk</span>
                  <span>{lastMetrics?.ttsFirstChunkMs ?? 0}ms</span>
                </div>
              </div>
            </aside>
          </section>
        </>
      ) : (
        <section className="panel">
          <div className="panel-title">
            <span>
              <Database size={16} style={{ verticalAlign: "middle", marginRight: 8 }} />
              OpenViking Glossary Store (`viking://resources/glossaries/...`)
            </span>
            <input
              value={glossarySearch}
              onChange={(e) => setGlossarySearch(e.target.value)}
              placeholder="Search Sinhala, Tamil, dialect, or English alias…"
              style={{
                background: "var(--surface-elevated)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                padding: "6px 10px",
                minWidth: 280,
              }}
            />
          </div>

          <form
            className="controls-bar"
            style={{ padding: 12 }}
            onSubmit={handleCreateGlossary}
          >
            <div className="field">
              <label>Domain</label>
              <select
                value={newGlossary.domain}
                onChange={(e) =>
                  setNewGlossary((p) => ({
                    ...p,
                    domain: e.target.value as DomainMode,
                  }))
                }
              >
                <option value="medical">medical</option>
                <option value="legal">legal</option>
                <option value="civic">civic</option>
                <option value="general">general</option>
              </select>
            </div>
            <div className="field">
              <label>Dialect</label>
              <select
                value={newGlossary.dialect}
                onChange={(e) =>
                  setNewGlossary((p) => ({
                    ...p,
                    dialect: e.target.value as DialectHint,
                  }))
                }
              >
                <option value="standard">standard</option>
                <option value="jaffna_ta">jaffna_ta</option>
                <option value="upcountry">upcountry</option>
              </select>
            </div>
            <div className="field">
              <label>Sinhala Term</label>
              <input
                required
                value={newGlossary.sinhala_term}
                onChange={(e) =>
                  setNewGlossary((p) => ({ ...p, sinhala_term: e.target.value }))
                }
                placeholder="e.g. රුධිර පරීක්ෂාව"
              />
            </div>
            <div className="field">
              <label>Tamil Standard</label>
              <input
                required
                value={newGlossary.tamil_standard}
                onChange={(e) =>
                  setNewGlossary((p) => ({ ...p, tamil_standard: e.target.value }))
                }
                placeholder="e.g. இரத்தப் பரிசோதனை"
              />
            </div>
            <div className="field">
              <label>Tamil Dialect Variant</label>
              <input
                value={newGlossary.tamil_dialect}
                onChange={(e) =>
                  setNewGlossary((p) => ({ ...p, tamil_dialect: e.target.value }))
                }
                placeholder="Optional regional phrasing"
              />
            </div>
            <div className="field">
              <label>English Alias</label>
              <input
                value={newGlossary.english_alias}
                onChange={(e) =>
                  setNewGlossary((p) => ({ ...p, english_alias: e.target.value }))
                }
                placeholder="e.g. blood test"
              />
            </div>
            <button type="submit" className="btn si-active">
              <Plus size={15} /> Add to LanceDB
            </button>
          </form>

          <div style={{ overflowX: "auto" }}>
            <table className="glossary-table">
              <thead>
                <tr>
                  <th>Domain / Dialect</th>
                  <th>Sinhala (`sin_Sinh`)</th>
                  <th>Tamil Standard (`tam_Taml`)</th>
                  <th>Dialect Variant</th>
                  <th>English Alias & Note</th>
                </tr>
              </thead>
              <tbody>
                {filteredGlossaries.map((g) => (
                  <tr key={g.id}>
                    <td className="mono">
                      <div>{g.domain}</div>
                      <div style={{ color: "var(--muted)", fontSize: "0.75rem" }}>
                        {g.dialect}
                      </div>
                    </td>
                    <td>{g.sinhala_term}</td>
                    <td>{g.tamil_standard}</td>
                    <td>{g.tamil_dialect || "—"}</td>
                    <td>
                      <div>{g.english_alias}</div>
                      <div style={{ color: "var(--muted)", fontSize: "0.75rem" }}>
                        {g.context_note}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
