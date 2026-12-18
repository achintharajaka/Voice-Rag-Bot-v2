import crypto from "node:crypto";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  MEMORY_ENGINE_CATALOG,
  type BackupHindsightObservationRecord,
  type BackupHindsightUnitRecord,
  type BackupMemoryEngineSettingsSnapshot,
  type BackupRestoreMode,
  type BackupSupermemoryEdgeRecord,
  type BackupSupermemoryProfileRecord,
  type HindsightUnitSummary,
  type LangCode,
  type MemoryEngineId,
  type MemoryEngineInsights,
  type MemoryEngineMode,
  type MemoryEngineRuntimeConfig,
  type MemoryRecord,
  type RetrieveContextResult,
  type SupermemoryProfileSnapshot,
} from "@voice-rag/shared";
import type { EmbeddingProvider } from "./embeddings.js";

export interface RawEngineTurnInput {
  sessionId: string;
  turnId: string;
  srcLang: LangCode;
  tgtLang: LangCode;
  rawText: string;
  replyText: string;
  interactionMode?: "conversation" | "translate";
  timestamp: number;
}

export interface RawEngineMemoryInput {
  memoryId: string;
  sessionId: string;
  title: string;
  content: string;
  tags: string[];
  lang?: LangCode;
  timestamp: number;
}

export interface RawEngineDocInput {
  sourceId: string;
  sourceName: string;
  preview: string;
  timestamp: number;
}

interface HindsightUnitRow {
  unit_id: string;
  bank_id: string;
  kind: "world" | "experience" | "opinion" | "observation";
  content: string;
  entities_json: string;
  tags_json: string;
  session_id: string;
  source_ref: string;
  event_time: number;
  vector_json: string;
}

interface SupermemoryProfileRow {
  fact_id: string;
  namespace: string;
  fact_key: string;
  fact_value: string;
  kind: "static" | "dynamic";
  confidence: number;
  active: number;
  updated_at: number;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function validateExternalEndpointUrl(rawUrl: string | undefined): string {
  const trimmed = (rawUrl ?? "").trim();
  if (!trimmed) return "";
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Endpoint URL must be a valid http:// or https:// URL.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// or https:// endpoints are allowed.");
  }
  return parsed.toString().replace(/\/$/, "");
}

function normalizeNamespace(raw: string | undefined): string {
  const cleaned = (raw ?? "")
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .slice(0, 80);
  return cleaned || "default";
}

function isSupermemoryCloudUrl(url: string): boolean {
  try {
    return new URL(url).hostname.toLowerCase().includes("supermemory.ai");
  } catch {
    return false;
  }
}

function resolveExternalTimeoutMs(url: string, localMs: number, httpsMs: number): number {
  return url.startsWith("https://") ? httpsMs : localMs;
}

function normalizeTokens(text: string): string[] {
  return text
    .normalize("NFC")
    .toLowerCase()
    .split(/[\s,.;:!?/()[\]{}"'“”‘’|।]+/)
    .filter((w) => w.length >= 2);
}

function cosineSim(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

function lexicalOverlap(queryTokens: string[], text: string): number {
  if (queryTokens.length === 0) return 0;
  const candSet = new Set(normalizeTokens(text));
  if (candSet.size === 0) return 0;
  let hits = 0;
  for (const tok of queryTokens) {
    if (candSet.has(tok)) hits++;
  }
  return hits / Math.max(1, queryTokens.length);
}

/**
 * Pure-MIT multilingual heuristic entity & concept extractor (EN + SI + TA).
 */
export function extractEntities(text: string): string[] {
  const entities = new Set<string>();
  const cleaned = text.normalize("NFC").trim();
  if (!cleaned) return [];

  // Capitalized multi-word phrases & uppercase codes (OPD, ECG, NIC, etc.)
  const capMatches = cleaned.match(/\b(?:[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})*|[A-Z]{2,8})\b/g);
  if (capMatches) {
    for (const m of capMatches) {
      if (m.length >= 2) entities.add(m.trim());
    }
  }

  // Quoted spans & numeric identifiers (ward 4, room 12, etc.)
  const numMatches = cleaned.match(/\b(?:ward|room|dose|mg|ml)\s*[#: -]?\d+\b/gi);
  if (numMatches) {
    for (const m of numMatches) entities.add(m.trim().toLowerCase());
  }

  // Domain & multilingual high-signal nouns (length >= 4)
  for (const tok of normalizeTokens(cleaned)) {
    if (tok.length >= 4 && /[\u0D80-\u0DFF\u0B80-\u0BFF]/.test(tok)) {
      entities.add(tok);
      if (entities.size >= 12) break;
    }
  }

  return Array.from(entities).slice(0, 12);
}

function classifyHindsightKind(text: string, tags: string[]): "world" | "experience" | "opinion" {
  const lower = `${text} ${tags.join(" ")}`.toLowerCase();
  if (
    tags.includes("opinion") ||
    /\b(prefer|favorite|favourite|like|dislike|always|never|allergic|allergy|must)\b/.test(lower) ||
    /(කැමති|අසාත්මික|විරුද්ධ|விருப்பம்|ஒவ்வாமை)/.test(lower)
  ) {
    return "opinion";
  }
  if (tags.includes("auto-learned") || tags.includes("conversation-turn")) {
    return "experience";
  }
  return "world";
}

interface ExtractedProfileFact {
  key: string;
  value: string;
  kind: "static" | "dynamic";
}

function extractSupermemoryFacts(text: string, tags: string[]): ExtractedProfileFact[] {
  const clean = text.normalize("NFC").trim();
  if (!clean) return [];
  const facts: ExtractedProfileFact[] = [];

  const patterns: { regex: RegExp; key: string; kind: "static" | "dynamic" }[] = [
    { regex: /\b(?:my name is|i am|call me)\s+([A-Za-z][A-Za-z .-]{1,40})/i, key: "user_name", kind: "static" },
    { regex: /\b(?:allergic to|allergy to)\s+([^.,;!\n]{2,50})/i, key: "allergy", kind: "static" },
    { regex: /\b(?:prefer|speak|use)\s+(sinhala|tamil|english|jaffna\s*tamil)\b/i, key: "preferred_language", kind: "static" },
    { regex: /\b(?:i live in|i am from|location is|ward)\s+([^.,;!\n]{2,45})/i, key: "location_context", kind: "static" },
    { regex: /මගේ නම\s+([^\s.,!]{2,30})/i, key: "user_name", kind: "static" },
    { regex: /என் பெயர்\s+([^\s.,!]{2,30})/i, key: "user_name", kind: "static" },
  ];

  for (const p of patterns) {
    const m = clean.match(p.regex);
    if (m?.[1]) {
      facts.push({ key: p.key, value: m[1].trim(), kind: p.kind });
    }
  }

  if (facts.length === 0) {
    const isDurable =
      tags.some((t) => ["allergy", "medical", "preference", "pinned", "manual"].includes(t.toLowerCase())) ||
      /\b(remember|note|always|prefer|rule|important|name|hospital|clinic|doctor)\b/i.test(clean);
    facts.push({
      key: isDurable
        ? `note_${crypto.createHash("sha1").update(clean.toLowerCase().slice(0, 48)).digest("hex").slice(0, 8)}`
        : "recent_topic",
      value: clean.slice(0, 220),
      kind: isDurable ? "static" : "dynamic",
    });
  }

  return facts;
}

/**
 * Unified 100% Free MIT Memory Engine Manager supporting:
 * 1) OpenViking (URI filesystem + LanceDB hybrid RAG)
 * 2) Hindsight (`vectorize-io/hindsight` MIT — Banks, Retain, 4-way TEMPR RRF Recall & Reflect)
 * 3) Supermemory (`supermemoryai/supermemory` MIT local architecture — Namespaced Graph + Static/Dynamic Profile + Superseding)
 */
export class MemoryEngineManager {
  private readonly db: DatabaseSync;
  private activeEngine: MemoryEngineId;
  private mode: MemoryEngineMode;
  private externalUrls: Record<MemoryEngineId, string>;
  private apiKeys: Partial<Record<MemoryEngineId, string>>;
  private namespace: string;
  private lastExternalHealthy = false;

  constructor(
    dbDir: string,
    private readonly embeddings: EmbeddingProvider,
    initialConfig?: Partial<MemoryEngineRuntimeConfig>
  ) {
    this.db = new DatabaseSync(path.join(dbDir, "memory-engines.db"));
    this.initSchema();

    const persisted = this.loadPersistedConfig();
    const envEngine = (process.env.MEMORY_ENGINE ?? "").toLowerCase();
    const validEngine: MemoryEngineId | undefined =
      envEngine === "openviking" || envEngine === "hindsight" || envEngine === "supermemory"
        ? envEngine
        : undefined;

    this.apiKeys = {
      openviking: process.env.OPENVIKING_API_KEY?.trim() || undefined,
      hindsight: process.env.HINDSIGHT_API_KEY?.trim() || undefined,
      supermemory: process.env.SUPERMEMORY_API_KEY?.trim() || undefined,
    };
    const supermemoryEnvKey = this.apiKeys.supermemory;

    this.activeEngine = initialConfig?.engine ?? persisted?.engine ?? validEngine ?? "openviking";
    const envMode = (process.env.MEMORY_ENGINE_MODE ?? "").toLowerCase();
    this.mode =
      initialConfig?.mode ??
      persisted?.mode ??
      (envMode === "external_local"
        ? "external_local"
        : envMode === "embedded"
          ? "embedded"
          : this.activeEngine === "supermemory" && supermemoryEnvKey
            ? "external_local"
            : "embedded");

    const defaultSupermemoryUrl =
      supermemoryEnvKey && !process.env.SUPERMEMORY_URL?.trim()
        ? MEMORY_ENGINE_CATALOG.supermemory.defaultCloudUrl ??
          "https://api.supermemory.ai"
        : MEMORY_ENGINE_CATALOG.supermemory.defaultExternalUrl;

    this.externalUrls = {
      openviking:
        validateExternalEndpointUrl(
          persisted?.externalUrls?.openviking ?? process.env.OPENVIKING_EXTERNAL_URL
        ) || MEMORY_ENGINE_CATALOG.openviking.defaultExternalUrl,
      hindsight:
        validateExternalEndpointUrl(
          persisted?.externalUrls?.hindsight ?? process.env.HINDSIGHT_URL
        ) || MEMORY_ENGINE_CATALOG.hindsight.defaultExternalUrl,
      supermemory:
        validateExternalEndpointUrl(
          persisted?.externalUrls?.supermemory ?? process.env.SUPERMEMORY_URL
        ) || defaultSupermemoryUrl,
    };

    if (initialConfig?.externalUrl) {
      this.externalUrls[this.activeEngine] = validateExternalEndpointUrl(
        initialConfig.externalUrl
      );
    }
    if (initialConfig?.apiKey?.trim()) {
      this.apiKeys[this.activeEngine] = initialConfig.apiKey.trim();
    }
    this.namespace = normalizeNamespace(
      initialConfig?.namespace ?? persisted?.namespace ?? process.env.SUPERMEMORY_NAMESPACE
    );

    this.persistConfig();
  }

  private initSchema(): void {
    this.db.exec(`
      PRAGMA journal_mode = WAL;

      CREATE TABLE IF NOT EXISTS engine_config (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        engine TEXT NOT NULL,
        mode TEXT NOT NULL,
        urls_json TEXT NOT NULL,
        namespace TEXT NOT NULL DEFAULT 'default',
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS hindsight_units (
        unit_id TEXT PRIMARY KEY,
        bank_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        content TEXT NOT NULL,
        entities_json TEXT NOT NULL DEFAULT '[]',
        tags_json TEXT NOT NULL DEFAULT '[]',
        session_id TEXT NOT NULL,
        source_ref TEXT NOT NULL DEFAULT '',
        event_time INTEGER NOT NULL,
        vector_json TEXT NOT NULL DEFAULT '[]'
      );
      CREATE INDEX IF NOT EXISTS idx_hs_bank_time
        ON hindsight_units(bank_id, event_time DESC);

      CREATE TABLE IF NOT EXISTS hindsight_observations (
        obs_id TEXT PRIMARY KEY,
        bank_id TEXT NOT NULL,
        summary TEXT NOT NULL,
        supporting_unit_ids_json TEXT NOT NULL DEFAULT '[]',
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS supermemory_profiles (
        fact_id TEXT PRIMARY KEY,
        namespace TEXT NOT NULL,
        fact_key TEXT NOT NULL,
        fact_value TEXT NOT NULL,
        kind TEXT NOT NULL,
        confidence REAL NOT NULL DEFAULT 0.9,
        active INTEGER NOT NULL DEFAULT 1,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sm_ns_active
        ON supermemory_profiles(namespace, active, updated_at DESC);

      CREATE TABLE IF NOT EXISTS supermemory_edges (
        edge_id TEXT PRIMARY KEY,
        namespace TEXT NOT NULL,
        from_id TEXT NOT NULL,
        to_id TEXT NOT NULL,
        relation TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
    `);
    try {
      this.db.exec(
        `ALTER TABLE engine_config ADD COLUMN namespace TEXT NOT NULL DEFAULT 'default'`
      );
    } catch {
      // Column already exists on initialized databases.
    }
  }

  private loadPersistedConfig(): {
    engine?: MemoryEngineId;
    mode?: MemoryEngineMode;
    externalUrls?: Partial<Record<MemoryEngineId, string>>;
    namespace?: string;
  } | null {
    const row = this.db
      .prepare("SELECT engine, mode, urls_json, namespace FROM engine_config WHERE id = 1")
      .get() as
      | { engine: string; mode: string; urls_json: string; namespace?: string }
      | undefined;
    if (!row) return null;
    const engine: MemoryEngineId =
      row.engine === "hindsight" || row.engine === "supermemory" ? row.engine : "openviking";
    const mode: MemoryEngineMode =
      row.mode === "external_local" ? "external_local" : "embedded";
    return {
      engine,
      mode,
      externalUrls: safeJsonParse<Partial<Record<MemoryEngineId, string>>>(row.urls_json, {}),
      namespace: normalizeNamespace(row.namespace),
    };
  }

  private persistConfig(): void {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO engine_config (id, engine, mode, urls_json, namespace, updated_at)
         VALUES (1, ?, ?, ?, ?, ?)`
      )
      .run(
        this.activeEngine,
        this.mode,
        JSON.stringify(this.externalUrls),
        this.namespace,
        Date.now()
      );
  }

  private buildAuthHeaders(
    engine: MemoryEngineId,
    apiKeyOverride?: string
  ): Record<string, string> {
    const key = apiKeyOverride?.trim() || this.apiKeys[engine];
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (key) {
      headers.Authorization = `Bearer ${key}`;
    }
    return headers;
  }

  getConfig(): MemoryEngineRuntimeConfig & {
    externalUrls: Record<MemoryEngineId, string>;
    externalConnected: boolean;
    hasApiKey: boolean;
    namespace: string;
  } {
    return {
      engine: this.activeEngine,
      mode: this.mode,
      externalUrl: this.externalUrls[this.activeEngine],
      externalUrls: { ...this.externalUrls },
      externalConnected: this.mode === "external_local" ? this.lastExternalHealthy : true,
      hasApiKey: Boolean(this.apiKeys[this.activeEngine]),
      namespace: this.namespace,
    };
  }

  async setConfig(next: Partial<MemoryEngineRuntimeConfig>): Promise<
    MemoryEngineRuntimeConfig & {
      externalUrls: Record<MemoryEngineId, string>;
      externalConnected: boolean;
      hasApiKey: boolean;
      namespace: string;
    }
  > {
    if (next.engine) {
      this.activeEngine = next.engine;
    }
    if (next.mode) {
      this.mode = next.mode;
    }
    if (next.externalUrl !== undefined) {
      const clean = validateExternalEndpointUrl(next.externalUrl);
      this.externalUrls[this.activeEngine] =
        clean || MEMORY_ENGINE_CATALOG[this.activeEngine].defaultExternalUrl;
    }
    if (next.namespace !== undefined) {
      this.namespace = normalizeNamespace(next.namespace);
    }
    if (next.apiKey !== undefined) {
      const trimmedKey = next.apiKey.trim();
      if (trimmedKey) {
        this.apiKeys[this.activeEngine] = trimmedKey;
      }
    }
    this.persistConfig();
    if (this.mode === "external_local") {
      await this.testExternalConnection(
        this.externalUrls[this.activeEngine],
        this.activeEngine,
        next.apiKey,
        this.namespace
      );
    } else {
      this.lastExternalHealthy = false;
    }
    return this.getConfig();
  }

  async testExternalConnection(
    urlOverride?: string,
    engineOverride?: MemoryEngineId,
    apiKeyOverride?: string,
    namespaceOverride?: string
  ): Promise<{ ok: boolean; url: string; latencyMs: number; detail: string }> {
    const engine = engineOverride ?? this.activeEngine;
    const url =
      validateExternalEndpointUrl(urlOverride) || this.externalUrls[engine];
    const ns = normalizeNamespace(namespaceOverride ?? this.namespace);
    const effectiveKey = apiKeyOverride?.trim() || this.apiKeys[engine];

    if (engine === "supermemory" && isSupermemoryCloudUrl(url) && !effectiveKey) {
      if (engine === this.activeEngine) {
        this.lastExternalHealthy = false;
      }
      return {
        ok: false,
        url,
        latencyMs: 0,
        detail:
          "Supermemory API key required for api.supermemory.ai. Built-in MIT embedded engine remains active.",
      };
    }

    const start = performance.now();
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      resolveExternalTimeoutMs(url, 1500, 4500)
    );

    try {
      const headers = this.buildAuthHeaders(engine, effectiveKey);
      let res: Response;
      if (engine === "supermemory") {
        res = await fetch(`${url}/ns/${encodeURIComponent(ns)}/profile`, {
          method: "POST",
          headers,
          signal: controller.signal,
          body: JSON.stringify({}),
        });
        if (!isSupermemoryCloudUrl(url) && (res.status === 404 || res.status === 405)) {
          res = await fetch(`${url}/health`, {
            headers,
            signal: controller.signal,
          });
        }
      } else {
        res = await fetch(`${url}/health`, {
          headers,
          signal: controller.signal,
        });
      }

      const latencyMs = Math.round(performance.now() - start);
      const ok = engine === "supermemory" ? res.ok : res.ok || (!effectiveKey && res.status < 500);
      if (engine === this.activeEngine) {
        this.lastExternalHealthy = ok;
      }
      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          url,
          latencyMs,
          detail: `Unauthorized (${res.status}): invalid or rejected API key.`,
        };
      }
      return {
        ok,
        url,
        latencyMs,
        detail: ok
          ? `Connected (${res.status}) in ${latencyMs}ms${engine === "supermemory" ? ` [ns: ${ns}]` : ""}`
          : `Server responded HTTP ${res.status}`,
      };
    } catch (err) {
      if (engine === this.activeEngine) {
        this.lastExternalHealthy = false;
      }
      return {
        ok: false,
        url,
        latencyMs: Math.round(performance.now() - start),
        detail:
          err instanceof Error
            ? `Unreachable (${err.message}). Built-in MIT embedded engine remains active.`
            : "Unreachable. Built-in MIT embedded engine remains active.",
      };
    } finally {
      clearTimeout(timer);
    }
  }

  // ===========================================================================
  // Retention & Indexing Hooks (Keep OpenViking / Hindsight / Supermemory in sync)
  // ===========================================================================
  async onMemorySaved(input: RawEngineMemoryInput, precomputedVector?: number[]): Promise<void> {
    const fullText = `${input.title}: ${input.content}`.trim();
    const entities = extractEntities(fullText);
    const kind = classifyHindsightKind(fullText, input.tags);
    const vec = precomputedVector ?? (await this.embeddings.embed(fullText));

    // 1. Hindsight retain unit + update observation model
    this.db
      .prepare(
        `INSERT OR REPLACE INTO hindsight_units
         (unit_id, bank_id, kind, content, entities_json, tags_json, session_id, source_ref, event_time, vector_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.memoryId,
        "default",
        kind,
        fullText,
        JSON.stringify(entities),
        JSON.stringify(input.tags),
        input.sessionId,
        input.memoryId,
        input.timestamp,
        JSON.stringify(vec)
      );
    this.updateHindsightObservations("default", fullText, input.memoryId, entities);

    // 2. Supermemory graph + profile extraction with superseding
    this.ingestSupermemoryFacts(
      this.namespace,
      input.memoryId,
      fullText,
      input.tags,
      input.timestamp
    );

    // 3. Optional External MIT / Cloud server forwarding (non-blocking best-effort)
    if (this.mode === "external_local") {
      void this.forwardExternalRetention(fullText, input.sessionId, input.tags, input.memoryId);
    }
  }

  async onTurnAppended(input: RawEngineTurnInput): Promise<void> {
    const content = `User (${input.srcLang}): ${input.rawText} -> Assistant (${input.tgtLang}): ${input.replyText}`;
    const entities = extractEntities(`${input.rawText} ${input.replyText}`);
    const vec = await this.embeddings.embed(content);

    this.db
      .prepare(
        `INSERT OR REPLACE INTO hindsight_units
         (unit_id, bank_id, kind, content, entities_json, tags_json, session_id, source_ref, event_time, vector_json)
         VALUES (?, ?, 'experience', ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `turn_${input.turnId}`,
        "default",
        content,
        JSON.stringify(entities),
        JSON.stringify([input.interactionMode ?? "conversation", input.srcLang, input.tgtLang]),
        input.sessionId,
        input.turnId,
        input.timestamp,
        JSON.stringify(vec)
      );

    this.ingestSupermemoryFacts(
      this.namespace,
      `turn_${input.turnId}`,
      input.rawText,
      [input.interactionMode ?? "conversation"],
      input.timestamp
    );

    if (this.mode === "external_local") {
      void this.forwardExternalRetention(
        content,
        input.sessionId,
        [input.srcLang, input.tgtLang],
        `turn_${input.turnId}`
      );
    }
  }

  async onKnowledgeIngested(input: RawEngineDocInput): Promise<void> {
    const summary = `Document [${input.sourceName}]: ${input.preview}`;
    const entities = extractEntities(summary);
    const vec = await this.embeddings.embed(summary);

    this.db
      .prepare(
        `INSERT OR REPLACE INTO hindsight_units
         (unit_id, bank_id, kind, content, entities_json, tags_json, session_id, source_ref, event_time, vector_json)
         VALUES (?, ?, 'world', ?, ?, '["knowledge"]', 'global', ?, ?, ?)`
      )
      .run(
        `doc_${input.sourceId}`,
        "default",
        summary,
        JSON.stringify(entities),
        input.sourceId,
        input.timestamp,
        JSON.stringify(vec)
      );

    this.db
      .prepare(
        `INSERT OR REPLACE INTO supermemory_edges (edge_id, namespace, from_id, to_id, relation, created_at)
         VALUES (?, ?, ?, ?, 'derived_from', ?)`
      )
      .run(
        `edge_${input.sourceId}`,
        this.namespace,
        `doc_${input.sourceId}`,
        input.sourceId,
        input.timestamp
      );

    if (this.mode === "external_local") {
      void this.forwardExternalRetention(
        summary,
        "knowledge",
        ["knowledge", input.sourceName],
        `doc_${input.sourceId}`
      );
    }
  }

  private updateHindsightObservations(
    bankId: string,
    text: string,
    unitId: string,
    entities: string[]
  ): void {
    if (entities.length === 0 && text.length < 24) return;
    const obsId =
      entities.length > 0
        ? `obs_${crypto.createHash("sha1").update(`${bankId}:${entities[0]!.toLowerCase()}`).digest("hex").slice(0, 10)}`
        : `obs_${crypto.createHash("sha1").update(text.slice(0, 40)).digest("hex").slice(0, 10)}`;

    const existing = this.db
      .prepare("SELECT supporting_unit_ids_json FROM hindsight_observations WHERE obs_id = ?")
      .get(obsId) as { supporting_unit_ids_json: string } | undefined;

    const unitIds = new Set<string>(
      safeJsonParse<string[]>(existing?.supporting_unit_ids_json, [])
    );
    unitIds.add(unitId);

    const lead = entities.length > 0 ? `[${entities.slice(0, 3).join(", ")}] ` : "";
    const summary = `${lead}${text.slice(0, 180)}`;

    this.db
      .prepare(
        `INSERT OR REPLACE INTO hindsight_observations
         (obs_id, bank_id, summary, supporting_unit_ids_json, updated_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(obsId, bankId, summary, JSON.stringify(Array.from(unitIds)), Date.now());
  }

  private ingestSupermemoryFacts(
    namespace: string,
    sourceRef: string,
    text: string,
    tags: string[],
    timestamp: number
  ): void {
    const facts = extractSupermemoryFacts(text, tags);
    for (const f of facts) {
      // Contradiction / superseding check on matching semantic key
      const previous = this.db
        .prepare(
          `SELECT fact_id, fact_value FROM supermemory_profiles
           WHERE namespace = ? AND fact_key = ? AND active = 1`
        )
        .all(namespace, f.key) as { fact_id: string; fact_value: string }[];

      const factId = `sm_${crypto.randomUUID().slice(0, 12)}`;
      let supersededPrev = false;

      for (const prev of previous) {
        if (prev.fact_value.toLowerCase() === f.value.toLowerCase()) {
          // Reinforce existing identical fact timestamp
          this.db
            .prepare("UPDATE supermemory_profiles SET updated_at = ? WHERE fact_id = ?")
            .run(timestamp, prev.fact_id);
          return;
        }
        // Only supersede structured single-slot attributes or recent_topic slot
        if (f.kind === "dynamic" || !f.key.startsWith("note_")) {
          this.db
            .prepare("UPDATE supermemory_profiles SET active = 0 WHERE fact_id = ?")
            .run(prev.fact_id);
          this.db
            .prepare(
              `INSERT INTO supermemory_edges (edge_id, namespace, from_id, to_id, relation, created_at)
               VALUES (?, ?, ?, ?, 'supersedes', ?)`
            )
            .run(`edge_${crypto.randomUUID().slice(0, 10)}`, namespace, factId, prev.fact_id, timestamp);
          supersededPrev = true;
        }
      }

      this.db
        .prepare(
          `INSERT INTO supermemory_profiles
           (fact_id, namespace, fact_key, fact_value, kind, confidence, active, updated_at)
           VALUES (?, ?, ?, ?, ?, 0.92, 1, ?)`
        )
        .run(factId, namespace, f.key, f.value, f.kind, timestamp);

      if (!supersededPrev) {
        this.db
          .prepare(
            `INSERT INTO supermemory_edges (edge_id, namespace, from_id, to_id, relation, created_at)
             VALUES (?, ?, ?, ?, 'relates_to', ?)`
          )
          .run(`edge_${crypto.randomUUID().slice(0, 10)}`, namespace, factId, sourceRef, timestamp);
      }
    }
  }

  private async forwardExternalRetention(
    content: string,
    sessionId: string,
    tags: string[],
    docId?: string
  ): Promise<void> {
    const url = this.externalUrls[this.activeEngine];
    if (
      this.activeEngine === "supermemory" &&
      isSupermemoryCloudUrl(url) &&
      !this.apiKeys.supermemory
    ) {
      this.lastExternalHealthy = false;
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      resolveExternalTimeoutMs(url, 1500, 3500)
    );
    try {
      const headers = this.buildAuthHeaders(this.activeEngine);
      if (this.activeEngine === "hindsight") {
        const res = await fetch(`${url}/v1/default/banks/default/memories`, {
          method: "POST",
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            items: [{ content, context: sessionId, metadata: { tags } }],
          }),
        });
        this.lastExternalHealthy = res.ok;
      } else if (this.activeEngine === "supermemory") {
        const ns = encodeURIComponent(this.namespace);
        const res = await fetch(`${url}/ns/${ns}/document`, {
          method: "POST",
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            content,
            ...(docId ? { id: docId } : {}),
            metadata: {
              sessionId,
              tags: tags.join(", "),
              source: "voice-rag-bot",
            },
          }),
        });
        this.lastExternalHealthy = res.ok;
      }
    } catch {
      this.lastExternalHealthy = false;
    } finally {
      clearTimeout(timer);
    }
  }

  // ===========================================================================
  // Engine-Specific Context Enrichment (OpenViking / Hindsight TEMPR / Supermemory Profile)
  // ===========================================================================
  async enrichContext(params: {
    queryText: string;
    queryVector: number[];
    sessionId: string;
    baseResult: RetrieveContextResult;
    overrideEngine?: MemoryEngineId;
  }): Promise<RetrieveContextResult> {
    const engine = params.overrideEngine ?? this.activeEngine;

    if (engine === "openviking") {
      return {
        ...params.baseResult,
        engine_used: "openviking",
        external_connected: this.mode === "external_local" ? this.lastExternalHealthy : true,
      };
    }

    if (engine === "hindsight") {
      return this.runHindsightTemprRecall(params);
    }

    return this.runSupermemoryHybridRecall(params);
  }

  private async runHindsightTemprRecall(params: {
    queryText: string;
    queryVector: number[];
    sessionId: string;
    baseResult: RetrieveContextResult;
  }): Promise<RetrieveContextResult> {
    const units = this.db
      .prepare(
        `SELECT unit_id, bank_id, kind, content, entities_json, tags_json, session_id, source_ref, event_time, vector_json
         FROM hindsight_units
         WHERE bank_id = 'default'
         ORDER BY event_time DESC
         LIMIT 200`
      )
      .all() as unknown as HindsightUnitRow[];

    const qTokens = normalizeTokens(params.queryText);
    const qEntities = new Set(extractEntities(params.queryText).map((e) => e.toLowerCase()));
    const now = Date.now();

    interface ScoredUnit {
      row: HindsightUnitRow;
      sem: number;
      bm25: number;
      entity: number;
      temporal: number;
      rrf: number;
    }

    const scored: ScoredUnit[] = units.map((row) => {
      const vec = safeJsonParse<number[]>(row.vector_json, []);
      const ents = safeJsonParse<string[]>(row.entities_json, []);
      const sem = cosineSim(params.queryVector, vec);
      const bm25 = lexicalOverlap(qTokens, row.content);
      let entHits = 0;
      for (const e of ents) {
        if (qEntities.has(e.toLowerCase())) entHits++;
      }
      const entity = qEntities.size > 0 ? entHits / qEntities.size : 0;
      const ageHours = Math.max(0, (now - row.event_time) / 3_600_000);
      const temporal = Math.exp(-ageHours / 72);
      return { row, sem, bm25, entity, temporal, rrf: 0 };
    });

    // Compute 4-way Reciprocal Rank Fusion (TEMPR)
    const addRrfRanks = (getter: (u: ScoredUnit) => number) => {
      const sorted = [...scored].sort((a, b) => getter(b) - getter(a));
      sorted.forEach((item, idx) => {
        if (getter(item) > 0.01) {
          item.rrf += 1 / (60 + idx + 1);
        }
      });
    };
    addRrfRanks((u) => u.sem);
    addRrfRanks((u) => u.bm25);
    addRrfRanks((u) => u.entity);
    addRrfRanks((u) => u.temporal);

    scored.sort((a, b) => b.rrf - a.rrf);

    const observations = this.db
      .prepare(
        `SELECT summary FROM hindsight_observations
         WHERE bank_id = 'default'
         ORDER BY updated_at DESC
         LIMIT 5`
      )
      .all() as { summary: string }[];

    const reflectiveInsights: string[] = [];
    for (const u of scored.slice(0, 3)) {
      if (u.rrf > 0.02) {
        reflectiveInsights.push(`[${u.row.kind}] ${u.row.content.slice(0, 180)}`);
      }
    }
    for (const obs of observations.slice(0, 2)) {
      if (!reflectiveInsights.some((r) => r.includes(obs.summary.slice(0, 40)))) {
        reflectiveInsights.push(`[observation] ${obs.summary}`);
      }
    }

    // Optional external Hindsight MIT REST recall + reflect
    let externalConnected = this.mode !== "external_local";
    if (this.mode === "external_local") {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 900);
        const url = this.externalUrls.hindsight;
        const res = await fetch(`${url}/v1/default/banks/default/memories/recall`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({ query: params.queryText, max_tokens: 800 }),
        });
        clearTimeout(timer);
        if (res.ok) {
          externalConnected = true;
          this.lastExternalHealthy = true;
          const json = (await res.json()) as {
            results?: { type?: string; text?: string }[];
          };
          for (const item of (json.results ?? []).slice(0, 3)) {
            if (item.text) {
              reflectiveInsights.unshift(`[hindsight-remote:${item.type ?? "fact"}] ${item.text}`);
            }
          }
        }
      } catch {
        this.lastExternalHealthy = false;
        externalConnected = false;
      }
    }

    // Inject top recalled opinion/world memories not already in baseResult.memory_matches
    const existingIds = new Set(params.baseResult.memory_matches.map((m) => m.memory_id));
    const augmentedMemories: MemoryRecord[] = [...params.baseResult.memory_matches];
    for (const item of scored) {
      if (augmentedMemories.length >= 5) break;
      if (
        item.row.kind !== "world" &&
        item.rrf >= 0.03 &&
        !existingIds.has(item.row.unit_id) &&
        item.row.unit_id.startsWith("mem_")
      ) {
        existingIds.add(item.row.unit_id);
        augmentedMemories.push({
          memory_id: item.row.unit_id,
          session_id: item.row.session_id,
          uri: `hindsight://banks/default/${item.row.kind}/${item.row.unit_id}`,
          title: `Hindsight ${item.row.kind}`,
          content: item.row.content,
          tags: safeJsonParse<string[]>(item.row.tags_json, []),
          timestamp: item.row.event_time,
        });
      }
    }

    return {
      ...params.baseResult,
      memory_matches: augmentedMemories,
      engine_used: "hindsight",
      external_connected: externalConnected,
      reflective_insights: reflectiveInsights.slice(0, 5),
      uris_queried: [
        ...params.baseResult.uris_queried,
        "hindsight://banks/default/recall-tempr",
        "hindsight://banks/default/reflect",
      ],
    };
  }

  private async runSupermemoryHybridRecall(params: {
    queryText: string;
    queryVector: number[];
    sessionId: string;
    baseResult: RetrieveContextResult;
  }): Promise<RetrieveContextResult> {
    const activeFacts = this.db
      .prepare(
        `SELECT fact_id, namespace, fact_key, fact_value, kind, confidence, active, updated_at
         FROM supermemory_profiles
         WHERE (namespace = ? OR namespace = 'default') AND active = 1
         ORDER BY updated_at DESC
         LIMIT 25`
      )
      .all(this.namespace) as unknown as SupermemoryProfileRow[];

    const staticFacts = activeFacts
      .filter((f) => f.kind === "static")
      .slice(0, 8)
      .map((f) => `${f.fact_key}: ${f.fact_value}`);
    const dynamicFacts = activeFacts
      .filter((f) => f.kind === "dynamic")
      .slice(0, 4)
      .map((f) => f.fact_value);

    const profileParts: string[] = [];
    if (staticFacts.length > 0) profileParts.push(`Static Profile: ${staticFacts.join("; ")}`);
    if (dynamicFacts.length > 0) profileParts.push(`Dynamic Context: ${dynamicFacts.join("; ")}`);
    let profileSummary = profileParts.join(" | ");

    let externalConnected = this.mode !== "external_local";
    const remoteInsights: string[] = [];
    const localInsights: string[] = [];

    // Filter out any old memories whose linked fact was superseded in Supermemory graph
    const supersededRows = this.db
      .prepare(
        `SELECT DISTINCT e2.to_id
         FROM supermemory_edges e1
         JOIN supermemory_edges e2 ON e2.from_id = e1.to_id AND e2.relation = 'relates_to'
         WHERE (e1.namespace = ? OR e1.namespace = 'default') AND e1.relation = 'supersedes'`
      )
      .all(this.namespace) as { to_id: string }[];
    const supersededSet = new Set(supersededRows.map((r) => r.to_id));

    for (const f of staticFacts.slice(0, 3)) {
      localInsights.push(`[profile:static] ${f}`);
    }

    if (this.mode === "external_local") {
      const url = this.externalUrls.supermemory;
      const canQueryExternal =
        !isSupermemoryCloudUrl(url) || Boolean(this.apiKeys.supermemory);
      if (canQueryExternal) {
        try {
          const controller = new AbortController();
          const timer = setTimeout(
            () => controller.abort(),
            resolveExternalTimeoutMs(url, 900, 2400)
          );
          const ns = encodeURIComponent(this.namespace);
          const headers = this.buildAuthHeaders("supermemory");
          const [profAttempt, searchAttempt] = await Promise.allSettled([
            fetch(`${url}/ns/${ns}/profile`, {
              method: "POST",
              headers,
              signal: controller.signal,
              body: JSON.stringify({}),
            }),
            fetch(`${url}/ns/${ns}/search`, {
              method: "POST",
              headers,
              signal: controller.signal,
              body: JSON.stringify({
                query: params.queryText,
                searchMode: "hybrid",
                limit: 5,
              }),
            }),
          ]);
          clearTimeout(timer);

          const extractFactText = (
            entry: string | { memory?: string; content?: string }
          ): string =>
            typeof entry === "string" ? entry : (entry.memory ?? entry.content ?? "");

          if (profAttempt.status === "fulfilled" && profAttempt.value.ok) {
            externalConnected = true;
            this.lastExternalHealthy = true;
            const pj = (await profAttempt.value.json()) as {
              profile?: {
                static?: Array<string | { memory?: string; content?: string }>;
                dynamic?: Array<string | { memory?: string; content?: string }>;
              };
              static?: Array<string | { memory?: string; content?: string }>;
              dynamic?: Array<string | { memory?: string; content?: string }>;
            };
            const staticList = (pj.profile?.static ?? pj.static ?? [])
              .map(extractFactText)
              .filter(Boolean);
            const dynamicList = (pj.profile?.dynamic ?? pj.dynamic ?? [])
              .map(extractFactText)
              .filter(Boolean);
            const remoteParts: string[] = [];
            if (staticList.length) {
              remoteParts.push(`Remote Static: ${staticList.slice(0, 5).join("; ")}`);
            }
            if (dynamicList.length) {
              remoteParts.push(`Remote Dynamic: ${dynamicList.slice(0, 3).join("; ")}`);
            }
            if (remoteParts.length > 0) {
              profileSummary = profileSummary
                ? `${remoteParts.join(" | ")} | ${profileSummary}`
                : remoteParts.join(" | ");
            }
          }

          if (searchAttempt.status === "fulfilled" && searchAttempt.value.ok) {
            externalConnected = true;
            this.lastExternalHealthy = true;
            const sj = (await searchAttempt.value.json()) as {
              results?: { content?: string; memory?: string; chunk?: string }[];
            };
            for (const item of (sj.results ?? []).slice(0, 4)) {
              const txt = item.memory ?? item.chunk ?? item.content;
              if (txt) {
                remoteInsights.push(`[supermemory-remote] ${txt.slice(0, 200)}`);
              }
            }
          }

          if (!externalConnected) {
            this.lastExternalHealthy = false;
          }
        } catch {
          this.lastExternalHealthy = false;
          externalConnected = false;
        }
      } else {
        this.lastExternalHealthy = false;
        externalConnected = false;
      }
    }

    const graphInsights = [...remoteInsights, ...localInsights];

    return {
      ...params.baseResult,
      memory_matches: params.baseResult.memory_matches.filter(
        (m) => !supersededSet.has(m.memory_id)
      ),
      engine_used: "supermemory",
      external_connected: externalConnected,
      profile_summary: profileSummary || undefined,
      reflective_insights: graphInsights.slice(0, 6),
      uris_queried: [
        ...params.baseResult.uris_queried,
        `supermemory://ns/${this.namespace}/profile`,
        `supermemory://ns/${this.namespace}/graph`,
      ],
    };
  }

  getInsights(): MemoryEngineInsights {
    const hsUnitsRaw = this.db
      .prepare(
        `SELECT unit_id, kind, content, entities_json, event_time
         FROM hindsight_units
         ORDER BY event_time DESC
         LIMIT 20`
      )
      .all() as {
      unit_id: string;
      kind: "world" | "experience" | "opinion" | "observation";
      content: string;
      entities_json: string;
      event_time: number;
    }[];

    const hindsightUnits: HindsightUnitSummary[] = hsUnitsRaw.map((u) => ({
      unitId: u.unit_id,
      kind: u.kind,
      content: u.content,
      entities: safeJsonParse<string[]>(u.entities_json, []),
      timestamp: u.event_time,
    }));

    const obsRows = this.db
      .prepare("SELECT summary FROM hindsight_observations ORDER BY updated_at DESC LIMIT 8")
      .all() as { summary: string }[];

    const activeFacts = this.db
      .prepare(
        `SELECT fact_key, fact_value, kind, updated_at
         FROM supermemory_profiles
         WHERE (namespace = ? OR namespace = 'default') AND active = 1
         ORDER BY updated_at DESC
         LIMIT 24`
      )
      .all(this.namespace) as {
      fact_key: string;
      fact_value: string;
      kind: "static" | "dynamic";
      updated_at: number;
    }[];

    const edgeCountRow = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM supermemory_edges")
      .get() as { cnt: number };
    const supersededCountRow = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM supermemory_edges WHERE relation = 'supersedes'")
      .get() as { cnt: number };

    const supermemoryProfile: SupermemoryProfileSnapshot = {
      namespace: this.namespace,
      staticFacts: activeFacts
        .filter((f) => f.kind === "static")
        .map((f) => `${f.fact_key}: ${f.fact_value}`),
      dynamicContext: activeFacts
        .filter((f) => f.kind === "dynamic")
        .map((f) => f.fact_value),
      graphEdgeCount: Number(edgeCountRow.cnt ?? 0),
      supersededCount: Number(supersededCountRow.cnt ?? 0),
      updatedAt: activeFacts[0]?.updated_at ?? Date.now(),
    };

    return {
      activeEngine: this.activeEngine,
      mode: this.mode,
      externalUrl: this.externalUrls[this.activeEngine],
      externalConnected: this.mode === "external_local" ? this.lastExternalHealthy : true,
      hindsightUnits,
      hindsightObservations: obsRows.map((o) => o.summary),
      supermemoryProfile,
    };
  }

  purgeSession(sessionId: string): void {
    this.db.prepare("DELETE FROM hindsight_units WHERE session_id = ?").run(sessionId);
  }

  deleteMemory(memoryId: string): void {
    this.db.prepare("DELETE FROM hindsight_units WHERE source_ref = ? OR unit_id = ?").run(memoryId, memoryId);
    this.db.prepare("DELETE FROM supermemory_edges WHERE to_id = ? OR from_id = ?").run(memoryId, memoryId);
  }

  purgeAllData(): void {
    this.db.exec(`
      DELETE FROM hindsight_units;
      DELETE FROM hindsight_observations;
      DELETE FROM supermemory_profiles;
      DELETE FROM supermemory_edges;
    `);
  }

  exportBackupState(): {
    config: BackupMemoryEngineSettingsSnapshot;
    hindsightUnits: BackupHindsightUnitRecord[];
    hindsightObservations: BackupHindsightObservationRecord[];
    supermemoryProfiles: BackupSupermemoryProfileRecord[];
    supermemoryEdges: BackupSupermemoryEdgeRecord[];
  } {
    const hindsightUnits = this.db
      .prepare(
        `SELECT unit_id, bank_id, kind, content, entities_json, tags_json, session_id, source_ref, event_time, vector_json
         FROM hindsight_units`
      )
      .all() as unknown as BackupHindsightUnitRecord[];
    const hindsightObservations = this.db
      .prepare(
        `SELECT obs_id, bank_id, summary, supporting_unit_ids_json, updated_at
         FROM hindsight_observations`
      )
      .all() as unknown as BackupHindsightObservationRecord[];
    const supermemoryProfiles = this.db
      .prepare(
        `SELECT fact_id, namespace, fact_key, fact_value, kind, confidence, active, updated_at
         FROM supermemory_profiles`
      )
      .all() as unknown as BackupSupermemoryProfileRecord[];
    const supermemoryEdges = this.db
      .prepare(
        `SELECT edge_id, namespace, from_id, to_id, relation, created_at
         FROM supermemory_edges`
      )
      .all() as unknown as BackupSupermemoryEdgeRecord[];

    return {
      config: {
        engine: this.activeEngine,
        mode: this.mode,
        externalUrls: { ...this.externalUrls },
        namespace: this.namespace,
      },
      hindsightUnits,
      hindsightObservations,
      supermemoryProfiles,
      supermemoryEdges,
    };
  }

  restoreBackupState(params: {
    mode: BackupRestoreMode;
    restoreSettings: boolean;
    restoreMemory: boolean;
    config?: BackupMemoryEngineSettingsSnapshot | null;
    hindsightUnits?: BackupHindsightUnitRecord[];
    hindsightObservations?: BackupHindsightObservationRecord[];
    supermemoryProfiles?: BackupSupermemoryProfileRecord[];
    supermemoryEdges?: BackupSupermemoryEdgeRecord[];
  }): { hindsightUnitsRestored: number; supermemoryFactsRestored: number } {
    if (params.restoreSettings && params.config) {
      this.activeEngine =
        params.config.engine === "hindsight" || params.config.engine === "supermemory"
          ? params.config.engine
          : "openviking";
      this.mode = params.config.mode === "external_local" ? "external_local" : "embedded";
      if (params.config.externalUrls) {
        for (const eng of ["openviking", "hindsight", "supermemory"] as MemoryEngineId[]) {
          const candidate = params.config.externalUrls[eng];
          if (candidate) {
            this.externalUrls[eng] =
              validateExternalEndpointUrl(candidate) ||
              MEMORY_ENGINE_CATALOG[eng].defaultExternalUrl;
          }
        }
      }
      if (params.config.namespace !== undefined) {
        this.namespace = normalizeNamespace(params.config.namespace);
      }
      this.persistConfig();
    }

    let hindsightUnitsRestored = 0;
    let supermemoryFactsRestored = 0;

    if (!params.restoreMemory) {
      return { hindsightUnitsRestored, supermemoryFactsRestored };
    }

    this.db.exec("BEGIN IMMEDIATE");
    try {
      if (params.mode === "replace") {
        this.purgeAllData();
      }

      const upsertUnit = this.db.prepare(
        `INSERT OR REPLACE INTO hindsight_units
         (unit_id, bank_id, kind, content, entities_json, tags_json, session_id, source_ref, event_time, vector_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const u of params.hindsightUnits ?? []) {
        const kind =
          u.kind === "world" ||
          u.kind === "experience" ||
          u.kind === "opinion" ||
          u.kind === "observation"
            ? u.kind
            : "world";
        upsertUnit.run(
          String(u.unit_id),
          String(u.bank_id || "default"),
          kind,
          String(u.content ?? ""),
          typeof u.entities_json === "string" ? u.entities_json : "[]",
          typeof u.tags_json === "string" ? u.tags_json : "[]",
          String(u.session_id ?? "global"),
          String(u.source_ref ?? ""),
          Number(u.event_time) || Date.now(),
          typeof u.vector_json === "string" ? u.vector_json : "[]"
        );
        hindsightUnitsRestored++;
      }

      const upsertObs = this.db.prepare(
        `INSERT OR REPLACE INTO hindsight_observations
         (obs_id, bank_id, summary, supporting_unit_ids_json, updated_at)
         VALUES (?, ?, ?, ?, ?)`
      );
      for (const o of params.hindsightObservations ?? []) {
        upsertObs.run(
          String(o.obs_id),
          String(o.bank_id || "default"),
          String(o.summary ?? ""),
          typeof o.supporting_unit_ids_json === "string"
            ? o.supporting_unit_ids_json
            : "[]",
          Number(o.updated_at) || Date.now()
        );
      }

      const upsertFact = this.db.prepare(
        `INSERT OR REPLACE INTO supermemory_profiles
         (fact_id, namespace, fact_key, fact_value, kind, confidence, active, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const f of params.supermemoryProfiles ?? []) {
        const kind = f.kind === "static" ? "static" : "dynamic";
        upsertFact.run(
          String(f.fact_id),
          normalizeNamespace(f.namespace),
          String(f.fact_key ?? "fact"),
          String(f.fact_value ?? ""),
          kind,
          typeof f.confidence === "number" ? f.confidence : 0.9,
          f.active ? 1 : 0,
          Number(f.updated_at) || Date.now()
        );
        supermemoryFactsRestored++;
      }

      const upsertEdge = this.db.prepare(
        `INSERT OR REPLACE INTO supermemory_edges
         (edge_id, namespace, from_id, to_id, relation, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const e of params.supermemoryEdges ?? []) {
        upsertEdge.run(
          String(e.edge_id),
          normalizeNamespace(e.namespace),
          String(e.from_id ?? ""),
          String(e.to_id ?? ""),
          String(e.relation ?? "updates"),
          Number(e.created_at) || Date.now()
        );
      }

      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }

    return { hindsightUnitsRestored, supermemoryFactsRestored };
  }

  close(): void {
    this.db.close();
  }
}
