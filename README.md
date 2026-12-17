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
- [3. Signing In & Account Settings](#3-signing-in--account-settings)
- [4. How to Use the Main Screen (`Studio` / `Voice`)](#4-how-to-use-the-main-screen-studio--voice)
  - [Two-Person Conversation Mode & Barge-In Interrupt](#two-person-conversation-mode--barge-in-interrupt)
  - [Live Translator Mode](#live-translator-mode)
  - [Echo Guard vs Interruptible Mode](#echo-guard-vs-interruptible-mode)
  - [Replaying Audio, Audio Visualizer & Themes](#replaying-audio-audio-visualizer--themes)
- [5. How to Use `Models` (AI Brains, Voices & Memory Engines)](#5-how-to-use-models-ai-brains-voices--memory-engines)
  - [Option A: Free Offline Local AI (Ollama / llama.cpp / NLLB)](#option-a-free-offline-local-ai-ollama--llamacpp--nllb)
  - [Option B: Cloud AI APIs (Gemini, Claude, OpenAI, Grok, Custom)](#option-b-cloud-ai-apis-gemini-claude-openai-grok-custom)
  - [Choosing Female & Male Voices](#choosing-female--male-voices)
  - [Choosing Your Free MIT Memory Engine (OpenViking vs Hindsight vs Supermemory)](#choosing-your-free-mit-memory-engine-openviking-vs-hindsight-vs-supermemory)
- [6. How to Use `Memory` (Upload Files, Databases, Notes & Glossaries)](#6-how-to-use-memory-upload-files-databases-notes--glossaries)
- [7. How to Edit Settings (`.env` File & In-App Controls)](#7-how-to-edit-settings-env-file--in-app-controls)
- [8. Optional: Running with Docker](#8-optional-running-with-docker)
- [9. Self-Hosted Telephony, LiveKit SIP & PBX Setup](#9-self-hosted-telephony-livekit-sip--pbx-setup)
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
2. **pnpm (Package Manager)**
   - If you do not have `pnpm` yet, install it once with:
     ```bash
     npm install -g pnpm
     ```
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

### Step 4: Download Speech, Voice & Translation Models (One-Time Download)
Run the automated setup script to download Silero VAD (voice activity detection), Sinhala/Tamil/English Male & Female Piper neural voices, Whisper speech-to-text, and HuggingFace ONNX embeddings/translation models:
```bash
node scripts/setup-models.mjs --all
```
- **Tip (NVIDIA GPU on Windows):** Pass `--cuda` along with `--all` if you have an NVIDIA GPU (`node scripts/setup-models.mjs --all --cuda`).
- **Smaller / selective downloads:**
  - `node scripts/setup-models.mjs --core` — VAD + base Sinhala/Tamil TTS only (~210 MB)
  - `node scripts/setup-models.mjs --voices` — All 6 Male & Female voices for SI/TA/EN (~315 MB)
  - `node scripts/setup-models.mjs --asr` — Whisper.cpp binary & Sinhala/Tamil speech models (~480 MB)
  - `node scripts/setup-models.mjs --hf` — Offline BGE-M3 embeddings & NLLB-200 translator ONNX weights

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

## 3. Signing In & Account Settings

When you open **http://127.0.0.1:4173**, you will see the **Voice RAG Bot** login screen:

- **Default Superadmin Account:**
  - **Email:** `superadmin@rag.lk`
  - **Password:** `12345678`
- **Recommended First Step After Signing In:**
  1. Click your circular **initials button** (bottom-left of the sidebar on desktop, or top-right on phone).
  2. Enter a new **Email** and/or **New Password** (minimum 8 characters) and save. Changes take effect immediately and are stored locally in `./data/voicerag-local.db`.
- **Creating Additional User Accounts:**
  - Click **Create Account (Email)** on the login screen to register standard user accounts. *(Standard users can chat, translate, and manage their own personal memories, while system-wide API keys, memory engine configuration, and shared file uploads are protected for the `superadmin` account.)*
- **Sign in with Gmail:**
  - Works out of the box in local `@gmail.com` mode, or supports official Google OAuth 2.0 when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are added to `.env`.
- **Erasing Saved Data:**
  - In **Account Settings** (or the **Memory** page), click **Clear All Data -> Erase Permanently** to wipe saved conversations and memories locally.

---

## 4. How to Use the Main Screen (`Studio` / `Voice`)

Notice the navigation bar on the left side (or bottom bar on mobile):
- **`Studio` / `Voice`**: Your live microphone, audio visualizer, and conversation transcript.
- **`Models` / `AI APIs`**: Switch AI brain (Ollama / Gemini / Claude / OpenAI / Grok), choose Male/Female voices, and switch Memory Engine (`OpenViking` / `Hindsight` / `Supermemory`).
- **`Memory`**: Upload PDFs, Excel files, CSVs, Word docs, SQLite databases, SQL schemas, view user profiles/insights, and manage glossaries.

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
2. Paste your API key into **Enter API Key**. Your key is stored **encrypted inside local SQLite on your server** (`AES-256-GCM`) and is never left in browser storage.
3. Click **`Fetch`** — Voice RAG Bot connects directly using your key and populates the live dropdown with all models available on your account (including newest Gemini / Claude / GPT / Grok versions).
4. Pick your model and click **`Save and Activate`**.

### Choosing Female & Male Voices
Scroll to **Trilingual Voice Models and Speech Engines**:
- **Sinhala (`sin_Sinh`):** Female (`Kavya`) & Male (`Kasun`)
- **Tamil (`tam_Taml`):** Female (`Nila`) & Male (`Valluvar`)
- **English (`eng_Latn`):** Female (`Amy`) & Male (`Ryan`)

Click **`Use`** to select a voice or **`Test`** to preview how it sounds immediately. Also verify all bottom health badges (`Silero VAD`, `Whisper Sinhala`, `Whisper Tamil`, `NLLB-200 600M`, `Memory`) show ready.

### Choosing Your Free MIT Memory Engine (OpenViking vs Hindsight vs Supermemory)

In the **Free MIT Memory & RAG Engine** card on the **`Models`** page (or using the quick toggle at the top of the **`Memory`** page), you can switch anytime between three open-source MIT architectures — **all of your uploaded files, glossaries, and saved memories stay intact when you switch**:

| Engine | Open-Source Architecture & License | Best For | How It Works Locally |
| :--- | :--- | :--- | :--- |
| **OpenViking Context DB** | `Apache-2.0 / MIT Local` | Structured documents, glossaries & `viking://` file-like RAG | Hybrid LanceDB vector (`Xenova/bge-m3`) + keyword search over hierarchical `viking://` paths. |
| **Hindsight Agent Memory** | `MIT License` (`vectorize-io/hindsight` architecture) | Smart multi-fact recall & evolving observations over time | Splits inputs into **World Facts**, **Experiences**, & **Opinions**; runs **4-way TEMPR RRF Recall** (Semantic + BM25 Keyword + Entity Graph + Time Recency); generates **Reflect** observations. |
| **Supermemory Graph** | `MIT License` (`supermemoryai/supermemory` architecture) | Remembering user details & updating outdated facts automatically | Extracts a **Static + Dynamic User Profile** (name, allergies, language preferences, recent topic) and uses graph **`supersedes`** edges so new updates override contradicting old facts. |

#### Choosing `Embedded` vs `Self-Hosted Local Daemon`
- **`Embedded Free MIT Local (Zero Setup)` *(Default & Recommended)*:** Everything runs built-in inside Voice RAG Bot with zero extra downloads or servers needed.
- **`Self-Hosted Local Daemon + Embedded MIT Fallback` *(Optional Advanced)*:** If you run the external open-source MIT Hindsight Docker container (`http://127.0.0.1:8888`) or self-hosted Supermemory Local daemon (`npx supermemory local` at `http://127.0.0.1:6767`), switch Runtime Mode to Self-Hosted Local Daemon, verify the URL, click **`Test`**, and click **`Activate Memory Engine`**. If the external daemon is stopped, Voice RAG Bot automatically falls back to its built-in MIT engine so nothing breaks.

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
| `MEMORY_ENGINE` | `openviking` | Starting memory engine (`openviking`, `hindsight`, or `supermemory`). *(In-app selection overrides this after saving.)* |
| `MEMORY_ENGINE_MODE` | `embedded` | `embedded` (built-in free MIT) or `external_local` (external local server). |
| `HINDSIGHT_URL` | `http://127.0.0.1:8888` | URL if running external MIT Hindsight Docker server. |
| `SUPERMEMORY_URL` | `http://127.0.0.1:6767` | URL if running external local Supermemory daemon. |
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

---

## 9. Self-Hosted Telephony, LiveKit SIP & PBX Setup

Voice RAG Bot includes a swappable `VOICE_TRANSPORT` layer (**LiveKit Self-Hosted + SIP**, **Pipecat**, **Jambonz / FreeSWITCH**, and **Browser WebSocket**) so you can connect real phone lines and PBXs (Asterisk / FreePBX) with zero cloud dependency. Browser Studio (`/ws`) keeps working at all times alongside any SIP transport.

### Step 1: Start Self-Hosted LiveKit, SIP Bridge & Redis
```bash
docker compose --profile telephony up -d redis livekit-server livekit-sip
```
This launches:
- **Redis** (`6379`) for LiveKit SIP routing
- **LiveKit Server** (`ws://127.0.0.1:7880`, configured in [config/livekit.yaml](config/livekit.yaml))
- **LiveKit SIP Bridge** (`5060/udp+tcp`, RTP `10000-20000`, configured in [config/sip.yaml](config/sip.yaml))

### Step 2: Configure PBX Connection in `Models -> Voice Transport & SIP / PBX`
1. Open the **`Models`** tab and scroll to **Voice Transport & SIP / PBX**.
2. Select **LiveKit (Self-Hosted) + SIP** (or **Pipecat** / **Jambonz / FreeSWITCH** / **Browser WebSocket**).
3. Enter your **LiveKit URL** (`ws://127.0.0.1:7880`), **API Key/Secret** (`devkey` / `secret`), **PBX SIP Domain / Host** (e.g., `192.168.1.50`), **SIP Username/Password** (encrypted in SQLite with AES-256-GCM), and **Fallback Human Extension** (e.g., `100`).
4. Click **`Test Connection`** to verify the **LiveKit**, **SIP Bridge**, and **PBX Registered** health badges, then click **`Save & Activate`**.

### Step 3: Connect Asterisk / FreePBX (PJSIP Trunk Example)
Create a PJSIP trunk in FreePBX or `/etc/asterisk/pjsip.conf` pointing to your LiveKit SIP host (`<YOUR_HOST_IP>:5060`), allowing codecs `opus`, `ulaw` (`PCMU` 8 kHz), and `alaw` (`PCMA` 8 kHz):
- **SIP Server / Host:** IP address of the machine running `livekit-sip`
- **SIP Port:** `5060` (UDP/TCP)
- **Codecs:** `opus`, `ulaw`, `alaw` (automatically resampled to/from `16 kHz` for Silero VAD, Whisper.cpp, and Piper TTS)
- **Call Control Hooks & MCP Tools:** During live calls, `sip_transfer_extension(extension, reason)`, `sip_hangup()`, and `sip_send_dtmf(digits)` are exposed over MCP and `/api/telephony/*` (pressing `0` on the phone keypad also transfers to `PBX_FALLBACK_EXTENSION`).

---

## 10. Troubleshooting for Everyday Users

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
  pnpm test
  ```
