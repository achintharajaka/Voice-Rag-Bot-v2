import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  AiProviderId,
  AuthProviderKind,
  AuthUser,
  BackupMemoryEngineSettingsSnapshot,
  BackupRestoreMode,
  BackupSecretsPayload,
  ConversationSessionSummary,
  GlossaryMatchSummary,
  InteractionMode,
  KnowledgeChunkMatch,
  LangCode,
  LatencyMetrics,
  MemoryEngineId,
  MemoryEngineRuntimeConfig,
  MemoryRecord,
  SavedConversationTurn,
  TelephonyCodec,
  UserPreferences,
  UserRole,
  VoiceTransportId,
  VoiceTransportPublicConfig,
  VoiceTransportRuntimeConfig,
} from "@voice-rag/shared";

export class AuthHttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "AuthHttpError";
  }
}

interface UserRow {
  id: string;
  email: string;
  display_name: string;
  role: UserRole;
  auth_provider: AuthProviderKind;
  password_hash: string;
  password_salt: string;
  google_sub: string | null;
  created_at: number;
  updated_at: number;
}

interface SessionRow {
  token_hash: string;
  user_id: string;
  created_at: number;
  expires_at: number;
}

interface SessionSummaryRow {
  session_id: string;
  title: string;
  src_lang: LangCode;
  tgt_lang: LangCode;
  created_at: number;
  updated_at: number;
  turn_count: number;
}

interface SavedTurnRow {
  turn_id: string;
  session_id: string;
  user_id: string;
  src_lang: LangCode;
  tgt_lang: LangCode;
  source_text: string;
  confidence: number;
  target_text: string;
  baseline_draft: string | null;
  interaction_mode?: InteractionMode | null;
  applied_glossaries_json: string;
  applied_knowledge_json: string;
  applied_memories_json: string;
  metrics_json: string | null;
  timestamp: number;
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PRESET_SUPERADMIN_EMAIL = "superadmin@rag.lk";
const PRESET_SUPERADMIN_PASSWORD = "12345678";

function hashPassword(password: string, saltHex: string): string {
  return crypto.scryptSync(password, Buffer.from(saltHex, "hex"), 64).toString("hex");
}

function verifyPassword(password: string, saltHex: string, storedHashHex: string): boolean {
  if (!saltHex || !storedHashHex) return false;
  const computed = Buffer.from(hashPassword(password, saltHex), "hex");
  const expected = Buffer.from(storedHashHex, "hex");
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function sanitizeDisplayName(raw: string | undefined, fallback: string): string {
  const value = (raw ?? "").trim();
  if (!value) return fallback;
  if (/[<>]/.test(value) || /javascript:/i.test(value) || /\bon\w+=/i.test(value)) {
    throw new AuthHttpError(
      400,
      "INVALID_DISPLAY_NAME",
      "Display name cannot contain HTML tags or scripts."
    );
  }
  return value.replace(/[\x00-\x1f\x7f"']/g, "").slice(0, 80) || fallback;
}

function maskSecretHint(secret: string): string {
  const s = secret.trim();
  if (s.length <= 8) return "••••••••";
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

function toAuthUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    authProvider: row.auth_provider,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class LocalPersistenceStore {
  private readonly db: DatabaseSync;
  private readonly googleClientId?: string;
  private readonly vaultKey: Buffer;
  private readonly authFailures = new Map<string, { count: number; resetAt: number }>();

  constructor(
    dbPath: string,
    opts?: {
      googleClientId?: string;
      authSecret?: string;
    }
  ) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.googleClientId = opts?.googleClientId;
    this.initSchema();
    this.vaultKey = this.loadOrInitVaultKey(opts?.authSecret);
    this.seedPresetSuperadmin();
  }

  private loadOrInitVaultKey(explicitSecret?: string): Buffer {
    if (explicitSecret) {
      return crypto.createHash("sha256").update(explicitSecret).digest();
    }
    const existing = this.db
      .prepare("SELECT value FROM app_meta WHERE key = 'vault_key_hex'")
      .get() as { value: string } | undefined;
    if (existing?.value) {
      return Buffer.from(existing.value, "hex");
    }
    const generated = crypto.randomBytes(32);
    this.db
      .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('vault_key_hex', ?)")
      .run(generated.toString("hex"));
    return generated;
  }

  get isGoogleOAuthEnabled(): boolean {
    return Boolean(this.googleClientId);
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS app_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        auth_provider TEXT NOT NULL DEFAULT 'local',
        password_hash TEXT NOT NULL DEFAULT '',
        password_salt TEXT NOT NULL DEFAULT '',
        google_sub TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS auth_sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_preferences (
        user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        preferences_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS conversation_sessions (
        session_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        src_lang TEXT NOT NULL,
        tgt_lang TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS conversation_turns (
        turn_id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL REFERENCES conversation_sessions(session_id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        src_lang TEXT NOT NULL,
        tgt_lang TEXT NOT NULL,
        source_text TEXT NOT NULL,
        confidence REAL NOT NULL,
        target_text TEXT NOT NULL,
        baseline_draft TEXT,
        applied_glossaries_json TEXT NOT NULL DEFAULT '[]',
        applied_knowledge_json TEXT NOT NULL DEFAULT '[]',
        applied_memories_json TEXT NOT NULL DEFAULT '[]',
        metrics_json TEXT,
        timestamp INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_turns_user_sess_ts
        ON conversation_turns(user_id, session_id, timestamp);
      CREATE INDEX IF NOT EXISTS idx_sess_user_upd
        ON conversation_sessions(user_id, updated_at);

      CREATE TABLE IF NOT EXISTS provider_credentials (
        provider TEXT PRIMARY KEY,
        encrypted_key TEXT NOT NULL DEFAULT '',
        iv TEXT NOT NULL DEFAULT '',
        auth_tag TEXT NOT NULL DEFAULT '',
        masked_hint TEXT NOT NULL DEFAULT '',
        base_url TEXT,
        model TEXT,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS memory_acl (
        memory_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS memory_engine_credentials (
        engine TEXT PRIMARY KEY,
        encrypted_key TEXT NOT NULL DEFAULT '',
        iv TEXT NOT NULL DEFAULT '',
        auth_tag TEXT NOT NULL DEFAULT '',
        masked_hint TEXT NOT NULL DEFAULT '',
        namespace TEXT NOT NULL DEFAULT 'default',
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS voice_transport_config (
        id TEXT PRIMARY KEY,
        transport TEXT NOT NULL,
        livekit_url TEXT NOT NULL,
        livekit_api_key TEXT NOT NULL,
        livekit_secret_enc TEXT NOT NULL DEFAULT '',
        livekit_secret_iv TEXT NOT NULL DEFAULT '',
        livekit_secret_tag TEXT NOT NULL DEFAULT '',
        livekit_secret_hint TEXT NOT NULL DEFAULT '',
        sip_port INTEGER NOT NULL DEFAULT 5060,
        sip_rtp_port_range TEXT NOT NULL DEFAULT '10000-20000',
        pbx_sip_domain TEXT NOT NULL DEFAULT '',
        pbx_sip_username TEXT NOT NULL DEFAULT '',
        pbx_password_enc TEXT NOT NULL DEFAULT '',
        pbx_password_iv TEXT NOT NULL DEFAULT '',
        pbx_password_tag TEXT NOT NULL DEFAULT '',
        pbx_password_hint TEXT NOT NULL DEFAULT '',
        pbx_fallback_extension TEXT NOT NULL DEFAULT '100',
        pipecat_url TEXT NOT NULL,
        jambonz_ws_url TEXT NOT NULL,
        codec_preference TEXT NOT NULL DEFAULT 'opus',
        updated_at INTEGER NOT NULL
      );
    `);

    const cols = this.db
      .prepare("PRAGMA table_info(conversation_turns)")
      .all() as { name: string }[];
    if (!cols.some((c) => c.name === "interaction_mode")) {
      this.db.exec(
        "ALTER TABLE conversation_turns ADD COLUMN interaction_mode TEXT DEFAULT 'translate'"
      );
    }

    const vtCols = this.db
      .prepare("PRAGMA table_info(voice_transport_config)")
      .all() as { name: string }[];
    const ensureVtCol = (name: string, ddl: string) => {
      if (!vtCols.some((c) => c.name === name)) {
        this.db.exec(`ALTER TABLE voice_transport_config ADD COLUMN ${name} ${ddl}`);
      }
    };
    ensureVtCol("asterisk_audiosocket_port", "INTEGER NOT NULL DEFAULT 9092");
    ensureVtCol("asterisk_ari_url", "TEXT NOT NULL DEFAULT ''");
    ensureVtCol("asterisk_ari_username", "TEXT NOT NULL DEFAULT ''");
    ensureVtCol("asterisk_ari_password_enc", "TEXT NOT NULL DEFAULT ''");
    ensureVtCol("asterisk_ari_password_iv", "TEXT NOT NULL DEFAULT ''");
    ensureVtCol("asterisk_ari_password_tag", "TEXT NOT NULL DEFAULT ''");
    ensureVtCol("asterisk_ari_password_hint", "TEXT NOT NULL DEFAULT ''");
    ensureVtCol("freeswitch_esl_host", "TEXT NOT NULL DEFAULT '127.0.0.1'");
    ensureVtCol("freeswitch_esl_port", "INTEGER NOT NULL DEFAULT 8021");
    ensureVtCol("freeswitch_esl_password_enc", "TEXT NOT NULL DEFAULT ''");
    ensureVtCol("freeswitch_esl_password_iv", "TEXT NOT NULL DEFAULT ''");
    ensureVtCol("freeswitch_esl_password_tag", "TEXT NOT NULL DEFAULT ''");
    ensureVtCol("freeswitch_esl_password_hint", "TEXT NOT NULL DEFAULT ''");
    ensureVtCol("opensips_mi_url", "TEXT NOT NULL DEFAULT 'http://127.0.0.1:8888/mi'");
  }

  private seedPresetSuperadmin(): void {
    const seededMeta = this.db
      .prepare("SELECT value FROM app_meta WHERE key = 'preset_superadmin_seeded'")
      .get() as { value: string } | undefined;

    const userCountRow = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM users")
      .get() as { cnt: number };

    // Only seed preset superadmin once when DB starts empty, so email changes persist forever.
    if (seededMeta?.value === "1" || userCountRow.cnt > 0) {
      if (!seededMeta) {
        this.db
          .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('preset_superadmin_seeded', '1')")
          .run();
      }
      return;
    }

    const now = Date.now();
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = hashPassword(PRESET_SUPERADMIN_PASSWORD, salt);
    const id = `usr_${crypto.randomUUID().slice(0, 12)}`;

    this.db
      .prepare(
        `INSERT INTO users (id, email, display_name, role, auth_provider, password_hash, password_salt, google_sub, created_at, updated_at)
         VALUES (?, ?, ?, 'superadmin', 'local', ?, ?, NULL, ?, ?)`
      )
      .run(id, PRESET_SUPERADMIN_EMAIL, "Super Admin", hash, salt, now, now);

    this.db
      .prepare("INSERT OR REPLACE INTO app_meta (key, value) VALUES ('preset_superadmin_seeded', '1')")
      .run();
  }

  private requireUserRowById(id: string): UserRow {
    const row = this.db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(id) as unknown as UserRow | undefined;
    if (!row) {
      throw new AuthHttpError(404, "USER_NOT_FOUND", "Account not found.");
    }
    return row;
  }

  private issueSession(user: UserRow): { token: string; user: AuthUser } {
    const now = Date.now();
    // Prune expired sessions lazily
    this.db.prepare("DELETE FROM auth_sessions WHERE expires_at <= ?").run(now);

    const token = crypto.randomBytes(32).toString("base64url");
    const tokenHash = hashToken(token);
    this.db
      .prepare(
        "INSERT INTO auth_sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)"
      )
      .run(tokenHash, user.id, now, now + SESSION_TTL_MS);

    return { token, user: toAuthUser(user) };
  }

  private assertNotRateLimited(key: string): void {
    const now = Date.now();
    const rec = this.authFailures.get(key);
    if (!rec) return;
    if (rec.resetAt <= now) {
      this.authFailures.delete(key);
      return;
    }
    if (rec.count >= 5) {
      const waitSec = Math.max(1, Math.ceil((rec.resetAt - now) / 1000));
      throw new AuthHttpError(
        429,
        "TOO_MANY_ATTEMPTS",
        `Too many failed attempts. Try again in ${waitSec}s.`
      );
    }
  }

  private recordFailure(key: string): void {
    const now = Date.now();
    const windowMs = 5 * 60 * 1000;
    const rec = this.authFailures.get(key);
    if (!rec || rec.resetAt <= now) {
      this.authFailures.set(key, { count: 1, resetAt: now + windowMs });
    } else {
      rec.count++;
    }
  }

  private resetFailures(key: string): void {
    this.authFailures.delete(key);
  }

  loginWithEmail(rawEmail: string, password: string, rateKey?: string): { token: string; user: AuthUser } {
    const email = normalizeEmail(rawEmail);
    const bucket = `${rateKey ?? "local"}:${email}`;
    this.assertNotRateLimited(bucket);

    if (!email || !password) {
      throw new AuthHttpError(400, "INVALID_CREDENTIALS", "Email and password are required.");
    }

    const row = this.db
      .prepare("SELECT * FROM users WHERE email = ?")
      .get(email) as UserRow | undefined;

    if (!row || !verifyPassword(password, row.password_salt, row.password_hash)) {
      this.recordFailure(bucket);
      throw new AuthHttpError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }

    this.resetFailures(bucket);
    return this.issueSession(row);
  }

  signupWithEmail(params: {
    email: string;
    password: string;
    displayName?: string;
  }): { token: string; user: AuthUser } {
    const email = normalizeEmail(params.email);
    if (!isValidEmail(email)) {
      throw new AuthHttpError(400, "INVALID_EMAIL", "Please enter a valid email address.");
    }
    if (!params.password || params.password.length < 8) {
      throw new AuthHttpError(
        400,
        "WEAK_PASSWORD",
        "Password must be at least 8 characters long."
      );
    }

    const existing = this.db
      .prepare("SELECT id FROM users WHERE email = ?")
      .get(email) as { id: string } | undefined;
    if (existing) {
      throw new AuthHttpError(409, "EMAIL_EXISTS", "An account with this email already exists.");
    }

    const now = Date.now();
    const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = hashPassword(params.password, salt);
    const displayName = sanitizeDisplayName(
      params.displayName,
      email.split("@")[0] || "User"
    );

    this.db
      .prepare(
        `INSERT INTO users (id, email, display_name, role, auth_provider, password_hash, password_salt, google_sub, created_at, updated_at)
         VALUES (?, ?, ?, 'user', 'local', ?, ?, NULL, ?, ?)`
      )
      .run(id, email, displayName, hash, salt, now, now);

    const created = this.requireUserRowById(id);
    return this.issueSession(created);
  }

  async loginWithGmail(params: {
    idToken?: string;
    email?: string;
    displayName?: string;
  }): Promise<{ token: string; user: AuthUser }> {
    let email = params.email ? normalizeEmail(params.email) : "";
    let displayName = params.displayName?.trim() || "";
    let googleSub: string | null = null;
    let verifiedByGoogle = false;

    if (params.idToken) {
      const infoRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(params.idToken)}`
      );
      if (!infoRes.ok) {
        throw new AuthHttpError(401, "GOOGLE_TOKEN_INVALID", "Invalid Google ID token.");
      }
      const info = (await infoRes.json()) as {
        aud?: string;
        sub?: string;
        email?: string;
        email_verified?: string;
        name?: string;
      };
      if (this.googleClientId && info.aud !== this.googleClientId) {
        throw new AuthHttpError(401, "GOOGLE_AUD_MISMATCH", "Google token client mismatch.");
      }
      if (!info.email || info.email_verified !== "true") {
        throw new AuthHttpError(401, "GOOGLE_UNVERIFIED", "Google account email is not verified.");
      }
      email = normalizeEmail(info.email);
      displayName = info.name?.trim() || displayName || email.split("@")[0] || "Gmail User";
      googleSub = info.sub ?? null;
      verifiedByGoogle = true;
    } else {
      if (this.googleClientId) {
        throw new AuthHttpError(
          400,
          "GOOGLE_OAUTH_REQUIRED",
          "Please complete sign-in with Google OAuth."
        );
      }
      if (!isValidEmail(email) || (!email.endsWith("@gmail.com") && !email.endsWith("@googlemail.com"))) {
        throw new AuthHttpError(
          400,
          "INVALID_GMAIL",
          "Enter a valid @gmail.com email address for Gmail sign-in."
        );
      }
      if (!displayName) {
        displayName = email.split("@")[0] || "Gmail User";
      }
    }

    return this.upsertAndSignInGoogleAccount({
      email,
      displayName,
      googleSub,
      verifiedByGoogle,
    });
  }

  upsertAndSignInGoogleAccount(params: {
    email: string;
    displayName: string;
    googleSub: string | null;
    verifiedByGoogle: boolean;
  }): { token: string; user: AuthUser } {
    const email = normalizeEmail(params.email);
    const now = Date.now();
    const existing = this.db
      .prepare("SELECT * FROM users WHERE email = ?")
      .get(email) as UserRow | undefined;

    if (existing) {
      // Prevent unverified local Gmail quick-mode from taking over an existing password-only account.
      if (existing.auth_provider === "local" && !params.verifiedByGoogle) {
        throw new AuthHttpError(
          409,
          "LOCAL_ACCOUNT_EXISTS",
          "An email/password account already uses this address. Sign in with your password instead."
        );
      }
      this.db
        .prepare(
          "UPDATE users SET display_name = ?, google_sub = COALESCE(?, google_sub), updated_at = ? WHERE id = ?"
        )
        .run(
          sanitizeDisplayName(params.displayName, existing.display_name),
          params.googleSub,
          now,
          existing.id
        );
      const updated = this.requireUserRowById(existing.id);
      return this.issueSession(updated);
    }

    const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
    const safeDisplay = sanitizeDisplayName(params.displayName, "Gmail User");
    this.db
      .prepare(
        `INSERT INTO users (id, email, display_name, role, auth_provider, password_hash, password_salt, google_sub, created_at, updated_at)
         VALUES (?, ?, ?, 'user', 'gmail', '', '', ?, ?, ?)`
      )
      .run(id, email, safeDisplay, params.googleSub, now, now);

    const created = this.requireUserRowById(id);
    return this.issueSession(created);
  }

  verifyToken(token: string | undefined | null): AuthUser | null {
    if (!token) return null;
    const tokenHash = hashToken(token);
    const session = this.db
      .prepare("SELECT * FROM auth_sessions WHERE token_hash = ?")
      .get(tokenHash) as SessionRow | undefined;
    if (!session) return null;
    if (session.expires_at <= Date.now()) {
      this.db.prepare("DELETE FROM auth_sessions WHERE token_hash = ?").run(tokenHash);
      return null;
    }

    const user = this.db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(session.user_id) as UserRow | undefined;
    return user ? toAuthUser(user) : null;
  }

  logout(token: string | undefined | null): void {
    if (!token) return;
    this.db.prepare("DELETE FROM auth_sessions WHERE token_hash = ?").run(hashToken(token));
  }

  updateEmail(
    userId: string,
    params: { newEmail: string; currentPassword?: string }
  ): AuthUser {
    const newEmail = normalizeEmail(params.newEmail);
    if (!isValidEmail(newEmail)) {
      throw new AuthHttpError(400, "INVALID_EMAIL", "Please provide a valid new email address.");
    }

    const user = this.db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(userId) as UserRow | undefined;
    if (!user) {
      throw new AuthHttpError(404, "USER_NOT_FOUND", "Account not found.");
    }

    if (user.password_hash) {
      if (!params.currentPassword || !verifyPassword(params.currentPassword, user.password_salt, user.password_hash)) {
        throw new AuthHttpError(
          401,
          "INVALID_PASSWORD",
          "Current password is required to change your email."
        );
      }
    }

    const conflict = this.db
      .prepare("SELECT id FROM users WHERE email = ? AND id != ?")
      .get(newEmail, userId) as { id: string } | undefined;
    if (conflict) {
      throw new AuthHttpError(409, "EMAIL_EXISTS", "Another account already uses this email.");
    }

    const now = Date.now();
    this.db
      .prepare("UPDATE users SET email = ?, updated_at = ? WHERE id = ?")
      .run(newEmail, now, userId);

    const updated = this.requireUserRowById(userId);
    return toAuthUser(updated);
  }

  changePassword(
    userId: string,
    params: { currentPassword?: string; newPassword: string; keepToken?: string }
  ): AuthUser {
    if (!params.newPassword || params.newPassword.length < 8) {
      throw new AuthHttpError(
        400,
        "WEAK_PASSWORD",
        "New password must be at least 8 characters long."
      );
    }

    const user = this.db
      .prepare("SELECT * FROM users WHERE id = ?")
      .get(userId) as UserRow | undefined;
    if (!user) {
      throw new AuthHttpError(404, "USER_NOT_FOUND", "Account not found.");
    }

    const pwdBucket = `pwd:${userId}`;
    this.assertNotRateLimited(pwdBucket);
    if (user.password_hash) {
      if (!params.currentPassword || !verifyPassword(params.currentPassword, user.password_salt, user.password_hash)) {
        this.recordFailure(pwdBucket);
        throw new AuthHttpError(
          401,
          "INVALID_PASSWORD",
          "Current password does not match."
        );
      }
      this.resetFailures(pwdBucket);
    }

    const salt = crypto.randomBytes(16).toString("hex");
    const hash = hashPassword(params.newPassword, salt);
    const now = Date.now();

    this.db
      .prepare(
        "UPDATE users SET password_hash = ?, password_salt = ?, updated_at = ? WHERE id = ?"
      )
      .run(hash, salt, now, userId);

    if (params.keepToken) {
      this.db
        .prepare("DELETE FROM auth_sessions WHERE user_id = ? AND token_hash != ?")
        .run(userId, hashToken(params.keepToken));
    }

    const updated = this.requireUserRowById(userId);
    return toAuthUser(updated);
  }

  // =========================================================================
  // Local Conversation Persistence & User Preferences
  // =========================================================================
  saveConversationTurn(turn: SavedConversationTurn): void {
    this.assertSessionOwnership(turn.userId, "user", turn.sessionId);
    const title = turn.sourceText.trim().slice(0, 64) || "Voice Conversation";
    const existingSess = this.db
      .prepare("SELECT session_id FROM conversation_sessions WHERE session_id = ?")
      .get(turn.sessionId) as { session_id: string } | undefined;

    if (!existingSess) {
      this.db
        .prepare(
          `INSERT INTO conversation_sessions (session_id, user_id, title, src_lang, tgt_lang, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          turn.sessionId,
          turn.userId,
          title,
          turn.srcLang,
          turn.tgtLang,
          turn.timestamp,
          turn.timestamp
        );
    } else {
      this.db
        .prepare(
          "UPDATE conversation_sessions SET updated_at = ?, src_lang = ?, tgt_lang = ? WHERE session_id = ? AND user_id = ?"
        )
        .run(turn.timestamp, turn.srcLang, turn.tgtLang, turn.sessionId, turn.userId);
    }

    this.db
      .prepare(
        `INSERT OR REPLACE INTO conversation_turns (
          turn_id, session_id, user_id, src_lang, tgt_lang, source_text, confidence,
          target_text, baseline_draft, interaction_mode, applied_glossaries_json, applied_knowledge_json,
          applied_memories_json, metrics_json, timestamp
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        turn.turnId,
        turn.sessionId,
        turn.userId,
        turn.srcLang,
        turn.tgtLang,
        turn.sourceText,
        turn.confidence,
        turn.targetText,
        turn.baselineDraft ?? null,
        turn.interactionMode ?? "translate",
        JSON.stringify(turn.appliedGlossaries ?? []),
        JSON.stringify(turn.appliedKnowledge ?? []),
        JSON.stringify(turn.appliedMemories ?? []),
        turn.metrics ? JSON.stringify(turn.metrics) : null,
        turn.timestamp
      );
  }

  listConversationSessions(userId: string): ConversationSessionSummary[] {
    const rows = this.db
      .prepare(
        `SELECT s.session_id, s.title, s.src_lang, s.tgt_lang, s.created_at, s.updated_at,
                COUNT(t.turn_id) AS turn_count
         FROM conversation_sessions s
         LEFT JOIN conversation_turns t ON t.session_id = s.session_id
         WHERE s.user_id = ?
         GROUP BY s.session_id
         ORDER BY s.updated_at DESC
         LIMIT 50`
      )
      .all(userId) as unknown as SessionSummaryRow[];

    return rows.map((r) => ({
      sessionId: r.session_id,
      title: r.title,
      turnCount: Number(r.turn_count ?? 0),
      srcLang: r.src_lang,
      tgtLang: r.tgt_lang,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  getConversationTurns(userId: string, sessionId: string): SavedConversationTurn[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM conversation_turns
         WHERE user_id = ? AND session_id = ?
         ORDER BY timestamp DESC`
      )
      .all(userId, sessionId) as unknown as SavedTurnRow[];

    return rows.map((r) => ({
      turnId: r.turn_id,
      sessionId: r.session_id,
      userId: r.user_id,
      srcLang: r.src_lang,
      tgtLang: r.tgt_lang,
      sourceText: r.source_text,
      confidence: r.confidence,
      targetText: r.target_text,
      baselineDraft: r.baseline_draft ?? undefined,
      interactionMode:
        r.interaction_mode === "conversation" || r.interaction_mode === "translate"
          ? r.interaction_mode
          : undefined,
      appliedGlossaries: safeJsonParse<GlossaryMatchSummary[]>(r.applied_glossaries_json, []),
      appliedKnowledge: safeJsonParse<KnowledgeChunkMatch[]>(r.applied_knowledge_json, []),
      appliedMemories: safeJsonParse<MemoryRecord[]>(r.applied_memories_json, []),
      metrics: safeJsonParse<LatencyMetrics | undefined>(r.metrics_json, undefined),
      timestamp: r.timestamp,
    }));
  }

  deleteConversationSession(userId: string, sessionId: string): number {
    const res = this.db
      .prepare("DELETE FROM conversation_sessions WHERE user_id = ? AND session_id = ?")
      .run(userId, sessionId);
    return Number(res.changes ?? 0);
  }

  listOwnedMemoryIds(userId: string): string[] {
    const rows = this.db
      .prepare("SELECT memory_id FROM memory_acl WHERE user_id = ?")
      .all(userId) as { memory_id: string }[];
    return rows.map((r) => r.memory_id);
  }

  clearAllUserData(userId: string): {
    removedSessions: number;
    removedTurns: number;
    ownedMemoryIds: string[];
  } {
    const ownedMemoryIds = this.listOwnedMemoryIds(userId);
    const turnsRes = this.db
      .prepare("DELETE FROM conversation_turns WHERE user_id = ?")
      .run(userId);
    const sessRes = this.db
      .prepare("DELETE FROM conversation_sessions WHERE user_id = ?")
      .run(userId);
    this.db.prepare("DELETE FROM memory_acl WHERE user_id = ?").run(userId);
    return {
      removedTurns: Number(turnsRes.changes ?? 0),
      removedSessions: Number(sessRes.changes ?? 0),
      ownedMemoryIds,
    };
  }

  getUserPreferences(userId: string): UserPreferences {
    const row = this.db
      .prepare("SELECT preferences_json FROM user_preferences WHERE user_id = ?")
      .get(userId) as { preferences_json: string } | undefined;
    return safeJsonParse<UserPreferences>(row?.preferences_json, {});
  }

  saveUserPreferences(userId: string, prefs: UserPreferences): UserPreferences {
    const merged = { ...this.getUserPreferences(userId), ...prefs };
    this.db
      .prepare(
        "INSERT OR REPLACE INTO user_preferences (user_id, preferences_json, updated_at) VALUES (?, ?, ?)"
      )
      .run(userId, JSON.stringify(merged), Date.now());
    return merged;
  }

  // =========================================================================
  // Encrypted Server-Side API Key Vault (No Raw Keys Stored in Browser)
  // =========================================================================
  private encryptSecret(plainText: string): {
    encryptedKey: string;
    iv: string;
    authTag: string;
  } {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", this.vaultKey, iv);
    const enc = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
    return {
      encryptedKey: enc.toString("base64"),
      iv: iv.toString("base64"),
      authTag: cipher.getAuthTag().toString("base64"),
    };
  }

  private decryptSecret(encB64: string, ivB64: string, tagB64: string): string | undefined {
    if (!encB64 || !ivB64 || !tagB64) return undefined;
    try {
      const decipher = crypto.createDecipheriv(
        "aes-256-gcm",
        this.vaultKey,
        Buffer.from(ivB64, "base64")
      );
      decipher.setAuthTag(Buffer.from(tagB64, "base64"));
      const plain = Buffer.concat([
        decipher.update(Buffer.from(encB64, "base64")),
        decipher.final(),
      ]);
      return plain.toString("utf8");
    } catch {
      return undefined;
    }
  }

  saveProviderCredential(params: {
    provider: AiProviderId;
    apiKey?: string;
    baseUrl?: string;
    model?: string;
  }): void {
    const existing = this.db
      .prepare("SELECT * FROM provider_credentials WHERE provider = ?")
      .get(params.provider) as
      | {
          encrypted_key: string;
          iv: string;
          auth_tag: string;
          masked_hint: string;
          base_url: string | null;
          model: string | null;
        }
      | undefined;

    let encryptedKey = existing?.encrypted_key ?? "";
    let iv = existing?.iv ?? "";
    let authTag = existing?.auth_tag ?? "";
    let maskedHint = existing?.masked_hint ?? "";

    if (params.apiKey && params.apiKey.trim().length > 0) {
      const clean = params.apiKey.trim();
      const enc = this.encryptSecret(clean);
      encryptedKey = enc.encryptedKey;
      iv = enc.iv;
      authTag = enc.authTag;
      maskedHint = maskSecretHint(clean);
    }

    this.db
      .prepare(
        `INSERT OR REPLACE INTO provider_credentials
         (provider, encrypted_key, iv, auth_tag, masked_hint, base_url, model, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        params.provider,
        encryptedKey,
        iv,
        authTag,
        maskedHint,
        params.baseUrl ?? existing?.base_url ?? null,
        params.model ?? existing?.model ?? null,
        Date.now()
      );
  }

  getDecryptedProviderKeys(): Partial<Record<AiProviderId, string>> {
    const rows = this.db
      .prepare("SELECT provider, encrypted_key, iv, auth_tag FROM provider_credentials")
      .all() as { provider: AiProviderId; encrypted_key: string; iv: string; auth_tag: string }[];
    const out: Partial<Record<AiProviderId, string>> = {};
    for (const r of rows) {
      const dec = this.decryptSecret(r.encrypted_key, r.iv, r.auth_tag);
      if (dec) out[r.provider] = dec;
    }
    return out;
  }

  getPublicProviderHints(): Partial<Record<AiProviderId, { hasKey: boolean; maskedHint: string; baseUrl?: string; model?: string }>> {
    const rows = this.db
      .prepare("SELECT provider, encrypted_key, masked_hint, base_url, model FROM provider_credentials")
      .all() as {
      provider: AiProviderId;
      encrypted_key: string;
      masked_hint: string;
      base_url: string | null;
      model: string | null;
    }[];
    const out: Partial<Record<AiProviderId, { hasKey: boolean; maskedHint: string; baseUrl?: string; model?: string }>> = {};
    for (const r of rows) {
      out[r.provider] = {
        hasKey: Boolean(r.encrypted_key),
        maskedHint: r.masked_hint,
        baseUrl: r.base_url ?? undefined,
        model: r.model ?? undefined,
      };
    }
    return out;
  }

  saveActiveAiConfig(config: {
    provider: AiProviderId;
    model: string;
    baseUrl?: string;
    temperature?: number;
  }): void {
    const sanitized = {
      provider: config.provider,
      model: config.model,
      baseUrl: config.baseUrl,
      temperature: config.temperature ?? 0.1,
    };
    this.db
      .prepare(
        "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('active_ai_config', ?)"
      )
      .run(JSON.stringify(sanitized));
  }

  getActiveAiConfig(): {
    provider: AiProviderId;
    model: string;
    baseUrl?: string;
    temperature?: number;
  } | null {
    const row = this.db
      .prepare("SELECT value FROM app_meta WHERE key = 'active_ai_config'")
      .get() as { value: string } | undefined;
    return safeJsonParse<{
      provider: AiProviderId;
      model: string;
      baseUrl?: string;
      temperature?: number;
    } | null>(row?.value, null);
  }

  // =========================================================================
  // IDOR Ownership ACL & Memory Custom Order
  // =========================================================================
  assertSessionOwnership(userId: string, role: UserRole, sessionId: string): void {
    const row = this.db
      .prepare("SELECT user_id FROM conversation_sessions WHERE session_id = ?")
      .get(sessionId) as { user_id: string } | undefined;
    if (row && row.user_id !== userId && role !== "superadmin") {
      throw new AuthHttpError(403, "FORBIDDEN", "You do not have access to this session.");
    }
  }

  recordMemoryOwner(memoryId: string, userId: string): void {
    const maxOrder = this.db
      .prepare("SELECT COALESCE(MAX(sort_order), 0) AS m FROM memory_acl WHERE user_id = ?")
      .get(userId) as { m: number };
    this.db
      .prepare(
        "INSERT OR REPLACE INTO memory_acl (memory_id, user_id, sort_order, created_at) VALUES (?, ?, ?, ?)"
      )
      .run(memoryId, userId, Number(maxOrder.m ?? 0) + 1, Date.now());
  }

  assertMemoryOwnership(userId: string, role: UserRole, memoryId: string): void {
    const row = this.db
      .prepare("SELECT user_id FROM memory_acl WHERE memory_id = ?")
      .get(memoryId) as { user_id: string } | undefined;
    if (!row && role !== "superadmin") {
      throw new AuthHttpError(403, "FORBIDDEN", "You do not have permission to modify this memory.");
    }
    if (row && row.user_id !== userId && role !== "superadmin") {
      throw new AuthHttpError(403, "FORBIDDEN", "You do not have permission to modify this memory.");
    }
  }

  deleteMemoryAcl(memoryId: string): void {
    this.db.prepare("DELETE FROM memory_acl WHERE memory_id = ?").run(memoryId);
  }

  updateMemoryOrder(userId: string, orderedMemoryIds: string[]): void {
    const stmt = this.db.prepare(
      "UPDATE memory_acl SET sort_order = ? WHERE memory_id = ? AND user_id = ?"
    );
    orderedMemoryIds.forEach((memId, idx) => {
      stmt.run(idx, memId, userId);
    });
  }

  filterAndOrderUserMemories(
    userId: string,
    role: UserRole,
    memories: MemoryRecord[]
  ): MemoryRecord[] {
    const aclRows = this.db
      .prepare("SELECT memory_id, user_id, sort_order FROM memory_acl")
      .all() as { memory_id: string; user_id: string; sort_order: number }[];
    const aclMap = new Map(aclRows.map((r) => [r.memory_id, r]));

    return memories
      .filter((m) => {
        if (role === "superadmin") return true;
        const entry = aclMap.get(m.memory_id);
        return entry ? entry.user_id === userId : false;
      })
      .sort((a, b) => {
        const oa = aclMap.get(a.memory_id)?.sort_order;
        const ob = aclMap.get(b.memory_id)?.sort_order;
        if (oa !== undefined && ob !== undefined && oa !== ob) return oa - ob;
        return b.timestamp - a.timestamp;
      });
  }

  saveMemoryEngineConfig(config: MemoryEngineRuntimeConfig): void {
    const sanitized: MemoryEngineRuntimeConfig = {
      engine: config.engine,
      mode: config.mode,
      externalUrl: config.externalUrl,
      namespace: config.namespace,
    };
    this.db
      .prepare(
        "INSERT OR REPLACE INTO app_meta (key, value) VALUES ('memory_engine_config', ?)"
      )
      .run(JSON.stringify(sanitized));
  }

  getMemoryEngineConfig(): MemoryEngineRuntimeConfig | null {
    const row = this.db
      .prepare("SELECT value FROM app_meta WHERE key = 'memory_engine_config'")
      .get() as { value: string } | undefined;
    return safeJsonParse<MemoryEngineRuntimeConfig | null>(row?.value, null);
  }

  saveMemoryEngineCredential(params: {
    engine: MemoryEngineId;
    apiKey?: string;
    namespace?: string;
  }): void {
    const existing = this.db
      .prepare("SELECT * FROM memory_engine_credentials WHERE engine = ?")
      .get(params.engine) as
      | {
          encrypted_key: string;
          iv: string;
          auth_tag: string;
          masked_hint: string;
          namespace: string;
        }
      | undefined;

    let encryptedKey = existing?.encrypted_key ?? "";
    let iv = existing?.iv ?? "";
    let authTag = existing?.auth_tag ?? "";
    let maskedHint = existing?.masked_hint ?? "";

    if (params.apiKey !== undefined && params.apiKey.trim().length > 0) {
      const clean = params.apiKey.trim();
      const enc = this.encryptSecret(clean);
      encryptedKey = enc.encryptedKey;
      iv = enc.iv;
      authTag = enc.authTag;
      maskedHint = maskSecretHint(clean);
    }

    const ns = params.namespace?.trim() || existing?.namespace || "default";

    this.db
      .prepare(
        `INSERT OR REPLACE INTO memory_engine_credentials
         (engine, encrypted_key, iv, auth_tag, masked_hint, namespace, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(params.engine, encryptedKey, iv, authTag, maskedHint, ns, Date.now());
  }

  getDecryptedMemoryEngineKeys(): Partial<Record<MemoryEngineId, string>> {
    const rows = this.db
      .prepare("SELECT engine, encrypted_key, iv, auth_tag FROM memory_engine_credentials")
      .all() as { engine: MemoryEngineId; encrypted_key: string; iv: string; auth_tag: string }[];
    const out: Partial<Record<MemoryEngineId, string>> = {};
    for (const r of rows) {
      const dec = this.decryptSecret(r.encrypted_key, r.iv, r.auth_tag);
      if (dec) out[r.engine] = dec;
    }
    return out;
  }

  getPublicMemoryEngineHints(envKeys?: Partial<Record<MemoryEngineId, string>>): Partial<
    Record<MemoryEngineId, { hasKey: boolean; maskedHint: string; namespace?: string }>
  > {
    const rows = this.db
      .prepare("SELECT engine, encrypted_key, masked_hint, namespace FROM memory_engine_credentials")
      .all() as {
      engine: MemoryEngineId;
      encrypted_key: string;
      masked_hint: string;
      namespace: string;
    }[];
    const out: Partial<
      Record<MemoryEngineId, { hasKey: boolean; maskedHint: string; namespace?: string }>
    > = {};
    for (const r of rows) {
      out[r.engine] = {
        hasKey: Boolean(r.encrypted_key),
        maskedHint: r.masked_hint,
        namespace: r.namespace || "default",
      };
    }
    if (envKeys) {
      for (const eng of ["openviking", "hindsight", "supermemory"] as MemoryEngineId[]) {
        const envKey = envKeys[eng]?.trim();
        if (envKey && !out[eng]?.hasKey) {
          out[eng] = {
            hasKey: true,
            maskedHint: maskSecretHint(envKey),
            namespace: out[eng]?.namespace ?? "default",
          };
        }
      }
    }
    return out;
  }

  saveVoiceTransportConfig(
    input: Partial<VoiceTransportRuntimeConfig>,
    defaults: VoiceTransportRuntimeConfig
  ): { runtime: VoiceTransportRuntimeConfig; pub: VoiceTransportPublicConfig } {
    const existing = this.db
      .prepare("SELECT * FROM voice_transport_config WHERE id = 'default'")
      .get() as
      | {
          transport: VoiceTransportId;
          livekit_url: string;
          livekit_api_key: string;
          livekit_secret_enc: string;
          livekit_secret_iv: string;
          livekit_secret_tag: string;
          livekit_secret_hint: string;
          sip_port: number;
          sip_rtp_port_range: string;
          pbx_sip_domain: string;
          pbx_sip_username: string;
          pbx_password_enc: string;
          pbx_password_iv: string;
          pbx_password_tag: string;
          pbx_password_hint: string;
          pbx_fallback_extension: string;
          pipecat_url: string;
          jambonz_ws_url: string;
          codec_preference: TelephonyCodec;
          asterisk_audiosocket_port?: number;
          asterisk_ari_url?: string;
          asterisk_ari_username?: string;
          asterisk_ari_password_enc?: string;
          asterisk_ari_password_iv?: string;
          asterisk_ari_password_tag?: string;
          asterisk_ari_password_hint?: string;
          freeswitch_esl_host?: string;
          freeswitch_esl_port?: number;
          freeswitch_esl_password_enc?: string;
          freeswitch_esl_password_iv?: string;
          freeswitch_esl_password_tag?: string;
          freeswitch_esl_password_hint?: string;
          opensips_mi_url?: string;
        }
      | undefined;

    let lkEnc = existing?.livekit_secret_enc ?? "";
    let lkIv = existing?.livekit_secret_iv ?? "";
    let lkTag = existing?.livekit_secret_tag ?? "";
    let lkHint = existing?.livekit_secret_hint ?? "";
    if (input.livekitApiSecret !== undefined && input.livekitApiSecret.trim().length > 0) {
      const clean = input.livekitApiSecret.trim();
      const enc = this.encryptSecret(clean);
      lkEnc = enc.encryptedKey;
      lkIv = enc.iv;
      lkTag = enc.authTag;
      lkHint = maskSecretHint(clean);
    }

    let pbxEnc = existing?.pbx_password_enc ?? "";
    let pbxIv = existing?.pbx_password_iv ?? "";
    let pbxTag = existing?.pbx_password_tag ?? "";
    let pbxHint = existing?.pbx_password_hint ?? "";
    if (input.pbxSipPassword !== undefined && input.pbxSipPassword.trim().length > 0) {
      const clean = input.pbxSipPassword.trim();
      const enc = this.encryptSecret(clean);
      pbxEnc = enc.encryptedKey;
      pbxIv = enc.iv;
      pbxTag = enc.authTag;
      pbxHint = maskSecretHint(clean);
    }

    const transport = input.transport ?? existing?.transport ?? defaults.transport;
    const livekitUrl =
      input.livekitUrl?.trim() || existing?.livekit_url || defaults.livekitUrl;
    const livekitApiKey =
      input.livekitApiKey?.trim() || existing?.livekit_api_key || defaults.livekitApiKey;
    const sipPort = input.sipPort ?? existing?.sip_port ?? defaults.sipPort;
    const sipRtpPortRange =
      input.sipRtpPortRange?.trim() ||
      existing?.sip_rtp_port_range ||
      defaults.sipRtpPortRange;
    const pbxSipDomain =
      input.pbxSipDomain !== undefined
        ? input.pbxSipDomain.trim()
        : existing?.pbx_sip_domain ?? defaults.pbxSipDomain;
    const pbxSipUsername =
      input.pbxSipUsername !== undefined
        ? input.pbxSipUsername.trim()
        : existing?.pbx_sip_username ?? defaults.pbxSipUsername;
    const pbxFallbackExtension =
      input.pbxFallbackExtension?.trim() ||
      existing?.pbx_fallback_extension ||
      defaults.pbxFallbackExtension;
    const pipecatUrl =
      input.pipecatUrl?.trim() || existing?.pipecat_url || defaults.pipecatUrl;
    const jambonzWsUrl =
      input.jambonzWsUrl?.trim() || existing?.jambonz_ws_url || defaults.jambonzWsUrl;
    const codecPreference: TelephonyCodec =
      input.codecPreference ?? existing?.codec_preference ?? defaults.codecPreference ?? "opus";

    let astEnc = existing?.asterisk_ari_password_enc ?? "";
    let astIv = existing?.asterisk_ari_password_iv ?? "";
    let astTag = existing?.asterisk_ari_password_tag ?? "";
    let astHint = existing?.asterisk_ari_password_hint ?? "";
    if (input.asteriskAriPassword !== undefined && input.asteriskAriPassword.trim().length > 0) {
      const clean = input.asteriskAriPassword.trim();
      const enc = this.encryptSecret(clean);
      astEnc = enc.encryptedKey;
      astIv = enc.iv;
      astTag = enc.authTag;
      astHint = maskSecretHint(clean);
    }

    let fsEnc = existing?.freeswitch_esl_password_enc ?? "";
    let fsIv = existing?.freeswitch_esl_password_iv ?? "";
    let fsTag = existing?.freeswitch_esl_password_tag ?? "";
    let fsHint = existing?.freeswitch_esl_password_hint ?? "";
    if (input.freeswitchEslPassword !== undefined && input.freeswitchEslPassword.trim().length > 0) {
      const clean = input.freeswitchEslPassword.trim();
      const enc = this.encryptSecret(clean);
      fsEnc = enc.encryptedKey;
      fsIv = enc.iv;
      fsTag = enc.authTag;
      fsHint = maskSecretHint(clean);
    }

    const astPort =
      input.asteriskAudiosocketPort ??
      existing?.asterisk_audiosocket_port ??
      defaults.asteriskAudiosocketPort ??
      9092;
    const astAriUrl =
      input.asteriskAriUrl !== undefined
        ? input.asteriskAriUrl.trim()
        : existing?.asterisk_ari_url ?? defaults.asteriskAriUrl ?? "";
    const astAriUser =
      input.asteriskAriUsername !== undefined
        ? input.asteriskAriUsername.trim()
        : existing?.asterisk_ari_username ?? defaults.asteriskAriUsername ?? "";
    const fsHost =
      input.freeswitchEslHost !== undefined
        ? input.freeswitchEslHost.trim()
        : existing?.freeswitch_esl_host ?? defaults.freeswitchEslHost ?? "127.0.0.1";
    const fsPort =
      input.freeswitchEslPort ??
      existing?.freeswitch_esl_port ??
      defaults.freeswitchEslPort ??
      8021;
    const osipsUrl =
      input.opensipsMiUrl !== undefined
        ? input.opensipsMiUrl.trim()
        : existing?.opensips_mi_url ?? defaults.opensipsMiUrl ?? "http://127.0.0.1:8888/mi";

    this.db
      .prepare(
        `INSERT OR REPLACE INTO voice_transport_config (
          id, transport, livekit_url, livekit_api_key,
          livekit_secret_enc, livekit_secret_iv, livekit_secret_tag, livekit_secret_hint,
          sip_port, sip_rtp_port_range, pbx_sip_domain, pbx_sip_username,
          pbx_password_enc, pbx_password_iv, pbx_password_tag, pbx_password_hint,
          pbx_fallback_extension, pipecat_url, jambonz_ws_url, codec_preference,
          asterisk_audiosocket_port, asterisk_ari_url, asterisk_ari_username,
          asterisk_ari_password_enc, asterisk_ari_password_iv, asterisk_ari_password_tag, asterisk_ari_password_hint,
          freeswitch_esl_host, freeswitch_esl_port,
          freeswitch_esl_password_enc, freeswitch_esl_password_iv, freeswitch_esl_password_tag, freeswitch_esl_password_hint,
          opensips_mi_url, updated_at
        ) VALUES ('default', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        transport,
        livekitUrl,
        livekitApiKey,
        lkEnc,
        lkIv,
        lkTag,
        lkHint,
        sipPort,
        sipRtpPortRange,
        pbxSipDomain,
        pbxSipUsername,
        pbxEnc,
        pbxIv,
        pbxTag,
        pbxHint,
        pbxFallbackExtension,
        pipecatUrl,
        jambonzWsUrl,
        codecPreference,
        astPort,
        astAriUrl,
        astAriUser,
        astEnc,
        astIv,
        astTag,
        astHint,
        fsHost,
        fsPort,
        fsEnc,
        fsIv,
        fsTag,
        fsHint,
        osipsUrl,
        Date.now()
      );

    return this.getVoiceTransportConfig(defaults);
  }

  getVoiceTransportConfig(defaults: VoiceTransportRuntimeConfig): {
    runtime: VoiceTransportRuntimeConfig;
    pub: VoiceTransportPublicConfig;
  } {
    const row = this.db
      .prepare("SELECT * FROM voice_transport_config WHERE id = 'default'")
      .get() as
      | {
          transport: VoiceTransportId;
          livekit_url: string;
          livekit_api_key: string;
          livekit_secret_enc: string;
          livekit_secret_iv: string;
          livekit_secret_tag: string;
          livekit_secret_hint: string;
          sip_port: number;
          sip_rtp_port_range: string;
          pbx_sip_domain: string;
          pbx_sip_username: string;
          pbx_password_enc: string;
          pbx_password_iv: string;
          pbx_password_tag: string;
          pbx_password_hint: string;
          pbx_fallback_extension: string;
          pipecat_url: string;
          jambonz_ws_url: string;
          codec_preference: TelephonyCodec;
          asterisk_audiosocket_port?: number;
          asterisk_ari_url?: string;
          asterisk_ari_username?: string;
          asterisk_ari_password_enc?: string;
          asterisk_ari_password_iv?: string;
          asterisk_ari_password_tag?: string;
          asterisk_ari_password_hint?: string;
          freeswitch_esl_host?: string;
          freeswitch_esl_port?: number;
          freeswitch_esl_password_enc?: string;
          freeswitch_esl_password_iv?: string;
          freeswitch_esl_password_tag?: string;
          freeswitch_esl_password_hint?: string;
          opensips_mi_url?: string;
        }
      | undefined;

    const decryptedLkSecret = row?.livekit_secret_enc
      ? this.decryptSecret(row.livekit_secret_enc, row.livekit_secret_iv, row.livekit_secret_tag)
      : undefined;
    const decryptedPbxPassword = row?.pbx_password_enc
      ? this.decryptSecret(row.pbx_password_enc, row.pbx_password_iv, row.pbx_password_tag)
      : undefined;
    const decryptedAstPassword = row?.asterisk_ari_password_enc
      ? this.decryptSecret(
          row.asterisk_ari_password_enc,
          row.asterisk_ari_password_iv ?? "",
          row.asterisk_ari_password_tag ?? ""
        )
      : undefined;
    const decryptedFsPassword = row?.freeswitch_esl_password_enc
      ? this.decryptSecret(
          row.freeswitch_esl_password_enc,
          row.freeswitch_esl_password_iv ?? "",
          row.freeswitch_esl_password_tag ?? ""
        )
      : undefined;

    const effectiveLkSecret = decryptedLkSecret ?? defaults.livekitApiSecret ?? "";
    const effectivePbxPassword = decryptedPbxPassword ?? defaults.pbxSipPassword ?? "";
    const effectiveAstPassword = decryptedAstPassword ?? defaults.asteriskAriPassword ?? "";
    const effectiveFsPassword = decryptedFsPassword ?? defaults.freeswitchEslPassword ?? "";

    const runtime: VoiceTransportRuntimeConfig = {
      transport: row?.transport ?? defaults.transport,
      livekitUrl: row?.livekit_url ?? defaults.livekitUrl,
      livekitApiKey: row?.livekit_api_key ?? defaults.livekitApiKey,
      livekitApiSecret: effectiveLkSecret,
      sipPort: row?.sip_port ?? defaults.sipPort,
      sipRtpPortRange: row?.sip_rtp_port_range ?? defaults.sipRtpPortRange,
      pbxSipDomain: row?.pbx_sip_domain ?? defaults.pbxSipDomain,
      pbxSipUsername: row?.pbx_sip_username ?? defaults.pbxSipUsername,
      pbxSipPassword: effectivePbxPassword,
      pbxFallbackExtension: row?.pbx_fallback_extension ?? defaults.pbxFallbackExtension,
      pipecatUrl: row?.pipecat_url ?? defaults.pipecatUrl,
      jambonzWsUrl: row?.jambonz_ws_url ?? defaults.jambonzWsUrl,
      codecPreference: row?.codec_preference ?? defaults.codecPreference ?? "opus",
      asteriskAudiosocketPort:
        row?.asterisk_audiosocket_port ?? defaults.asteriskAudiosocketPort ?? 9092,
      asteriskAriUrl: row?.asterisk_ari_url ?? defaults.asteriskAriUrl ?? "",
      asteriskAriUsername: row?.asterisk_ari_username ?? defaults.asteriskAriUsername ?? "",
      asteriskAriPassword: effectiveAstPassword,
      freeswitchEslHost: row?.freeswitch_esl_host ?? defaults.freeswitchEslHost ?? "127.0.0.1",
      freeswitchEslPort: row?.freeswitch_esl_port ?? defaults.freeswitchEslPort ?? 8021,
      freeswitchEslPassword: effectiveFsPassword,
      opensipsMiUrl: row?.opensips_mi_url ?? defaults.opensipsMiUrl ?? "http://127.0.0.1:8888/mi",
    };

    const pub: VoiceTransportPublicConfig = {
      transport: runtime.transport,
      livekitUrl: runtime.livekitUrl,
      livekitApiKey: runtime.livekitApiKey,
      hasLivekitSecret: Boolean(effectiveLkSecret),
      livekitSecretHint: row?.livekit_secret_hint || (effectiveLkSecret ? maskSecretHint(effectiveLkSecret) : ""),
      sipPort: runtime.sipPort,
      sipRtpPortRange: runtime.sipRtpPortRange,
      pbxSipDomain: runtime.pbxSipDomain,
      pbxSipUsername: runtime.pbxSipUsername,
      hasPbxPassword: Boolean(effectivePbxPassword),
      pbxPasswordHint: row?.pbx_password_hint || (effectivePbxPassword ? maskSecretHint(effectivePbxPassword) : ""),
      pbxFallbackExtension: runtime.pbxFallbackExtension,
      pipecatUrl: runtime.pipecatUrl,
      jambonzWsUrl: runtime.jambonzWsUrl,
      codecPreference: runtime.codecPreference ?? "opus",
      asteriskAudiosocketPort: runtime.asteriskAudiosocketPort,
      asteriskAriUrl: runtime.asteriskAriUrl,
      asteriskAriUsername: runtime.asteriskAriUsername,
      hasAsteriskAriPassword: Boolean(effectiveAstPassword),
      asteriskAriPasswordHint:
        row?.asterisk_ari_password_hint ||
        (effectiveAstPassword ? maskSecretHint(effectiveAstPassword) : ""),
      freeswitchEslHost: runtime.freeswitchEslHost,
      freeswitchEslPort: runtime.freeswitchEslPort,
      hasFreeswitchEslPassword: Boolean(effectiveFsPassword),
      freeswitchEslPasswordHint:
        row?.freeswitch_esl_password_hint ||
        (effectiveFsPassword ? maskSecretHint(effectiveFsPassword) : ""),
      opensipsMiUrl: runtime.opensipsMiUrl,
    };

    return { runtime, pub };
  }

  // =========================================================================
  // Unified Backup Export & Restore (Settings + Encrypted Secrets + History)
  // =========================================================================
  exportBackupData(params: {
    user: AuthUser;
    transportDefaults: VoiceTransportRuntimeConfig;
  }): {
    preferences: UserPreferences;
    sessions: ConversationSessionSummary[];
    turns: SavedConversationTurn[];
    ownedMemoryIds: string[];
    ownedSessionIds: string[];
    memorySortOrders: Record<string, number>;
    activeAiConfig: {
      provider: AiProviderId;
      model: string;
      baseUrl?: string;
      temperature?: number;
    } | null;
    providerConfigs?: Partial<
      Record<AiProviderId, { baseUrl?: string; model?: string; hasKey?: boolean }>
    >;
    memoryEngineConfig: MemoryEngineRuntimeConfig | null;
    memoryEngineNamespaces?: Partial<Record<MemoryEngineId, string>>;
    voiceTransportConfig?: Omit<
      VoiceTransportRuntimeConfig,
      "livekitApiSecret" | "pbxSipPassword" | "asteriskAriPassword" | "freeswitchEslPassword"
    >;
    secretsPayload?: BackupSecretsPayload;
  } {
    const preferences = this.getUserPreferences(params.user.id);

    const sessionRows = this.db
      .prepare(
        `SELECT s.session_id, s.title, s.src_lang, s.tgt_lang, s.created_at, s.updated_at,
                COUNT(t.turn_id) AS turn_count
         FROM conversation_sessions s
         LEFT JOIN conversation_turns t ON t.session_id = s.session_id
         WHERE s.user_id = ?
         GROUP BY s.session_id
         ORDER BY s.updated_at DESC`
      )
      .all(params.user.id) as unknown as SessionSummaryRow[];

    const sessions: ConversationSessionSummary[] = sessionRows.map((r) => ({
      sessionId: r.session_id,
      title: r.title,
      turnCount: Number(r.turn_count ?? 0),
      srcLang: r.src_lang,
      tgtLang: r.tgt_lang,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

    const turnRows = this.db
      .prepare(
        `SELECT * FROM conversation_turns
         WHERE user_id = ?
         ORDER BY timestamp ASC`
      )
      .all(params.user.id) as unknown as SavedTurnRow[];

    const turns: SavedConversationTurn[] = turnRows.map((r) => ({
      turnId: r.turn_id,
      sessionId: r.session_id,
      userId: r.user_id,
      srcLang: r.src_lang,
      tgtLang: r.tgt_lang,
      sourceText: r.source_text,
      confidence: r.confidence,
      targetText: r.target_text,
      baselineDraft: r.baseline_draft ?? undefined,
      interactionMode:
        r.interaction_mode === "conversation" || r.interaction_mode === "translate"
          ? r.interaction_mode
          : undefined,
      appliedGlossaries: safeJsonParse<GlossaryMatchSummary[]>(r.applied_glossaries_json, []),
      appliedKnowledge: safeJsonParse<KnowledgeChunkMatch[]>(r.applied_knowledge_json, []),
      appliedMemories: safeJsonParse<MemoryRecord[]>(r.applied_memories_json, []),
      metrics: safeJsonParse<LatencyMetrics | undefined>(r.metrics_json, undefined),
      timestamp: r.timestamp,
    }));

    const ownedMemoryIds = this.listOwnedMemoryIds(params.user.id);
    const ownedSessionIds = sessions.map((s) => s.sessionId);

    const aclRows = (
      params.user.role === "superadmin"
        ? this.db.prepare("SELECT memory_id, sort_order FROM memory_acl").all()
        : this.db
            .prepare("SELECT memory_id, sort_order FROM memory_acl WHERE user_id = ?")
            .all(params.user.id)
    ) as { memory_id: string; sort_order: number }[];

    const memorySortOrders: Record<string, number> = {};
    for (const row of aclRows) {
      memorySortOrders[row.memory_id] = row.sort_order;
    }

    if (params.user.role !== "superadmin") {
      return {
        preferences,
        sessions,
        turns,
        ownedMemoryIds,
        ownedSessionIds,
        memorySortOrders,
        activeAiConfig: null,
        memoryEngineConfig: null,
      };
    }

    const activeAiConfig = this.getActiveAiConfig();
    const hints = this.getPublicProviderHints();
    const providerConfigs: Partial<
      Record<AiProviderId, { baseUrl?: string; model?: string; hasKey?: boolean }>
    > = {};
    for (const [prov, h] of Object.entries(hints)) {
      if (h) {
        providerConfigs[prov as AiProviderId] = {
          baseUrl: h.baseUrl,
          model: h.model,
          hasKey: h.hasKey,
        };
      }
    }

    const memoryEngineConfig = this.getMemoryEngineConfig();
    const memCredRows = this.db
      .prepare("SELECT engine, namespace FROM memory_engine_credentials")
      .all() as { engine: MemoryEngineId; namespace: string }[];
    const memoryEngineNamespaces: Partial<Record<MemoryEngineId, string>> = {};
    for (const row of memCredRows) {
      memoryEngineNamespaces[row.engine] = row.namespace;
    }

    const { runtime: vtRuntime } = this.getVoiceTransportConfig(params.transportDefaults);
    const {
      livekitApiSecret,
      pbxSipPassword,
      asteriskAriPassword,
      freeswitchEslPassword,
      ...voiceTransportPublicSettings
    } = vtRuntime;

    const voiceTransportSecrets: BackupSecretsPayload["voiceTransportSecrets"] = {};
    if (livekitApiSecret) voiceTransportSecrets.livekitApiSecret = livekitApiSecret;
    if (pbxSipPassword) voiceTransportSecrets.pbxSipPassword = pbxSipPassword;
    if (asteriskAriPassword) voiceTransportSecrets.asteriskAriPassword = asteriskAriPassword;
    if (freeswitchEslPassword) voiceTransportSecrets.freeswitchEslPassword = freeswitchEslPassword;

    return {
      preferences,
      sessions,
      turns,
      ownedMemoryIds,
      ownedSessionIds,
      memorySortOrders,
      activeAiConfig,
      providerConfigs,
      memoryEngineConfig,
      memoryEngineNamespaces,
      voiceTransportConfig: voiceTransportPublicSettings,
      secretsPayload: {
        providerKeys: this.getDecryptedProviderKeys(),
        memoryEngineKeys: this.getDecryptedMemoryEngineKeys(),
        voiceTransportSecrets,
      },
    };
  }

  importBackupData(params: {
    user: AuthUser;
    mode: BackupRestoreMode;
    scope: "system" | "user";
    restoreSettings: boolean;
    restoreMemory: boolean;
    preferences?: UserPreferences;
    activeAiConfig?: {
      provider: AiProviderId;
      model: string;
      baseUrl?: string;
      temperature?: number;
    } | null;
    providerConfigs?: Partial<
      Record<AiProviderId, { baseUrl?: string; model?: string; hasKey?: boolean }>
    >;
    memoryEngineConfig?: BackupMemoryEngineSettingsSnapshot | null;
    memoryEngineNamespaces?: Partial<Record<MemoryEngineId, string>>;
    voiceTransportConfig?: Partial<VoiceTransportRuntimeConfig> | null;
    decryptedSecrets?: BackupSecretsPayload | null;
    sessions?: ConversationSessionSummary[];
    turns?: SavedConversationTurn[];
    restoredMemories?: { memory_id: string; sort_order?: number }[];
    transportDefaults: VoiceTransportRuntimeConfig;
  }): {
    existingOwnedMemoryIds: string[];
    existingOwnedSessionIds: string[];
    preferencesUpdated: boolean;
    aiSettingsRestored: boolean;
    memoryEngineRestored: boolean;
    voiceTransportRestored: boolean;
    sessionsRestored: number;
    turnsRestored: number;
    voiceTransportRuntime?: VoiceTransportRuntimeConfig;
  } {
    const existingOwnedMemoryIds = this.listOwnedMemoryIds(params.user.id);
    const existingOwnedSessionIds = (
      this.db
        .prepare("SELECT session_id FROM conversation_sessions WHERE user_id = ?")
        .all(params.user.id) as { session_id: string }[]
    ).map((r) => r.session_id);

    const isSuperadmin = params.user.role === "superadmin";
    let preferencesUpdated = false;
    let aiSettingsRestored = false;
    let memoryEngineRestored = false;
    let voiceTransportRestored = false;
    let sessionsRestored = 0;
    let turnsRestored = 0;
    let voiceTransportRuntime: VoiceTransportRuntimeConfig | undefined;

    this.db.exec("BEGIN IMMEDIATE");
    try {
      if (params.restoreSettings && params.preferences) {
        if (params.mode === "replace") {
          this.db
            .prepare(
              "INSERT OR REPLACE INTO user_preferences (user_id, preferences_json, updated_at) VALUES (?, ?, ?)"
            )
            .run(params.user.id, JSON.stringify(params.preferences), Date.now());
        } else {
          this.saveUserPreferences(params.user.id, params.preferences);
        }
        preferencesUpdated = true;
      }

      if (params.restoreSettings && isSuperadmin) {
        const provKeys = params.decryptedSecrets?.providerKeys ?? {};
        const provEntries = new Set<AiProviderId>([
          ...(Object.keys(params.providerConfigs ?? {}) as AiProviderId[]),
          ...(Object.keys(provKeys) as AiProviderId[]),
        ]);
        for (const prov of provEntries) {
          const cfg = params.providerConfigs?.[prov];
          const secretKey = provKeys[prov];
          if (cfg || secretKey) {
            this.saveProviderCredential({
              provider: prov,
              apiKey: secretKey,
              baseUrl: cfg?.baseUrl,
              model: cfg?.model,
            });
            aiSettingsRestored = true;
          }
        }
        if (params.activeAiConfig?.provider && params.activeAiConfig?.model) {
          this.saveActiveAiConfig(params.activeAiConfig);
          aiSettingsRestored = true;
        }

        const memKeys = params.decryptedSecrets?.memoryEngineKeys ?? {};
        const memEngines = new Set<MemoryEngineId>([
          ...(Object.keys(params.memoryEngineNamespaces ?? {}) as MemoryEngineId[]),
          ...(Object.keys(memKeys) as MemoryEngineId[]),
        ]);
        for (const eng of memEngines) {
          const ns = params.memoryEngineNamespaces?.[eng];
          const secretKey = memKeys[eng];
          if (ns !== undefined || secretKey) {
            this.saveMemoryEngineCredential({
              engine: eng,
              apiKey: secretKey,
              namespace: ns,
            });
            memoryEngineRestored = true;
          }
        }
        if (params.memoryEngineConfig) {
          this.saveMemoryEngineConfig({
            engine: params.memoryEngineConfig.engine,
            mode: params.memoryEngineConfig.mode,
            externalUrl:
              params.memoryEngineConfig.externalUrls?.[params.memoryEngineConfig.engine],
            namespace: params.memoryEngineConfig.namespace,
          });
          memoryEngineRestored = true;
        }

        if (params.voiceTransportConfig || params.decryptedSecrets?.voiceTransportSecrets) {
          const vtSaved = this.saveVoiceTransportConfig(
            {
              ...(params.voiceTransportConfig ?? {}),
              ...(params.decryptedSecrets?.voiceTransportSecrets ?? {}),
            },
            params.transportDefaults
          );
          voiceTransportRuntime = vtSaved.runtime;
          voiceTransportRestored = true;
        }
      }

      if (params.restoreMemory) {
        if (params.mode === "replace") {
          this.db.prepare("DELETE FROM conversation_turns WHERE user_id = ?").run(params.user.id);
          this.db
            .prepare("DELETE FROM conversation_sessions WHERE user_id = ?")
            .run(params.user.id);
          if (isSuperadmin && params.scope === "system") {
            this.db.prepare("DELETE FROM memory_acl").run();
          } else {
            this.db.prepare("DELETE FROM memory_acl WHERE user_id = ?").run(params.user.id);
          }
        }

        const upsertSession = this.db.prepare(
          `INSERT OR REPLACE INTO conversation_sessions
           (session_id, user_id, title, src_lang, tgt_lang, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        );
        const insertedSessions = new Set<string>();
        for (const s of params.sessions ?? []) {
          if (!s.sessionId) continue;
          upsertSession.run(
            s.sessionId,
            params.user.id,
            String(s.title || "Voice Conversation").slice(0, 120),
            s.srcLang,
            s.tgtLang,
            Number(s.createdAt) || Date.now(),
            Number(s.updatedAt) || Date.now()
          );
          insertedSessions.add(s.sessionId);
          sessionsRestored++;
        }

        const upsertTurn = this.db.prepare(
          `INSERT OR REPLACE INTO conversation_turns (
            turn_id, session_id, user_id, src_lang, tgt_lang, source_text, confidence,
            target_text, baseline_draft, interaction_mode, applied_glossaries_json,
            applied_knowledge_json, applied_memories_json, metrics_json, timestamp
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );
        for (const t of params.turns ?? []) {
          if (!t.turnId || !t.sessionId) continue;
          if (!insertedSessions.has(t.sessionId)) {
            const exists = this.db
              .prepare("SELECT session_id FROM conversation_sessions WHERE session_id = ?")
              .get(t.sessionId) as { session_id: string } | undefined;
            if (!exists) {
              upsertSession.run(
                t.sessionId,
                params.user.id,
                String(t.sourceText || "Voice Conversation").slice(0, 64),
                t.srcLang,
                t.tgtLang,
                Number(t.timestamp) || Date.now(),
                Number(t.timestamp) || Date.now()
              );
              sessionsRestored++;
            }
            insertedSessions.add(t.sessionId);
          }
          upsertTurn.run(
            t.turnId,
            t.sessionId,
            params.user.id,
            t.srcLang,
            t.tgtLang,
            String(t.sourceText ?? ""),
            Number(t.confidence) || 1,
            String(t.targetText ?? ""),
            t.baselineDraft ?? null,
            t.interactionMode ?? "translate",
            JSON.stringify(t.appliedGlossaries ?? []),
            JSON.stringify(t.appliedKnowledge ?? []),
            JSON.stringify(t.appliedMemories ?? []),
            t.metrics ? JSON.stringify(t.metrics) : null,
            Number(t.timestamp) || Date.now()
          );
          turnsRestored++;
        }

        const upsertAcl = this.db.prepare(
          `INSERT OR REPLACE INTO memory_acl (memory_id, user_id, sort_order, created_at)
           VALUES (?, ?, ?, ?)`
        );
        const restoredMems = params.restoredMemories ?? [];
        restoredMems.forEach((m, idx) => {
          if (!m.memory_id) return;
          upsertAcl.run(
            m.memory_id,
            params.user.id,
            typeof m.sort_order === "number" ? m.sort_order : idx + 1,
            Date.now()
          );
        });
      }

      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }

    return {
      existingOwnedMemoryIds,
      existingOwnedSessionIds,
      preferencesUpdated,
      aiSettingsRestored,
      memoryEngineRestored,
      voiceTransportRestored,
      sessionsRestored,
      turnsRestored,
      voiceTransportRuntime,
    };
  }

  close(): void {
    this.db.close();
  }
}
