import { useState } from "react";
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
  type UserRole,
  type VoiceGender,
  type VoiceTransportHealth,
  type VoiceTransportId,
  type VoiceTransportPublicConfig,
} from "@voice-rag/shared";
import { LANG_OPTIONS, VOICE_PERSONA_LABELS } from "../lib/ui-types.js";
import { SkeletonLines, SuccessCheck, TextSwap } from "./MotionPrimitives.js";

export interface ProviderCredentialHint {
  hasKey: boolean;
  maskedHint: string;
  baseUrl?: string;
  model?: string;
}

interface ModelsViewProps {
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
  onSaveAiConfig: (pendingApiKey?: string) => Promise<void>;
  memoryEngine: MemoryEngineId;
  memoryEngineMode: MemoryEngineMode;
  memoryExternalUrl: string;
  memoryCheckMessage: string | null;
  memoryCheckOk: boolean;
  onSelectMemoryEngine: (engine: MemoryEngineId) => void;
  onChangeMemoryMode: (mode: MemoryEngineMode) => void;
  onChangeMemoryUrl: (url: string) => void;
  onTestMemoryEngine: () => Promise<void>;
  onSaveMemoryEngine: () => Promise<void>;
  voiceTransportConfig: VoiceTransportPublicConfig;
  voiceTransportHealth: VoiceTransportHealth | null;
  transportCheckMessage: string | null;
  transportCheckOk: boolean;
  testingTransport: boolean;
  onChangeVoiceTransportConfig: (patch: Partial<VoiceTransportPublicConfig>) => void;
  onTestVoiceTransport: (secrets?: {
    livekitApiSecret?: string;
    pbxSipPassword?: string;
  }) => Promise<void>;
  onSaveVoiceTransport: (secrets?: {
    livekitApiSecret?: string;
    pbxSipPassword?: string;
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
  onReturnToStudio: () => void;
}

export function ModelsView({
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
  memoryCheckMessage,
  memoryCheckOk,
  onSelectMemoryEngine,
  onChangeMemoryMode,
  onChangeMemoryUrl,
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
  onReturnToStudio,
}: ModelsViewProps) {
  const [showKey, setShowKey] = useState(false);
  const [pendingKeyInput, setPendingKeyInput] = useState("");
  const [showLivekitSecret, setShowLivekitSecret] = useState(false);
  const [showPbxPassword, setShowPbxPassword] = useState(false);
  const [pendingLivekitSecret, setPendingLivekitSecret] = useState("");
  const [pendingPbxPassword, setPendingPbxPassword] = useState("");
  const selectedPreset = PROVIDER_CATALOG[aiProvider];
  const selectedMemPreset = MEMORY_ENGINE_CATALOG[memoryEngine];
  const selectedTransportPreset = VOICE_TRANSPORT_CATALOG[voiceTransportConfig.transport];
  const currentHint = providerHints[aiProvider];
  const isSuperadmin = userRole === "superadmin";

  const handleSave = async () => {
    await onSaveAiConfig(pendingKeyInput.trim() || undefined);
    setPendingKeyInput("");
  };

  const handleFetch = async () => {
    await onFetchModels(pendingKeyInput.trim() || undefined);
  };

  const handleSaveTransport = async () => {
    await onSaveVoiceTransport({
      livekitApiSecret: pendingLivekitSecret.trim() || undefined,
      pbxSipPassword: pendingPbxPassword.trim() || undefined,
    });
    setPendingLivekitSecret("");
    setPendingPbxPassword("");
  };

  const handleTestTransport = async () => {
    await onTestVoiceTransport({
      livekitApiSecret: pendingLivekitSecret.trim() || undefined,
      pbxSipPassword: pendingPbxPassword.trim() || undefined,
    });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">AI Providers and Voice Models</h1>
          <p className="page-subtitle">
            Switch between Cloud APIs (Gemini, Claude, OpenAI, Grok, Custom) or offline Local AI.
          </p>
        </div>
        <button type="button" className="m3-btn filled" onClick={onReturnToStudio}>
          <Mic size={16} /> Return to Voice RAG Bot
        </button>
      </div>

      {/* Master-Detail AI Service Configuration (Zero Numbered Heading) */}
      <section className="m3-card">
        <div className="card-header-row">
          <div>
            <h2 className="section-heading">AI Service and Model Configuration</h2>
            <p className="section-caption">
              API keys are encrypted on the server and never stored in browser storage.
            </p>
          </div>
          {!isSuperadmin && (
            <span className="m3-badge">
              <Lock size={13} /> Admin access required to modify server keys
            </span>
          )}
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
                  <span className={`m3-badge ${isSelected ? "active-pill" : ""}`}>
                    {isSelected ? "Active" : p.isLocal ? "Local" : "API Key"}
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
                    <label>Select Model</label>
                    <div style={{ display: "flex", gap: 6 }}>
                      <select
                        className="m3-select"
                        disabled={!isSuperadmin}
                        value={
                          availableModels.includes(activeAiModel)
                            ? activeAiModel
                            : availableModels[0] ?? ""
                        }
                        onChange={(e) => onChangeModel(aiProvider, e.target.value)}
                      >
                        {availableModels.map((m) => (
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
                        title="Fetch latest models from provider API"
                      >
                        <RefreshCw size={14} /> Fetch
                      </button>
                    </div>
                  </div>

                  {aiProvider !== "local_nllb" ? (
                    <div className="m3-field">
                      <label>Endpoint URL</label>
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
                          ? `Replace API Key (Stored: ${currentHint.maskedHint})`
                          : `Enter API Key (${selectedPreset.label})`
                        : "API Key (Optional for Local AI)"}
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
                              ? "Key stored encrypted on server; enter new key to replace"
                              : "Paste API key to store encrypted on server"
                            : "Not required for local engines"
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
                  <span className="m3-badge primary">
                    {aiCheckSuccess && <SuccessCheck size={15} />}
                    {aiCheckMessage}
                  </span>
                ) : (
                  <span className="section-caption">
                    Click Fetch to query models directly from the server using your encrypted key.
                  </span>
                )}
              </div>
              <button
                type="button"
                className="m3-btn filled"
                disabled={!isSuperadmin}
                onClick={() => void handleSave()}
              >
                Save and Activate
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Free MIT Open-Source Memory Engine Switcher (OpenViking | Hindsight | Supermemory) */}
      <section className="m3-card">
        <div className="card-header-row">
          <div>
            <h2 className="section-heading">
              <Database size={16} style={{ verticalAlign: "middle", marginRight: 6 }} />
              Free MIT Memory &amp; RAG Engine
            </h2>
            <p className="section-caption">
              Choose between OpenViking, Hindsight, or Supermemory — all run 100% free &amp; offline
              under open-source MIT architecture with optional local self-hosted Docker bridges.
            </p>
          </div>
          <span className="m3-badge ok">{selectedMemPreset.license}</span>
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
                <label>Runtime Mode (Free MIT Open Source)</label>
                <select
                  className="m3-select"
                  disabled={!isSuperadmin}
                  value={memoryEngineMode}
                  onChange={(e) => onChangeMemoryMode(e.target.value as MemoryEngineMode)}
                >
                  <option value="embedded">Embedded Free MIT Local (Zero Setup)</option>
                  <option value="external_local">
                    Self-Hosted Local Daemon + Embedded MIT Fallback
                  </option>
                </select>
              </div>

              <div className="m3-field">
                <label>Self-Hosted Local URL (when using External Local Mode)</label>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    className="m3-input"
                    disabled={!isSuperadmin || memoryEngineMode === "embedded"}
                    value={memoryExternalUrl}
                    onChange={(e) => onChangeMemoryUrl(e.target.value)}
                    placeholder={selectedMemPreset.defaultExternalUrl}
                  />
                  {memoryEngineMode === "external_local" && (
                    <button
                      type="button"
                      className="m3-btn tonal"
                      style={{ minHeight: 38, padding: "0 12px" }}
                      disabled={!isSuperadmin}
                      onClick={() => void onTestMemoryEngine()}
                    >
                      <RefreshCw size={14} /> Test
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="card-header-row">
              <div>
                {memoryCheckMessage ? (
                  <span className={`m3-badge ${memoryCheckOk ? "ok" : "primary"}`}>
                    {memoryCheckOk && <SuccessCheck size={15} />}
                    {memoryCheckMessage}
                  </span>
                ) : (
                  <span className="section-caption">
                    All your documents, CSVs, schemas, and glossaries stay indexed cleanly when
                    switching engines.
                  </span>
                )}
              </div>
              <button
                type="button"
                className="m3-btn filled"
                disabled={!isSuperadmin}
                onClick={() => void onSaveMemoryEngine()}
              >
                Activate Memory Engine
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Voice Transport & SIP / PBX Switcher (LiveKit | Pipecat | Jambonz | Browser WS) */}
      <section className="m3-card">
        <div className="card-header-row">
          <div>
            <h2 className="section-heading">
              <PhoneCall size={16} style={{ verticalAlign: "middle", marginRight: 6 }} />
              Voice Transport &amp; SIP / PBX
            </h2>
            <p className="section-caption">
              Switch between Self-Hosted LiveKit + SIP, Pipecat, Jambonz/FreeSWITCH, or Browser
              WebSocket. SIP passwords are encrypted in SQLite via AES-256-GCM.
            </p>
          </div>
          <span className="m3-badge ok">{selectedTransportPreset.license}</span>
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
                <label>Active Transport Engine</label>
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
                  <option value="livekit">LiveKit (Self-Hosted) + SIP</option>
                  <option value="pipecat">Pipecat Voice Pipeline</option>
                  <option value="jambonz">Jambonz / FreeSWITCH</option>
                  <option value="browser_ws">Browser WebSocket (Studio)</option>
                </select>
              </div>

              <div className="m3-field">
                <label>Preferred Call Audio Codec</label>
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

            {voiceTransportConfig.transport === "livekit" && (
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
                            ? "Encrypted; enter new secret to replace"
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
                    Browser Studio `/ws` stays active alongside any SIP transport you enable.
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
                  <RefreshCw size={14} /> {testingTransport ? "Testing" : "Test Connection"}
                </button>
                <button
                  type="button"
                  className="m3-btn filled"
                  disabled={!isSuperadmin}
                  onClick={() => void handleSaveTransport()}
                >
                  Save &amp; Activate
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Voice Models and Speech Engines */}
      <section className="m3-card">
        <div className="card-header-row">
          <div>
            <h2 className="section-heading">Trilingual Voice Models and Speech Engines</h2>
            <p className="section-caption">
              Offline Piper and MMS ONNX neural voices for Sinhala, Tamil, and English.
            </p>
          </div>
          <div className="chips-row">
            <button type="button" className="m3-btn" onClick={onToggleTts}>
              <span key={String(ttsEnabled)} className="icon-swap">
                {ttsEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
              </span>
              <TextSwap text={ttsEnabled ? "TTS Output On" : "TTS Muted"} />
            </button>
            <button type="button" className="m3-btn" onClick={onToggleHalfDuplex}>
              <TextSwap text={halfDuplexGuard ? "Echo Guard On" : "Full-Duplex"} />
            </button>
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
                            {ready ? "ONNX Loaded" : "Initializing"}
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
                          {isActiveVoice ? "Selected" : "Use"}
                        </button>
                        <button
                          type="button"
                          className="m3-btn tonal"
                          style={{ minHeight: 30, padding: "0 10px", fontSize: "0.78rem" }}
                          onClick={() => onTestVoice(lang.code, gender)}
                        >
                          Test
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
            NLLB-200 600M: {health?.nllb ? "Ready" : "Loading"}
          </span>
          <span className={`m3-badge ${health?.mcp ? "ok" : "err"}`}>
            Memory ({health?.memoryEngine ?? memoryEngine}): {health?.mcp ? "Ready" : "Offline"}
          </span>
        </div>
      </section>
    </div>
  );
}
