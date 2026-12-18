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

  it("connects to external Supermemory Cloud API v5 using Bearer API key and namespace", async () => {
    const store = await makeTempStore();
    const mcpServer = createOpenVikingMcpServer(store);
    const client = new Client({ name: "supermemory-api-test", version: "2.1.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    const originalFetch = globalThis.fetch;
    const seenRequests: { url: string; auth: string | null; body: unknown }[] = [];

    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const hdrs = new Headers(init?.headers);
      const auth = hdrs.get("authorization");
      const rawBody = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      seenRequests.push({ url, auth, body: rawBody });

      if (auth !== "Bearer sm_valid_test_12345") {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url.endsWith("/ns/clinic_ops/profile")) {
        return new Response(
          JSON.stringify({
            profile: {
              static: [{ id: "f1", memory: "Prefers Sinhala replies" }],
              dynamic: [{ id: "d1", memory: "Follow-up cardiology consult" }],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (url.endsWith("/ns/clinic_ops/search")) {
        return new Response(
          JSON.stringify({
            results: [{ memory: "Ward 4 discharge instructions updated" }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (url.endsWith("/ns/clinic_ops/document")) {
        return new Response(JSON.stringify({ id: "doc1" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      return new Response("Not found", { status: 404 });
    }) as typeof fetch;

    await Promise.all([
      mcpServer.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      // 1. Missing API key on api.supermemory.ai must fail cleanly
      const missingRes = await client.callTool({
        name: "test_memory_engine_connection",
        arguments: {
          engine: "supermemory",
          externalUrl: "https://api.supermemory.ai",
          namespace: "clinic_ops",
        },
      });
      const missingParsed = JSON.parse(
        (missingRes.content as { text: string }[])[0]!.text
      );
      expect(missingParsed.ok).toBe(false);
      expect(missingParsed.detail).toContain("API key required");

      // 2. Invalid API key gets 401 failure instead of false positive
      const badRes = await client.callTool({
        name: "test_memory_engine_connection",
        arguments: {
          engine: "supermemory",
          externalUrl: "https://api.supermemory.ai",
          apiKey: "sm_wrong_key",
          namespace: "clinic_ops",
        },
      });
      const badParsed = JSON.parse((badRes.content as { text: string }[])[0]!.text);
      expect(badParsed.ok).toBe(false);
      expect(badParsed.detail).toContain("401");

      // 3. Valid API key activates external Supermemory Cloud mode and never exposes raw key
      const setRes = await client.callTool({
        name: "set_memory_engine",
        arguments: {
          engine: "supermemory",
          mode: "external_local",
          externalUrl: "https://api.supermemory.ai",
          apiKey: "sm_valid_test_12345",
          namespace: "clinic_ops",
        },
      });
      const setText = (setRes.content as { text: string }[])[0]!.text;
      expect(setText).not.toContain("sm_valid_test_12345");
      const setParsed = JSON.parse(setText);
      expect(setParsed.engine).toBe("supermemory");
      expect(setParsed.mode).toBe("external_local");
      expect(setParsed.externalConnected).toBe(true);
      expect(setParsed.hasApiKey).toBe(true);
      expect(setParsed.namespace).toBe("clinic_ops");

      // 4. Saving memory forwards POST /ns/clinic_ops/document with Bearer auth
      await store.saveMemory({
        sessionId: "sess-sm-cloud",
        title: "Clinic policy",
        content: "Cardiology clinic opens at 8 AM.",
        tags: ["clinic"],
        lang: "eng_Latn",
      });
      await new Promise((r) => setTimeout(r, 30));

      const docReq = seenRequests.find((r) =>
        r.url.endsWith("/ns/clinic_ops/document")
      );
      expect(docReq).toBeDefined();
      expect(docReq?.auth).toBe("Bearer sm_valid_test_12345");

      // 5. Recall queries v5 profile & hybrid search and parses results
      const ctx = await store.retrieveContext({
        session_id: "sess-sm-cloud",
        source_text: "What are the discharge instructions?",
        src_lang: "eng_Latn",
        tgt_lang: "eng_Latn",
        domain: "medical",
        dialect_hint: "standard",
        top_k: 5,
        interaction_mode: "conversation",
      });
      expect(ctx.engine_used).toBe("supermemory");
      expect(ctx.external_connected).toBe(true);
      expect(ctx.profile_summary).toContain("Remote Static: Prefers Sinhala replies");
      expect(ctx.reflective_insights).toContain(
        "[supermemory-remote] Ward 4 discharge instructions updated"
      );
      expect(ctx.uris_queried).toContain("supermemory://ns/clinic_ops/profile");

      const searchReq = seenRequests.find((r) =>
        r.url.endsWith("/ns/clinic_ops/search")
      );
      expect(searchReq?.auth).toBe("Bearer sm_valid_test_12345");
      expect((searchReq?.body as { query?: string; searchMode?: string })?.query).toBe(
        "What are the discharge instructions?"
      );
      expect((searchReq?.body as { searchMode?: string })?.searchMode).toBe("hybrid");
    } finally {
      globalThis.fetch = originalFetch;
      await client.close();
      await mcpServer.close();
      await store.close();
    }
  });

  it("rejects empty or scanned-image PDFs clearly instead of silently returning zero chunks", async () => {
    const store = await makeTempStore();
    try {
      const header = "%PDF-1.4\n";
      const objs = [
        "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>\nendobj\n",
      ];
      let offset = header.length;
      const offsets: number[] = [];
      for (const obj of objs) {
        offsets.push(offset);
        offset += obj.length;
      }
      const xrefStart = offset;
      const xrefLines = [
        "xref\n0 4\n",
        "0000000000 65535 f \n",
        ...offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`),
        "trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n",
        `${xrefStart}\n%%EOF\n`,
      ];
      const blankPdf = Buffer.from(header + objs.join("") + xrefLines.join(""), "utf8");

      await expect(
        store.ingestKnowledge({
          sourceName: "scanned-empty.pdf",
          bufferBase64: blankPdf.toString("base64"),
        })
      ).rejects.toThrow(/No selectable text/i);
    } finally {
      await store.close();
    }
  });

  it("exports full LanceDB + Hindsight + Supermemory state and restores in replace & merge modes via MCP tools", async () => {
    const store = await makeTempStore();
    const mcpServer = createOpenVikingMcpServer(store);
    const client = new Client({ name: "backup-test-client", version: "2.1.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([
      mcpServer.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      await store.ingestKnowledge({
        sourceName: "ward-protocol.txt",
        textContent: "Cardiac ward telemetry calibration protocol applies every 6 hours.",
      });
      await store.saveMemory({
        sessionId: "sess-bak-1",
        title: "Language pref",
        content: "My name is Saman and I speak Sinhala.",
        tags: ["preference"],
        lang: "sin_Sinh",
      });
      await store.upsertGlossaryEntry({
        id: "custom_bak_1",
        domain: "medical",
        dialect: "standard",
        sinhala_term: "වෛද්‍ය වාර්තාව",
        tamil_standard: "மருத்துவ அறிக்கை",
        tamil_dialect: "",
        english_alias: "medical report",
        context_note: "Hospital discharge summary",
      });
      await store.appendSessionTurn({
        session_id: "sess-bak-1",
        turn_id: "turn_bak_1",
        src_lang: "eng_Latn",
        tgt_lang: "sin_Sinh",
        raw_asr_text: "Need medical report",
        refined_target_text: "වෛද්‍ය වාර්තාව අවශ්‍යයි",
        applied_glossary_ids: ["custom_bak_1"],
      });

      // 1. Export via MCP tool
      const exportRes = await client.callTool({
        name: "export_backup_bundle",
        arguments: { scope: "system" },
      });
      const exported = JSON.parse((exportRes.content as { text: string }[])[0]!.text);
      expect(exported.documents.length).toBeGreaterThanOrEqual(1);
      expect(exported.memories.length).toBe(1);
      expect(exported.customGlossaries.some((g: { id: string }) => g.id === "custom_bak_1")).toBe(
        true
      );
      expect(exported.mcpSessionTurns.length).toBe(1);
      expect(exported.hindsightUnits.length).toBeGreaterThanOrEqual(1);
      expect(exported.supermemoryProfiles.length).toBeGreaterThanOrEqual(1);

      // 2. Purge DB completely
      await store.purgeAllData();
      expect(await store.listKnowledgeSources()).toHaveLength(0);
      expect(await store.listMemories()).toHaveLength(0);

      // Drop vectors on first document chunk to verify automatic re-embedding fallback
      if (exported.documents[0]) {
        delete exported.documents[0].vector;
      }

      // 3. Replace restore via MCP tool
      const importRes = await client.callTool({
        name: "import_backup_bundle",
        arguments: {
          mode: "replace",
          scope: "system",
          restore_settings: true,
          restore_memory: true,
          documents: exported.documents,
          memories: exported.memories,
          custom_glossaries: exported.customGlossaries,
          mcp_session_turns: exported.mcpSessionTurns,
          memory_engine_config: exported.memoryEngineConfig,
          hindsight_units: exported.hindsightUnits,
          hindsight_observations: exported.hindsightObservations,
          supermemory_profiles: exported.supermemoryProfiles,
          supermemory_edges: exported.supermemoryEdges,
        },
      });
      const restoredStats = JSON.parse((importRes.content as { text: string }[])[0]!.text);
      expect(restoredStats.documentsRestored).toBe(1);
      expect(restoredStats.memoriesRestored).toBe(1);
      expect(restoredStats.glossariesRestored).toBe(1);
      expect(restoredStats.mcpTurnsRestored).toBe(1);

      expect(await store.listKnowledgeSources()).toHaveLength(1);
      expect(await store.listMemories()).toHaveLength(1);
      expect((await store.listGlossaries()).some((g) => g.id === "custom_bak_1")).toBe(true);
      expect(await store.getSessionTurns("sess-bak-1")).toHaveLength(1);

      // 4. Add a new local memory, then Merge-import an extra memory without losing existing items
      await store.saveMemory({
        sessionId: "sess-bak-1",
        title: "Keep existing",
        content: "Existing item should remain during merge.",
        tags: ["local"],
      });

      await client.callTool({
        name: "import_backup_bundle",
        arguments: {
          mode: "merge",
          scope: "system",
          restore_settings: false,
          restore_memory: true,
          memories: [
            {
              memory_id: "mem_merged_extra",
              session_id: "sess-bak-1",
              uri: "viking://memories/mem_merged_extra",
              title: "Merged note",
              content: "Added during merge restore without losing existing notes.",
              tags: ["merged"],
              lang: "eng_Latn",
              timestamp: Date.now(),
            },
          ],
        },
      });

      const mergedMems = await store.listMemories();
      expect(mergedMems).toHaveLength(3);
      expect(mergedMems.some((m) => m.memory_id === "mem_merged_extra")).toBe(true);
    } finally {
      await client.close();
      await mcpServer.close();
      await store.close();
    }
  });
});
