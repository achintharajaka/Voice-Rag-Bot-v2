import { useState } from "react";
import {
  AlertTriangle,
  KeyRound,
  LogOut,
  Mail,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import type { AuthUser } from "@voice-rag/shared";
import { AnimatedCheckbox, SuccessCheck } from "./MotionPrimitives.js";

interface AccountModalProps {
  user: AuthUser;
  autoLearnEnabled: boolean;
  onToggleAutoLearn: () => void;
  sessionCount: number;
  docCount: number;
  memoryCount: number;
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
  onLogout: () => Promise<void>;
}

export function AccountModal({
  user,
  autoLearnEnabled,
  onToggleAutoLearn,
  sessionCount,
  docCount,
  memoryCount,
  onClose,
  onUpdateEmail,
  onChangePassword,
  onClearAllData,
  onLogout,
}: AccountModalProps) {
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
            <h2 className="section-heading">{user.displayName}</h2>
            <div className="chips-row" style={{ marginTop: 4 }}>
              <span className="m3-badge primary">{user.email}</span>
              <span className="m3-badge">{user.role}</span>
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

        {/* Change Email */}
        <form className="m3-section-block" onSubmit={handleSaveEmail}>
          <strong style={{ fontSize: "0.92rem" }}>
            <Mail size={14} style={{ verticalAlign: "middle", marginRight: 6 }} />
            Change Email Address
          </strong>
          <div className="two-col-fields">
            <div className="m3-field">
              <label>New Email</label>
              <input
                type="email"
                required
                className="m3-input"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
              />
            </div>
            <div className="m3-field">
              <label>Current Password (required if set)</label>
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
              {savingEmail ? "Updating" : "Save Email"}
            </button>
          </div>
        </form>

        {/* Change Password */}
        <form className="m3-section-block" onSubmit={handleSavePassword}>
          <strong style={{ fontSize: "0.92rem" }}>
            <KeyRound size={14} style={{ verticalAlign: "middle", marginRight: 6 }} />
            Change Password
          </strong>
          <div className="three-col-fields">
            <div className="m3-field">
              <label>Current Password</label>
              <input
                type="password"
                className="m3-input"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder={user.authProvider === "gmail" ? "Optional if unset" : "Current"}
              />
            </div>
            <div className="m3-field">
              <label>New Password</label>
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
              {savingPwd ? "Updating" : "Save Password"}
            </button>
          </div>
        </form>

        {/* Self-Updating Local Storage & Clear All Data */}
        <div className="m3-section-block">
          <div className="card-header-row">
            <div>
              <strong style={{ fontSize: "0.92rem" }}>
                <RefreshCw size={14} style={{ verticalAlign: "middle", marginRight: 6 }} />
                Self-Updating Local Knowledge
              </strong>
              <p className="section-caption">
                Automatically learns facts, preferences, and terminology pairs into your active memory engine.
              </p>
            </div>
            <AnimatedCheckbox
              checked={autoLearnEnabled}
              onChange={() => onToggleAutoLearn()}
              label={autoLearnEnabled ? "Enabled" : "Paused"}
            />
          </div>

          <div className="m3-divider" />

          <div className="card-header-row">
            <div>
              <div style={{ fontWeight: 700, fontSize: "0.86rem", color: "var(--md-danger)" }}>
                <AlertTriangle size={14} style={{ verticalAlign: "middle", marginRight: 5 }} />
                Saved Data ({sessionCount} conversations, {docCount} docs, {memoryCount} memories)
              </div>
              <div className="section-caption">
                {user.role === "superadmin"
                  ? "Permanently clear all saved conversations, RAG documents, and memories."
                  : "Permanently clear all your saved conversations and personal memories."}
              </div>
            </div>

            {!confirmErase ? (
              <button
                type="button"
                className="m3-btn danger"
                onClick={() => setConfirmErase(true)}
              >
                <Trash2 size={14} /> Clear All Data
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
                  {erasing ? "Erasing" : "Erase Permanently"}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="card-header-row">
          <span style={{ fontSize: "0.8rem", color: "var(--md-on-surface-variant)" }}>
            Conversations and encrypted keys are persisted locally in SQLite.
          </span>
          <button type="button" className="m3-btn" onClick={() => void onLogout()}>
            <LogOut size={15} /> Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
