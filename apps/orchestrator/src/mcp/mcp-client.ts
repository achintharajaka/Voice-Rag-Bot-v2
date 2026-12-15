import fs from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type {
  AppendSessionTurnInput,
  DialectHint,
  DomainMode,
  GlossaryRecord,
  RetrieveContextInput,
  RetrieveContextResult,
} from "@voice-rag/shared";

export interface McpContextOutcome {
  context: RetrieveContextResult;
  mcpMs: number;
  timedOut: boolean;
}

const EMPTY_CONTEXT: RetrieveContextResult = {
  glossary_matches: [],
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
    private readonly httpUrl?: string
  ) {}

  async connect(): Promise<void> {
    if (this.isConnected && this.client) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      const client = new Client({
        name: "voice-orchestrator-mcp-client",
        version: "2.0.0",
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

  /**
   * Executes retrieve_translation_context with an explicit watchdog circuit breaker
   * (200ms default per SRS FR-5.4 & SAD Section 6).
   */
  async retrieveContextWithWatchdog(
    input: RetrieveContextInput,
    timeoutMs = 200
  ): Promise<McpContextOutcome> {
    const start = performance.now();
    if (!this.client || !this.isConnected) {
      return { context: EMPTY_CONTEXT, mcpMs: 0, timedOut: true };
    }

    let timer: NodeJS.Timeout | undefined;
    try {
      const callPromise = this.client
        .callTool({
          name: "retrieve_translation_context",
          arguments: { ...input },
        })
        .then((res) => {
          const items = res.content as { type: string; text?: string }[];
          const text = items[0]?.text;
          if (!text) return EMPTY_CONTEXT;
          return JSON.parse(text) as RetrieveContextResult;
        });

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

  async listGlossaries(
    domain?: DomainMode,
    dialect?: DialectHint
  ): Promise<GlossaryRecord[]> {
    if (!this.client || !this.isConnected) return [];
    const res = await this.client.callTool({
      name: "list_glossaries",
      arguments: { domain, dialect },
    });
    const items = res.content as { type: string; text?: string }[];
    return items[0]?.text ? (JSON.parse(items[0].text) as GlossaryRecord[]) : [];
  }

  async upsertGlossaryEntry(
    entry: Omit<GlossaryRecord, "uri" | "vector">
  ): Promise<GlossaryRecord | null> {
    if (!this.client || !this.isConnected) return null;
    const res = await this.client.callTool({
      name: "upsert_glossary_entry",
      arguments: { ...entry },
    });
    const items = res.content as { type: string; text?: string }[];
    return items[0]?.text ? (JSON.parse(items[0].text) as GlossaryRecord) : null;
  }

  async purgeSession(sessionId: string): Promise<number> {
    if (!this.client || !this.isConnected) return 0;
    const res = await this.client.callTool({
      name: "purge_session",
      arguments: { session_id: sessionId },
    });
    const items = res.content as { type: string; text?: string }[];
    if (!items[0]?.text) return 0;
    const parsed = JSON.parse(items[0].text) as { removed: number };
    return parsed.removed;
  }

  async close(): Promise<void> {
    await this.client?.close();
    this.isConnected = false;
  }
}
