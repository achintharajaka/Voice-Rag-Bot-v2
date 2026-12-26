import { useState, type DragEvent, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Columns2,
  Download,
  HelpCircle,
  History,
  Maximize2,
  MessageCircle,
  Mic,
  MicOff,
  Minimize2,
  Plus,
  RefreshCw,
  RotateCcw,
  Rows3,
  Send,
  SlidersHorizontal,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Wrench,
  XCircle,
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
  type UiLanguage,
  type VoiceGender,
} from "@voice-rag/shared";
import { computeServiceDiagnostics } from "../lib/diagnostics.js";
import { getCopy } from "../lib/i18n.js";
import {
  DEFAULT_HOME_SECTION_ORDER,
  moveSectionByDelta,
  reorderSectionByDrop,
  type HomeSectionId,
} from "../lib/layout-order.js";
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
import { SectionReorderControls } from "./SectionReorderControls.js";
import {
  CONVERSATION_PRESETS_BY_LANG,
  getLangNative,
  getLangShort,
  LANG_OPTIONS,
  PRESETS_BY_LANG,
  VOICE_PERSONA_LABELS,
  type ConversationTurn,
  type InfoTopicId,
} from "../lib/ui-types.js";

interface StudioViewProps {
  uiLang: UiLanguage;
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
  onOpenSettings: () => void;
  onOpenMemory: () => void;
  onOpenSetupGuide: (topic: InfoTopicId) => void;
  onRefreshHealth: () => Promise<void> | void;
  refreshingHealth?: boolean;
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
  sectionOrder: HomeSectionId[];
  onChangeSectionOrder: (next: HomeSectionId[]) => void;
  stackLayout: boolean;
  onChangeStackLayout: (stacked: boolean) => void;
  diagnosticsMinimized: boolean;
  onChangeDiagnosticsMinimized: (minimized: boolean) => void;
}

export function StudioView({
  uiLang,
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
  onOpenSettings,
  onOpenMemory,
  onOpenSetupGuide,
  onRefreshHealth,
  refreshingHealth = false,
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
  sectionOrder,
  onChangeSectionOrder,
  stackLayout,
  onChangeStackLayout,
  diagnosticsMinimized,
  onChangeDiagnosticsMinimized,
}: StudioViewProps) {
  const copy = getCopy(uiLang);
  const [composeDirection, setComposeDirection] = useState<"forward" | "reply">("forward");
  const [draftText, setDraftText] = useState("");
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [showHealthyDiagnostics, setShowHealthyDiagnostics] = useState(true);
  const [draggedSection, setDraggedSection] = useState<HomeSectionId | null>(null);
  const [dragOverSection, setDragOverSection] = useState<HomeSectionId | null>(null);
  const [activeReplayId, setActiveReplayId] = useState<string | null>(null);
  const [savedTurnIds, setSavedTurnIds] = useState<Record<string, boolean>>({});

  const isCustomOrder =
    sectionOrder.some((id, idx) => id !== DEFAULT_HOME_SECTION_ORDER[idx]) || stackLayout;

  const makeDragHandlers = (id: HomeSectionId) => ({
    draggable: true,
    onDragStart: (e: DragEvent<HTMLElement>) => {
      e.dataTransfer.effectAllowed = "move";
      setDraggedSection(id);
    },
    onDragOver: (e: DragEvent<HTMLElement>) => {
      e.preventDefault();
      if (dragOverSection !== id) setDragOverSection(id);
    },
    onDragLeave: () => {
      if (dragOverSection === id) setDragOverSection(null);
    },
    onDrop: (e: DragEvent<HTMLElement>) => {
      e.preventDefault();
      if (draggedSection && draggedSection !== id) {
        onChangeSectionOrder(reorderSectionByDrop(sectionOrder, draggedSection, id));
      }
      setDraggedSection(null);
      setDragOverSection(null);
    },
    onDragEnd: () => {
      setDraggedSection(null);
      setDragOverSection(null);
    },
  });

  const renderSectionOrderButtons = (id: HomeSectionId, label?: string) => {
    const idx = sectionOrder.indexOf(id);
    return (
      <SectionReorderControls
        canMoveUp={idx > 0}
        canMoveDown={idx >= 0 && idx < sectionOrder.length - 1}
        onMoveUp={() => onChangeSectionOrder(moveSectionByDelta(sectionOrder, id, -1))}
        onMoveDown={() => onChangeSectionOrder(moveSectionByDelta(sectionOrder, id, 1))}
        dragTitle={copy.diagnostics.layoutDragTitle}
        moveUpTitle={copy.diagnostics.layoutMoveUp}
        moveDownTitle={copy.diagnostics.layoutMoveDown}
        label={label}
      />
    );
  };

  const diagnostics = computeServiceDiagnostics(health, uiLang);
  const sortedDiagnostics = [...diagnostics.items].sort((a, b) => {
    const rank = { error: 0, warn: 1, checking: 2, ok: 3 } as const;
    return rank[a.status] - rank[b.status];
  });
  const visibleDiagnostics = showHealthyDiagnostics
    ? sortedDiagnostics
    : sortedDiagnostics.filter((i) => i.status !== "ok");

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
            {isConversation ? copy.studio.modeConvHint : copy.studio.modeTransHint}
          </p>
        </div>

        <div className="chips-row">
          {/* Transition 08: Avatar Group Hover */}
          <div
            className="avatar-group"
            title={`${getLangShort(speakerRole)} / ${targetPersona.person}`}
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
            {copy.studio.subsystemsTitle}
          </button>

          <button
            type="button"
            className="m3-btn"
            onClick={() => onChangeStackLayout(!stackLayout)}
            title={stackLayout ? copy.diagnostics.layoutSplitBtn : copy.diagnostics.layoutStackBtn}
          >
            {stackLayout ? <Columns2 size={14} /> : <Rows3 size={14} />}
            {stackLayout ? copy.diagnostics.layoutSplitBtn : copy.diagnostics.layoutStackBtn}
          </button>

          {isCustomOrder && (
            <button
              type="button"
              className="m3-btn tonal"
              onClick={() => {
                onChangeSectionOrder([...DEFAULT_HOME_SECTION_ORDER]);
                onChangeStackLayout(false);
              }}
            >
              <RotateCcw size={14} /> {copy.diagnostics.layoutResetBtn}
            </button>
          )}
        </div>
      </div>

      {(() => {
        const renderDiagnosticsSection = (): ReactNode => (
          <div
            key="home-sec-diagnostics"
            className={`section-shell ${draggedSection === "diagnostics" ? "dragging" : ""} ${
              dragOverSection === "diagnostics" ? "drag-over" : ""
            }`}
            {...makeDragHandlers("diagnostics")}
          >
            {/* Live Service Health & Setup Diagnostics (Ready ONLY when verified) */}
            <section className="m3-card diag-card" aria-label={copy.diagnostics.title}>
              <div className="card-header-row">
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <h2 className="section-heading">{copy.diagnostics.title}</h2>
                    <span
                      className={`m3-badge ${
                        diagnostics.overallStatus === "ok"
                          ? "ok"
                          : diagnostics.overallStatus === "warn"
                            ? "warn"
                            : diagnostics.overallStatus === "error"
                              ? "err"
                              : ""
                      }`}
                    >
                      {diagnostics.overallStatus === "ok" ? (
                        <CheckCircle2 size={14} />
                      ) : diagnostics.overallStatus === "error" ? (
                        <XCircle size={14} />
                      ) : (
                        <AlertTriangle size={14} />
                      )}
                      {diagnostics.overallLabel} ({diagnostics.readyCount}/{diagnostics.totalCount})
                    </span>
                  </div>
                  {!diagnosticsMinimized && (
                    <p className="section-caption" style={{ marginTop: 3 }}>
                      {copy.diagnostics.subtitle}
                    </p>
                  )}
                </div>

                <div className="chips-row">
                  {!diagnosticsMinimized && (
                    <button
                      type="button"
                      className="m3-btn"
                      onClick={() => setShowHealthyDiagnostics((v) => !v)}
                    >
                      {showHealthyDiagnostics
                        ? copy.diagnostics.hideHealthyBtn
                        : copy.diagnostics.showAllBtn}
                    </button>
                  )}
                  <button
                    type="button"
                    className="m3-btn tonal"
                    disabled={refreshingHealth}
                    onClick={() => void onRefreshHealth()}
                  >
                    <RefreshCw size={14} /> {copy.diagnostics.refreshBtn}
                  </button>
                  <button
                    type="button"
                    className="m3-btn"
                    onClick={() => onChangeDiagnosticsMinimized(!diagnosticsMinimized)}
                    aria-expanded={!diagnosticsMinimized}
                  >
                    {diagnosticsMinimized ? <Maximize2 size={14} /> : <Minimize2 size={14} />}
                    {diagnosticsMinimized
                      ? copy.diagnostics.expandBtn
                      : copy.diagnostics.minimizeBtn}
                  </button>
                  {renderSectionOrderButtons("diagnostics")}
                </div>
              </div>

              <ExpandablePanel open={!diagnosticsMinimized}>
                <div className="diag-grid" style={{ paddingTop: 4 }}>
                  {(visibleDiagnostics.length > 0 ? visibleDiagnostics : sortedDiagnostics).map(
                    (item) => (
                      <div key={item.id} className={`diag-item ${item.status}`}>
                        <div className="diag-item-header">
                          <span className="diag-item-title">{item.label}</span>
                          <span
                            className={`m3-badge ${
                              item.status === "ok"
                                ? "ok"
                                : item.status === "warn"
                                  ? "warn"
                                  : item.status === "error"
                                    ? "err"
                                    : ""
                            }`}
                          >
                            {item.status === "ok" ? (
                              <CheckCircle2 size={12} />
                            ) : item.status === "error" ? (
                              <XCircle size={12} />
                            ) : (
                              <AlertTriangle size={12} />
                            )}
                            {item.statusBadge}
                          </span>
                        </div>

                        <div className="diag-item-detail">{item.detail}</div>

                        {item.status !== "ok" && item.status !== "checking" && (
                          <div className="diag-item-actions">
                            <button
                              type="button"
                              className="m3-btn filled"
                              style={{ minHeight: 30, padding: "0 11px", fontSize: "0.78rem" }}
                              onClick={() => onOpenSetupGuide(item.setupTopic)}
                            >
                              <HelpCircle size={13} /> {copy.diagnostics.setupGuideBtn}
                            </button>
                            {item.canManageInSettings && (
                              <button
                                type="button"
                                className="m3-btn tonal"
                                style={{ minHeight: 30, padding: "0 11px", fontSize: "0.78rem" }}
                                onClick={onOpenSettings}
                              >
                                <Wrench size={13} /> {copy.nav.settings}
                              </button>
                            )}
                            {item.actionTab === "models" && (
                              <button
                                type="button"
                                className="m3-btn tonal"
                                style={{ minHeight: 30, padding: "0 11px", fontSize: "0.78rem" }}
                                onClick={onOpenModels}
                              >
                                <Wrench size={13} /> {copy.diagnostics.fixInModelsBtn}
                              </button>
                            )}
                            {item.actionTab === "memory" && (
                              <button
                                type="button"
                                className="m3-btn tonal"
                                style={{ minHeight: 30, padding: "0 11px", fontSize: "0.78rem" }}
                                onClick={onOpenMemory}
                              >
                                <Wrench size={13} /> {copy.diagnostics.fixInMemoryBtn}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  )}
                </div>
              </ExpandablePanel>
            </section>
          </div>
        );

        const renderControlsSection = (): ReactNode => (
          <div
            key="home-sec-controls"
            className={`section-shell ${draggedSection === "controls" ? "dragging" : ""} ${
              dragOverSection === "controls" ? "drag-over" : ""
            }`}
            {...makeDragHandlers("controls")}
          >
            <section className="m3-card">
              <div className="card-header-row" style={{ gap: 10 }}>
                <div className="m3-segmented" role="group" aria-label="Interaction mode">
                  <button
                    type="button"
                    className={`m3-seg-btn ${isConversation ? "active" : ""}`}
                    onClick={() => onChangeInteractionMode("conversation")}
                  >
                    <MessageCircle size={14} style={{ verticalAlign: "middle", marginRight: 5 }} />
                    {copy.studio.modeConversation}
                  </button>
                  <button
                    type="button"
                    className={`m3-seg-btn ${!isConversation ? "active" : ""}`}
                    onClick={() => onChangeInteractionMode("translate")}
                  >
                    <ArrowLeftRight size={14} style={{ verticalAlign: "middle", marginRight: 5 }} />
                    {copy.studio.modeTranslator}
                  </button>
                </div>
                <div className="chips-row">
                  <span className="m3-badge primary">{activeEnginePreset.label}</span>
                  {renderSectionOrderButtons("controls")}
                </div>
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
                    aria-label={copy.studio.replyLang}
                    style={{ width: "auto", minWidth: 152, borderRadius: 9999, padding: "6px 12px" }}
                    value={replyLangMode}
                    onChange={(e) => onChangeReplyLangMode(e.target.value as ReplyLanguageMode)}
                  >
                    <option value="auto">
                      {copy.studio.replyLang}: {getLangNative(speakerRole)}
                    </option>
                    {LANG_OPTIONS.map((l) => (
                      <option key={l.code} value={l.code}>
                        {copy.studio.replyLang}: {l.native}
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
                <label>{copy.studio.voiceLabel}</label>
                <select
                  className="m3-select"
                  value={voiceGender}
                  onChange={(e) => onChangeVoiceGender(e.target.value as VoiceGender)}
                >
                  <option value="female">
                    {copy.studio.femaleLabel} — {VOICE_PERSONA_LABELS[resolvedReplyLang].female.person}
                  </option>
                  <option value="male">
                    {copy.studio.maleLabel} — {VOICE_PERSONA_LABELS[resolvedReplyLang].male.person}
                  </option>
                </select>
              </div>
            </div>

            <div className="three-col-fields">
              <div className="m3-field">
                <label>{copy.studio.domainLabel}</label>
                <select
                  className="m3-select"
                  value={domain}
                  onChange={(e) => onChangeDomain(e.target.value as DomainMode)}
                >
                  <option value="medical">{copy.studio.domains.medical}</option>
                  <option value="legal">{copy.studio.domains.legal}</option>
                  <option value="civic">{copy.studio.domains.civic}</option>
                  <option value="general">{copy.studio.domains.general}</option>
                </select>
              </div>

              <div className="m3-field">
                <label>{copy.studio.dialectLabel}</label>
                <select
                  className="m3-select"
                  value={dialect}
                  onChange={(e) => onChangeDialect(e.target.value as DialectHint)}
                >
                  <option value="jaffna_ta">{copy.studio.dialects.jaffna}</option>
                  <option value="upcountry">{copy.studio.dialects.upcountry}</option>
                  <option value="standard">{copy.studio.dialects.standard}</option>
                </select>
              </div>

              <div className="m3-field">
                <label>{copy.studio.spokenLang}</label>
                <select
                  className="m3-select"
                  value={channelMode}
                  onChange={(e) => onChangeChannelMode(e.target.value as ChannelMode)}
                >
                  <option value="dual">{copy.studio.lockedBtn}</option>
                  <option value="auto">{copy.studio.autoDetectBtn}</option>
                </select>
              </div>
            </div>

            <div className="chips-row">
              <button type="button" className="m3-btn" onClick={onToggleTts}>
                <span key={String(ttsEnabled)} className="icon-swap">
                  {ttsEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
                </span>
                <TextSwap text={ttsEnabled ? copy.studio.ttsOn : copy.studio.ttsMuted} />
              </button>

              <AnimatedCheckbox
                checked={autoLearnEnabled}
                onChange={() => onToggleAutoLearn()}
                label={copy.account.autoMemoryTitle}
              />

              <button
                type="button"
                className="m3-btn"
                onClick={onToggleHalfDuplex}
              >
                <TextSwap text={halfDuplexGuard ? copy.studio.echoGuardOn : copy.studio.fullDuplex} />
              </button>

              <button
                type="button"
                className="m3-btn danger"
                onClick={onPurgeSession}
                title={copy.studio.clearBtn}
              >
                <Trash2 size={14} /> {copy.studio.clearBtn}
              </button>
            </div>
          </section>
          </div>
        );

        const renderVisualizerSection = (): ReactNode => (
          <div
            key="home-sec-visualizer"
            className={`section-shell ${draggedSection === "visualizer" ? "dragging" : ""} ${
              dragOverSection === "visualizer" ? "drag-over" : ""
            }`}
            style={{ display: "flex", flexDirection: "column", gap: 10 }}
            {...makeDragHandlers("visualizer")}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "0 6px",
              }}
            >
              <span className="section-caption" style={{ fontWeight: 600 }}>
                {copy.diagnostics.sectionLabels.visualizer}
              </span>
              {renderSectionOrderButtons("visualizer")}
            </div>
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
                            ? copy.studio.stopConvBtn
                            : copy.studio.stopMicBtn
                          : isConversation
                            ? `${copy.studio.startConvBtn} (${getLangNative(speakerRole)} -> ${getLangNative(resolvedReplyLang)})`
                            : `${copy.studio.speakNowBtn} (${getLangShort(speakerRole)} -> ${getLangShort(targetLang)})`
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
        );

        const renderTranscriptSection = (): ReactNode => (
          <div
            key="home-sec-transcript"
            className={`section-shell ${draggedSection === "transcript" ? "dragging" : ""} ${
              dragOverSection === "transcript" ? "drag-over" : ""
            }`}
            {...makeDragHandlers("transcript")}
          >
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
                  {renderSectionOrderButtons("transcript")}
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
                      ? `${copy.studio.composePlaceholderConv} (${getLangNative(composeSrc)} -> ${getLangNative(composeTgt)})`
                      : `${copy.studio.composePlaceholderTrans} (${getLangNative(composeSrc)} -> ${getLangNative(composeTgt)})`
                  }
                  ariaLabel="Utterance text"
                />
              </div>
              <button type="submit" className="m3-btn filled" disabled={!connected}>
                <Send size={15} /> {isConversation ? copy.studio.sendMessageBtn : copy.studio.sendTextBtn}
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
                        ? copy.studio.emptyConvTitle
                        : copy.studio.emptyTransTitle}
                    </div>
                    <div style={{ fontSize: "0.86rem" }}>
                      {isConversation
                        ? copy.studio.emptyConvDesc
                        : copy.studio.emptyTransDesc}
                    </div>
                  </div>
                ) : (
                  turns.map((t) => {
                    const saved = Boolean(savedTurnIds[t.turnId]);
                    return (
                      <article key={t.turnId} className="turn-pair">
                        <div className="turn-bubble-user">
                          <div className="turn-bubble-label">
                            <span>
                              {copy.studio.userSpeaker} ({getLangNative(t.srcLang)})
                            </span>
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
                                title={`${copy.studio.speakAction} (${getLangNative(t.srcLang)})`}
                                aria-label={`${copy.studio.speakAction} (${getLangNative(t.srcLang)})`}
                              >
                                <Volume2 size={13} /> {copy.studio.speakAction}
                              </button>
                            </div>
                          </div>
                          <div className="turn-source quoted-entry">{t.sourceText}</div>
                        </div>

                        <div className="turn-bubble-ai">
                          <div className="turn-bubble-label ai">
                            <span>
                              {t.interactionMode === "conversation"
                                ? copy.studio.botReply
                                : copy.studio.translationLabel}{" "}
                              {getLangNative(t.tgtLang)} (
                              {VOICE_PERSONA_LABELS[t.tgtLang][voiceGender].person})
                            </span>
                            <div className="chips-row">
                              {t.interrupted ? (
                                <span className="m3-badge">{copy.studio.interrupted}</span>
                              ) : t.metrics ? (
                                <span className="m3-badge ok mono num-pop">
                                  {t.metrics.providerUsed ?? "local"} {t.metrics.ttfaMs}ms
                                </span>
                              ) : (
                                <span className="m3-badge shimmer-text">
                                  {t.interactionMode === "conversation"
                                    ? copy.studio.thinking
                                    : copy.studio.refining}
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
                                title={`${copy.studio.speakAction} (${getLangNative(t.tgtLang)})`}
                                aria-label={`${copy.studio.speakAction} (${getLangNative(t.tgtLang)})`}
                              >
                                <Volume2 size={13} /> {copy.studio.speakAction}
                              </button>
                              <button
                                type="button"
                                className={`m3-btn save-pop ${saved ? "saved" : ""}`}
                                style={{ minHeight: 28, padding: "0 10px", fontSize: "0.78rem" }}
                                onClick={() => void handleBookmarkTurn(t)}
                                title={copy.studio.saveMemoryAction}
                              >
                                <BookmarkPlus size={13} />
                                {saved ? copy.studio.savedAction : copy.studio.saveMemoryAction}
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
                                ? copy.studio.interruptedText
                                : t.interactionMode === "conversation"
                                  ? copy.studio.preparingReply
                                  : copy.studio.refiningTranslation)}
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
        );

        const renderSingleSection = (id: HomeSectionId): ReactNode => {
          switch (id) {
            case "diagnostics":
              return renderDiagnosticsSection();
            case "controls":
              return renderControlsSection();
            case "visualizer":
              return renderVisualizerSection();
            case "transcript":
              return renderTranscriptSection();
          }
        };

        if (stackLayout) {
          return sectionOrder.map((id) => renderSingleSection(id));
        }

        // In 2-column mode, pair consecutive non-diagnostics sections seamlessly
        // while always placing diagnostics full-width at its chosen vertical position.
        const blocks: ReactNode[] = [];
        let studioRun: HomeSectionId[] = [];

        const flushStudioRun = (keySuffix: string) => {
          if (studioRun.length === 0) return;
          const hasTranscript = studioRun.includes("transcript");
          const sideItems = studioRun.filter((s) => s !== "transcript");
          if (hasTranscript && sideItems.length > 0) {
            const transcriptFirst = studioRun[0] === "transcript";
            blocks.push(
              <div
                key={`studio-pair-${keySuffix}`}
                className={`studio-grid ${transcriptFirst ? "reversed" : ""}`}
              >
                {transcriptFirst ? (
                  <>
                    <div className="studio-right-col">{renderTranscriptSection()}</div>
                    <div className="studio-left-col">
                      {sideItems.map((s) => renderSingleSection(s))}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="studio-left-col">
                      {sideItems.map((s) => renderSingleSection(s))}
                    </div>
                    <div className="studio-right-col">{renderTranscriptSection()}</div>
                  </>
                )}
              </div>
            );
          } else {
            blocks.push(
              <div
                key={`studio-run-${keySuffix}`}
                style={{ display: "flex", flexDirection: "column", gap: 16 }}
              >
                {studioRun.map((s) => renderSingleSection(s))}
              </div>
            );
          }
          studioRun = [];
        };

        sectionOrder.forEach((id, idx) => {
          if (id === "diagnostics") {
            flushStudioRun(`before-${idx}`);
            blocks.push(renderDiagnosticsSection());
          } else {
            studioRun.push(id);
          }
        });
        flushStudioRun("end");

        return blocks;
      })()}
    </div>
  );
}
