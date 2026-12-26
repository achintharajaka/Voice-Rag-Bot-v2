import fs from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type {
  AppendSessionTurnInput,
  BackupDocumentChunkRecord,
  BackupHindsightObservationRecord,
  BackupHindsightUnitRecord,
  BackupMemoryEngineSettingsSnapshot,
  BackupMemoryItem,
  BackupRestoreMode,
  BackupSupermemoryEdgeRecord,
  BackupSupermemoryProfileRecord,
  DialectHint,
  DomainMode,
  GlossaryRecord,
  KnowledgeDocumentSummary,
  KnowledgeSourceType,
  LangCode,
  MemoryEngineId,
  MemoryEngineInsights,
  MemoryEngineMode,
  MemoryEngineRuntimeConfig,
  MemoryRecord,
  RetrieveContextInput,
  RetrieveContextResult,
  SessionTurnRecord,
  SessionTurnSummary,
} from "@voice-rag/shared";

export interface McpContextOutcome {
  context: RetrieveContextResult;
  mcpMs: number;
  timedOut: boolean;
}

const EMPTY_CONTEXT: RetrieveContextResult = {
  glossary_matches: [],
  knowledge_matches: [],
  memory_matches: [],
  recent_turns: [],
  semantic_turns: [],
  retrieval_ms: 0,
  uris_queried: [],
};

export class OpenVikingMcpClient {
  private client: Client | null = null;
  private initPromise: Promise<void> | null = null;
  public isConnected = false;

  constructor(
    private readonly serverEntryPath: string,
    private readonly httpUrl?: string,
    private readonly orchestratorBridge?: {
      internalUrl: string;
      internalToken: string;
    }
  ) {}

  async connect(): Promise<void> {
    if (this.isConnected && this.client) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const client = new Client({
        name: "voice-orchestrator-mcp-client",
        version: "2.1.0",
      });

      if (this.httpUrl) {
        const transport = new StreamableHTTPClientTransport(new URL(this.httpUrl));
        await client.connect(transport);
      } else {
        const resolvedEntry = path.resolve(this.serverEntryPath);
        if (!fs.existsSync(resolvedEntry)) {
          throw new Error(`MCP server entry not found at ${resolvedEntry}`);
        }
        const transport = new StdioClientTransport({
          command: process.execPath,
          args: [resolvedEntry],
          env: {
            ...process.env,
            MCP_TRANSPORT: "stdio",
            ...(this.orchestratorBridge
              ? {
                  ORCHESTRATOR_INTERNAL_URL: this.orchestratorBridge.internalUrl,
                  ORCHESTRATOR_INTERNAL_TOKEN: this.orchestratorBridge.internalToken,
                }
              : {}),
          },
        });
        await client.connect(transport);
      }

      this.client = client;
      this.isConnected = true;
      console.log(
        `[MCP Client] Connected via ${this.httpUrl ? `HTTP (${this.httpUrl})` : "stdio"}`
      );
    })();

    try {
      await this.initPromise;
    } catch (err) {
      this.initPromise = null;
      throw err;
    }
  }

  private async callJsonTool<T>(
    name: string,
    args: Record<string, unknown>,
    fallback: T,
    timeoutMs?: number
  ): Promise<T> {
    if (!this.client || !this.isConnected) return fallback;
    const res = await this.client.callTool(
      { name, arguments: args },
      undefined,
      timeoutMs ? { timeout: timeoutMs } : undefined
    );
    const items = res.content as { type: string; text?: string }[];
    const text = items[0]?.text;
    if ((res as { isError?: boolean }).isError) {
      throw new Error(text || `MCP tool ${name} failed.`);
    }
    if (!text) return fallback;
    return JSON.parse(text) as T;
  }

  async retrieveContextWithWatchdog(
    input: RetrieveContextInput,
    timeoutMs = 800
  ): Promise<McpContextOutcome> {
    const start = performance.now();
    if (!this.client || !this.isConnected) {
      return { context: EMPTY_CONTEXT, mcpMs: 0, timedOut: true };
    }

    let timer: NodeJS.Timeout | undefined;
    try {
      const callPromise = this.callJsonTool<RetrieveContextResult>(
        "retrieve_translation_context",
        { ...input },
        EMPTY_CONTEXT
      );

      const timeoutPromise = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      });

      const result = await Promise.race([callPromise, timeoutPromise]);
      const elapsed = Math.round(performance.now() - start);
      if (result === null) {
        return { context: EMPTY_CONTEXT, mcpMs: elapsed, timedOut: true };
      }
      return { context: result, mcpMs: elapsed, timedOut: false };
    } catch (err) {
      console.warn("[MCP Client] retrieveContext failed:", err);
      return {
        context: EMPTY_CONTEXT,
        mcpMs: Math.round(performance.now() - start),
        timedOut: true,
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async appendSessionTurn(input: AppendSessionTurnInput): Promise<void> {
    if (!this.client || !this.isConnected) return;
    try {
      await this.client.callTool({
        name: "append_session_turn",
        arguments: { ...input },
      });
    } catch (err) {
      console.warn("[MCP Client] append_session_turn failed:", err);
    }
  }

  async getSessionTurns(sessionId: string): Promise<SessionTurnSummary[]> {
    return this.callJsonTool<SessionTurnSummary[]>(
      "get_session_turns",
      { session_id: sessionId },
      []
    );
  }

  async listGlossaries(
    domain?: DomainMode,
    dialect?: DialectHint
  ): Promise<GlossaryRecord[]> {
    return this.callJsonTool<GlossaryRecord[]>(
      "list_glossaries",
      { domain, dialect },
      []
    );
  }

  async upsertGlossaryEntry(
    entry: Omit<GlossaryRecord, "uri" | "vector">
  ): Promise<GlossaryRecord | null> {
    return this.callJsonTool<GlossaryRecord | null>(
      "upsert_glossary_entry",
      { ...entry },
      null
    );
  }

  async ingestKnowledge(params: {
    sourceName: string;
    sourceType?: KnowledgeSourceType;
    textContent?: string;
    bufferBase64?: string;
  }): Promise<{ summary: KnowledgeDocumentSummary; glossariesAdded: number } | null> {
    return this.callJsonTool(
      "ingest_knowledge",
      {
        source_name: params.sourceName,
        source_type: params.sourceType,
        text_content: params.textContent,
        buffer_base64: params.bufferBase64,
      },
      null,
      600_000
    );
  }

  async listKnowledgeSources(): Promise<KnowledgeDocumentSummary[]> {
    return this.callJsonTool<KnowledgeDocumentSummary[]>(
      "list_knowledge_sources",
      {},
      []
    );
  }

  async deleteKnowledgeSource(sourceId: string): Promise<number> {
    const out = await this.callJsonTool<{ removed: number }>(
      "delete_knowledge_source",
      { source_id: sourceId },
      { removed: 0 }
    );
    return out.removed;
  }

  async saveMemory(params: {
    sessionId: string;
    title: string;
    content: string;
    tags?: string[];
    lang?: LangCode;
  }): Promise<MemoryRecord | null> {
    return this.callJsonTool<MemoryRecord | null>(
      "save_memory",
      {
        session_id: params.sessionId,
        title: params.title,
        content: params.content,
        tags: params.tags ?? [],
        lang: params.lang,
      },
      null
    );
  }

  async listMemories(sessionId?: string): Promise<MemoryRecord[]> {
    return this.callJsonTool<MemoryRecord[]>(
      "list_memories",
      { session_id: sessionId },
      []
    );
  }

  async deleteMemory(memoryId: string): Promise<number> {
    const out = await this.callJsonTool<{ removed: number }>(
      "delete_memory",
      { memory_id: memoryId },
      { removed: 0 }
    );
    return out.removed;
  }

  async purgeSession(sessionId: string): Promise<number> {
    const out = await this.callJsonTool<{ removed: number }>(
      "purge_session",
      { session_id: sessionId },
      { removed: 0 }
    );
    return out.removed;
  }

  async purgeAllData(): Promise<{
    removedTurns: number;
    removedDocuments: number;
    removedMemories: number;
    removedCustomGlossaries: number;
  }> {
    return this.callJsonTool(
      "purge_all_data",
      {},
      {
        removedTurns: 0,
        removedDocuments: 0,
        removedMemories: 0,
        removedCustomGlossaries: 0,
      }
    );
  }

  async getMemoryEngineStatus(): Promise<{
    engine: MemoryEngineId;
    mode: MemoryEngineMode;
    externalUrl?: string;
    externalUrls?: Record<MemoryEngineId, string>;
    externalConnected: boolean;
    hasApiKey?: boolean;
    namespace?: string;
    embeddingsMode?: "bge_m3" | "hashed_fallback";
  }> {
    return this.callJsonTool(
      "get_memory_engine_status",
      {},
      {
        engine: "openviking",
        mode: "embedded",
        externalConnected: true,
        hasApiKey: false,
        namespace: "default",
        embeddingsMode: "hashed_fallback",
      }
    );
  }

  async reloadEmbeddings(): Promise<{ embeddingsMode: "bge_m3" | "hashed_fallback" }> {
    return this.callJsonTool(
      "reload_embeddings",
      {},
      { embeddingsMode: "hashed_fallback" }
    );
  }

  async setMemoryEngine(config: Partial<MemoryEngineRuntimeConfig>): Promise<{
    engine: MemoryEngineId;
    mode: MemoryEngineMode;
    externalUrl?: string;
    externalUrls?: Record<MemoryEngineId, string>;
    externalConnected: boolean;
    hasApiKey?: boolean;
    namespace?: string;
  }> {
    return this.callJsonTool(
      "set_memory_engine",
      { ...config },
      {
        engine: config.engine ?? "openviking",
        mode: config.mode ?? "embedded",
        externalConnected: true,
        hasApiKey: Boolean(config.apiKey),
        namespace: config.namespace ?? "default",
      }
    );
  }

  async getMemoryEngineInsights(): Promise<MemoryEngineInsights> {
    return this.callJsonTool(
      "get_memory_engine_insights",
      {},
      {
        activeEngine: "openviking",
        mode: "embedded",
        externalUrl: "http://127.0.0.1:3333",
        externalConnected: true,
        hindsightUnits: [],
        hindsightObservations: [],
        supermemoryProfile: null,
      }
    );
  }

  async testMemoryEngineConnection(
    externalUrl?: string,
    engine?: MemoryEngineId,
    apiKey?: string,
    namespace?: string
  ): Promise<{ ok: boolean; url: string; latencyMs: number; detail: string }> {
    return this.callJsonTool(
      "test_memory_engine_connection",
      { externalUrl, engine, apiKey, namespace },
      {
        ok: false,
        url: externalUrl ?? "",
        latencyMs: 0,
        detail: "MCP server offline",
      }
    );
  }

  async exportBackupData(params?: {
    scope?: "system" | "user";
    allowedMemoryIds?: string[];
    allowedSessionIds?: string[];
  }): Promise<{
    documents: BackupDocumentChunkRecord[];
    memories: BackupMemoryItem[];
    customGlossaries: GlossaryRecord[];
    mcpSessionTurns: SessionTurnRecord[];
    memoryEngineConfig: BackupMemoryEngineSettingsSnapshot | null;
    hindsightUnits: BackupHindsightUnitRecord[];
    hindsightObservations: BackupHindsightObservationRecord[];
    supermemoryProfiles: BackupSupermemoryProfileRecord[];
    supermemoryEdges: BackupSupermemoryEdgeRecord[];
  }> {
    return this.callJsonTool(
      "export_backup_bundle",
      {
        scope: params?.scope ?? "system",
        allowed_memory_ids: params?.allowedMemoryIds,
        allowed_session_ids: params?.allowedSessionIds,
      },
      {
        documents: [],
        memories: [],
        customGlossaries: [],
        mcpSessionTurns: [],
        memoryEngineConfig: null,
        hindsightUnits: [],
        hindsightObservations: [],
        supermemoryProfiles: [],
        supermemoryEdges: [],
      },
      600_000
    );
  }

  async importBackupData(params: {
    mode: BackupRestoreMode;
    scope: "system" | "user";
    restoreSettings: boolean;
    restoreMemory: boolean;
    existingOwnedMemoryIds?: string[];
    existingOwnedSessionIds?: string[];
    documents?: BackupDocumentChunkRecord[];
    memories?: BackupMemoryItem[];
    customGlossaries?: GlossaryRecord[];
    mcpSessionTurns?: SessionTurnRecord[];
    memoryEngineConfig?: BackupMemoryEngineSettingsSnapshot | null;
    hindsightUnits?: BackupHindsightUnitRecord[];
    hindsightObservations?: BackupHindsightObservationRecord[];
    supermemoryProfiles?: BackupSupermemoryProfileRecord[];
    supermemoryEdges?: BackupSupermemoryEdgeRecord[];
  }): Promise<{
    documentsRestored: number;
    documentChunksRestored: number;
    memoriesRestored: number;
    glossariesRestored: number;
    mcpTurnsRestored: number;
    hindsightUnitsRestored: number;
    supermemoryFactsRestored: number;
  }> {
    return this.callJsonTool(
      "import_backup_bundle",
      {
        mode: params.mode,
        scope: params.scope,
        restore_settings: params.restoreSettings,
        restore_memory: params.restoreMemory,
        existing_owned_memory_ids: params.existingOwnedMemoryIds,
        existing_owned_session_ids: params.existingOwnedSessionIds,
        documents: params.documents,
        memories: params.memories,
        custom_glossaries: params.customGlossaries,
        mcp_session_turns: params.mcpSessionTurns,
        memory_engine_config: params.memoryEngineConfig,
        hindsight_units: params.hindsightUnits,
        hindsight_observations: params.hindsightObservations,
        supermemory_profiles: params.supermemoryProfiles,
        supermemory_edges: params.supermemoryEdges,
      },
      {
        documentsRestored: 0,
        documentChunksRestored: 0,
        memoriesRestored: 0,
        glossariesRestored: 0,
        mcpTurnsRestored: 0,
        hindsightUnitsRestored: 0,
        supermemoryFactsRestored: 0,
      },
      600_000
    );
  }

  async close(): Promise<void> {
    await this.client?.close();
    this.isConnected = false;
  }
}
