import { useState } from "react";
import {
  ArrowLeftRight,
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  Download,
  History,
  MessageCircle,
  Mic,
  MicOff,
  Plus,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  MEMORY_ENGINE_CATALOG,
  PROVIDER_CATALOG,
  type AiProviderId,
  type ChannelMode,
  type ConversationSessionSummary,
  type DialectHint,
  type DomainMode,
  type InteractionMode,
  type LangCode,
  type LatencyMetrics,
  type MemoryEngineId,
  type ReplyLanguageMode,
  type SubsystemHealth,
  type VoiceGender,
} from "@voice-rag/shared";
import { AudioVisualizer } from "./AudioVisualizer.js";
import {
  AnimatedCheckbox,
  ClearableInput,
  ExpandablePanel,
  InteractiveTilt,
  PullToRefreshContainer,
  RollingNumber,
  SkeletonLines,
  TextSwap,
} from "./MotionPrimitives.js";
import {
  CONVERSATION_PRESETS_BY_LANG,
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
  interactionMode: InteractionMode;
  onChangeInteractionMode: (mode: InteractionMode) => void;
  replyLangMode: ReplyLanguageMode;
  onChangeReplyLangMode: (mode: ReplyLanguageMode) => void;
  speakerRole: LangCode;
  targetLang: LangCode;
  onChangeSpeakerRole: (lang: LangCode) => void;
  onChangeTargetLang: (lang: LangCode) => void;
  onSwapLanguages: () => void;
  aiProvider: AiProviderId;
  activeAiModel: string;
  memoryEngine: MemoryEngineId;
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
  loadingSessions: boolean;
  onSelectSession: (sessionId: string) => void;
  onRefreshSessions: () => Promise<void>;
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
  onInterruptAi: () => void;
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
  interactionMode,
  onChangeInteractionMode,
  replyLangMode,
  onChangeReplyLangMode,
  speakerRole,
  targetLang,
  onChangeSpeakerRole,
  onChangeTargetLang,
  onSwapLanguages,
  aiProvider,
  activeAiModel,
  memoryEngine,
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
  loadingSessions,
  onSelectSession,
  onRefreshSessions,
  onNewSession,
  micActive,
  vadSpeaking,
  vadRms,
  ttsPlaying,
  getAnalysers,
  onToggleSpeakerMic,
  onInterruptAi,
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
  const [savedTurnIds, setSavedTurnIds] = useState<Record<string, boolean>>({});

  const isConversation = interactionMode === "conversation";
  const resolvedReplyLang = isConversation
    ? replyLangMode === "auto"
      ? speakerRole
      : replyLangMode
    : targetLang;

  const composeSrc =
    isConversation || composeDirection === "forward" ? speakerRole : targetLang;
  const composeTgt = isConversation
    ? resolvedReplyLang
    : composeDirection === "forward"
      ? targetLang
      : speakerRole;
  const targetPersona = VOICE_PERSONA_LABELS[resolvedReplyLang][voiceGender];
  const activeEnginePreset = MEMORY_ENGINE_CATALOG[memoryEngine];

  const handleReplay = (id: string, text: string, lang: LangCode) => {
    setActiveReplayId(id);
    onSpeakText(text, lang);
  };

  const handleSubmitDraft = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftText.trim();
    if (!trimmed) return;
    onSendTextTurn(composeSrc, composeTgt, trimmed);
    setDraftText("");
  };

  const handleBookmarkTurn = async (turn: ConversationTurn) => {
    await onPinTurnMemory(turn);
    setSavedTurnIds((prev) => ({ ...prev, [turn.turnId]: true }));
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Voice RAG Bot</h1>
          <p className="page-subtitle">
            {isConversation
              ? "Two-way spoken AI conversation in Sinhala, Tamil, and English with instant interrupt and RAG memory."
              : "Instant Sinhala, Tamil, and English voice translation grounded in your local knowledge and memory."}
          </p>
        </div>

        <div className="chips-row">
          {/* Transition 08: Avatar Group Hover */}
          <div
            className="avatar-group"
            title={`Active voices: ${getLangShort(speakerRole)} and ${targetPersona.person}`}
          >
            <span className="avatar-group-chip">{getLangShort(speakerRole)}</span>
            <span className="avatar-group-chip">{targetPersona.person.slice(0, 1)}</span>
          </div>

          <button type="button" className="m3-btn" onClick={onOpenModels}>
            <SlidersHorizontal size={15} />
            {PROVIDER_CATALOG[aiProvider].label} ({activeAiModel})
          </button>

          <button
            type="button"
            className="m3-btn"
            onClick={() => setShowMoreOptions((v) => !v)}
          >
            <span key={String(showMoreOptions)} className="icon-swap">
              {showMoreOptions ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </span>
            Session Details
          </button>
        </div>
      </div>

      <div className="studio-grid">
        {/* Left Region: Mode Switcher, Language Controls & Visualizer */}
        <div className="studio-left-col">
          <section className="m3-card">
            <div className="card-header-row" style={{ gap: 10 }}>
              <div className="m3-segmented" role="group" aria-label="Interaction mode">
                <button
                  type="button"
                  className={`m3-seg-btn ${isConversation ? "active" : ""}`}
                  onClick={() => onChangeInteractionMode("conversation")}
                >
                  <MessageCircle size={14} style={{ verticalAlign: "middle", marginRight: 5 }} />
                  Conversation
                </button>
                <button
                  type="button"
                  className={`m3-seg-btn ${!isConversation ? "active" : ""}`}
                  onClick={() => onChangeInteractionMode("translate")}
                >
                  <ArrowLeftRight size={14} style={{ verticalAlign: "middle", marginRight: 5 }} />
                  Translator
                </button>
              </div>
              <span className="m3-badge primary">{activeEnginePreset.label}</span>
            </div>

            {isConversation ? (
              <div className="lang-row">
                <div className="m3-segmented" role="group" aria-label="Your spoken language">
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
                  <select
                    className="m3-select"
                    aria-label="AI reply language"
                    style={{ width: "auto", minWidth: 152, borderRadius: 9999, padding: "6px 12px" }}
                    value={replyLangMode}
                    onChange={(e) => onChangeReplyLangMode(e.target.value as ReplyLanguageMode)}
                  >
                    <option value="auto">AI Replies: Same ({getLangNative(speakerRole)})</option>
                    {LANG_OPTIONS.map((l) => (
                      <option key={l.code} value={l.code}>
                        AI Replies: {l.native}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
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
                        To {l.native}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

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
                  <option value="female">{VOICE_PERSONA_LABELS[resolvedReplyLang].female.full}</option>
                  <option value="male">{VOICE_PERSONA_LABELS[resolvedReplyLang].male.full}</option>
                </select>
              </div>
            </div>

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
                  <option value="auto">Auto Detect</option>
                </select>
              </div>
            </div>

            <div className="chips-row">
              <button type="button" className="m3-btn" onClick={onToggleTts}>
                <span key={String(ttsEnabled)} className="icon-swap">
                  {ttsEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
                </span>
                <TextSwap text={ttsEnabled ? "TTS Active" : "TTS Muted"} />
              </button>

              <AnimatedCheckbox
                checked={autoLearnEnabled}
                onChange={() => onToggleAutoLearn()}
                label="Auto-Update Memory"
              />

              <button
                type="button"
                className="m3-btn"
                onClick={onToggleHalfDuplex}
                title="When Interruptible is active, speaking stops AI playback immediately. Turn on Echo Guard if using loud external speakers without headphones."
              >
                <TextSwap text={halfDuplexGuard ? "Echo Guard On" : "Interruptible (Barge-In)"} />
              </button>

              <button
                type="button"
                className="m3-btn danger"
                onClick={onPurgeSession}
                title="Clear active session turns"
              >
                <Trash2 size={14} /> Clear Chat
              </button>
            </div>
          </section>

          {/* Hero Visualizer wrapped in Subtle 3D Pointer Tilt */}
          <InteractiveTilt>
            <AudioVisualizer
              getAnalysers={getAnalysers}
              micActive={micActive}
              vadSpeaking={vadSpeaking}
              ttsPlaying={ttsPlaying}
              interactionMode={interactionMode}
              activeLang={speakerRole}
              theme={theme}
              fallbackRms={vadRms}
              footer={
                <>
                  <button
                    type="button"
                    className={`m3-btn ${micActive ? "recording" : "filled"}`}
                    style={{ flex: "1 1 190px", minHeight: 44 }}
                    onClick={() => void onToggleSpeakerMic(speakerRole, resolvedReplyLang)}
                    disabled={!connected}
                  >
                    <span key={String(micActive)} className="icon-swap">
                      {micActive ? <MicOff size={16} /> : <Mic size={16} />}
                    </span>
                    <TextSwap
                      text={
                        micActive
                          ? isConversation
                            ? "End Conversation"
                            : "Stop Listening"
                          : isConversation
                            ? `Start Conversation (${getLangNative(speakerRole)} -> ${getLangNative(resolvedReplyLang)})`
                            : `Speak Now (${getLangShort(speakerRole)} to ${getLangShort(targetLang)})`
                      }
                    />
                  </button>
                  {ttsPlaying ? (
                    <button
                      type="button"
                      className="m3-btn recording"
                      style={{ minHeight: 44 }}
                      onClick={onInterruptAi}
                      title="Stop AI speaking immediately"
                    >
                      <Square size={14} /> Interrupt AI
                    </button>
                  ) : !isConversation ? (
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
                  ) : null}
                </>
              }
            />
          </InteractiveTilt>

          {/* Animation 05: 350ms Fast-First-Then-Slow Expandable Session Metrics */}
          <ExpandablePanel open={showMoreOptions}>
            <section className="m3-section-block">
              <div className="card-header-row">
                <strong style={{ fontSize: "0.88rem" }}>Runtime Subsystems</strong>
                <span className="m3-badge primary mono">
                  TTFA <RollingNumber value={lastMetrics?.ttfaMs ?? 0} /> ms
                </span>
              </div>
              <div className="health-pills-row">
                <span className={`m3-badge ${health?.mcp ? "ok" : "err"}`}>
                  MCP {health?.mcp ? "Online" : "Offline"}
                </span>
                <span className={`m3-badge ${health?.vad ? "ok" : ""}`}>
                  VAD {health?.vad ? "ONNX" : "RMS"}
                </span>
                <span className={`m3-badge ${health?.nllb ? "ok" : ""}`}>
                  NLLB {health?.nllb ? "ONNX" : "Loading"}
                </span>
                <span className="m3-badge ok">
                  Whisper {health?.whisperSi === "ready" ? "Ready" : "Fallback"}
                </span>
                {lastMetrics ? (
                  <span className="m3-badge mono">
                    ASR {lastMetrics.asrMs}ms, LLM {lastMetrics.llmFirstTokenMs}ms, TTS{" "}
                    {lastMetrics.ttsFirstChunkMs}ms
                  </span>
                ) : (
                  <span className="m3-badge">No turn measured yet</span>
                )}
              </div>
            </section>
          </ExpandablePanel>
        </div>

        {/* Right Region: Session Transcript + Pull-to-Refresh + Composer */}
        <div className="studio-right-col">
          <section className="m3-card">
            <div className="card-header-row">
              <div>
                <h2 className="section-heading">
                  Session Transcript (<RollingNumber value={turns.length} />)
                </h2>
                <p className="section-caption">
                  Saved locally in SQLite and indexed into {activeEnginePreset.label}
                </p>
              </div>
              <div className="chips-row">
                {savedSessions.length > 0 && (
                  <div className="stack-hover" style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "2px 6px", borderRadius: 999 }}>
                    <History size={14} color="var(--md-on-surface-variant)" />
                    <select
                      className="m3-select"
                      aria-label="Saved conversations"
                      style={{
                        width: "auto",
                        maxWidth: 190,
                        borderRadius: 9999,
                        padding: "5px 10px",
                        fontSize: "0.8rem",
                      }}
                      value={savedSessions.some((s) => s.sessionId === sessionId) ? sessionId : ""}
                      onChange={(e) => {
                        if (e.target.value) onSelectSession(e.target.value);
                      }}
                    >
                      <option value="">Active Session</option>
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
                  style={{ minHeight: 34, padding: "0 12px", fontSize: "0.8rem" }}
                  onClick={onNewSession}
                >
                  <Plus size={14} /> New Chat
                </button>
                <button
                  type="button"
                  className="m3-btn m3-icon-btn"
                  style={{ width: 34, height: 34, minHeight: 34 }}
                  onClick={() => void onRefreshSessions()}
                  title="Refresh saved conversations"
                  aria-label="Refresh saved conversations"
                >
                  <RefreshCw size={14} />
                </button>
                {turns.length > 0 && (
                  <button type="button" className="m3-btn" onClick={onExportTranscript}>
                    <Download size={14} /> Export JSON
                  </button>
                )}
              </div>
            </div>

            <form
              onSubmit={handleSubmitDraft}
              style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}
            >
              {!isConversation && (
                <button
                  type="button"
                  className="m3-btn tonal"
                  style={{ minHeight: 38, padding: "0 12px" }}
                  onClick={() =>
                    setComposeDirection((d) => (d === "forward" ? "reply" : "forward"))
                  }
                  title="Switch text input direction"
                >
                  {getLangShort(composeSrc)} to {getLangShort(composeTgt)}
                </button>
              )}
              <div style={{ flex: "1 1 200px" }}>
                <ClearableInput
                  value={draftText}
                  onChange={setDraftText}
                  placeholder={
                    isConversation
                      ? `Type or speak in ${getLangNative(composeSrc)} — AI answers in ${getLangNative(composeTgt)}`
                      : `Type in ${getLangNative(composeSrc)} to translate into ${getLangNative(composeTgt)}`
                  }
                  ariaLabel="Utterance text"
                />
              </div>
              <button type="submit" className="m3-btn filled" disabled={!connected}>
                <Send size={15} /> {isConversation ? "Send Message" : "Send Text"}
              </button>
            </form>

            <div className="presets-row">
              {(isConversation ? CONVERSATION_PRESETS_BY_LANG : PRESETS_BY_LANG)[composeSrc].map(
                (p) => (
                  <button
                    key={p}
                    type="button"
                    className="preset-chip"
                    onClick={() => onSendTextTurn(composeSrc, composeTgt, p)}
                    disabled={!connected}
                  >
                    {p}
                  </button>
                )
              )}
            </div>

            <PullToRefreshContainer onRefresh={onRefreshSessions}>
              <div className="turns-list">
                {loadingSessions ? (
                  <SkeletonLines rows={4} />
                ) : turns.length === 0 ? (
                  <div className="m3-section-block" style={{ color: "var(--md-on-surface-variant)" }}>
                    <div style={{ fontWeight: 700, color: "var(--md-on-surface)" }}>
                      {isConversation
                        ? "Ready for Two-Person Sinhala, Tamil, and English Voice Chat"
                        : "Ready for Sinhala, Tamil, and English Voice Translation"}
                    </div>
                    <div style={{ fontSize: "0.86rem" }}>
                      {isConversation
                        ? "Tap Start Conversation and speak naturally. Interrupt anytime while the AI is talking — it stops and listens right away."
                        : "Press Speak Now, type text above, or pick a phrase. Uploaded PDFs, Excel files, CSVs, schemas, SQLite databases, and memories ground responses."}
                    </div>
                  </div>
                ) : (
                  turns.map((t) => {
                    const saved = Boolean(savedTurnIds[t.turnId]);
                    return (
                      <article key={t.turnId} className="turn-pair">
                        <div className="turn-bubble-user">
                          <div className="turn-bubble-label">
                            <span>User ({getLangNative(t.srcLang)})</span>
                            <div className="chips-row">
                              <span className="mono num-pop">
                                {(t.confidence * 100).toFixed(0)}% conf
                              </span>
                              <button
                                type="button"
                                className={`m3-btn ${
                                  ttsPlaying && activeReplayId === `${t.turnId}:q` ? "tonal" : ""
                                }`}
                                style={{ minHeight: 28, padding: "0 10px", fontSize: "0.78rem" }}
                                disabled={!connected || !t.sourceText.trim()}
                                onClick={() =>
                                  handleReplay(`${t.turnId}:q`, t.sourceText, t.srcLang)
                                }
                                title={`Speak question in ${getLangNative(t.srcLang)}`}
                                aria-label={`Speak question in ${getLangNative(t.srcLang)}`}
                              >
                                <Volume2 size={13} /> Speak
                              </button>
                            </div>
                          </div>
                          <div className="turn-source quoted-entry">{t.sourceText}</div>
                        </div>

                        <div className="turn-bubble-ai">
                          <div className="turn-bubble-label ai">
                            <span>
                              {t.interactionMode === "conversation" ? "Bot Reply" : "Translation"}{" "}
                              {getLangNative(t.tgtLang)} (
                              {VOICE_PERSONA_LABELS[t.tgtLang][voiceGender].person})
                            </span>
                            <div className="chips-row">
                              {t.interrupted ? (
                                <span className="m3-badge">Interrupted</span>
                              ) : t.metrics ? (
                                <span className="m3-badge ok mono num-pop">
                                  {t.metrics.providerUsed ?? "local"} {t.metrics.ttfaMs}ms
                                </span>
                              ) : (
                                <span className="m3-badge shimmer-text">
                                  {t.interactionMode === "conversation" ? "Thinking" : "Refining"}
                                </span>
                              )}
                              <button
                                type="button"
                                className={`m3-btn ${
                                  ttsPlaying && activeReplayId === `${t.turnId}:a` ? "tonal" : ""
                                }`}
                                style={{ minHeight: 28, padding: "0 10px", fontSize: "0.78rem" }}
                                disabled={!connected || !t.targetText.trim()}
                                onClick={() =>
                                  handleReplay(`${t.turnId}:a`, t.targetText, t.tgtLang)
                                }
                                title={`Speak reply in ${getLangNative(t.tgtLang)}`}
                                aria-label={`Speak reply in ${getLangNative(t.tgtLang)}`}
                              >
                                <Volume2 size={13} /> Speak
                              </button>
                              <button
                                type="button"
                                className={`m3-btn save-pop ${saved ? "saved" : ""}`}
                                style={{ minHeight: 28, padding: "0 10px", fontSize: "0.78rem" }}
                                onClick={() => void handleBookmarkTurn(t)}
                                title="Save turn to OpenViking memory"
                              >
                                <BookmarkPlus size={13} />
                                {saved ? "Saved" : "Save Memory"}
                              </button>
                            </div>
                          </div>

                          <div
                            className={
                              !t.isFinal && !t.targetText ? "shimmer-text" : "turn-target quoted-entry"
                            }
                          >
                            {t.targetText ||
                              (t.interrupted
                                ? "Interrupted by user."
                                : t.interactionMode === "conversation"
                                  ? "Preparing spoken response"
                                  : "Refining translation")}
                          </div>

                          {t.baselineDraft && t.baselineDraft !== t.targetText && (
                            <div className="turn-baseline quoted-entry">
                              NLLB draft: {t.baselineDraft}
                            </div>
                          )}

                          {(t.appliedGlossaries.length > 0 ||
                            t.appliedKnowledge.length > 0 ||
                            t.appliedMemories.length > 0 ||
                            Boolean(t.profileSummary) ||
                            (t.reflectiveInsights && t.reflectiveInsights.length > 0)) && (
                            <div className="chips-row">
                              {t.memoryEngine && (
                                <span className="m3-badge primary">
                                  Engine: {MEMORY_ENGINE_CATALOG[t.memoryEngine].label}
                                </span>
                              )}
                              {t.profileSummary && (
                                <span className="m3-badge ok" title={t.profileSummary}>
                                  Profile Loaded
                                </span>
                              )}
                              {(t.reflectiveInsights?.length ?? 0) > 0 && (
                                <span
                                  className="m3-badge ok"
                                  title={t.reflectiveInsights?.join(" | ")}
                                >
                                  {t.reflectiveInsights!.length} Insight(s)
                                </span>
                              )}
                              {t.appliedGlossaries.map((g) => (
                                <span key={g.id} className="m3-badge primary">
                                  Glossary: {g.source_term} as {g.target_term}
                                </span>
                              ))}
                              {t.appliedKnowledge.map((k) => (
                                <span key={k.chunk_id} className="m3-badge">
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
                    );
                  })
                )}
              </div>
            </PullToRefreshContainer>
          </section>
        </div>
      </div>
    </div>
  );
}
