import Fastify from "fastify";
import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import { DialectHintSchema, DomainModeSchema } from "@voice-rag/shared";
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
    config.asrTimeoutMs,
    config.asrFallbackOnnx
  );
  const llm = new LlmRefinementEngine(
    config.llmProvider,
    config.ollamaHost,
    config.ollamaModel,
    config.llamaCppUrl,
    config.llmFirstTokenTimeoutMs
  );
  const tts = new DualTtsEngine(
    {
      modelPath: config.ttsSiModel,
      tokensPath: config.ttsSiTokens,
      mode: config.ttsSiMode,
      espeakVoice: "si",
    },
    {
      modelPath: config.ttsTaModel,
      tokensPath: config.ttsTaTokens,
      mode: config.ttsTaMode,
      espeakVoice: "ta",
    },
    config.ttsNumThreads
  );

  // Connect MCP Server Bridge first, then warm up NMT & TTS in background
  await mcp.connect();
  void nmt.init();
  void tts.init();

  const app = Fastify({ logger: true });
  await app.register(cors, { origin: true });
  await app.register(websocket);

  app.get("/health", async () => {
    const [asrStatus, llmStatus] = await Promise.all([
      asr.refreshHealth(),
      llm.refreshHealth(),
    ]);
    const ttsStatus = tts.getStatus();
    return {
      ok: true,
      services: {
        mcp: mcp.isConnected,
        nllb: nmt.isReady,
        nllbError: nmt.lastError,
        whisperSi: asrStatus.whisperSi,
        whisperTa: asrStatus.whisperTa,
        llm: llmStatus,
        ttsSi: ttsStatus.ttsSi,
        ttsTa: ttsStatus.ttsTa,
      },
    };
  });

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

  app.delete("/api/sessions/:sessionId", async (request) => {
    const params = request.params as { sessionId: string };
    const removed = await mcp.purgeSession(params.sessionId);
    return { sessionId: params.sessionId, removed };
  });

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
