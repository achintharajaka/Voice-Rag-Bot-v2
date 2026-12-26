# Voice RAG Bot

**Voice RAG Bot** is a private, open-source voice AI assistant and live speech translator built for **Sinhala (`සිංහල`)**, **Tamil (`தமிழ்`)**, and **English**.

You can use it in **two ways**:
1. **Two-Person Natural Conversation (`Conversation` mode):** Speak naturally with the AI like talking to another person. Speak in Sinhala, Tamil, or English, and hear the AI reply in **the same language** or **any of the 3 languages** you choose. If you interrupt while the AI is talking, it immediately stops speaking and listens to you.
2. **Live Speech Translator (`Translator` mode):** Speak in one language and automatically hear it translated and spoken aloud in another language using specialized Medical, Legal, Civic, or General glossaries and your own uploaded documents.

Everything runs **100% locally on your own computer** (zero paid cloud API required), or you can optionally plug in your own API key for **Google Gemini**, **Anthropic Claude**, **OpenAI**, **xAI Grok**, or **OpenRouter / Groq / Custom endpoints**.

---

## Table of Contents

- [1. What You Need Before You Start](#1-what-you-need-before-you-start)
- [2. Step-by-Step Installation & First Run](#2-step-by-step-installation--first-run)
- [3. Signing In, User Settings & System Language (`EN / සිංහල / தமிழ்`)](#3-signing-in-user-settings--system-language-en--සිංහල--தமிழ்)
- [4. How to Use Home (`Studio`), Service Diagnostics & `About & Setup`](#4-how-to-use-home-studio-service-diagnostics--about--setup)
  - [Live Service Health & Setup Diagnostics (Ready vs Action Required)](#live-service-health--setup-diagnostics-ready-vs-action-required)
  - [Two-Person Conversation Mode & Barge-In Interrupt](#two-person-conversation-mode--barge-in-interrupt)
  - [Live Translator Mode](#live-translator-mode)
  - [Echo Guard vs Interruptible Mode](#echo-guard-vs-interruptible-mode)
  - [Replaying Audio, Audio Visualizer & Themes](#replaying-audio-audio-visualizer--themes)
  - [`About & Setup` Encyclopedia (Non-Technical Guide)](#about--setup-encyclopedia-non-technical-guide)
- [5. How to Use `Models` (AI Brains, Voices & Memory Engines)](#5-how-to-use-models-ai-brains-voices--memory-engines)
  - [Option A: Free Offline Local AI (Ollama / llama.cpp / NLLB)](#option-a-free-offline-local-ai-ollama--llamacpp--nllb)
  - [Option B: Cloud AI APIs (Gemini, Claude, OpenAI, Grok, Custom)](#option-b-cloud-ai-apis-gemini-claude-openai-grok-custom)
  - [Choosing Female & Male Voices](#choosing-female--male-voices)
  - [Choosing Your Free MIT Memory Engine (OpenViking vs Hindsight vs Supermemory)](#choosing-your-free-mit-memory-engine-openviking-vs-hindsight-vs-supermemory)
- [6. How to Use `Memory` (Upload Files, Databases, Notes & Glossaries)](#6-how-to-use-memory-upload-files-databases-notes--glossaries)
- [7. How to Edit Settings (`.env` File & In-App Controls)](#7-how-to-edit-settings-env-file--in-app-controls)
- [8. Optional: Running with Docker](#8-optional-running-with-docker)
- [9. Self-Hosted Telephony: LiveKit SIP, Asterisk, FreeSWITCH & OpenSIPS](#9-self-hosted-telephony-livekit-sip-asterisk-freeswitch--opensips)
- [10. Troubleshooting for Everyday Users](#10-troubleshooting-for-everyday-users)

---

## 1. What You Need Before You Start

Before running Voice RAG Bot, make sure your computer has these free tools installed:

1. **Node.js (version 22 or newer)**
   - Download from [nodejs.org](https://nodejs.org/) (pick the LTS or Current 22+ installer).
   - Check in PowerShell / Terminal:
     ```bash
     node -v
     ```
   - On Windows, NVM for Windows can manage versions:
     ```powershell
     nvm install lts
     nvm use lts
     node -v
     ```
     If `lts` selects a Node release that is incompatible with this repository or another project, use an installed Node 22 LTS version instead. This project requires Node.js 22 or newer.
2. **pnpm (Package Manager)**
   - If you do not have `pnpm` yet, install it once with:
     ```bash
     npm install -g pnpm
     ```
     Verify with `pnpm -v`. Corepack is not required when pnpm is already installed. If `corepack enable` reports that Corepack is not recognized, continue with pnpm; enable/install Corepack separately only if a workflow specifically requires it.
3. **A Microphone and Speakers / Headphones**
   - Headphones or earphones are recommended if you want to interrupt the AI smoothly by voice without your speakers leaking sound back into your microphone.
4. **(Recommended for 100% Free Offline Chat) Ollama**
   - Download free from [ollama.com](https://ollama.com/).
   - After installing Ollama, download a fast local AI model in Terminal / PowerShell:
     ```bash
     ollama pull qwen2.5:3b-instruct-q4_K_M
     ```
   - *(If you prefer to use Gemini, Claude, OpenAI, or Grok with an API key, you do not need Ollama.)*

---

## 2. Step-by-Step Installation & First Run

Open **PowerShell** (Windows) or **Terminal** (Mac/Linux) inside the `Voice Rag Bot` project folder and follow these exact steps in order:

### Step 1: Create your settings file (`.env`)
Copy `.env.example` to `.env`:
- **Windows PowerShell:**
  ```powershell
  Copy-Item .env.example .env
  ```
- **Mac / Linux:**
  ```bash
  cp .env.example .env
  ```

### Step 2: Install all software dependencies
```bash
pnpm install
```

### Step 3: Build the application
```bash
pnpm build
```
If the build reports that it cannot resolve `@voice-rag/shared`, or its `dist/index.js`/type declarations are missing, remove the shared package's stale incremental TypeScript cache and rebuild:

- **Windows PowerShell:**
  ```powershell
  Remove-Item .\packages\shared\tsconfig.tsbuildinfo -Force -ErrorAction SilentlyContinue
  pnpm build
  ```
- **Mac/Linux:**
  ```bash
  rm -f packages/shared/tsconfig.tsbuildinfo
  pnpm build
  ```

Do not delete `node_modules` unless dependency installation is also failing; the shared package build should generate `packages/shared/dist`.

### Step 4: Download Speech, Voice & Translation Models (One-Time Download)
Run the automated setup script to download Silero VAD (voice activity detection), Sinhala/Tamil/English Male & Female Piper neural voices, Whisper speech-to-text, and HuggingFace ONNX embeddings/translation models:
```bash
node scripts/setup-models.mjs --all
```
- **Tip (NVIDIA GPU on Windows):** Pass `--cuda` along with `--all` if you have an NVIDIA GPU (`node scripts/setup-models.mjs --all --cuda`).
- **Smaller / selective downloads:**
  - `node scripts/setup-models.mjs --core` — VAD + base Sinhala/Tamil TTS only (~210 MB)
  - `node scripts/setup-models.mjs --voices` — All 6 Male & Female voices for SI/TA/EN (~315 MB)
  - `node scripts/setup-models.mjs --asr` — Whisper.cpp binary plus Sinhala (`:8081`), Tamil (`:8082`), and English (`:8084`) speech models (~480 MB)
  - `node scripts/setup-models.mjs --hf` — Offline BGE-M3 embeddings & NLLB-200 translator ONNX weights

At minimum, run `node scripts/setup-models.mjs --core` before running tests that check for `models/vad/silero_vad.onnx`.

### Step 5: Start the full system
```bash
pnpm dev
```
Wait a few seconds until you see:
`[start-dev] Voice RAG Bot UI: http://127.0.0.1:4173 | Orchestrator: http://127.0.0.1:3456`

### Step 6: Open in your browser
Open **Google Chrome** or **Microsoft Edge** and visit:
- **http://127.0.0.1:4173**

*(On mobile devices on the same Wi-Fi, you can use your computer's local IP address, though microphone access in browsers requires `127.0.0.1`/`localhost` or `https://`.)*

---

## 3. Signing In, User Settings & System Language (`EN / සිංහල / தமிழ்`)

When you open **http://127.0.0.1:4173**, you will see the **Voice RAG Bot** login screen:

- **Default Superadmin Account:**
  - **Email:** `superadmin@rag.lk`
  - **Password:** `12345678`
- **Whole-System UI Language (`English` / `සිංහල` / `தமிழ்`):**
  - Switch the **entire app UI** (sidebar menus, buttons, Home live diagnostics, Models, Memory, and the `About & Setup` guide) to **English**, **Sinhala (`සිංහල`)**, or **Tamil (`தமிழ்`)** directly on the **Sign-In screen** (top-right pill) or inside **User Settings** (click your bottom-left initials avatar). Your chosen language is persisted per user in `./data/voicerag-local.db` and `localStorage`.
  - *(Note: **System Display Language** changes app menus/guides independently from your **Spoken / Reply Language** inside Conversation/Translator mode.)*
- **Recommended First Step After Signing In:**
  1. Click your circular **initials button** (bottom-left of the sidebar on desktop, or top-right on phone) to open **User Settings**.
  2. Enter a new **Email** and/or **New Password** (minimum 8 characters) and save. Changes take effect immediately and are stored locally in `./data/voicerag-local.db`.
- **Creating Additional User Accounts:**
  - Click **Sign Up with Email** on the login screen to register standard user accounts. *(Standard users can chat, translate, and manage their own personal memories, while system-wide AI keys, memory engine configuration, telephony settings, and shared file uploads are protected for `superadmin`.)*
- **Sign in with Gmail:**
  - Works out of the box in local `@gmail.com` mode, or supports official Google OAuth 2.0 when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are added to `.env`.
- **Erasing Saved Data:**
  - In **User Settings** (or the **Memory** page), click **Clear All My Data** to wipe saved conversations and personal memories locally.

---

## 4. How to Use Home (`Studio`), Service Diagnostics & `About & Setup`

Notice the navigation rail on the left side (or bottom bar on mobile):
- **`Home`** (`Studio`): Live Service Health & Setup Diagnostics card, microphone controls, audio visualizer, and conversation transcript.
- **`Models`**: Switch AI brain (Ollama / Gemini / Claude / OpenAI / Grok), choose Male/Female voices, switch Memory Engine (`OpenViking` / `Hindsight` / `Supermemory`), and configure Telephony (`LiveKit SIP` / `Asterisk` / `FreeSWITCH` / `OpenSIPS` / `Pipecat` / `Jambonz` / `Browser WebSocket`).
- **`Memory`**: Upload PDFs, Excel files, CSVs, Word docs, SQLite databases, SQL schemas, view user profiles/insights, and manage glossaries.
- **`About & Setup`**: Interactive, searchable, non-technical system encyclopedia explaining every tool and step-by-step setup instructions in English, Sinhala, or Tamil.

### Live Service Health & Setup Diagnostics (Ready vs Action Required)

At the top of **Home**, the **System Health & Setup Diagnostics** card continuously inspects all subsystems via `/health` and WebSocket `system_status`. It marks a service (and the overall `All Systems Ready` badge) **`Ready`** **only** when the underlying engines are genuinely running and verified:

- **AI Conversation Brain:** Live-verifies Google Gemini API keys & selected models (via `:countTokens`), verifies that the configured Ollama model is actually pulled locally, and tracks runtime HTTP errors. If misconfigured or missing a key, shows **`Setup Needed`** instead of silently claiming `Ready`.
- **Voice Recognition (`Whisper STT`):** Checks all three dedicated HTTP ports — Sinhala (`:8081`), Tamil (`:8082`), and English (`:8084`) — reporting exact missing ports if any server is offline.
- **Voice Activity & Interrupt (`Silero VAD`):** Verifies `silero_vad.onnx` is loaded (vs RMS fallback).
- **Translation Bridge (`NLLB-200`) & Neural Voices (`Piper / MMS TTS`):** Verifies offline translation and Sinhala/Tamil/English voice ONNX files.
- **Memory & RAG Engine:** Checks MCP connection plus external API connectivity when running Supermemory Cloud API or external Hindsight/OpenViking daemons.
- **Phone Line / Voice Transport:** Checks `Browser WebSocket` or your active SIP/PBX backend (`LiveKit + SIP`, `Asterisk`, `FreeSWITCH`, `OpenSIPS`, `Pipecat`, `Jambonz`).

Whenever any card shows **`Warning`** or **`Setup Needed`**, click **`How to Setup`** on that card to jump directly to that exact technology's step-by-step instructions inside **`About & Setup`**, or click **`Open Models`** / **`Open Memory`** to enter keys or activate engines immediately.

### Two-Person Conversation Mode & Barge-In Interrupt

At the top-left of the **Studio** card, select **`Conversation`**:

1. **Choose `You Speak`:** Tap **සිංහල** (Sinhala), **தமிழ்** (Tamil), or **English**.
   - *(Tip: In the `Routing` dropdown below, set **Auto Detect** if you want to mix Sinhala, Tamil, and English freely and let Voice RAG Bot detect your spoken language automatically!)*
2. **Choose `AI Replies In`:**
   - **`AI Replies: Same (...)`** — If you speak Sinhala, the AI answers in Sinhala. If you speak Tamil, it answers in Tamil. If you speak English, it answers in English.
   - **Or pick a specific language** (`AI Replies: සිංහල`, `தமிழ்`, or `English`) — for example, you can ask a question in Sinhala and hear the AI converse back in English or Tamil!
3. **Click `Start Conversation`:**
   - Allow browser microphone access when asked.
   - Start talking normally! Whenever you pause briefly (~0.35s), the system automatically finishes listening to your sentence, checks your uploaded files & memory, thinks of a reply, and speaks back to you.
   - **No need to press any button between turns** — keep talking back and forth like a phone call until you click **`End Conversation`**.
4. **Interrupting While the AI Is Speaking (Barge-In):**
   - Just **start talking while the AI is speaking** (for example, *"Wait..."* or *"නවත්තන්න..."*).
   - Within ~60 milliseconds of detecting your voice, Voice RAG Bot **immediately stops playing audio**, cancels the old reply, listens to your new sentence, and answers your interruption naturally!
   - You can also click the red **`Interrupt AI`** button at any time to stop the AI immediately.

### Live Translator Mode

Select **`Translator`** at the top of the **Studio** card when two people speaking different languages want direct translation:

1. Pick the speaker's language (`සිංහල`, `தமிழ்`, or `English`) and the **`To ...`** target language (or click the **Swap** arrows to flip them).
2. Click **`Speak Now`** for Person A, or **`Reply (...)`** for Person B to reply back in their own language.
3. Choose **Domain** (`Medical`, `Legal`, `Civic`, `General`) and **Dialect** (`Jaffna Tamil`, `Up-Country`, `Standard`) for accurate domain terminology.

### Echo Guard vs Interruptible Mode

- **`Interruptible (Barge-In)`** *(Default)*: Your microphone stays open while the AI speaks so you can disturb/interrupt naturally at any moment. Works best with headphones or laptop echo cancellation.
- **`Echo Guard On`**: Automatically mutes your microphone while the AI is speaking aloud. Click the button to toggle this **On** if you are using loud external speakers without headphones and the AI accidentally hears itself.

### Replaying Audio, Audio Visualizer & Themes

- **Replay Any Message:** Every user message and AI reply in the transcript has a small **`Speak`** button to hear that exact line spoken aloud again in its language using the selected Male or Female voice.
- **Audio Visualizer:** Switch between **`Bars`**, **`Orb`**, and **`Wave`** animations that pulse to bass beats, mids, and highs of both your voice and the AI's voice.
- **Save / New Chat / Export:** Click **`Save Memory`** on any helpful turn to remember it forever, **`New Chat`** to start a fresh conversation while keeping past chats in the history dropdown, or **`Export JSON`** to save the transcript to a file.
- **Dark / Light Theme:** Click the **Moon / Sun** button in the sidebar or mobile header anytime.

### `About & Setup` Encyclopedia (Non-Technical Guide)

Click **`About & Setup`** in the sidebar (or whenever clicking **`How to Setup`** on a Home warning card):
- Read **How Voice RAG Bot Works (In 4 Simple Steps)** in plain everyday language (English, Sinhala, or Tamil).
- Filter by **All Tools**, **AI Brain & Speech**, **Memory & RAG**, **Phone Lines & SIP**, or **Security & Privacy**, or search any tool by name.
- Each tool card shows its **Current Live Status**, **"What is this tool?"**, **"Why do we use it here?"**, exact **Step-by-step setup instructions**, CLI/config snippets, and quick buttons to open **Models** or **Memory**.

---

## 5. How to Use `Models` (AI Brains, Voices & Memory Engines)

Click **`Models`** (or **`AI APIs`** on mobile) to configure how Voice RAG Bot thinks, speaks, and remembers.

### Option A: Free Offline Local AI (Ollama / llama.cpp / NLLB)
1. Pick **Ollama (Local GPU / CPU)** in the AI Service list.
2. Make sure Ollama is running on your PC (`ollama serve` usually starts automatically when you install Ollama).
3. Keep the Endpoint URL as `http://127.0.0.1:11434`.
4. Click **`Fetch`** to list all Ollama models you installed (such as `qwen2.5:3b-instruct-q4_K_M`, `llama3.1:8b`, or `gemma2:9b`), or type any model name in **Custom Model Identifier**.
5. Click **`Save and Activate`**.

*(You can also choose **`llama.cpp Server (Local)`** on port `8083`, or **`Local NLLB-200 ONNX Only`** for fast offline translation/replies without an LLM.)*

### Option B: Cloud AI APIs (Gemini, Claude, OpenAI, Grok, Custom)
1. Click the provider you want (**Google Gemini API**, **Anthropic Claude API**, **OpenAI API**, **xAI Grok API**, or **Custom OpenAI-Compatible** such as OpenRouter or Groq).
2. Paste your API key into **API Key**. Your key is stored **encrypted inside local SQLite on your server** (`AES-256-GCM`) and is never left in browser storage.
3. Click **`Refresh Models`** — Voice RAG Bot connects directly using your key (`x-goog-api-key` header for Gemini) and populates the dropdown with live models (e.g., `gemini-3.5-flash-lite` or `gemini-4-hydrogen`).
4. Pick your model and click **`Save & Activate`** — Voice RAG Bot verifies your key and selected model live (for Gemini via `:countTokens`) before saving.

### Choosing Female & Male Voices
Scroll to **Trilingual Voice Models and Speech Engines**:
- **Sinhala (`sin_Sinh`):** Female (`Kavya`) & Male (`Kasun`)
- **Tamil (`tam_Taml`):** Female (`Nila`) & Male (`Valluvar`)
- **English (`eng_Latn`):** Female (`Amy`) & Male (`Ryan`)

Click **`Use`** to select a voice or **`Test`** to preview how it sounds immediately. Also verify all bottom health badges (`Silero VAD`, `Whisper Sinhala :8081`, `Whisper Tamil :8082`, `Whisper English :8084`, `NLLB-200 600M`, `Memory`) show ready.

### Choosing Your Free MIT Memory Engine (OpenViking vs Hindsight vs Supermemory)

In the **Free MIT Memory & RAG Engine** card on the **`Models`** page (or using the quick toggle at the top of the **`Memory`** page), you can switch anytime between three open-source MIT architectures — **all of your uploaded files, glossaries, and saved memories stay intact when you switch**:

| Engine | Open-Source Architecture & License | Best For | How It Works Locally |
| :--- | :--- | :--- | :--- |
| **OpenViking Context DB** | `Apache-2.0 / MIT Local` | Structured documents, glossaries & `viking://` file-like RAG | Hybrid LanceDB vector (`Xenova/bge-m3`) + keyword search over hierarchical `viking://` paths. |
| **Hindsight Agent Memory** | `MIT License` (`vectorize-io/hindsight` architecture) | Smart multi-fact recall & evolving observations over time | Splits inputs into **World Facts**, **Experiences**, & **Opinions**; runs **4-way TEMPR RRF Recall** (Semantic + BM25 Keyword + Entity Graph + Time Recency); generates **Reflect** observations. |
| **Supermemory Graph** | `MIT License` (`supermemoryai/supermemory` architecture) | Remembering user details & updating outdated facts automatically | Extracts a **Static + Dynamic User Profile** (name, allergies, language preferences, recent topic) and uses graph **`supersedes`** edges so new updates override contradicting old facts. |

#### Choosing `Embedded` vs `Cloud API (Supermemory API Key)` vs `Self-Hosted Local Daemon`
- **`Embedded Free MIT Local (Zero Setup)` *(Default & Recommended for offline)*:** Everything runs built-in inside Voice RAG Bot with zero extra downloads or servers needed.
- **`Supermemory Cloud API (with your Supermemory API Key)`:** Select **`Supermemory Graph`** in `Models`, click **`Cloud API (api.supermemory.ai)`**, paste your **`sm_...` API Key** (encrypted in SQLite via `AES-256-GCM`) and optional **Namespace** (default `default`), click **`Test`**, and click **`Activate Memory Engine`**. You can also set `MEMORY_ENGINE=supermemory`, `MEMORY_ENGINE_MODE=external_local`, `SUPERMEMORY_URL=https://api.supermemory.ai`, `SUPERMEMORY_API_KEY=sm_...`, and `SUPERMEMORY_NAMESPACE=default` in `.env`.
- **`Self-Hosted Local Daemon + Embedded MIT Fallback` *(Optional Advanced)*:** If you run the external open-source MIT Hindsight Docker container (`http://127.0.0.1:8888`) or self-hosted Supermemory Local daemon (`http://127.0.0.1:6767`), switch Runtime Mode to External Server, verify the URL, click **`Test`**, and click **`Activate Memory Engine`**. If the external server is unreachable, Voice RAG Bot automatically falls back to its built-in MIT engine so nothing breaks.

---

## 6. How to Use `Memory` (Upload Files, Databases, Notes & Glossaries)

Open the **`Memory`** tab to teach Voice RAG Bot your own data:

1. **Upload Files (`Add Entry -> File or Schema` or `Ingest Data`):**
   - Drag or choose files up to 15 MB:
     - **Documents:** PDF (`.pdf`), Word (`.docx`), Markdown (`.md`), Plain Text (`.txt`)
     - **Spreadsheets:** Excel (`.xlsx`, `.xls`, `.ods`), CSV / TSV (`.csv`, `.tsv` — CSVs with `sinhala_term,tamil_standard,english_alias` columns automatically import into your glossary too!)
     - **Databases & Schemas:** SQLite (`.db`, `.sqlite`, `.sqlite3`), SQL DDL (`.sql`), Prisma (`.prisma`), JSON (`.json`), YAML (`.yaml`/`.yml`)
   - Or paste raw text / SQL DDL directly and click **`Index Schema or Text`**.
2. **Save & Prioritize User Memories (`Add Entry -> Save Memory`):**
   - Save permanent notes (e.g., *"Always address patient respectfully"*, *"Clinic opens at 8 AM"*).
   - Switch to the **`Memories`** filter tab and drag items by the **`⋮⋮` handle** to reorder priority!
3. **Add Custom Glossaries (`Add Entry -> Glossary Term`):**
   - Add exact Sinhala, Standard Tamil, Regional Dialect (Jaffna / Up-Country), and English term mappings so the AI always uses your exact preferred words.
4. **Inspect Live Hindsight / Supermemory Insights:**
   - When **Hindsight** is active, the top of `Memory` shows your live **Bank Units & Reflect Observations**.
   - When **Supermemory** is active, it shows your live **Static Profile**, **Dynamic Context**, **Graph Edges**, and **Superseded (forgotten)** fact count.

---

## 7. How to Edit Settings (`.env` File & In-App Controls)

### Everyday Settings (No File Editing Needed)
Most settings are saved automatically per user in SQLite when you change them inside the web app:
- Interaction mode (`Conversation` vs `Translator`), Spoken language & AI reply language
- AI Provider (`Ollama`, `Gemini`, `Claude`, `OpenAI`, `Grok`, etc.), Model, and encrypted API keys
- Voice Persona (`Female` / `Male`), TTS On/Off, Interruptible Barge-In vs Echo Guard, Auto-Update Memory
- Active Memory Engine (`OpenViking`, `Hindsight`, `Supermemory`) & Runtime mode
- Theme (`Dark` / `Light`), Email & Password

### System & Server Settings (`.env` File)
To customize ports, microphone sensitivity, paths, or startup defaults, open the **`.env`** file in Notepad, VS Code, or any text editor, make your edits, and restart `pnpm dev`.

| Setting in `.env` | Default Value | What It Controls (Plain English) |
| :--- | :--- | :--- |
| `WEB_PORT` | `4173` | Web browser port (`http://127.0.0.1:4173`). Change if another app uses 4173. |
| `ORCHESTRATOR_PORT` | `3456` | Backend voice server port. |
| `WHISPER_SI_URL` / `WHISPER_TA_URL` / `WHISPER_EN_URL` | `:8081` / `:8082` / `:8084` | Dedicated local `whisper.cpp` HTTP servers for Sinhala, Tamil, and English speech recognition. |
| `MEMORY_ENGINE` | `openviking` | Starting memory engine (`openviking`, `hindsight`, or `supermemory`). *(In-app selection overrides this after saving.)* |
| `MEMORY_ENGINE_MODE` | `embedded` | `embedded` (built-in free MIT) or `external_local` (Supermemory Cloud API or external local daemon). |
| `HINDSIGHT_URL` | `http://127.0.0.1:8888` | URL if running external MIT Hindsight Docker server. |
| `SUPERMEMORY_URL` | `http://127.0.0.1:6767` | External Supermemory URL (`https://api.supermemory.ai` for Cloud API, or local daemon URL). |
| `SUPERMEMORY_API_KEY` / `SUPERMEMORY_NAMESPACE` | *(blank)* / `default` | Optional Supermemory Cloud API key (`sm_...`) and user/org namespace. |
| `VOICE_TRANSPORT` | `livekit` | Active voice transport (`livekit`, `asterisk`, `freeswitch`, `opensips`, `pipecat`, `jambonz`, `browser_ws`). |
| `ASTERISK_AUDIOSOCKET_PORT` / `ASTERISK_ARI_URL` | `9092` / *(blank)* | Direct Asterisk `chan_audiosocket` TCP port and optional ARI REST endpoint (`http://127.0.0.1:8088/ari`). |
| `FREESWITCH_ESL_HOST` / `FREESWITCH_ESL_PORT` | `127.0.0.1` / `8021` | FreeSWITCH Event Socket Library host and port alongside `/ws/freeswitch` (`mod_audio_stream`). |
| `OPENSIPS_MI_URL` | `http://127.0.0.1:8888/mi` | OpenSIPS `mi_http` JSON-RPC control endpoint when running OpenSIPS proxy in front of LiveKit SIP. |
| `VAD_THRESHOLD` | `0.5` | Microphone speech sensitivity (`0.3` = more sensitive in quiet rooms; `0.7` = ignores more background noise). |
| `VAD_TRAIL_SILENCE_MS` | `350` | How long (in milliseconds) to wait after you stop speaking before sending your sentence (`350` = fast reply; `600` = gives you more time to pause mid-sentence). |
| `LLM_PROVIDER` | `ollama` | Default AI provider on first boot (`ollama`, `gemini`, `claude`, `openai`, `grok`, `local_nllb`, etc.). |
| `AI_MODEL` | `qwen2.5:3b-instruct-q4_K_M` | Default Ollama/AI model ID. |
| `OLLAMA_HOST` | `http://127.0.0.1:11434` | Local Ollama server address. |
| `GEMINI_API_KEY` / `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `XAI_API_KEY` | *(blank)* | Optional fallback API keys from `.env` (you can also enter keys securely in the **Models** UI instead). |
| `ASR_FALLBACK_ONNX` | `false` | Set to `true` to use ONNX Whisper inside Node.js if external `whisper-server` processes are offline. |
| `HF_LOCAL_ONLY` | `false` | Set to `true` after running `setup-models.mjs --all` for strict 100% air-gapped offline operation without contacting HuggingFace. |
| `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET` | *(blank)* | Optional real Google OAuth 2.0 credentials for Google Workspace/Gmail SSO login button. |
| `AUTH_SECRET` | *(blank)* | Optional secret string used to encrypt server-side API keys (if blank, a secure 256-bit key is auto-generated and saved in `./data/voicerag-local.db`). |

---

## 8. Optional: Running with Docker

If you prefer Docker containers (includes MCP HTTP server, Orchestrator, Nginx UI, Sinhala/Tamil CUDA Whisper servers, and Ollama):

```bash
docker compose up --build
```
Then open **http://127.0.0.1:8080**.

### Windows Docker Desktop check

Docker Desktop must be running before Compose can connect. Start Docker Desktop and wait until its engine is ready, then verify:

```powershell
docker context use desktop-linux
docker info
docker compose -f docker-compose.yml up -d
```

The project Dockerfiles install pnpm 12.23.0 directly and use `.dockerignore` to exclude host `node_modules`, `dist`, and TypeScript build-cache files. This keeps Windows/macOS/Linux host dependency links from being copied into Linux containers.

If `docker info` reports that it cannot connect to `npipe:////./pipe/dockerDesktopLinuxEngine`, or Docker Desktop reports a backend/WSL error:

1. Open Docker Desktop and wait for the engine status to become ready.
2. In an elevated PowerShell, verify/update WSL and virtualization support:
   ```powershell
   wsl --status
   wsl --update
   wsl --set-default-version 2
   ```
3. Restart Windows if WSL or Windows virtualization features were enabled or updated.
4. Start Docker Desktop again and retry `docker info`.

The Compose Whisper services use CUDA images. Confirm Docker Desktop GPU support and NVIDIA driver/container support when using GPU acceleration. CPU-only/non-NVIDIA hosts may need to use or modify the Whisper image/configuration instead of assuming the CUDA services will start.

---

## 9. Self-Hosted Telephony: LiveKit SIP, Asterisk, FreeSWITCH & OpenSIPS

Voice RAG Bot includes a swappable `VOICE_TRANSPORT` abstraction across **7 open-source transports** so you can integrate virtually any IP-PBX or carrier SIP setup with zero cloud lock-in. Browser Studio (`/ws`) keeps working at all times alongside any telephony transport:

| Transport ID | Architecture & Media Path | Control Protocol | Reference Config |
| :--- | :--- | :--- | :--- |
| **`livekit`** *(Default)* | Self-hosted `livekit-server` (`7880`) + `livekit-sip` (`5060`) + `redis` | LiveKit RoomService & SipClient | [`config/livekit.yaml`](config/livekit.yaml), [`config/sip.yaml`](config/sip.yaml) |
| **`asterisk`** | Direct `chan_audiosocket` TCP binary PCM (`:9092`, zero extra media server) | Asterisk ARI HTTP REST (`:8088/ari`) | [`config/asterisk/extensions.conf`](config/asterisk/extensions.conf), [`config/asterisk/pjsip.conf`](config/asterisk/pjsip.conf) |
| **`freeswitch`** | WebSocket `mod_audio_stream` (`/ws/freeswitch`) | FreeSWITCH ESL TCP (`:8021`) | [`config/freeswitch/dialplan.xml`](config/freeswitch/dialplan.xml) |
| **`opensips`** | OpenSIPS carrier SIP Proxy/SBC (`:5062` -> `livekit-sip:5060`) | OpenSIPS `mi_http` JSON-RPC (`:8888/mi`) | [`config/opensips/opensips.cfg`](config/opensips/opensips.cfg) |
| **`pipecat`** | Pipecat WebRTC / WebSocket voice pipeline (`/ws/pipecat`) | WebSocket JSON | — |
| **`jambonz`** | Jambonz CPaaS WebSocket audio/control (`/ws/jambonz`) | Jambonz WebSocket verbs | — |
| **`browser_ws`** | Built-in Browser Studio AudioWorklet (`ws://127.0.0.1:3456/ws`) | Studio WebSocket protocol | — |

### Option A: LiveKit + LiveKit SIP + Redis (Recommended for WebRTC + SIP)
```bash
docker compose --profile telephony up -d redis livekit-server livekit-sip
```
This starts **Redis** (`6379`), **LiveKit Server** (`ws://127.0.0.1:7880`), and **LiveKit SIP Bridge** (`5060/udp+tcp`, RTP `10000-20000`, `config/sip.yaml`). Then configure your PBX/trunk in **`Models -> Voice Transport & SIP / PBX`**, click **`Test Connection`**, and **`Save & Activate`**.

### Option B: OpenSIPS Carrier SIP Proxy / SBC + LiveKit SIP
OpenSIPS acts as a pure carrier-grade SIP signaling firewall/proxy/registrar in front of LiveKit SIP (it routes `INVITE` dialogs without decoding RTP audio itself):
```bash
docker compose --profile telephony --profile opensips up -d
```
Customize trunk rules in [`config/opensips/opensips.cfg`](config/opensips/opensips.cfg) (`SIP :5062` forwarding to `livekit-sip:5060`, control API at `http://127.0.0.1:8888/mi`), then select **OpenSIPS Proxy + LiveKit SIP** in **`Models`**.

### Option C: Asterisk / FreePBX Direct AudioSocket + ARI (Zero Docker)
When you already run Asterisk or FreePBX, select **`Asterisk AudioSocket + ARI`** in **`Models -> Voice Transport & SIP / PBX`**:
1. Orchestrator listens directly for `chan_audiosocket` binary TCP frames on port **`9092`** (`ASTERISK_AUDIOSOCKET_PORT=9092`) with automatic `0x10` 8 kHz ↔ 16 kHz resampling, `0x03` DTMF, and `0x00` hangup.
2. Add the dialplan from [`config/asterisk/extensions.conf`](config/asterisk/extensions.conf) (e.g. dial `5000` -> `AudioSocket(${CHANNEL(uniqueid)},127.0.0.1:9092)`) or create a PJSIP trunk using [`config/asterisk/pjsip.conf`](config/asterisk/pjsip.conf).
3. Enter your **Asterisk ARI REST URL** (`http://127.0.0.1:8088/ari`), **ARI Username**, and **ARI Password** (stored encrypted via `AES-256-GCM`) to enable call transfer & hangup controls.

### Option D: FreeSWITCH / FusionPBX (`mod_audio_stream` + ESL)
Select **`FreeSWITCH (mod_audio_stream / ESL)`** in **`Models -> Voice Transport & SIP / PBX`**:
1. Point FreeSWITCH `mod_audio_stream` (`uuid_audio_stream` in [`config/freeswitch/dialplan.xml`](config/freeswitch/dialplan.xml)) to `ws://<BOT_IP>:3456/ws/freeswitch`.
2. Enter your **FreeSWITCH ESL Host**, **ESL TCP Port** (`8021`), and **ESL Password** (stored encrypted via `AES-256-GCM`) for `uuid_transfer`, `uuid_kill`, and `uuid_send_dtmf` call control.

All telephony transports apply **Voice-Only Telephony Guardrails** (`PCMU`/`PCMA`/`Opus` <-> `16 kHz` resampling, Markdown/URL/emoji stripping, concise 1–3 sentence spoken replies, Silero VAD barge-in, and MCP tools `sip_transfer_extension`, `sip_hangup`, `sip_send_dtmf`).

---

## 10. Troubleshooting for Everyday Users

- **The shared workspace package cannot be resolved (`@voice-rag/shared`, missing `dist/index.js` or declarations):**
  - The shared package may have stale TypeScript incremental build state or may not have built.
  - Remove `packages/shared/tsconfig.tsbuildinfo` (PowerShell: `Remove-Item .\packages\shared\tsconfig.tsbuildinfo -Force -ErrorAction SilentlyContinue`) and run `pnpm build` again.
- **Tests fail because `models/vad/silero_vad.onnx` does not exist:**
  - Run `node scripts/setup-models.mjs --core` (or `--all` for the full model set), then rerun `pnpm test`.
- **`corepack` is not recognized:**
  - Corepack is not required if pnpm is already installed and `pnpm -v` works. Run pnpm commands normally. If you need Corepack for another workflow, enable/install Corepack for the active Node installation separately.
- **Docker reports `dockerDesktopLinuxEngine` or "The system cannot find the file specified":**
  - Start Docker Desktop and wait for the engine to be ready. Verify `docker context use desktop-linux` and `docker info`. If the pipe/engine is still missing, update WSL (`wsl --update`) and restart Windows/Docker Desktop as described in the Docker section.
- **Docker build fails with `Cannot find module .../node_modules/typescript/bin/tsc`:**
  - Rebuild without cached Docker layers: `docker compose build --no-cache`.
  - Confirm the repository root contains `.dockerignore` and that it excludes `**/node_modules`, `**/dist`, and `**/*.tsbuildinfo`.
  - The Dockerfiles install pnpm 12.23.0 directly; do not replace that setup with a different pnpm/Corepack version unless the lockfile and project are updated together.
- **Docker build fails resolving/downloading `api.nuget.org` (for example `getaddrinfo ENOTFOUND api.nuget.org`)**
  - Test container DNS with `docker run --rm alpine nslookup api.nuget.org`.
  - If that fails, restart Docker Desktop, disconnect/reconnect VPN or corporate proxy, and retry the build. Check Docker Desktop's network/DNS settings and any Windows firewall/proxy/VPN rules for `api.nuget.org`.
  - The `onnxruntime-node` postinstall downloads runtime packages from NuGet; the build requires HTTPS/DNS access to both npm and `api.nuget.org`.
- **Microphone does not respond or asks repeatedly for permission:**
  - Make sure you opened **http://127.0.0.1:4173** (Chrome/Edge allow microphone access on `127.0.0.1` and `localhost`, whereas plain `http://192.168.x.x` may be blocked by browser security). Check the padlock/microphone icon next to the browser address bar.
- **The AI stops talking on its own when no one spoke:**
  - Speaker volume may be feeding back into the laptop microphone. Put on headphones, OR click **`Interruptible (Barge-In)`** on the main screen to switch to **`Echo Guard On`** so the microphone pauses while the AI speaks.
- **"Could not transcribe speech" / Whisper offline:**
  - Make sure you ran `node scripts/setup-models.mjs --asr` so `models/bin/whisper-server.exe` and `models/asr/*.bin` exist, OR set `ASR_FALLBACK_ONNX=true` in `.env`.
- **AI replies feel slow or say "Start Ollama locally":**
  - In **Conversation** mode, ensure **Ollama** is running (`ollama run qwen2.5:3b-instruct-q4_K_M` to test), OR enter a fast cloud API key (Gemini, OpenAI, Claude, or Grok) in the **`Models`** tab.
- **"Offline" WebSocket badge:**
  - Check your terminal window where `pnpm dev` is running to confirm both Orchestrator (`:3456`) and Web (`:4173`) started cleanly, then refresh the page.
- **Run Developer Checks & Tests:**
  ```bash
  pnpm build
  pnpm typecheck
  node scripts/setup-models.mjs --core
  pnpm test
  ```
