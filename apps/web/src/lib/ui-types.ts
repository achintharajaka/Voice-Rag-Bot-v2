import type {
  GlossaryMatchSummary,
  KnowledgeChunkMatch,
  LangCode,
  LatencyMetrics,
  MemoryRecord,
  VoiceGender,
} from "@voice-rag/shared";

export type AppTab = "studio" | "models" | "memory";

export interface ConversationTurn {
  turnId: string;
  srcLang: LangCode;
  tgtLang: LangCode;
  sourceText: string;
  confidence: number;
  targetText: string;
  baselineDraft?: string;
  isFinal: boolean;
  fallbackUsed?: boolean;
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

export const VOICE_PERSONA_LABELS: Record<LangCode, Record<VoiceGender, string>> = {
  sin_Sinh: {
    female: "Female · Kavya (සිංහල)",
    male: "Male · Kasun (සිංහල)",
  },
  tam_Taml: {
    female: "Female · Nila (தமிழ்)",
    male: "Male · Valluvar (தமிழ்)",
  },
  eng_Latn: {
    female: "Female · Amy (English)",
    male: "Male · Ryan (English)",
  },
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
