import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import ExcelJS from "exceljs";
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
    true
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

describe("OpenViking LanceDB Context Store, Multi-Format Knowledge & Memory", () => {
  it("retrieves trilingual (Sinhala, Tamil, English) glossary matches", async () => {
    const store = await makeTempStore();
    try {
      const resSiToTa = await store.retrieveContext({
        session_id: "sess-1",
        source_text: "මට පපුවේ මහන්සිය තියෙනවා",
        src_lang: "sin_Sinh",
        tgt_lang: "tam_Taml",
        domain: "medical",
        dialect_hint: "jaffna_ta",
        top_k: 5,
      });
      expect(
        resSiToTa.glossary_matches.some((m) =>
          m.target_term.includes("நெஞ்சு அடைப்பு")
        )
      ).toBe(true);

      const resEnToSi = await store.retrieveContext({
        session_id: "sess-1",
        source_text: "Patient needs a birth certificate from divisional secretariat",
        src_lang: "eng_Latn",
        tgt_lang: "sin_Sinh",
        domain: "civic",
        dialect_hint: "standard",
        top_k: 5,
      });
      expect(
        resEnToSi.glossary_matches.some((m) =>
          m.target_term.includes("උප්පැන්න සහතිකය")
        )
      ).toBe(true);
    } finally {
      await store.close();
    }
  });

  it("ingests CSV, Excel, SQL schemas, and SQLite databases and retrieves matching context", async () => {
    const store = await makeTempStore();
    try {
      // 1. CSV with bilingual glossary columns
      const csvText = [
        "domain,dialect,sinhala_term,tamil_standard,english_alias,context_note",
        "medical,standard,වෛද්‍ය වාර්තාව,மருத்துவ அறிக்கை,medical report,Lab discharge report",
      ].join("\n");
      const csvOut = await store.ingestKnowledge({
        sourceName: "hospital_terms.csv",
        textContent: csvText,
      });
      expect(csvOut.summary.source_type).toBe("csv");
      expect(csvOut.glossariesAdded).toBe(1);

      // 2. Real Excel .xlsx workbook
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet("OPD");
      ws.addRow(["Ward", "Doctor", "Notes"]);
      ws.addRow(["Cardiology", "Dr. Perera", "ECG room is on the second floor"]);
      const xlsxBuf = Buffer.from(await wb.xlsx.writeBuffer());
      const xlsxOut = await store.ingestKnowledge({
        sourceName: "ward_directory.xlsx",
        bufferBase64: xlsxBuf.toString("base64"),
      });
      expect(xlsxOut.summary.source_type).toBe("excel");
      expect(xlsxOut.summary.chunk_count).toBeGreaterThanOrEqual(1);

      // 3. Real SQLite database
      const tmpDb = path.join(os.tmpdir(), `test-ingest-${Date.now()}.sqlite`);
      const sqlite = new DatabaseSync(tmpDb);
      sqlite.exec("CREATE TABLE clinics (id INTEGER PRIMARY KEY, name TEXT, schedule TEXT);");
      sqlite.exec(
        "INSERT INTO clinics (name, schedule) VALUES ('Jaffna Teaching Hospital Dengue Clinic', 'Monday 8am');"
      );
      sqlite.close();
      const sqliteBytes = await fs.readFile(tmpDb);
      await fs.rm(tmpDb, { force: true });

      const dbOut = await store.ingestKnowledge({
        sourceName: "clinics.sqlite",
        bufferBase64: sqliteBytes.toString("base64"),
      });
      expect(dbOut.summary.source_type).toBe("sqlite");

      const ctx = await store.retrieveContext({
        session_id: "sess-ingest",
        source_text: "Where is the Cardiology ECG room or Dengue Clinic schedule?",
        src_lang: "eng_Latn",
        tgt_lang: "sin_Sinh",
        domain: "medical",
        dialect_hint: "standard",
        top_k: 5,
      });
      expect(ctx.knowledge_matches.length).toBeGreaterThanOrEqual(1);

      const sources = await store.listKnowledgeSources();
      expect(sources).toHaveLength(3);

      const deleted = await store.deleteKnowledgeSource(xlsxOut.summary.source_id);
      expect(deleted).toBeGreaterThanOrEqual(1);
    } finally {
      await store.close();
    }
  });

  it("saves, recalls, and deletes persistent user memories and purges session turns", async () => {
    const store = await makeTempStore();
    try {
      const saved = await store.saveMemory({
        sessionId: "sess-mem-1",
        title: "Patient allergy preference",
        content: "Patient is allergic to penicillin; always translate penicillin clearly.",
        tags: ["allergy", "medical"],
        lang: "eng_Latn",
      });
      expect(saved.memory_id).toMatch(/^mem_/);

      const ctx = await store.retrieveContext({
        session_id: "sess-mem-1",
        source_text: "Does the patient have a penicillin allergy?",
        src_lang: "eng_Latn",
        tgt_lang: "tam_Taml",
        domain: "medical",
        dialect_hint: "standard",
        top_k: 5,
      });
      expect(ctx.memory_matches.some((m) => m.memory_id === saved.memory_id)).toBe(true);

      await store.deleteMemory(saved.memory_id);
      expect(await store.listMemories()).toHaveLength(0);
    } finally {
      await store.close();
    }
  });

  it("exposes knowledge and memory tools over MCP JSON-RPC protocol", async () => {
    const store = await makeTempStore();
    const mcpServer = createOpenVikingMcpServer(store);
    const client = new Client({ name: "test-client", version: "2.1.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([
      mcpServer.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      const tools = await client.listTools();
      const names = tools.tools.map((t) => t.name);
      expect(names).toContain("ingest_knowledge");
      expect(names).toContain("save_memory");
      expect(names).toContain("get_session_turns");
      expect(names).toContain("sip_transfer_extension");
      expect(names).toContain("sip_hangup");
      expect(names).toContain("sip_send_dtmf");

      const ingestRes = await client.callTool({
        name: "ingest_knowledge",
        arguments: {
          source_name: "local_schema.sql",
          text_content:
            "CREATE TABLE patient_records (nic TEXT PRIMARY KEY, blood_group TEXT, ward_no INT);",
        },
      });
      const contentArr = ingestRes.content as { type: string; text: string }[];
      const parsed = JSON.parse(contentArr[0]!.text) as {
        summary: { source_type: string };
      };
      expect(parsed.summary.source_type).toBe("schema");

      await store.saveMemory({
        sessionId: "sess-purge",
        title: "Temp note",
        content: "Delete me on purge all",
      });
      await store.upsertGlossaryEntry({
        id: "custom_temp_1",
        domain: "general",
        dialect: "standard",
        sinhala_term: "පරීක්ෂණ",
        tamil_standard: "சோதனை",
        tamil_dialect: "",
        english_alias: "temp check",
        context_note: "",
      });

      const purged = await store.purgeAllData();
      expect(purged.removedDocuments).toBeGreaterThanOrEqual(1);
      expect(purged.removedMemories).toBeGreaterThanOrEqual(1);
      expect(purged.removedCustomGlossaries).toBe(1);
      expect(await store.listKnowledgeSources()).toHaveLength(0);
      expect(await store.listMemories()).toHaveLength(0);
      // Seeded glossaries remain intact
      const remainingGlossaries = await store.listGlossaries();
      expect(remainingGlossaries.length).toBeGreaterThan(0);
      expect(remainingGlossaries.some((g) => g.id === "custom_temp_1")).toBe(false);
    } finally {
      await client.close();
      await mcpServer.close();
      await store.close();
    }
  });

  it("blocks disguised executable uploads and invalid SQL-injection identifiers", async () => {
    const store = await makeTempStore();
    try {
      const fakeExeBuffer = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]); // MZ header
      await expect(
        store.ingestKnowledge({
          sourceName: "payload.pdf",
          bufferBase64: fakeExeBuffer.toString("base64"),
        })
      ).rejects.toThrow(/Executable binary/i);

      await expect(store.deleteKnowledgeSource("doc_1' OR '1'='1")).rejects.toThrow(
        /Invalid identifier/i
      );
      await expect(store.deleteMemory("mem_1; DROP TABLE memories")).rejects.toThrow(
        /Invalid identifier/i
      );
    } finally {
      await store.close();
    }
  });

  it("switches between OpenViking, Hindsight (MIT TEMPR), and Supermemory (MIT Graph) with profiles and superseding", async () => {
    const store = await makeTempStore();
    const mcpServer = createOpenVikingMcpServer(store);
    const client = new Client({ name: "mem-engine-test", version: "2.1.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([
      mcpServer.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      await store.saveMemory({
        sessionId: "sess-eng",
        title: "Patient allergy info",
        content: "My name is Kamal and I am allergic to penicillin at Colombo OPD.",
        tags: ["allergy", "medical"],
        lang: "eng_Latn",
      });

      // Switch to Hindsight MIT engine via MCP tool
      await client.callTool({
        name: "set_memory_engine",
        arguments: { engine: "hindsight", mode: "embedded" },
      });

      const hsCtx = await store.retrieveContext({
        session_id: "sess-eng",
        source_text: "Is Kamal allergic to penicillin?",
        src_lang: "eng_Latn",
        tgt_lang: "eng_Latn",
        domain: "medical",
        dialect_hint: "standard",
        top_k: 5,
        interaction_mode: "conversation",
      });
      expect(hsCtx.engine_used).toBe("hindsight");
      expect((hsCtx.reflective_insights ?? []).length).toBeGreaterThanOrEqual(1);

      // Update allergy -> Supermemory contradiction superseding check
      await store.saveMemory({
        sessionId: "sess-eng",
        title: "Updated allergy check",
        content: "Allergic to sulfa drugs instead of penicillin.",
        tags: ["allergy", "medical"],
        lang: "eng_Latn",
      });

      await client.callTool({
        name: "set_memory_engine",
        arguments: { engine: "supermemory", mode: "embedded" },
      });

      const smCtx = await store.retrieveContext({
        session_id: "sess-eng",
        source_text: "What allergy does Kamal have?",
        src_lang: "eng_Latn",
        tgt_lang: "sin_Sinh",
        domain: "medical",
        dialect_hint: "standard",
        top_k: 5,
        interaction_mode: "conversation",
      });
      expect(smCtx.engine_used).toBe("supermemory");
      expect(smCtx.profile_summary).toContain("user_name: Kamal");

      const insightsRes = await client.callTool({
        name: "get_memory_engine_insights",
        arguments: {},
      });
      const insightsText = (insightsRes.content as { text: string }[])[0]!.text;
      const parsedInsights = JSON.parse(insightsText);
      expect(parsedInsights.activeEngine).toBe("supermemory");
      expect(parsedInsights.supermemoryProfile.supersededCount).toBeGreaterThanOrEqual(1);
    } finally {
      await client.close();
      await mcpServer.close();
      await store.close();
    }
  });
});
