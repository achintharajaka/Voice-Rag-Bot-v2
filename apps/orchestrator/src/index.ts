import Fastify from "fastify";
import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import {
  AiProviderIdSchema,
  AiRuntimeConfigSchema,
  DialectHintSchema,
  DomainModeSchema,
  LangCodeSchema,
} from "@voice-rag/shared";
import { z } from "zod";
import { loadOrchestratorConfig } from "./config.js";
import { AsrEngine } from "./asr/asr-engine.js";
import { OpenVikingMcpClient } from "./mcp/mcp-client.js";
import { NllbTranslator } from "./nmt/nllb-translator.js";
import { LlmRefinementEngine } from "./llm/refinement-stream.js";
import { DualTtsEngine } from "./tts/tts-engine.js";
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

async function main(): Promise<void> {
  const config = loadOrchestratorConfig();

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

  const app = Fastify({
    logger: true,
    bodyLimit: 25 * 1024 * 1024, // 25 MB for PDFs, Excel, DOCX, and SQLite DBs
  });
  await app.register(cors, { origin: true });
  await app.register(websocket);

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
    };
  });

  // Multi-Provider AI Endpoints
  app.get("/api/ai/providers", async () => {
    return llm.getPublicSettings();
  });

  app.post("/api/ai/config", async (request) => {
    const parsed = AiRuntimeConfigSchema.parse(request.body);
    llm.updateDefaultConfig(parsed);
    await llm.refreshHealth();
    return llm.getPublicSettings();
  });

  app.post("/api/ai/models", async (request) => {
    const parsed = FetchModelsBodySchema.parse(request.body);
    return llm.fetchProviderModels(parsed);
  });

  // Glossaries
  app.get("/api/glossaries", async (request) => {
    const q = request.query as { domain?: string; dialect?: string };
    const domain = q.domain ? DomainModeSchema.parse(q.domain) : undefined;
    const dialect = q.dialect ? DialectHintSchema.parse(q.dialect) : undefined;
    const items = await mcp.listGlossaries(domain, dialect);
    return { items };
  });

  app.post("/api/glossaries", async (request, reply) => {
    const body = UpsertGlossaryBodySchema.parse(request.body);
    const saved = await mcp.upsertGlossaryEntry(body);
    reply.code(201);
    return { item: saved };
  });

  // Multi-Format Knowledge Ingestion (PDF, Excel, CSV, Word, SQLite, Schemas, Text)
  app.get("/api/knowledge", async () => {
    const items = await mcp.listKnowledgeSources();
    return { items };
  });

  app.post("/api/knowledge/ingest", async (request, reply) => {
    const body = IngestKnowledgeBodySchema.parse(request.body);
    const result = await mcp.ingestKnowledge(body);
    reply.code(201);
    return result;
  });

  app.delete("/api/knowledge/:sourceId", async (request) => {
    const params = request.params as { sourceId: string };
    const removed = await mcp.deleteKnowledgeSource(params.sourceId);
    return { sourceId: params.sourceId, removed };
  });

  // Persistent User Memory & Session History
  app.get("/api/memories", async (request) => {
    const q = request.query as { sessionId?: string };
    const items = await mcp.listMemories(q.sessionId);
    return { items };
  });

  app.post("/api/memories", async (request, reply) => {
    const body = SaveMemoryBodySchema.parse(request.body);
    const saved = await mcp.saveMemory(body);
    reply.code(201);
    return { item: saved };
  });

  app.delete("/api/memories/:memoryId", async (request) => {
    const params = request.params as { memoryId: string };
    const removed = await mcp.deleteMemory(params.memoryId);
    return { memoryId: params.memoryId, removed };
  });

  app.get("/api/sessions/:sessionId/turns", async (request) => {
    const params = request.params as { sessionId: string };
    const items = await mcp.getSessionTurns(params.sessionId);
    return { items };
  });

  app.delete("/api/sessions/:sessionId", async (request) => {
    const params = request.params as { sessionId: string };
    const removed = await mcp.purgeSession(params.sessionId);
    return { sessionId: params.sessionId, removed };
  });

  // Bidirectional Real-Time WebSocket
  app.get("/ws", { websocket: true }, (socket) => {
    const session = new VoiceSessionOrchestrator(socket, {
      config,
      asr,
      mcp,
      nmt,
      llm,
      tts,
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
