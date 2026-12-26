import crypto from "node:crypto";
import fs from "node:fs/promises";
import * as lancedb from "@lancedb/lancedb";
import {
  buildDialectGlossaryUri,
  buildGlossaryUri,
  buildKnowledgeUri,
  buildMemoryUri,
  buildSessionTurnsUri,
  type AppendSessionTurnInput,
  type BackupDocumentChunkRecord,
  type BackupHindsightObservationRecord,
  type BackupHindsightUnitRecord,
  type BackupMemoryEngineSettingsSnapshot,
  type BackupMemoryItem,
  type BackupRestoreMode,
  type BackupSupermemoryEdgeRecord,
  type BackupSupermemoryProfileRecord,
  type DialectHint,
  type DomainMode,
  type GlossaryMatchSummary,
  type GlossaryRecord,
  type KnowledgeChunkMatch,
  type KnowledgeDocumentSummary,
  type KnowledgeSourceType,
  type LangCode,
  type MemoryEngineId,
  type MemoryEngineInsights,
  type MemoryEngineRuntimeConfig,
  type MemoryRecord,
  type RetrieveContextInput,
  type RetrieveContextResult,
  type SessionTurnRecord,
  type SessionTurnSummary,
} from "@voice-rag/shared";
import type { EmbeddingProvider } from "./embeddings.js";
import { parseKnowledgeInput, sanitizeSourceName } from "./knowledge-ingestor.js";
import { MemoryEngineManager } from "./memory-engines.js";
import { SEED_GLOSSARIES } from "./seed-glossaries.js";

const GLOSSARIES_TABLE = "viking_glossaries";
const TURNS_TABLE = "viking_session_turns";
const DOCUMENTS_TABLE = "viking_documents";
const MEMORIES_TABLE = "viking_memories";

interface StoredGlossaryRow extends Record<string, unknown> {
  id: string;
  uri: string;
  domain: DomainMode;
  dialect: DialectHint;
  sinhala_term: string;
  tamil_standard: string;
  tamil_dialect: string;
  english_alias: string;
  context_note: string;
  vector: number[];
}

interface StoredTurnRow extends Record<string, unknown> {
  turn_id: string;
  session_id: string;
  turn_index: number;
  timestamp: number;
  src_lang: LangCode;
  tgt_lang: LangCode;
  raw_asr_text: string;
  refined_target_text: string;
  applied_glossary_ids_json: string;
  vector: number[];
}

interface StoredDocumentRow extends Record<string, unknown> {
  chunk_id: string;
  source_id: string;
  source_name: string;
  source_type: KnowledgeSourceType;
  uri: string;
  chunk_index: number;
  content: string;
  created_at: number;
  vector: number[];
}

interface StoredMemoryRow extends Record<string, unknown> {
  memory_id: string;
  session_id: string;
  uri: string;
  title: string;
  content: string;
  tags_json: string;
  lang: string;
  timestamp: number;
  vector: number[];
}

function escapeSql(value: string): string {
  return value.replace(/'/g, "''");
}

function assertSafeIdentifier(value: string, fieldName: string): string {
  const trimmed = String(value ?? "").trim();
  if (!trimmed || trimmed.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    throw new Error(`Invalid identifier for ${fieldName}`);
  }
  return trimmed;
}

function roundVector(vec: unknown): number[] | undefined {
  if (!Array.isArray(vec) || vec.length === 0) return undefined;
  const out = new Array<number>(vec.length);
  for (let i = 0; i < vec.length; i++) {
    const v = Number(vec[i]);
    if (!Number.isFinite(v)) return undefined;
    out[i] = Math.round(v * 1e6) / 1e6;
  }
  return out;
}

async function deleteRowsByIds(
  table: lancedb.Table,
  column: string,
  ids: Iterable<string>
): Promise<void> {
  const unique = Array.from(new Set(ids)).map((id) => escapeSql(id));
  for (let i = 0; i < unique.length; i += 50) {
    const slice = unique.slice(i, i + 50);
    await table.delete(`${column} IN (${slice.map((s) => `'${s}'`).join(", ")})`);
  }
}

function normalizeForMatch(text: string): string {
  return text.normalize("NFC").toLowerCase().trim();
}

function tokenizeWords(text: string): string[] {
  return normalizeForMatch(text)
    .split(/[\s,.;:!?/()[\]{}"'“”‘’|।]+/)
    .filter((w) => w.length >= 2);
}

function computeTextKeywordOverlap(query: string, candidateText: string): number {
  const normQ = normalizeForMatch(query);
  const normC = normalizeForMatch(candidateText);
  if (!normQ || !normC) return 0;
  if (normC.includes(normQ) || normQ.includes(normC)) return 0.95;

  const qTokens = tokenizeWords(query);
  const cSet = new Set(tokenizeWords(candidateText));
  if (qTokens.length === 0 || cSet.size === 0) return 0;

  let hits = 0;
  for (const tok of qTokens) {
    if (cSet.has(tok)) hits++;
  }
  return hits === 0 ? 0 : Math.min(0.85, hits / Math.max(1, qTokens.length));
}

function computeLexicalScore(
  sourceText: string,
  row: StoredGlossaryRow,
  srcLang: LangCode
): { score: number; matched: boolean } {
  const normSource = normalizeForMatch(sourceText);
  if (!normSource) return { score: 0, matched: false };

  const primaryTerms =
    srcLang === "sin_Sinh"
      ? [row.sinhala_term]
      : srcLang === "tam_Taml"
        ? [row.tamil_standard, ...(row.tamil_dialect ? row.tamil_dialect.split("/") : [])]
        : [row.english_alias];

  const secondaryTerms = [
    ...primaryTerms,
    row.sinhala_term,
    row.tamil_standard,
    ...(row.tamil_dialect ? row.tamil_dialect.split("/") : []),
    ...row.english_alias.split(/\s+/),
  ]
    .map((t) => normalizeForMatch(t))
    .filter((t) => t.length >= 2);

  for (const term of primaryTerms.map(normalizeForMatch)) {
    if (term.length >= 2 && normSource.includes(term)) {
      return { score: 1.0, matched: true };
    }
  }

  for (const term of secondaryTerms) {
    if (term.length >= 3 && normSource.includes(term)) {
      return { score: 0.85, matched: true };
    }
  }

  const sourceTokens = new Set(tokenizeWords(sourceText));
  if (sourceTokens.size === 0) return { score: 0, matched: false };

  const entryTokens = tokenizeWords(
    `${row.sinhala_term} ${row.tamil_standard} ${row.tamil_dialect} ${row.english_alias}`
  );
  let hits = 0;
  for (const tok of entryTokens) {
    if (sourceTokens.has(tok)) hits++;
  }
  if (hits === 0) return { score: 0, matched: false };
  const overlap = Math.min(
    0.75,
    hits / Math.max(2, Math.min(sourceTokens.size, entryTokens.length))
  );
  return { score: overlap, matched: overlap >= 0.45 };
}

function resolveTermsForDirection(
  row: StoredGlossaryRow,
  srcLang: LangCode,
  tgtLang: LangCode,
  dialectHint: DialectHint
): { source_term: string; target_term: string } {
  const prefersDialect =
    dialectHint !== "standard" && row.tamil_dialect.trim().length > 0;
  const tamilVariant = prefersDialect ? row.tamil_dialect : row.tamil_standard;
  const englishVariant = row.english_alias || row.context_note || row.sinhala_term;

  const pickLang = (lang: LangCode): string => {
    if (lang === "sin_Sinh") return row.sinhala_term;
    if (lang === "tam_Taml") return tamilVariant;
    return englishVariant;
  };

  return {
    source_term: pickLang(srcLang),
    target_term: pickLang(tgtLang),
  };
}

export class OpenVikingStore {
  private db: lancedb.Connection | null = null;
  private glossariesTable: lancedb.Table | null = null;
  private turnsTable: lancedb.Table | null = null;
  private documentsTable: lancedb.Table | null = null;
  private memoriesTable: lancedb.Table | null = null;
  private memoryEngines: MemoryEngineManager | null = null;
  private glossaryCache: StoredGlossaryRow[] = [];
  private initPromise: Promise<void> | null = null;

  constructor(
    private readonly dbPath: string,
    private readonly embeddings: EmbeddingProvider,
    private readonly sessionTtlHours = 24
  ) {}

  async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      await fs.mkdir(this.dbPath, { recursive: true });
      await this.embeddings.init();
      this.memoryEngines = new MemoryEngineManager(this.dbPath, this.embeddings);
      this.db = await lancedb.connect(this.dbPath);

      const names = await this.db.tableNames();

      if (names.includes(GLOSSARIES_TABLE)) {
        this.glossariesTable = await this.db.openTable(GLOSSARIES_TABLE);
        this.glossaryCache = (await this.glossariesTable
          .query()
          .toArray()) as StoredGlossaryRow[];
      } else {
        const seeded = await this.buildGlossaryRows(SEED_GLOSSARIES);
        this.glossariesTable = await this.db.createTable(GLOSSARIES_TABLE, seeded);
        this.glossaryCache = seeded;
      }

      if (names.includes(TURNS_TABLE)) {
        this.turnsTable = await this.db.openTable(TURNS_TABLE);
      }
      if (names.includes(DOCUMENTS_TABLE)) {
        this.documentsTable = await this.db.openTable(DOCUMENTS_TABLE);
      }
      if (names.includes(MEMORIES_TABLE)) {
        this.memoriesTable = await this.db.openTable(MEMORIES_TABLE);
      }

      await this.purgeExpiredSessions();
    })();
    return this.initPromise;
  }

  private async buildGlossaryRows(records: GlossaryRecord[]): Promise<StoredGlossaryRow[]> {
    const texts = records.map(
      (r) =>
        `${r.domain} ${r.dialect} ${r.sinhala_term} | ${r.tamil_standard} | ${r.tamil_dialect} | ${r.english_alias} | ${r.context_note}`
    );
    const vectors = await this.embeddings.embedBatch(texts);
    return records.map((r, i) => ({
      id: r.id,
      uri: r.uri,
      domain: r.domain,
      dialect: r.dialect,
      sinhala_term: r.sinhala_term,
      tamil_standard: r.tamil_standard,
      tamil_dialect: r.tamil_dialect,
      english_alias: r.english_alias,
      context_note: r.context_note,
      vector: vectors[i]!,
    }));
  }

  async upsertGlossaryEntry(
    entry: Omit<GlossaryRecord, "uri" | "vector"> & { uri?: string }
  ): Promise<GlossaryRecord> {
    await this.init();
    if (!this.glossariesTable) throw new Error("Glossaries table not initialized");

    const normalized: GlossaryRecord = {
      ...entry,
      id: assertSafeIdentifier(entry.id, "glossary.id"),
      uri: entry.uri ?? buildGlossaryUri(entry.domain, entry.dialect),
    };
    const [row] = await this.buildGlossaryRows([normalized]);

    await this.glossariesTable.delete(`id = '${escapeSql(normalized.id)}'`);
    await this.glossariesTable.add([row!]);

    this.glossaryCache = this.glossaryCache.filter((g) => g.id !== normalized.id);
    this.glossaryCache.push(row!);
    return normalized;
  }

  async listGlossaries(domain?: DomainMode, dialect?: DialectHint): Promise<GlossaryRecord[]> {
    await this.init();
    return this.glossaryCache
      .filter((g) => (!domain || g.domain === domain) && (!dialect || g.dialect === dialect))
      .map(({ vector: _vec, ...rest }) => rest);
  }

  // =========================================================================
  // Multi-Format Knowledge Ingestion (CSV, Excel, PDF, DOCX, JSON, Schemas, SQLite)
  // =========================================================================
  async ingestKnowledge(params: {
    sourceName: string;
    sourceType?: KnowledgeSourceType;
    textContent?: string;
    bufferBase64?: string;
  }): Promise<{ summary: KnowledgeDocumentSummary; glossariesAdded: number }> {
    await this.init();
    if (!this.db) throw new Error("LanceDB not initialized");

    const buffer = params.bufferBase64
      ? Buffer.from(params.bufferBase64, "base64")
      : undefined;

    const safeSourceName = sanitizeSourceName(params.sourceName);
    const parsed = await parseKnowledgeInput({
      sourceName: safeSourceName,
      sourceType: params.sourceType,
      textContent: params.textContent,
      buffer,
    });

    const sourceId = `doc_${crypto.randomUUID().slice(0, 12)}`;
    const uri = buildKnowledgeUri(sourceId);
    const createdAt = Date.now();

    if (parsed.chunks.length === 0 && parsed.glossaryCandidates.length === 0) {
      throw new Error(
        `No selectable text could be extracted from "${safeSourceName}". Scanned image-only PDFs or empty files contain no searchable text.`
      );
    }

    if (parsed.chunks.length > 0) {
      const vectors = await this.embeddings.embedBatch(parsed.chunks);
      const rows: StoredDocumentRow[] = parsed.chunks.map((content, idx) => ({
        chunk_id: `${sourceId}_c${idx}`,
        source_id: sourceId,
        source_name: safeSourceName,
        source_type: parsed.sourceType,
        uri,
        chunk_index: idx,
        content,
        created_at: createdAt,
        vector: vectors[idx]!,
      }));

      if (!this.documentsTable) {
        this.documentsTable = await this.db.createTable(DOCUMENTS_TABLE, rows);
      } else {
        await this.documentsTable.add(rows);
      }
    }

    let glossariesAdded = 0;
    for (let i = 0; i < parsed.glossaryCandidates.length; i++) {
      const cand = parsed.glossaryCandidates[i]!;
      await this.upsertGlossaryEntry({
        id: `${sourceId}_g${i}`,
        ...cand,
      });
      glossariesAdded++;
    }

    const summary: KnowledgeDocumentSummary = {
      source_id: sourceId,
      source_name: safeSourceName,
      source_type: parsed.sourceType,
      uri,
      chunk_count: parsed.chunks.length,
      created_at: createdAt,
      preview: parsed.chunks[0]?.slice(0, 180) ?? "",
    };

    if (this.memoryEngines) {
      await this.memoryEngines.onKnowledgeIngested({
        sourceId,
        sourceName: safeSourceName,
        preview: summary.preview,
        timestamp: createdAt,
      });
    }

    return {
      summary,
      glossariesAdded,
    };
  }

  async listKnowledgeSources(): Promise<KnowledgeDocumentSummary[]> {
    await this.init();
    if (!this.documentsTable) return [];
    interface DocumentListRow {
      source_id: string;
      source_name: string;
      source_type: KnowledgeSourceType;
      uri: string;
      chunk_index: number;
      content: string;
      created_at: number;
    }
    const rows = (await this.documentsTable
      .query()
      .select([
        "source_id",
        "source_name",
        "source_type",
        "uri",
        "chunk_index",
        "content",
        "created_at",
      ])
      .toArray()) as DocumentListRow[];

    const bySource = new Map<string, KnowledgeDocumentSummary>();
    for (const r of rows) {
      const existing = bySource.get(r.source_id);
      if (!existing) {
        bySource.set(r.source_id, {
          source_id: r.source_id,
          source_name: r.source_name,
          source_type: r.source_type,
          uri: r.uri,
          chunk_count: 1,
          created_at: r.created_at,
          preview: r.chunk_index === 0 ? r.content.slice(0, 180) : "",
        });
      } else {
        existing.chunk_count++;
        if (r.chunk_index === 0 || !existing.preview) {
          existing.preview = r.content.slice(0, 180);
        }
      }
    }

    return Array.from(bySource.values()).sort((a, b) => b.created_at - a.created_at);
  }

  async getKnowledgeDocument(sourceId: string): Promise<StoredDocumentRow[]> {
    const safeId = assertSafeIdentifier(sourceId, "source_id");
    await this.init();
    if (!this.documentsTable) return [];
    const rows = (await this.documentsTable
      .query()
      .where(`source_id = '${escapeSql(safeId)}'`)
      .toArray()) as StoredDocumentRow[];
    return rows.sort((a, b) => a.chunk_index - b.chunk_index);
  }

  async deleteKnowledgeSource(sourceId: string): Promise<number> {
    const safeId = assertSafeIdentifier(sourceId, "source_id");
    await this.init();
    if (!this.documentsTable) return 0;
    const before = await this.documentsTable.countRows(
      `source_id = '${escapeSql(safeId)}'`
    );
    if (before > 0) {
      await this.documentsTable.delete(`source_id = '${escapeSql(safeId)}'`);
    }
    return before;
  }

  // =========================================================================
  // Persistent User Input Memory (viking://memories)
  // =========================================================================
  async saveMemory(params: {
    sessionId: string;
    title: string;
    content: string;
    tags?: string[];
    lang?: LangCode;
  }): Promise<MemoryRecord> {
    await this.init();
    if (!this.db) throw new Error("LanceDB not initialized");

    const cleanTitle = params.title.trim().slice(0, 140);
    const cleanContent = params.content.trim().slice(0, 2000);

    // Idempotency guard: avoid duplicating identical title+content in the same session
    if (this.memoriesTable) {
      const safeSess = assertSafeIdentifier(params.sessionId, "session_id");
      const existing = (await this.memoriesTable
        .query()
        .where(`session_id = '${escapeSql(safeSess)}'`)
        .toArray()) as StoredMemoryRow[];
      const dup = existing.find(
        (m) =>
          m.title.trim() === cleanTitle &&
          m.content.trim() === cleanContent
      );
      if (dup) {
        return toMemoryRecord(dup);
      }
    }

    const memoryId = `mem_${crypto.randomUUID().slice(0, 12)}`;
    const uri = buildMemoryUri(memoryId);
    const timestamp = Date.now();
    const tags = params.tags ?? [];
    const vector = await this.embeddings.embed(
      `${cleanTitle} ${cleanContent} ${tags.join(" ")}`
    );

    const row: StoredMemoryRow = {
      memory_id: memoryId,
      session_id: assertSafeIdentifier(params.sessionId, "session_id"),
      uri,
      title: cleanTitle,
      content: cleanContent,
      tags_json: JSON.stringify(tags),
      lang: params.lang ?? "",
      timestamp,
      vector,
    };

    if (!this.memoriesTable) {
      this.memoriesTable = await this.db.createTable(MEMORIES_TABLE, [row]);
    } else {
      await this.memoriesTable.add([row]);
    }

    if (this.memoryEngines) {
      await this.memoryEngines.onMemorySaved(
        {
          memoryId,
          sessionId: row.session_id,
          title: cleanTitle,
          content: cleanContent,
          tags,
          lang: params.lang,
          timestamp,
        },
        vector
      );
    }

    return toMemoryRecord(row);
  }

  async listMemories(sessionId?: string): Promise<MemoryRecord[]> {
    const safeSess = sessionId ? assertSafeIdentifier(sessionId, "session_id") : undefined;
    await this.init();
    if (!this.memoriesTable) return [];
    const query = this.memoriesTable.query();
    if (safeSess) {
      query.where(`session_id = '${escapeSql(safeSess)}'`);
    }
    const rows = (await query.toArray()) as StoredMemoryRow[];
    return rows.map(toMemoryRecord).sort((a, b) => b.timestamp - a.timestamp);
  }

  async deleteMemory(memoryId: string): Promise<number> {
    const safeMemId = assertSafeIdentifier(memoryId, "memory_id");
    await this.init();
    if (!this.memoriesTable) return 0;
    const before = await this.memoriesTable.countRows(
      `memory_id = '${escapeSql(safeMemId)}'`
    );
    if (before > 0) {
      await this.memoriesTable.delete(`memory_id = '${escapeSql(safeMemId)}'`);
    }
    this.memoryEngines?.deleteMemory(safeMemId);
    return before;
  }

  // =========================================================================
  // Unified Hybrid RAG Retrieval (Glossaries + Knowledge Docs + Memories + Turns)
  // =========================================================================
  async retrieveContext(input: RetrieveContextInput): Promise<RetrieveContextResult> {
    const start = performance.now();
    await this.init();

    const topK = input.top_k ?? 5;
    const urisQueried = [
      buildGlossaryUri(input.domain),
      buildDialectGlossaryUri(input.dialect_hint),
      buildMemoryUri(),
      buildSessionTurnsUri(input.session_id),
    ];

    const queryVector = await this.embeddings.embed(input.source_text);

    // 1. Glossary Hybrid Search
    const allowedDomains = new Set<DomainMode>([input.domain, "general"]);
    const allowedDialects = new Set<DialectHint>([input.dialect_hint, "standard"]);

    const scoreMap = new Map<
      string,
      { row: StoredGlossaryRow; vecScore: number; lexScore: number; matchedExact: boolean }
    >();

    if (this.glossariesTable) {
      const vecRows = (await this.glossariesTable
        .vectorSearch(queryVector)
        .limit(Math.max(topK * 4, 16))
        .toArray()) as (StoredGlossaryRow & { _distance?: number })[];

      for (const row of vecRows) {
        if (!allowedDomains.has(row.domain) || !allowedDialects.has(row.dialect)) continue;
        const dist = typeof row._distance === "number" ? row._distance : 1.0;
        const vecScore = 1 / (1 + Math.max(0, dist));
        scoreMap.set(row.id, {
          row,
          vecScore,
          lexScore: 0,
          matchedExact: false,
        });
      }
    }

    for (const row of this.glossaryCache) {
      if (!allowedDomains.has(row.domain) || !allowedDialects.has(row.dialect)) continue;
      const lex = computeLexicalScore(input.source_text, row, input.src_lang);
      if (lex.score > 0 || scoreMap.has(row.id)) {
        const existing = scoreMap.get(row.id);
        scoreMap.set(row.id, {
          row,
          vecScore: existing?.vecScore ?? 0.25,
          lexScore: lex.score,
          matchedExact: lex.matched,
        });
      }
    }

    const rankedGlossaries: GlossaryMatchSummary[] = Array.from(scoreMap.values())
      .map(({ row, vecScore, lexScore, matchedExact }) => {
        const domainBonus = row.domain === input.domain ? 0.08 : 0;
        const dialectBonus = row.dialect === input.dialect_hint ? 0.12 : 0;
        const combinedScore =
          lexScore > 0
            ? 0.65 * lexScore + 0.35 * vecScore + domainBonus + dialectBonus
            : vecScore + domainBonus + dialectBonus;

        const { source_term, target_term } = resolveTermsForDirection(
          row,
          input.src_lang,
          input.tgt_lang,
          input.dialect_hint
        );

        const match_type: GlossaryMatchSummary["match_type"] =
          matchedExact && vecScore > 0.3
            ? "hybrid"
            : matchedExact
              ? "exact"
              : "vector";

        return {
          id: row.id,
          uri: row.uri,
          domain: row.domain,
          dialect: row.dialect,
          source_term,
          target_term,
          english_alias: row.english_alias,
          context_note: row.context_note,
          score: Number(combinedScore.toFixed(4)),
          match_type,
        };
      })
      .filter((item) => item.match_type !== "vector" || item.score >= 0.42)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);

    // 2. Knowledge Documents Hybrid Search
    let knowledge_matches: KnowledgeChunkMatch[] = [];
    if (this.documentsTable) {
      const docCandidates = (await this.documentsTable
        .vectorSearch(queryVector)
        .limit(6)
        .toArray()) as (StoredDocumentRow & { _distance?: number })[];

      knowledge_matches = docCandidates
        .map((r) => {
          const vecScore = 1 / (1 + Math.max(0, Number(r._distance ?? 1)));
          const lexScore = computeTextKeywordOverlap(input.source_text, r.content);
          const score = Number((0.5 * vecScore + 0.5 * lexScore).toFixed(4));
          return {
            chunk_id: r.chunk_id,
            source_id: r.source_id,
            source_name: r.source_name,
            source_type: r.source_type,
            uri: r.uri,
            content: r.content,
            score,
          };
        })
        .filter((k) => k.score >= 0.3)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3);
    }

    // 3. Persistent User Memories Search
    let memory_matches: MemoryRecord[] = [];
    if (this.memoriesTable) {
      const memCandidates = (await this.memoriesTable
        .vectorSearch(queryVector)
        .limit(5)
        .toArray()) as (StoredMemoryRow & { _distance?: number })[];

      memory_matches = memCandidates
        .map((r) => {
          const vecScore = 1 / (1 + Math.max(0, Number(r._distance ?? 1)));
          const lexScore = computeTextKeywordOverlap(
            input.source_text,
            `${r.title} ${r.content}`
          );
          return { row: r, score: 0.5 * vecScore + 0.5 * lexScore };
        })
        .filter((x) => x.score >= 0.3)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
        .map((x) => toMemoryRecord(x.row));
    }

    // 4. Session Turn Memory (last N=4 chronological + semantic recall)
    let recent_turns: SessionTurnSummary[] = [];
    let semantic_turns: SessionTurnSummary[] = [];

    if (this.turnsTable) {
      const cutoff = this.getTtlCutoffMs();
      const safeSess = assertSafeIdentifier(input.session_id, "session_id");
      const whereClause = `session_id = '${escapeSql(safeSess)}' AND timestamp >= ${cutoff}`;

      const sessionRows = (await this.turnsTable
        .query()
        .where(whereClause)
        .toArray()) as StoredTurnRow[];

      const sortedTurns = sessionRows
        .map(toSessionTurnSummary)
        .sort((a, b) => a.turn_index - b.turn_index);

      recent_turns = sortedTurns.slice(-4);
      const recentIds = new Set(recent_turns.map((t) => t.turn_id));

      if (sortedTurns.length > 4) {
        const semRows = (await this.turnsTable
          .vectorSearch(queryVector)
          .where(whereClause)
          .limit(6)
          .toArray()) as StoredTurnRow[];

        semantic_turns = semRows
          .map(toSessionTurnSummary)
          .filter((t) => !recentIds.has(t.turn_id))
          .slice(0, 2);
      }
    }

    const baseResult: RetrieveContextResult = {
      glossary_matches: rankedGlossaries,
      knowledge_matches,
      memory_matches,
      recent_turns,
      semantic_turns,
      retrieval_ms: Math.round(performance.now() - start),
      uris_queried: urisQueried,
    };

    if (this.memoryEngines) {
      const enriched = await this.memoryEngines.enrichContext({
        queryText: input.source_text,
        queryVector,
        sessionId: input.session_id,
        baseResult,
        overrideEngine: input.memory_engine,
      });
      return {
        ...enriched,
        retrieval_ms: Math.round(performance.now() - start),
      };
    }

    return baseResult;
  }

  async appendSessionTurn(input: AppendSessionTurnInput): Promise<SessionTurnSummary> {
    await this.init();
    if (!this.db) throw new Error("LanceDB not initialized");

    const timestamp = input.timestamp ?? Date.now();
    const vector = await this.embeddings.embed(
      `${input.raw_asr_text} ${input.refined_target_text}`
    );

    let nextIndex = 1;
    if (this.turnsTable) {
      const existing = (await this.turnsTable
        .query()
        .where(`session_id = '${escapeSql(input.session_id)}'`)
        .select(["turn_index"])
        .toArray()) as { turn_index: number }[];
      for (const row of existing) {
        if (row.turn_index >= nextIndex) {
          nextIndex = row.turn_index + 1;
        }
      }
    }

    const row: StoredTurnRow = {
      turn_id: input.turn_id,
      session_id: input.session_id,
      turn_index: nextIndex,
      timestamp,
      src_lang: input.src_lang,
      tgt_lang: input.tgt_lang,
      raw_asr_text: input.raw_asr_text,
      refined_target_text: input.refined_target_text,
      applied_glossary_ids_json: JSON.stringify(input.applied_glossary_ids),
      vector,
    };

    if (!this.turnsTable) {
      this.turnsTable = await this.db.createTable(TURNS_TABLE, [row]);
    } else {
      await this.turnsTable.add([row]);
    }

    if (this.memoryEngines) {
      await this.memoryEngines.onTurnAppended({
        sessionId: input.session_id,
        turnId: input.turn_id,
        srcLang: input.src_lang,
        tgtLang: input.tgt_lang,
        rawText: input.raw_asr_text,
        replyText: input.refined_target_text,
        interactionMode: input.interaction_mode,
        timestamp,
      });
    }

    return toSessionTurnSummary(row);
  }

  async getSessionTurns(sessionId: string): Promise<SessionTurnSummary[]> {
    const safeSess = assertSafeIdentifier(sessionId, "session_id");
    await this.init();
    if (!this.turnsTable) return [];
    const cutoff = this.getTtlCutoffMs();
    const rows = (await this.turnsTable
      .query()
      .where(`session_id = '${escapeSql(safeSess)}' AND timestamp >= ${cutoff}`)
      .toArray()) as StoredTurnRow[];
    return rows.map(toSessionTurnSummary).sort((a, b) => a.turn_index - b.turn_index);
  }

  async purgeSession(sessionId: string): Promise<number> {
    const safeSess = assertSafeIdentifier(sessionId, "session_id");
    await this.init();
    this.memoryEngines?.purgeSession(safeSess);
    if (!this.turnsTable) return 0;
    const before = await this.turnsTable.countRows(
      `session_id = '${escapeSql(safeSess)}'`
    );
    if (before > 0) {
      await this.turnsTable.delete(`session_id = '${escapeSql(safeSess)}'`);
    }
    return before;
  }

  async getMemoryEngineStatus() {
    await this.init();
    return {
      ...this.memoryEngines!.getConfig(),
      embeddingsMode: this.embeddings.mode,
    };
  }

  async reloadEmbeddings(): Promise<{ embeddingsMode: "bge_m3" | "hashed_fallback" }> {
    await this.init();
    const mode = this.embeddings.reload
      ? await this.embeddings.reload()
      : this.embeddings.mode;
    return { embeddingsMode: mode };
  }

  async setMemoryEngineConfig(next: Partial<MemoryEngineRuntimeConfig>) {
    await this.init();
    return this.memoryEngines!.setConfig(next);
  }

  async testMemoryEngineConnection(
    externalUrl?: string,
    engine?: MemoryEngineId,
    apiKey?: string,
    namespace?: string
  ) {
    await this.init();
    return this.memoryEngines!.testExternalConnection(
      externalUrl,
      engine,
      apiKey,
      namespace
    );
  }

  async getMemoryEngineInsights(): Promise<MemoryEngineInsights> {
    await this.init();
    return this.memoryEngines!.getInsights();
  }

  async purgeExpiredSessions(): Promise<number> {
    if (!this.turnsTable) return 0;
    const cutoff = this.getTtlCutoffMs();
    const expired = await this.turnsTable.countRows(`timestamp < ${cutoff}`);
    if (expired > 0) {
      await this.turnsTable.delete(`timestamp < ${cutoff}`);
    }
    return expired;
  }

  async purgeAllData(): Promise<{
    removedTurns: number;
    removedDocuments: number;
    removedMemories: number;
    removedCustomGlossaries: number;
  }> {
    await this.init();
    let removedTurns = 0;
    let removedDocuments = 0;
    let removedMemories = 0;
    let removedCustomGlossaries = 0;

    if (this.turnsTable) {
      removedTurns = await this.turnsTable.countRows();
      if (removedTurns > 0) await this.turnsTable.delete("turn_id != ''");
    }
    if (this.documentsTable) {
      removedDocuments = await this.documentsTable.countRows();
      if (removedDocuments > 0) await this.documentsTable.delete("source_id != ''");
    }
    if (this.memoriesTable) {
      removedMemories = await this.memoriesTable.countRows();
      if (removedMemories > 0) await this.memoriesTable.delete("memory_id != ''");
    }
    if (this.glossariesTable) {
      const seedIds = new Set(SEED_GLOSSARIES.map((g) => g.id));
      const customRows = this.glossaryCache.filter((g) => !seedIds.has(g.id));
      removedCustomGlossaries = customRows.length;
      for (const row of customRows) {
        await this.glossariesTable.delete(`id = '${escapeSql(row.id)}'`);
      }
      this.glossaryCache = this.glossaryCache.filter((g) => seedIds.has(g.id));
    }

    this.memoryEngines?.purgeAllData();

    return {
      removedTurns,
      removedDocuments,
      removedMemories,
      removedCustomGlossaries,
    };
  }

  private async resolveVectorsForImport<T>(
    items: T[],
    getStoredVector: (item: T) => unknown,
    getTextForEmbedding: (item: T) => string
  ): Promise<number[][]> {
    if (items.length === 0) return [];
    const probe = await this.embeddings.embed("dimension probe");
    const expectedDim = probe.length;
    const resolved: (number[] | null)[] = new Array(items.length).fill(null);
    const missingIndices: number[] = [];
    const missingTexts: string[] = [];

    for (let i = 0; i < items.length; i++) {
      const candidate = roundVector(getStoredVector(items[i]!));
      if (candidate && candidate.length === expectedDim) {
        resolved[i] = candidate;
      } else {
        missingIndices.push(i);
        missingTexts.push(getTextForEmbedding(items[i]!));
      }
    }

    if (missingTexts.length > 0) {
      const embedded = await this.embeddings.embedBatch(missingTexts);
      for (let j = 0; j < missingIndices.length; j++) {
        resolved[missingIndices[j]!] = embedded[j]!;
      }
    }

    return resolved as number[][];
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
    await this.init();
    const isUserScope = params?.scope === "user";

    let documents: BackupDocumentChunkRecord[] = [];
    if (!isUserScope && this.documentsTable) {
      const docRows = (await this.documentsTable.query().toArray()) as StoredDocumentRow[];
      documents = docRows
        .map((r) => ({
          chunk_id: r.chunk_id,
          source_id: r.source_id,
          source_name: r.source_name,
          source_type: r.source_type,
          uri: r.uri,
          chunk_index: r.chunk_index,
          content: r.content,
          created_at: r.created_at,
          vector: roundVector(r.vector),
        }))
        .sort((a, b) => a.created_at - b.created_at || a.chunk_index - b.chunk_index);
    }

    let memories: BackupMemoryItem[] = [];
    if (this.memoriesTable) {
      const allowedMemSet = isUserScope
        ? new Set(params?.allowedMemoryIds ?? [])
        : null;
      const memRows = (await this.memoriesTable.query().toArray()) as StoredMemoryRow[];
      memories = memRows
        .filter((r) => (!allowedMemSet ? true : allowedMemSet.has(r.memory_id)))
        .map((r) => ({
          ...toMemoryRecord(r),
          vector: roundVector(r.vector),
        }))
        .sort((a, b) => b.timestamp - a.timestamp);
    }

    const seedIds = new Set(SEED_GLOSSARIES.map((g) => g.id));
    const customGlossaries: GlossaryRecord[] = isUserScope
      ? []
      : this.glossaryCache
          .filter((g) => !seedIds.has(g.id))
          .map((g) => ({
            id: g.id,
            uri: g.uri,
            domain: g.domain,
            dialect: g.dialect,
            sinhala_term: g.sinhala_term,
            tamil_standard: g.tamil_standard,
            tamil_dialect: g.tamil_dialect,
            english_alias: g.english_alias,
            context_note: g.context_note,
            vector: roundVector(g.vector),
          }));

    let mcpSessionTurns: SessionTurnRecord[] = [];
    if (this.turnsTable) {
      const allowedSessSet =
        isUserScope && params?.allowedSessionIds
          ? new Set(params.allowedSessionIds)
          : isUserScope
            ? new Set<string>()
            : null;
      const turnRows = (await this.turnsTable.query().toArray()) as StoredTurnRow[];
      mcpSessionTurns = turnRows
        .filter((r) => (!allowedSessSet ? true : allowedSessSet.has(r.session_id)))
        .map((r) => ({
          ...toSessionTurnSummary(r),
          session_id: r.session_id,
          vector: roundVector(r.vector),
        }))
        .sort((a, b) => a.timestamp - b.timestamp || a.turn_index - b.turn_index);
    }

    const engineState =
      !isUserScope && this.memoryEngines ? this.memoryEngines.exportBackupState() : null;

    return {
      documents,
      memories,
      customGlossaries,
      mcpSessionTurns,
      memoryEngineConfig: engineState?.config ?? null,
      hindsightUnits: engineState?.hindsightUnits ?? [],
      hindsightObservations: engineState?.hindsightObservations ?? [],
      supermemoryProfiles: engineState?.supermemoryProfiles ?? [],
      supermemoryEdges: engineState?.supermemoryEdges ?? [],
    };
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
    await this.init();
    if (!this.db) throw new Error("LanceDB not initialized");

    const isUserScope = params.scope === "user";

    if (params.restoreMemory && params.mode === "replace") {
      if (!isUserScope) {
        await this.purgeAllData();
      } else {
        const memIds = (params.existingOwnedMemoryIds ?? []).map((id) =>
          assertSafeIdentifier(id, "existingOwnedMemoryIds")
        );
        if (this.memoriesTable && memIds.length > 0) {
          await deleteRowsByIds(this.memoriesTable, "memory_id", memIds);
          for (const id of memIds) this.memoryEngines?.deleteMemory(id);
        }
        const sessIds = (params.existingOwnedSessionIds ?? []).map((id) =>
          assertSafeIdentifier(id, "existingOwnedSessionIds")
        );
        if (this.turnsTable && sessIds.length > 0) {
          await deleteRowsByIds(this.turnsTable, "session_id", sessIds);
          for (const sid of sessIds) this.memoryEngines?.purgeSession(sid);
        }
      }
    }

    let documentsRestored = 0;
    let documentChunksRestored = 0;
    let memoriesRestored = 0;
    let glossariesRestored = 0;
    let mcpTurnsRestored = 0;

    if (params.restoreMemory) {
      // 1. Restore knowledge document chunks (system scope only)
      const incomingDocs = !isUserScope ? (params.documents ?? []) : [];
      if (incomingDocs.length > 0) {
        const vectors = await this.resolveVectorsForImport(
          incomingDocs,
          (d) => d.vector,
          (d) => d.content
        );
        const docRows: StoredDocumentRow[] = incomingDocs.map((d, idx) => {
          const sourceId = assertSafeIdentifier(d.source_id, "document.source_id");
          const chunkId = assertSafeIdentifier(d.chunk_id, "document.chunk_id");
          return {
            chunk_id: chunkId,
            source_id: sourceId,
            source_name: sanitizeSourceName(d.source_name),
            source_type: d.source_type ?? "text",
            uri: d.uri || buildKnowledgeUri(sourceId),
            chunk_index: Number(d.chunk_index) || 0,
            content: String(d.content ?? ""),
            created_at: Number(d.created_at) || Date.now(),
            vector: vectors[idx]!,
          };
        });
        const sourceIds = new Set(docRows.map((r) => r.source_id));
        if (this.documentsTable && params.mode === "merge") {
          await deleteRowsByIds(this.documentsTable, "source_id", sourceIds);
        }
        if (!this.documentsTable) {
          this.documentsTable = await this.db.createTable(DOCUMENTS_TABLE, docRows);
        } else {
          await this.documentsTable.add(docRows);
        }
        documentsRestored = sourceIds.size;
        documentChunksRestored = docRows.length;
      }

      // 2. Restore persistent memories
      const incomingMemories = params.memories ?? [];
      if (incomingMemories.length > 0) {
        const vectors = await this.resolveVectorsForImport(
          incomingMemories,
          (m) => m.vector,
          (m) => `${m.title} ${m.content} ${(m.tags ?? []).join(" ")}`
        );
        const memRows: StoredMemoryRow[] = incomingMemories.map((m, idx) => {
          const memId = assertSafeIdentifier(m.memory_id, "memory.memory_id");
          const sessId = assertSafeIdentifier(m.session_id || "imported", "memory.session_id");
          return {
            memory_id: memId,
            session_id: sessId,
            uri: m.uri || buildMemoryUri(memId),
            title: String(m.title ?? "").slice(0, 140),
            content: String(m.content ?? "").slice(0, 2000),
            tags_json: JSON.stringify(Array.isArray(m.tags) ? m.tags : []),
            lang: m.lang ?? "",
            timestamp: Number(m.timestamp) || Date.now(),
            vector: vectors[idx]!,
          };
        });
        if (this.memoriesTable && params.mode === "merge") {
          await deleteRowsByIds(
            this.memoriesTable,
            "memory_id",
            memRows.map((r) => r.memory_id)
          );
        }
        if (!this.memoriesTable) {
          this.memoriesTable = await this.db.createTable(MEMORIES_TABLE, memRows);
        } else {
          await this.memoriesTable.add(memRows);
        }
        if (this.memoryEngines && (isUserScope || (params.hindsightUnits ?? []).length === 0)) {
          for (let i = 0; i < memRows.length; i++) {
            const row = memRows[i]!;
            const raw = incomingMemories[i]!;
            await this.memoryEngines.onMemorySaved(
              {
                memoryId: row.memory_id,
                sessionId: row.session_id,
                title: row.title,
                content: row.content,
                tags: Array.isArray(raw.tags) ? raw.tags : [],
                lang: raw.lang,
                timestamp: row.timestamp,
              },
              row.vector
            );
          }
        }
        memoriesRestored = memRows.length;
      }

      // 3. Restore custom glossaries (system scope only)
      const incomingGlossaries = !isUserScope ? (params.customGlossaries ?? []) : [];
      if (incomingGlossaries.length > 0 && this.glossariesTable) {
        const vectors = await this.resolveVectorsForImport(
          incomingGlossaries,
          (g) => g.vector,
          (g) =>
            `${g.domain} ${g.dialect} ${g.sinhala_term} | ${g.tamil_standard} | ${g.tamil_dialect} | ${g.english_alias} | ${g.context_note}`
        );
        const glossaryRows: StoredGlossaryRow[] = incomingGlossaries.map((g, idx) => {
          const gid = assertSafeIdentifier(g.id, "glossary.id");
          return {
            id: gid,
            uri: g.uri || buildGlossaryUri(g.domain, g.dialect),
            domain: g.domain,
            dialect: g.dialect,
            sinhala_term: String(g.sinhala_term ?? ""),
            tamil_standard: String(g.tamil_standard ?? ""),
            tamil_dialect: String(g.tamil_dialect ?? ""),
            english_alias: String(g.english_alias ?? ""),
            context_note: String(g.context_note ?? ""),
            vector: vectors[idx]!,
          };
        });
        const importedIds = new Set(glossaryRows.map((r) => r.id));
        await deleteRowsByIds(this.glossariesTable, "id", importedIds);
        await this.glossariesTable.add(glossaryRows);
        this.glossaryCache = [
          ...this.glossaryCache.filter((g) => !importedIds.has(g.id)),
          ...glossaryRows,
        ];
        glossariesRestored = glossaryRows.length;
      }

      // 4. Restore MCP session turns
      const incomingTurns = params.mcpSessionTurns ?? [];
      if (incomingTurns.length > 0) {
        const vectors = await this.resolveVectorsForImport(
          incomingTurns,
          (t) => t.vector,
          (t) => `${t.raw_asr_text} ${t.refined_target_text}`
        );
        const turnRows: StoredTurnRow[] = incomingTurns.map((t, idx) => {
          const tid = assertSafeIdentifier(t.turn_id, "turn.turn_id");
          const sid = assertSafeIdentifier(t.session_id, "turn.session_id");
          return {
            turn_id: tid,
            session_id: sid,
            turn_index: Number(t.turn_index) || 1,
            timestamp: Number(t.timestamp) || Date.now(),
            src_lang: t.src_lang,
            tgt_lang: t.tgt_lang,
            raw_asr_text: String(t.raw_asr_text ?? ""),
            refined_target_text: String(t.refined_target_text ?? ""),
            applied_glossary_ids_json: JSON.stringify(
              Array.isArray(t.applied_glossary_ids) ? t.applied_glossary_ids : []
            ),
            vector: vectors[idx]!,
          };
        });
        if (this.turnsTable && params.mode === "merge") {
          await deleteRowsByIds(
            this.turnsTable,
            "turn_id",
            turnRows.map((r) => r.turn_id)
          );
        }
        if (!this.turnsTable) {
          this.turnsTable = await this.db.createTable(TURNS_TABLE, turnRows);
        } else {
          await this.turnsTable.add(turnRows);
        }
        mcpTurnsRestored = turnRows.length;
      }
    }

    let hindsightUnitsRestored = 0;
    let supermemoryFactsRestored = 0;
    if (!isUserScope && this.memoryEngines) {
      const engineRes = this.memoryEngines.restoreBackupState({
        mode: params.mode,
        restoreSettings: params.restoreSettings,
        restoreMemory: params.restoreMemory,
        config: params.memoryEngineConfig,
        hindsightUnits: params.hindsightUnits,
        hindsightObservations: params.hindsightObservations,
        supermemoryProfiles: params.supermemoryProfiles,
        supermemoryEdges: params.supermemoryEdges,
      });
      hindsightUnitsRestored = engineRes.hindsightUnitsRestored;
      supermemoryFactsRestored = engineRes.supermemoryFactsRestored;
    }

    return {
      documentsRestored,
      documentChunksRestored,
      memoriesRestored,
      glossariesRestored,
      mcpTurnsRestored,
      hindsightUnitsRestored,
      supermemoryFactsRestored,
    };
  }

  private getTtlCutoffMs(): number {
    return Date.now() - this.sessionTtlHours * 3600 * 1000;
  }

  async close(): Promise<void> {
    this.memoryEngines?.close();
    this.glossariesTable?.close();
    this.turnsTable?.close();
    this.documentsTable?.close();
    this.memoriesTable?.close();
    this.db?.close();
  }
}

function toSessionTurnSummary(row: StoredTurnRow): SessionTurnSummary {
  let appliedIds: string[] = [];
  try {
    appliedIds = JSON.parse(row.applied_glossary_ids_json || "[]") as string[];
  } catch {
    appliedIds = [];
  }
  return {
    turn_id: row.turn_id,
    turn_index: row.turn_index,
    timestamp: row.timestamp,
    src_lang: row.src_lang,
    tgt_lang: row.tgt_lang,
    raw_asr_text: row.raw_asr_text,
    refined_target_text: row.refined_target_text,
    applied_glossary_ids: appliedIds,
  };
}

function toMemoryRecord(row: StoredMemoryRow): MemoryRecord {
  let tags: string[] = [];
  try {
    tags = JSON.parse(row.tags_json || "[]") as string[];
  } catch {
    tags = [];
  }
  const lang =
    row.lang === "sin_Sinh" || row.lang === "tam_Taml" || row.lang === "eng_Latn"
      ? row.lang
      : undefined;
  return {
    memory_id: row.memory_id,
    session_id: row.session_id,
    uri: row.uri,
    title: row.title,
    content: row.content,
    tags,
    lang,
    timestamp: row.timestamp,
  };
}
