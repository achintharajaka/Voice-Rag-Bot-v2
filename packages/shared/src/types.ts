export type LangCode = "sin_Sinh" | "tam_Taml";
export type DomainMode = "medical" | "legal" | "civic" | "general";
export type DialectHint = "standard" | "jaffna_ta" | "upcountry";
export type ChannelMode = "dual" | "auto";

export interface GlossaryRecord {
  id: string;
  uri: string;
  domain: DomainMode;
  dialect: DialectHint;
  sinhala_term: string;
  tamil_standard: string;
  tamil_dialect: string;
  english_alias: string;
  context_note: string;
  vector?: number[];
}

export interface GlossaryMatchSummary {
  id: string;
  uri: string;
  domain: DomainMode;
  dialect: DialectHint;
  source_term: string;
  target_term: string;
  english_alias: string;
  context_note: string;
  score: number;
  match_type: "hybrid" | "exact" | "vector";
}

export interface SessionTurnRecord {
  turn_id: string;
  session_id: string;
  turn_index: number;
  timestamp: number;
  src_lang: LangCode;
  tgt_lang: LangCode;
  raw_asr_text: string;
  refined_target_text: string;
  applied_glossary_ids: string[];
  vector?: number[];
}

export interface SessionTurnSummary {
  turn_id: string;
  turn_index: number;
  timestamp: number;
  src_lang: LangCode;
  tgt_lang: LangCode;
  raw_asr_text: string;
  refined_target_text: string;
  applied_glossary_ids: string[];
}

export interface RetrieveContextInput {
  session_id: string;
  source_text: string;
  src_lang: LangCode;
  tgt_lang: LangCode;
  domain: DomainMode;
  dialect_hint: DialectHint;
  top_k?: number;
}

export interface RetrieveContextResult {
  glossary_matches: GlossaryMatchSummary[];
  recent_turns: SessionTurnSummary[];
  semantic_turns: SessionTurnSummary[];
  retrieval_ms: number;
  uris_queried: string[];
}

export interface AppendSessionTurnInput {
  session_id: string;
  turn_id: string;
  src_lang: LangCode;
  tgt_lang: LangCode;
  raw_asr_text: string;
  refined_target_text: string;
  applied_glossary_ids: string[];
  timestamp?: number;
}

export type FallbackMode =
  | "none"
  | "mcp_timeout"
  | "llm_timeout"
  | "llm_unavailable"
  | "mcp_and_llm_fallback";

export interface LatencyMetrics {
  turnId: string;
  vadEndpointMs: number;
  asrMs: number;
  mcpMs: number;
  nllbMs: number;
  llmFirstTokenMs: number;
  llmTotalMs: number;
  ttsFirstChunkMs: number;
  ttfaMs: number;
  fallbackMode: FallbackMode;
  timestamp: number;
}

export interface SubsystemHealth {
  vad: boolean;
  mcp: boolean;
  nllb: boolean;
  whisperSi: "ready" | "onnx_fallback" | "offline";
  whisperTa: "ready" | "onnx_fallback" | "offline";
  llm: "ollama" | "llama_cpp" | "fallback_nllb";
  ttsSi: boolean;
  ttsTa: boolean;
}
