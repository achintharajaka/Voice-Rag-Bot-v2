import { useState } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Mic,
  RefreshCw,
  ShieldCheck,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  PROVIDER_CATALOG,
  type AiProviderId,
  type LangCode,
  type SubsystemHealth,
  type VoiceGender,
} from "@voice-rag/shared";
import { LANG_OPTIONS, VOICE_PERSONA_LABELS } from "../lib/ui-types.js";

interface ModelsViewProps {
  aiProvider: AiProviderId;
  activeAiModel: string;
  availableModels: string[];
  providerKeysMap: Partial<Record<AiProviderId, string>>;
  providerBaseUrlsMap: Partial<Record<AiProviderId, string>>;
  fetchingModels: boolean;
  aiCheckMessage: string | null;
  onSelectProvider: (provider: AiProviderId) => void;
  onChangeModel: (provider: AiProviderId, model: string) => void;
  onChangeKey: (provider: AiProviderId, key: string) => void;
  onChangeBaseUrl: (provider: AiProviderId, baseUrl: string) => void;
  onFetchModels: () => Promise<void>;
  onSaveAiConfig: () => Promise<void>;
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
  aiProvider,
  activeAiModel,
  availableModels,
  providerKeysMap,
  providerBaseUrlsMap,
  fetchingModels,
  aiCheckMessage,
  onSelectProvider,
  onChangeModel,
  onChangeKey,
  onChangeBaseUrl,
  onFetchModels,
  onSaveAiConfig,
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
  const selectedPreset = PROVIDER_CATALOG[aiProvider];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
      {/* Top Wireframe Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">AI Providers, Voice Models & Engines</h1>
          <p className="page-subtitle">
            Switch between Cloud APIs (Gemini, Claude, OpenAI, Grok, Custom) or 100% offline Local
            AI.
          </p>
        </div>
        <button type="button" className="m3-btn filled" onClick={onReturnToStudio}>
          <Mic size={16} /> Return to Voice Studio
        </button>
      </div>

      {/* Section 1: AI Service & Model Configuration (Exact Wireframe Master-Detail Layout) */}
      <section className="m3-card">
        <div>
          <h2 className="section-heading">1. AI Service & Model Configuration</h2>
          <p className="section-caption">
            Select a cloud provider with your API key or run 100% offline with Local AI.
          </p>
        </div>

        <div className="models-master-detail">
          {/* Master Provider List */}
          <div className="provider-list" role="listbox" aria-label="AI Providers">
            {(Object.keys(PROVIDER_CATALOG) as AiProviderId[]).map((id) => {
              const p = PROVIDER_CATALOG[id];
              const isSelected = aiProvider === id;
              return (
                <button
                  key={id}
                  type="button"
                  className={`provider-list-item ${isSelected ? "selected" : ""}`}
                  onClick={() => onSelectProvider(id)}
                >
                  <div>
                    <div className="provider-list-title">{p.label}</div>
                    <div className="provider-list-sub">
                      {p.defaultModels.slice(0, 2).join(" · ")}
                    </div>
                  </div>
                  <span className={`m3-badge ${isSelected ? "active-pill" : ""}`}>
                    {isSelected ? "Active" : p.isLocal ? "Local" : "API Key"}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Detail Provider Config Card */}
          <div className="m3-tonal-card" style={{ padding: "18px 20px", gap: 14 }}>
            <div className="card-header-row">
              <div>
                <h3 style={{ margin: 0, fontSize: "1.02rem" }}>{selectedPreset.label}</h3>
                <p className="section-caption">{selectedPreset.description}</p>
              </div>
              <ShieldCheck size={20} color="var(--md-primary)" />
            </div>

            <div className="two-col-fields">
              <div className="m3-field">
                <label>Select Model</label>
                <div style={{ display: "flex", gap: 6 }}>
                  <select
                    className="m3-select"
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
                    onClick={() => void onFetchModels()}
                    disabled={fetchingModels}
                    title="Fetch latest models from provider API"
                  >
                    <RefreshCw size={14} /> {fetchingModels ? "…" : "Fetch"}
                  </button>
                </div>
              </div>

              {aiProvider !== "local_nllb" ? (
                <div className="m3-field">
                  <label>Endpoint URL</label>
                  <input
                    className="m3-input"
                    value={
                      providerBaseUrlsMap[aiProvider] ?? selectedPreset.defaultBaseUrl ?? ""
                    }
                    onChange={(e) => onChangeBaseUrl(aiProvider, e.target.value)}
                    placeholder={selectedPreset.defaultBaseUrl ?? "https://..."}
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
                  <KeyRound size={11} style={{ verticalAlign: "middle", marginRight: 4 }} />
                  {selectedPreset.requiresApiKey
                    ? `API Key (${selectedPreset.label})`
                    : "API Key (Optional for Local AI)"}
                </label>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    type={showKey ? "text" : "password"}
                    className="m3-input"
                    value={providerKeysMap[aiProvider] ?? ""}
                    onChange={(e) => onChangeKey(aiProvider, e.target.value)}
                    placeholder={
                      selectedPreset.requiresApiKey
                        ? "Paste API key for Gemini, Claude, OpenAI, or Grok…"
                        : "Not required for local models"
                    }
                  />
                  <button
                    type="button"
                    className="m3-btn m3-icon-btn"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? "Hide API key" : "Show API key"}
                  >
                    {showKey ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div className="m3-field">
                <label>Custom Model ID Override</label>
                <input
                  className="m3-input"
                  value={activeAiModel}
                  onChange={(e) => onChangeModel(aiProvider, e.target.value)}
                  placeholder="Enter any model ID (e.g. gemini-3.0-flash, claude-3-7-sonnet…)"
                />
              </div>
            </div>

            <div className="card-header-row" style={{ marginTop: 4 }}>
              <div>
                {aiCheckMessage ? (
                  <span className="m3-badge primary">{aiCheckMessage}</span>
                ) : (
                  <span style={{ fontSize: "0.78rem", color: "var(--md-on-surface-variant)" }}>
                    Click Fetch to load live models for your API key or Ollama host.
                  </span>
                )}
              </div>
              <button
                type="button"
                className="m3-btn filled"
                onClick={() => void onSaveAiConfig()}
              >
                Save & Activate Provider
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Voice Models (Female & Male ONNX) & Local Subsystems */}
      <section className="m3-card">
        <div className="card-header-row">
          <div>
            <h2 className="section-heading">2. Trilingual Voice Models (Female & Male ONNX)</h2>
            <p className="section-caption">
              Offline Piper / MMS ONNX neural voices across Sinhala, Tamil, and English.
            </p>
          </div>
          <div className="chips-row">
            <button type="button" className="m3-btn" onClick={onToggleTts}>
              {ttsEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
              {ttsEnabled ? "TTS Output On" : "TTS Muted"}
            </button>
            <button type="button" className="m3-btn" onClick={onToggleHalfDuplex}>
              {halfDuplexGuard ? "Echo Guard On" : "Full-Duplex"}
            </button>
          </div>
        </div>

        <div className="voice-models-grid">
          {LANG_OPTIONS.map((lang) => {
            const voiceStatus = health?.ttsVoices?.[lang.code];
            return (
              <div key={lang.code} className="m3-tonal-card">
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
                        padding: "8px 10px",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <CheckCircle2
                          size={15}
                          color={ready ? "var(--md-ok)" : "var(--md-outline)"}
                        />
                        <div>
                          <div style={{ fontSize: "0.84rem", fontWeight: 600 }}>
                            {VOICE_PERSONA_LABELS[lang.code][gender].split(" (")[0]}
                          </div>
                          <div style={{ fontSize: "0.72rem", color: "var(--md-on-surface-variant)" }}>
                            {ready ? "ONNX Loaded" : "Initializing"}
                          </div>
                        </div>
                      </div>
                      <div className="chips-row">
                        <button
                          type="button"
                          className={`m3-btn ${isActiveVoice ? "filled" : ""}`}
                          style={{ minHeight: 28, padding: "0 10px", fontSize: "0.74rem" }}
                          onClick={() => onSelectVoice(lang.code, gender)}
                        >
                          {isActiveVoice ? "Selected" : "Use"}
                        </button>
                        <button
                          type="button"
                          className="m3-btn tonal"
                          style={{ minHeight: 28, padding: "0 10px", fontSize: "0.74rem" }}
                          onClick={() => onTestVoice(lang.code, gender)}
                          title="Send test phrase to hear this voice"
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

        {/* Core Speech & RAG Runtime Health */}
        <div className="health-pills-row">
          <span className={`m3-badge ${health?.vad ? "ok" : "warn"}`}>
            Silero VAD: {health?.vad ? "ONNX" : "RMS"}
          </span>
          <span className={`m3-badge ${health?.whisperSi === "ready" ? "ok" : "warn"}`}>
            Whisper Sinhala: {health?.whisperSi ?? "checking"}
          </span>
          <span className={`m3-badge ${health?.whisperTa === "ready" ? "ok" : "warn"}`}>
            Whisper Tamil: {health?.whisperTa ?? "checking"}
          </span>
          <span className="m3-badge ok">
            Whisper English: {health?.whisperEn ?? "shared"}
          </span>
          <span className={`m3-badge ${health?.nllb ? "ok" : "warn"}`}>
            NLLB-200 600M: {health?.nllb ? "Ready" : "Loading"}
          </span>
          <span className={`m3-badge ${health?.mcp ? "ok" : "err"}`}>
            OpenViking MCP: {health?.mcp ? "Connected" : "Offline"}
          </span>
        </div>
      </section>
    </div>
  );
}
