import { useState } from "react";
import {
  ArrowLeftRight,
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  Download,
  History,
  Mic,
  MicOff,
  Plus,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  PROVIDER_CATALOG,
  type AiProviderId,
  type ChannelMode,
  type ConversationSessionSummary,
  type DialectHint,
  type DomainMode,
  type LangCode,
  type LatencyMetrics,
  type SubsystemHealth,
  type VoiceGender,
} from "@voice-rag/shared";
import { AudioVisualizer } from "./AudioVisualizer.js";
import {
  getLangNative,
  getLangShort,
  LANG_OPTIONS,
  PRESETS_BY_LANG,
  VOICE_PERSONA_LABELS,
  type ConversationTurn,
} from "../lib/ui-types.js";

interface StudioViewProps {
  connected: boolean;
  theme: "dark" | "light";
  speakerRole: LangCode;
  targetLang: LangCode;
  onChangeSpeakerRole: (lang: LangCode) => void;
  onChangeTargetLang: (lang: LangCode) => void;
  onSwapLanguages: () => void;
  aiProvider: AiProviderId;
  activeAiModel: string;
  onQuickSwitchProvider: (provider: AiProviderId) => void;
  onOpenModels: () => void;
  voiceGender: VoiceGender;
  onChangeVoiceGender: (gender: VoiceGender) => void;
  domain: DomainMode;
  onChangeDomain: (domain: DomainMode) => void;
  dialect: DialectHint;
  onChangeDialect: (dialect: DialectHint) => void;
  channelMode: ChannelMode;
  onChangeChannelMode: (mode: ChannelMode) => void;
  ttsEnabled: boolean;
  onToggleTts: () => void;
  halfDuplexGuard: boolean;
  onToggleHalfDuplex: () => void;
  autoLearnEnabled: boolean;
  onToggleAutoLearn: () => void;
  onPurgeSession: () => void;
  sessionId: string;
  savedSessions: ConversationSessionSummary[];
  onSelectSession: (sessionId: string) => void;
  onNewSession: () => void;
  micActive: boolean;
  vadSpeaking: boolean;
  vadRms: number;
  ttsPlaying: boolean;
  getAnalysers: () => {
    micAnalyser: AnalyserNode | null;
    ttsAnalyser: AnalyserNode | null;
  };
  onToggleSpeakerMic: (src: LangCode, tgt: LangCode) => Promise<void>;
  onSendTextTurn: (src: LangCode, tgt: LangCode, text: string) => void;
  onSpeakText: (text: string, lang: LangCode) => void;
  turns: ConversationTurn[];
  onPinTurnMemory: (turn: ConversationTurn) => Promise<void>;
  onExportTranscript: () => void;
  health: SubsystemHealth | null;
  lastMetrics: LatencyMetrics | null;
}

export function StudioView({
  connected,
  theme,
  speakerRole,
  targetLang,
  onChangeSpeakerRole,
  onChangeTargetLang,
  onSwapLanguages,
  aiProvider,
  activeAiModel,
  onQuickSwitchProvider,
  onOpenModels,
  voiceGender,
  onChangeVoiceGender,
  domain,
  onChangeDomain,
  dialect,
  onChangeDialect,
  channelMode,
  onChangeChannelMode,
  ttsEnabled,
  onToggleTts,
  halfDuplexGuard,
  onToggleHalfDuplex,
  autoLearnEnabled,
  onToggleAutoLearn,
  onPurgeSession,
  sessionId,
  savedSessions,
  onSelectSession,
  onNewSession,
  micActive,
  vadSpeaking,
  vadRms,
  ttsPlaying,
  getAnalysers,
  onToggleSpeakerMic,
  onSendTextTurn,
  onSpeakText,
  turns,
  onPinTurnMemory,
  onExportTranscript,
  health,
  lastMetrics,
}: StudioViewProps) {
  const [composeDirection, setComposeDirection] = useState<"forward" | "reply">("forward");
  const [draftText, setDraftText] = useState("");
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [activeReplayId, setActiveReplayId] = useState<string | null>(null);

  const handleReplay = (id: string, text: string, lang: LangCode) => {
    setActiveReplayId(id);
    onSpeakText(text, lang);
  };

  const composeSrc = composeDirection === "forward" ? speakerRole : targetLang;
  const composeTgt = composeDirection === "forward" ? targetLang : speakerRole;

  const handleSubmitDraft = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftText.trim();
    if (!trimmed) return;
    onSendTextTurn(composeSrc, composeTgt, trimmed);
    setDraftText("");
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Clean Page Header on Desktop */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Voice RAG Studio</h1>
          <p className="page-subtitle">
            Real-time Sinhala · Tamil · English voice translation grounded in your documents &
            memory.
          </p>
        </div>
        <div className="chips-row">
          <button type="button" className="m3-btn" onClick={onOpenModels}>
            <Settings2 size={15} />
            {PROVIDER_CATALOG[aiProvider].label} · {activeAiModel}
          </button>
          <button
            type="button"
            className="m3-btn"
            onClick={() => setShowMoreOptions((v) => !v)}
          >
            {showMoreOptions ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            Context & Metrics
          </button>
        </div>
      </div>

      <div className="studio-grid">
        {/* Left Column: Language Pills + Quick Engine/Voice + Hero Visualizer (Matches Mobile Wireframe) */}
        <div className="studio-left-col">
          <section className="m3-card">
            {/* Source / Target Language Selector */}
            <div className="lang-row">
              <div className="m3-segmented" role="group" aria-label="Source language">
                {LANG_OPTIONS.map((l) => (
                  <button
                    key={l.code}
                    type="button"
                    className={`m3-seg-btn ${speakerRole === l.code ? "active" : ""}`}
                    onClick={() => onChangeSpeakerRole(l.code)}
                  >
                    {l.native}
                  </button>
                ))}
              </div>

              <div className="chips-row">
                <button
                  type="button"
                  className="m3-btn m3-icon-btn"
                  onClick={onSwapLanguages}
                  title="Swap source and target languages"
                  aria-label="Swap languages"
                >
                  <ArrowLeftRight size={15} />
                </button>
                <select
                  className="m3-select"
                  aria-label="Target language"
                  style={{ width: "auto", minWidth: 112, borderRadius: 9999, padding: "6px 12px" }}
                  value={targetLang}
                  onChange={(e) => onChangeTargetLang(e.target.value as LangCode)}
                >
                  {LANG_OPTIONS.map((l) => (
                    <option key={l.code} value={l.code}>
                      → {l.native}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Wireframe 2-column AI Engine + Voice Model Selectors */}
            <div className="two-col-fields">
              <div className="m3-field">
                <label>AI Engine</label>
                <select
                  className="m3-select"
                  value={aiProvider}
                  onChange={(e) => onQuickSwitchProvider(e.target.value as AiProviderId)}
                >
                  {(Object.keys(PROVIDER_CATALOG) as AiProviderId[]).map((id) => (
                    <option key={id} value={id}>
                      {PROVIDER_CATALOG[id].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="m3-field">
                <label>Voice Model</label>
                <select
                  className="m3-select"
                  value={voiceGender}
                  onChange={(e) => onChangeVoiceGender(e.target.value as VoiceGender)}
                >
                  <option value="female">{VOICE_PERSONA_LABELS[targetLang].female}</option>
                  <option value="male">{VOICE_PERSONA_LABELS[targetLang].male}</option>
                </select>
              </div>
            </div>

            {/* Domain, Dialect, Auto-Detect & Voice Toggles */}
            <div className="three-col-fields">
              <div className="m3-field">
                <label>Domain</label>
                <select
                  className="m3-select"
                  value={domain}
                  onChange={(e) => onChangeDomain(e.target.value as DomainMode)}
                >
                  <option value="medical">Medical (OPD)</option>
                  <option value="legal">Legal (Court)</option>
                  <option value="civic">Civic (GN)</option>
                  <option value="general">General</option>
                </select>
              </div>

              <div className="m3-field">
                <label>Dialect</label>
                <select
                  className="m3-select"
                  value={dialect}
                  onChange={(e) => onChangeDialect(e.target.value as DialectHint)}
                >
                  <option value="jaffna_ta">Jaffna Tamil</option>
                  <option value="upcountry">Up-Country</option>
                  <option value="standard">Standard</option>
                </select>
              </div>

              <div className="m3-field">
                <label>Routing</label>
                <select
                  className="m3-select"
                  value={channelMode}
                  onChange={(e) => onChangeChannelMode(e.target.value as ChannelMode)}
                >
                  <option value="dual">Dual Manual</option>
                  <option value="auto">Auto (SI/TA/EN)</option>
                </select>
              </div>
            </div>

            <div className="chips-row">
              <button type="button" className="m3-btn" onClick={onToggleTts}>
                {ttsEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
                {ttsEnabled ? "TTS Active" : "TTS Muted"}
              </button>
              <button type="button" className="m3-btn" onClick={onToggleHalfDuplex}>
                {halfDuplexGuard ? "Echo Guard On" : "Full-Duplex"}
              </button>
              <button
                type="button"
                className={`m3-btn ${autoLearnEnabled ? "tonal" : ""}`}
                onClick={onToggleAutoLearn}
                title="Automatically save insights and refined pairs from conversations into OpenViking"
              >
                <Sparkles size={14} /> {autoLearnEnabled ? "Auto-Update On" : "Auto-Update Off"}
              </button>
              <button
                type="button"
                className="m3-btn danger"
                onClick={onPurgeSession}
                title="Clear current session turns"
              >
                <Trash2 size={14} /> Clear
              </button>
            </div>
          </section>

          {/* Hero Reactive Visualizer + Wireframe Full-Width Speak CTA */}
          <AudioVisualizer
            getAnalysers={getAnalysers}
            micActive={micActive}
            vadSpeaking={vadSpeaking}
            ttsPlaying={ttsPlaying}
            activeLang={speakerRole}
            theme={theme}
            fallbackRms={vadRms}
            footer={
              <>
                <button
                  type="button"
                  className={`m3-btn ${micActive ? "recording" : "filled"}`}
                  style={{ flex: "1 1 180px", minHeight: 44 }}
                  onClick={() => void onToggleSpeakerMic(speakerRole, targetLang)}
                  disabled={!connected}
                >
                  {micActive ? <MicOff size={16} /> : <Mic size={16} />}
                  {micActive
                    ? "Stop Listening"
                    : `Tap to Speak (${getLangShort(speakerRole)} → ${getLangShort(targetLang)})`}
                </button>
                <button
                  type="button"
                  className="m3-btn tonal"
                  style={{ minHeight: 44 }}
                  onClick={() => void onToggleSpeakerMic(targetLang, speakerRole)}
                  disabled={!connected}
                  title={`Speak reply in ${getLangNative(targetLang)}`}
                >
                  <Mic size={15} /> Reply ({getLangShort(targetLang)})
                </button>
              </>
            }
          />

          {/* Expandable Runtime Subsystem & Latency Card */}
          {showMoreOptions && (
            <section className="m3-tonal-card">
              <div className="card-header-row">
                <strong style={{ fontSize: "0.86rem" }}>Runtime Subsystems & Latency</strong>
                <span className="m3-badge primary mono">
                  TTFA {lastMetrics?.ttfaMs ?? 0}ms
                </span>
              </div>
              <div className="health-pills-row">
                <span className={`m3-badge ${health?.mcp ? "ok" : "err"}`}>
                  MCP {health?.mcp ? "Ready" : "Off"}
                </span>
                <span className={`m3-badge ${health?.vad ? "ok" : "warn"}`}>
                  VAD {health?.vad ? "ONNX" : "RMS"}
                </span>
                <span className={`m3-badge ${health?.nllb ? "ok" : "warn"}`}>
                  NLLB {health?.nllb ? "ONNX" : "Init"}
                </span>
                <span className="m3-badge ok">
                  Whisper {health?.whisperSi === "ready" ? "Ready" : "Fallback"}
                </span>
                <span className="m3-badge">
                  ASR {lastMetrics?.asrMs ?? 0}ms · LLM {lastMetrics?.llmFirstTokenMs ?? 0}ms · TTS{" "}
                  {lastMetrics?.ttsFirstChunkMs ?? 0}ms
                </span>
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Session Transcript + Text Composer + Presets */}
        <div className="studio-right-col">
          <section className="m3-card">
            <div className="card-header-row">
              <div>
                <h2 className="section-heading">Session Transcript</h2>
                <p className="section-caption">
                  {turns.length} turn(s) · Saved locally &amp; self-updating OpenViking RAG
                </p>
              </div>
              <div className="chips-row">
                {savedSessions.length > 0 && (
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <History size={14} color="var(--md-on-surface-variant)" />
                    <select
                      className="m3-select"
                      aria-label="Saved local conversations"
                      style={{ width: "auto", maxWidth: 190, borderRadius: 9999, padding: "5px 10px", fontSize: "0.78rem" }}
                      value={
                        savedSessions.some((s) => s.sessionId === sessionId)
                          ? sessionId
                          : ""
                      }
                      onChange={(e) => {
                        if (e.target.value) onSelectSession(e.target.value);
                      }}
                    >
                      <option value="">Current / New Session</option>
                      {savedSessions.map((s) => (
                        <option key={s.sessionId} value={s.sessionId}>
                          {s.title} ({s.turnCount})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <button
                  type="button"
                  className="m3-btn"
                  style={{ minHeight: 34, padding: "0 12px", fontSize: "0.78rem" }}
                  onClick={onNewSession}
                >
                  <Plus size={14} /> New Chat
                </button>
                {turns.length > 0 && (
                  <button type="button" className="m3-btn" onClick={onExportTranscript}>
                    <Download size={14} /> Export JSON
                  </button>
                )}
              </div>
            </div>

            {/* Text Utterance Composer */}
            <form
              onSubmit={handleSubmitDraft}
              style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}
            >
              <button
                type="button"
                className="m3-btn tonal"
                style={{ minHeight: 38, padding: "0 12px" }}
                onClick={() =>
                  setComposeDirection((d) => (d === "forward" ? "reply" : "forward"))
                }
                title="Switch text input speaker direction"
              >
                {getLangShort(composeSrc)} → {getLangShort(composeTgt)}
              </button>
              <input
                className="m3-input"
                style={{ flex: "1 1 200px" }}
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                placeholder={`Type in ${getLangNative(composeSrc)} to translate to ${getLangNative(composeTgt)}…`}
              />
              <button type="submit" className="m3-btn filled" disabled={!connected}>
                <Send size={15} /> Send
              </button>
            </form>

            {/* Quick Phrase Presets */}
            <div className="presets-row">
              {PRESETS_BY_LANG[composeSrc].map((p) => (
                <button
                  key={p}
                  type="button"
                  className="preset-chip"
                  onClick={() => onSendTextTurn(composeSrc, composeTgt, p)}
                  disabled={!connected}
                >
                  {p}
                </button>
              ))}
            </div>

            {/* Conversation Feed */}
            <div className="turns-list">
              {turns.length === 0 ? (
                <div className="m3-tonal-card" style={{ color: "var(--md-on-surface-variant)" }}>
                  <div style={{ fontWeight: 600, color: "var(--md-on-surface)" }}>
                    Ready for Sinhala, Tamil, and English Voice RAG
                  </div>
                  <div style={{ fontSize: "0.84rem" }}>
                    Press <strong>Tap to Speak</strong>, type a message above, or tap any sample
                    phrase. Translations automatically incorporate your PDFs, Excel sheets,
                    CSVs, schemas, SQLite databases, and saved memories.
                  </div>
                </div>
              ) : (
                turns.map((t) => (
                  <article key={t.turnId} className="turn-pair">
                    <div className="turn-bubble-user">
                      <div className="turn-bubble-label">
                        <span>User · {getLangNative(t.srcLang)}</span>
                        <div className="chips-row">
                          <span className="mono">{(t.confidence * 100).toFixed(0)}% conf</span>
                          <button
                            type="button"
                            className={`m3-btn ${
                              ttsPlaying && activeReplayId === `${t.turnId}:q` ? "tonal" : ""
                            }`}
                            style={{ minHeight: 26, padding: "0 9px", fontSize: "0.73rem" }}
                            disabled={!connected || !t.sourceText.trim()}
                            onClick={() =>
                              handleReplay(`${t.turnId}:q`, t.sourceText, t.srcLang)
                            }
                            title={`Speak question (${getLangNative(t.srcLang)})`}
                            aria-label={`Speak question in ${getLangNative(t.srcLang)}`}
                          >
                            <Volume2 size={12} /> Speak
                          </button>
                        </div>
                      </div>
                      <div className="turn-source">{t.sourceText}</div>
                    </div>

                    <div className="turn-bubble-ai">
                      <div className="turn-bubble-label ai">
                        <span>
                          AI · {getLangNative(t.tgtLang)} ({VOICE_PERSONA_LABELS[t.tgtLang][voiceGender].split(" · ")[1]?.split(" ")[0] ?? voiceGender})
                        </span>
                        <div className="chips-row">
                          {t.metrics ? (
                            <span
                              className={`m3-badge ${
                                t.metrics.ttfaMs <= 2500 ? "ok" : "warn"
                              } mono`}
                            >
                              {t.metrics.providerUsed ?? "local"} · {t.metrics.ttfaMs}ms
                            </span>
                          ) : (
                            <span className="m3-badge primary">Streaming…</span>
                          )}
                          <button
                            type="button"
                            className={`m3-btn ${
                              ttsPlaying && activeReplayId === `${t.turnId}:a` ? "tonal" : ""
                            }`}
                            style={{ minHeight: 26, padding: "0 9px", fontSize: "0.73rem" }}
                            disabled={!connected || !t.targetText.trim()}
                            onClick={() =>
                              handleReplay(`${t.turnId}:a`, t.targetText, t.tgtLang)
                            }
                            title={`Speak reply (${getLangNative(t.tgtLang)})`}
                            aria-label={`Speak reply in ${getLangNative(t.tgtLang)}`}
                          >
                            <Volume2 size={12} /> Speak
                          </button>
                          <button
                            type="button"
                            className="m3-btn"
                            style={{ minHeight: 26, padding: "0 9px", fontSize: "0.73rem" }}
                            onClick={() => void onPinTurnMemory(t)}
                            title="Save turn to persistent user memory"
                          >
                            <BookmarkPlus size={12} /> Save Memory
                          </button>
                        </div>
                      </div>

                      <div className="turn-target">
                        {t.targetText || "Refining translation…"}
                      </div>

                      {t.baselineDraft && t.baselineDraft !== t.targetText && (
                        <div className="turn-baseline">NLLB-200 draft: {t.baselineDraft}</div>
                      )}

                      {(t.appliedGlossaries.length > 0 ||
                        t.appliedKnowledge.length > 0 ||
                        t.appliedMemories.length > 0) && (
                        <div className="chips-row">
                          {t.appliedGlossaries.map((g) => (
                            <span key={g.id} className="m3-badge primary">
                              Glossary: {g.source_term} ⇒ {g.target_term}
                            </span>
                          ))}
                          {t.appliedKnowledge.map((k) => (
                            <span key={k.chunk_id} className="m3-badge warn">
                              Doc: {k.source_name}
                            </span>
                          ))}
                          {t.appliedMemories.map((m) => (
                            <span key={m.memory_id} className="m3-badge ok">
                              Memory: {m.title}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
