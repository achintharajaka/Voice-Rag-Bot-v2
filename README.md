# Bidirectional Sinhala ↔ Tamil Voice RAG Translation System

A **100% open-source, zero-Python-runtime, local-first** real-time voice-to-voice translation platform between **Sinhala (`sin_Sinh`)** and **Tamil (`tam_Taml`)**, built around the Model Context Protocol (MCP), OpenViking Context DB (`@lancedb/lancedb`), `sherpa-onnx-node`, `@huggingface/transformers`, `whisper.cpp`, and `Ollama` / `llama.cpp`.

## Architecture & Open-Source Stack Choices

| Layer | Implementation | License | Notes / Alternatives Applied |
| :--- | :--- | :--- | :--- |
| **Client UI & Audio** | React 19 + Vite + TypeScript + `AudioWorkletNode` | MIT | WebRTC `echoCancellation: true` + `capture-worklet.js` (16kHz Int16 PCM) + `playback-worklet.js` (lock-free circular buffer with instant barge-in reset). |
| **Voice Orchestrator** | Node.js v22 + TypeScript + Fastify + `@fastify/websocket` | MIT | `VoiceSessionOrchestrator` with `TransformStream` clause chunking and full-duplex barge-in. |
| **VAD** | `sherpa-onnx-node` (`silero_vad.onnx`) | Apache-2.0 | Selected over `@ricky0123/vad-node` (`onnxruntime-node@^1.14.0`) to eliminate native `onnxruntime-node@1.30.0` conflicts with `@huggingface/transformers` on Node 22. |
| **ASR** | `whisper.cpp` HTTP Server (`:8081` / `:8082`) + ONNX fallback | MIT | Supports pre-quantized GGML (`ceylonailabs/whisper-small-sinhala-ggml`, `Pomni/whisper-tamil-small-ggml-allquants`) for 6GB GPUs or conversion of `kasunw/whisper-large-v3-sinhala` & `santhakumar/whisper-tamil` via `scripts/convert-large-whisper.sh`. |
| **MCP + Context DB** | `@modelcontextprotocol/sdk` + `@lancedb/lancedb` + `Xenova/bge-m3` | MIT / Apache-2.0 | Hybrid vector + lexical retrieval over `viking://resources/glossaries/...` and `viking://sessions/{id}/turns` with 24h TTL & explicit purge. |
| **Baseline NMT** | `@huggingface/transformers` (`Xenova/nllb-200-distilled-600M` q8) | CC-BY-NC-4.0 / Apache-2.0 | Runs concurrently (`Promise.all`) with MCP RAG retrieval. |
| **LLM Refinement** | `Ollama` (`qwen2.5:3b`/`7b`) or `llama.cpp` (`llama-server`) | MIT / Apache-2.0 | Enforces 800ms first-token circuit breaker falling back directly to NLLB-200 baseline draft. |
| **TTS Engine** | `sherpa-onnx-node` + `piper-phonemize-node` | Apache-2.0 / MIT / GPL-3.0 | **Sinhala:** `chan4lk/piper-tts-sinhala` (MIT Piper VITS ONNX, since Meta MMS-TTS lacks `sin`). **Tamil:** `willwade/mms-tts-multilingual-models-onnx/tam` (`facebook/mms-tts-tam` ONNX). |

## Workspace Structure

- `packages/shared` — Shared protocol types, WebSocket Zod schemas, binary audio frame codecs (`[seq][sampleRate][Float32 PCM]`), WAV encoder, OpenViking URI parser.
- `apps/mcp-server` — Standalone MCP Server (`stdio` and `StreamableHTTPServerTransport` at `:3333/mcp`) backed by embedded LanceDB (`viking_glossaries`, `viking_session_turns`) and `Xenova/bge-m3` embeddings.
- `apps/orchestrator` — Fastify + WebSocket `VoiceSessionOrchestrator` managing Silero VAD, `whisper.cpp` ASR, parallel MCP + NLLB-200 execution, Ollama / `llama.cpp` refinement, clause `TransformStream`, and `sherpa-onnx-node` TTS.
- `apps/web` — React 19 + Vite UI with dual-channel/auto-detect controls, `AudioWorklet` capture/playback, live RAG glossary chips, TTFA latency telemetry, and OpenViking glossary curator.
- `scripts/` — Zero-Python model downloader (`setup-models.mjs`), unified dev runner (`start-dev.mjs`), and large-model conversion helper (`convert-large-whisper.sh`).

## Quick Start

```bash
# 1. Install workspace dependencies
pnpm install

# 2. Build packages
pnpm build

# 3. Download core VAD + Sinhala & Tamil ONNX TTS models (~210 MB)
node scripts/setup-models.mjs --core

# Optional: also download prebuilt whisper.cpp binary + GGML models (~480 MB)
# and warm HuggingFace BGE-M3 + NLLB-200 ONNX caches (~1.2 GB)
node scripts/setup-models.mjs --asr --hf

# 4. Run tests across all workspace packages
pnpm test

# 5. Start full stack (Orchestrator :3000 + MCP stdio + React UI :5173 + whisper.cpp if installed)
pnpm dev
```

### Optional Local LLM Server (Ollama or llama.cpp)

```bash
# Using Ollama (6GB VRAM friendly: qwen2.5:3b-instruct-q4_K_M; 16GB+ VRAM: qwen2.5:7b-instruct-q4_K_M)
ollama pull qwen2.5:3b-instruct-q4_K_M
```

If Ollama or `llama.cpp` is not running, the orchestrator's 800ms circuit breaker automatically routes the `NLLB-200` translation directly to `sherpa-onnx` TTS.

### Docker Compose Deployment

```bash
docker compose up --build
```
