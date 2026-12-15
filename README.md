# Voice RAG AI — Sinhala ↔ Tamil ↔ English Voice RAG Translation System

A real-time, **open-source**, **local-first + bring-your-own-API** voice-to-voice RAG translation workstation supporting **Sinhala (`sin_Sinh`)**, **Tamil (`tam_Taml`)**, and **English (`eng_Latn`)** with **Male & Female** offline neural voices, **Material Design 3** (Dark & Light themes, mobile-responsive), real-time **FFT beat/bass/frequency audio visualization**, **persistent user memories**, and **multi-format knowledge ingestion** (PDF, Excel `.xlsx`, CSV, Word `.docx`, SQL/Prisma schemas, JSON, SQLite databases, Markdown, and plain text).

## Key Capabilities

1. **Flexible AI Engine Switcher (Local & Cloud APIs):**
   - **Local / Zero-API:** `Ollama` (dynamic `/api/tags` discovery), `llama.cpp` server (`llama-server`), or `Local NLLB-200 ONNX Only`.
   - **Cloud APIs (Bring Your Own API Key & Model):** **Google Gemini**, **Anthropic Claude**, **OpenAI**, **xAI Grok**, and **Custom OpenAI-Compatible** (OpenRouter, Groq, DeepSeek, LM Studio, vLLM) — switchable live in the UI with live model discovery.
2. **Trilingual Support + Male & Female Voices (`sherpa-onnx-node` + `piper-phonemize-node`):**
   - **Sinhala:** Female (`chan4lk/piper-tts-sinhala`, MIT) & Male (`intellisr/sinhala-tts-piper-v1`, GPL-3.0).
   - **Tamil:** Female (`Jeyaram-K/piper-tamil-voices` HemaLatha / MMS-TTS fallback) & Male (`Jeyaram-K/piper-tamil-voices` ValluvarNeural).
   - **English:** Female (`speaches-ai/piper-en_US-amy-medium`) & Male (`speaches-ai/piper-en_US-ryan-medium`).
3. **Multi-Format Knowledge Ingestion & Persistent Memory (`@lancedb/lancedb` + `Xenova/bge-m3`):**
   - Ingest **PDF** (`pdf-parse`), **Excel `.xlsx`** (`exceljs`), **CSV/TSV** (`csv-parse`), **Word `.docx`** (`mammoth`), **SQLite `.db`/`.sqlite`** (`node:sqlite`), **SQL/Prisma/YAML Schemas**, **JSON**, and **Text/Markdown** into OpenViking `viking://resources/knowledge/...`.
   - Save and manage persistent user notes and pinned turns in `viking://memories` alongside session turn history.
4. **Audio-Reactive Material Design 3 UI (`apps/web`):**
   - Web Audio `AnalyserNode` driving a 60fps `<canvas>` visualizer (Orb, Spectrum Bars, Wave Ribbon) synced to bass beats, vocal mids, and highs for both microphone input and AI TTS playback.
   - Material Design 3 Light & Dark themes and responsive mobile navigation.

## Quick Start

```bash
# 1. Install dependencies & build all packages
pnpm install
pnpm build

# 2. Download core VAD/TTS + all 6 Male/Female voices + ASR + HF ONNX models
node scripts/setup-models.mjs --all

# Or download only the 6 Male/Female voices (~315 MB):
node scripts/setup-models.mjs --voices

# 3. Run unit tests across all packages
pnpm test

# 4. Launch full stack (Orchestrator :3456, MCP stdio, whisper.cpp :8081/:8082, UI :4173)
pnpm dev
```

Open **http://127.0.0.1:4173**.
