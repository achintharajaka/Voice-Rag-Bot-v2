import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Cloud,
  Cpu,
  Database,
  Download,
  HardDrive,
  Mic,
  PhoneCall,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import {
  formatCatalogBytes,
  MODEL_CATALOG,
  OLLAMA_RECOMMENDED_MODELS,
  PROVIDER_CATALOG,
  type AiProviderId,
  type DownloadableModelId,
  type LangCode,
  type MemoryEngineId,
  type ModelDownloadState,
  type ServicesSnapshot,
  type SystemCapabilitiesSummary,
  type UiLanguage,
  type UserRole,
  type VoiceTransportId,
} from "@voice-rag/shared";
import { getCopy } from "../lib/i18n.js";

type BrainChoice = "cloud" | "ollama" | "nllb_only";

interface SetupWizardModalProps {
  uiLang: UiLanguage;
  userRole: UserRole;
  currentAiProvider: AiProviderId;
  currentMemoryEngine: MemoryEngineId;
  currentTransport: VoiceTransportId;
  downloads: ModelDownloadState[];
  services: ServicesSnapshot | null;
  capabilities: SystemCapabilitiesSummary | null;
  onStartOllamaService: () => Promise<void>;
  onComplete: (plan: {
    aiProvider?: AiProviderId;
    aiModel?: string;
    aiApiKey?: string;
    memoryEngine?: MemoryEngineId;
    voiceTransport?: VoiceTransportId;
    selectedLanguages: LangCode[];
    whisperHardware: "cpu" | "cuda";
    downloadIds: string[];
    openSettingsAfter: boolean;
  }) => Promise<void>;
  onSkip: () => Promise<void>;
}

export function SetupWizardModal({
  uiLang,
  userRole,
  currentAiProvider,
  currentMemoryEngine,
  currentTransport,
  downloads,
  services,
  capabilities,
  onStartOllamaService,
  onComplete,
  onSkip,
}: SetupWizardModalProps) {
  const copy = getCopy(uiLang);
  const isSuperadmin = userRole === "superadmin";

  const initialBrain: BrainChoice =
    currentAiProvider === "local_nllb"
      ? "nllb_only"
      : PROVIDER_CATALOG[currentAiProvider].isLocal
        ? "ollama"
        : "cloud";

  const [brainChoice, setBrainChoice] = useState<BrainChoice>(initialBrain);
  const [cloudProvider, setCloudProvider] = useState<AiProviderId>(
    PROVIDER_CATALOG[currentAiProvider].isLocal ? "gemini" : currentAiProvider
  );
  const [cloudModel, setCloudModel] = useState<string>(
    PROVIDER_CATALOG[cloudProvider].defaultModels[0] ?? ""
  );
  const [cloudApiKey, setCloudApiKey] = useState("");
  const [ollamaTag, setOllamaTag] = useState<string>(
    OLLAMA_RECOMMENDED_MODELS[0]!.tag
  );
  const [pullOllamaOnFinish, setPullOllamaOnFinish] = useState(false);

  const [selectedLangs, setSelectedLangs] = useState<LangCode[]>([
    "eng_Latn",
    "sin_Sinh",
  ]);
  const [wantWhisperMic, setWantWhisperMic] = useState(false);
  const [wantVad, setWantVad] = useState(true);
  const [wantFemaleVoice, setWantFemaleVoice] = useState(true);
  const [wantMaleVoice, setWantMaleVoice] = useState(false);
  const [wantNllb, setWantNllb] = useState(false);
  const [wantBgeM3, setWantBgeM3] = useState(false);
  const [whisperHardware, setWhisperHardware] = useState<"cpu" | "cuda">(
    capabilities?.nvidiaGpuDetected ? "cuda" : "cpu"
  );
  const [memoryEngine, setMemoryEngine] = useState<MemoryEngineId>(currentMemoryEngine);
  const [voiceTransport, setVoiceTransport] = useState<VoiceTransportId>(
    currentTransport === "livekit" ? "browser_ws" : currentTransport
  );
  const [submitting, setSubmitting] = useState(false);

  const installedSet = useMemo(() => {
    const s = new Set<string>();
    for (const d of downloads) {
      if (d.installedOnDisk) s.add(d.id);
    }
    return s;
  }, [downloads]);

  const toggleLanguage = (lang: LangCode) => {
    setSelectedLangs((prev) =>
      prev.includes(lang)
        ? prev.length > 1
          ? prev.filter((l) => l !== lang)
          : prev
        : [...prev, lang]
    );
  };

  const selectedDownloadIds = useMemo(() => {
    const ids: string[] = [];
    const addModel = (id: DownloadableModelId) => {
      if (!installedSet.has(id) && !ids.includes(id)) ids.push(id);
    };

    if (wantVad) addModel("silero_vad");

    if (wantWhisperMic) {
      if (capabilities?.platform === "win32") {
        addModel(whisperHardware === "cuda" ? "whisper_bin_cuda" : "whisper_bin_cpu");
      }
      if (selectedLangs.includes("eng_Latn")) addModel("whisper_en");
      if (selectedLangs.includes("sin_Sinh")) addModel("whisper_si");
      if (selectedLangs.includes("tam_Taml")) addModel("whisper_ta");
    }

    if (wantFemaleVoice) {
      if (selectedLangs.includes("eng_Latn")) addModel("tts_en_female");
      if (selectedLangs.includes("sin_Sinh")) addModel("tts_si_female");
      if (selectedLangs.includes("tam_Taml")) addModel("tts_ta_female");
    }
    if (wantMaleVoice) {
      if (selectedLangs.includes("eng_Latn")) addModel("tts_en_male");
      if (selectedLangs.includes("sin_Sinh")) addModel("tts_si_male");
      if (selectedLangs.includes("tam_Taml")) addModel("tts_ta_male");
    }

    if (wantNllb || brainChoice === "nllb_only") {
      addModel("nllb_200");
    }
    if (wantBgeM3) {
      addModel("bge_m3");
    }
    if (
      brainChoice === "ollama" &&
      pullOllamaOnFinish &&
      services?.ollama.running &&
      !services.ollama.models.some((m) => m.name === ollamaTag)
    ) {
      ids.push(`ollama:${ollamaTag}`);
    }
    return ids;
  }, [
    brainChoice,
    capabilities?.platform,
    installedSet,
    ollamaTag,
    pullOllamaOnFinish,
    selectedLangs,
    services?.ollama.models,
    services?.ollama.running,
    wantBgeM3,
    wantFemaleVoice,
    wantMaleVoice,
    wantNllb,
    wantVad,
    wantWhisperMic,
    whisperHardware,
  ]);

  const estimatedDownloadBytes = useMemo(() => {
    let total = 0;
    for (const id of selectedDownloadIds) {
      if (id.startsWith("ollama:")) {
        const tag = id.slice("ollama:".length);
        total +=
          OLLAMA_RECOMMENDED_MODELS.find((m) => m.tag === tag)?.estimatedBytes ?? 0;
      } else {
        total += MODEL_CATALOG.find((m) => m.id === id)?.estimatedBytes ?? 0;
      }
    }
    return total;
  }, [selectedDownloadIds]);

  const handleApply = async (openSettingsAfter: boolean) => {
    setSubmitting(true);
    try {
      const provider: AiProviderId =
        brainChoice === "cloud"
          ? cloudProvider
          : brainChoice === "ollama"
            ? "ollama"
            : "local_nllb";
      const model =
        brainChoice === "cloud"
          ? cloudModel || PROVIDER_CATALOG[cloudProvider].defaultModels[0] || ""
          : brainChoice === "ollama"
            ? ollamaTag
            : PROVIDER_CATALOG.local_nllb.defaultModels[0]!;

      await onComplete({
        aiProvider: isSuperadmin ? provider : undefined,
        aiModel: isSuperadmin ? model : undefined,
        aiApiKey:
          isSuperadmin && brainChoice === "cloud" && cloudApiKey.trim()
            ? cloudApiKey.trim()
            : undefined,
        memoryEngine: isSuperadmin ? memoryEngine : undefined,
        voiceTransport: isSuperadmin ? voiceTransport : undefined,
        selectedLanguages: selectedLangs,
        whisperHardware,
        downloadIds: isSuperadmin && openSettingsAfter ? selectedDownloadIds : [],
        openSettingsAfter: isSuperadmin && openSettingsAfter && selectedDownloadIds.length > 0,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={copy.wizard.title}
    >
      <div className="m3-card wizard-modal">
        <div className="card-header-row">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div className="wizard-icon-badge">
              <Sparkles size={20} />
            </div>
            <div>
              <h2 className="section-heading" style={{ fontSize: "1.16rem" }}>
                {copy.wizard.title}
              </h2>
              <p className="section-caption">{copy.wizard.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            className="m3-btn m3-icon-btn"
            onClick={() => void onSkip()}
            title="Close and decide later"
            aria-label="Close setup wizard"
          >
            <X size={16} />
          </button>
        </div>

        {!isSuperadmin && (
          <div className="m3-section-block" style={{ padding: "10px 14px" }}>
            <span className="section-caption">{copy.settings.noAdminNotice}</span>
          </div>
        )}

        {/* Step 1: AI Brain */}
        <section className="m3-section-block">
          <div className="card-header-row">
            <strong>{copy.wizard.step1Title}</strong>
            <span className="m3-badge ok">0 MB for Cloud AI</span>
          </div>

          <div className="wizard-choice-grid">
            <button
              type="button"
              disabled={!isSuperadmin}
              className={`wizard-choice-card ${brainChoice === "cloud" ? "selected" : ""}`}
              onClick={() => setBrainChoice("cloud")}
            >
              <div className="card-header-row">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
                  <Cloud size={16} /> Cloud AI (Easiest)
                </span>
                <span className="m3-badge ok">0 MB</span>
              </div>
              <span className="section-caption">
                Use Gemini, OpenAI, Claude, or Grok with your API key. Works fast on any PC.
              </span>
            </button>

            <button
              type="button"
              disabled={!isSuperadmin}
              className={`wizard-choice-card ${brainChoice === "ollama" ? "selected" : ""}`}
              onClick={() => setBrainChoice("ollama")}
            >
              <div className="card-header-row">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
                  <Cpu size={16} /> Private Offline AI (Ollama)
                </span>
                <span className="m3-badge">~1.6 – 4.7 GB</span>
              </div>
              <span className="section-caption">
                100% offline & free using Ollama on your computer. No Docker needed.
              </span>
            </button>

            <button
              type="button"
              disabled={!isSuperadmin}
              className={`wizard-choice-card ${brainChoice === "nllb_only" ? "selected" : ""}`}
              onClick={() => {
                setBrainChoice("nllb_only");
                setWantNllb(true);
              }}
            >
              <div className="card-header-row">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
                  <Download size={16} /> Offline Translator Only
                </span>
                <span className="m3-badge">~917 MB</span>
              </div>
              <span className="section-caption">
                Meta NLLB-200 phrase translation without an LLM chat brain.
              </span>
            </button>
          </div>

          {isSuperadmin && brainChoice === "cloud" && (
            <div className="three-col-fields" style={{ marginTop: 4 }}>
              <div className="m3-field">
                <label>Cloud AI Service</label>
                <select
                  className="m3-select"
                  value={cloudProvider}
                  onChange={(e) => {
                    const p = e.target.value as AiProviderId;
                    setCloudProvider(p);
                    setCloudModel(PROVIDER_CATALOG[p].defaultModels[0] ?? "");
                  }}
                >
                  {(["gemini", "openai", "claude", "grok", "openai_compatible"] as AiProviderId[]).map(
                    (id) => (
                      <option key={id} value={id}>
                        {PROVIDER_CATALOG[id].label}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div className="m3-field">
                <label>Model</label>
                <select
                  className="m3-select"
                  value={cloudModel}
                  onChange={(e) => setCloudModel(e.target.value)}
                >
                  {PROVIDER_CATALOG[cloudProvider].defaultModels.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div className="m3-field">
                <label>API Key (Optional now — can add later)</label>
                <input
                  type="password"
                  className="m3-input"
                  value={cloudApiKey}
                  onChange={(e) => setCloudApiKey(e.target.value)}
                  placeholder="Paste API key or leave blank for later"
                />
              </div>
            </div>
          )}

          {isSuperadmin && brainChoice === "ollama" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
              <div className="card-header-row">
                <span className={`m3-badge ${services?.ollama.running ? "ok" : "warn"}`}>
                  {services?.ollama.running
                    ? `Ollama Running (${services.ollama.models.length} models installed)`
                    : services?.ollama.cliInstalled
                      ? "Ollama Installed (Stopped)"
                      : "Ollama not detected yet (install free from ollama.com)"}
                </span>
                {services?.ollama.cliInstalled && !services.ollama.running && (
                  <button
                    type="button"
                    className="m3-btn tonal"
                    style={{ minHeight: 30, fontSize: "0.78rem" }}
                    onClick={() => void onStartOllamaService()}
                  >
                    Start Ollama Now
                  </button>
                )}
              </div>
              <div className="two-col-fields">
                <div className="m3-field">
                  <label>Choose Ollama Model</label>
                  <select
                    className="m3-select"
                    value={ollamaTag}
                    onChange={(e) => setOllamaTag(e.target.value)}
                  >
                    {OLLAMA_RECOMMENDED_MODELS.map((m) => (
                      <option key={m.tag} value={m.tag}>
                        {m.name} ({formatCatalogBytes(m.estimatedBytes)})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="m3-field" style={{ justifyContent: "flex-end" }}>
                  <label className="m3-checkbox-row" style={{ paddingBottom: 8 }}>
                    <input
                      type="checkbox"
                      checked={pullOllamaOnFinish}
                      onChange={(e) => setPullOllamaOnFinish(e.target.checked)}
                    />
                    Download this Ollama model automatically in Settings
                  </label>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Step 2: Languages & Voice/Search Models */}
        <section className="m3-section-block">
          <div className="card-header-row">
            <strong>{copy.wizard.step2Title}</strong>
            <span className="m3-badge primary">
              {formatCatalogBytes(estimatedDownloadBytes)} selected
            </span>
          </div>

          <div className="chips-row">
            <span style={{ fontSize: "0.84rem", fontWeight: 600 }}>Languages you use:</span>
            {(
              [
                { code: "eng_Latn", label: "English" },
                { code: "sin_Sinh", label: "Sinhala (සිංහල)" },
                { code: "tam_Taml", label: "Tamil (தமிழ்)" },
              ] as { code: LangCode; label: string }[]
            ).map((l) => {
              const active = selectedLangs.includes(l.code);
              return (
                <button
                  key={l.code}
                  type="button"
                  className={`m3-btn ${active ? "filled" : ""}`}
                  style={{ minHeight: 32, fontSize: "0.8rem" }}
                  onClick={() => toggleLanguage(l.code)}
                >
                  {active && <CheckCircle2 size={14} />}
                  {l.label}
                </button>
              );
            })}
          </div>

          {isSuperadmin && (
            <div className="wizard-features-list">
              <label className="wizard-feature-row">
                <input
                  type="checkbox"
                  checked={wantWhisperMic}
                  onChange={(e) => setWantWhisperMic(e.target.checked)}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: "0.88rem" }}>
                    <Mic size={14} style={{ verticalAlign: "middle", marginRight: 5 }} />
                    Offline Microphone Speech Recognition (Whisper)
                  </div>
                  <div className="section-caption">
                    Lets you speak into your microphone completely offline for your selected
                    languages. (If skipped, typing & browser speech fallback still work.)
                  </div>
                </div>
                {capabilities?.platform === "win32" && wantWhisperMic && (
                  <select
                    className="m3-select"
                    style={{ width: "auto", minWidth: 130 }}
                    value={whisperHardware}
                    onChange={(e) => setWhisperHardware(e.target.value as "cpu" | "cuda")}
                  >
                    <option value="cpu">CPU (14 MB)</option>
                    <option value="cuda">NVIDIA CUDA (195 MB)</option>
                  </select>
                )}
              </label>

              <label className="wizard-feature-row">
                <input
                  type="checkbox"
                  checked={wantVad}
                  onChange={(e) => setWantVad(e.target.checked)}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: "0.88rem" }}>
                    Smart Interruption Detector (Silero VAD) — 2 MB
                  </div>
                  <div className="section-caption">
                    Tiny model so you can interrupt the AI naturally mid-sentence.
                  </div>
                </div>
              </label>

              <div className="wizard-feature-row" style={{ flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 260px" }}>
                  <div style={{ fontWeight: 700, fontSize: "0.88rem" }}>
                    <Volume2 size={14} style={{ verticalAlign: "middle", marginRight: 5 }} />
                    Offline Natural Spoken Voices (~63 MB per voice)
                  </div>
                  <div className="section-caption">
                    Download female or male voices for your selected languages.
                  </div>
                </div>
                <div className="chips-row">
                  <label className="m3-checkbox-row">
                    <input
                      type="checkbox"
                      checked={wantFemaleVoice}
                      onChange={(e) => setWantFemaleVoice(e.target.checked)}
                    />
                    Female Voices
                  </label>
                  <label className="m3-checkbox-row">
                    <input
                      type="checkbox"
                      checked={wantMaleVoice}
                      onChange={(e) => setWantMaleVoice(e.target.checked)}
                    />
                    Male Voices
                  </label>
                </div>
              </div>

              <label className="wizard-feature-row">
                <input
                  type="checkbox"
                  checked={wantNllb || brainChoice === "nllb_only"}
                  disabled={brainChoice === "nllb_only"}
                  onChange={(e) => setWantNllb(e.target.checked)}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: "0.88rem" }}>
                    Offline Translation Bridge (Meta NLLB-200) — ~917 MB (Optional)
                  </div>
                  <div className="section-caption">
                    Only needed if you want offline Sinhala/Tamil/English translation without an LLM.
                  </div>
                </div>
              </label>

              <label className="wizard-feature-row">
                <input
                  type="checkbox"
                  checked={wantBgeM3}
                  onChange={(e) => setWantBgeM3(e.target.checked)}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: "0.88rem" }}>
                    High-Accuracy Document Search (BGE-M3) — ~592 MB (Optional)
                  </div>
                  <div className="section-caption">
                    Fast built-in document search already works with 0 MB! Enable this only for
                    deeper cross-language synonym matching.
                  </div>
                </div>
              </label>
            </div>
          )}
        </section>

        {/* Step 3: Connection & Memory */}
        {isSuperadmin && (
          <section className="m3-section-block">
            <strong>{copy.wizard.step3Title}</strong>
            <div className="two-col-fields">
              <div className="m3-field">
                <label>
                  <PhoneCall size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                  Voice Connection Mode
                </label>
                <select
                  className="m3-select"
                  value={voiceTransport}
                  onChange={(e) => setVoiceTransport(e.target.value as VoiceTransportId)}
                >
                  <option value="browser_ws">
                    Browser Voice Studio (Recommended — Zero Docker)
                  </option>
                  <option value="asterisk">Asterisk PBX (Zero Docker)</option>
                  <option value="freeswitch">FreeSWITCH PBX (Zero Docker)</option>
                  <option value="livekit">LiveKit + SIP (Optional Docker)</option>
                  <option value="opensips">OpenSIPS + LiveKit (Optional Docker)</option>
                </select>
              </div>
              <div className="m3-field">
                <label>
                  <Database size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                  Memory & RAG Engine
                </label>
                <select
                  className="m3-select"
                  value={memoryEngine}
                  onChange={(e) => setMemoryEngine(e.target.value as MemoryEngineId)}
                >
                  <option value="openviking">OpenViking Context DB (Built-In Local)</option>
                  <option value="hindsight">Hindsight Agent Memory (Built-In MIT)</option>
                  <option value="supermemory">Supermemory Graph (Local or Cloud API)</option>
                </select>
              </div>
            </div>
          </section>
        )}

        {/* Footer Actions */}
        <div className="card-header-row" style={{ gap: 10 }}>
          <div className="chips-row">
            {capabilities?.diskFreeBytes != null && (
              <span className="m3-badge">
                <HardDrive size={13} />
                {copy.settings.freeSpaceLabel}: {formatCatalogBytes(capabilities.diskFreeBytes)}
              </span>
            )}
            <span className="m3-badge primary">
              Download size: {formatCatalogBytes(estimatedDownloadBytes)}
            </span>
          </div>

          <div className="chips-row">
            <button
              type="button"
              className="m3-btn tonal"
              disabled={submitting}
              onClick={() => void handleApply(false)}
            >
              {copy.wizard.skipZeroDownloadBtn}
            </button>
            {isSuperadmin && selectedDownloadIds.length > 0 && (
              <button
                type="button"
                className="m3-btn filled"
                disabled={submitting}
                onClick={() => void handleApply(true)}
              >
                <Download size={15} />
                {submitting
                  ? copy.wizard.savingBtn
                  : `${copy.wizard.saveAndDownloadBtn} (${formatCatalogBytes(estimatedDownloadBytes)})`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
