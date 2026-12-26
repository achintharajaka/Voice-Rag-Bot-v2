import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  BackupRestoreModeSchema,
  DialectHintSchema,
  DomainModeSchema,
  InteractionModeSchema,
  LangCodeSchema,
  MemoryEngineIdSchema,
  MemoryEngineModeSchema,
  buildGlossaryUri,
  buildMemoryUri,
  buildSessionTurnsUri,
  type BackupDocumentChunkRecord,
  type BackupHindsightObservationRecord,
  type BackupHindsightUnitRecord,
  type BackupMemoryEngineSettingsSnapshot,
  type BackupMemoryItem,
  type BackupSupermemoryEdgeRecord,
  type BackupSupermemoryProfileRecord,
  type DomainMode,
  type GlossaryRecord,
  type SessionTurnRecord,
} from "@voice-rag/shared";
import { z } from "zod";
import type { OpenVikingStore } from "./openviking-store.js";

const KnowledgeSourceTypeSchema = z.enum([
  "text",
  "markdown",
  "csv",
  "excel",
  "pdf",
  "docx",
  "json",
  "schema",
  "sqlite",
]);

export function createOpenVikingMcpServer(store: OpenVikingStore): McpServer {
  const server = new McpServer({
    name: "openviking-voice-rag-mcp",
    version: "2.1.0",
  });

  // 1. retrieve_translation_context
  server.registerTool(
    "retrieve_translation_context",
    {
      title: "Retrieve OpenViking Translation Context",
      description:
        "Retrieves domain glossaries, dialect mappings, ingested knowledge docs, saved memories, and recent session turns.",
      inputSchema: {
        session_id: z.string().min(1),
        source_text: z.string().min(1),
        src_lang: LangCodeSchema,
        tgt_lang: LangCodeSchema,
        domain: DomainModeSchema.default("medical"),
        dialect_hint: DialectHintSchema.default("standard"),
        top_k: z.number().int().min(1).max(20).optional().default(5),
        interaction_mode: InteractionModeSchema.optional(),
        memory_engine: MemoryEngineIdSchema.optional(),
      },
    },
    async (args) => {
      const result = await store.retrieveContext(args);
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    }
  );

  // 2. append_session_turn
  server.registerTool(
    "append_session_turn",
    {
      title: "Append Conversation Turn",
      description:
        "Persists a completed translation turn into viking://sessions/{session_id}/turns.",
      inputSchema: {
        session_id: z.string().min(1),
        turn_id: z.string().min(1),
        src_lang: LangCodeSchema,
        tgt_lang: LangCodeSchema,
        raw_asr_text: z.string().min(1),
        refined_target_text: z.string().min(1),
        applied_glossary_ids: z.array(z.string()).default([]),
        timestamp: z.number().optional(),
        interaction_mode: InteractionModeSchema.optional(),
      },
    },
    async (args) => {
      const saved = await store.appendSessionTurn(args);
      return { content: [{ type: "text", text: JSON.stringify(saved) }] };
    }
  );

  // 3. upsert_glossary_entry
  server.registerTool(
    "upsert_glossary_entry",
    {
      title: "Upsert Glossary Entry",
      description:
        "Adds or updates a Sinhala / Tamil / English glossary mapping inside OpenViking Context DB.",
      inputSchema: {
        id: z.string().min(1),
        domain: DomainModeSchema,
        dialect: DialectHintSchema.default("standard"),
        sinhala_term: z.string().min(1),
        tamil_standard: z.string().min(1),
        tamil_dialect: z.string().default(""),
        english_alias: z.string().default(""),
        context_note: z.string().default(""),
      },
    },
    async (args) => {
      const saved = await store.upsertGlossaryEntry(args);
      return { content: [{ type: "text", text: JSON.stringify(saved) }] };
    }
  );

  // 4. purge_session
  server.registerTool(
    "purge_session",
    {
      title: "Purge Session Turns",
      description:
        "Deletes all stored turns for a session UUID from viking://sessions/{session_id}/turns.",
      inputSchema: {
        session_id: z.string().min(1),
      },
    },
    async ({ session_id }) => {
      const removed = await store.purgeSession(session_id);
      return {
        content: [{ type: "text", text: JSON.stringify({ session_id, removed }) }],
      };
    }
  );

  // 5. list_glossaries
  server.registerTool(
    "list_glossaries",
    {
      title: "List Glossaries",
      description: "Lists curated glossary entries filtered by optional domain and dialect.",
      inputSchema: {
        domain: DomainModeSchema.optional(),
        dialect: DialectHintSchema.optional(),
      },
    },
    async ({ domain, dialect }) => {
      const items = await store.listGlossaries(domain, dialect);
      return { content: [{ type: "text", text: JSON.stringify(items) }] };
    }
  );

  // 6. get_session_turns
  server.registerTool(
    "get_session_turns",
    {
      title: "Get Session Turns",
      description: "Returns persisted conversational turns for a session UUID.",
      inputSchema: {
        session_id: z.string().min(1),
      },
    },
    async ({ session_id }) => {
      const items = await store.getSessionTurns(session_id);
      return { content: [{ type: "text", text: JSON.stringify(items) }] };
    }
  );

  // 7. ingest_knowledge (CSV, Excel, PDF, DOCX, JSON, Schemas, SQLite, Text)
  server.registerTool(
    "ingest_knowledge",
    {
      title: "Ingest Multi-Format Knowledge Document",
      description:
        "Parses, chunks, embeds, and indexes PDF, Excel, CSV, Word, JSON, SQL/Prisma schema, SQLite DB, or plain text into OpenViking RAG.",
      inputSchema: {
        source_name: z.string().min(1),
        source_type: KnowledgeSourceTypeSchema.optional(),
        text_content: z.string().optional(),
        buffer_base64: z.string().optional(),
      },
    },
    async (args) => {
      const res = await store.ingestKnowledge({
        sourceName: args.source_name,
        sourceType: args.source_type,
        textContent: args.text_content,
        bufferBase64: args.buffer_base64,
      });
      return { content: [{ type: "text", text: JSON.stringify(res) }] };
    }
  );

  // 8. list_knowledge_sources
  server.registerTool(
    "list_knowledge_sources",
    {
      title: "List Ingested Knowledge Sources",
      description: "Lists all ingested documents, tables, schemas, and files in OpenViking.",
      inputSchema: {},
    },
    async () => {
      const items = await store.listKnowledgeSources();
      return { content: [{ type: "text", text: JSON.stringify(items) }] };
    }
  );

  // 9. delete_knowledge_source
  server.registerTool(
    "delete_knowledge_source",
    {
      title: "Delete Knowledge Source",
      description: "Removes an ingested knowledge source and its vector chunks from LanceDB.",
      inputSchema: {
        source_id: z.string().min(1),
      },
    },
    async ({ source_id }) => {
      const removed = await store.deleteKnowledgeSource(source_id);
      return {
        content: [{ type: "text", text: JSON.stringify({ source_id, removed }) }],
      };
    }
  );

  // 10. save_memory
  server.registerTool(
    "save_memory",
    {
      title: "Save Persistent User Memory",
      description:
        "Saves a pinned user utterance, preference, or domain note to long-term semantic memory.",
      inputSchema: {
        session_id: z.string().min(1),
        title: z.string().min(1),
        content: z.string().min(1),
        tags: z.array(z.string()).optional().default([]),
        lang: LangCodeSchema.optional(),
      },
    },
    async (args) => {
      const saved = await store.saveMemory({
        sessionId: args.session_id,
        title: args.title,
        content: args.content,
        tags: args.tags,
        lang: args.lang,
      });
      return { content: [{ type: "text", text: JSON.stringify(saved) }] };
    }
  );

  // 11. list_memories
  server.registerTool(
    "list_memories",
    {
      title: "List Saved Memories",
      description: "Lists persistent user memories optionally filtered by session UUID.",
      inputSchema: {
        session_id: z.string().optional(),
      },
    },
    async ({ session_id }) => {
      const items = await store.listMemories(session_id);
      return { content: [{ type: "text", text: JSON.stringify(items) }] };
    }
  );

  // 12. delete_memory
  server.registerTool(
    "delete_memory",
    {
      title: "Delete Saved Memory",
      description: "Deletes a saved user memory by memory_id.",
      inputSchema: {
        memory_id: z.string().min(1),
      },
    },
    async ({ memory_id }) => {
      const removed = await store.deleteMemory(memory_id);
      return {
        content: [{ type: "text", text: JSON.stringify({ memory_id, removed }) }],
      };
    }
  );

  // 13. purge_all_data
  server.registerTool(
    "purge_all_data",
    {
      title: "Purge All Stored Knowledge, Memories & Sessions",
      description:
        "Clears all ingested documents, saved memories, session turns, and custom glossaries across OpenViking, Hindsight, and Supermemory while preserving seeded defaults.",
      inputSchema: {},
    },
    async () => {
      const stats = await store.purgeAllData();
      return {
        content: [{ type: "text", text: JSON.stringify(stats) }],
      };
    }
  );

  // 14. get_memory_engine_status
  server.registerTool(
    "get_memory_engine_status",
    {
      title: "Get Active MIT Memory Engine Status",
      description:
        "Returns active free MIT memory engine (openviking, hindsight, or supermemory), embedded vs external local mode, and endpoints.",
      inputSchema: {},
    },
    async () => {
      const status = await store.getMemoryEngineStatus();
      return { content: [{ type: "text", text: JSON.stringify(status) }] };
    }
  );

  // 14b. reload_embeddings
  server.registerTool(
    "reload_embeddings",
    {
      title: "Reload Local Embedding Model",
      description:
        "Reloads local ONNX embedding model (BGE-M3) from models/hf-cache without restarting the server.",
      inputSchema: {},
    },
    async () => {
      const res = await store.reloadEmbeddings();
      return { content: [{ type: "text", text: JSON.stringify(res) }] };
    }
  );

  // 15. set_memory_engine
  server.registerTool(
    "set_memory_engine",
    {
      title: "Switch Active MIT Memory Engine",
      description:
        "Switches the active memory engine between OpenViking, Hindsight (MIT), and Supermemory (MIT / Cloud API) in embedded local or external mode.",
      inputSchema: {
        engine: MemoryEngineIdSchema,
        mode: MemoryEngineModeSchema.optional().default("embedded"),
        externalUrl: z.string().max(400).optional(),
        apiKey: z.string().max(400).optional(),
        namespace: z.string().max(120).optional(),
      },
    },
    async (args) => {
      const updated = await store.setMemoryEngineConfig(args);
      return { content: [{ type: "text", text: JSON.stringify(updated) }] };
    }
  );

  // 16. get_memory_engine_insights
  server.registerTool(
    "get_memory_engine_insights",
    {
      title: "Get Memory Engine Profile & Insights",
      description:
        "Returns Hindsight world/experience/opinion units + observations and Supermemory Static/Dynamic user profile & graph metrics.",
      inputSchema: {},
    },
    async () => {
      const insights = await store.getMemoryEngineInsights();
      return { content: [{ type: "text", text: JSON.stringify(insights) }] };
    }
  );

  // 17. test_memory_engine_connection
  server.registerTool(
    "test_memory_engine_connection",
    {
      title: "Test External Self-Hosted / Cloud Memory Engine",
      description:
        "Pings an external Hindsight or Supermemory HTTP/HTTPS endpoint with optional Bearer authentication.",
      inputSchema: {
        externalUrl: z.string().max(400).optional(),
        engine: MemoryEngineIdSchema.optional(),
        apiKey: z.string().max(400).optional(),
        namespace: z.string().max(120).optional(),
      },
    },
    async ({ externalUrl, engine, apiKey, namespace }) => {
      const res = await store.testMemoryEngineConnection(
        externalUrl,
        engine,
        apiKey,
        namespace
      );
      return { content: [{ type: "text", text: JSON.stringify(res) }] };
    }
  );

  // 17b. export_backup_bundle
  server.registerTool(
    "export_backup_bundle",
    {
      title: "Export Knowledge, Memories & Engine State",
      description:
        "Exports OpenViking LanceDB tables, Hindsight units, Supermemory profiles, and engine config as JSON.",
      inputSchema: {
        scope: z.enum(["system", "user"]).optional().default("system"),
        allowed_memory_ids: z.array(z.string()).optional(),
        allowed_session_ids: z.array(z.string()).optional(),
      },
    },
    async ({ scope, allowed_memory_ids, allowed_session_ids }) => {
      const data = await store.exportBackupData({
        scope,
        allowedMemoryIds: allowed_memory_ids,
        allowedSessionIds: allowed_session_ids,
      });
      return { content: [{ type: "text", text: JSON.stringify(data) }] };
    }
  );

  // 17c. import_backup_bundle
  server.registerTool(
    "import_backup_bundle",
    {
      title: "Import Knowledge, Memories & Engine State",
      description:
        "Restores OpenViking LanceDB tables, Hindsight units, Supermemory profiles, and engine config in replace or merge mode.",
      inputSchema: {
        mode: BackupRestoreModeSchema.optional().default("replace"),
        scope: z.enum(["system", "user"]).optional().default("system"),
        restore_settings: z.boolean().optional().default(true),
        restore_memory: z.boolean().optional().default(true),
        existing_owned_memory_ids: z.array(z.string()).optional(),
        existing_owned_session_ids: z.array(z.string()).optional(),
        documents: z.array(z.record(z.string(), z.unknown())).optional(),
        memories: z.array(z.record(z.string(), z.unknown())).optional(),
        custom_glossaries: z.array(z.record(z.string(), z.unknown())).optional(),
        mcp_session_turns: z.array(z.record(z.string(), z.unknown())).optional(),
        memory_engine_config: z.record(z.string(), z.unknown()).nullable().optional(),
        hindsight_units: z.array(z.record(z.string(), z.unknown())).optional(),
        hindsight_observations: z.array(z.record(z.string(), z.unknown())).optional(),
        supermemory_profiles: z.array(z.record(z.string(), z.unknown())).optional(),
        supermemory_edges: z.array(z.record(z.string(), z.unknown())).optional(),
      },
    },
    async (args) => {
      const res = await store.importBackupData({
        mode: args.mode,
        scope: args.scope,
        restoreSettings: args.restore_settings,
        restoreMemory: args.restore_memory,
        existingOwnedMemoryIds: args.existing_owned_memory_ids,
        existingOwnedSessionIds: args.existing_owned_session_ids,
        documents: args.documents as unknown as BackupDocumentChunkRecord[] | undefined,
        memories: args.memories as unknown as BackupMemoryItem[] | undefined,
        customGlossaries: args.custom_glossaries as unknown as GlossaryRecord[] | undefined,
        mcpSessionTurns: args.mcp_session_turns as unknown as SessionTurnRecord[] | undefined,
        memoryEngineConfig:
          args.memory_engine_config as unknown as BackupMemoryEngineSettingsSnapshot | null | undefined,
        hindsightUnits: args.hindsight_units as unknown as BackupHindsightUnitRecord[] | undefined,
        hindsightObservations:
          args.hindsight_observations as unknown as BackupHindsightObservationRecord[] | undefined,
        supermemoryProfiles:
          args.supermemory_profiles as unknown as BackupSupermemoryProfileRecord[] | undefined,
        supermemoryEdges: args.supermemory_edges as unknown as BackupSupermemoryEdgeRecord[] | undefined,
      });
      return { content: [{ type: "text", text: JSON.stringify(res) }] };
    }
  );

  const forwardCallControl = async (
    actionPath: "transfer" | "hangup" | "dtmf",
    payload: Record<string, unknown>
  ) => {
    const baseUrl = process.env.ORCHESTRATOR_INTERNAL_URL?.trim();
    if (!baseUrl) {
      return {
        ok: false,
        action: actionPath,
        detail: "ORCHESTRATOR_INTERNAL_URL is not configured for standalone MCP call control.",
      };
    }
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const internalToken = process.env.ORCHESTRATOR_INTERNAL_TOKEN?.trim();
      if (internalToken) headers["x-internal-token"] = internalToken;

      const res = await fetch(`${baseUrl.replace(/\/$/, "")}/api/internal/telephony/${actionPath}`, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });
      return await res.json();
    } catch (err) {
      return {
        ok: false,
        action: actionPath,
        detail: err instanceof Error ? err.message : String(err),
      };
    }
  };

  // 18. sip_transfer_extension
  server.registerTool(
    "sip_transfer_extension",
    {
      title: "Transfer SIP Call to PBX Extension",
      description:
        "Performs a blind/attended transfer of the active SIP caller to a human agent extension on the PBX.",
      inputSchema: {
        extension: z.string().min(1).max(64),
        reason: z.string().max(200).optional().default(""),
        call_id: z.string().max(128).optional(),
      },
    },
    async ({ extension, reason, call_id }) => {
      const res = await forwardCallControl("transfer", {
        extension,
        reason,
        callId: call_id,
      });
      return { content: [{ type: "text", text: JSON.stringify(res) }] };
    }
  );

  // 19. sip_hangup
  server.registerTool(
    "sip_hangup",
    {
      title: "Hang Up Active SIP Call",
      description: "Cleanly terminates the active SIP/telephony voice call.",
      inputSchema: {
        call_id: z.string().max(128).optional(),
      },
    },
    async ({ call_id }) => {
      const res = await forwardCallControl("hangup", { callId: call_id });
      return { content: [{ type: "text", text: JSON.stringify(res) }] };
    }
  );

  // 20. sip_send_dtmf
  server.registerTool(
    "sip_send_dtmf",
    {
      title: "Send SIP DTMF Digits",
      description: "Sends keypad DTMF tones (0-9, *, #, A-D) over the active SIP call.",
      inputSchema: {
        digits: z.string().min(1).max(32),
        call_id: z.string().max(128).optional(),
      },
    },
    async ({ digits, call_id }) => {
      const res = await forwardCallControl("dtmf", { digits, callId: call_id });
      return { content: [{ type: "text", text: JSON.stringify(res) }] };
    }
  );

  // Resources
  server.registerResource(
    "openviking-glossaries",
    new ResourceTemplate("viking://resources/glossaries/{domain}", {
      list: async () => ({
        resources: (["medical", "legal", "civic", "general"] as DomainMode[]).map(
          (domain) => ({
            uri: buildGlossaryUri(domain),
            name: `Glossary (${domain})`,
            mimeType: "application/json",
          })
        ),
      }),
    }),
    {
      title: "OpenViking Domain Glossaries",
      description: "Sinhala / Tamil / English domain terminology glossaries in OpenViking DB",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const domain = String(variables.domain ?? "general") as DomainMode;
      const items = await store.listGlossaries(domain);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(items, null, 2),
          },
        ],
      };
    }
  );

  server.registerResource(
    "openviking-session-turns",
    new ResourceTemplate("viking://sessions/{session_id}/turns", {
      list: undefined,
    }),
    {
      title: "OpenViking Session Turns",
      description: "Conversational turn memory isolated by session UUID",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const sessionId = String(variables.session_id ?? "");
      const turns = await store.getSessionTurns(sessionId);
      return {
        contents: [
          {
            uri: buildSessionTurnsUri(sessionId) || uri.href,
            mimeType: "application/json",
            text: JSON.stringify(turns, null, 2),
          },
        ],
      };
    }
  );

  server.registerResource(
    "openviking-knowledge",
    new ResourceTemplate("viking://resources/knowledge/{source_id}", {
      list: async () => {
        const docs = await store.listKnowledgeSources();
        return {
          resources: docs.map((d) => ({
            uri: d.uri,
            name: d.source_name,
            mimeType: "application/json",
          })),
        };
      },
    }),
    {
      title: "OpenViking Ingested Knowledge",
      description: "Indexed documents, spreadsheets, schemas, and databases",
      mimeType: "application/json",
    },
    async (uri, variables) => {
      const sourceId = String(variables.source_id ?? "");
      const chunks = await store.getKnowledgeDocument(sourceId);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(chunks, null, 2),
          },
        ],
      };
    }
  );

  server.registerResource(
    "openviking-memories",
    buildMemoryUri(),
    {
      title: "OpenViking Saved User Memories",
      description: "Persistent user-saved phrases, corrections, and preferences",
      mimeType: "application/json",
    },
    async (uri) => {
      const items = await store.listMemories();
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(items, null, 2),
          },
        ],
      };
    }
  );

  return server;
}
