import { useState } from "react";
import {
  ChevronRight,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  UserPlus,
} from "lucide-react";
import type { AuthSessionResponse, UiLanguage } from "@voice-rag/shared";
import { getCopy } from "../lib/i18n";
import { BrandIcon } from "./BrandIcon.js";
import { ExpandablePanel, InteractiveTilt } from "./MotionPrimitives.js";

type AuthMode = "signin" | "signup" | "gmail";

interface AuthScreenProps {
  theme: "dark" | "light";
  uiLang: UiLanguage;
  onChangeUiLang: (lang: UiLanguage) => void;
  onToggleTheme: () => void;
  googleOAuthEnabled: boolean;
  initialError?: string | null;
  onAuthenticated: (session: AuthSessionResponse) => void;
}

function GoogleGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.4c-.2 1.3-.9 2.4-2 3.1v2.6h3.2c1.9-1.8 3-4.3 3-7.3 0-.7-.1-1.4-.2-2H12Z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.7 0 5-.9 6.7-2.4l-3.2-2.6c-.9.6-2.1 1-3.5 1-2.7 0-4.9-1.8-5.7-4.2H3v2.7C4.7 19.8 8.1 22 12 22Z"
      />
      <path
        fill="#FBBC05"
        d="M6.3 13.8c-.2-.6-.3-1.2-.3-1.8s.1-1.2.3-1.8V7.5H3C2.4 8.8 2 10.4 2 12s.4 3.2 1 4.5l3.3-2.7Z"
      />
      <path
        fill="#4285F4"
        d="M12 5.9c1.5 0 2.8.5 3.9 1.5l2.9-2.9C17 2.9 14.7 2 12 2 8.1 2 4.7 4.2 3 7.5l3.3 2.7C7.1 7.7 9.3 5.9 12 5.9Z"
      />
    </svg>
  );
}

type AuthErrorPayload = Partial<AuthSessionResponse> & { message?: string };

async function readJsonSafely(res: Response): Promise<AuthErrorPayload | null> {
  const raw = await res.text();
  if (!raw.trim()) return null;
  try {
    return JSON.parse(raw) as AuthErrorPayload;
  } catch {
    return null;
  }
}

function formatUnexpectedResponseError(status: number, action: string): string {
  return `Server returned HTTP ${status} with an empty or non-JSON response during ${action}. The backend may still be starting up or restarting.`;
}

export function AuthScreen({
  theme,
  uiLang,
  onChangeUiLang,
  onToggleTheme,
  googleOAuthEnabled,
  initialError,
  onAuthenticated,
}: AuthScreenProps) {
  const copy = getCopy(uiLang);
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [gmailAddress, setGmailAddress] = useState("");
  const [gmailName, setGmailName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showAuthHelp, setShowAuthHelp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [errorShakeKey, setErrorShakeKey] = useState(0);

  const showFormError = (msg: string) => {
    setError(msg);
    setErrorShakeKey((k) => k + 1);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await readJsonSafely(res);
      if (!data) {
        showFormError(formatUnexpectedResponseError(res.status, "sign in"));
        return;
      }
      if (!res.ok) {
        showFormError(data.message ?? "Sign in failed.");
        return;
      }
      onAuthenticated(data as AuthSessionResponse);
    } catch (err) {
      showFormError(err instanceof Error ? err.message : "Network error during sign in.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      showFormError(copy.auth.errPwdShort);
      return;
    }
    if (password !== confirmPassword) {
      showFormError(copy.auth.errPwdMatch);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          displayName: displayName.trim() || undefined,
        }),
      });
      const data = await readJsonSafely(res);
      if (!data) {
        showFormError(formatUnexpectedResponseError(res.status, "sign up"));
        return;
      }
      if (!res.ok) {
        showFormError(data.message ?? "Sign up failed.");
        return;
      }
      onAuthenticated(data as AuthSessionResponse);
    } catch (err) {
      showFormError(err instanceof Error ? err.message : "Network error during sign up.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleContinueWithGmail = () => {
    setError(null);
    if (googleOAuthEnabled) {
      window.location.href = "/api/auth/google/start";
      return;
    }
    setMode("gmail");
  };

  const handleGmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/gmail", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: gmailAddress,
          displayName: gmailName.trim() || undefined,
        }),
      });
      const data = await readJsonSafely(res);
      if (!data) {
        showFormError(formatUnexpectedResponseError(res.status, "Gmail sign in"));
        return;
      }
      if (!res.ok) {
        showFormError(data.message ?? "Gmail sign in failed.");
        return;
      }
      onAuthenticated(data as AuthSessionResponse);
    } catch (err) {
      showFormError(err instanceof Error ? err.message : "Network error during Gmail sign in.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-theme-toggle" style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div className="m3-segmented compact">
          {(
            [
              { id: "en", label: "EN" },
              { id: "si", label: "සිංහල" },
              { id: "ta", label: "தமிழ்" },
            ] as { id: UiLanguage; label: string }[]
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={`m3-seg-btn ${uiLang === opt.id ? "active" : ""}`}
              onClick={() => onChangeUiLang(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="m3-btn m3-icon-btn"
          onClick={onToggleTheme}
          title={theme === "dark" ? copy.nav.themeLight : copy.nav.themeDark}
          aria-label="Toggle color theme"
        >
          <span key={theme} className="icon-swap">
            {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
          </span>
        </button>
      </div>

      <InteractiveTilt>
        <div className="m3-card auth-card">
          <div className="auth-brand">
            <BrandIcon size={44} />
            <div>
              <h1 className="page-title" style={{ fontSize: "1.3rem" }}>
                Voice RAG Bot
              </h1>
              <p className="page-subtitle">
                {copy.auth.subtitle}
              </p>
            </div>
          </div>

          <div className="m3-segmented" style={{ alignSelf: "center" }}>
            <button
              type="button"
              className={`m3-seg-btn ${mode === "signin" ? "active" : ""}`}
              onClick={() => {
                setError(null);
                setMode("signin");
              }}
            >
              {copy.auth.signInTab}
            </button>
            <button
              type="button"
              className={`m3-seg-btn ${mode === "signup" ? "active" : ""}`}
              onClick={() => {
                setError(null);
                setMode("signup");
              }}
            >
              {copy.auth.signUpTab}
            </button>
          </div>

          {error && (
            <div
              key={errorShakeKey}
              className="error-banner"
              style={{ padding: "8px 12px", fontSize: "0.84rem" }}
            >
              <span>{error}</span>
            </div>
          )}

          {mode === "signin" && (
            <form onSubmit={handleSignIn} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="m3-field">
                <label>
                  <Mail size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                  {copy.auth.emailLabel}
                </label>
                <input
                  type="email"
                  required
                  className="m3-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="superadmin@rag.lk"
                  autoComplete="email"
                />
              </div>

              <div className="m3-field">
                <label>
                  <KeyRound size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                  {copy.auth.passwordLabel}
                </label>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    className="m3-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={copy.auth.passwordPlaceholder}
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    className="m3-btn m3-icon-btn"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    <span key={String(showPassword)} className="icon-swap">
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </span>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="m3-btn filled"
                style={{ minHeight: 42, width: "100%" }}
                disabled={submitting}
              >
                <LogIn size={16} /> {submitting ? copy.auth.signingInBtn : copy.auth.signInBtn}
              </button>

              <div className="m3-section-block" style={{ padding: "10px 12px", gap: 6 }}>
                <div className="card-header-row" style={{ gap: 8 }}>
                  <span style={{ fontSize: "0.8rem", color: "var(--md-on-surface-variant)" }}>
                    <ShieldCheck size={13} style={{ verticalAlign: "middle", marginRight: 4 }} />
                    {copy.auth.presetAdmin} <code className="mono">superadmin@rag.lk</code>
                  </span>
                  <button
                    type="button"
                    className="m3-btn"
                    style={{ minHeight: 28, padding: "0 10px", fontSize: "0.78rem" }}
                    onClick={() => {
                      setEmail("superadmin@rag.lk");
                      setPassword("12345678");
                    }}
                  >
                    {copy.auth.fillPreset}
                  </button>
                </div>
                <button
                  type="button"
                  className="learn-more-link"
                  onClick={() => setShowAuthHelp((v) => !v)}
                >
                  <span>{copy.auth.localSecurity}</span>
                  <ChevronRight size={14} />
                </button>
                <ExpandablePanel open={showAuthHelp}>
                  <div style={{ fontSize: "0.78rem", color: "var(--md-on-surface-variant)", paddingTop: 4 }}>
                    {copy.auth.localSecurityHint}
                  </div>
                </ExpandablePanel>
              </div>
            </form>
          )}

          {mode === "signup" && (
            <form onSubmit={handleSignUp} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="m3-field">
                <label>{copy.auth.fullNameLabel}</label>
                <input
                  type="text"
                  className="m3-input"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={copy.auth.fullNamePlaceholder}
                  autoComplete="name"
                />
              </div>

              <div className="m3-field">
                <label>{copy.auth.emailLabel}</label>
                <input
                  type="email"
                  required
                  className="m3-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                />
              </div>

              <div className="two-col-fields">
                <div className="m3-field">
                  <label>{copy.auth.password8Plus}</label>
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    className="m3-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                </div>
                <div className="m3-field">
                  <label>{copy.auth.confirmPassword}</label>
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    className="m3-input"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="m3-btn filled"
                style={{ minHeight: 42, width: "100%" }}
                disabled={submitting}
              >
                <UserPlus size={16} />{" "}
                {submitting ? copy.auth.creatingAccountBtn : copy.auth.createAccountBtn}
              </button>
            </form>
          )}

          {mode === "gmail" && (
            <form onSubmit={handleGmailSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ fontSize: "0.82rem", color: "var(--md-on-surface-variant)" }}>
                {copy.auth.gmailNotice}
              </div>

              <div className="m3-field">
                <label>{copy.auth.gmailAddress}</label>
                <input
                  type="email"
                  required
                  className="m3-input"
                  value={gmailAddress}
                  onChange={(e) => setGmailAddress(e.target.value)}
                  placeholder="yourname@gmail.com"
                  autoComplete="email"
                />
              </div>

              <div className="m3-field">
                <label>{copy.auth.displayNameOptional}</label>
                <input
                  type="text"
                  className="m3-input"
                  value={gmailName}
                  onChange={(e) => setGmailName(e.target.value)}
                  placeholder={copy.auth.fullNamePlaceholder}
                />
              </div>

              <button
                type="submit"
                className="m3-btn filled"
                style={{ minHeight: 42, width: "100%" }}
                disabled={submitting}
              >
                <GoogleGlyph />{" "}
                {submitting ? copy.auth.connectingBtn : copy.auth.continueGmailBtn}
              </button>

              <button
                type="button"
                className="m3-btn"
                onClick={() => {
                  setError(null);
                  setMode("signin");
                }}
              >
                {copy.auth.backToSignIn}
              </button>
            </form>
          )}

          {mode !== "gmail" && (
            <>
              <div className="divider-row">
                <span>{copy.auth.orDivider}</span>
              </div>
              <button
                type="button"
                className="m3-btn google-btn"
                style={{ width: "100%", minHeight: 42 }}
                onClick={handleContinueWithGmail}
              >
                <GoogleGlyph />
                {googleOAuthEnabled ? copy.auth.signInGoogle : copy.auth.signInGmail}
              </button>
            </>
          )}
        </div>
      </InteractiveTilt>
    </div>
  );
}
