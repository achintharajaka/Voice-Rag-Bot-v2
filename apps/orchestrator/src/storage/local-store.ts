import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  AuthProviderKind,
  AuthUser,
  ConversationSessionSummary,
  GlossaryMatchSummary,
  KnowledgeChunkMatch,
  LangCode,
  LatencyMetrics,
  MemoryRecord,
  SavedConversationTurn,
  UserPreferences,
  UserRole,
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

  constructor(
    dbPath: string,
    opts?: {
      googleClientId?: string;
    }
  ) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.googleClientId = opts?.googleClientId;
    this.initSchema();
    this.seedPresetSuperadmin();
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
    `);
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

  loginWithEmail(rawEmail: string, password: string): { token: string; user: AuthUser } {
    const email = normalizeEmail(rawEmail);
    if (!email || !password) {
      throw new AuthHttpError(400, "INVALID_CREDENTIALS", "Email and password are required.");
    }

    const row = this.db
      .prepare("SELECT * FROM users WHERE email = ?")
      .get(email) as UserRow | undefined;

    if (!row || !verifyPassword(password, row.password_salt, row.password_hash)) {
      throw new AuthHttpError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }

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
    const displayName =
      params.displayName?.trim() || email.split("@")[0] || "User";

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
        .run(params.displayName || existing.display_name, params.googleSub, now, existing.id);
      const updated = this.requireUserRowById(existing.id);
      return this.issueSession(updated);
    }

    const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
    this.db
      .prepare(
        `INSERT INTO users (id, email, display_name, role, auth_provider, password_hash, password_salt, google_sub, created_at, updated_at)
         VALUES (?, ?, ?, 'user', 'gmail', '', '', ?, ?, ?)`
      )
      .run(id, email, params.displayName || "Gmail User", params.googleSub, now, now);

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

    if (user.password_hash) {
      if (!params.currentPassword || !verifyPassword(params.currentPassword, user.password_salt, user.password_hash)) {
        throw new AuthHttpError(
          401,
          "INVALID_PASSWORD",
          "Current password does not match."
        );
      }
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
          target_text, baseline_draft, applied_glossaries_json, applied_knowledge_json,
          applied_memories_json, metrics_json, timestamp
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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

  clearAllUserData(userId: string): {
    removedSessions: number;
    removedTurns: number;
  } {
    const turnsRes = this.db
      .prepare("DELETE FROM conversation_turns WHERE user_id = ?")
      .run(userId);
    const sessRes = this.db
      .prepare("DELETE FROM conversation_sessions WHERE user_id = ?")
      .run(userId);
    return {
      removedTurns: Number(turnsRes.changes ?? 0),
      removedSessions: Number(sessRes.changes ?? 0),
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

  close(): void {
    this.db.close();
  }
}
