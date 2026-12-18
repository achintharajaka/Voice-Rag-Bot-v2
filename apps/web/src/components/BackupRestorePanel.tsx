import { useState } from "react";
import {
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  FileArchive,
  KeyRound,
  ShieldCheck,
  Upload,
} from "lucide-react";
import type {
  BackupImportResult,
  BackupRestoreMode,
  UiLanguage,
  UserRole,
  VoiceRagBackupBundle,
} from "@voice-rag/shared";
import { getCopy } from "../lib/i18n.js";
import { formatByteSize } from "../lib/ui-types.js";
import { AnimatedCheckbox, SuccessCheck } from "./MotionPrimitives.js";

export interface BackupExportActionResult {
  ok: boolean;
  message: string;
  fileName?: string;
  byteSize?: number;
}

export interface BackupImportActionResult {
  ok: boolean;
  message: string;
  result?: BackupImportResult;
}

interface BackupRestorePanelProps {
  uiLang: UiLanguage;
  userRole: UserRole;
  docCount: number;
  memoryCount: number;
  sessionCount: number;
  onExportBackup: (opts: {
    includeSecrets: boolean;
    passphrase?: string;
  }) => Promise<BackupExportActionResult>;
  onImportBackup: (
    opts: {
      bundle: VoiceRagBackupBundle;
      mode: BackupRestoreMode;
      passphrase?: string;
      restoreSettings: boolean;
      restoreMemory: boolean;
    },
    onProgress?: (percent: number, phase: "uploading" | "restoring") => void
  ) => Promise<BackupImportActionResult>;
}

export function BackupRestorePanel({
  uiLang,
  userRole,
  docCount,
  memoryCount,
  sessionCount,
  onExportBackup,
  onImportBackup,
}: BackupRestorePanelProps) {
  const copy = getCopy(uiLang);
  const isSuperadmin = userRole === "superadmin";

  const [modeTab, setModeTab] = useState<"export" | "import">("export");

  // Export state
  const [includeSecrets, setIncludeSecrets] = useState(false);
  const [exportPassphrase, setExportPassphrase] = useState("");
  const [showExportPass, setShowExportPass] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  // Import state
  const [selectedFileName, setSelectedFileName] = useState<string>("");
  const [selectedFileSize, setSelectedFileSize] = useState<number>(0);
  const [parsedBundle, setParsedBundle] = useState<VoiceRagBackupBundle | null>(null);
  const [restoreMode, setRestoreMode] = useState<BackupRestoreMode>("replace");
  const [restoreSettings, setRestoreSettings] = useState(true);
  const [restoreMemory, setRestoreMemory] = useState(true);
  const [importPassphrase, setImportPassphrase] = useState("");
  const [showImportPass, setShowImportPass] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{
    percent: number;
    phase: "uploading" | "restoring";
  } | null>(null);
  const [importStatus, setImportStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  const handleExportSubmit = async () => {
    setExportStatus(null);
    if (includeSecrets && exportPassphrase.trim().length < 6) {
      setExportStatus({
        ok: false,
        msg: copy.backup.passphraseLabel,
      });
      return;
    }
    setExporting(true);
    try {
      const res = await onExportBackup({
        includeSecrets: isSuperadmin && includeSecrets,
        passphrase: isSuperadmin && includeSecrets ? exportPassphrase : undefined,
      });
      setExportStatus({
        ok: res.ok,
        msg: res.ok && res.byteSize
          ? `${res.message} (${formatByteSize(res.byteSize)})`
          : res.message,
      });
    } finally {
      setExporting(false);
    }
  };

  const handlePickFile = async (file: File | undefined) => {
    setImportStatus(null);
    if (!file) return;
    setSelectedFileName(file.name);
    setSelectedFileSize(file.size);
    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText) as Partial<VoiceRagBackupBundle>;
      if (
        parsed?.format !== "voicerag-backup" ||
        parsed?.version !== 1 ||
        !parsed.settings ||
        !parsed.memory
      ) {
        setParsedBundle(null);
        setImportStatus({ ok: false, msg: copy.backup.invalidFileError });
        return;
      }
      setParsedBundle(parsed as VoiceRagBackupBundle);
      setImportPassphrase("");
    } catch {
      setParsedBundle(null);
      setImportStatus({ ok: false, msg: copy.backup.invalidFileError });
    }
  };

  const hasEncryptedSecrets = Boolean(parsedBundle?.settings?.encryptedSecrets);
  const needsUnlockPassphrase =
    hasEncryptedSecrets && isSuperadmin && restoreSettings;

  const previewDocs =
    parsedBundle?.summary?.documentCount ??
    new Set((parsedBundle?.memory?.documents ?? []).map((d) => d.source_id)).size;
  const previewMemories =
    parsedBundle?.summary?.memoryCount ?? (parsedBundle?.memory?.memories ?? []).length;
  const previewSessions =
    parsedBundle?.summary?.conversationSessionCount ??
    (parsedBundle?.memory?.conversations?.sessions ?? []).length;
  const previewGlossaries =
    parsedBundle?.summary?.customGlossaryCount ??
    (parsedBundle?.memory?.customGlossaries ?? []).length;

  const handleImportSubmit = async () => {
    if (!parsedBundle || (!restoreSettings && !restoreMemory)) return;
    if (needsUnlockPassphrase && !importPassphrase) {
      setImportStatus({
        ok: false,
        msg: copy.backup.unlockPassphraseLabel,
      });
      return;
    }
    setImportStatus(null);
    setImporting(true);
    setImportProgress({ percent: 0, phase: "uploading" });
    try {
      const res = await onImportBackup(
        {
          bundle: parsedBundle,
          mode: restoreMode,
          passphrase: needsUnlockPassphrase ? importPassphrase : undefined,
          restoreSettings,
          restoreMemory,
        },
        (percent, phase) => setImportProgress({ percent, phase })
      );
      setImportStatus({ ok: res.ok, msg: res.message });
      if (res.ok) {
        setImportPassphrase("");
      }
    } finally {
      setImporting(false);
      setImportProgress(null);
    }
  };

  return (
    <div className="m3-section-block" style={{ gap: 12 }}>
      <div className="card-header-row" style={{ gap: 10 }}>
        <div>
          <strong style={{ fontSize: "0.94rem" }}>
            <FileArchive size={15} style={{ verticalAlign: "middle", marginRight: 6 }} />
            {copy.backup.title}
          </strong>
          <p className="section-caption">{copy.backup.subtitle}</p>
        </div>

        <div className="m3-segmented">
          <button
            type="button"
            className={`m3-seg-btn ${modeTab === "export" ? "active" : ""}`}
            onClick={() => setModeTab("export")}
          >
            <Download size={13} /> {copy.backup.exportTab}
          </button>
          <button
            type="button"
            className={`m3-seg-btn ${modeTab === "import" ? "active" : ""}`}
            onClick={() => setModeTab("import")}
          >
            <Upload size={13} /> {copy.backup.importTab}
          </button>
        </div>
      </div>

      {modeTab === "export" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="chips-row">
            <span className="m3-badge primary">
              {isSuperadmin ? copy.backup.scopeSystem : copy.backup.scopeUser}
            </span>
            <span className="m3-badge">
              {copy.backup.docsLabel}: {docCount}
            </span>
            <span className="m3-badge">
              {copy.backup.memoriesLabel}: {memoryCount}
            </span>
            <span className="m3-badge">
              {copy.backup.sessionsLabel}: {sessionCount}
            </span>
          </div>

          {isSuperadmin && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 8,
                padding: "10px 12px",
                borderRadius: 12,
                background: "var(--md-surface)",
                border: "1px solid var(--md-outline-variant)",
              }}
            >
              <AnimatedCheckbox
                checked={includeSecrets}
                onChange={() => {
                  setIncludeSecrets((v) => !v);
                  setExportStatus(null);
                }}
                label={copy.backup.includeSecretsLabel}
              />
              <p className="section-caption" style={{ margin: 0 }}>
                <ShieldCheck size={13} style={{ verticalAlign: "middle", marginRight: 5 }} />
                {copy.backup.includeSecretsHint}
              </p>

              {includeSecrets && (
                <div className="m3-field" style={{ marginTop: 4 }}>
                  <label>
                    <KeyRound size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                    {copy.backup.passphraseLabel}
                  </label>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <input
                      type={showExportPass ? "text" : "password"}
                      className="m3-input"
                      value={exportPassphrase}
                      onChange={(e) => setExportPassphrase(e.target.value)}
                      placeholder={copy.backup.passphrasePlaceholder}
                      minLength={6}
                    />
                    <button
                      type="button"
                      className="m3-btn m3-icon-btn"
                      onClick={() => setShowExportPass((v) => !v)}
                      aria-label="Toggle passphrase visibility"
                    >
                      {showExportPass ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                  <span className="section-caption">{copy.backup.passphraseHint}</span>
                </div>
              )}
            </div>
          )}

          <div className="card-header-row" style={{ gap: 10 }}>
            <div>
              {exportStatus && (
                <span className={`m3-badge ${exportStatus.ok ? "ok" : "err"}`}>
                  {exportStatus.ok && <SuccessCheck size={14} />}
                  {exportStatus.msg}
                </span>
              )}
            </div>
            <button
              type="button"
              className="m3-btn filled"
              onClick={() => void handleExportSubmit()}
              disabled={exporting}
            >
              <Download size={14} />
              {exporting ? copy.backup.exportingBtn : copy.backup.exportBtn}
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <label className="dropzone" style={{ padding: "14px 16px" }}>
            <input
              type="file"
              accept=".json,.voicerag-backup.json,application/json"
              style={{ display: "none" }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                void handlePickFile(f);
                e.target.value = "";
              }}
            />
            <Upload size={19} color="var(--md-primary)" />
            <div style={{ fontWeight: 600, fontSize: "0.9rem", marginTop: 4 }}>
              {selectedFileName
                ? `${selectedFileName} (${formatByteSize(selectedFileSize)})`
                : copy.backup.selectFilePrompt}
            </div>
          </label>

          {parsedBundle && (
            <div
              className="upload-progress-card"
              style={{ gap: 10, padding: "12px 14px" }}
            >
              <div className="card-header-row" style={{ gap: 8 }}>
                <strong style={{ fontSize: "0.88rem" }}>
                  <CheckCircle2
                    size={14}
                    color="var(--md-primary)"
                    style={{ verticalAlign: "middle", marginRight: 5 }}
                  />
                  {copy.backup.previewTitle} —{" "}
                  {new Date(parsedBundle.exportedAt).toLocaleString()}
                </strong>
                <div className="chips-row">
                  <span className="m3-badge primary">
                    {parsedBundle.scope === "system"
                      ? copy.backup.scopeSystem
                      : copy.backup.scopeUser}
                  </span>
                  <span className={`m3-badge ${hasEncryptedSecrets ? "ok" : ""}`}>
                    {hasEncryptedSecrets
                      ? copy.backup.encryptedSecretsBadge
                      : copy.backup.noSecretsBadge}
                  </span>
                </div>
              </div>

              <div className="chips-row">
                <span className="m3-badge">
                  {copy.backup.docsLabel}: {previewDocs}
                </span>
                <span className="m3-badge">
                  {copy.backup.memoriesLabel}: {previewMemories}
                </span>
                <span className="m3-badge">
                  {copy.backup.sessionsLabel}: {previewSessions}
                </span>
                <span className="m3-badge">
                  {copy.backup.glossariesLabel}: {previewGlossaries}
                </span>
              </div>

              <div className="two-col-fields" style={{ gap: 10 }}>
                <div className="m3-field">
                  <label>{copy.backup.restoreModeLabel}</label>
                  <div className="m3-segmented">
                    <button
                      type="button"
                      className={`m3-seg-btn ${restoreMode === "replace" ? "active" : ""}`}
                      onClick={() => setRestoreMode("replace")}
                    >
                      {copy.backup.modeReplaceLabel}
                    </button>
                    <button
                      type="button"
                      className={`m3-seg-btn ${restoreMode === "merge" ? "active" : ""}`}
                      onClick={() => setRestoreMode("merge")}
                    >
                      {copy.backup.modeMergeLabel}
                    </button>
                  </div>
                  <span className="section-caption">
                    {restoreMode === "replace"
                      ? copy.backup.modeReplaceHint
                      : copy.backup.modeMergeHint}
                  </span>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "center",
                    gap: 6,
                  }}
                >
                  <AnimatedCheckbox
                    checked={restoreSettings}
                    onChange={() => setRestoreSettings((v) => !v)}
                    label={copy.backup.restoreSettingsCheck}
                  />
                  <AnimatedCheckbox
                    checked={restoreMemory}
                    onChange={() => setRestoreMemory((v) => !v)}
                    label={copy.backup.restoreMemoryCheck}
                  />
                </div>
              </div>

              {needsUnlockPassphrase && (
                <div className="m3-field">
                  <label>
                    <KeyRound size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                    {copy.backup.unlockPassphraseLabel}
                  </label>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <input
                      type={showImportPass ? "text" : "password"}
                      className="m3-input"
                      value={importPassphrase}
                      onChange={(e) => setImportPassphrase(e.target.value)}
                      placeholder={copy.backup.unlockPassphrasePlaceholder}
                    />
                    <button
                      type="button"
                      className="m3-btn m3-icon-btn"
                      onClick={() => setShowImportPass((v) => !v)}
                      aria-label="Toggle unlock passphrase visibility"
                    >
                      {showImportPass ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>
              )}

              {importProgress && (
                <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  <div className="upload-progress-track">
                    <div
                      className={`upload-progress-fill ${
                        importProgress.phase === "restoring" ? "indeterminate" : ""
                      }`}
                      style={{
                        width: `${Math.min(100, Math.max(6, importProgress.percent))}%`,
                      }}
                    />
                  </div>
                  <div className="section-caption mono" style={{ fontSize: "0.78rem" }}>
                    {importProgress.phase === "uploading"
                      ? `${importProgress.percent}%`
                      : copy.backup.restoringBtn}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="card-header-row" style={{ gap: 10 }}>
            <div>
              {importStatus && (
                <span className={`m3-badge ${importStatus.ok ? "ok" : "err"}`}>
                  {importStatus.ok && <SuccessCheck size={14} />}
                  {importStatus.msg}
                </span>
              )}
            </div>
            <button
              type="button"
              className="m3-btn filled"
              disabled={!parsedBundle || importing || (!restoreSettings && !restoreMemory)}
              onClick={() => void handleImportSubmit()}
            >
              <Upload size={14} />
              {importing ? copy.backup.restoringBtn : copy.backup.restoreBtn}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
