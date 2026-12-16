import crypto from "node:crypto";
import Fastify, { type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import {
  AiProviderIdSchema,
  AiRuntimeConfigSchema,
  DialectHintSchema,
  DomainModeSchema,
  LangCodeSchema,
  type AuthUser,
} from "@voice-rag/shared";
import { z, ZodError } from "zod";
import { loadOrchestratorConfig } from "./config.js";
import { AsrEngine } from "./asr/asr-engine.js";
import { OpenVikingMcpClient } from "./mcp/mcp-client.js";
import { NllbTranslator } from "./nmt/nllb-translator.js";
import { LlmRefinementEngine } from "./llm/refinement-stream.js";
import { DualTtsEngine } from "./tts/tts-engine.js";
import {
  AuthHttpError,
  LocalPersistenceStore,
} from "./storage/local-store.js";
import { VoiceSessionOrchestrator } from "./session/voice-session-orchestrator.js";

const UpsertGlossaryBodySchema = z.object({
  id: z.string().min(1),
  domain: DomainModeSchema,
  dialect: DialectHintSchema.default("standard"),
  sinhala_term: z.string().min(1),
  tamil_standard: z.string().min(1),
  tamil_dialect: z.string().default(""),
  english_alias: z.string().default(""),
  context_note: z.string().default(""),
});

const FetchModelsBodySchema = z.object({
  provider: AiProviderIdSchema,
  apiKey: z.string().optional(),
  baseUrl: z.string().optional(),
});

const IngestKnowledgeBodySchema = z.object({
  sourceName: z.string().min(1),
  sourceType: z
    .enum([
      "text",
      "markdown",
      "csv",
      "excel",
      "pdf",
      "docx",
      "json",
      "schema",
      "sqlite",
    ])
    .optional(),
  textContent: z.string().optional(),
  bufferBase64: z.string().optional(),
});

const SaveMemoryBodySchema = z.object({
  sessionId: z.string().min(1),
  title: z.string().min(1),
  content: z.string().min(1),
  tags: z.array(z.string()).optional().default([]),
  lang: LangCodeSchema.optional(),
});

const LoginBodySchema = z.object({
  email: z.string().min(1),
  password: z.string().min(1),
});

const SignupBodySchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  displayName: z.string().optional(),
});

const GmailLoginBodySchema = z.object({
  idToken: z.string().optional(),
  email: z.string().optional(),
  displayName: z.string().optional(),
});

const UpdateEmailBodySchema = z.object({
  newEmail: z.string().email(),
  currentPassword: z.string().optional(),
});

const ChangePasswordBodySchema = z.object({
  currentPassword: z.string().optional(),
  newPassword: z.string().min(8),
});

function extractBearerToken(request: FastifyRequest): string | undefined {
  const authHeader = request.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  const query = request.query as { token?: string } | undefined;
  if (query?.token && typeof query.token === "string") {
    return query.token.trim();
  }
  return undefined;
}

async function main(): Promise<void> {
  const config = loadOrchestratorConfig();

  const localStore = new LocalPersistenceStore(config.localDbPath!, {
    googleClientId: config.googleClientId,
  });
  const mcp = new OpenVikingMcpClient(config.mcpServerEntry, config.mcpHttpUrl);
  const nmt = new NllbTranslator(
    config.nllbModel,
    config.nllbDtype,
    config.hfCacheDir,
    config.hfLocalOnly
  );
  const asr = new AsrEngine(
    config.whisperSiUrl,
    config.whisperTaUrl,
    config.whisperEnUrl,
    config.asrTimeoutMs,
    config.asrFallbackOnnx
  );
  const llm = new LlmRefinementEngine({
    provider: config.llmProvider,
    model: config.aiModel,
    ollamaHost: config.ollamaHost,
    llamaCppUrl: config.llamaCppUrl,
    providerApiKeys: config.providerApiKeys,
    providerBaseUrls: config.providerBaseUrls,
    firstTokenTimeoutMs: config.llmFirstTokenTimeoutMs,
  });
  const tts = new DualTtsEngine(config.ttsVoices, config.ttsNumThreads);

  await mcp.connect();
  void nmt.init();
  void tts.init();

  const oauthStates = new Map<string, number>();

  const app = Fastify({
    logger: true,
    bodyLimit: 25 * 1024 * 1024, // 25 MB for PDFs, Excel, DOCX, and SQLite DBs
  });
  await app.register(cors, { origin: true });
  await app.register(websocket);

  app.setErrorHandler((err, _request, reply) => {
    if (err instanceof AuthHttpError) {
      return reply.code(err.statusCode).send({
        error: err.code,
        message: err.message,
      });
    }
    if (err instanceof ZodError) {
      return reply.code(400).send({
        error: "VALIDATION_ERROR",
        message: err.issues.map((i) => i.message).join("; "),
      });
    }
    app.log.error(err);
    const statusCode =
      typeof (err as { statusCode?: number }).statusCode === "number"
        ? (err as { statusCode: number }).statusCode
        : 500;
    return reply.code(statusCode).send({
      error: "INTERNAL_ERROR",
      message: err instanceof Error ? err.message : String(err),
    });
  });

  function requireAuth(request: FastifyRequest): AuthUser {
    const token = extractBearerToken(request);
    const user = localStore.verifyToken(token);
    if (!user) {
      throw new AuthHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    return user;
  }

  // Public Health Endpoint
  app.get("/health", async () => {
    const [asrStatus, llmStatus] = await Promise.all([
      asr.refreshHealth(),
      llm.refreshHealth(),
    ]);
    const ttsStatus = tts.getStatus();
    const publicAi = llm.getPublicSettings();
    return {
      ok: true,
      services: {
        mcp: mcp.isConnected,
        nllb: nmt.isReady,
        nllbError: nmt.lastError,
        whisperSi: asrStatus.whisperSi,
        whisperTa: asrStatus.whisperTa,
        whisperEn: asrStatus.whisperEn,
        llm: llmStatus,
        llmModel: publicAi.active.model,
        ttsSi: ttsStatus.ttsSi,
        ttsTa: ttsStatus.ttsTa,
        ttsEn: ttsStatus.ttsEn,
        ttsVoices: ttsStatus.ttsVoices,
      },
      auth: {
        googleOAuthEnabled: localStore.isGoogleOAuthEnabled,
      },
    };
  });

  // =========================================================================
  // Authentication Endpoints (Preset superadmin@rag.lk, Email Signup, Gmail)
  // =========================================================================
  app.get("/api/auth/config", async () => {
    return {
      googleOAuthEnabled: localStore.isGoogleOAuthEnabled,
    };
  });

  app.post("/api/auth/login", async (request) => {
    const body = LoginBodySchema.parse(request.body);
    const session = localStore.loginWithEmail(body.email, body.password);
    return {
      ...session,
      googleOAuthEnabled: localStore.isGoogleOAuthEnabled,
    };
  });

  app.post("/api/auth/signup", async (request, reply) => {
    const body = SignupBodySchema.parse(request.body);
    const session = localStore.signupWithEmail(body);
    reply.code(201);
    return {
      ...session,
      googleOAuthEnabled: localStore.isGoogleOAuthEnabled,
    };
  });

  app.post("/api/auth/gmail", async (request) => {
    const body = GmailLoginBodySchema.parse(request.body);
    const session = await localStore.loginWithGmail(body);
    return {
      ...session,
      googleOAuthEnabled: localStore.isGoogleOAuthEnabled,
    };
  });

  app.get("/api/auth/google/start", async (request, reply) => {
    if (!config.googleClientId || !config.googleClientSecret) {
      throw new AuthHttpError(
        400,
        "GOOGLE_OAUTH_NOT_CONFIGURED",
        "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env to enable Google OAuth redirect."
      );
    }
    const state = crypto.randomBytes(16).toString("hex");
    oauthStates.set(state, Date.now() + 10 * 60 * 1000);
    const host = request.headers.host ?? `127.0.0.1:${config.port}`;
    const proto = request.headers["x-forwarded-proto"] === "https" ? "https" : "http";
    const redirectUri = `${proto}://${host}/api/auth/google/callback`;
    const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authUrl.searchParams.set("client_id", config.googleClientId);
    authUrl.searchParams.set("redirect_uri", redirectUri);
    authUrl.searchParams.set("response_type", "code");
    authUrl.searchParams.set("scope", "openid email profile");
    authUrl.searchParams.set("state", state);
    authUrl.searchParams.set("prompt", "select_account");
    return reply.redirect(authUrl.toString());
  });

  app.get("/api/auth/google/callback", async (request, reply) => {
    if (!config.googleClientId || !config.googleClientSecret) {
      throw new AuthHttpError(400, "GOOGLE_OAUTH_NOT_CONFIGURED", "Google OAuth is not configured.");
    }
    const q = request.query as { code?: string; state?: string; error?: string };
    if (q.error || !q.code || !q.state) {
      return reply.redirect(`/?auth_error=${encodeURIComponent(q.error ?? "oauth_cancelled")}`);
    }
    const exp = oauthStates.get(q.state);
    oauthStates.delete(q.state);
    if (!exp || exp < Date.now()) {
      return reply.redirect(`/?auth_error=${encodeURIComponent("oauth_state_expired")}`);
    }

    const host = request.headers.host ?? `127.0.0.1:${config.port}`;
    const proto = request.headers["x-forwarded-proto"] === "https" ? "https" : "http";
    const redirectUri = `${proto}://${host}/api/auth/google/callback`;

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: q.code,
        client_id: config.googleClientId,
        client_secret: config.googleClientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) {
      return reply.redirect(`/?auth_error=${encodeURIComponent("google_token_exchange_failed")}`);
    }
    const tokenData = (await tokenRes.json()) as { id_token?: string };
    if (!tokenData.id_token) {
      return reply.redirect(`/?auth_error=${encodeURIComponent("google_missing_id_token")}`);
    }
    const session = await localStore.loginWithGmail({ idToken: tokenData.id_token });
    return reply.redirect(`/?auth_token=${encodeURIComponent(session.token)}`);
  });

  app.post("/api/auth/logout", async (request) => {
    localStore.logout(extractBearerToken(request));
    return { ok: true };
  });

  app.get("/api/auth/me", async (request) => {
    const user = requireAuth(request);
    return {
      user,
      googleOAuthEnabled: localStore.isGoogleOAuthEnabled,
    };
  });

  app.post("/api/auth/update-email", async (request) => {
    const user = requireAuth(request);
    const body = UpdateEmailBodySchema.parse(request.body);
    const updated = localStore.updateEmail(user.id, body);
    return { user: updated };
  });

  app.post("/api/auth/change-password", async (request) => {
    const user = requireAuth(request);
    const token = extractBearerToken(request);
    const body = ChangePasswordBodySchema.parse(request.body);
    const updated = localStore.changePassword(user.id, {
      ...body,
      keepToken: token,
    });
    return { user: updated };
  });

  // =========================================================================
  // Local Preferences, Conversation History & Clear-All Data
  // =========================================================================
  app.get("/api/preferences", async (request) => {
    const user = requireAuth(request);
    return { preferences: localStore.getUserPreferences(user.id) };
  });

  app.put("/api/preferences", async (request) => {
    const user = requireAuth(request);
    const prefs = (request.body ?? {}) as Record<string, unknown>;
    return { preferences: localStore.saveUserPreferences(user.id, prefs) };
  });

  app.get("/api/conversations", async (request) => {
    const user = requireAuth(request);
    const sessions = localStore.listConversationSessions(user.id);
    return { sessions };
  });

  app.get("/api/conversations/:sessionId", async (request) => {
    const user = requireAuth(request);
    const params = request.params as { sessionId: string };
    const turns = localStore.getConversationTurns(user.id, params.sessionId);
    return { turns };
  });

  app.delete("/api/conversations/:sessionId", async (request) => {
    const user = requireAuth(request);
    const params = request.params as { sessionId: string };
    const removedLocal = localStore.deleteConversationSession(user.id, params.sessionId);
    const removedMcp = await mcp.purgeSession(params.sessionId);
    return { sessionId: params.sessionId, removedLocal, removedMcp };
  });

  app.delete("/api/data/all", async (request) => {
    const user = requireAuth(request);
    const localResult = localStore.clearAllUserData(user.id);
    const mcpResult = await mcp.purgeAllData();
    return {
      ok: true,
      ...localResult,
      ...mcpResult,
    };
  });

  // =========================================================================
  // Multi-Provider AI Endpoints (Protected)
  // =========================================================================
  app.get("/api/ai/providers", async (request) => {
    requireAuth(request);
    return llm.getPublicSettings();
  });

  app.post("/api/ai/config", async (request) => {
    requireAuth(request);
    const parsed = AiRuntimeConfigSchema.parse(request.body);
    llm.updateDefaultConfig(parsed);
    await llm.refreshHealth();
    return llm.getPublicSettings();
  });

  app.post("/api/ai/models", async (request) => {
    requireAuth(request);
    const parsed = FetchModelsBodySchema.parse(request.body);
    return llm.fetchProviderModels(parsed);
  });

  // Glossaries (Protected)
  app.get("/api/glossaries", async (request) => {
    requireAuth(request);
    const q = request.query as { domain?: string; dialect?: string };
    const domain = q.domain ? DomainModeSchema.parse(q.domain) : undefined;
    const dialect = q.dialect ? DialectHintSchema.parse(q.dialect) : undefined;
    const items = await mcp.listGlossaries(domain, dialect);
    return { items };
  });

  app.post("/api/glossaries", async (request, reply) => {
    requireAuth(request);
    const body = UpsertGlossaryBodySchema.parse(request.body);
    const saved = await mcp.upsertGlossaryEntry(body);
    reply.code(201);
    return { item: saved };
  });

  // Multi-Format Knowledge Ingestion (Protected)
  app.get("/api/knowledge", async (request) => {
    requireAuth(request);
    const items = await mcp.listKnowledgeSources();
    return { items };
  });

  app.post("/api/knowledge/ingest", async (request, reply) => {
    requireAuth(request);
    const body = IngestKnowledgeBodySchema.parse(request.body);
    const result = await mcp.ingestKnowledge(body);
    reply.code(201);
    return result;
  });

  app.delete("/api/knowledge/:sourceId", async (request) => {
    requireAuth(request);
    const params = request.params as { sourceId: string };
    const removed = await mcp.deleteKnowledgeSource(params.sourceId);
    return { sourceId: params.sourceId, removed };
  });

  // Persistent User Memory (Protected)
  app.get("/api/memories", async (request) => {
    requireAuth(request);
    const q = request.query as { sessionId?: string };
    const items = await mcp.listMemories(q.sessionId);
    return { items };
  });

  app.post("/api/memories", async (request, reply) => {
    requireAuth(request);
    const body = SaveMemoryBodySchema.parse(request.body);
    const saved = await mcp.saveMemory(body);
    reply.code(201);
    return { item: saved };
  });

  app.delete("/api/memories/:memoryId", async (request) => {
    requireAuth(request);
    const params = request.params as { memoryId: string };
    const removed = await mcp.deleteMemory(params.memoryId);
    return { memoryId: params.memoryId, removed };
  });

  app.get("/api/sessions/:sessionId/turns", async (request) => {
    const user = requireAuth(request);
    const params = request.params as { sessionId: string };
    const localTurns = localStore.getConversationTurns(user.id, params.sessionId);
    if (localTurns.length > 0) {
      return { items: localTurns };
    }
    const items = await mcp.getSessionTurns(params.sessionId);
    return { items };
  });

  app.delete("/api/sessions/:sessionId", async (request) => {
    const user = requireAuth(request);
    const params = request.params as { sessionId: string };
    localStore.deleteConversationSession(user.id, params.sessionId);
    const removed = await mcp.purgeSession(params.sessionId);
    return { sessionId: params.sessionId, removed };
  });

  // Authenticated Bidirectional Real-Time WebSocket
  app.get("/ws", { websocket: true }, (socket, request) => {
    const token = extractBearerToken(request);
    const user = localStore.verifyToken(token);
    if (!user) {
      socket.send(
        JSON.stringify({
          type: "error",
          code: "UNAUTHORIZED",
          message: "Please sign in to connect Voice Studio.",
          recoverable: false,
          timestamp: Date.now(),
        })
      );
      socket.close(4401, "Unauthorized");
      return;
    }

    const session = new VoiceSessionOrchestrator(socket, {
      config,
      asr,
      mcp,
      nmt,
      llm,
      tts,
      localStore,
      userId: user.id,
    });

    void session.sendSystemStatus();

    socket.on("message", (data, isBinary) => {
      session.handleWsMessage(data as Buffer, isBinary);
    });

    socket.on("close", () => {
      session.dispose();
    });
  });

  const shutdown = async () => {
    await app.close();
    await mcp.close();
    localStore.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  await app.listen({ port: config.port, host: config.host });
  console.log(`[Orchestrator] Listening at http://${config.host}:${config.port} (WS /ws)`);
}

main().catch((err) => {
  console.error("[Orchestrator] Fatal startup error:", err);
  process.exit(1);
});
