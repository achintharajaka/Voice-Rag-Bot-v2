import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import Fastify, { type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import {
  AiProviderIdSchema,
  AiRuntimeConfigSchema,
  BackupExportRequestSchema,
  BackupImportRequestSchema,
  BatchDownloadBodySchema,
  DialectHintSchema,
  DockerPullBodySchema,
  DomainModeSchema,
  EncryptedSecretsEnvelopeSchema,
  LangCodeSchema,
  MEMORY_ENGINE_CATALOG,
  MODEL_CATALOG,
  MemoryEngineIdSchema,
  MemoryEngineRuntimeConfigSchema,
  OLLAMA_RECOMMENDED_MODELS,
  OPTIONAL_DOCKER_SERVICES,
  PROVIDER_CATALOG,
  SAFE_DOWNLOAD_ID_REGEX,
  VOICE_TRANSPORT_CATALOG,
  VoiceTransportConfigSchema,
  type AiProviderId,
  type AuthUser,
  type BackupDocumentChunkRecord,
  type BackupHindsightObservationRecord,
  type BackupHindsightUnitRecord,
  type BackupImportResult,
  type BackupMemoryEngineSettingsSnapshot,
  type BackupMemoryItem,
  type BackupSecretsPayload,
  type BackupSupermemoryEdgeRecord,
  type BackupSupermemoryProfileRecord,
  type ConversationSessionSummary,
  type GlossaryRecord,
  type LangCode,
  type MemoryEngineId,
  type OptionalDockerServiceId,
  type SavedConversationTurn,
  type ServerControlEvent,
  type SessionTurnRecord,
  type TelephonyCodec,
  type UserPreferences,
  type VoiceGender,
  type VoiceRagBackupBundle,
  type VoiceTransportRuntimeConfig,
} from "@voice-rag/shared";
import type WebSocket from "ws";
import { z, ZodError } from "zod";
import { loadOrchestratorConfig } from "./config.js";
import { AsrEngine } from "./asr/asr-engine.js";
import { OpenVikingMcpClient } from "./mcp/mcp-client.js";
import { ModelDownloadManager } from "./models/download-manager.js";
import { NllbTranslator } from "./nmt/nllb-translator.js";
import { LlmRefinementEngine } from "./llm/refinement-stream.js";
import { ServiceProcessManager } from "./services/service-manager.js";
import { DualTtsEngine } from "./tts/tts-engine.js";
import {
  decryptBackupSecrets,
  encryptBackupSecrets,
} from "./storage/backup-crypto.js";
import {
  AuthHttpError,
  LocalPersistenceStore,
} from "./storage/local-store.js";
import { VoiceSessionOrchestrator } from "./session/voice-session-orchestrator.js";
import { VoiceTransportManager } from "./transport/transport-manager.js";

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function assertSafeRouteId(id: string, label: string): string {
  if (!SAFE_ID_REGEX.test(id)) {
    throw new AuthHttpError(400, "INVALID_ID", `Invalid ${label} format.`);
  }
  return id;
}

const UpsertGlossaryBodySchema = z
  .object({
    id: z.string().regex(SAFE_ID_REGEX),
    domain: DomainModeSchema,
    dialect: DialectHintSchema.default("standard"),
    sinhala_term: z.string().min(1).max(200),
    tamil_standard: z.string().min(1).max(200),
    tamil_dialect: z.string().max(200).default(""),
    english_alias: z.string().max(200).default(""),
    context_note: z.string().max(500).default(""),
  })
  .strict();

const FetchModelsBodySchema = z
  .object({
    provider: AiProviderIdSchema,
    apiKey: z.string().max(400).optional(),
    baseUrl: z.string().max(400).optional(),
  })
  .strict();

const IngestKnowledgeBodySchema = z
  .object({
    sourceName: z.string().min(1).max(180),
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
    textContent: z.string().max(2_000_000).optional(),
    bufferBase64: z.string().max(22_000_000).optional(),
  })
  .strict();

const SaveMemoryBodySchema = z
  .object({
    sessionId: z.string().regex(SAFE_ID_REGEX),
    title: z.string().min(1).max(160),
    content: z.string().min(1).max(2500),
    tags: z.array(z.string().max(50)).max(20).optional().default([]),
    lang: LangCodeSchema.optional(),
  })
  .strict();

const TestMemoryConnectionBodySchema = z
  .object({
    engine: MemoryEngineIdSchema.optional(),
    externalUrl: z.string().max(400).optional(),
    apiKey: z.string().max(400).optional(),
    namespace: z.string().max(120).optional(),
  })
  .strict();

const SipTransferBodySchema = z
  .object({
    callId: z.string().max(128).optional(),
    extension: z.string().min(1).max(64),
    reason: z.string().max(200).optional(),
  })
  .strict();

const SipHangupBodySchema = z
  .object({
    callId: z.string().max(128).optional(),
  })
  .strict();

const SipDtmfBodySchema = z
  .object({
    callId: z.string().max(128).optional(),
    digits: z.string().min(1).max(32),
  })
  .strict();

const SipDialBodySchema = z
  .object({
    toNumber: z.string().min(1).max(64),
    roomName: z.string().max(128).optional(),
  })
  .strict();

const ReorderMemoriesBodySchema = z
  .object({
    orderedIds: z.array(z.string().regex(SAFE_ID_REGEX)).max(500),
  })
  .strict();

// .strict() rejects mass-assignment attempts like role: "superadmin" at signup
const LoginBodySchema = z
  .object({
    email: z.string().min(1).max(200),
    password: z.string().min(1).max(200),
  })
  .strict();

const SignupBodySchema = z
  .object({
    email: z.string().email().max(200),
    password: z.string().min(8).max(200),
    displayName: z.string().max(80).optional(),
  })
  .strict();

const GmailLoginBodySchema = z
  .object({
    idToken: z.string().max(4096).optional(),
    email: z.string().max(200).optional(),
    displayName: z.string().max(80).optional(),
  })
  .strict();

const UpdateEmailBodySchema = z
  .object({
    newEmail: z.string().email().max(200),
    currentPassword: z.string().max(200).optional(),
  })
  .strict();

const ChangePasswordBodySchema = z
  .object({
    currentPassword: z.string().max(200).optional(),
    newPassword: z.string().min(8).max(200),
  })
  .strict();

const DownloadIdBodySchema = z
  .object({
    id: z.string().regex(SAFE_DOWNLOAD_ID_REGEX),
  })
  .strict();

const TTS_VOICE_MODEL_MAP: Record<string, { lang: LangCode; gender: VoiceGender }> = {
  tts_si_female: { lang: "sin_Sinh", gender: "female" },
  tts_si_male: { lang: "sin_Sinh", gender: "male" },
  tts_ta_female: { lang: "tam_Taml", gender: "female" },
  tts_ta_mms: { lang: "tam_Taml", gender: "female" },
  tts_ta_male: { lang: "tam_Taml", gender: "male" },
  tts_en_female: { lang: "eng_Latn", gender: "female" },
  tts_en_male: { lang: "eng_Latn", gender: "male" },
};

const WORKSPACE_ROOT = path.resolve(import.meta.dirname, "../../..");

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
    authSecret: config.authSecret,
  });

  // Hydrate server-side encrypted API keys & active AI selection cleanly without sending keys to browsers
  const storedEncryptedKeys = localStore.getDecryptedProviderKeys();
  const mergedProviderKeys = {
    ...config.providerApiKeys,
    ...storedEncryptedKeys,
  };
  const savedActiveAi = localStore.getActiveAiConfig();

  const internalBridgeToken =
    process.env.ORCHESTRATOR_INTERNAL_TOKEN?.trim() ||
    crypto.randomBytes(24).toString("hex");

  const mcp = new OpenVikingMcpClient(config.mcpServerEntry, config.mcpHttpUrl, {
    internalUrl: `http://${config.host === "0.0.0.0" ? "127.0.0.1" : config.host}:${config.port}`,
    internalToken: internalBridgeToken,
  });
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
    provider: savedActiveAi?.provider ?? config.llmProvider,
    model: savedActiveAi?.model ?? config.aiModel,
    ollamaHost: config.ollamaHost,
    llamaCppUrl: config.llamaCppUrl,
    providerApiKeys: mergedProviderKeys,
    providerBaseUrls: {
      ...config.providerBaseUrls,
      ...(savedActiveAi?.provider && savedActiveAi.baseUrl
        ? { [savedActiveAi.provider]: savedActiveAi.baseUrl }
        : {}),
    },
    firstTokenTimeoutMs: config.llmFirstTokenTimeoutMs,
  });
  const tts = new DualTtsEngine(config.ttsVoices, config.ttsNumThreads, config.modelsDir);
  const isVadModelReady = () => fs.existsSync(config.vadModelPath);
  void llm.refreshHealth();

  const activeSockets = new Set<{ socket: WebSocket; session: VoiceSessionOrchestrator }>();
  const broadcastWsEvent = (evt: ServerControlEvent) => {
    const payload = JSON.stringify(evt);
    for (const entry of activeSockets) {
      if (entry.socket.readyState === 1) {
        entry.socket.send(payload);
      }
    }
  };
  const broadcastSystemStatusAll = async () => {
    await Promise.all(
      Array.from(activeSockets).map((entry) => entry.session.sendSystemStatus().catch(() => undefined))
    );
  };

  const modelsDir = config.modelsDir ?? path.join(WORKSPACE_ROOT, "models");
  let currentEmbeddingsMode: "bge_m3" | "hashed_fallback" = "hashed_fallback";

  const serviceManager = new ServiceProcessManager({
    workspaceRoot: WORKSPACE_ROOT,
    modelsDir,
    ollamaHost: config.ollamaHost,
    onServicesChanged: (snap) => {
      downloadManager.setOllamaInstalledTags(snap.ollama.models.map((m) => m.name));
      broadcastWsEvent({
        type: "services_update",
        nativeServices: snap.nativeServices,
        docker: snap.docker,
        timestamp: Date.now(),
      });
    },
  });

  const downloadManager = new ModelDownloadManager(modelsDir, {
    ollamaHost: config.ollamaHost,
    isModelActiveInMemory: (id) => {
      if (id === "silero_vad") return isVadModelReady();
      if (id === "nllb_200") return nmt.isReady;
      if (id === "bge_m3") return currentEmbeddingsMode === "bge_m3";
      const ttsTarget = TTS_VOICE_MODEL_MAP[id];
      if (ttsTarget) {
        return tts.getStatus().ttsVoices[ttsTarget.lang][ttsTarget.gender];
      }
      return false;
    },
    onStateChanged: (items) => {
      broadcastWsEvent({
        type: "downloads_update",
        items,
        timestamp: Date.now(),
      });
    },
    onModelInstalled: async (id) => {
      const ttsTarget = TTS_VOICE_MODEL_MAP[id];
      if (ttsTarget) {
        await tts.reloadVoice(ttsTarget.lang, ttsTarget.gender);
      } else if (id === "nllb_200") {
        await nmt.reload();
      } else if (id === "bge_m3") {
        const res = await mcp.reloadEmbeddings();
        currentEmbeddingsMode = res.embeddingsMode;
      } else if (id === "whisper_si") {
        await serviceManager.startNativeService("whisper-si").catch(() => undefined);
      } else if (id === "whisper_ta") {
        await serviceManager.startNativeService("whisper-ta").catch(() => undefined);
      } else if (id === "whisper_en") {
        await serviceManager.startNativeService("whisper-en").catch(() => undefined);
      } else if (id === "whisper_bin_cpu" || id === "whisper_bin_cuda") {
        await serviceManager.autoStartInstalledWhispers();
      } else if (id.startsWith("ollama:")) {
        await llm.refreshHealth().catch(() => undefined);
      }
      const snap = await serviceManager.getSnapshot();
      downloadManager.setOllamaInstalledTags(snap.ollama.models.map((m) => m.name));
      broadcastWsEvent({
        type: "services_update",
        nativeServices: snap.nativeServices,
        docker: snap.docker,
        timestamp: Date.now(),
      });
      await broadcastSystemStatusAll();
    },
    onModelDeleted: async (id) => {
      await serviceManager.stopWhisperServicesUsingModel(id);
      const ttsTarget = TTS_VOICE_MODEL_MAP[id];
      if (ttsTarget) {
        tts.unloadVoice(ttsTarget.lang, ttsTarget.gender);
      } else if (id === "nllb_200") {
        await nmt.unload();
      } else if (id === "bge_m3") {
        const res = await mcp.reloadEmbeddings();
        currentEmbeddingsMode = res.embeddingsMode;
      }
      const snap = await serviceManager.getSnapshot();
      downloadManager.setOllamaInstalledTags(snap.ollama.models.map((m) => m.name));
      broadcastWsEvent({
        type: "services_update",
        nativeServices: snap.nativeServices,
        docker: snap.docker,
        timestamp: Date.now(),
      });
      await broadcastSystemStatusAll();
    },
  });

  const envMemoryKeys: Partial<Record<MemoryEngineId, string>> = {
    openviking: process.env.OPENVIKING_API_KEY?.trim() || undefined,
    hindsight: process.env.HINDSIGHT_API_KEY?.trim() || undefined,
    supermemory: process.env.SUPERMEMORY_API_KEY?.trim() || undefined,
  };
  const getEffectiveMemoryKeys = (): Partial<Record<MemoryEngineId, string>> => ({
    ...envMemoryKeys,
    ...localStore.getDecryptedMemoryEngineKeys(),
  });

  await mcp.connect();
  const savedMemConfig = localStore.getMemoryEngineConfig();
  const effectiveMemKeys = getEffectiveMemoryKeys();
  const currentMemStatus = await mcp.getMemoryEngineStatus();
  currentEmbeddingsMode = currentMemStatus.embeddingsMode ?? "hashed_fallback";
  const startupEngine = savedMemConfig?.engine ?? currentMemStatus.engine;
  const startupKey = effectiveMemKeys[startupEngine];
  const startupNamespace =
    savedMemConfig?.namespace ??
    localStore.getPublicMemoryEngineHints(envMemoryKeys)[startupEngine]?.namespace ??
    process.env.SUPERMEMORY_NAMESPACE?.trim();

  if (savedMemConfig) {
    await mcp.setMemoryEngine({
      ...savedMemConfig,
      namespace: startupNamespace,
      apiKey: startupKey,
    });
  } else if (startupKey || startupNamespace) {
    await mcp.setMemoryEngine({
      engine: startupEngine,
      mode:
        startupEngine === "supermemory" &&
        startupKey &&
        !process.env.MEMORY_ENGINE_MODE
          ? "external_local"
          : currentMemStatus.mode,
      externalUrl:
        startupEngine === "supermemory" &&
        startupKey &&
        !process.env.SUPERMEMORY_URL
          ? MEMORY_ENGINE_CATALOG.supermemory.defaultCloudUrl ??
            "https://api.supermemory.ai"
          : currentMemStatus.externalUrl,
      namespace: startupNamespace,
      apiKey: startupKey,
    });
  }
  const initialTransport = localStore.getVoiceTransportConfig(config.voiceTransport!);
  const transportManager = new VoiceTransportManager(initialTransport.runtime, {
    config,
    asr,
    mcp,
    nmt,
    llm,
    tts,
    localStore,
  });
  void transportManager.start();
  void nmt.init();
  void tts.init();
  void serviceManager.autoStartInstalledWhispers();

  const oauthStates = new Map<string, number>();

  const app = Fastify({
    logger: true,
    bodyLimit: 25 * 1024 * 1024,
  });
  await app.register(cors, { origin: true });
  await app.register(websocket);

  // Baseline security headers on all HTTP responses
  app.addHook("onSend", async (_request, reply, payload) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("X-Frame-Options", "DENY");
    reply.header("Referrer-Policy", "no-referrer");
    return payload;
  });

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

  function requireSuperadmin(request: FastifyRequest): AuthUser {
    const user = requireAuth(request);
    if (user.role !== "superadmin") {
      throw new AuthHttpError(
        403,
        "FORBIDDEN",
        "Superadmin privileges are required for system configuration changes."
      );
    }
    return user;
  }

  // Public Health Endpoint
  app.get("/health", async () => {
    const [asrStatus, llmDetailed, memStatus, transportHealth] = await Promise.all([
      asr.refreshHealth(),
      llm.getDetailedHealth(),
      mcp.getMemoryEngineStatus(),
      transportManager.healthCheck().catch(() => null),
    ]);
    const ttsStatus = tts.getStatus();
    const publicAi = llm.getPublicSettings();
    currentEmbeddingsMode = memStatus.embeddingsMode ?? currentEmbeddingsMode;
    const memDetail =
      memStatus.mode === "external_local" && !memStatus.externalConnected
        ? memStatus.hasApiKey === false && memStatus.engine === "supermemory"
          ? "Supermemory API key not configured (MIT fallback active)"
          : "External memory endpoint unreachable (MIT fallback active)"
        : undefined;
    const asrIssues: string[] = [];
    if (asrStatus.whisperSi !== "ready") asrIssues.push(`SI:${asrStatus.whisperSi}`);
    if (asrStatus.whisperTa !== "ready") asrIssues.push(`TA:${asrStatus.whisperTa}`);
    if (asrStatus.whisperEn !== "ready") asrIssues.push(`EN:${asrStatus.whisperEn}`);

    return {
      ok: true,
      services: {
        vad: isVadModelReady(),
        mcp: mcp.isConnected,
        nllb: nmt.isReady,
        nllbError: nmt.lastError,
        whisperSi: asrStatus.whisperSi,
        whisperTa: asrStatus.whisperTa,
        whisperEn: asrStatus.whisperEn,
        asrDetail: asrIssues.length > 0 ? asrIssues.join(", ") : undefined,
        llm: llmDetailed.mode,
        llmOk: llmDetailed.ok,
        llmProviderConfigured: llmDetailed.configuredProvider,
        llmDetail: llmDetailed.detail,
        llmModel: publicAi.active.model,
        ttsSi: ttsStatus.ttsSi,
        ttsTa: ttsStatus.ttsTa,
        ttsEn: ttsStatus.ttsEn,
        ttsVoices: ttsStatus.ttsVoices,
        memoryEngine: memStatus.engine,
        memoryEngineMode: memStatus.mode,
        memoryExternalOk: memStatus.externalConnected,
        embeddingsMode: currentEmbeddingsMode,
        memoryDetail: memDetail,
        voiceTransport: transportHealth?.transport ?? transportManager.getActiveConfig().transport,
        voiceTransportOk: transportHealth?.connected ?? false,
        voiceTransportDetail:
          transportHealth?.sipBridge.detail || transportHealth?.livekit.detail,
        sipBridgeOk: transportHealth?.sipBridge.ok ?? false,
        pbxRegistered: transportHealth?.pbxRegistered.ok ?? false,
      },
      auth: {
        googleOAuthEnabled: localStore.isGoogleOAuthEnabled,
      },
    };
  });

  // =========================================================================
  // Authentication Endpoints (Rate Limited & Mass-Assignment Protected)
  // =========================================================================
  app.get("/api/auth/config", async () => {
    return {
      googleOAuthEnabled: localStore.isGoogleOAuthEnabled,
    };
  });

  app.post("/api/auth/login", async (request) => {
    const body = LoginBodySchema.parse(request.body);
    const session = localStore.loginWithEmail(body.email, body.password, request.ip);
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
    // Single-use state validation consumed synchronously before async exchange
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

  // Explicit 403/404 trap preventing undocumented /admin path guessing
  app.all("/admin", async (request) => {
    requireSuperadmin(request);
    return { ok: true };
  });

  // =========================================================================
  // Local Preferences, Conversation History & Clear-All Data (User Scoped)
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
    const sessionId = assertSafeRouteId(params.sessionId, "sessionId");
    localStore.assertSessionOwnership(user.id, user.role, sessionId);
    const turns = localStore.getConversationTurns(user.id, sessionId);
    return { turns };
  });

  app.delete("/api/conversations/:sessionId", async (request) => {
    const user = requireAuth(request);
    const params = request.params as { sessionId: string };
    const sessionId = assertSafeRouteId(params.sessionId, "sessionId");
    localStore.assertSessionOwnership(user.id, user.role, sessionId);
    const removedLocal = localStore.deleteConversationSession(user.id, sessionId);
    const removedMcp = removedLocal > 0 ? await mcp.purgeSession(sessionId) : 0;
    return { sessionId, removedLocal, removedMcp };
  });

  app.delete("/api/data/all", async (request) => {
    const user = requireAuth(request);
    const localResult = localStore.clearAllUserData(user.id);
    if (user.role === "superadmin") {
      const mcpResult = await mcp.purgeAllData();
      return {
        ok: true,
        scope: "system",
        ...localResult,
        ...mcpResult,
      };
    }
    // Non-admin users only erase their own sessions and memories, never global docs
    let removedMemories = 0;
    for (const memId of localResult.ownedMemoryIds) {
      removedMemories += await mcp.deleteMemory(memId);
    }
    return {
      ok: true,
      scope: "user",
      removedTurns: localResult.removedTurns,
      removedSessions: localResult.removedSessions,
      removedDocuments: 0,
      removedMemories,
      removedCustomGlossaries: 0,
    };
  });

  // =========================================================================
  // Unified Backup Export & Restore (Whole Memory + Settings in One File)
  // =========================================================================
  app.post("/api/backup/export", async (request) => {
    const user = requireAuth(request);
    const { includeSecrets, passphrase } = BackupExportRequestSchema.parse(
      request.body ?? {}
    );
    if (includeSecrets && user.role !== "superadmin") {
      throw new AuthHttpError(
        403,
        "FORBIDDEN",
        "Only superadmin can export encrypted system API keys and telephony passwords."
      );
    }

    const scope: "system" | "user" = user.role === "superadmin" ? "system" : "user";
    const localData = localStore.exportBackupData({
      user,
      transportDefaults: config.voiceTransport!,
    });

    const encryptedSecrets = includeSecrets
      ? encryptBackupSecrets(localData.secretsPayload ?? {}, passphrase ?? "")
      : null;

    const mcpData = await mcp.exportBackupData({
      scope,
      allowedMemoryIds: scope === "user" ? localData.ownedMemoryIds : undefined,
      allowedSessionIds: scope === "user" ? localData.ownedSessionIds : undefined,
    });

    const memoriesWithOrder: BackupMemoryItem[] = mcpData.memories.map((m) => ({
      ...m,
      sort_order: localData.memorySortOrders[m.memory_id],
    }));

    const distinctDocCount = new Set(mcpData.documents.map((d) => d.source_id)).size;

    const bundle: VoiceRagBackupBundle = {
      format: "voicerag-backup",
      version: 1,
      exportedAt: Date.now(),
      scope,
      exportedBy: {
        email: user.email,
        role: user.role,
      },
      summary: {
        preferencesIncluded: true,
        hasEncryptedSecrets: Boolean(encryptedSecrets),
        documentCount: distinctDocCount,
        documentChunkCount: mcpData.documents.length,
        memoryCount: memoriesWithOrder.length,
        customGlossaryCount: mcpData.customGlossaries.length,
        conversationSessionCount: localData.sessions.length,
        conversationTurnCount: localData.turns.length,
        hindsightUnitCount: mcpData.hindsightUnits.length,
        supermemoryFactCount: mcpData.supermemoryProfiles.length,
      },
      settings: {
        preferences: localData.preferences,
        activeAiConfig: localData.activeAiConfig,
        providerConfigs: localData.providerConfigs,
        memoryEngineConfig: mcpData.memoryEngineConfig ?? localData.memoryEngineConfig,
        memoryEngineNamespaces: localData.memoryEngineNamespaces,
        voiceTransportConfig: localData.voiceTransportConfig ?? null,
        encryptedSecrets,
      },
      memory: {
        documents: mcpData.documents,
        memories: memoriesWithOrder,
        customGlossaries: mcpData.customGlossaries,
        conversations: {
          sessions: localData.sessions,
          turns: localData.turns,
        },
        mcpSessionTurns: mcpData.mcpSessionTurns,
        hindsightUnits: mcpData.hindsightUnits,
        hindsightObservations: mcpData.hindsightObservations,
        supermemoryProfiles: mcpData.supermemoryProfiles,
        supermemoryEdges: mcpData.supermemoryEdges,
      },
    };

    return { bundle };
  });

  app.post(
    "/api/backup/import",
    { bodyLimit: 128 * 1024 * 1024 },
    async (request) => {
      const user = requireAuth(request);
      const { mode, passphrase, restoreSettings, restoreMemory, bundle } =
        BackupImportRequestSchema.parse(request.body ?? {});

      const effectiveScope: "system" | "user" =
        user.role === "superadmin" && bundle.scope === "system" ? "system" : "user";

      const settingsRaw = (bundle.settings ?? {}) as VoiceRagBackupBundle["settings"];
      const memoryRaw = (bundle.memory ?? {}) as Partial<VoiceRagBackupBundle["memory"]>;

      // Validate and decrypt passphrase-protected secrets BEFORE mutating any database
      let decryptedSecrets: BackupSecretsPayload | null = null;
      if (restoreSettings && effectiveScope === "system" && settingsRaw.encryptedSecrets) {
        const envelope = EncryptedSecretsEnvelopeSchema.parse(settingsRaw.encryptedSecrets);
        decryptedSecrets = decryptBackupSecrets(envelope, passphrase ?? "");
      }

      const documents = Array.isArray(memoryRaw.documents)
        ? (memoryRaw.documents as BackupDocumentChunkRecord[])
        : [];
      const memories = Array.isArray(memoryRaw.memories)
        ? (memoryRaw.memories as BackupMemoryItem[])
        : [];
      const customGlossaries = Array.isArray(memoryRaw.customGlossaries)
        ? (memoryRaw.customGlossaries as GlossaryRecord[])
        : [];
      const mcpSessionTurns = Array.isArray(memoryRaw.mcpSessionTurns)
        ? (memoryRaw.mcpSessionTurns as SessionTurnRecord[])
        : [];
      const conversations = (memoryRaw.conversations ?? {}) as {
        sessions?: ConversationSessionSummary[];
        turns?: SavedConversationTurn[];
      };
      const sessions = Array.isArray(conversations.sessions) ? conversations.sessions : [];
      const turns = Array.isArray(conversations.turns) ? conversations.turns : [];
      const hindsightUnits = Array.isArray(memoryRaw.hindsightUnits)
        ? (memoryRaw.hindsightUnits as BackupHindsightUnitRecord[])
        : [];
      const hindsightObservations = Array.isArray(memoryRaw.hindsightObservations)
        ? (memoryRaw.hindsightObservations as BackupHindsightObservationRecord[])
        : [];
      const supermemoryProfiles = Array.isArray(memoryRaw.supermemoryProfiles)
        ? (memoryRaw.supermemoryProfiles as BackupSupermemoryProfileRecord[])
        : [];
      const supermemoryEdges = Array.isArray(memoryRaw.supermemoryEdges)
        ? (memoryRaw.supermemoryEdges as BackupSupermemoryEdgeRecord[])
        : [];

      // Validate safe identifiers before purging or writing anything
      if (restoreMemory) {
        for (const d of documents) {
          assertSafeRouteId(String(d.source_id ?? ""), "document.source_id");
          assertSafeRouteId(String(d.chunk_id ?? ""), "document.chunk_id");
        }
        for (const m of memories) {
          assertSafeRouteId(String(m.memory_id ?? ""), "memory.memory_id");
        }
        for (const g of customGlossaries) {
          assertSafeRouteId(String(g.id ?? ""), "glossary.id");
        }
        for (const t of mcpSessionTurns) {
          assertSafeRouteId(String(t.turn_id ?? ""), "mcpTurn.turn_id");
          assertSafeRouteId(String(t.session_id ?? ""), "mcpTurn.session_id");
        }
      }

      const localRes = localStore.importBackupData({
        user,
        mode,
        scope: effectiveScope,
        restoreSettings,
        restoreMemory,
        preferences: (settingsRaw.preferences ?? {}) as UserPreferences,
        activeAiConfig: settingsRaw.activeAiConfig ?? null,
        providerConfigs: settingsRaw.providerConfigs,
        memoryEngineConfig:
          (settingsRaw.memoryEngineConfig as BackupMemoryEngineSettingsSnapshot | null | undefined) ??
          null,
        memoryEngineNamespaces: settingsRaw.memoryEngineNamespaces,
        voiceTransportConfig:
          (settingsRaw.voiceTransportConfig as Partial<VoiceTransportRuntimeConfig> | null | undefined) ??
          null,
        decryptedSecrets,
        sessions,
        turns,
        restoredMemories: memories.map((m) => ({
          memory_id: m.memory_id,
          sort_order: m.sort_order,
        })),
        transportDefaults: config.voiceTransport!,
      });

      const mcpRes = await mcp.importBackupData({
        mode,
        scope: effectiveScope,
        restoreSettings,
        restoreMemory,
        existingOwnedMemoryIds: localRes.existingOwnedMemoryIds,
        existingOwnedSessionIds: localRes.existingOwnedSessionIds,
        documents,
        memories,
        customGlossaries,
        mcpSessionTurns,
        memoryEngineConfig: settingsRaw.memoryEngineConfig ?? null,
        hindsightUnits,
        hindsightObservations,
        supermemoryProfiles,
        supermemoryEdges,
      });

      // Synchronize live in-memory orchestrator subsystems after restore
      if (restoreSettings && effectiveScope === "system") {
        const refreshedKeys = localStore.getDecryptedProviderKeys();
        const hints = localStore.getPublicProviderHints();
        for (const [prov, key] of Object.entries(refreshedKeys)) {
          if (key) {
            llm.setSavedProviderKey(
              prov as AiProviderId,
              key,
              hints[prov as AiProviderId]?.baseUrl
            );
          }
        }
        const activeAi = localStore.getActiveAiConfig();
        if (activeAi) {
          llm.updateDefaultConfig({
            provider: activeAi.provider,
            model: activeAi.model,
            apiKey: refreshedKeys[activeAi.provider] ?? config.providerApiKeys[activeAi.provider],
            baseUrl: activeAi.baseUrl,
            temperature: activeAi.temperature ?? 0.1,
          });
        }
        void llm.refreshHealth();

        const memCfg = localStore.getMemoryEngineConfig() ?? settingsRaw.memoryEngineConfig;
        if (memCfg) {
          const effMemKeys = getEffectiveMemoryKeys();
          const memHints = localStore.getPublicMemoryEngineHints(envMemoryKeys);
          const externalUrl =
            "externalUrls" in memCfg && memCfg.externalUrls
              ? memCfg.externalUrls[memCfg.engine]
              : "externalUrl" in memCfg
                ? memCfg.externalUrl
                : undefined;
          await mcp.setMemoryEngine({
            engine: memCfg.engine,
            mode: memCfg.mode,
            externalUrl,
            namespace: memHints[memCfg.engine]?.namespace ?? memCfg.namespace,
            apiKey: effMemKeys[memCfg.engine],
          });
        }

        if (localRes.voiceTransportRuntime) {
          await transportManager.applyConfig(localRes.voiceTransportRuntime);
        }
      }

      const result: BackupImportResult = {
        ok: true,
        mode,
        scope: effectiveScope,
        secretsRestored: Boolean(decryptedSecrets),
        restored: {
          preferencesUpdated: localRes.preferencesUpdated,
          aiSettingsRestored: localRes.aiSettingsRestored,
          memoryEngineRestored: localRes.memoryEngineRestored,
          voiceTransportRestored: localRes.voiceTransportRestored,
          documentsRestored: mcpRes.documentsRestored,
          documentChunksRestored: mcpRes.documentChunksRestored,
          memoriesRestored: mcpRes.memoriesRestored,
          glossariesRestored: mcpRes.glossariesRestored,
          sessionsRestored: localRes.sessionsRestored,
          turnsRestored: localRes.turnsRestored,
          hindsightUnitsRestored: mcpRes.hindsightUnitsRestored,
          supermemoryFactsRestored: mcpRes.supermemoryFactsRestored,
        },
      };
      return result;
    }
  );

  // =========================================================================
  // Free MIT Memory Engine Switcher (OpenViking | Hindsight | Supermemory)
  // =========================================================================
  app.get("/api/memory-engine", async (request) => {
    requireAuth(request);
    const [status, insights] = await Promise.all([
      mcp.getMemoryEngineStatus(),
      mcp.getMemoryEngineInsights(),
    ]);
    return {
      status,
      insights,
      hints: localStore.getPublicMemoryEngineHints(envMemoryKeys),
      catalog: MEMORY_ENGINE_CATALOG,
    };
  });

  app.post("/api/memory-engine/config", async (request) => {
    requireSuperadmin(request);
    const parsed = MemoryEngineRuntimeConfigSchema.parse(request.body);
    try {
      const targetEngine = parsed.engine;
      if (parsed.apiKey !== undefined || parsed.namespace !== undefined) {
        localStore.saveMemoryEngineCredential({
          engine: targetEngine,
          apiKey: parsed.apiKey,
          namespace: parsed.namespace,
        });
      }
      const effectiveKey =
        parsed.apiKey?.trim() || getEffectiveMemoryKeys()[targetEngine];
      const updated = await mcp.setMemoryEngine({
        ...parsed,
        apiKey: effectiveKey,
      });
      localStore.saveMemoryEngineConfig({
        engine: updated.engine,
        mode: updated.mode,
        externalUrl: updated.externalUrl,
        namespace: updated.namespace ?? parsed.namespace,
      });
      const insights = await mcp.getMemoryEngineInsights();
      return {
        status: updated,
        insights,
        hints: localStore.getPublicMemoryEngineHints(envMemoryKeys),
        catalog: MEMORY_ENGINE_CATALOG,
      };
    } catch (err) {
      throw new AuthHttpError(
        400,
        "INVALID_MEMORY_ENGINE_CONFIG",
        err instanceof Error ? err.message : "Invalid memory engine endpoint URL."
      );
    }
  });

  app.post("/api/memory-engine/test", async (request) => {
    requireSuperadmin(request);
    const parsed = TestMemoryConnectionBodySchema.parse(request.body);
    try {
      const targetEngine =
        parsed.engine ?? (await mcp.getMemoryEngineStatus()).engine;
      const effectiveKey =
        parsed.apiKey?.trim() || getEffectiveMemoryKeys()[targetEngine];
      return await mcp.testMemoryEngineConnection(
        parsed.externalUrl,
        parsed.engine,
        effectiveKey,
        parsed.namespace
      );
    } catch (err) {
      throw new AuthHttpError(
        400,
        "INVALID_URL",
        err instanceof Error ? err.message : "Invalid external URL."
      );
    }
  });

  // =========================================================================
  // Swappable Voice Transport & SIP / PBX Configuration (Superadmin Write)
  // =========================================================================
  app.get("/api/voice-transport", async (request) => {
    requireAuth(request);
    const { pub } = localStore.getVoiceTransportConfig(config.voiceTransport!);
    const health = await transportManager.healthCheck();
    return {
      config: pub,
      health,
      catalog: VOICE_TRANSPORT_CATALOG,
    };
  });

  app.post("/api/voice-transport/config", async (request) => {
    requireSuperadmin(request);
    const parsed = VoiceTransportConfigSchema.parse(request.body);
    const { runtime, pub } = localStore.saveVoiceTransportConfig(
      parsed,
      config.voiceTransport!
    );
    await transportManager.applyConfig(runtime);
    const health = await transportManager.healthCheck();
    return {
      config: pub,
      health,
      catalog: VOICE_TRANSPORT_CATALOG,
    };
  });

  app.post("/api/voice-transport/test", async (request) => {
    requireSuperadmin(request);
    const parsed = VoiceTransportConfigSchema.parse(request.body);
    const health = await transportManager.testConnection(parsed);
    return { health };
  });

  // Telephony & PBX Call-Control Hooks (Superadmin)
  app.post("/api/telephony/transfer", async (request) => {
    requireSuperadmin(request);
    const parsed = SipTransferBodySchema.parse(request.body);
    return transportManager.transferCall(parsed);
  });

  app.post("/api/telephony/hangup", async (request) => {
    requireSuperadmin(request);
    const parsed = SipHangupBodySchema.parse(request.body ?? {});
    return transportManager.hangup(parsed.callId);
  });

  app.post("/api/telephony/dtmf", async (request) => {
    requireSuperadmin(request);
    const parsed = SipDtmfBodySchema.parse(request.body);
    return transportManager.sendDtmf(parsed);
  });

  app.post("/api/telephony/dial", async (request) => {
    requireSuperadmin(request);
    const parsed = SipDialBodySchema.parse(request.body);
    return transportManager.dialOutbound(parsed);
  });

  // LiveKit Webhook Endpoint (Authenticated via LiveKit JWT Authorization Header)
  app.post("/api/telephony/livekit/webhook", async (request, reply) => {
    const rawBody =
      typeof request.body === "string"
        ? request.body
        : JSON.stringify(request.body ?? {});
    const authHeader = request.headers.authorization;
    try {
      const outcome = await transportManager.handleLiveKitWebhook(rawBody, authHeader);
      return { ok: true, ...outcome };
    } catch (err) {
      return reply.code(401).send({
        ok: false,
        error: "INVALID_LIVEKIT_WEBHOOK",
        message: err instanceof Error ? err.message : "Invalid LiveKit webhook signature",
      });
    }
  });

  // Internal MCP-to-Orchestrator Call-Control Bridge (Protected by per-process internal token)
  const requireInternalBridge = (request: FastifyRequest) => {
    const token = request.headers["x-internal-token"];
    if (token !== internalBridgeToken) {
      throw new AuthHttpError(403, "FORBIDDEN", "Invalid internal bridge token.");
    }
  };

  app.post("/api/internal/telephony/transfer", async (request) => {
    requireInternalBridge(request);
    const parsed = SipTransferBodySchema.parse(request.body);
    return transportManager.transferCall(parsed);
  });

  app.post("/api/internal/telephony/hangup", async (request) => {
    requireInternalBridge(request);
    const parsed = SipHangupBodySchema.parse(request.body ?? {});
    return transportManager.hangup(parsed.callId);
  });

  app.post("/api/internal/telephony/dtmf", async (request) => {
    requireInternalBridge(request);
    const parsed = SipDtmfBodySchema.parse(request.body);
    return transportManager.sendDtmf(parsed);
  });

  // Inbound Telephony Media Stream WebSockets (Pipecat / Jambonz / FreeSWITCH mod_audio_stream)
  app.get("/ws/pipecat", { websocket: true }, (socket, request) => {
    const q = request.query as { callId?: string; token?: string };
    if (q.token && q.token !== internalBridgeToken && !localStore.verifyToken(q.token)) {
      socket.close(4401, "Unauthorized");
      return;
    }
    const attached = transportManager.attachInboundTelephonyWs("pipecat", socket, {
      callId: q.callId,
    });
    if (!attached) {
      socket.close(4409, "Pipecat transport is not active");
    }
  });

  app.get("/ws/jambonz", { websocket: true }, (socket, request) => {
    const q = request.query as {
      callId?: string;
      codec?: TelephonyCodec;
      sampleRate?: string;
      callerId?: string;
    };
    const attached = transportManager.attachInboundTelephonyWs("jambonz", socket, {
      callId: q.callId,
      flavor: "jambonz",
      codec: q.codec,
      sampleRate: q.sampleRate ? Number(q.sampleRate) : undefined,
      callerId: q.callerId,
    });
    if (!attached) {
      socket.close(4409, "Jambonz transport is not active");
    }
  });

  app.get("/ws/freeswitch", { websocket: true }, (socket, request) => {
    const q = request.query as {
      callId?: string;
      codec?: TelephonyCodec;
      sampleRate?: string;
      callerId?: string;
    };
    const attached = transportManager.attachInboundTelephonyWs("freeswitch", socket, {
      callId: q.callId,
      flavor: "freeswitch",
      codec: q.codec ?? "pcmu",
      sampleRate: q.sampleRate ? Number(q.sampleRate) : 8000,
      callerId: q.callerId,
    });
    if (!attached) {
      socket.close(4409, "FreeSWITCH/Jambonz transport is not active");
    }
  });

  // Multi-Provider AI Endpoints (Keys Encrypted Server-Side; Superadmin Config)
  // =========================================================================
  app.get("/api/ai/providers", async (request) => {
    requireAuth(request);
    return {
      ...llm.getPublicSettings(),
      hints: localStore.getPublicProviderHints(),
    };
  });

  app.post("/api/ai/config", async (request) => {
    requireSuperadmin(request);
    const parsed = AiRuntimeConfigSchema.parse(request.body);
    const preset = PROVIDER_CATALOG[parsed.provider];
    const cleanKey = parsed.apiKey?.trim() || undefined;
    const cleanBaseUrl = parsed.baseUrl?.trim() || preset.defaultBaseUrl;
    const cleanModel = parsed.model.trim() || preset.defaultModels[0] || "";
    if (!cleanModel) {
      throw new AuthHttpError(400, "INVALID_MODEL", "Model identifier is required.");
    }

    const existingKey = localStore.getDecryptedProviderKeys()[parsed.provider];
    const effectiveKey = cleanKey ?? existingKey ?? mergedProviderKeys[parsed.provider];
    if (preset.requiresApiKey && !effectiveKey) {
      throw new AuthHttpError(
        400,
        "API_KEY_REQUIRED",
        `Enter an API key for ${preset.label} before saving.`
      );
    }

    let verification: { ok: boolean; status?: number; error?: string } = { ok: true };
    if (preset.requiresApiKey && effectiveKey) {
      verification = await llm.verifyRemoteCredential({
        provider: parsed.provider,
        apiKey: effectiveKey,
        baseUrl: cleanBaseUrl,
        model: cleanModel,
      });
      if (
        !verification.ok &&
        verification.status &&
        verification.status >= 400 &&
        verification.status < 500
      ) {
        throw new AuthHttpError(
          400,
          "INVALID_PROVIDER_API_KEY",
          verification.error ??
            `${preset.label} rejected this API key (HTTP ${verification.status}).`
        );
      }
    }

    localStore.saveProviderCredential({
      provider: parsed.provider,
      apiKey: cleanKey,
      baseUrl: cleanBaseUrl,
      model: cleanModel,
    });
    const normalizedConfig = {
      provider: parsed.provider,
      model: cleanModel,
      apiKey: cleanKey,
      baseUrl: cleanBaseUrl,
      temperature: parsed.temperature ?? 0.1,
    };
    localStore.saveActiveAiConfig({
      provider: normalizedConfig.provider,
      model: normalizedConfig.model,
      baseUrl: normalizedConfig.baseUrl,
      temperature: normalizedConfig.temperature,
    });
    llm.updateDefaultConfig(normalizedConfig);
    await llm.refreshHealth();
    return {
      ...llm.getPublicSettings(),
      hints: localStore.getPublicProviderHints(),
      verified: verification.ok,
      verificationWarning: verification.ok ? undefined : verification.error,
    };
  });

  app.post("/api/ai/models", async (request) => {
    requireSuperadmin(request);
    const parsed = FetchModelsBodySchema.parse(request.body);
    const cleanKey = parsed.apiKey?.trim() || undefined;
    const cleanBaseUrl =
      parsed.baseUrl?.trim() || PROVIDER_CATALOG[parsed.provider].defaultBaseUrl;
    const res = await llm.fetchProviderModels({
      provider: parsed.provider,
      apiKey: cleanKey,
      baseUrl: cleanBaseUrl,
    });
    if (cleanKey && (!res.error || !/HTTP 40[013]/i.test(res.error))) {
      localStore.saveProviderCredential({
        provider: parsed.provider,
        apiKey: cleanKey,
        baseUrl: cleanBaseUrl,
      });
      llm.setSavedProviderKey(parsed.provider, cleanKey, cleanBaseUrl);
    }
    return res;
  });

  // Glossaries (Read for all auth; Write requires Superadmin)
  app.get("/api/glossaries", async (request) => {
    requireAuth(request);
    const q = request.query as { domain?: string; dialect?: string };
    const domain = q.domain ? DomainModeSchema.parse(q.domain) : undefined;
    const dialect = q.dialect ? DialectHintSchema.parse(q.dialect) : undefined;
    const items = await mcp.listGlossaries(domain, dialect);
    return { items };
  });

  app.post("/api/glossaries", async (request, reply) => {
    requireSuperadmin(request);
    const body = UpsertGlossaryBodySchema.parse(request.body);
    const saved = await mcp.upsertGlossaryEntry(body);
    reply.code(201);
    return { item: saved };
  });

  // Multi-Format Knowledge Ingestion (Read for all auth; Write/Delete requires Superadmin)
  app.get("/api/knowledge", async (request) => {
    requireAuth(request);
    const items = await mcp.listKnowledgeSources();
    return { items };
  });

  app.post("/api/knowledge/ingest", async (request, reply) => {
    requireSuperadmin(request);
    const body = IngestKnowledgeBodySchema.parse(request.body);
    try {
      const result = await mcp.ingestKnowledge(body);
      if (!result) {
        throw new Error("Knowledge server did not confirm indexing result.");
      }
      reply.code(201);
      return result;
    } catch (err) {
      throw new AuthHttpError(
        400,
        "INVALID_UPLOAD",
        err instanceof Error ? err.message : "Rejected uploaded file."
      );
    }
  });

  app.delete("/api/knowledge/:sourceId", async (request) => {
    requireSuperadmin(request);
    const params = request.params as { sourceId: string };
    const sourceId = assertSafeRouteId(params.sourceId, "sourceId");
    const removed = await mcp.deleteKnowledgeSource(sourceId);
    return { sourceId, removed };
  });

  // Persistent User Memory (Strict Ownership / IDOR Protected)
  app.get("/api/memories", async (request) => {
    const user = requireAuth(request);
    const q = request.query as { sessionId?: string };
    const sessionId = q.sessionId
      ? assertSafeRouteId(q.sessionId, "sessionId")
      : undefined;
    if (sessionId) {
      localStore.assertSessionOwnership(user.id, user.role, sessionId);
    }
    const items = await mcp.listMemories(sessionId);
    return { items: localStore.filterAndOrderUserMemories(user.id, user.role, items) };
  });

  app.post("/api/memories", async (request, reply) => {
    const user = requireAuth(request);
    const body = SaveMemoryBodySchema.parse(request.body);
    localStore.assertSessionOwnership(user.id, user.role, body.sessionId);
    const saved = await mcp.saveMemory(body);
    if (saved) {
      localStore.recordMemoryOwner(saved.memory_id, user.id);
    }
    reply.code(201);
    return { item: saved };
  });

  app.put("/api/memories/reorder", async (request) => {
    const user = requireAuth(request);
    const body = ReorderMemoriesBodySchema.parse(request.body);
    localStore.updateMemoryOrder(user.id, body.orderedIds);
    return { ok: true };
  });

  app.delete("/api/memories/:memoryId", async (request) => {
    const user = requireAuth(request);
    const params = request.params as { memoryId: string };
    const memoryId = assertSafeRouteId(params.memoryId, "memoryId");
    localStore.assertMemoryOwnership(user.id, user.role, memoryId);
    const removed = await mcp.deleteMemory(memoryId);
    localStore.deleteMemoryAcl(memoryId);
    return { memoryId, removed };
  });

  app.get("/api/sessions/:sessionId/turns", async (request) => {
    const user = requireAuth(request);
    const params = request.params as { sessionId: string };
    const sessionId = assertSafeRouteId(params.sessionId, "sessionId");
    localStore.assertSessionOwnership(user.id, user.role, sessionId);
    const localTurns = localStore.getConversationTurns(user.id, sessionId);
    if (localTurns.length > 0) {
      return { items: localTurns };
    }
    const items = await mcp.getSessionTurns(sessionId);
    return { items };
  });

  app.delete("/api/sessions/:sessionId", async (request) => {
    const user = requireAuth(request);
    const params = request.params as { sessionId: string };
    const sessionId = assertSafeRouteId(params.sessionId, "sessionId");
    localStore.assertSessionOwnership(user.id, user.role, sessionId);
    const removedLocal = localStore.deleteConversationSession(user.id, sessionId);
    const removed = removedLocal > 0 ? await mcp.purgeSession(sessionId) : 0;
    return { sessionId, removed };
  });

  // =========================================================================
  // Model Downloads, Native Services & Optional Docker Manager
  // =========================================================================
  app.get("/api/models/catalog", async (request) => {
    requireAuth(request);
    const [ollamaStatus, capabilities] = await Promise.all([
      serviceManager.getOllamaStatus(),
      serviceManager.getCapabilities(),
    ]);
    downloadManager.setOllamaInstalledTags(ollamaStatus.models.map((m) => m.name));
    return {
      catalog: MODEL_CATALOG,
      ollamaRecommended: OLLAMA_RECOMMENDED_MODELS,
      dockerCatalog: OPTIONAL_DOCKER_SERVICES,
      downloads: downloadManager.getAllStates(),
      capabilities,
    };
  });

  app.get("/api/downloads", async (request) => {
    requireAuth(request);
    const ollamaStatus = await serviceManager.getOllamaStatus();
    downloadManager.setOllamaInstalledTags(ollamaStatus.models.map((m) => m.name));
    return {
      items: downloadManager.getAllStates(),
    };
  });

  app.post("/api/downloads/start", async (request) => {
    requireSuperadmin(request);
    const { id } = DownloadIdBodySchema.parse(request.body);
    try {
      const state = await downloadManager.startDownload(id);
      return { item: state, items: downloadManager.getAllStates() };
    } catch (err) {
      throw new AuthHttpError(
        400,
        "DOWNLOAD_START_FAILED",
        err instanceof Error ? err.message : "Could not start download."
      );
    }
  });

  app.post("/api/downloads/pause", async (request) => {
    requireSuperadmin(request);
    const { id } = DownloadIdBodySchema.parse(request.body);
    const state = downloadManager.pauseDownload(id);
    return { item: state, items: downloadManager.getAllStates() };
  });

  app.post("/api/downloads/cancel", async (request) => {
    requireSuperadmin(request);
    const { id } = DownloadIdBodySchema.parse(request.body);
    const state = await downloadManager.cancelDownload(id);
    return { item: state, items: downloadManager.getAllStates() };
  });

  app.post("/api/downloads/delete", async (request) => {
    requireSuperadmin(request);
    const { id } = DownloadIdBodySchema.parse(request.body);
    try {
      const state = await downloadManager.deleteModel(id);
      return { item: state, items: downloadManager.getAllStates() };
    } catch (err) {
      throw new AuthHttpError(
        400,
        "MODEL_DELETE_FAILED",
        err instanceof Error ? err.message : "Could not remove model."
      );
    }
  });

  app.post("/api/downloads/batch", async (request) => {
    requireSuperadmin(request);
    const body = BatchDownloadBodySchema.parse(request.body);
    await downloadManager.startBatch(body.ids);
    return { items: downloadManager.getAllStates() };
  });

  app.post("/api/downloads/pause-all", async (request) => {
    requireSuperadmin(request);
    downloadManager.pauseAll();
    return { items: downloadManager.getAllStates() };
  });

  app.post("/api/downloads/resume-all", async (request) => {
    requireSuperadmin(request);
    await downloadManager.resumeAll();
    return { items: downloadManager.getAllStates() };
  });

  app.post("/api/downloads/cancel-all", async (request) => {
    requireSuperadmin(request);
    await downloadManager.cancelAll();
    return { items: downloadManager.getAllStates() };
  });

  app.get("/api/services", async (request) => {
    requireAuth(request);
    const [snapshot, capabilities] = await Promise.all([
      serviceManager.getSnapshot(),
      serviceManager.getCapabilities(),
    ]);
    downloadManager.setOllamaInstalledTags(snapshot.ollama.models.map((m) => m.name));
    return { ...snapshot, capabilities };
  });

  app.post("/api/services/:id/start", async (request) => {
    requireSuperadmin(request);
    const params = request.params as { id: string };
    const id = assertSafeRouteId(params.id, "serviceId");
    try {
      const snapshot = await serviceManager.startService(id);
      await broadcastSystemStatusAll();
      return snapshot;
    } catch (err) {
      throw new AuthHttpError(
        400,
        "SERVICE_START_FAILED",
        err instanceof Error ? err.message : "Could not start service."
      );
    }
  });

  app.post("/api/services/:id/stop", async (request) => {
    requireSuperadmin(request);
    const params = request.params as { id: string };
    const id = assertSafeRouteId(params.id, "serviceId");
    try {
      const snapshot = await serviceManager.stopService(id);
      await broadcastSystemStatusAll();
      return snapshot;
    } catch (err) {
      throw new AuthHttpError(
        400,
        "SERVICE_STOP_FAILED",
        err instanceof Error ? err.message : "Could not stop service."
      );
    }
  });

  app.post("/api/services/:id/restart", async (request) => {
    requireSuperadmin(request);
    const params = request.params as { id: string };
    const id = assertSafeRouteId(params.id, "serviceId");
    try {
      const snapshot = await serviceManager.restartService(id);
      await broadcastSystemStatusAll();
      return snapshot;
    } catch (err) {
      throw new AuthHttpError(
        400,
        "SERVICE_RESTART_FAILED",
        err instanceof Error ? err.message : "Could not restart service."
      );
    }
  });

  app.post("/api/services/docker/:id/pull", async (request) => {
    requireSuperadmin(request);
    const params = request.params as { id: string };
    const id = assertSafeRouteId(params.id, "dockerServiceId") as OptionalDockerServiceId;
    try {
      return await serviceManager.pullDockerService(id);
    } catch (err) {
      throw new AuthHttpError(
        400,
        "DOCKER_PULL_FAILED",
        err instanceof Error ? err.message : "Could not pull Docker image."
      );
    }
  });

  app.post("/api/services/docker/:id/pull-stop", async (request) => {
    requireSuperadmin(request);
    const params = request.params as { id: string };
    const id = assertSafeRouteId(params.id, "dockerServiceId") as OptionalDockerServiceId;
    return serviceManager.stopPullDockerService(id);
  });

  app.post("/api/services/docker/:id/remove", async (request) => {
    requireSuperadmin(request);
    const params = request.params as { id: string };
    const id = assertSafeRouteId(params.id, "dockerServiceId") as OptionalDockerServiceId;
    const body = DockerPullBodySchema.parse(request.body ?? {});
    try {
      const snap = await serviceManager.removeDockerService(id, body.removeImage);
      await broadcastSystemStatusAll();
      return snap;
    } catch (err) {
      throw new AuthHttpError(
        400,
        "DOCKER_REMOVE_FAILED",
        err instanceof Error ? err.message : "Could not remove Docker service."
      );
    }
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
          message: "Please sign in to connect Voice RAG Bot.",
          recoverable: false,
          timestamp: Date.now(),
        })
      );
      socket.close(4401, "Unauthorized");
      return;
    }

    transportManager.getBrowserAdapter().registerBrowserSession(1);
    const session = new VoiceSessionOrchestrator(socket, {
      config,
      asr,
      mcp,
      nmt,
      llm,
      tts,
      localStore,
      userId: user.id,
      userRole: user.role,
      getTransportHealth: () => transportManager.healthCheck(),
    });
    const entry = { socket, session };
    activeSockets.add(entry);

    void session.sendSystemStatus();

    socket.on("message", (data, isBinary) => {
      session.handleWsMessage(data as Buffer, isBinary);
    });

    socket.on("close", () => {
      activeSockets.delete(entry);
      transportManager.getBrowserAdapter().registerBrowserSession(-1);
      session.dispose();
    });
  });

  const shutdown = async () => {
    downloadManager.shutdownPauseAll();
    await serviceManager.stopAllManagedProcesses();
    await transportManager.stop();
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
