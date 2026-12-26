import type {
  GlossaryMatchSummary,
  InteractionMode,
  KnowledgeChunkMatch,
  LangCode,
  LatencyMetrics,
  MemoryEngineId,
  MemoryRecord,
  VoiceGender,
} from "@voice-rag/shared";

export type AppTab = "studio" | "models" | "settings" | "memory" | "info";

export type InfoTopicId =
  | "overview"
  | "gemini"
  | "ollama"
  | "cloud_ai"
  | "whisper"
  | "vad"
  | "nllb"
  | "tts"
  | "openviking"
  | "hindsight"
  | "supermemory"
  | "livekit_sip"
  | "asterisk"
  | "freeswitch"
  | "opensips"
  | "pipecat_jambonz"
  | "security";

export interface UploadProgressState {
  active: boolean;
  fileName: string;
  fileIndex: number;
  totalFiles: number;
  loadedBytes: number;
  totalBytes: number;
  percent: number;
  phase: "uploading" | "indexing" | "done" | "error";
  message?: string;
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export interface ConversationTurn {
  turnId: string;
  srcLang: LangCode;
  tgtLang: LangCode;
  sourceText: string;
  confidence: number;
  targetText: string;
  baselineDraft?: string;
  interactionMode?: InteractionMode;
  interrupted?: boolean;
  isFinal: boolean;
  fallbackUsed?: boolean;
  memoryEngine?: MemoryEngineId;
  profileSummary?: string;
  reflectiveInsights?: string[];
  appliedGlossaries: GlossaryMatchSummary[];
  appliedKnowledge: KnowledgeChunkMatch[];
  appliedMemories: MemoryRecord[];
  metrics?: LatencyMetrics;
  timestamp: number;
}

export const LANG_OPTIONS: {
  code: LangCode;
  label: string;
  native: string;
  short: string;
}[] = [
  { code: "sin_Sinh", label: "Sinhala (සිංහල)", native: "සිංහල", short: "SI" },
  { code: "tam_Taml", label: "Tamil (தமிழ்)", native: "தமிழ்", short: "TA" },
  { code: "eng_Latn", label: "English", native: "English", short: "EN" },
];

export const VOICE_PERSONA_LABELS: Record<
  LangCode,
  Record<VoiceGender, { full: string; person: string }>
> = {
  sin_Sinh: {
    female: { full: "Female, Kavya (සිංහල)", person: "Kavya" },
    male: { full: "Male, Kasun (සිංහල)", person: "Kasun" },
  },
  tam_Taml: {
    female: { full: "Female, Nila (தமிழ்)", person: "Nila" },
    male: { full: "Male, Valluvar (தமிழ்)", person: "Valluvar" },
  },
  eng_Latn: {
    female: { full: "Female, Amy (English)", person: "Amy" },
    male: { full: "Male, Ryan (English)", person: "Ryan" },
  },
};

export const CONVERSATION_PRESETS_BY_LANG: Record<LangCode, string[]> = {
  sin_Sinh: [
    "ආයුබෝවන්! අපි මගේ ලේඛන හා මතක සටහන් ගැන කතා කරමුද?",
    "මට පපුවේ මහන්සිය ගැන උපදෙස් ටිකක් කියන්න.",
    "මගේ නම කමල්, මට සිංහලෙන් පැහැදිලිව කතා කරන්න.",
  ],
  tam_Taml: [
    "வணக்கம்! என் ஆவணங்கள் மற்றும் நினைவுகள் பற்றி பேசலாமா?",
    "எனக்கு நெஞ்சு அடைப்பு அறிகுறிகள் பற்றி விளக்க முடியுமா?",
    "என் பெயர் நிமல், தயவுசெய்து தமிழில் பதிலளிக்கவும்.",
  ],
  eng_Latn: [
    "Hi! What information do you remember from my uploaded files?",
    "Let's chat naturally — answer my questions clearly and briefly.",
    "Remember that I am allergic to penicillin and prefer morning visits.",
  ],
};

export const PRESETS_BY_LANG: Record<LangCode, string[]> = {
  sin_Sinh: [
    "මට පපුවේ මහන්සිය තියෙනවා",
    "බෙහෙත් පෙති දවසට කී වරක් ගන්න ඕනෑද?",
    "ග්‍රාම නිලධාරී පදිංචි සහතිකය ගන්න ආවා",
  ],
  tam_Taml: [
    "எனக்கு நெஞ்சு அடைப்பும் மூச்சு வாங்குதலும் இருக்கு",
    "குளிசை எப்ப சாப்பிட வேணும்?",
    "பிரதேச செயலகத்தில் பிறப்புச் சான்றிதழ் வேண்டும்",
  ],
  eng_Latn: [
    "I have chest tightness and shortness of breath.",
    "Please show your National Identity Card at the counter.",
    "The court hearing has been adjourned until next Monday.",
  ],
};

export function getLangNative(code: LangCode): string {
  return LANG_OPTIONS.find((l) => l.code === code)?.native ?? code;
}

export function getLangShort(code: LangCode): string {
  return LANG_OPTIONS.find((l) => l.code === code)?.short ?? code;
}
