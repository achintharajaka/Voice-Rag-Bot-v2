import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { MultilingualEmbeddingEngine } from "../embeddings.js";
import { OpenVikingStore } from "../openviking-store.js";
import { createOpenVikingMcpServer } from "../server.js";

const tempDirs: string[] = [];

async function makeTempStore(ttlHours = 24): Promise<OpenVikingStore> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "openviking-test-"));
  tempDirs.push(dir);
  const embeddings = new MultilingualEmbeddingEngine(
    "Xenova/bge-m3",
    dir,
    true,
    true // use fast deterministic vector fallback during unit tests
  );
  const store = new OpenVikingStore(dir, embeddings, ttlHours);
  await store.init();
  return store;
}

afterEach(async () => {
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe("OpenViking LanceDB Context Store & MCP Bridge", () => {
  it("retrieves Sri Lankan medical and Jaffna dialect glossary matches with high recall", async () => {
    const store = await makeTempStore();
    try {
      const testCases = [
        {
          text: "මට පපුවේ මහන්සිය තියෙනවා",
          domain: "medical" as const,
          dialect: "jaffna_ta" as const,
          expectedId: "med_jaffna_001",
          expectedTargetSub: "நெஞ்சு அடைப்பு",
        },
        {
          text: "මගේ අධි රුධිර පීඩනය වැඩියි",
          domain: "medical" as const,
          dialect: "standard" as const,
          expectedId: "med_std_002",
          expectedTargetSub: "உயர் இரத்த அழுத்தம்",
        },
        {
          text: "මට ග්‍රාම නිලධාරී සහතිකයක් ඕනෑ",
          domain: "civic" as const,
          dialect: "standard" as const,
          expectedId: "civ_std_002",
          expectedTargetSub: "கிராம அலுவலர்",
        },
        {
          text: "මහේස්ත්‍රාත් අධිකරණය හමුවේ දිවුරුම් ප්‍රකාශය ඉදිරිපත් කරන්න",
          domain: "legal" as const,
          dialect: "standard" as const,
          expectedId: "leg_std_001",
          expectedTargetSub: "நீதவான் நீதிமன்றம்",
        },
      ];

      let hits = 0;
      for (const tc of testCases) {
        const res = await store.retrieveContext({
          session_id: "sess-test-1",
          source_text: tc.text,
          src_lang: "sin_Sinh",
          tgt_lang: "tam_Taml",
          domain: tc.domain,
          dialect_hint: tc.dialect,
          top_k: 5,
        });
        const match = res.glossary_matches.find((m) => m.id === tc.expectedId);
        if (match && match.target_term.includes(tc.expectedTargetSub)) {
          hits++;
        }
      }
      expect(hits).toBe(testCases.length);
    } finally {
      await store.close();
    }
  });

  it("persists session turns, returns last 4 turns, and purges session memory", async () => {
    const store = await makeTempStore();
    try {
      for (let i = 1; i <= 6; i++) {
        await store.appendSessionTurn({
          session_id: "sess-privacy-1",
          turn_id: `turn-${i}`,
          src_lang: i % 2 === 1 ? "sin_Sinh" : "tam_Taml",
          tgt_lang: i % 2 === 1 ? "tam_Taml" : "sin_Sinh",
          raw_asr_text: `turn source ${i}`,
          refined_target_text: `turn target ${i}`,
          applied_glossary_ids: i === 1 ? ["med_std_002"] : [],
        });
      }

      const ctx = await store.retrieveContext({
        session_id: "sess-privacy-1",
        source_text: "පපුවේ මහන්සිය",
        src_lang: "sin_Sinh",
        tgt_lang: "tam_Taml",
        domain: "medical",
        dialect_hint: "standard",
        top_k: 5,
      });

      expect(ctx.recent_turns.map((t) => t.turn_index)).toEqual([3, 4, 5, 6]);
      const removed = await store.purgeSession("sess-privacy-1");
      expect(removed).toBe(6);

      const afterPurge = await store.getSessionTurns("sess-privacy-1");
      expect(afterPurge).toHaveLength(0);
    } finally {
      await store.close();
    }
  });

  it("exposes tools and resources over MCP JSON-RPC protocol", async () => {
    const store = await makeTempStore();
    const mcpServer = createOpenVikingMcpServer(store);
    const client = new Client({ name: "test-client", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([
      mcpServer.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      const tools = await client.listTools();
      const toolNames = tools.tools.map((t) => t.name);
      expect(toolNames).toContain("retrieve_translation_context");
      expect(toolNames).toContain("append_session_turn");

      const callRes = await client.callTool({
        name: "retrieve_translation_context",
        arguments: {
          session_id: "mcp-sess-1",
          source_text: "බෙහෙත් පෙති දෙන්න",
          src_lang: "sin_Sinh",
          tgt_lang: "tam_Taml",
          domain: "medical",
          dialect_hint: "jaffna_ta",
          top_k: 3,
        },
      });

      const contentList = callRes.content as { type: string; text: string }[];
      const firstContent = contentList[0]!;
      const parsed = JSON.parse(firstContent.text) as {
        glossary_matches: { id: string; target_term: string }[];
      };
      expect(parsed.glossary_matches.some((m) => m.target_term.includes("குளிசை"))).toBe(
        true
      );

      const resourceRes = await client.readResource({
        uri: "viking://resources/glossaries/legal",
      });
      const resourceText = (resourceRes.contents[0] as { text: string }).text;
      const legalItems = JSON.parse(resourceText) as { domain: string }[];
      expect(legalItems.length).toBeGreaterThan(5);
      expect(legalItems.every((i) => i.domain === "legal")).toBe(true);
    } finally {
      await client.close();
      await mcpServer.close();
      await store.close();
    }
  });
});
