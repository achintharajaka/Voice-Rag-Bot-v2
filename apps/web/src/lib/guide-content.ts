import type { UiLanguage } from "@voice-rag/shared";
import type { InfoTopicId } from "./ui-types";

export type GuideCategory = "ai_speech" | "memory" | "telephony" | "security";

export interface LocalizedGuideText {
  title: string;
  tagline: string;
  whatIsIt: string;
  whyUsed: string;
  setupSteps: string[];
}

export interface GuideTopic {
  id: InfoTopicId;
  category: GuideCategory;
  relatedTab?: "models" | "memory" | "studio";
  codeSnippet?: string;
  keywords: string;
  content: Record<UiLanguage, LocalizedGuideText>;
}

export const GUIDE_TOPICS: GuideTopic[] = [
  {
    id: "gemini",
    category: "ai_speech",
    relatedTab: "models",
    codeSnippet: `# In Models -> AI Brain Service:
Provider: Google Gemini
Model ID: gemini-3.5-flash-lite  (or gemini-4-hydrogen)
API Key:  Paste your key from aistudio.google.com/apikey`,
    keywords: "gemini google ai studio api key token llm brain model",
    content: {
      en: {
        title: "Google Gemini AI (Cloud Brain)",
        tagline: "Fastest cloud AI for smart Sinhala, Tamil, and English answers",
        whatIsIt:
          "Think of Gemini as a very fast assistant sitting in Google's cloud who understands Sinhala, Tamil, and English fluently.",
        whyUsed:
          "It turns rough speech-to-text transcripts and your uploaded document excerpts into warm, natural spoken replies in under a second.",
        setupSteps: [
          "Open Google AI Studio (aistudio.google.com/apikey) and sign in with Google.",
          "Click 'Create API key' and copy the text starting with AIza...",
          "In Voice RAG Bot, go to Models -> AI Brain Service, select 'Google Gemini'.",
          "Select a live model such as 'gemini-3.5-flash-lite', paste your key, then click 'Test API & Model'.",
          "Once you see a green verification badge, click 'Save & Activate'. Home will immediately change to Ready.",
        ],
      },
      si: {
        title: "Google Gemini AI (වලාකුළු බුද්ධි මොළය)",
        tagline: "සිංහල, දෙමළ සහ ඉංග්‍රීසි පිළිතුරු සඳහා වේගවත්ම Cloud AI මොඩලය",
        whatIsIt:
          "Gemini යනු Google සමාගමේ අධිවේගී AI සහායකයෙකි. සිංහල, දෙමළ සහ ඉංග්‍රීසි භාෂා 3ම ඉතා හොඳින් තේරුම් ගෙන ස්වභාවිකව පිළිතුරු ලියයි.",
        whyUsed:
          "ඔබ කතා කරන දේ සහ ඔබ උඩුගත කළ PDF/Excel ලේඛන කියවා, තත්පරයකට අඩු කාලයකින් බුද්ධිමත් හා මිත්‍රශීලී පිළිතුරක් සෑදීමට මෙය භාවිතා කරයි.",
        setupSteps: [
          "aistudio.google.com/apikey වෙබ් අඩවියට ගොස් ඔබේ Google ගිණුමෙන් පිවිසෙන්න.",
          "'Create API key' බොත්තම ඔබා ලැබෙන 'AIza...' ලෙස ආරම්භ වන යතුර කොපි කරගන්න.",
          "මෙම පද්ධතියේ 'Models' පිටුවට ගොස් 'AI Provider' ලෙස 'Google Gemini' තෝරන්න.",
          "Model ID ලෙස 'gemini-3.5-flash-lite' තෝරා API Key කොටුවේ අලවා 'Test API & Model' ඔබන්න.",
          "සාර්ථක බව පෙන්වූ පසු 'Save & Activate' ඔබන්න. දැන් මුල් පිටුවේ 'Ready' ලෙස දිස්වේ.",
        ],
      },
      ta: {
        title: "Google Gemini AI (கிளவுட் AI மூளை)",
        tagline: "சிங்களம், தமிழ் & ஆங்கில பதில்களுக்கான அதிவேக Cloud AI",
        whatIsIt:
          "Gemini என்பது சிங்களம், தமிழ் மற்றும் ஆங்கிலத்தைச் சரளமாகப் புரிந்துகொள்ளும் கூகுளின் அறிவார்ந்த AI உதவியாளர்.",
        whyUsed:
          "நீங்கள் பேசுவதையும் பதிவேற்றிய ஆவணங்களையும் இணைத்து ஒரு நொடிக்குள் இயல்பான பேச்சுப் பதிலை உருவாக்க இது பயன்படுகிறது.",
        setupSteps: [
          "aistudio.google.com/apikey இணையதளத்தில் Google கணக்கால் உள்நுழையவும்.",
          "'Create API key' என்பதை அழுத்தி 'AIza...' எனத் தொடங்கும் விசையை நகலெடுக்கவும்.",
          "இங்கே 'Models' -> 'AI Provider' பகுதியில் 'Google Gemini' என்பதைத் தேர்ந்தெடுக்கவும்.",
          "'gemini-3.5-flash-lite' மாதிரியைத் தேர்ந்து, API விசையை ஒட்டி 'Test API & Model' அழுத்தவும்.",
          "வெற்றி செய்தி வந்ததும் 'Save & Activate' அழுத்தவும். முகப்பில் 'Ready' என மாறும்.",
        ],
      },
    },
  },
  {
    id: "ollama",
    category: "ai_speech",
    relatedTab: "models",
    codeSnippet: `# Install Ollama from ollama.com, then run:
ollama pull llama3.2:latest
# Ensure OLLAMA_HOST=http://127.0.0.1:11434 in .env`,
    keywords: "ollama local offline privacy llm llama qwen mistral gguf",
    content: {
      en: {
        title: "Ollama (100% Offline Private AI)",
        tagline: "Run AI completely on your own PC with zero internet or API bills",
        whatIsIt:
          "Ollama is a free program that lets your computer run open-source AI models directly inside your own RAM/graphics card.",
        whyUsed:
          "If your office handles confidential medical, legal, or government data that must never leave your building, Ollama keeps every word private and free.",
        setupSteps: [
          "Download and install Ollama from ollama.com (Windows, Mac, or Linux).",
          "Open a terminal / Command Prompt and download a model: `ollama pull llama3.2:latest`",
          "Leave Ollama running in the background (default address http://127.0.0.1:11434).",
          "In Models -> AI Brain Service, pick 'Ollama (Local)', choose the model you pulled, and click 'Save & Activate'.",
        ],
      },
      si: {
        title: "Ollama (100% අන්තර්ජාල රහිත පුද්ගලික AI)",
        tagline: "API ගාස්තු හෝ අන්තර්ජාලය නැතිව ඔබේ පරිගණකයේම AI ක්‍රියාත්මක කරන්න",
        whatIsIt:
          "Ollama යනු අන්තර්ජාලය නොමැතිව ඔබේ පරිගණකය තුළම AI මොඩල ක්‍රියාත්මක කළ හැකි නොමිලේ දෙන මෘදුකාංගයකි.",
        whyUsed:
          "රෝහල්, නීති හෝ රහස්‍ය ආයතනික දත්ත පිටතට යැවීමට අවශ්‍ය නැති විට, සියලු සංවාද 100% ආරක්ෂිතව ඔබේම පරිගණකය තුළ තබා ගැනීමට මෙය උපකාරී වේ.",
        setupSteps: [
          "ollama.com වෙබ් අඩවියෙන් Ollama බාගත කර පරිගණකයේ ස්ථාපනය (Install) කරන්න.",
          "Terminal හෝ Command Prompt විවෘත කර `ollama pull llama3.2:latest` ලෙස ටයිප් කර Enter ඔබන්න.",
          "Ollama පසුබිමෙන් ක්‍රියාත්මක වෙමින් තිබියදී Models පිටුවේ 'Ollama (Local)' තෝරන්න.",
          "ඔබ බාගත කළ මොඩලය තෝරා 'Save & Activate' ඔබන්න.",
        ],
      },
      ta: {
        title: "Ollama (100% இணையமில்லா உள்ளூர் AI)",
        tagline: "இணையம் மற்றும் கட்டணமின்றி உங்கள் கணினியிலேயே AI-ஐ இயக்கவும்",
        whatIsIt:
          "Ollama என்பது உங்கள் கணினியின் நினைவகத்திலேயே (RAM/GPU) இலவசமாக AI மாதிரிகளை இயக்கும் மென்பொருளாகும்.",
        whyUsed:
          "மருத்துவம், சட்டம் போன்ற ரகசியத் தகவல்கள் இணையத்தில் வெளியே செல்லாமல் 100% பாதுகாப்பாக இருக்க இது பயன்படுகிறது.",
        setupSteps: [
          "ollama.com இலிருந்து Ollama-வைப் பதிவிறக்கி கணினியில் நிறுவவும்.",
          "Terminal திறந்து `ollama pull llama3.2:latest` கட்டளையை இயக்கவும்.",
          "Models பக்கத்தில் 'Ollama (Local)' தேர்ந்தெடுத்து, பதிவிறக்கிய மாதிரியைச் சேமிக்கவும்.",
        ],
      },
    },
  },
  {
    id: "cloud_ai",
    category: "ai_speech",
    relatedTab: "models",
    codeSnippet: `# Works with OpenAI, OpenRouter, DeepSeek, Groq, Together, or llama.cpp`,
    keywords: "openai openrouter deepseek anthropic claude llama.cpp custom provider",
    content: {
      en: {
        title: "Other Cloud AI & llama.cpp Providers",
        tagline: "OpenAI GPT, OpenRouter, Anthropic Claude, DeepSeek & custom servers",
        whatIsIt:
          "Connectors that allow Voice RAG Bot to talk to virtually any commercial or open-weight AI provider.",
        whyUsed:
          "Lets you avoid vendor lock-in: switch providers or compare response speed and cost anytime from the Models page.",
        setupSteps: [
          "Go to Models -> AI Brain Service.",
          "Choose OpenAI, OpenRouter, DeepSeek, Anthropic, Custom OpenAI-Compatible, or Local llama.cpp.",
          "Enter the API Key (stored encrypted in SQLite) or local URL, click 'Test API & Model', then 'Save & Activate'.",
        ],
      },
      si: {
        title: "වෙනත් Cloud AI සහ llama.cpp සේවා",
        tagline: "OpenAI, OpenRouter, Claude, DeepSeek සහ අභිරුචි සේවාදායක සම්බන්ධ කරන්න",
        whatIsIt:
          "ලෝකයේ ප්‍රධාන AI සේවා සපයන්නන් ඕනෑම එකක් මෙම පද්ධතියට සම්බන්ධ කරන පාලමයි.",
        whyUsed:
          "එක් සමාගමකට පමණක් සීමා නොවී, ඔබ කැමති මිල සහ වේගය අනුව ඕනෑම වේලාවක AI මොඩලය මාරු කිරීමට ඉඩ සලසයි.",
        setupSteps: [
          "Models -> AI Brain Service වෙත යන්න.",
          "ඔබ කැමති OpenAI, OpenRouter, DeepSeek, Anthropic හෝ llama.cpp තෝරන්න.",
          "API යතුර හෝ URL ලබා දී 'Test API & Model' පරීක්ෂා කර සුරකින්න.",
        ],
      },
      ta: {
        title: "பிற Cloud AI & llama.cpp வழங்குநர்கள்",
        tagline: "OpenAI, OpenRouter, Claude, DeepSeek மற்றும் தனிப்பயன் சேவையகங்கள்",
        whatIsIt:
          "Voice RAG Bot உடன் உலகின் முக்கிய AI சேவைகளை இணைக்கும் இணைப்பிகள்.",
        whyUsed:
          "வேகம் மற்றும் செலவுக்கேற்ப எந்தவொரு AI வழங்குநருக்கும் எளிதாக மாற அனுமதிக்கிறது.",
        setupSteps: [
          "Models -> AI Brain Service பகுதிக்குச் செல்லவும்.",
          "விரும்பிய வழங்குநரைத் தேர்ந்து, API விசையை உள்ளிட்டு சோதித்து சேமிக்கவும்.",
        ],
      },
    },
  },
  {
    id: "whisper",
    category: "ai_speech",
    relatedTab: "models",
    codeSnippet: `# Ports checked automatically by Home Diagnostics:
# Sinhala Whisper: http://127.0.0.1:8081
# Tamil   Whisper: http://127.0.0.1:8082
# English Whisper: http://127.0.0.1:8084
pnpm dev   # Or scripts/start_whisper_servers.ps1`,
    keywords: "whisper stt speech to text 8081 8082 8084 sinhala tamil english",
    content: {
      en: {
        title: "Whisper.cpp (Trilingual Ears: SI / TA / EN)",
        tagline: "Dedicated local Speech-to-Text servers for Sinhala (:8081), Tamil (:8082), and English (:8084)",
        whatIsIt:
          "Whisper is the system's 'ears'. Three dedicated lightweight servers listen in Sinhala, Tamil, and English simultaneously without needing cloud STT.",
        whyUsed:
          "Cloud speech recognition charges per minute and struggles with mixed Sri Lankan terminology. Running 3 local Whisper ports keeps English separate from Sinhala/Tamil so scripts never get confused.",
        setupSteps: [
          "Open Settings -> Models & Downloads in this web app (no terminal commands needed!).",
          "Download 'Whisper Speech Engine' plus only the languages you want (English, Sinhala, and/or Tamil).",
          "In Settings -> Services & Optional Docker, click Start next to each Whisper server (ports 8081, 8082, 8084) or let them auto-start when finished downloading.",
        ],
      },
      si: {
        title: "Whisper.cpp (සිංහල / දෙමළ / ඉංග්‍රීසි කන්)",
        tagline: "සිංහල (:8081), දෙමළ (:8082) සහ ඉංග්‍රීසි (:8084) හඬ අකුරු බවට හරවන දේශීය සේවා",
        whatIsIt:
          "Whisper යනු පද්ධතියේ 'කන් දෙක'යි. ඔබ කතා කරන හඬ අසා, එය වහාම අකුරු (Text) බවට හරවයි.",
        whyUsed:
          "භාෂා 3 සඳහා වෙන වෙනම පෝට් (8081, 8082, 8084) භාවිතා කරන නිසා, ඉංග්‍රීසියෙන් කතා කරන විට සිංහල අකුරු ලෙස වැරදී සටහන් වීම සම්පූර්ණයෙන්ම නවතී. අන්තර්ජාල ගාස්තුද නැත.",
        setupSteps: [
          "`models/whisper/` ෆෝල්ඩරය තුළ Whisper මොඩල බාගත වී ඇති බව තහවුරු කරන්න.",
          "පද්ධතිය `pnpm dev` මගින් ආරම්භ කර තත්පර 10ක් පමණ මොඩල load වන තුරු රැඳී සිටින්න.",
          "මුල් පිටුවේ 'නැවත පරීක්ෂා කරන්න (Refresh Checks)' ඔබා 8081, 8082, 8084 Ready දැයි බලන්න.",
        ],
      },
      ta: {
        title: "Whisper.cpp (மும்மொழி பேச்சு அறிதல்)",
        tagline: "சிங்களம் (:8081), தமிழ் (:8082) & ஆங்கிலம் (:8084) உள்ளூர் STT சேவையகங்கள்",
        whatIsIt:
          "Whisper என்பது கணினியின் 'காதுகள்'. நீங்கள் பேசும் குரலைக் கேட்டு உடனடியாக எழுத்தாக மாற்றுகிறது.",
        whyUsed:
          "ஒவ்வொரு மொழிக்கும் தனி போர்ட் உள்ளதால் ஆங்கிலத்தில் பேசும்போது சிங்களம்/தமிழில் தவறாக எழுதப்படாது. கட்டணமும் இல்லை.",
        setupSteps: [
          "`models/whisper/` கோப்புறையில் Whisper மாதிரிகள் உள்ளதா என உறுதிப்படுத்தவும்.",
          "`pnpm dev` மூலம் சேவையகங்களைத் தொடங்கி 10 வினாடிகள் காத்திருந்து முகப்பில் 'மீண்டும் சோதி' அழுத்தவும்.",
        ],
      },
    },
  },
  {
    id: "vad",
    category: "ai_speech",
    relatedTab: "models",
    codeSnippet: `# Default model path checked at startup:
# models/vad/silero_vad.onnx`,
    keywords: "silero vad onnx interrupt barge-in microphone voice activity",
    content: {
      en: {
        title: "Silero VAD ONNX (Smart Interruption)",
        tagline: "Detects human speech in milliseconds and stops AI mid-sentence when you speak",
        whatIsIt:
          "VAD (Voice Activity Detection) acts like a polite listener who notices the instant you start talking and immediately pauses to hear you.",
        whyUsed:
          "Without Silero VAD, the system sends background room noise to Whisper or forces you to wait until the bot finishes talking. Silero allows instant human-like 'barge-in'.",
        setupSteps: [
          "Open Settings -> Models & Downloads and click Download on 'Smart Speech & Interrupt Detector (Silero VAD)' (~2 MB).",
          "It activates automatically once downloaded — Home will switch from 'RMS fallback' to 'Silero VAD ONNX: Ready'.",
        ],
      },
      si: {
        title: "Silero VAD ONNX (ස්මාර්ට් බාධා හඳුනාගැනීම)",
        tagline: "ඔබ කතා කිරීමට පටන් ගත් මොහොතේම හඳුනාගෙන AI හඬ වහාම නවතයි",
        whatIsIt:
          "මිනිසෙකු කතා කරන විට ආචාරශීලීව අසා සිටින්නෙකු මෙන්, ඔබ කතා කිරීමට පටන් ගත් වහාම AI බොට් කතා කිරීම නතර කර ඔබට අවධානය යොමු කරයි.",
        whyUsed:
          "කාමරයේ පසුබිම් ශබ්ද නිසා බොට් වැරදී ක්‍රියාත්මක වීම වළක්වන අතර, ඔබට ඕනෑම මොහොතක බොට්ගේ කතාව මැදින් බාධා කර ප්‍රශ්න ඇසීමට (Barge-in) ඉඩ දෙයි.",
        setupSteps: [
          "`models/vad/silero_vad.onnx` ගොනුව ඇති බව තහවුරු කරගන්න.",
          "පද්ධතිය ආරම්භ වන විට මෙය ස්වයංක්‍රීයව ONNX මගින් ක්‍රියාත්මක වේ.",
        ],
      },
      ta: {
        title: "Silero VAD ONNX (குரல் உணர்வு & இடைமறிப்பு)",
        tagline: "மனித குரலை உடனே கண்டறிந்து AI பேசுவதை நிறுத்தி உங்கள் பேச்சைக் கேட்கும்",
        whatIsIt:
          "நீங்கள் பேசத் தொடங்கிய மில்லி வினாடியில் AI பேசுவதை நிறுத்தி உங்களுக்கு வழிவிடும் ஸ்மார்ட் குரல் உணர்வி.",
        whyUsed:
          "அறையின் இரைச்சலைத் தவிர்த்து, மனிதர்களைப் போல எந்நேரமும் உரையாடலின் நடுவே குறுக்கிட்டுப் பேச உதவுகிறது.",
        setupSteps: [
          "`models/vad/silero_vad.onnx` கோப்பு சரியான இடத்தில் உள்ளதா எனச் சரிபார்க்கவும்.",
        ],
      },
    },
  },
  {
    id: "nllb",
    category: "ai_speech",
    relatedTab: "models",
    codeSnippet: `# Offline Meta NLLB-200 600M ONNX directory:
# models/nllb-200-distilled-600M/`,
    keywords: "nllb 200 translation offline fallback sin_Sinh tam_Taml eng_Latn",
    content: {
      en: {
        title: "Meta NLLB-200 (Offline Translation Safety Net)",
        tagline: "Free local neural translator connecting Sinhala, Tamil, and English offline",
        whatIsIt:
          "NLLB-200 ('No Language Left Behind') is Meta's open-source translation engine running directly inside your server.",
        whyUsed:
          "Even if your internet disconnects or a cloud AI API fails, NLLB-200 translates accurately between Sinhala, Tamil, and English with zero external servers.",
        setupSteps: [
          "Open Settings -> Models & Downloads and download 'Offline Translation Bridge (Meta NLLB-200 600M)' only if you need offline translation without Gemini/OpenAI/Ollama.",
          "Once downloaded, it loads immediately into memory without restarting the app.",
        ],
      },
      si: {
        title: "Meta NLLB-200 (අන්තර්ජාල රහිත පරිවර්තකය)",
        tagline: "සිංහල, දෙමළ සහ ඉංග්‍රීසි අතර අන්තර්ජාලය නැතිව පරිවර්තනය කරන එන්ජිම",
        whatIsIt:
          "මෙය Meta (Facebook) සමාගම නිපදවූ සිංහල, දෙමළ සහ ඉංග්‍රීසි ඇතුළු භාෂා 200ක් පරිවර්තනය කළ හැකි විවෘත-මූලාශ්‍ර (Open-source) මොඩලයයි.",
        whyUsed:
          "ඔබේ අන්තර්ජාලය විසන්ධි වුවහොත් හෝ Gemini API යතුර වැඩ නොකළහොත්, පද්ධතිය නතර නොවී දේශීයව පරිවර්තන ලබා දීමට මෙය ආරක්ෂිත ජාලයක් ලෙස ක්‍රියා කරයි.",
        setupSteps: [
          "`models/nllb-200-distilled-600M/` ෆෝල්ඩරයේ NLLB ගොනු ස්ථාපනය කර තබන්න.",
        ],
      },
      ta: {
        title: "Meta NLLB-200 (இணையமில்லா மொழிபெயர்ப்பு)",
        tagline: "இணையம் இன்றி சிங்களம், தமிழ் & ஆங்கிலத்தை மொழிபெயர்க்கும் உள்ளூர் மாதிரி",
        whatIsIt:
          "உங்கள் கணினியிலேயே நேரடியாக இயங்கும் Meta நிறுவனத்தின் இலவச மொழிபெயர்ப்பு இயந்திரம்.",
        whyUsed:
          "இணையம் துண்டிக்கப்பட்டாலும் கணினி நின்றுவிடாமல் உள்ளூர் மொழிபெயர்ப்பைத் தொடர்ந்து வழங்கும்.",
        setupSteps: [
          "`models/nllb-200-distilled-600M/` கோப்புறையில் NLLB மாதிரி கோப்புகள் உள்ளதா என உறுதிசெய்யவும்.",
        ],
      },
    },
  },
  {
    id: "tts",
    category: "ai_speech",
    relatedTab: "models",
    codeSnippet: `# Voice models stored in:
# models/tts/ (Piper English + Meta MMS Sinhala & Tamil)`,
    keywords: "tts piper mms voice speech synthesis female male sinhala tamil",
    content: {
      en: {
        title: "Piper & Meta MMS Neural Voices (The Mouth)",
        tagline: "Local neural voices speaking Sinhala, Tamil, and English with female & male personas",
        whatIsIt:
          "Text-to-Speech (TTS) is the system's 'mouth'. It turns written AI replies into clear human-sounding spoken audio.",
        whyUsed:
          "Most free voice bots sound robotic or don't support Sinhala and Sri Lankan Tamil at all. Piper and MMS ONNX synthesize natural speech offline with zero per-character fees.",
        setupSteps: [
          "Open Settings -> Models & Downloads and download only the female or male voices you want (English, Sinhala, and/or Tamil, ~63 MB each).",
          "Once downloaded, go to Models -> Trilingual Voice Models to select and test your voice immediately.",
        ],
      },
      si: {
        title: "Piper සහ Meta MMS කථන හඬවල් (පද්ධතියේ කටහඬ)",
        tagline: "සිංහල, දෙමළ සහ ඉංග්‍රීසි කාන්තා සහ පිරිමි හඬවල් නොමිලේ නිපදවයි",
        whatIsIt:
          "AI මොළය ලියන පිළිතුරු සැබෑ මිනිස් කටහඬක් බවට පත් කර කතා කරන්නේ මෙම කොටස මගිනි.",
        whyUsed:
          "බොහෝ විදේශීය සේවා සිංහල හා දෙමළ හඬ සඳහා මුදල් අය කරයි. Piper සහ Meta MMS මගින් අන්තර්ජාලය නැතිව ඉතා පැහැදිලි හඬවල් නොමිලේ ලබා දේ.",
        setupSteps: [
          "`models/tts/` ෆෝල්ඩරය තුළ හඬ ගොනු ඇති බව තහවුරු කරන්න.",
          "Models පිටුවේ පහළින් ඇති 'Test' බොත්තම ඔබා එක් එක් හඬ අසා බලන්න.",
        ],
      },
      ta: {
        title: "Piper & Meta MMS குரல் தொகுப்பான்",
        tagline: "சிங்களம், தமிழ் & ஆங்கிலத்தில் பெண் மற்றும் ஆண் குரல்களை இணையம் இன்றி உருவாக்கும்",
        whatIsIt:
          "AI உருவாக்கும் உரையைத் தெளிவான மனிதக் குரலாகப் பேசி வெளியே அனுப்பும் பகுதி.",
        whyUsed:
          "கட்டணமின்றி சிங்களம், தமிழ் மற்றும் ஆங்கிலத்தில் இயற்கையான குரலை வழங்குகிறது.",
        setupSteps: [
          "`models/tts/` கோப்புறையில் குரல் மாதிரிகள் உள்ளதா எனச் சரிபார்த்து, Models பக்கத்தில் 'Test' அழுத்தவும்.",
        ],
      },
    },
  },
  {
    id: "openviking",
    category: "memory",
    relatedTab: "memory",
    codeSnippet: `# Default MIT embedded mode works immediately via SQLite + vector search.
# Optional external server URL in Models -> Memory Engine`,
    keywords: "openviking rag knowledge pdf excel sql viking uri memory",
    content: {
      en: {
        title: "OpenViking RAG & File Memory (Smart Filing Cabinet)",
        tagline: "Organizes PDFs, Excel sheets, SQL schemas & conversations using viking:// paths",
        whatIsIt:
          "OpenViking is like an ultra-smart office librarian who reads your PDFs, Excel tables, and Word documents, indexes them with neat labels (`viking://`), and pulls the exact paragraph when asked.",
        whyUsed:
          "Without RAG memory, AI guesses answers or invents information. OpenViking forces the AI to quote your exact company manuals, hospital lists, and database tables.",
        setupSteps: [
          "OpenViking is built-in (MIT Embedded) and works out of the box with zero extra setup.",
          "Go to the Memory tab and drag-and-drop any PDF, Excel (.xlsx), Word (.docx), CSV, or SQL file to teach the bot.",
          "Optionally switch between OpenViking, Hindsight, and Supermemory in Models -> Memory Engine.",
        ],
      },
      si: {
        title: "OpenViking (දැනුම් ගබඩාව සහ ලිපිගොනු පුස්තකාලයාධිපති)",
        tagline: "PDF, Excel, Word සහ SQL දත්ත ආරක්ෂිතව සුරැක සෙවීමේ හැකියාව",
        whatIsIt:
          "ඔබේ කාර්යාලයේ ඇති PDF, Excel වගු සහ Word ලියකියවිලි කියවා, අවශ්‍ය වූ විට නිවැරදි පිටුව සොයා දෙන 'බුද්ධිමත් පුස්තකාලයාධිපති' ලෙස OpenViking ක්‍රියා කරයි.",
        whyUsed:
          "AI හිතින් වැරදි තොරතුරු කීම (Hallucination) වළක්වා, ඔබේම ආයතනයේ සැබෑ ලේඛන මත පදනම් වූ නිවැරදි පිළිතුරු ලබා දීමට මෙය අත්‍යවශ්‍ය වේ.",
        setupSteps: [
          "මෙය දේශීයව නොමිලේ (MIT Embedded) ක්‍රියාත්මක වන නිසා අමතර සැකසීමක් අවශ්‍ය නැත.",
          "Memory පිටුවට ගොස් ඔබේ PDF, Excel, හෝ SQL ගොනු උඩුගත (Upload) කරන්න.",
        ],
      },
      ta: {
        title: "OpenViking RAG (ஸ்மார்ட் ஆவண நூலகர்)",
        tagline: "PDF, Excel, Word & SQL கோப்புகளை தேடி சரியான பதிலைக் கண்டறியும் அமைப்பு",
        whatIsIt:
          "உங்கள் PDF, Excel மற்றும் Word கோப்புகளைப் படித்து வரிசைப்படுத்தி, கேள்வி கேட்கும்போது சரியான தகவலைத் தரும் டிஜிட்டல் நூலகர்.",
        whyUsed:
          "AI யூகித்துப் பதில் சொல்வதைத் தவிர்த்து, உங்கள் உண்மையான ஆவணங்களில் இருந்து துல்லியமான பதில்களை வழங்க உதவுகிறது.",
        setupSteps: [
          "இது உள்ளமைக்கப்பட்டுள்ளதால் கூடுதல் அமைப்பு தேவையில்லை. Memory பக்கத்தில் PDF/Excel கோப்புகளைப் பதிவேற்றவும்.",
        ],
      },
    },
  },
  {
    id: "hindsight",
    category: "memory",
    relatedTab: "models",
    codeSnippet: `# Select "Hindsight" in Models -> Free MIT Memory & RAG Engine
# Combines World facts + Experiences + Opinions + Observations (4-way RRF)`,
    keywords: "hindsight memory bank tempr reflect rrf timeline entity",
    content: {
      en: {
        title: "Hindsight Memory Bank (4-Way Reflective Recall)",
        tagline: "Distinguishes World Facts, Personal Experiences, Preferences & Reflect Insights",
        whatIsIt:
          "While normal search just matches keywords, Hindsight acts like human long-term memory — separating facts, past experiences, entities, and timeline clues.",
        whyUsed:
          "Great for multi-week customer support or clinic follow-ups where knowing 'who visited last Tuesday' matters as much as uploaded documents.",
        setupSteps: [
          "Built-in MIT Hindsight works offline automatically when selected in Models -> Free MIT Memory Engine.",
          "Optionally point External URL to a standalone Hindsight server if you host one separately.",
        ],
      },
      si: {
        title: "Hindsight මතක බැංකුව (දිගු කාලීන අත්දැකීම් මතකය)",
        tagline: "සාමාන්‍ය කරුණු, අත්දැකීම් සහ කාලසටහන් වෙන වෙනම හඳුනාගන්නා ස්මාර්ට් මතකය",
        whatIsIt:
          "නිකම්ම වචන සෙවීමට වඩා, මිනිස් මතකයක් මෙන් පැරණි සිදුවීම්, පුද්ගල නාම සහ පළපුරුදු තොරතුරු වෙන වෙනම මතක තබා ගනී.",
        whyUsed:
          "පාරිභෝගික සේවා හෝ රෝගීන්ගේ පසු විපරම් වලදී කලින් සිදුවූ කතාබහ සහ දත්ත නිවැරදිව සිහිපත් කිරීමට ඉතා සුදුසුයි.",
        setupSteps: [
          "Models පිටුවෙන් 'Hindsight' තෝරන්න — දේශීය SQLite මත එය වහාම වැඩ අරඹයි.",
        ],
      },
      ta: {
        title: "Hindsight நினைவக வங்கி",
        tagline: "உண்மைகள், கடந்தகால அனுபவங்கள் மற்றும் விருப்பங்களைப் பிரித்து அறியும் நினைவகம்",
        whatIsIt:
          "சாதாரண தேடலை விட, மனித நினைவகத்தைப் போல பழைய உரையாடல்களையும் நேர வரிசையையும் இணைத்துச் சிந்திக்கும் அமைப்பு.",
        whyUsed:
          "தொடர் வாடிக்கையாளர் சேவை மற்றும் மருத்துவப் பின்தொடர்தலுக்கு மிகவும் உதவியானது.",
        setupSteps: [
          "Models -> Memory Engine பகுதியில் 'Hindsight' என்பதைத் தேர்ந்தெடுத்தாலே போதும்.",
        ],
      },
    },
  },
  {
    id: "supermemory",
    category: "memory",
    relatedTab: "models",
    codeSnippet: `# In Models -> Free MIT Memory & RAG Engine:
Engine: Supermemory
Mode: External Server / Cloud API (or Free MIT Embedded)
API Key: sm_... (stored AES-256 encrypted in SQLite)`,
    keywords: "supermemory cloud api key graph profile static dynamic supersede",
    content: {
      en: {
        title: "Supermemory (User Profile Graph & Cloud API)",
        tagline: "Remembers user facts across sessions and updates outdated facts automatically",
        whatIsIt:
          "Supermemory builds a personal 'fact card' (Static Profile + Dynamic Context) for every caller — for example, automatically updating when a caller changes their phone number or allergy.",
        whyUsed:
          "Supports both 100% offline local mode AND official Supermemory Cloud (`api.supermemory.ai`) via your Supermemory API key.",
        setupSteps: [
          "In Models -> Free MIT Memory Engine, select 'Supermemory'.",
          "For zero-cost offline mode, pick 'Free MIT Embedded (Local SQLite)'.",
          "To connect your Supermemory API key: choose 'External Server / Cloud API', paste your `sm_...` key, keep URL `https://api.supermemory.ai`, click 'Test Connection', then 'Save Engine'.",
        ],
      },
      si: {
        title: "Supermemory (පුද්ගලික පැතිකඩ ප්‍රස්තාරය සහ Cloud API)",
        tagline: "පරිශීලකයාගේ තොරතුරු මතක තබා ගනී — නව තොරතුරු පැමිණි විට පැරණි ඒවා යාවත්කාලීන කරයි",
        whatIsIt:
          "සෑම පරිශීලකයෙකු ගැනම කෙටි 'තොරතුරු කාඩ්පතක්' (Profile) සාදා, පැරණි තොරතුරු වෙනස් වූ විට (උදා: දුරකථන අංකය වෙනස් වීම) ස්වයංක්‍රීයව නව තොරතුර ප්‍රමුඛ කරයි.",
        whyUsed:
          "නොමිලේ දේශීයව මෙන්ම, ඔබ සතුව Supermemory API යතුරක් ඇත්නම් එය සම්බන්ධ කර Cloud මතකයද භාවිත කළ හැක.",
        setupSteps: [
          "Models පිටුවේ Memory කොටසෙන් 'Supermemory' තෝරන්න.",
          "ඔබට Supermemory API Key එකක් ඇත්නම් 'External Server / Cloud API' තෝරා, යතුර ඇතුළත් කර 'Test Connection' ඔබා සුරකින්න.",
          "API Key එකක් නැත්නම් 'Free MIT Embedded (Local SQLite)' තෝරා නොමිලේ භාවිතා කරන්න.",
        ],
      },
      ta: {
        title: "Supermemory (சுயவிவர வரைபடம் & Cloud API)",
        tagline: "பயனர் விவரங்களை நினைவில் வைத்து, புதிய தகவல்கள் வரும்போது தானாகப் புதுப்பிக்கும்",
        whatIsIt:
          "ஒவ்வொரு பயனருக்கும் ஒரு சுயவிவர அட்டையை உருவாக்கி, பழைய தகவல்கள் மாறும்போது தானாகப் புதுப்பிக்கும் ஸ்மார்ட் நினைவகம்.",
        whyUsed:
          "இலவச உள்ளூர் பயன்முறையிலும், உங்கள் Supermemory Cloud API விசையுடனும் இயங்கும்.",
        setupSteps: [
          "Models -> Memory பகுதியில் 'Supermemory' என்பதைத் தேர்ந்தெடுக்கவும்.",
          "உங்களிடம் Supermemory API விசை இருந்தால் 'External Server / Cloud API' தேர்ந்து விசையை ஒட்டி சோதித்து சேமிக்கவும்.",
        ],
      },
    },
  },
  {
    id: "livekit_sip",
    category: "telephony",
    relatedTab: "models",
    codeSnippet: `# Start self-hosted LiveKit + LiveKit SIP + Redis via Docker:
docker compose --profile telephony up -d
# Verify in Models -> Voice Transport: LiveKit (Self-Hosted)`,
    keywords: "livekit sip webrtc redis bridge phone docker 7880 5060",
    content: {
      en: {
        title: "Self-Hosted LiveKit + SIP Bridge (Real Phone Calls)",
        tagline: "100% open-source WebRTC + SIP bridge with zero LiveKit Cloud dependency",
        whatIsIt:
          "First, what is SIP? SIP (Session Initiation Protocol) is simply the 'ring-ring, answer, and hang-up signal' used by every office desk phone, VoIP trunk, and telecom provider. LiveKit acts as the private conference room, and LiveKit SIP translates ordinary phone calls into high-speed studio audio for our bot.",
        whyUsed:
          "Recommended default for running a real Sri Lankan phone hotline: automatically handles PCMU/PCMA/Opus codecs, barge-in, DTMF keypads, and transferring calls to a human agent.",
        setupSteps: [
          "Docker is completely optional — Browser Studio (`browser_ws`) works natively without Docker.",
          "If you want LiveKit + SIP containers, open Settings -> Services & Optional Docker in this web app.",
          "Click 'Start Docker Desktop' if needed, then download (pull) and start `redis`, `livekit-server`, and `livekit-sip` right from the browser with live progress.",
          "In Models -> Voice Transport, select 'LiveKit (Self-Hosted)' and click 'Test Connection'.",
        ],
      },
      si: {
        title: "LiveKit + SIP පාලම (සැබෑ දුරකථන ඇමතුම්)",
        tagline: "වලාකුළු ගාස්තු නොමැතිව සම්පූර්ණයෙන්ම ඔබේ පරිගණකයේම දුවන දුරකථන පද්ධතිය",
        whatIsIt:
          "මුලින්ම SIP යනු කුමක්ද? SIP යනු කාර්යාලීය දුරකථන හා VoIP පද්ධති අතර ඇමතුමක් එන බව දැනුම් දෙන ('රින්ග්-රින්ග්'), පිළිතුරු දෙන සහ විසන්ධි කරන සංඥා භාෂාවයි. LiveKit යනු ශබ්දය හුවමාරු කරන කාමරය වන අතර LiveKit SIP සාමාන්‍ය දුරකථන ඇමතුම් අපේ AI බොට්ට තේරෙන ශබ්දය බවට පත් කරයි.",
        whyUsed:
          "නොමිලේ ඔබේම කාර්යාලීය හෝ ආයතනික දුරකථන අංකයකට Voice RAG Bot සම්බන්ධ කර, ඇමතුම් ගැනීමට හා මිනිස් නිලධාරියෙකුට ඇමතුම මාරු (Transfer) කිරීමට හොඳම විසඳුම මෙයයි.",
        setupSteps: [
          "Docker Desktop ස්ථාපනය කරගන්න.",
          "ප්‍රොජෙක්ට් ෆෝල්ඩරය තුළ `docker compose --profile telephony up -d` විධානය ක්‍රියාත්මක කරන්න (Redis, LiveKit, LiveKit-SIP ආරම්භ වේ).",
          "Models -> Voice Transport වෙත ගොස් 'LiveKit (Self-Hosted)' තෝරා 'Test Connection' ඔබන්න.",
          "ඔබට දුරකථන සේවා අවශ්‍ය නැති නම් 'Browser WebSocket' තෝරා තබන්න.",
        ],
      },
      ta: {
        title: "LiveKit + SIP (உண்மையான தொலைபேசி அழைப்புகள்)",
        tagline: "இலவச சுய-ஹோஸ்ட் WebRTC & SIP தொலைபேசி இணைப்புப் பாலம்",
        whatIsIt:
          "முதலில் SIP என்றால் என்ன? SIP என்பது அலுவலக தொலைபேசிகள் அழைப்புகளைத் தொடங்க, ஏற்க மற்றும் துண்டிக்கப் பயன்படுத்தும் சமிக்ஞை முறையாகும். LiveKit ஆடியோ அறையாகவும், LiveKit SIP தொலைபேசி அழைப்புகளை AI பாட் கேட்கக்கூடிய ஆடியோவாகவும் மாற்றுகிறது.",
        whyUsed:
          "மாதக் கட்டணம் இன்றி நிறுவனத்தின் தொலைபேசி எண்ணுடன் Voice RAG Bot-ஐ இணைத்து, மனித உதவியாளருக்கு அழைப்பை மாற்ற (Transfer) சிறந்த வழி.",
        setupSteps: [
          "Docker Desktop நிறுவி, `docker compose --profile telephony up -d` இயக்கவும்.",
          "Models -> Voice Transport-இல் 'LiveKit (Self-Hosted)' தேர்ந்து 'Test Connection' அழுத்தவும்.",
        ],
      },
    },
  },
  {
    id: "asterisk",
    category: "telephony",
    relatedTab: "models",
    codeSnippet: `; In Asterisk /etc/asterisk/extensions.conf (included in config/asterisk/):
exten => 5000,1,Answer()
 same => n,AudioSocket(\${CHANNEL(uniqueid)},127.0.0.1:9092)`,
    keywords: "asterisk freepbx audiosocket ari pjsip 9092 8088 pbx",
    content: {
      en: {
        title: "Asterisk / FreePBX (AudioSocket + ARI)",
        tagline: "Connect directly to existing Asterisk or FreePBX phone systems with zero extra media server",
        whatIsIt:
          "Asterisk (the engine inside FreePBX/Issabel) is the world's most popular open-source office telephone switchboard (PBX). Instead of sitting in the cloud, Voice RAG Bot connects directly to Asterisk via its high-speed built-in AudioSocket wire (`TCP :9092`).",
        whyUsed:
          "If your company already uses FreePBX or Asterisk for desk phones, you don't even need Docker LiveKit — dial extension 5000 and Asterisk streams live audio directly to Voice RAG Bot and transfers callers via ARI HTTP!",
        setupSteps: [
          "Go to Models -> Voice Transport and select 'Asterisk AudioSocket + ARI' — Voice RAG Bot starts listening on TCP port 9092 automatically.",
          "Copy the ready-made dialplan snippets from `config/asterisk/extensions.conf` and `config/asterisk/pjsip.conf` into your Asterisk server.",
          "Enable ARI (`http.conf` & `ari.conf`) on Asterisk `:8088` and enter the ARI URL, username, and password in Models so transfers/hangup work.",
          "Click 'Test Connection' to verify both AudioSocket TCP and Asterisk ARI.",
        ],
      },
      si: {
        title: "Asterisk / FreePBX (සෘජු කාර්යාල දුරකථන සම්බන්ධතාවය)",
        tagline: "LiveKit/Docker පවා නැතිව පවතින Asterisk හෝ FreePBX පද්ධති සෘජුවම සම්බන්ධ කරන්න",
        whatIsIt:
          "Asterisk (FreePBX හි හදවත) යනු ලොව ප්‍රසිද්ධම නොමිලේ දෙන කාර්යාලීය දුරකථන ස්විච්බෝඩ් (PBX) මෘදුකාංගයයි. මෙම පද්ධතියේ ඇති AudioSocket ක්‍රමය හරහා අමතර සර්වර් නොමැතිව සෘජුවම ඇමතුම් ලබා ගත හැක.",
        whyUsed:
          "ඔබේ ආයතනයේ දැනටමත් FreePBX / Asterisk දුරකථන පද්ධතියක් තිබේ නම්, extension 5000 ඇමතූ විට AI බොට් කතා කර මිනිස් නිලධාරියෙකුට transfer කිරීමට මෙය පහසුම ක්‍රමයයි.",
        setupSteps: [
          "Models -> Voice Transport වෙතින් 'Asterisk AudioSocket + ARI' තෝරා සුරකින්න (TCP :9092 ස්වයංක්‍රීයව විවෘත වේ).",
          "ප්‍රොජෙක්ට් හි `config/asterisk/extensions.conf` ගොනුවේ ඇති කේතය ඔබේ Asterisk සර්වරයට එක් කරන්න.",
          "Asterisk ARI (:8088) පරිශීලක නාමය සහ මුරපදය Models හි ඇතුළත් කර 'Test Connection' පරීක්ෂා කරන්න.",
        ],
      },
      ta: {
        title: "Asterisk / FreePBX (AudioSocket + ARI)",
        tagline: "ஏற்கனவே உள்ள Asterisk/FreePBX தொலைபேசி அமைப்பை நேரடியாக இணைக்கவும்",
        whatIsIt:
          "Asterisk (FreePBX) உலகின் பிரபலமான இலவச அலுவலக தொலைபேசி சுவிட்ச்போர்டு (PBX) ஆகும். AudioSocket (TCP :9092) மூலம் கூடுதல் சேவையகம் இன்றி நேரடியாக இணைக்கிறது.",
        whyUsed:
          "நிறுவனத்தில் ஏற்கனவே Asterisk/FreePBX இருந்தால் நேரடியாக நீட்டிப்பு எண் மூலம் AI பாட் உடன் பேசவும் அழைப்பை மாற்றவும் உதவும்.",
        setupSteps: [
          "Models -> Voice Transport-இல் 'Asterisk AudioSocket + ARI' தேர்ந்து சேமிக்கவும்.",
          "`config/asterisk/extensions.conf` மாதிரியை உங்கள் Asterisk-இல் சேர்த்து ARI விவரங்களை இங்கே உள்ளிடவும்.",
        ],
      },
    },
  },
  {
    id: "freeswitch",
    category: "telephony",
    relatedTab: "models",
    codeSnippet: `<!-- Dialplan snippet in config/freeswitch/dialplan.xml -->
<action application="uuid_audio_stream"
  data="\${uuid} start ws://127.0.0.1:3456/ws/freeswitch mixed 16k"/>`,
    keywords: "freeswitch mod_audio_stream esl 8021 fusionpbx pbx",
    content: {
      en: {
        title: "FreeSWITCH / FusionPBX (mod_audio_stream + ESL)",
        tagline: "High-capacity carrier & call-center telephony bridge via WebSocket + ESL",
        whatIsIt:
          "FreeSWITCH is an industrial-strength open-source telephone engine designed for high call concurrency (powers FusionPBX & SignalWire). It streams live call audio over WebSocket (`mod_audio_stream`) and takes transfer/hangup orders over Event Socket Library (ESL port `8021`).",
        whyUsed:
          "Ideal for call centers handling dozens of simultaneous callers on FusionPBX or custom FreeSWITCH servers.",
        setupSteps: [
          "Select 'FreeSWITCH (mod_audio_stream / ESL)' in Models -> Voice Transport and save.",
          "Load `mod_audio_stream` in FreeSWITCH and copy the `<extension>` block from `config/freeswitch/dialplan.xml` pointing to `ws://<BOT_IP>:3456/ws/freeswitch`.",
          "Enter your FreeSWITCH ESL host (`127.0.0.1`), port (`8021`), and ESL password (`ClueCon` by default — change in production!), then click 'Test Connection'.",
        ],
      },
      si: {
        title: "FreeSWITCH / FusionPBX (ඇමතුම් මධ්‍යස්ථාන පද්ධති)",
        tagline: "විශාල ඇමතුම් ප්‍රමාණයක් හසුරුවන Call Center සඳහා WebSocket + ESL සම්බන්ධතාව",
        whatIsIt:
          "FreeSWITCH යනු එකවර ඇමතුම් සිය ගණනක් හැසිරවිය හැකි ප්‍රබල දුරකථන එන්ජිමකි (FusionPBX පිටුපස ඇති තාක්ෂණය). WebSocket හරහා හඬ එවන අතර ESL (:8021) මගින් ඇමතුම් පාලනය කරයි.",
        whyUsed:
          "විශාල ඇමතුම් මධ්‍යස්ථාන (Call Centers) සඳහා ඉහළ කාර්යක්ෂමතාවයකින් යුතුව Voice RAG Bot ක්‍රියාත්මක කිරීමට සුදුසුයි.",
        setupSteps: [
          "Models -> Voice Transport වෙතින් 'FreeSWITCH' තෝරා සුරකින්න.",
          "`config/freeswitch/dialplan.xml` උදාහරණය ඔබේ FreeSWITCH dialplan වෙත එක් කර `/ws/freeswitch` වෙත යොමු කරන්න.",
          "FreeSWITCH ESL Host, Port (8021) සහ මුරපදය Models හි ඇතුළත් කර 'Test Connection' ඔබන්න.",
        ],
      },
      ta: {
        title: "FreeSWITCH / FusionPBX (mod_audio_stream + ESL)",
        tagline: "அதிக அழைப்புகளைக் கையாளும் Call Center தொலைபேசி இணைப்பு",
        whatIsIt:
          "FreeSWITCH (FusionPBX) ஒரே நேரத்தில் நூற்றுக்கணக்கான அழைப்புகளைக் கையாளும் திறன் கொண்ட சக்திவாய்ந்த தொலைபேசி இயந்திரம்.",
        whyUsed:
          "பெரிய Call Center-களில் தாமதமின்றி WebSocket மூலம் குரலைப் பரிமாறப் பயன்படுகிறது.",
        setupSteps: [
          "Models -> Voice Transport-இல் 'FreeSWITCH' தேர்ந்து சேமிக்கவும்.",
          "`config/freeswitch/dialplan.xml` உதாரணத்தை FreeSWITCH-இல் சேர்த்து, ESL விவரங்களை (8021) உள்ளிட்டு சோதிக்கவும்.",
        ],
      },
    },
  },
  {
    id: "opensips",
    category: "telephony",
    relatedTab: "models",
    codeSnippet: `# Start LiveKit SIP + OpenSIPS SBC proxy:
docker compose --profile telephony --profile opensips up -d
# Config template: config/opensips/opensips.cfg`,
    keywords: "opensips sbc sip proxy router registrar mi_http 8888 5070",
    content: {
      en: {
        title: "OpenSIPS (Carrier SIP Router, Firewall & Proxy)",
        tagline: "Enterprise Session Border Controller / SIP traffic router feeding LiveKit SIP, Asterisk, or FreeSWITCH",
        whatIsIt:
          "Think of OpenSIPS as an Airport Air-Traffic Controller for phone calls: it does NOT decode audio itself — instead it stands safely at the front door checking telecom trunks, authenticating callers, blocking spam/fraud, and routing genuine SIP INVITEs to LiveKit SIP or FreeSWITCH.",
        whyUsed:
          "When connecting directly to Sri Lankan telecom SIP trunks (SLT, Dialog, Hutch) or multi-server clusters, placing OpenSIPS in front adds carrier routing, load balancing, and security.",
        setupSteps: [
          "Start both telephony & OpenSIPS profiles: `docker compose --profile telephony --profile opensips up -d`.",
          "Customize telecom trunk rules in `config/opensips/opensips.cfg` (listens on SIP `:5062`, forwards to LiveKit SIP `:5060`, exposes control API on `:8888/mi`).",
          "Select 'OpenSIPS Proxy + LiveKit SIP' in Models -> Voice Transport and click 'Test Connection'.",
        ],
      },
      si: {
        title: "OpenSIPS (දුරකථන ජාල ප්‍රවේශ දොරටුව සහ SIP රවුටරය)",
        tagline: "Telecom SIP Trunks සඳහා ආරක්ෂිත SIP Proxy සහ රථවාහන පාලකය",
        whatIsIt:
          "OpenSIPS යනු ගුවන්තොටුපළක 'ගුවන් ගමන් පාලක මැදිරිය' වැනිය — එය ශබ්දය අසන්නේ නැත, නමුත් ප්‍රධාන දොරටුවේ සිට එන සියලු දුරකථන ඇමතුම් පරීක්ෂා කර, වංචනික ඇමතුම් නවතා, නිවැරදි ඇමතුම් LiveKit SIP හෝ Asterisk වෙත යොමු කරයි.",
        whyUsed:
          "SLT, Dialog වැනි Telecom ආයතනවල SIP Trunk සෘජුවම සම්බන්ධ කරන විට ආරක්ෂාව, බර බෙදා හැරීම (Load Balancing) සහ නීති පාලනය සඳහා මෙය යොදා ගනී.",
        setupSteps: [
          "Docker මගින් `docker compose --profile telephony --profile opensips up -d` ක්‍රියාත්මක කරන්න.",
          "`config/opensips/opensips.cfg` ගොනුවේ ඇති සැකසුම් අවශ්‍ය පරිදි වෙනස් කරන්න (`http://127.0.0.1:8888/mi`).",
          "Models -> Voice Transport වෙතින් 'OpenSIPS Proxy + LiveKit SIP' තෝරා 'Test Connection' ඔබන්න.",
        ],
      },
      ta: {
        title: "OpenSIPS (SIP ரூட்டர் & பாதுகாப்பு Proxy / SBC)",
        tagline: "Telecom SIP இணைப்புகளைப் பாதுகாத்து வழிநடத்தும் அதிவேக SIP Proxy",
        whatIsIt:
          "விமான நிலையக் கட்டுப்பாட்டு அறை போல, OpenSIPS ஆடியோவைக் கேட்காமல் அழைப்புச் சமிக்ஞைகளை மட்டும் சரிபார்த்து பாதுகாப்பாக LiveKit SIP அல்லது FreeSWITCH-க்கு அனுப்பும்.",
        whyUsed:
          "Telecom SIP Trunk-களைப் பாதுகாப்பாக இணைக்கவும் அழைப்புகளைச் சமநிலைப்படுத்தவும் பயன்படுகிறது.",
        setupSteps: [
          "`docker compose --profile telephony --profile opensips up -d` இயக்கவும்.",
          "`config/opensips/opensips.cfg` மற்றும் `http://127.0.0.1:8888/mi` இணைப்பை Models-இல் சோதிக்கவும்.",
        ],
      },
    },
  },
  {
    id: "pipecat_jambonz",
    category: "telephony",
    relatedTab: "models",
    codeSnippet: `# Optional Pipecat WS: ws://127.0.0.1:8765
# Optional Jambonz WS: ws://127.0.0.1:3001`,
    keywords: "pipecat jambonz browser_ws websocket alternative pipeline",
    content: {
      en: {
        title: "Browser Studio, Pipecat & Jambonz Transports",
        tagline: "Use built-in Browser WebSocket out-of-the-box, or connect Pipecat / Jambonz gateways",
        whatIsIt:
          "`browser_ws` is the zero-install built-in WebSocket connection powering the Home mic & text studio. Pipecat and Jambonz are optional external open-source WebSocket bridges.",
        whyUsed:
          "Keep `browser_ws` whenever testing on a laptop microphone without any phone PBX; switch to Pipecat or Jambonz if your team already runs those servers.",
        setupSteps: [
          "To use your PC/laptop microphone cleanly with zero extra setup, select 'Browser WebSocket (Built-in)' in Models -> Voice Transport.",
          "To use Pipecat or Jambonz, start their server and paste the `ws://...` URL in Models before saving.",
        ],
      },
      si: {
        title: "වෙබ් මැදිරිය (Browser WS), Pipecat සහ Jambonz",
        tagline: "අමතර සර්වර් නොමැතිව පරිගණක මයික්‍රොෆෝනය භාවිතා කරන්න හෝ Pipecat/Jambonz සම්බන්ධ කරන්න",
        whatIsIt:
          "`browser_ws` යනු මෙම වෙබ් අඩවියේ මුල් පිටුවෙන් කෙලින්ම කතා කිරීමට භාවිතා කරන වේගවත් සම්බන්ධතාවයයි. Pipecat සහ Jambonz විකල්ප බාහිර පාලම් වේ.",
        whyUsed:
          "දුරකථන පද්ධතියක් නොමැතිව ලැප්ටොප්/පරිගණක මයික්‍රොෆෝනයෙන් පමණක් පද්ධතිය පරීක්ෂා කිරීමට `browser_ws` ඉතාම පහසුයි.",
        setupSteps: [
          "සාමාන්‍ය භාවිතය සඳහා Models -> Voice Transport හි 'Browser WebSocket' තෝරා තබන්න.",
          "Pipecat හෝ Jambonz භාවිතා කරන්නේ නම් එහි `ws://...` ලිපිනය ඇතුළත් කර සුරකින්න.",
        ],
      },
      ta: {
        title: "Browser WebSocket, Pipecat & Jambonz",
        tagline: "கணினி மைக்ரோஃபோன் மூலம் உடனே பயன்படுத்தவும் அல்லது Pipecat/Jambonz இணைக்கவும்",
        whatIsIt:
          "`browser_ws` என்பது கூடுதல் மென்பொருளின்றி முகப்புப் பக்க மைக் மூலம் பேச உதவும் உள்ளமைக்கப்பட்ட இணைப்பு.",
        whyUsed:
          "தொலைபேசி சேவையகம் இல்லாமல் உலாவியிலேயே சோதனை செய்யவும் பேசவும் மிகவும் எளிதானது.",
        setupSteps: [
          "Models -> Voice Transport-இல் 'Browser WebSocket' தேர்ந்தால் கூடுதல் அமைப்பு தேவையில்லை.",
        ],
      },
    },
  },
  {
    id: "security",
    category: "security",
    relatedTab: "studio",
    codeSnippet: `# All secrets stored in data/voicerag-local.db are AES-256-GCM encrypted.
# Only Superadmin accounts can view/modify Models & Telephony config.`,
    keywords: "security aes 256 gcm encryption sqlite rbac superadmin vault password key",
    content: {
      en: {
        title: "Security Vault, Privacy & Role Permissions",
        tagline: "AES-256-GCM encryption for API keys & SIP passwords plus Superadmin controls",
        whatIsIt:
          "A locked digital safe inside your local database. API keys, Supermemory keys, and PBX passwords are encrypted before touching disk and are never sent back in plaintext to the browser.",
        whyUsed:
          "Protects paid API keys and telecom SIP credentials while allowing staff ('Members') to safely chat and review memories without accidentally altering system settings.",
        setupSteps: [
          "Sign in with your Superadmin account and immediately change the default password (`12345678`) inside User Settings.",
          "Set a strong persistent `ENCRYPTION_MASTER_KEY` and `AUTH_JWT_SECRET` inside `.env` before deploying on a shared server.",
        ],
      },
      si: {
        title: "ආරක්ෂක සේප්පුව, පෞද්ගලිකත්වය සහ අවසර පාලනය",
        tagline: "සියලු API යතුරු සහ SIP මුරපද AES-256-GCM කේතාංකනයෙන් ආරක්ෂා කෙරේ",
        whatIsIt:
          "ඔබ ඇතුළත් කරන Gemini/Supermemory API යතුරු සහ දුරකථන මුරපද, පද්ධතියේ SQLite ගොනුව තුළ රහසිගතව (Encrypt කර) තැන්පත් කරන ඩිජිටල් සේප්පුවයි.",
        whyUsed:
          "සාමාන්‍ය කාර්ය මණ්ඩල සාමාජිකයින්ට (Members) ආයතනයේ AI හෝ දුරකථන සැකසුම් වෙනස් කිරීමට ඉඩ නොදී ආරක්ෂිතව සේවාව භාවිතා කිරීමට ඉඩ සලසයි.",
        setupSteps: [
          "පිවිසුණු පසු 'පරිශීලක සැකසුම් (User Settings)' තුළින් පෙරනිමි මුරපදය (`12345678`) වහාම වෙනස් කරන්න.",
          "සේවාදායකයක (Server) ධාවනය කරන විට `.env` ගොනුවේ ශක්තිමත් `ENCRYPTION_MASTER_KEY` සහ `AUTH_JWT_SECRET` සකසන්න.",
        ],
      },
      ta: {
        title: "பாதுகாப்பு பெட்டகம் & பயனர் அனுமதிகள்",
        tagline: "API விசைகள் மற்றும் SIP கடவுச்சொற்கள் AES-256-GCM முறையில் பாதுகாக்கப்படுகின்றன",
        whatIsIt:
          "உங்கள் API விசைகள் மற்றும் தொலைபேசி கடவுச்சொற்களைத் தடயமின்றி மறைகுறியாக்கிச் சேமிக்கும் டிஜிட்டல் பாதுகாப்புப் பெட்டகம்.",
        whyUsed:
          "உறுப்பினர்கள் பாதுகாப்பாகப் பேசவும், முதன்மை நிர்வாகி (Superadmin) மட்டுமே முக்கிய அமைப்புகளை மாற்றவும் கட்டுப்படுத்துகிறது.",
        setupSteps: [
          "உள்நுழைந்த உடனே பயனர் அமைப்புகளில் இயல்புநிலை கடவுச்சொல்லை (`12345678`) மாற்றவும்.",
        ],
      },
    },
  },
];

export function getGuideTopicById(id: InfoTopicId): GuideTopic {
  return GUIDE_TOPICS.find((t) => t.id === id) ?? GUIDE_TOPICS[0]!;
}
