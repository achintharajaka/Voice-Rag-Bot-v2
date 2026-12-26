import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Cpu,
  Download,
  Globe,
  HardDrive,
  Info,
  Lock,
  Moon,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
  Terminal,
  Trash2,
  UserCog,
} from "lucide-react";
import {
  formatCatalogBytes,
  MODEL_CATALOG,
  OLLAMA_RECOMMENDED_MODELS,
  type LangCode,
  type ManagedServiceInfo,
  type ModelCatalogItem,
  type ModelCategory,
  type ModelDownloadState,
  type OptionalDockerServiceId,
  type ServicesSnapshot,
  type SystemCapabilitiesSummary,
  type UiLanguage,
  type UserRole,
} from "@voice-rag/shared";
import { getCopy } from "../lib/i18n.js";

type SettingsSubTab = "downloads" | "services" | "general";
type DownloadFilter = "all" | "active" | "installed" | ModelCategory;

interface SettingsViewProps {
  uiLang: UiLanguage;
  onChangeUiLang: (lang: UiLanguage) => void;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  userRole: UserRole;
  downloads: ModelDownloadState[];
  services: ServicesSnapshot | null;
  capabilities: SystemCapabilitiesSummary | null;
  autoLearnEnabled: boolean;
  onToggleAutoLearn: () => void;
  onStartDownload: (id: string) => Promise<void>;
  onPauseDownload: (id: string) => Promise<void>;
  onCancelDownload: (id: string) => Promise<void>;
  onDeleteModel: (id: string) => Promise<void>;
  onPauseAll: () => Promise<void>;
  onResumeAll: () => Promise<void>;
  onCancelAll: () => Promise<void>;
  onStartService: (id: string) => Promise<void>;
  onStopService: (id: string) => Promise<void>;
  onRestartService: (id: string) => Promise<void>;
  onPullDockerService: (id: OptionalDockerServiceId) => Promise<void>;
  onStopPullDockerService: (id: OptionalDockerServiceId) => Promise<void>;
  onRemoveDockerService: (
    id: OptionalDockerServiceId,
    removeImage: boolean
  ) => Promise<void>;
  onRefreshAll: () => Promise<void>;
  onOpenWizard: () => void;
  onOpenAccountModal: () => void;
  onOpenModelsTab: () => void;
}

function formatSpeed(bytesPerSec: number): string {
  if (!bytesPerSec || bytesPerSec <= 0) return "";
  if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(0)} KB/s`;
  return `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`;
}

function formatEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return "";
  if (seconds < 60) return `~${seconds}s left`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return `~${mins}m ${rem}s left`;
}

const CATEGORY_LABELS: Record<ModelCategory, string> = {
  vad: "Speech Detector (VAD)",
  asr: "Speech-to-Text (Whisper)",
  tts: "Spoken Voices (TTS)",
  translation: "Offline Translator",
  embeddings: "Document Search",
  llm: "Local AI (Ollama)",
};

function langTagLabel(code: LangCode): string {
  if (code === "sin_Sinh") return "සිංහල";
  if (code === "tam_Taml") return "தமிழ்";
  return "English";
}

export function SettingsView({
  uiLang,
  onChangeUiLang,
  theme,
  onToggleTheme,
  userRole,
  downloads,
  services,
  capabilities,
  autoLearnEnabled,
  onToggleAutoLearn,
  onStartDownload,
  onPauseDownload,
  onCancelDownload,
  onDeleteModel,
  onPauseAll,
  onResumeAll,
  onCancelAll,
  onStartService,
  onStopService,
  onRestartService,
  onPullDockerService,
  onStopPullDockerService,
  onRemoveDockerService,
  onRefreshAll,
  onOpenWizard,
  onOpenAccountModal,
  onOpenModelsTab,
}: SettingsViewProps) {
  const copy = getCopy(uiLang);
  const isSuperadmin = userRole === "superadmin";

  const [subTab, setSubTab] = useState<SettingsSubTab>("downloads");
  const [filter, setFilter] = useState<DownloadFilter>("all");
  const [langFilter, setLangFilter] = useState<"all" | LangCode>("all");
  const [customOllamaTag, setCustomOllamaTag] = useState("");
  const [expandedDetails, setExpandedDetails] = useState<Record<string, boolean>>({});
  const [expandedLogs, setExpandedLogs] = useState<Record<string, boolean>>({});
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const downloadMap = useMemo(() => {
    const m = new Map<string, ModelDownloadState>();
    for (const item of downloads) m.set(item.id, item);
    return m;
  }, [downloads]);

  const queueCounts = useMemo(() => {
    let active = 0;
    let paused = 0;
    let installed = 0;
    for (const item of downloads) {
      if (item.status === "downloading" || item.status === "queued" || item.status === "processing") {
        active++;
      } else if (item.status === "paused") {
        paused++;
      } else if (item.installedOnDisk) {
        installed++;
      }
    }
    return { active, paused, installed };
  }, [downloads]);

  const filteredCatalog = useMemo(() => {
    return MODEL_CATALOG.filter((item) => {
      if (
        item.platformFilter === "win32" &&
        capabilities?.platform &&
        capabilities.platform !== "win32"
      ) {
        return false;
      }
      if (langFilter !== "all" && !item.languages.includes(langFilter)) {
        return false;
      }
      const state = downloadMap.get(item.id);
      if (filter === "active") {
        return (
          state?.status === "downloading" ||
          state?.status === "queued" ||
          state?.status === "paused" ||
          state?.status === "processing" ||
          state?.status === "error"
        );
      }
      if (filter === "installed") {
        return Boolean(state?.installedOnDisk);
      }
      if (filter !== "all" && item.category !== filter) {
        return false;
      }
      return true;
    });
  }, [capabilities?.platform, downloadMap, filter, langFilter]);

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setBusyAction(key);
    try {
      await fn();
    } finally {
      setBusyAction(null);
    }
  };

  const renderCatalogCard = (item: ModelCatalogItem) => {
    const state = downloadMap.get(item.id);
    const status = state?.status ?? "not_installed";
    const isWorking =
      status === "downloading" || status === "queued" || status === "processing";
    const isPaused = status === "paused";
    const isInstalled = Boolean(state?.installedOnDisk);
    const showDetails = Boolean(expandedDetails[item.id]);

    return (
      <article
        key={item.id}
        className={`m3-section-block download-card ${isInstalled ? "installed" : ""} ${
          isWorking ? "active" : ""
        }`}
      >
        <div className="card-header-row" style={{ alignItems: "flex-start" }}>
          <div style={{ minWidth: 0, flex: "1 1 280px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <strong style={{ fontSize: "0.96rem" }}>{item.name}</strong>
              <span className="m3-badge">{CATEGORY_LABELS[item.category]}</span>
              {item.recommendedStarter && (
                <span className="m3-badge primary">Recommended</span>
              )}
              {item.optional && <span className="m3-badge">Optional</span>}
            </div>
            <p className="section-caption" style={{ marginTop: 4 }}>
              {item.shortDescription}
            </p>
          </div>

          <div className="chips-row">
            <span
              className={`m3-badge ${
                isInstalled
                  ? "ok"
                  : status === "error"
                    ? "err"
                    : isWorking || isPaused
                      ? "warn"
                      : ""
              }`}
            >
              {isInstalled ? (
                <>
                  <CheckCircle2 size={13} />
                  {state?.activeInMemory ? "Ready & Active" : "Downloaded"}
                </>
              ) : status === "downloading" ? (
                `Downloading ${state?.percent.toFixed(1) ?? 0}%`
              ) : status === "queued" ? (
                "Queued"
              ) : status === "paused" ? (
                `Paused (${state?.percent.toFixed(1) ?? 0}%)`
              ) : status === "processing" ? (
                "Setting up..."
              ) : status === "error" ? (
                "Download Failed"
              ) : (
                "Not Downloaded"
              )}
            </span>
          </div>
        </div>

        {/* Friendly Non-Technical Details */}
        <div className="download-friendly-grid">
          <div>
            <span className="download-meta-label">Why do I need this?</span>
            <p className="download-meta-text">{item.friendlyPurpose}</p>
          </div>
          <div>
            <span className="download-meta-label">When can I skip it?</span>
            <p className="download-meta-text">{item.whenNeeded}</p>
          </div>
        </div>

        <div className="chips-row" style={{ fontSize: "0.78rem" }}>
          <span className="m3-badge">
            <HardDrive size={12} /> {formatCatalogBytes(state?.totalBytes || item.estimatedBytes)}
          </span>
          <span className="m3-badge">{item.requirementsNote}</span>
          {item.languages.map((l) => (
            <span key={l} className="m3-badge">
              {langTagLabel(l)}
            </span>
          ))}
          <button
            type="button"
            className="learn-more-link"
            onClick={() =>
              setExpandedDetails((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
            }
          >
            <Info size={13} /> {showDetails ? "Hide tech details" : "More details"}
          </button>
        </div>

        {showDetails && (
          <div className="download-tech-box mono">
            ID: {item.id} • License: {item.license} • Installed on disk:{" "}
            {isInstalled ? "Yes" : "No"} • Loaded in memory:{" "}
            {state?.activeInMemory ? "Yes" : "No"}
            {item.requiresIds?.length
              ? ` • Also needs: ${item.requiresIds.join(", ")}`
              : ""}
          </div>
        )}

        {/* Real-Time Progress Bar (Downloading / Queued / Paused / Processing / Error) */}
        {(isWorking || isPaused || status === "error") && state && (
          <div
            className={`upload-progress-card ${status === "error" ? "error" : ""}`}
            role="status"
            aria-live="polite"
          >
            <div className="card-header-row" style={{ fontSize: "0.82rem" }}>
              <span style={{ fontWeight: 600 }}>
                {state.statusMessage || state.currentFile || "Preparing download..."}
              </span>
              <span className="mono">
                {formatCatalogBytes(state.downloadedBytes)} /{" "}
                {formatCatalogBytes(state.totalBytes || item.estimatedBytes)} (
                {state.percent.toFixed(1)}%)
              </span>
            </div>
            <div className="upload-progress-track">
              <div
                className={`upload-progress-fill ${
                  status === "processing" || status === "queued" ? "indeterminate" : ""
                }`}
                style={{ width: `${Math.max(2, Math.min(100, state.percent))}%` }}
              />
            </div>
            <div className="card-header-row" style={{ fontSize: "0.77rem", color: "var(--md-on-surface-variant)" }}>
              <span>
                {state.filesTotal && state.filesTotal > 1
                  ? `File ${Math.min(state.filesTotal, (state.filesCompleted ?? 0) + 1)} of ${state.filesTotal}${state.currentFile ? ` (${state.currentFile})` : ""}`
                  : state.currentFile ?? ""}
              </span>
              <span className="mono">
                {[
                  formatSpeed(state.speedBytesPerSec),
                  formatEta(state.etaSeconds),
                  isPaused && state.partBytesOnDisk > 0
                    ? `${formatCatalogBytes(state.partBytesOnDisk)} saved on disk`
                    : "",
                ]
                  .filter(Boolean)
                  .join(" • ")}
              </span>
            </div>
            {state.error && (
              <div style={{ color: "var(--md-danger)", fontSize: "0.82rem", fontWeight: 600 }}>
                <AlertTriangle size={13} style={{ verticalAlign: "middle", marginRight: 5 }} />
                {state.error}
              </div>
            )}
          </div>
        )}

        {/* Controls: Download / Pause / Resume / Stop / Remove */}
        <div className="chips-row" style={{ justifyContent: "flex-end" }}>
          {!isInstalled && !isWorking && (
            <button
              type="button"
              className="m3-btn filled"
              disabled={!isSuperadmin || busyAction === `start:${item.id}`}
              onClick={() => void runAction(`start:${item.id}`, () => onStartDownload(item.id))}
            >
              {isPaused ? <Play size={14} /> : status === "error" ? <RefreshCw size={14} /> : <Download size={14} />}
              {isPaused
                ? copy.settings.resumeBtn
                : status === "error"
                  ? copy.settings.retryBtn
                  : copy.settings.downloadBtn}
            </button>
          )}

          {isWorking && status !== "processing" && (
            <button
              type="button"
              className="m3-btn tonal"
              disabled={!isSuperadmin}
              onClick={() => void runAction(`pause:${item.id}`, () => onPauseDownload(item.id))}
            >
              <Pause size={14} /> {copy.settings.pauseBtn}
            </button>
          )}

          {(isWorking || isPaused) && status !== "processing" && (
            <button
              type="button"
              className="m3-btn danger"
              disabled={!isSuperadmin}
              onClick={() => void runAction(`cancel:${item.id}`, () => onCancelDownload(item.id))}
            >
              <Square size={13} /> {copy.settings.stopCancelBtn}
            </button>
          )}

          {isInstalled && (
            <button
              type="button"
              className="m3-btn danger"
              disabled={!isSuperadmin || busyAction === `del:${item.id}`}
              onClick={() => void runAction(`del:${item.id}`, () => onDeleteModel(item.id))}
            >
              <Trash2 size={14} /> {copy.settings.deleteBtn}
            </button>
          )}
        </div>
      </article>
    );
  };

  const renderServiceCard = (svc: ManagedServiceInfo) => {
    const isDocker = svc.kind === "docker";
    const isRunning = svc.status === "running";
    const isPulling = svc.status === "pulling";
    const isStarting = svc.status === "starting";
    const showLog = Boolean(expandedLogs[svc.id]);

    return (
      <article key={svc.id} className="m3-section-block">
        <div className="card-header-row" style={{ alignItems: "flex-start" }}>
          <div style={{ flex: "1 1 260px", minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <strong style={{ fontSize: "0.96rem" }}>{svc.name}</strong>
              {svc.portsText && <span className="m3-badge mono">{svc.portsText}</span>}
              {svc.dockerImage && <span className="m3-badge mono">{svc.dockerImage}</span>}
            </div>
            <p className="section-caption" style={{ marginTop: 4 }}>
              {svc.description}
            </p>
            <p className="section-caption" style={{ marginTop: 2 }}>
              <strong>When needed:</strong> {svc.whenNeeded}
            </p>
          </div>

          <span
            className={`m3-badge ${
              isRunning
                ? "ok"
                : svc.status === "error"
                  ? "err"
                  : isPulling || isStarting || svc.status === "stopped"
                    ? "warn"
                    : ""
            }`}
          >
            {isRunning
              ? "Running"
              : isPulling
                ? `Downloading ${svc.pullProgress?.percent?.toFixed(0) ?? 0}%`
                : isStarting
                  ? "Starting..."
                  : svc.status === "stopped"
                    ? "Stopped (Ready)"
                    : svc.status === "not_installed"
                      ? "Not Downloaded"
                      : svc.status === "error"
                        ? "Error"
                        : "Unavailable"}
          </span>
        </div>

        <div style={{ fontSize: "0.82rem", color: "var(--md-on-surface-variant)" }}>
          {svc.detail}
        </div>

        {svc.missingRequirements && svc.missingRequirements.length > 0 && (
          <div className="chips-row">
            <span className="m3-badge warn">
              Missing: {svc.missingRequirements.join(", ")}
            </span>
            <button
              type="button"
              className="m3-btn tonal"
              style={{ minHeight: 30, fontSize: "0.78rem" }}
              onClick={() => {
                setSubTab("downloads");
                setFilter("asr");
              }}
            >
              <Download size={13} /> Download Missing Models
            </button>
          </div>
        )}

        {isPulling && svc.pullProgress && (
          <div className="upload-progress-card">
            <div className="card-header-row" style={{ fontSize: "0.82rem" }}>
              <span>{svc.pullProgress.statusText}</span>
              <span className="mono">
                {svc.pullProgress.totalBytes > 0
                  ? `${formatCatalogBytes(svc.pullProgress.downloadedBytes)} / ${formatCatalogBytes(svc.pullProgress.totalBytes)} (${svc.pullProgress.percent.toFixed(1)}%)`
                  : `${svc.pullProgress.percent.toFixed(0)}%`}
              </span>
            </div>
            <div className="upload-progress-track">
              <div
                className={`upload-progress-fill ${svc.pullProgress.percent === 0 ? "indeterminate" : ""}`}
                style={{ width: `${Math.max(3, svc.pullProgress.percent)}%` }}
              />
            </div>
          </div>
        )}

        <div className="card-header-row">
          <div>
            {svc.recentLogs.length > 0 && (
              <button
                type="button"
                className="learn-more-link"
                onClick={() =>
                  setExpandedLogs((prev) => ({ ...prev, [svc.id]: !prev[svc.id] }))
                }
              >
                <Terminal size={13} /> {showLog ? "Hide output logs" : "View live output"}
              </button>
            )}
          </div>

          <div className="chips-row">
            {isDocker && !isPulling && !svc.installed && services?.docker.daemonRunning && (
              <button
                type="button"
                className="m3-btn filled"
                disabled={!isSuperadmin}
                onClick={() =>
                  void runAction(`pull:${svc.id}`, () =>
                    onPullDockerService(svc.id as OptionalDockerServiceId)
                  )
                }
              >
                <Download size={14} /> {copy.settings.pullDockerBtn}
              </button>
            )}

            {isDocker && isPulling && (
              <button
                type="button"
                className="m3-btn danger"
                disabled={!isSuperadmin}
                onClick={() =>
                  void runAction(`stop-pull:${svc.id}`, () =>
                    onStopPullDockerService(svc.id as OptionalDockerServiceId)
                  )
                }
              >
                <Square size={13} /> {copy.settings.stopPullDockerBtn}
              </button>
            )}

            {svc.canStart && (
              <button
                type="button"
                className="m3-btn filled"
                disabled={!isSuperadmin || busyAction === `start-svc:${svc.id}`}
                onClick={() =>
                  void runAction(`start-svc:${svc.id}`, () => onStartService(svc.id))
                }
              >
                <Play size={14} /> {copy.settings.startServiceBtn}
              </button>
            )}

            {isRunning && !svc.externalProcess && (
              <>
                <button
                  type="button"
                  className="m3-btn tonal"
                  disabled={!isSuperadmin || busyAction === `restart-svc:${svc.id}`}
                  onClick={() =>
                    void runAction(`restart-svc:${svc.id}`, () => onRestartService(svc.id))
                  }
                >
                  <RefreshCw size={14} /> {copy.settings.restartServiceBtn}
                </button>
                <button
                  type="button"
                  className="m3-btn danger"
                  disabled={!isSuperadmin || busyAction === `stop-svc:${svc.id}`}
                  onClick={() =>
                    void runAction(`stop-svc:${svc.id}`, () => onStopService(svc.id))
                  }
                >
                  <Square size={13} /> {copy.settings.stopServiceBtn}
                </button>
              </>
            )}

            {isDocker && svc.installed && !isPulling && services?.docker.daemonRunning && (
              <button
                type="button"
                className="m3-btn"
                disabled={!isSuperadmin}
                onClick={() =>
                  void runAction(`rm-svc:${svc.id}`, () =>
                    onRemoveDockerService(svc.id as OptionalDockerServiceId, false)
                  )
                }
              >
                <Trash2 size={13} /> {copy.settings.removeDockerBtn}
              </button>
            )}
          </div>
        </div>

        {showLog && svc.recentLogs.length > 0 && (
          <pre className="guide-code mono" style={{ maxHeight: 170 }}>
            {svc.recentLogs.join("\n")}
          </pre>
        )}
      </article>
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">{copy.settings.pageTitle}</h1>
          <p className="page-subtitle">{copy.settings.pageSubtitle}</p>
        </div>

        <div className="chips-row">
          {capabilities?.diskFreeBytes != null && (
            <span className="m3-badge">
              <HardDrive size={13} />
              {copy.settings.freeSpaceLabel}: {formatCatalogBytes(capabilities.diskFreeBytes)}
            </span>
          )}
          <span className="m3-badge">
            <Cpu size={13} />
            {capabilities?.nvidiaGpuDetected ? "NVIDIA GPU Detected" : "Standard CPU Mode"}
          </span>
          <button type="button" className="m3-btn tonal" onClick={onOpenWizard}>
            <Sparkles size={14} /> {copy.settings.reopenWizardBtn}
          </button>
          <button type="button" className="m3-btn" onClick={() => void onRefreshAll()}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {!isSuperadmin && (
        <div className="m3-section-block" style={{ padding: "12px 16px" }}>
          <span className="m3-badge">
            <Lock size={13} /> {copy.settings.noAdminNotice}
          </span>
        </div>
      )}

      {/* Global Queue Banner */}
      {(queueCounts.active > 0 || queueCounts.paused > 0) && (
        <section className="m3-card" style={{ padding: "14px 18px" }}>
          <div className="card-header-row">
            <div className="chips-row">
              <span className="m3-badge primary">
                {queueCounts.active} Downloading / Queued
              </span>
              {queueCounts.paused > 0 && (
                <span className="m3-badge warn">{queueCounts.paused} Paused</span>
              )}
              <span className="m3-badge ok">{queueCounts.installed} Ready</span>
            </div>

            {isSuperadmin && (
              <div className="chips-row">
                {queueCounts.active > 0 && (
                  <button
                    type="button"
                    className="m3-btn tonal"
                    onClick={() => void onPauseAll()}
                  >
                    <Pause size={14} /> {copy.settings.pauseAllBtn}
                  </button>
                )}
                {queueCounts.paused > 0 && (
                  <button
                    type="button"
                    className="m3-btn filled"
                    onClick={() => void onResumeAll()}
                  >
                    <Play size={14} /> {copy.settings.resumeAllBtn}
                  </button>
                )}
                <button
                  type="button"
                  className="m3-btn danger"
                  onClick={() => void onCancelAll()}
                >
                  <Square size={13} /> {copy.settings.cancelAllBtn}
                </button>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Sub-navigation inside Settings */}
      <div className="m3-segmented" style={{ alignSelf: "flex-start" }}>
        <button
          type="button"
          className={`m3-seg-btn ${subTab === "downloads" ? "active" : ""}`}
          onClick={() => setSubTab("downloads")}
        >
          <Download size={14} style={{ verticalAlign: "middle", marginRight: 5 }} />
          {copy.settings.tabDownloads} ({queueCounts.installed}/{MODEL_CATALOG.length})
        </button>
        <button
          type="button"
          className={`m3-seg-btn ${subTab === "services" ? "active" : ""}`}
          onClick={() => setSubTab("services")}
        >
          <Box size={14} style={{ verticalAlign: "middle", marginRight: 5 }} />
          {copy.settings.tabServices}
        </button>
        <button
          type="button"
          className={`m3-seg-btn ${subTab === "general" ? "active" : ""}`}
          onClick={() => setSubTab("general")}
        >
          <SlidersHorizontal size={14} style={{ verticalAlign: "middle", marginRight: 5 }} />
          {copy.settings.tabGeneral}
        </button>
      </div>

      {/* TAB 1: Model Downloads & Ollama Models */}
      {subTab === "downloads" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <section className="m3-card">
            <div className="card-header-row">
              <div className="chips-row">
                {(
                  [
                    { id: "all", label: "All Models" },
                    { id: "active", label: `Active / Paused (${queueCounts.active + queueCounts.paused})` },
                    { id: "installed", label: `Downloaded (${queueCounts.installed})` },
                    { id: "asr", label: "Speech-to-Text" },
                    { id: "tts", label: "Spoken Voices" },
                    { id: "vad", label: "VAD" },
                    { id: "translation", label: "Translator" },
                    { id: "embeddings", label: "Doc Search" },
                  ] as { id: DownloadFilter; label: string }[]
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`m3-btn ${filter === f.id ? "filled" : ""}`}
                    style={{ minHeight: 32, padding: "0 12px", fontSize: "0.79rem" }}
                    onClick={() => setFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <select
                className="m3-select"
                aria-label="Filter by language"
                style={{ width: "auto", minWidth: 145 }}
                value={langFilter}
                onChange={(e) => setLangFilter(e.target.value as "all" | LangCode)}
              >
                <option value="all">All Languages</option>
                <option value="eng_Latn">English</option>
                <option value="sin_Sinh">Sinhala (සිංහල)</option>
                <option value="tam_Taml">Tamil (தமிழ்)</option>
              </select>
            </div>

            <div className="download-cards-grid">
              {filteredCatalog.map((item) => renderCatalogCard(item))}
            </div>

            {filteredCatalog.length === 0 && (
              <div className="m3-section-block" style={{ textAlign: "center", padding: 24 }}>
                No models match this filter right now.
              </div>
            )}
          </section>

          {/* Local Offline AI (Ollama) Models */}
          <section className="m3-card">
            <div className="card-header-row">
              <div>
                <h2 className="section-heading">
                  Local Private AI Models (Ollama — Zero Docker)
                </h2>
                <p className="section-caption">
                  Download offline chat AI models straight from the browser with live progress.
                  (Skip this completely if you use Cloud AI like Gemini or OpenAI.)
                </p>
              </div>
              <div className="chips-row">
                <span
                  className={`m3-badge ${services?.ollama.running ? "ok" : "warn"}`}
                >
                  {services?.ollama.running
                    ? `Ollama Online (${services.ollama.models.length} installed)`
                    : services?.ollama.cliInstalled
                      ? "Ollama Stopped"
                      : "Ollama Not Installed"}
                </span>
                {services?.ollama.cliInstalled && !services.ollama.running && (
                  <button
                    type="button"
                    className="m3-btn filled"
                    disabled={!isSuperadmin}
                    onClick={() => void onStartService("ollama")}
                  >
                    <Play size={14} /> Start Ollama
                  </button>
                )}
              </div>
            </div>

            {!services?.ollama.running ? (
              <div className="m3-section-block">
                <p className="section-caption" style={{ margin: 0 }}>
                  {services?.ollama.detail ||
                    "Install Ollama from ollama.com if you want 100% offline chat AI, then click Refresh or Start Ollama."}
                </p>
              </div>
            ) : (
              <>
                <div className="download-cards-grid">
                  {OLLAMA_RECOMMENDED_MODELS.map((rec) => {
                    const id = `ollama:${rec.tag}`;
                    const state = downloadMap.get(id);
                    const installed = services.ollama.models.some((m) => m.name === rec.tag);
                    const isWorking =
                      state?.status === "downloading" || state?.status === "queued";
                    const isPaused = state?.status === "paused";
                    return (
                      <article key={rec.tag} className="m3-section-block">
                        <div className="card-header-row">
                          <div>
                            <strong>{rec.name}</strong>
                            <div className="mono section-caption">{rec.tag}</div>
                          </div>
                          <span className={`m3-badge ${installed ? "ok" : ""}`}>
                            {installed ? "Installed" : formatCatalogBytes(rec.estimatedBytes)}
                          </span>
                        </div>
                        <p className="section-caption" style={{ margin: 0 }}>
                          {rec.description} • {rec.ramRequirement}
                        </p>

                        {(isWorking || isPaused || state?.status === "error") && state && (
                          <div
                            className={`upload-progress-card ${
                              state.status === "error" ? "error" : ""
                            }`}
                          >
                            <div className="card-header-row" style={{ fontSize: "0.8rem" }}>
                              <span>{state.statusMessage}</span>
                              <span className="mono">
                                {formatCatalogBytes(state.downloadedBytes)} /{" "}
                                {formatCatalogBytes(state.totalBytes || rec.estimatedBytes)} (
                                {state.percent.toFixed(1)}%)
                              </span>
                            </div>
                            <div className="upload-progress-track">
                              <div
                                className="upload-progress-fill"
                                style={{ width: `${Math.max(2, state.percent)}%` }}
                              />
                            </div>
                            {state.error && (
                              <span style={{ color: "var(--md-danger)", fontSize: "0.8rem" }}>
                                {state.error}
                              </span>
                            )}
                          </div>
                        )}

                        <div className="chips-row" style={{ justifyContent: "flex-end" }}>
                          {!installed && !isWorking && (
                            <button
                              type="button"
                              className="m3-btn filled"
                              disabled={!isSuperadmin}
                              onClick={() => void onStartDownload(id)}
                            >
                              {isPaused ? <Play size={14} /> : <Download size={14} />}
                              {isPaused ? copy.settings.resumeBtn : copy.settings.downloadBtn}
                            </button>
                          )}
                          {isWorking && (
                            <>
                              <button
                                type="button"
                                className="m3-btn tonal"
                                disabled={!isSuperadmin}
                                onClick={() => void onPauseDownload(id)}
                              >
                                <Pause size={14} /> {copy.settings.pauseBtn}
                              </button>
                              <button
                                type="button"
                                className="m3-btn danger"
                                disabled={!isSuperadmin}
                                onClick={() => void onCancelDownload(id)}
                              >
                                <Square size={13} /> {copy.settings.stopCancelBtn}
                              </button>
                            </>
                          )}
                          {installed && (
                            <button
                              type="button"
                              className="m3-btn danger"
                              disabled={!isSuperadmin}
                              onClick={() => void onDeleteModel(id)}
                            >
                              <Trash2 size={14} /> {copy.settings.deleteBtn}
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>

                {/* Custom Ollama pull input */}
                <div className="card-header-row" style={{ marginTop: 6 }}>
                  <div style={{ display: "flex", gap: 8, flex: "1 1 300px" }}>
                    <input
                      className="m3-input"
                      disabled={!isSuperadmin}
                      value={customOllamaTag}
                      onChange={(e) => setCustomOllamaTag(e.target.value)}
                      placeholder="Pull any Ollama model tag (e.g. mistral:7b)"
                    />
                    <button
                      type="button"
                      className="m3-btn tonal"
                      disabled={!isSuperadmin || !customOllamaTag.trim()}
                      onClick={() => {
                        const tag = customOllamaTag.trim();
                        if (!tag) return;
                        void onStartDownload(`ollama:${tag}`);
                        setCustomOllamaTag("");
                      }}
                    >
                      <Download size={14} /> Pull Model
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Native Services & Optional Docker */}
      {subTab === "services" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <section className="m3-card">
            <div className="card-header-row">
              <div>
                <h2 className="section-heading">
                  Local Native Background Services (Zero Docker)
                </h2>
                <p className="section-caption">
                  Start, stop, or inspect local Whisper speech servers and Ollama directly from
                  this page — no terminal commands required.
                </p>
              </div>
              <button
                type="button"
                className="m3-btn tonal"
                onClick={() => void onRefreshAll()}
              >
                <RefreshCw size={14} /> Refresh Status
              </button>
            </div>

            <div className="download-cards-grid">
              {(services?.nativeServices ?? []).map((svc) => renderServiceCard(svc))}
            </div>
          </section>

          <section className="m3-card">
            <div className="card-header-row">
              <div>
                <h2 className="section-heading">
                  Optional Docker Services (Self-Hosted SIP Telephony Only)
                </h2>
                <p className="section-caption">{copy.settings.zeroDockerBanner}</p>
              </div>
              <div className="chips-row">
                <span
                  className={`m3-badge ${services?.docker.daemonRunning ? "ok" : ""}`}
                >
                  {services?.docker.daemonRunning
                    ? "Docker Engine Running"
                    : services?.docker.cliInstalled
                      ? "Docker Stopped"
                      : "Docker Not Installed (Optional)"}
                </span>
                {services?.docker.desktopInstalled && !services.docker.daemonRunning && (
                  <button
                    type="button"
                    className="m3-btn filled"
                    disabled={!isSuperadmin}
                    onClick={() => void onStartService("docker-desktop")}
                  >
                    <Play size={14} /> {copy.settings.startDockerDesktopBtn}
                  </button>
                )}
              </div>
            </div>

            <div className="m3-section-block" style={{ padding: "10px 14px" }}>
              <span className="section-caption">
                {services?.docker.dockerInfoDetail ||
                  "Docker is optional. Browser voice studio works natively without Docker."}
              </span>
            </div>

            <div className="download-cards-grid">
              {(services?.docker.services ?? []).map((svc) => renderServiceCard(svc))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: General & Account Shortcuts */}
      {subTab === "general" && (
        <section className="m3-card">
          <h2 className="section-heading">System Display & Account Controls</h2>

          <div className="m3-section-block">
            <div className="card-header-row">
              <div>
                <strong style={{ fontSize: "0.92rem" }}>
                  <Globe size={14} style={{ verticalAlign: "middle", marginRight: 6 }} />
                  {copy.account.systemLangTitle}
                </strong>
                <p className="section-caption">{copy.account.systemLangHint}</p>
              </div>
              <div className="chips-row">
                {(
                  [
                    { id: "en", label: "English" },
                    { id: "si", label: "සිංහල" },
                    { id: "ta", label: "தமிழ்" },
                  ] as { id: UiLanguage; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`m3-btn ${uiLang === opt.id ? "filled" : "tonal"}`}
                    onClick={() => onChangeUiLang(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="m3-section-block">
            <div className="card-header-row">
              <div>
                <strong style={{ fontSize: "0.92rem" }}>Color Theme & Memory Learning</strong>
                <p className="section-caption">
                  Switch light/dark theme or toggle automatic memory learning.
                </p>
              </div>
              <div className="chips-row">
                <button type="button" className="m3-btn tonal" onClick={onToggleTheme}>
                  {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
                  {theme === "dark" ? copy.nav.themeLight : copy.nav.themeDark}
                </button>
                <button type="button" className="m3-btn" onClick={onToggleAutoLearn}>
                  {autoLearnEnabled ? copy.account.autoSaveOn : copy.account.autoSaveOff}
                </button>
              </div>
            </div>
          </div>

          <div className="m3-section-block">
            <div className="card-header-row">
              <div>
                <strong style={{ fontSize: "0.92rem" }}>Quick Actions</strong>
                <p className="section-caption">
                  Re-open the beginner setup wizard, edit active AI keys, or export/restore a full
                  backup file.
                </p>
              </div>
              <div className="chips-row">
                <button type="button" className="m3-btn tonal" onClick={onOpenWizard}>
                  <RotateCcw size={14} /> {copy.settings.reopenWizardBtn}
                </button>
                <button type="button" className="m3-btn tonal" onClick={onOpenModelsTab}>
                  <SlidersHorizontal size={14} /> {copy.diagnostics.fixInModelsBtn}
                </button>
                <button type="button" className="m3-btn filled" onClick={onOpenAccountModal}>
                  <UserCog size={14} /> {copy.settings.openAccountBtn}
                </button>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
