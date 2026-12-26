import { useState } from "react";
import {
  AlertTriangle,
  Globe,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import type {
  AuthUser,
  BackupRestoreMode,
  UiLanguage,
  VoiceRagBackupBundle,
} from "@voice-rag/shared";
import { getCopy } from "../lib/i18n";
import {
  BackupRestorePanel,
  type BackupExportActionResult,
  type BackupImportActionResult,
} from "./BackupRestorePanel.js";
import { AnimatedCheckbox, SuccessCheck } from "./MotionPrimitives.js";

interface AccountModalProps {
  user: AuthUser;
  uiLang: UiLanguage;
  onChangeUiLang: (lang: UiLanguage) => void;
  autoLearnEnabled: boolean;
  onToggleAutoLearn: () => void;
  sessionCount: number;
  docCount: number;
  memoryCount: number;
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
  onClose: () => void;
  onUpdateEmail: (
    newEmail: string,
    currentPassword?: string
  ) => Promise<{ ok: boolean; message: string }>;
  onChangePassword: (
    currentPassword: string | undefined,
    newPassword: string
  ) => Promise<{ ok: boolean; message: string }>;
  onClearAllData: () => Promise<void>;
  onOpenSettings?: () => void;
  onLogout: () => Promise<void>;
}

export function AccountModal({
  user,
  uiLang,
  onChangeUiLang,
  autoLearnEnabled,
  onToggleAutoLearn,
  sessionCount,
  docCount,
  memoryCount,
  onExportBackup,
  onImportBackup,
  onClose,
  onUpdateEmail,
  onChangePassword,
  onClearAllData,
  onOpenSettings,
  onLogout,
}: AccountModalProps) {
  const copy = getCopy(uiLang);
  const [newEmail, setNewEmail] = useState(user.email);
  const [emailPassword, setEmailPassword] = useState("");
  const [emailStatus, setEmailStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [savingEmail, setSavingEmail] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwdStatus, setPwdStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [savingPwd, setSavingPwd] = useState(false);

  const [confirmErase, setConfirmErase] = useState(false);
  const [erasing, setErasing] = useState(false);

  const handleSaveEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailStatus(null);
    setSavingEmail(true);
    try {
      const res = await onUpdateEmail(newEmail, emailPassword || undefined);
      setEmailStatus({ ok: res.ok, msg: res.message });
      if (res.ok) setEmailPassword("");
    } finally {
      setSavingEmail(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdStatus(null);
    if (newPassword.length < 8) {
      setPwdStatus({ ok: false, msg: "New password must be at least 8 characters." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdStatus({ ok: false, msg: "New passwords do not match." });
      return;
    }
    setSavingPwd(true);
    try {
      const res = await onChangePassword(currentPassword || undefined, newPassword);
      setPwdStatus({ ok: res.ok, msg: res.message });
      if (res.ok) {
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
      }
    } finally {
      setSavingPwd(false);
    }
  };

  const handleConfirmClearAll = async () => {
    setErasing(true);
    try {
      await onClearAllData();
      setConfirmErase(false);
    } finally {
      setErasing(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Account and Local Data Settings"
    >
      <div className="m3-card account-modal">
        <div className="card-header-row">
          <div>
            <h2 className="section-heading">
              {user.displayName}{" "}
              <span className="section-caption" style={{ fontWeight: 500 }}>
                ({copy.account.title})
              </span>
            </h2>
            <div className="chips-row" style={{ marginTop: 4 }}>
              <span className="m3-badge primary">{user.email}</span>
              <span className="m3-badge">
                {user.role === "superadmin" ? copy.nav.superadminRole : copy.nav.memberRole}
              </span>
              <span className="m3-badge ok">
                {user.authProvider === "gmail" ? "Gmail Account" : "Local Account"}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="m3-btn m3-icon-btn"
            onClick={onClose}
            aria-label="Close account modal"
          >
            <X size={16} />
          </button>
        </div>

        {/* System Display Language Switcher (English | සිංහල | தமிழ்) */}
        <div className="m3-section-block">
          <div className="card-header-row">
            <div>
              <strong style={{ fontSize: "0.92rem" }}>
                <Globe size={14} style={{ verticalAlign: "middle", marginRight: 6 }} />
                {copy.account.systemLangTitle}
              </strong>
              <p className="section-caption">{copy.account.systemLangHint}</p>
            </div>
          </div>
          <div className="chips-row">
            {(
              [
                { id: "en", label: "English" },
                { id: "si", label: "සිංහල (Sinhala)" },
                { id: "ta", label: "தமிழ் (Tamil)" },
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

        {/* Change Email */}
        <form className="m3-section-block" onSubmit={handleSaveEmail}>
          <strong style={{ fontSize: "0.92rem" }}>
            <Mail size={14} style={{ verticalAlign: "middle", marginRight: 6 }} />
            {copy.account.updateEmailTitle}
          </strong>
          <div className="two-col-fields">
            <div className="m3-field">
              <label>{copy.account.emailAddressLabel}</label>
              <input
                type="email"
                required
                className="m3-input"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
              />
            </div>
            <div className="m3-field">
              <label>{copy.account.currentPassword}</label>
              <input
                type="password"
                className="m3-input"
                value={emailPassword}
                onChange={(e) => setEmailPassword(e.target.value)}
                placeholder="Verify password"
              />
            </div>
          </div>
          <div className="card-header-row">
            <div>
              {emailStatus && (
                <span className={`m3-badge ${emailStatus.ok ? "ok" : "err"}`}>
                  {emailStatus.ok && <SuccessCheck size={15} />}
                  {emailStatus.msg}
                </span>
              )}
            </div>
            <button type="submit" className="m3-btn tonal" disabled={savingEmail}>
              {savingEmail ? "..." : copy.account.saveEmailBtn}
            </button>
          </div>
        </form>

        {/* Change Password */}
        <form className="m3-section-block" onSubmit={handleSavePassword}>
          <strong style={{ fontSize: "0.92rem" }}>
            <KeyRound size={14} style={{ verticalAlign: "middle", marginRight: 6 }} />
            {copy.account.changePasswordTitle}
          </strong>
          <div className="three-col-fields">
            <div className="m3-field">
              <label>{copy.account.currentPassword}</label>
              <input
                type="password"
                className="m3-input"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder={user.authProvider === "gmail" ? "Optional if unset" : "Current"}
              />
            </div>
            <div className="m3-field">
              <label>{copy.account.newPassword}</label>
              <input
                type="password"
                required
                minLength={8}
                className="m3-input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 chars"
              />
            </div>
            <div className="m3-field">
              <label>Confirm Password</label>
              <input
                type="password"
                required
                minLength={8}
                className="m3-input"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat new"
              />
            </div>
          </div>
          <div className="card-header-row">
            <div>
              {pwdStatus && (
                <span className={`m3-badge ${pwdStatus.ok ? "ok" : "err"}`}>
                  {pwdStatus.ok && <SuccessCheck size={15} />}
                  {pwdStatus.msg}
                </span>
              )}
            </div>
            <button type="submit" className="m3-btn tonal" disabled={savingPwd}>
              {savingPwd ? "..." : copy.account.updatePasswordBtn}
            </button>
          </div>
        </form>

        {/* Export & Import Backup (Whole Memory + Settings in One File) */}
        <BackupRestorePanel
          uiLang={uiLang}
          userRole={user.role}
          docCount={docCount}
          memoryCount={memoryCount}
          sessionCount={sessionCount}
          onExportBackup={onExportBackup}
          onImportBackup={onImportBackup}
        />

        {/* Self-Updating Local Storage & Clear All Data */}
        <div className="m3-section-block">
          <div className="card-header-row">
            <div>
              <strong style={{ fontSize: "0.92rem" }}>
                <RefreshCw size={14} style={{ verticalAlign: "middle", marginRight: 6 }} />
                {copy.account.autoMemoryTitle}
              </strong>
              <p className="section-caption">
                {copy.account.autoMemoryDesc}
              </p>
            </div>
            <AnimatedCheckbox
              checked={autoLearnEnabled}
              onChange={() => onToggleAutoLearn()}
              label={autoLearnEnabled ? copy.account.autoSaveOn : copy.account.autoSaveOff}
            />
          </div>

          <div className="m3-divider" />

          <div className="card-header-row">
            <div>
              <div style={{ fontWeight: 700, fontSize: "0.86rem", color: "var(--md-danger)" }}>
                <AlertTriangle size={14} style={{ verticalAlign: "middle", marginRight: 5 }} />
                {copy.account.dangerZoneTitle} ({sessionCount} / {docCount} / {memoryCount})
              </div>
              <div className="section-caption">
                {copy.account.dangerZoneDesc}
              </div>
            </div>

            {!confirmErase ? (
              <button
                type="button"
                className="m3-btn danger"
                onClick={() => setConfirmErase(true)}
              >
                <Trash2 size={14} /> {copy.account.clearAllBtn}
              </button>
            ) : (
              <div className="chips-row">
                <button
                  type="button"
                  className="m3-btn"
                  onClick={() => setConfirmErase(false)}
                  disabled={erasing}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="m3-btn recording"
                  onClick={() => void handleConfirmClearAll()}
                  disabled={erasing}
                >
                  {erasing ? copy.account.clearingBtn : copy.account.clearAllBtn}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="card-header-row">
          <span style={{ fontSize: "0.8rem", color: "var(--md-on-surface-variant)" }}>
            {copy.account.signedInAs} {user.authProvider}
          </span>
          <div className="chips-row">
            {onOpenSettings && (
              <button
                type="button"
                className="m3-btn tonal"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
              >
                {copy.nav.settings}
              </button>
            )}
            <button type="button" className="m3-btn" onClick={() => void onLogout()}>
              <LogOut size={15} /> {copy.account.signOutBtn}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
