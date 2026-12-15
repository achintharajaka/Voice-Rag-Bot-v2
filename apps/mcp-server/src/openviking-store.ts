import fs from "node:fs/promises";
import path from "node:path";
import * as lancedb from "@lancedb/lancedb";
import {
  buildDialectGlossaryUri,
  buildGlossaryUri,
  buildSessionTurnsUri,
  type AppendSessionTurnInput,
  type DialectHint,
  type DomainMode,
  type GlossaryMatchSummary,
  type GlossaryRecord,
  type LangCode,
  type RetrieveContextInput,
  type RetrieveContextResult,
  type SessionTurnSummary,
} from "@voice-rag/shared";
import type { EmbeddingProvider } from "./embeddings.js";
import { SEED_GLOSSARIES } from "./seed-glossaries.js";

const GLOSSARIES_TABLE = "viking_glossaries";
const TURNS_TABLE = "viking_session_turns";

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

function escapeSql(value: string): string {
  return value.replace(/'/g, "''");
}

function normalizeForMatch(text: string): string {
  return text.normalize("NFC").toLowerCase().trim();
}

function tokenizeWords(text: string): string[] {
  return normalizeForMatch(text)
    .split(/[\s,.;:!?/()[\]{}"'“”‘’|।]+/)
    .filter((w) => w.length >= 2);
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
      : [row.tamil_standard, ...(row.tamil_dialect ? row.tamil_dialect.split("/") : [])];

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
  const overlap = Math.min(0.75, hits / Math.max(2, Math.min(sourceTokens.size, entryTokens.length)));
  return { score: overlap, matched: overlap >= 0.45 };
}

function resolveTermsForDirection(
  row: StoredGlossaryRow,
  srcLang: LangCode,
  tgtLang: LangCode,
  dialectHint: DialectHint
): { source_term: string; target_term: string } {
  const prefersDialect = dialectHint !== "standard" && row.tamil_dialect.trim().length > 0;
  const tamilVariant = prefersDialect ? row.tamil_dialect : row.tamil_standard;
  if (srcLang === "sin_Sinh" && tgtLang === "tam_Taml") {
    return { source_term: row.sinhala_term, target_term: tamilVariant };
  }
  return { source_term: tamilVariant, target_term: row.sinhala_term };
}

export class OpenVikingStore {
  private db: lancedb.Connection | null = null;
  private glossariesTable: lancedb.Table | null = null;
  private turnsTable: lancedb.Table | null = null;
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

  async upsertGlossaryEntry(entry: Omit<GlossaryRecord, "uri" | "vector"> & { uri?: string }): Promise<GlossaryRecord> {
    await this.init();
    if (!this.glossariesTable) throw new Error("Glossaries table not initialized");

    const normalized: GlossaryRecord = {
      ...entry,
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

  async retrieveContext(input: RetrieveContextInput): Promise<RetrieveContextResult> {
    const start = performance.now();
    await this.init();

    const topK = input.top_k ?? 5;
    const urisQueried = [
      buildGlossaryUri(input.domain),
      buildDialectGlossaryUri(input.dialect_hint),
      buildSessionTurnsUri(input.session_id),
    ];

    const queryVector = await this.embeddings.embed(input.source_text);

    // 1. Glossary Hybrid Search (Vector + Exact/Token Lexical Match)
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

    // 2. Session Turn Memory (last N=4 chronological + semantic recall)
    let recent_turns: SessionTurnSummary[] = [];
    let semantic_turns: SessionTurnSummary[] = [];

    if (this.turnsTable) {
      const cutoff = this.getTtlCutoffMs();
      const whereClause = `session_id = '${escapeSql(input.session_id)}' AND timestamp >= ${cutoff}`;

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

    return {
      glossary_matches: rankedGlossaries,
      recent_turns,
      semantic_turns,
      retrieval_ms: Math.round(performance.now() - start),
      uris_queried: urisQueried,
    };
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

    return toSessionTurnSummary(row);
  }

  async getSessionTurns(sessionId: string): Promise<SessionTurnSummary[]> {
    await this.init();
    if (!this.turnsTable) return [];
    const cutoff = this.getTtlCutoffMs();
    const rows = (await this.turnsTable
      .query()
      .where(`session_id = '${escapeSql(sessionId)}' AND timestamp >= ${cutoff}`)
      .toArray()) as StoredTurnRow[];
    return rows.map(toSessionTurnSummary).sort((a, b) => a.turn_index - b.turn_index);
  }

  async purgeSession(sessionId: string): Promise<number> {
    await this.init();
    if (!this.turnsTable) return 0;
    const before = await this.turnsTable.countRows(
      `session_id = '${escapeSql(sessionId)}'`
    );
    if (before > 0) {
      await this.turnsTable.delete(`session_id = '${escapeSql(sessionId)}'`);
    }
    return before;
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

  private getTtlCutoffMs(): number {
    return Date.now() - this.sessionTtlHours * 3600 * 1000;
  }

  async close(): Promise<void> {
    this.glossariesTable?.close();
    this.turnsTable?.close();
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
