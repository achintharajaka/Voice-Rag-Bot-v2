import { useState, type DragEvent } from "react";
import {
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mic,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  MEMORY_ENGINE_CATALOG,
  PROVIDER_CATALOG,
  VOICE_TRANSPORT_CATALOG,
  type AiProviderId,
  type LangCode,
  type MemoryEngineId,
  type MemoryEngineMode,
  type SubsystemHealth,
  type TelephonyCodec,
  type UiLanguage,
  type UserRole,
  type VoiceGender,
  type VoiceTransportHealth,
  type VoiceTransportId,
  type VoiceTransportPublicConfig,
} from "@voice-rag/shared";
import { getCopy } from "../lib/i18n.js";
import {
  DEFAULT_MODELS_SECTION_ORDER,
  moveSectionByDelta,
  reorderSectionByDrop,
  type ModelsSectionId,
} from "../lib/layout-order.js";
import { LANG_OPTIONS, VOICE_PERSONA_LABELS } from "../lib/ui-types.js";
import { SkeletonLines, SuccessCheck, TextSwap } from "./MotionPrimitives.js";
import { SectionReorderControls } from "./SectionReorderControls.js";

export interface ProviderCredentialHint {
  hasKey: boolean;
  maskedHint: string;
  baseUrl?: string;
  model?: string;
}

export interface MemoryCredentialHint {
  hasKey: boolean;
  maskedHint: string;
  namespace?: string;
}

interface ModelsViewProps {
  uiLang: UiLanguage;
  userRole: UserRole;
  aiProvider: AiProviderId;
  activeAiModel: string;
  availableModels: string[];
  providerHints: Partial<Record<AiProviderId, ProviderCredentialHint>>;
  providerBaseUrlsMap: Partial<Record<AiProviderId, string>>;
  fetchingModels: boolean;
  aiCheckMessage: string | null;
  aiCheckSuccess: boolean;
  onSelectProvider: (provider: AiProviderId) => void;
  onChangeModel: (provider: AiProviderId, model: string) => void;
  onChangeBaseUrl: (provider: AiProviderId, baseUrl: string) => void;
  onFetchModels: (pendingApiKey?: string) => Promise<void>;
  onSaveAiConfig: (pendingApiKey?: string) => Promise<boolean>;
  memoryEngine: MemoryEngineId;
  memoryEngineMode: MemoryEngineMode;
  memoryExternalUrl: string;
  memoryNamespace: string;
  memoryHints: Partial<Record<MemoryEngineId, MemoryCredentialHint>>;
  memoryCheckMessage: string | null;
  memoryCheckOk: boolean;
  onSelectMemoryEngine: (engine: MemoryEngineId) => void;
  onChangeMemoryMode: (mode: MemoryEngineMode) => void;
  onChangeMemoryUrl: (url: string) => void;
  onChangeMemoryNamespace: (namespace: string) => void;
  onTestMemoryEngine: (pendingApiKey?: string) => Promise<void>;
  onSaveMemoryEngine: (pendingApiKey?: string) => Promise<void>;
  voiceTransportConfig: VoiceTransportPublicConfig;
  voiceTransportHealth: VoiceTransportHealth | null;
  transportCheckMessage: string | null;
  transportCheckOk: boolean;
  testingTransport: boolean;
  onChangeVoiceTransportConfig: (patch: Partial<VoiceTransportPublicConfig>) => void;
  onTestVoiceTransport: (secrets?: {
    livekitApiSecret?: string;
    pbxSipPassword?: string;
    asteriskAriPassword?: string;
    freeswitchEslPassword?: string;
  }) => Promise<void>;
  onSaveVoiceTransport: (secrets?: {
    livekitApiSecret?: string;
    pbxSipPassword?: string;
    asteriskAriPassword?: string;
    freeswitchEslPassword?: string;
  }) => Promise<void>;
  targetLang: LangCode;
  voiceGender: VoiceGender;
  ttsEnabled: boolean;
  halfDuplexGuard: boolean;
  onSelectVoice: (lang: LangCode, gender: VoiceGender) => void;
  onTestVoice: (lang: LangCode, gender: VoiceGender) => void;
  onToggleTts: () => void;
  onToggleHalfDuplex: () => void;
  health: SubsystemHealth | null;
  sectionOrder: ModelsSectionId[];
  onChangeSectionOrder: (next: ModelsSectionId[]) => void;
  onOpenSettings: () => void;
  onReturnToStudio: () => void;
}

export function ModelsView({
  uiLang,
  userRole,
  aiProvider,
  activeAiModel,
  availableModels,
  providerHints,
  providerBaseUrlsMap,
  fetchingModels,
  aiCheckMessage,
  aiCheckSuccess,
  onSelectProvider,
  onChangeModel,
  onChangeBaseUrl,
  onFetchModels,
  onSaveAiConfig,
  memoryEngine,
  memoryEngineMode,
  memoryExternalUrl,
  memoryNamespace,
  memoryHints,
  memoryCheckMessage,
  memoryCheckOk,
  onSelectMemoryEngine,
  onChangeMemoryMode,
  onChangeMemoryUrl,
  onChangeMemoryNamespace,
  onTestMemoryEngine,
  onSaveMemoryEngine,
  voiceTransportConfig,
  voiceTransportHealth,
  transportCheckMessage,
  transportCheckOk,
  testingTransport,
  onChangeVoiceTransportConfig,
  onTestVoiceTransport,
  onSaveVoiceTransport,
  targetLang,
  voiceGender,
  ttsEnabled,
  halfDuplexGuard,
  onSelectVoice,
  onTestVoice,
  onToggleTts,
  onToggleHalfDuplex,
  health,
  sectionOrder,
  onChangeSectionOrder,
  onOpenSettings,
  onReturnToStudio,
}: ModelsViewProps) {
  const copy = getCopy(uiLang);
  const [showKey, setShowKey] = useState(false);
  const [pendingKeyInput, setPendingKeyInput] = useState("");
  const [savingAi, setSavingAi] = useState(false);
  const [showMemoryKey, setShowMemoryKey] = useState(false);
  const [pendingMemoryKey, setPendingMemoryKey] = useState("");
  const [showLivekitSecret, setShowLivekitSecret] = useState(false);
  const [showPbxPassword, setShowPbxPassword] = useState(false);
  const [showAriPassword, setShowAriPassword] = useState(false);
  const [showEslPassword, setShowEslPassword] = useState(false);
  const [pendingLivekitSecret, setPendingLivekitSecret] = useState("");
  const [pendingPbxPassword, setPendingPbxPassword] = useState("");
  const [pendingAriPassword, setPendingAriPassword] = useState("");
  const [pendingEslPassword, setPendingEslPassword] = useState("");
  const [draggedSection, setDraggedSection] = useState<ModelsSectionId | null>(null);
  const [dragOverSection, setDragOverSection] = useState<ModelsSectionId | null>(null);

  const isCustomOrder = sectionOrder.some(
    (id, idx) => id !== DEFAULT_MODELS_SECTION_ORDER[idx]
  );

  const makeDragHandlers = (id: ModelsSectionId) => ({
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

  const renderSectionOrderButtons = (id: ModelsSectionId) => {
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
      />
    );
  };
  const selectedPreset = PROVIDER_CATALOG[aiProvider];
  const selectedMemPreset = MEMORY_ENGINE_CATALOG[memoryEngine];
  const selectedTransportPreset = VOICE_TRANSPORT_CATALOG[voiceTransportConfig.transport];
  const currentHint = providerHints[aiProvider];
  const currentMemHint = memoryHints[memoryEngine];
  const isSuperadmin = userRole === "superadmin";
  const dropdownModels =
    !activeAiModel || availableModels.includes(activeAiModel)
      ? availableModels
      : [activeAiModel, ...availableModels];

  const handleSave = async () => {
    setSavingAi(true);
    try {
      const ok = await onSaveAiConfig(pendingKeyInput.trim() || undefined);
      if (ok) {
        setPendingKeyInput("");
      }
    } finally {
      setSavingAi(false);
    }
  };

  const handleFetch = async () => {
    await onFetchModels(pendingKeyInput.trim() || undefined);
  };

  const handleSaveMemory = async () => {
    await onSaveMemoryEngine(pendingMemoryKey.trim() || undefined);
    setPendingMemoryKey("");
  };

  const handleTestMemory = async () => {
    await onTestMemoryEngine(pendingMemoryKey.trim() || undefined);
  };

  const handleSaveTransport = async () => {
    await onSaveVoiceTransport({
      livekitApiSecret: pendingLivekitSecret.trim() || undefined,
      pbxSipPassword: pendingPbxPassword.trim() || undefined,
      asteriskAriPassword: pendingAriPassword.trim() || undefined,
      freeswitchEslPassword: pendingEslPassword.trim() || undefined,
    });
    setPendingLivekitSecret("");
    setPendingPbxPassword("");
    setPendingAriPassword("");
    setPendingEslPassword("");
  };

  const handleTestTransport = async () => {
    await onTestVoiceTransport({
      livekitApiSecret: pendingLivekitSecret.trim() || undefined,
      pbxSipPassword: pendingPbxPassword.trim() || undefined,
      asteriskAriPassword: pendingAriPassword.trim() || undefined,
      freeswitchEslPassword: pendingEslPassword.trim() || undefined,
    });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">{copy.nav.modelsHeader}</h1>
          <p className="page-subtitle">
            {copy.models.aiSubtitle}
          </p>
        </div>
        <div className="chips-row">
          {isCustomOrder && (
            <button
              type="button"
              className="m3-btn tonal"
              onClick={() => onChangeSectionOrder([...DEFAULT_MODELS_SECTION_ORDER])}
            >
              <RotateCcw size={14} /> {copy.diagnostics.layoutResetBtn}
            </button>
          )}
          <button type="button" className="m3-btn filled" onClick={onReturnToStudio}>
            <Mic size={16} /> {copy.info.backToHomeBtn}
          </button>
        </div>
      </div>

      {sectionOrder.map((secId) => {
        if (secId === "ai") {
          return (
            <div
              key="mod-sec-ai"
              className={`section-shell ${draggedSection === "ai" ? "dragging" : ""} ${
                dragOverSection === "ai" ? "drag-over" : ""
              }`}
              {...makeDragHandlers("ai")}
            >
              {/* Master-Detail AI Service Configuration */}
              <section className="m3-card">
                <div className="card-header-row">
                  <div>
                    <h2 className="section-heading">{copy.models.aiTitle}</h2>
                    <p className="section-caption">
                      {copy.models.aiSubtitle}
                    </p>
                  </div>
                  <div className="chips-row">
                    {!isSuperadmin && (
                      <span className="m3-badge">
                        <Lock size={13} /> {copy.models.superadminLockNotice}
                      </span>
                    )}
                    {renderSectionOrderButtons("ai")}
                  </div>
                </div>

        <div className="models-master-detail">
          <div className="provider-list" role="listbox" aria-label="AI Providers">
            {(Object.keys(PROVIDER_CATALOG) as AiProviderId[]).map((id) => {
              const p = PROVIDER_CATALOG[id];
              const isSelected = aiProvider === id;
              return (
                <button
                  key={id}
                  type="button"
                  className={`provider-list-item ${isSelected ? "selected" : ""}`}
                  onClick={() => {
                    setPendingKeyInput("");
                    onSelectProvider(id);
                  }}
                >
                  <div>
                    <div className="provider-list-title">{p.label}</div>
                    <div className="provider-list-sub">
                      {p.defaultModels.slice(0, 2).join(", ")}
                    </div>
                  </div>
                  <span className={`m3-badge ${isSelected ? "active-pill" : providerHints[id]?.hasKey ? "ok" : ""}`}>
                    {isSelected
                      ? "Active"
                      : p.isLocal
                        ? "Local"
                        : providerHints[id]?.hasKey
                          ? "Saved"
                          : "API Key"}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="m3-section-block" style={{ padding: "18px 20px", gap: 14 }}>
            <div className="card-header-row">
              <div>
                <h3 style={{ margin: 0, fontSize: "1.02rem" }}>{selectedPreset.label}</h3>
                <p className="section-caption">{selectedPreset.description}</p>
              </div>
              <ShieldCheck size={20} color="var(--md-primary)" />
            </div>

            {fetchingModels ? (
              <SkeletonLines rows={4} />
            ) : (
              <>
                <div className="two-col-fields">
                  <div className="m3-field">
                    <label>{copy.models.modelLabel}</label>
                    <div style={{ display: "flex", gap: 6 }}>
                      <select
                        className="m3-select"
                        disabled={!isSuperadmin}
                        value={activeAiModel || dropdownModels[0] || ""}
                        onChange={(e) => onChangeModel(aiProvider, e.target.value)}
                      >
                        {dropdownModels.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="m3-btn tonal"
                        style={{ minHeight: 38, padding: "0 12px" }}
                        onClick={() => void handleFetch()}
                        disabled={fetchingModels || !isSuperadmin}
                        title={copy.models.refreshModels}
                      >
                        <RefreshCw size={14} /> {copy.models.refreshModels}
                      </button>
                    </div>
                  </div>

                  {aiProvider !== "local_nllb" ? (
                    <div className="m3-field">
                      <label>{copy.models.baseUrlLabel}</label>
                      <input
                        className="m3-input"
                        disabled={!isSuperadmin}
                        value={
                          providerBaseUrlsMap[aiProvider] ?? selectedPreset.defaultBaseUrl ?? ""
                        }
                        onChange={(e) => onChangeBaseUrl(aiProvider, e.target.value)}
                        placeholder={selectedPreset.defaultBaseUrl ?? "https://"}
                      />
                    </div>
                  ) : (
                    <div className="m3-field">
                      <label>Offline Runtime</label>
                      <input
                        className="m3-input"
                        disabled
                        value="Local ONNX NLLB-200 + whisper.cpp + Piper"
                      />
                    </div>
                  )}
                </div>

                <div className="two-col-fields">
                  <div className="m3-field">
                    <label>
                      <KeyRound size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                      {selectedPreset.requiresApiKey
                        ? currentHint?.hasKey
                          ? `${copy.models.apiKeyLabel} (${currentHint.maskedHint})`
                          : `${copy.models.apiKeyLabel} (${selectedPreset.label})`
                        : copy.models.apiKeyLabel}
                    </label>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input
                        type={showKey ? "text" : "password"}
                        className="m3-input"
                        disabled={!isSuperadmin}
                        value={pendingKeyInput}
                        onChange={(e) => setPendingKeyInput(e.target.value)}
                        placeholder={
                          selectedPreset.requiresApiKey
                            ? currentHint?.hasKey
                              ? copy.models.keepSavedKey
                              : copy.models.pasteApiKey
                            : copy.models.keepSavedKey
                        }
                      />
                      <button
                        type="button"
                        className="m3-btn m3-icon-btn"
                        onClick={() => setShowKey((v) => !v)}
                        aria-label={showKey ? "Hide API key" : "Show API key"}
                      >
                        <span key={String(showKey)} className="icon-swap">
                          {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                        </span>
                      </button>
                    </div>
                  </div>

                  <div className="m3-field">
                    <label>Custom Model Identifier</label>
                    <input
                      className="m3-input"
                      disabled={!isSuperadmin}
                      value={activeAiModel}
                      onChange={(e) => onChangeModel(aiProvider, e.target.value)}
                      placeholder="Type any model identifier"
                    />
                  </div>
                </div>
              </>
            )}

            <div className="card-header-row" style={{ marginTop: 4 }}>
              <div>
                {aiCheckMessage ? (
                  <span className={`m3-badge ${aiCheckSuccess ? "ok" : "primary"}`}>
                    {aiCheckSuccess && <SuccessCheck size={15} />}
                    {aiCheckMessage}
                  </span>
                ) : (
                  <span className="section-caption">
                    Paste your API key and click Save and Activate (or Fetch to load live models).
                  </span>
                )}
              </div>
              <button
                type="button"
                className="m3-btn filled"
                disabled={!isSuperadmin || savingAi}
                onClick={() => void handleSave()}
              >
                {savingAi ? copy.models.checking : copy.models.saveActivateBtn}
              </button>
            </div>
          </div>
        </div>
      </section>
            </div>
          );
        }

        if (secId === "memory") {
          return (
            <div
              key="mod-sec-memory"
              className={`section-shell ${draggedSection === "memory" ? "dragging" : ""} ${
                dragOverSection === "memory" ? "drag-over" : ""
              }`}
              {...makeDragHandlers("memory")}
            >
              {/* Free MIT Open-Source Memory Engine Switcher */}
              <section className="m3-card">
                <div className="card-header-row">
                  <div>
                    <h2 className="section-heading">
                      <Database size={16} style={{ verticalAlign: "middle", marginRight: 6 }} />
                      {copy.models.memTitle}
                    </h2>
                    <p className="section-caption">
                      {copy.models.memSubtitle}
                    </p>
                  </div>
                  <div className="chips-row">
                    <span className="m3-badge ok">{selectedMemPreset.license}</span>
                    {renderSectionOrderButtons("memory")}
                  </div>
                </div>

        <div className="models-master-detail">
          <div className="provider-list" role="listbox" aria-label="Memory Engines">
            {(Object.keys(MEMORY_ENGINE_CATALOG) as MemoryEngineId[]).map((id) => {
              const m = MEMORY_ENGINE_CATALOG[id];
              const isSelected = memoryEngine === id;
              return (
                <button
                  key={id}
                  type="button"
                  className={`provider-list-item ${isSelected ? "selected" : ""}`}
                  onClick={() => onSelectMemoryEngine(id)}
                >
                  <div>
                    <div className="provider-list-title">{m.label}</div>
                    <div className="provider-list-sub">{m.tagline}</div>
                  </div>
                  <span className={`m3-badge ${isSelected ? "active-pill" : ""}`}>
                    {isSelected ? "Active" : "Free MIT"}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="m3-section-block" style={{ padding: "18px 20px", gap: 14 }}>
            <div className="card-header-row">
              <div>
                <h3 style={{ margin: 0, fontSize: "1.02rem" }}>{selectedMemPreset.label}</h3>
                <p className="section-caption">{selectedMemPreset.description}</p>
              </div>
              <span className="m3-badge primary">{selectedMemPreset.license}</span>
            </div>

            <div className="chips-row">
              {selectedMemPreset.features.map((feat) => (
                <span key={feat} className="m3-badge">
                  {feat}
                </span>
              ))}
            </div>

            <div className="two-col-fields">
              <div className="m3-field">
                <label>{copy.models.memActiveMode}</label>
                <select
                  className="m3-select"
                  disabled={!isSuperadmin}
                  value={memoryEngineMode}
                  onChange={(e) => onChangeMemoryMode(e.target.value as MemoryEngineMode)}
                >
                  <option value="embedded">{copy.models.memLocalMit}</option>
                  <option value="external_local">
                    {copy.models.memExternalServer}
                  </option>
                </select>
              </div>

              <div className="m3-field">
                <label>{copy.models.memExternalUrl}</label>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    className="m3-input"
                    disabled={!isSuperadmin || memoryEngineMode === "embedded"}
                    value={memoryExternalUrl}
                    onChange={(e) => onChangeMemoryUrl(e.target.value)}
                    placeholder={
                      selectedMemPreset.defaultCloudUrl ??
                      selectedMemPreset.defaultExternalUrl
                    }
                  />
                  {memoryEngineMode === "external_local" && (
                    <button
                      type="button"
                      className="m3-btn tonal"
                      style={{ minHeight: 38, padding: "0 12px" }}
                      disabled={!isSuperadmin}
                      onClick={() => void handleTestMemory()}
                    >
                      <RefreshCw size={14} /> {copy.models.memTestBtn}
                    </button>
                  )}
                </div>
                {selectedMemPreset.defaultCloudUrl && (
                  <div className="chips-row" style={{ marginTop: 6 }}>
                    <button
                      type="button"
                      className={`m3-btn ${memoryExternalUrl === selectedMemPreset.defaultCloudUrl && memoryEngineMode === "external_local" ? "tonal" : "outlined"}`}
                      style={{ minHeight: 28, fontSize: "0.74rem", padding: "2px 10px" }}
                      disabled={!isSuperadmin}
                      onClick={() => {
                        onChangeMemoryMode("external_local");
                        onChangeMemoryUrl(selectedMemPreset.defaultCloudUrl!);
                      }}
                    >
                      Cloud API ({selectedMemPreset.defaultCloudUrl.replace(/^https?:\/\//, "")})
                    </button>
                    <button
                      type="button"
                      className={`m3-btn ${memoryExternalUrl === selectedMemPreset.defaultExternalUrl && memoryEngineMode === "external_local" ? "tonal" : "outlined"}`}
                      style={{ minHeight: 28, fontSize: "0.74rem", padding: "2px 10px" }}
                      disabled={!isSuperadmin}
                      onClick={() => {
                        onChangeMemoryMode("external_local");
                        onChangeMemoryUrl(selectedMemPreset.defaultExternalUrl);
                      }}
                    >
                      Local Self-Hosted ({selectedMemPreset.defaultExternalUrl.replace(/^https?:\/\//, "")})
                    </button>
                  </div>
                )}
              </div>
            </div>

            {(selectedMemPreset.supportsApiKey || memoryEngineMode === "external_local") && (
              <div className="two-col-fields">
                <div className="m3-field">
                  <label>
                    <KeyRound size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                    {selectedMemPreset.label} API Key
                    {currentMemHint?.hasKey && (
                      <span className="m3-badge ok" style={{ marginLeft: 8 }}>
                        <ShieldCheck size={12} /> Saved: {currentMemHint.maskedHint}
                      </span>
                    )}
                  </label>
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      className="m3-input"
                      type={showMemoryKey ? "text" : "password"}
                      disabled={!isSuperadmin}
                      value={pendingMemoryKey}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPendingMemoryKey(val);
                        if (val.trim() && memoryEngineMode === "embedded") {
                          onChangeMemoryMode("external_local");
                          if (
                            selectedMemPreset.defaultCloudUrl &&
                            memoryExternalUrl === selectedMemPreset.defaultExternalUrl
                          ) {
                            onChangeMemoryUrl(selectedMemPreset.defaultCloudUrl);
                          }
                        }
                      }}
                      placeholder={
                        currentMemHint?.hasKey
                          ? "Leave blank to keep stored AES-256-GCM key..."
                          : selectedMemPreset.supportsApiKey
                            ? "sm_... (stored encrypted in SQLite)"
                            : "Optional Bearer token..."
                      }
                    />
                    <button
                      type="button"
                      className="m3-btn outlined"
                      style={{ minHeight: 38, padding: "0 10px" }}
                      onClick={() => setShowMemoryKey((v) => !v)}
                      title={showMemoryKey ? "Hide API Key" : "Show API Key"}
                    >
                      {showMemoryKey ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <div className="m3-field">
                  <label>{copy.models.memNamespace}</label>
                  <input
                    className="m3-input"
                    disabled={!isSuperadmin}
                    value={memoryNamespace}
                    onChange={(e) => onChangeMemoryNamespace(e.target.value)}
                    placeholder="default"
                  />
                </div>
              </div>
            )}

            <div className="card-header-row">
              <div>
                {memoryCheckMessage ? (
                  <span className={`m3-badge ${memoryCheckOk ? "ok" : "primary"}`}>
                    {memoryCheckOk && <SuccessCheck size={15} />}
                    {memoryCheckMessage}
                  </span>
                ) : (
                  <span className="section-caption">
                    {copy.models.memNote}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="m3-btn filled"
                disabled={!isSuperadmin}
                onClick={() => void handleSaveMemory()}
              >
                {copy.models.memSaveBtn}
              </button>
            </div>
          </div>
        </div>
      </section>
            </div>
          );
        }

        if (secId === "transport") {
          return (
            <div
              key="mod-sec-transport"
              className={`section-shell ${draggedSection === "transport" ? "dragging" : ""} ${
                dragOverSection === "transport" ? "drag-over" : ""
              }`}
              {...makeDragHandlers("transport")}
            >
              {/* Voice Transport & SIP / PBX Switcher */}
              <section className="m3-card">
                <div className="card-header-row">
                  <div>
                    <h2 className="section-heading">
                      <PhoneCall size={16} style={{ verticalAlign: "middle", marginRight: 6 }} />
                      {copy.models.transportTitle}
                    </h2>
                    <p className="section-caption">
                      {copy.models.transportSubtitle}
                    </p>
                  </div>
                  <div className="chips-row">
                    <span className="m3-badge ok">{selectedTransportPreset.license}</span>
                    {renderSectionOrderButtons("transport")}
                  </div>
                </div>

        <div className="models-master-detail">
          <div className="provider-list" role="listbox" aria-label="Voice Transports">
            {(Object.keys(VOICE_TRANSPORT_CATALOG) as VoiceTransportId[]).map((id) => {
              const t = VOICE_TRANSPORT_CATALOG[id];
              const isSelected = voiceTransportConfig.transport === id;
              return (
                <button
                  key={id}
                  type="button"
                  className={`provider-list-item ${isSelected ? "selected" : ""}`}
                  onClick={() => onChangeVoiceTransportConfig({ transport: id })}
                >
                  <div>
                    <div className="provider-list-title">{t.label}</div>
                    <div className="provider-list-sub">{t.tagline}</div>
                  </div>
                  <span className={`m3-badge ${isSelected ? "active-pill" : ""}`}>
                    {isSelected ? "Active" : t.supportsSip ? "SIP" : "Studio"}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="m3-section-block" style={{ padding: "18px 20px", gap: 14 }}>
            <div className="card-header-row">
              <div>
                <h3 style={{ margin: 0, fontSize: "1.02rem" }}>{selectedTransportPreset.label}</h3>
                <p className="section-caption">{selectedTransportPreset.description}</p>
              </div>
              <div className="chips-row">
                <span
                  className={`m3-badge ${voiceTransportHealth?.livekit.ok ? "ok" : ""}`}
                  title={voiceTransportHealth?.livekit.detail}
                >
                  LiveKit {voiceTransportHealth?.livekit.ok ? "Connected" : "Offline"}
                </span>
                <span
                  className={`m3-badge ${voiceTransportHealth?.sipBridge.ok ? "ok" : ""}`}
                  title={voiceTransportHealth?.sipBridge.detail}
                >
                  SIP Bridge {voiceTransportHealth?.sipBridge.ok ? "Ready" : "Offline"}
                </span>
                <span
                  className={`m3-badge ${voiceTransportHealth?.pbxRegistered.ok ? "ok" : ""}`}
                  title={voiceTransportHealth?.pbxRegistered.detail}
                >
                  PBX Registered {voiceTransportHealth?.pbxRegistered.ok ? "Yes" : "No"}
                </span>
              </div>
            </div>

            <div className="two-col-fields">
              <div className="m3-field">
                <label>{copy.models.transportEngineLabel}</label>
                <select
                  className="m3-select"
                  disabled={!isSuperadmin}
                  value={voiceTransportConfig.transport}
                  onChange={(e) =>
                    onChangeVoiceTransportConfig({
                      transport: e.target.value as VoiceTransportId,
                    })
                  }
                >
                  {(Object.keys(VOICE_TRANSPORT_CATALOG) as VoiceTransportId[]).map((id) => (
                    <option key={id} value={id}>
                      {VOICE_TRANSPORT_CATALOG[id].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="m3-field">
                <label>{copy.models.codecLabel}</label>
                <select
                  className="m3-select"
                  disabled={!isSuperadmin}
                  value={voiceTransportConfig.codecPreference}
                  onChange={(e) =>
                    onChangeVoiceTransportConfig({
                      codecPreference: e.target.value as TelephonyCodec,
                    })
                  }
                >
                  <option value="opus">Opus 48 kHz (WebRTC &amp; SIP Broadband)</option>
                  <option value="pcmu">G.711 PCMU 8 kHz (PSTN / Asterisk u-law)</option>
                  <option value="pcma">G.711 PCMA 8 kHz (PSTN / FreePBX A-law)</option>
                  <option value="pcm16">Linear PCM 16 kHz</option>
                </select>
              </div>
            </div>

            {voiceTransportConfig.transport === "opensips" && (
              <div className="m3-field">
                <label>{copy.models.opensipsMiUrl}</label>
                <input
                  className="m3-input"
                  disabled={!isSuperadmin}
                  value={voiceTransportConfig.opensipsMiUrl}
                  onChange={(e) =>
                    onChangeVoiceTransportConfig({ opensipsMiUrl: e.target.value })
                  }
                  placeholder="http://127.0.0.1:8888/mi"
                />
              </div>
            )}

            {(voiceTransportConfig.transport === "livekit" ||
              voiceTransportConfig.transport === "opensips") && (
              <>
                <div className="three-col-fields">
                  <div className="m3-field">
                    <label>LiveKit Server URL</label>
                    <input
                      className="m3-input"
                      disabled={!isSuperadmin}
                      value={voiceTransportConfig.livekitUrl}
                      onChange={(e) =>
                        onChangeVoiceTransportConfig({ livekitUrl: e.target.value })
                      }
                      placeholder="ws://127.0.0.1:7880"
                    />
                  </div>
                  <div className="m3-field">
                    <label>LiveKit API Key</label>
                    <input
                      className="m3-input"
                      disabled={!isSuperadmin}
                      value={voiceTransportConfig.livekitApiKey}
                      onChange={(e) =>
                        onChangeVoiceTransportConfig({ livekitApiKey: e.target.value })
                      }
                      placeholder="devkey"
                    />
                  </div>
                  <div className="m3-field">
                    <label>
                      {voiceTransportConfig.hasLivekitSecret
                        ? `LiveKit API Secret (${voiceTransportConfig.livekitSecretHint})`
                        : "LiveKit API Secret"}
                    </label>
                    <div style={{ display: "flex", gap: 6 }}>
                      <input
                        type={showLivekitSecret ? "text" : "password"}
                        className="m3-input"
                        disabled={!isSuperadmin}
                        value={pendingLivekitSecret}
                        onChange={(e) => setPendingLivekitSecret(e.target.value)}
                        placeholder={
                          voiceTransportConfig.hasLivekitSecret
                            ? copy.models.keepSavedKey
                            : "secret"
                        }
                      />
                      <button
                        type="button"
                        className="m3-btn m3-icon-btn"
                        onClick={() => setShowLivekitSecret((v) => !v)}
                        aria-label={showLivekitSecret ? "Hide LiveKit secret" : "Show LiveKit secret"}
                      >
                        <span key={String(showLivekitSecret)} className="icon-swap">
                          {showLivekitSecret ? <EyeOff size={15} /> : <Eye size={15} />}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}

            {voiceTransportConfig.transport === "asterisk" && (
              <div className="two-col-fields">
                <div className="m3-field">
                  <label>{copy.models.asteriskAudioSocketPort}</label>
                  <input
                    type="number"
                    className="m3-input"
                    disabled={!isSuperadmin}
                    value={voiceTransportConfig.asteriskAudiosocketPort ?? 9092}
                    onChange={(e) =>
                      onChangeVoiceTransportConfig({
                        asteriskAudiosocketPort: Number(e.target.value) || 9092,
                      })
                    }
                    placeholder="9092"
                  />
                </div>
                <div className="m3-field">
                  <label>{copy.models.asteriskAriUrl}</label>
                  <input
                    className="m3-input"
                    disabled={!isSuperadmin}
                    value={voiceTransportConfig.asteriskAriUrl}
                    onChange={(e) =>
                      onChangeVoiceTransportConfig({ asteriskAriUrl: e.target.value })
                    }
                    placeholder="http://127.0.0.1:8088/ari"
                  />
                </div>
                <div className="m3-field">
                  <label>{copy.models.asteriskAriUser}</label>
                  <input
                    className="m3-input"
                    disabled={!isSuperadmin}
                    value={voiceTransportConfig.asteriskAriUsername}
                    onChange={(e) =>
                      onChangeVoiceTransportConfig({ asteriskAriUsername: e.target.value })
                    }
                    placeholder="asterisk"
                  />
                </div>
                <div className="m3-field">
                  <label>
                    <KeyRound size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                    {voiceTransportConfig.hasAsteriskAriPassword
                      ? `${copy.models.asteriskAriPass} (${voiceTransportConfig.asteriskAriPasswordHint})`
                      : copy.models.asteriskAriPass}
                  </label>
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      type={showAriPassword ? "text" : "password"}
                      className="m3-input"
                      disabled={!isSuperadmin}
                      value={pendingAriPassword}
                      onChange={(e) => setPendingAriPassword(e.target.value)}
                      placeholder={
                        voiceTransportConfig.hasAsteriskAriPassword
                          ? copy.models.keepSavedKey
                          : "ARI secret"
                      }
                    />
                    <button
                      type="button"
                      className="m3-btn m3-icon-btn"
                      onClick={() => setShowAriPassword((v) => !v)}
                      aria-label="Toggle ARI password"
                    >
                      {showAriPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {voiceTransportConfig.transport === "freeswitch" && (
              <div className="three-col-fields">
                <div className="m3-field">
                  <label>{copy.models.freeswitchEslHost}</label>
                  <input
                    className="m3-input"
                    disabled={!isSuperadmin}
                    value={voiceTransportConfig.freeswitchEslHost}
                    onChange={(e) =>
                      onChangeVoiceTransportConfig({ freeswitchEslHost: e.target.value })
                    }
                    placeholder="127.0.0.1"
                  />
                </div>
                <div className="m3-field">
                  <label>{copy.models.freeswitchEslPort}</label>
                  <input
                    type="number"
                    className="m3-input"
                    disabled={!isSuperadmin}
                    value={voiceTransportConfig.freeswitchEslPort}
                    onChange={(e) =>
                      onChangeVoiceTransportConfig({
                        freeswitchEslPort: Number(e.target.value) || 8021,
                      })
                    }
                    placeholder="8021"
                  />
                </div>
                <div className="m3-field">
                  <label>
                    <KeyRound size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                    {voiceTransportConfig.hasFreeswitchEslPassword
                      ? `${copy.models.freeswitchEslPass} (${voiceTransportConfig.freeswitchEslPasswordHint})`
                      : copy.models.freeswitchEslPass}
                  </label>
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      type={showEslPassword ? "text" : "password"}
                      className="m3-input"
                      disabled={!isSuperadmin}
                      value={pendingEslPassword}
                      onChange={(e) => setPendingEslPassword(e.target.value)}
                      placeholder={
                        voiceTransportConfig.hasFreeswitchEslPassword
                          ? copy.models.keepSavedKey
                          : "ClueCon"
                      }
                    />
                    <button
                      type="button"
                      className="m3-btn m3-icon-btn"
                      onClick={() => setShowEslPassword((v) => !v)}
                      aria-label="Toggle ESL password"
                    >
                      {showEslPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {voiceTransportConfig.transport === "pipecat" && (
              <div className="m3-field">
                <label>Pipecat WebSocket / WebRTC URL</label>
                <input
                  className="m3-input"
                  disabled={!isSuperadmin}
                  value={voiceTransportConfig.pipecatUrl}
                  onChange={(e) =>
                    onChangeVoiceTransportConfig({ pipecatUrl: e.target.value })
                  }
                  placeholder="ws://127.0.0.1:8765"
                />
              </div>
            )}

            {voiceTransportConfig.transport === "jambonz" && (
              <div className="m3-field">
                <label>Jambonz / FreeSWITCH WebSocket URL</label>
                <input
                  className="m3-input"
                  disabled={!isSuperadmin}
                  value={voiceTransportConfig.jambonzWsUrl}
                  onChange={(e) =>
                    onChangeVoiceTransportConfig({ jambonzWsUrl: e.target.value })
                  }
                  placeholder="ws://127.0.0.1:3001"
                />
              </div>
            )}

            {voiceTransportConfig.transport !== "browser_ws" && (
              <div className="three-col-fields">
                <div className="m3-field">
                  <label>PBX SIP Domain / Host</label>
                  <input
                    className="m3-input"
                    disabled={!isSuperadmin}
                    value={voiceTransportConfig.pbxSipDomain}
                    onChange={(e) =>
                      onChangeVoiceTransportConfig({ pbxSipDomain: e.target.value })
                    }
                    placeholder="pbx.local or 192.168.1.50"
                  />
                </div>
                <div className="m3-field">
                  <label>PBX SIP Username</label>
                  <input
                    className="m3-input"
                    disabled={!isSuperadmin}
                    value={voiceTransportConfig.pbxSipUsername}
                    onChange={(e) =>
                      onChangeVoiceTransportConfig({ pbxSipUsername: e.target.value })
                    }
                    placeholder="voicerag-trunk"
                  />
                </div>
                <div className="m3-field">
                  <label>
                    <KeyRound size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                    {voiceTransportConfig.hasPbxPassword
                      ? `SIP Password (${voiceTransportConfig.pbxPasswordHint})`
                      : "PBX SIP Password"}
                  </label>
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      type={showPbxPassword ? "text" : "password"}
                      className="m3-input"
                      disabled={!isSuperadmin}
                      value={pendingPbxPassword}
                      onChange={(e) => setPendingPbxPassword(e.target.value)}
                      placeholder={
                        voiceTransportConfig.hasPbxPassword
                          ? "Encrypted in SQLite; enter new to replace"
                          : "PBX SIP secret"
                      }
                    />
                    <button
                      type="button"
                      className="m3-btn m3-icon-btn"
                      onClick={() => setShowPbxPassword((v) => !v)}
                      aria-label={showPbxPassword ? "Hide SIP password" : "Show SIP password"}
                    >
                      <span key={String(showPbxPassword)} className="icon-swap">
                        {showPbxPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {voiceTransportConfig.transport !== "browser_ws" && (
              <div className="three-col-fields">
                <div className="m3-field">
                  <label>Fallback Human Extension</label>
                  <input
                    className="m3-input"
                    disabled={!isSuperadmin}
                    value={voiceTransportConfig.pbxFallbackExtension}
                    onChange={(e) =>
                      onChangeVoiceTransportConfig({
                        pbxFallbackExtension: e.target.value,
                      })
                    }
                    placeholder="100"
                  />
                </div>
                <div className="m3-field">
                  <label>SIP Signaling Port</label>
                  <input
                    type="number"
                    className="m3-input"
                    disabled={!isSuperadmin}
                    value={voiceTransportConfig.sipPort}
                    onChange={(e) =>
                      onChangeVoiceTransportConfig({
                        sipPort: Number(e.target.value) || 5060,
                      })
                    }
                    placeholder="5060"
                  />
                </div>
                <div className="m3-field">
                  <label>RTP Media Port Range</label>
                  <input
                    className="m3-input"
                    disabled={!isSuperadmin}
                    value={voiceTransportConfig.sipRtpPortRange}
                    onChange={(e) =>
                      onChangeVoiceTransportConfig({ sipRtpPortRange: e.target.value })
                    }
                    placeholder="10000-20000"
                  />
                </div>
              </div>
            )}

            <div className="card-header-row" style={{ marginTop: 4 }}>
              <div>
                {transportCheckMessage ? (
                  <span className={`m3-badge ${transportCheckOk ? "ok" : "primary"}`}>
                    {transportCheckOk && <SuccessCheck size={15} />}
                    {transportCheckMessage}
                  </span>
                ) : (
                  <span className="section-caption">
                    {copy.models.browserWsStayActive}
                  </span>
                )}
              </div>
              <div className="chips-row">
                <button
                  type="button"
                  className="m3-btn tonal"
                  disabled={!isSuperadmin || testingTransport}
                  onClick={() => void handleTestTransport()}
                >
                  <RefreshCw size={14} />{" "}
                  {testingTransport ? copy.models.testingBtn : copy.models.testConnectionBtn}
                </button>
                <button
                  type="button"
                  className="m3-btn filled"
                  disabled={!isSuperadmin}
                  onClick={() => void handleSaveTransport()}
                >
                  {copy.models.saveTransportBtn}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
            </div>
          );
        }

        return (
          <div
            key="mod-sec-voices"
            className={`section-shell ${draggedSection === "voices" ? "dragging" : ""} ${
              dragOverSection === "voices" ? "drag-over" : ""
            }`}
            {...makeDragHandlers("voices")}
          >
            {/* Voice Models and Speech Engines */}
            <section className="m3-card">
              <div className="card-header-row">
                <div>
                  <h2 className="section-heading">{copy.models.voicesTitle}</h2>
                  <p className="section-caption">
                    {copy.models.voicesSubtitle}
                  </p>
                </div>
                <div className="chips-row">
                  <button type="button" className="m3-btn tonal" onClick={onOpenSettings}>
                    {copy.nav.settings} (Downloads)
                  </button>
                  <button type="button" className="m3-btn" onClick={onToggleTts}>
                    <span key={String(ttsEnabled)} className="icon-swap">
                      {ttsEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
                    </span>
                    <TextSwap text={ttsEnabled ? copy.studio.ttsOn : copy.studio.ttsMuted} />
                  </button>
                  <button type="button" className="m3-btn" onClick={onToggleHalfDuplex}>
                    <TextSwap
                      text={halfDuplexGuard ? copy.studio.echoGuardOn : copy.studio.fullDuplex}
                    />
                  </button>
                  {renderSectionOrderButtons("voices")}
                </div>
              </div>

        <div className="voice-models-grid">
          {LANG_OPTIONS.map((lang) => {
            const voiceStatus = health?.ttsVoices?.[lang.code];
            return (
              <div key={lang.code} className="m3-section-block">
                <div className="card-header-row">
                  <strong>{lang.label}</strong>
                  {targetLang === lang.code && (
                    <span className="m3-badge active-pill">Target</span>
                  )}
                </div>

                {(["female", "male"] as VoiceGender[]).map((gender) => {
                  const ready = voiceStatus?.[gender] ?? false;
                  const isActiveVoice = targetLang === lang.code && voiceGender === gender;
                  return (
                    <div
                      key={gender}
                      className="card-header-row"
                      style={{
                        background: isActiveVoice
                          ? "var(--md-primary-container)"
                          : "var(--md-surface)",
                        border: "1px solid var(--md-outline-variant)",
                        borderRadius: 12,
                        padding: "9px 11px",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <CheckCircle2
                          size={15}
                          color={ready ? "var(--md-primary)" : "var(--md-outline)"}
                        />
                        <div>
                          <div style={{ fontSize: "0.86rem", fontWeight: 600 }}>
                            {VOICE_PERSONA_LABELS[lang.code][gender].full}
                          </div>
                          <div className="section-caption" style={{ fontSize: "0.78rem" }}>
                            {ready ? copy.models.onnxLoaded : copy.models.initializing}
                          </div>
                        </div>
                      </div>
                      <div className="chips-row">
                        <button
                          type="button"
                          className={`m3-btn ${isActiveVoice ? "filled" : ""}`}
                          style={{ minHeight: 30, padding: "0 10px", fontSize: "0.78rem" }}
                          onClick={() => onSelectVoice(lang.code, gender)}
                        >
                          {isActiveVoice ? copy.models.selectedBtn : copy.models.useBtn}
                        </button>
                        <button
                          type="button"
                          className="m3-btn tonal"
                          style={{ minHeight: 30, padding: "0 10px", fontSize: "0.78rem" }}
                          onClick={() => onTestVoice(lang.code, gender)}
                        >
                          {copy.models.testVoiceBtn}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        <div className="health-pills-row">
          <span className={`m3-badge ${health?.vad ? "ok" : ""}`}>
            Silero VAD: {health?.vad ? "ONNX" : "RMS"}
          </span>
          <span className={`m3-badge ${health?.whisperSi === "ready" ? "ok" : ""}`}>
            Whisper Sinhala: {health?.whisperSi ?? "checking"}
          </span>
          <span className={`m3-badge ${health?.whisperTa === "ready" ? "ok" : ""}`}>
            Whisper Tamil: {health?.whisperTa ?? "checking"}
          </span>
          <span className="m3-badge ok">
            Whisper English: {health?.whisperEn ?? "shared"}
          </span>
          <span className={`m3-badge ${health?.nllb ? "ok" : ""}`}>
            NLLB-200 600M: {health?.nllb ? "Ready" : "Not Downloaded"}
          </span>
          <span className={`m3-badge ${health?.mcp ? "ok" : "err"}`}>
            Memory ({health?.memoryEngine ?? memoryEngine}): {health?.mcp ? "Ready" : "Offline"}
          </span>
        </div>
      </section>
          </div>
        );
      })}
    </div>
  );
}
