export type LangCode = "sin_Sinh" | "tam_Taml" | "eng_Latn";
export type UiLanguage = "en" | "si" | "ta";
export type DomainMode = "medical" | "legal" | "civic" | "general";
export type DialectHint = "standard" | "jaffna_ta" | "upcountry";
export type ChannelMode = "dual" | "auto";
export type VoiceGender = "female" | "male";
export type InteractionMode = "conversation" | "translate";
export type ReplyLanguageMode = "auto" | LangCode;

export type MemoryEngineId = "openviking" | "hindsight" | "supermemory";
export type MemoryEngineMode = "embedded" | "external_local";

export type VoiceTransportId =
  | "livekit"
  | "asterisk"
  | "freeswitch"
  | "opensips"
  | "pipecat"
  | "jambonz"
  | "browser_ws";
export type TelephonyCodec = "opus" | "pcmu" | "pcma" | "pcm16";

export interface VoiceTransportPreset {
  id: VoiceTransportId;
  label: string;
  license: string;
  defaultUrl: string;
  tagline: string;
  description: string;
  features: string[];
  supportsSip: boolean;
}

export interface VoiceTransportRuntimeConfig {
  transport: VoiceTransportId;
  livekitUrl: string;
  livekitApiKey: string;
  livekitApiSecret?: string;
  sipPort: number;
  sipRtpPortRange: string;
  pbxSipDomain: string;
  pbxSipUsername: string;
  pbxSipPassword?: string;
  pbxFallbackExtension: string;
  pipecatUrl: string;
  jambonzWsUrl: string;
  codecPreference?: TelephonyCodec;
  asteriskAudiosocketPort?: number;
  asteriskAriUrl?: string;
  asteriskAriUsername?: string;
  asteriskAriPassword?: string;
  freeswitchEslHost?: string;
  freeswitchEslPort?: number;
  freeswitchEslPassword?: string;
  opensipsMiUrl?: string;
}

export interface VoiceTransportPublicConfig {
  transport: VoiceTransportId;
  livekitUrl: string;
  livekitApiKey: string;
  hasLivekitSecret: boolean;
  livekitSecretHint: string;
  sipPort: number;
  sipRtpPortRange: string;
  pbxSipDomain: string;
  pbxSipUsername: string;
  hasPbxPassword: boolean;
  pbxPasswordHint: string;
  pbxFallbackExtension: string;
  pipecatUrl: string;
  jambonzWsUrl: string;
  codecPreference: TelephonyCodec;
  asteriskAudiosocketPort?: number;
  asteriskAriUrl?: string;
  asteriskAriUsername?: string;
  hasAsteriskAriPassword?: boolean;
  asteriskAriPasswordHint?: string;
  freeswitchEslHost?: string;
  freeswitchEslPort?: number;
  hasFreeswitchEslPassword?: boolean;
  freeswitchEslPasswordHint?: string;
  opensipsMiUrl?: string;
}

export interface VoiceTransportComponentStatus {
  ok: boolean;
  detail: string;
}

export interface VoiceTransportHealth {
  transport: VoiceTransportId;
  connected: boolean;
  livekit: VoiceTransportComponentStatus;
  sipBridge: VoiceTransportComponentStatus;
  pbxRegistered: VoiceTransportComponentStatus;
  endpointUrl: string;
  latencyMs: number;
  activeCalls?: number;
}

export interface CallControlResult {
  ok: boolean;
  action: "transfer" | "hangup" | "dtmf" | "outbound";
  detail: string;
  callId?: string;
  extension?: string;
  digits?: string;
}

export interface MemoryEngineRuntimeConfig {
  engine: MemoryEngineId;
  mode: MemoryEngineMode;
  externalUrl?: string;
  apiKey?: string;
  namespace?: string;
}

export interface MemoryEnginePreset {
  id: MemoryEngineId;
  label: string;
  license: string;
  defaultExternalUrl: string;
  defaultCloudUrl?: string;
  supportsApiKey?: boolean;
  tagline: string;
  description: string;
  features: string[];
}

export interface HindsightUnitSummary {
  unitId: string;
  kind: "world" | "experience" | "opinion" | "observation";
  content: string;
  entities: string[];
  timestamp: number;
}

export interface SupermemoryProfileSnapshot {
  namespace: string;
  staticFacts: string[];
  dynamicContext: string[];
  graphEdgeCount: number;
  supersededCount: number;
  updatedAt: number;
}

export interface MemoryEngineInsights {
  activeEngine: MemoryEngineId;
  mode: MemoryEngineMode;
  externalUrl: string;
  externalConnected: boolean;
  hindsightUnits: HindsightUnitSummary[];
  hindsightObservations: string[];
  supermemoryProfile: SupermemoryProfileSnapshot | null;
}

export type AiProviderId =
  | "ollama"
  | "llama_cpp"
  | "local_nllb"
  | "gemini"
  | "claude"
  | "openai"
  | "grok"
  | "openai_compatible";

export interface AiRuntimeConfig {
  provider: AiProviderId;
  model: string;
  apiKey?: string;
  baseUrl?: string;
  temperature?: number;
}

export interface ProviderPreset {
  id: AiProviderId;
  label: string;
  isLocal: boolean;
  requiresApiKey: boolean;
  defaultBaseUrl?: string;
  defaultModels: string[];
  description: string;
}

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

export interface MemoryRecord {
  memory_id: string;
  session_id: string;
  uri: string;
  title: string;
  content: string;
  tags: string[];
  lang?: LangCode;
  timestamp: number;
}

export type KnowledgeSourceType =
  | "text"
  | "markdown"
  | "csv"
  | "excel"
  | "pdf"
  | "docx"
  | "json"
  | "schema"
  | "sqlite";

export interface KnowledgeDocumentSummary {
  source_id: string;
  source_name: string;
  source_type: KnowledgeSourceType;
  uri: string;
  chunk_count: number;
  created_at: number;
  preview: string;
}

export interface KnowledgeChunkMatch {
  chunk_id: string;
  source_id: string;
  source_name: string;
  source_type: KnowledgeSourceType;
  uri: string;
  content: string;
  score: number;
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
  interaction_mode?: InteractionMode;
  memory_engine?: MemoryEngineId;
}

export interface RetrieveContextResult {
  glossary_matches: GlossaryMatchSummary[];
  knowledge_matches: KnowledgeChunkMatch[];
  memory_matches: MemoryRecord[];
  recent_turns: SessionTurnSummary[];
  semantic_turns: SessionTurnSummary[];
  retrieval_ms: number;
  uris_queried: string[];
  engine_used?: MemoryEngineId;
  external_connected?: boolean;
  profile_summary?: string;
  reflective_insights?: string[];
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
  interaction_mode?: InteractionMode;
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
  providerUsed?: AiProviderId;
  modelUsed?: string;
  timestamp: number;
}

export interface VoiceAvailability {
  female: boolean;
  male: boolean;
}

export interface SubsystemHealth {
  vad: boolean;
  mcp: boolean;
  nllb: boolean;
  whisperSi: "ready" | "onnx_fallback" | "offline";
  whisperTa: "ready" | "onnx_fallback" | "offline";
  whisperEn: "ready" | "shared_multilingual" | "onnx_fallback" | "offline";
  llm: AiProviderId | "fallback_nllb";
  llmOk?: boolean;
  llmProviderConfigured?: AiProviderId;
  llmDetail?: string;
  llmModel?: string;
  ttsSi: boolean;
  ttsTa: boolean;
  ttsEn: boolean;
  ttsVoices: Record<LangCode, VoiceAvailability>;
  asrDetail?: string;
  memoryEngine?: MemoryEngineId;
  memoryEngineMode?: MemoryEngineMode;
  memoryExternalOk?: boolean;
  memoryDetail?: string;
  embeddingsMode?: "bge_m3" | "hashed_fallback";
  voiceTransport?: VoiceTransportId;
  voiceTransportOk?: boolean;
  voiceTransportDetail?: string;
  sipBridgeOk?: boolean;
  pbxRegistered?: boolean;
}

export type AuthProviderKind = "local" | "gmail";
export type UserRole = "superadmin" | "user";

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  authProvider: AuthProviderKind;
  createdAt: number;
  updatedAt: number;
}

export interface AuthSessionResponse {
  token: string;
  user: AuthUser;
  googleOAuthEnabled: boolean;
}

export interface ConversationSessionSummary {
  sessionId: string;
  title: string;
  turnCount: number;
  srcLang: LangCode;
  tgtLang: LangCode;
  createdAt: number;
  updatedAt: number;
}

export interface SavedConversationTurn {
  turnId: string;
  sessionId: string;
  userId: string;
  srcLang: LangCode;
  tgtLang: LangCode;
  sourceText: string;
  confidence: number;
  targetText: string;
  baselineDraft?: string;
  interactionMode?: InteractionMode;
  interrupted?: boolean;
  appliedGlossaries: GlossaryMatchSummary[];
  appliedKnowledge: KnowledgeChunkMatch[];
  appliedMemories: MemoryRecord[];
  metrics?: LatencyMetrics;
  timestamp: number;
}

export interface UserPreferences {
  theme?: "light" | "dark";
  interactionMode?: InteractionMode;
  replyLangMode?: ReplyLanguageMode;
  speakerRole?: LangCode;
  targetLang?: LangCode;
  channelMode?: ChannelMode;
  domain?: DomainMode;
  dialect?: DialectHint;
  voiceGender?: VoiceGender;
  ttsEnabled?: boolean;
  halfDuplexGuard?: boolean;
  autoLearnEnabled?: boolean;
  memoryEngine?: MemoryEngineId;
  uiLanguage?: UiLanguage;
  homeSectionOrder?: string[];
  homeStackLayout?: boolean;
  diagnosticsMinimized?: boolean;
  modelsSectionOrder?: string[];
  setupCompleted?: boolean;
  selectedLanguages?: LangCode[];
  whisperHardware?: "cpu" | "cuda";
}

export type BackupRestoreMode = "replace" | "merge";

export interface BackupDocumentChunkRecord {
  chunk_id: string;
  source_id: string;
  source_name: string;
  source_type: KnowledgeSourceType;
  uri: string;
  chunk_index: number;
  content: string;
  created_at: number;
  vector?: number[];
}

export interface BackupMemoryItem extends MemoryRecord {
  vector?: number[];
  sort_order?: number;
}

export interface BackupHindsightUnitRecord {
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

export interface BackupHindsightObservationRecord {
  obs_id: string;
  bank_id: string;
  summary: string;
  supporting_unit_ids_json: string;
  updated_at: number;
}

export interface BackupSupermemoryProfileRecord {
  fact_id: string;
  namespace: string;
  fact_key: string;
  fact_value: string;
  kind: "static" | "dynamic";
  confidence: number;
  active: number;
  updated_at: number;
}

export interface BackupSupermemoryEdgeRecord {
  edge_id: string;
  namespace: string;
  from_id: string;
  to_id: string;
  relation: string;
  created_at: number;
}

export interface BackupSecretsPayload {
  providerKeys?: Partial<Record<AiProviderId, string>>;
  memoryEngineKeys?: Partial<Record<MemoryEngineId, string>>;
  voiceTransportSecrets?: {
    livekitApiSecret?: string;
    pbxSipPassword?: string;
    asteriskAriPassword?: string;
    freeswitchEslPassword?: string;
  };
}

export interface EncryptedSecretsEnvelope {
  algorithm: "aes-256-gcm-scrypt";
  salt: string;
  iv: string;
  authTag: string;
  ciphertext: string;
}

export interface BackupMemoryEngineSettingsSnapshot {
  engine: MemoryEngineId;
  mode: MemoryEngineMode;
  externalUrls?: Partial<Record<MemoryEngineId, string>>;
  namespace?: string;
}

export interface VoiceRagBackupSummary {
  preferencesIncluded: boolean;
  hasEncryptedSecrets: boolean;
  documentCount: number;
  documentChunkCount: number;
  memoryCount: number;
  customGlossaryCount: number;
  conversationSessionCount: number;
  conversationTurnCount: number;
  hindsightUnitCount: number;
  supermemoryFactCount: number;
}

export interface VoiceRagBackupBundle {
  format: "voicerag-backup";
  version: 1;
  exportedAt: number;
  scope: "system" | "user";
  exportedBy: {
    email: string;
    role: UserRole;
  };
  summary: VoiceRagBackupSummary;
  settings: {
    preferences: UserPreferences;
    activeAiConfig?: {
      provider: AiProviderId;
      model: string;
      baseUrl?: string;
      temperature?: number;
    } | null;
    providerConfigs?: Partial<
      Record<
        AiProviderId,
        {
          baseUrl?: string;
          model?: string;
          hasKey?: boolean;
        }
      >
    >;
    memoryEngineConfig?: BackupMemoryEngineSettingsSnapshot | null;
    memoryEngineNamespaces?: Partial<Record<MemoryEngineId, string>>;
    voiceTransportConfig?: Omit<
      VoiceTransportRuntimeConfig,
      "livekitApiSecret" | "pbxSipPassword" | "asteriskAriPassword" | "freeswitchEslPassword"
    > | null;
    encryptedSecrets?: EncryptedSecretsEnvelope | null;
  };
  memory: {
    documents: BackupDocumentChunkRecord[];
    memories: BackupMemoryItem[];
    customGlossaries: GlossaryRecord[];
    conversations: {
      sessions: ConversationSessionSummary[];
      turns: SavedConversationTurn[];
    };
    mcpSessionTurns: SessionTurnRecord[];
    hindsightUnits: BackupHindsightUnitRecord[];
    hindsightObservations: BackupHindsightObservationRecord[];
    supermemoryProfiles: BackupSupermemoryProfileRecord[];
    supermemoryEdges: BackupSupermemoryEdgeRecord[];
  };
}

export interface BackupImportResult {
  ok: boolean;
  mode: BackupRestoreMode;
  scope: "system" | "user";
  secretsRestored: boolean;
  restored: {
    preferencesUpdated: boolean;
    aiSettingsRestored: boolean;
    memoryEngineRestored: boolean;
    voiceTransportRestored: boolean;
    documentsRestored: number;
    documentChunksRestored: number;
    memoriesRestored: number;
    glossariesRestored: number;
    sessionsRestored: number;
    turnsRestored: number;
    hindsightUnitsRestored: number;
    supermemoryFactsRestored: number;
  };
}
