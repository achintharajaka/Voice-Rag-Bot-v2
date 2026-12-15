import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  DialectHintSchema,
  DomainModeSchema,
  LangCodeSchema,
  buildGlossaryUri,
  buildSessionTurnsUri,
  type DomainMode,
} from "@voice-rag/shared";
import { z } from "zod";
import type { OpenVikingStore } from "./openviking-store.js";

export function createOpenVikingMcpServer(store: OpenVikingStore): McpServer {
  const server = new McpServer({
    name: "openviking-voice-rag-mcp",
    version: "2.0.0",
  });

  // 1. retrieve_translation_context (SRS FR-4.2, FR-4.3)
  server.registerTool(
    "retrieve_translation_context",
    {
      title: "Retrieve OpenViking Translation Context",
      description:
        "Retrieves domain glossaries, Sri Lankan regional dialect mappings, and recent conversational session turns from OpenViking Context DB.",
      inputSchema: {
        session_id: z.string().min(1),
        source_text: z.string().min(1),
        src_lang: LangCodeSchema,
        tgt_lang: LangCodeSchema,
        domain: DomainModeSchema.default("medical"),
        dialect_hint: DialectHintSchema.default("standard"),
        top_k: z.number().int().min(1).max(20).optional().default(5),
      },
    },
    async (args) => {
      const result = await store.retrieveContext(args);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(result),
          },
        ],
      };
    }
  );

  // 2. append_session_turn (SRS FR-4.4)
  server.registerTool(
    "append_session_turn",
    {
      title: "Append Conversation Turn",
      description:
        "Persists a completed translation turn into viking://sessions/{session_id}/turns for multi-turn coreference resolution.",
      inputSchema: {
        session_id: z.string().min(1),
        turn_id: z.string().min(1),
        src_lang: LangCodeSchema,
        tgt_lang: LangCodeSchema,
        raw_asr_text: z.string().min(1),
        refined_target_text: z.string().min(1),
        applied_glossary_ids: z.array(z.string()).default([]),
        timestamp: z.number().optional(),
      },
    },
    async (args) => {
      const saved = await store.appendSessionTurn(args);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(saved),
          },
        ],
      };
    }
  );

  // 3. upsert_glossary_entry (Session Operator curation)
  server.registerTool(
    "upsert_glossary_entry",
    {
      title: "Upsert Glossary Entry",
      description:
        "Adds or updates a Sinhala <-> Tamil glossary mapping inside OpenViking Context DB.",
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
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(saved),
          },
        ],
      };
    }
  );

  // 4. purge_session (SRS NFR-5 privacy purge)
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
        content: [
          {
            type: "text",
            text: JSON.stringify({ session_id, removed }),
          },
        ],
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
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(items),
          },
        ],
      };
    }
  );

  // Exposed Resource 1: viking://resources/glossaries/{domain}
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
      description: "Sinhala <-> Tamil domain terminology glossaries in OpenViking DB",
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

  // Exposed Resource 2: viking://sessions/{session_id}/turns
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

  return server;
}
