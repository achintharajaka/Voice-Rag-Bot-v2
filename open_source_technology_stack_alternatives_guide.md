# Open-Source Technology Stack & Alternatives Guide
## Zero-Python Node.js + React Implementation Matrix

This document catalogs every component required to build the **Bidirectional Sinhala ↔ Tamil Voice RAG Translation System** using **Node.js (TypeScript)**, **React**, and **100% open-source** software—along with vetted open-source alternatives and practical integration instructions.

---

## 1. Comprehensive Technology & Alternatives Matrix

| Layer | Recommended Open-Source Choice | License | Open-Source Alternatives | How to Apply in This System |
| :--- | :--- | :--- | :--- | :--- |
| **Frontend Framework** | **React 19 + Vite + TypeScript** | MIT | • **SvelteKit** (MIT)<br>• **SolidJS** (MIT)<br>• **Vue 3** (MIT) | Build a dual-speaker web interface with live Sinhala/Tamil transcript panes, domain selectors (`Medical`, `Legal`, `Civic`), dialect toggles (`Jaffna`, `Up-Country`, `Standard`), and WebSocket connection status. |
| **Client Audio Capture & Playback** | **Browser Web Audio API (`AudioWorkletNode`) + WebRTC `getUserMedia`** | W3C Open Standard | • **LiveKit React SDK** (Apache-2.0)<br>• **`@ricky0123/vad-web`** (ISC) | Enable `echoCancellation: true` in `getUserMedia`. Use a capture `AudioWorklet` to downsample mic audio to 16kHz `Int16Array` PCM frames, and a playback `AudioWorklet` ring buffer to play streamed TTS audio without main-thread glitches. |
| **Backend Orchestrator & Transport** | **Node.js v22 (TypeScript) + Fastify + `ws`** | MIT | • **LiveKit Server** (Go, Apache-2.0)<br>• **mediasoup** (ISC, C++/Node SFU)<br>• **`werift`** (MIT, pure TS WebRTC) | Replace Python Pipecat with a TypeScript `VoiceSessionOrchestrator` using Node.js `EventEmitter` and Web `TransformStream` pipelines to manage binary audio frames, barge-in cancellation, and concurrent API calls. |
| **Voice Activity Detection (VAD)** | **`@ricky0123/vad-node` (Silero VAD ONNX)** | ISC / MIT | • **`sherpa-onnx-node` (Silero VAD)** (Apache-2.0)<br>• **`node-webrtcvad`** (MIT) | Feed incoming 20ms PCM frames into Silero VAD inside Node.js. Emit `speech_start` (to trigger barge-in playback stop) and `speech_end` after `350ms` of silence to flush the utterance buffer to ASR. |
| **Language Classifier & Routing** | **Explicit Channel Binding + `whisper.cpp` LID / `sherpa-onnx` MMS-LID** | MIT / Apache-2.0 | • **`cld3-asm`** (Apache-2.0, text LID)<br>• **`franc`** (MIT, text LID) | In clinical/court setups, bind Speaker A UI = Sinhala and Speaker B UI = Tamil for 0ms routing latency. For single-mic shared devices, use `sherpa-onnx` spoken language ID on the first 1.5s of audio to route to Sinhala vs. Tamil ASR. |
| **Speech-to-Text (ASR Engine)** | **`whisper.cpp` HTTP Server** running `kasunw` (Sinhala) & `santhakumar` (Tamil) | MIT | • **`sherpa-onnx-node`** (Apache-2.0, Whisper/Zipformer ONNX)<br>• **WhisperX / Faster-Whisper** (MIT, if external microservice allowed) | Convert the Hugging Face `kasunw/whisper-large-v3-sinhala` and `santhakumar/whisper-tamil` checkpoints to GGML (`Q5_1` or `FP16`) using `whisper.cpp`'s conversion tool. Run two local `whisper.cpp` server instances (ports `8081` & `8082`) and POST WAV buffers from Node.js. |
| **Model Context Protocol (MCP)** | **`@modelcontextprotocol/sdk` (TypeScript)** | MIT | • **FastMCP (TypeScript)** (MIT)<br>• **Custom JSON-RPC 2.0 over stdio/HTTP** | Build a standalone Node.js MCP server exposing `retrieve_translation_context` and `append_session_turn` tools plus `viking://` resources. Connect the Voice Orchestrator via MCP `Client` over `StdioServerTransport` or local HTTP. |
| **OpenViking Context & Vector DB** | **OpenViking URI Router + `@lancedb/lancedb` (Embedded Rust/Node DB)** | Apache-2.0 | • **Qdrant** (Apache-2.0, Rust server)<br>• **PostgreSQL + `pgvector`** (PostgreSQL License)<br>• **ChromaDB** (Apache-2.0) | Map `viking://resources/glossaries/...` and `viking://sessions/{id}/turns` to embedded LanceDB tables on local NVMe disk. LanceDB runs natively in Node.js via N-API with zero external database daemons required. |
| **Multilingual Embeddings** | **`@huggingface/transformers` + `BAAI/bge-m3` (ONNX)** | MIT / Apache-2.0 | • **Ollama `/api/embed` (`bge-m3`)** (MIT)<br>• **`intfloat/multilingual-e5-large`** (MIT) | Generate 1024-dimensional dense embeddings inside the Node.js MCP server for incoming Sinhala, Tamil, and English code-switched words to retrieve matching glossary entries in `< 50ms`. |
| **Baseline Neural Machine Translation** | **`@huggingface/transformers` (`Xenova/nllb-200-distilled-600M` ONNX)** | CC-BY-NC-4.0 / Apache-2.0 | • **CTranslate2 C++ HTTP wrapper** (MIT)<br>• **LibreTranslate / Argos Translate** (AGPL/MIT) | Load the quantized ONNX `nllb-200-distilled-600M` model at Node.js startup. Run `sin_Sinh` $\leftrightarrow$ `tam_Taml` translation inside `Promise.all()` concurrently with the MCP context lookup. |
| **Context-Aware LLM Refinement** | **Ollama (`qwen2.5:7b-instruct-q4_K_M`) + `ollama` npm SDK** | MIT / Apache-2.0 | • **`llama.cpp` HTTP server** (MIT)<br>• **`node-llama-cpp`** (MIT, in-process C++ bindings)<br>• **Gemma 2 9B / Llama 3.1 8B** | Stream tokens from local Ollama (`stream: true`, `temperature: 0.1`) using a constrained interpreter system prompt that injects retrieved OpenViking glossary rules, regional dialect style, and conversation history. |
| **Clause-Level Streaming Buffer** | **Custom Node.js `TransformStream` / Async Generator** | Node.js Core (MIT) | • **RxJS (`bufferWhen`)** (Apache-2.0)<br>• **`sbd` (Sentence Boundary Detection)** (MIT) | Pipe Ollama's token stream through a custom `TransformStream` that splits text on punctuation (`.`, `?`, `!`, `,`, `।`) so TTS synthesis starts on the first clause while Qwen 2.5 finishes generating the rest. |
| **Text-to-Speech (TTS Engine)** | **`sherpa-onnx-node` (`facebook/mms-tts-sin` & `facebook/mms-tts-tam` ONNX)** | Apache-2.0 / CC-BY-NC-4.0 | • **`@huggingface/transformers` (`mms-tts-sin`/`tam`)** (Apache-2.0)<br>• **Piper TTS ONNX** (MIT) | Export Meta's `mms-tts-sin` and `mms-tts-tam` VITS models to ONNX format and load both in `sherpa-onnx-node`. Synthesize each clause into 16kHz PCM buffers on CPU threads and stream immediately to React. |

---

## 2. Step-by-Step Model Preparation Guide (Zero-Python Runtime)

While the production application runs 100% on **Node.js + React**, you will perform a one-time offline model conversion step to produce the GGML and ONNX weights required by the C++/Rust runtimes:

1. **Prepare `whisper.cpp` ASR Models (`kasunw` & `santhakumar`):**
   * Clone `ggerganov/whisper.cpp` and build with CUDA (`cmake -B build -DGGML_CUDA=1`).
   * Convert `kasunw/whisper-large-v3-sinhala` and `santhakumar/whisper-tamil` to `ggml` format and quantize to `q5_1` (`./build/bin/quantize ggml-model.bin ggml-sinhala-q5_1.bin q5_1`) to reduce VRAM from 3.1 GB to 1.6 GB per model with negligible WER loss.
   * Launch two lightweight HTTP servers:
     ```bash
     ./build/bin/whisper-server -m ./models/ggml-sinhala-q5_1.bin -l si --port 8081
     ./build/bin/whisper-server -m ./models/ggml-tamil-q5_1.bin -l ta --port 8082
     ```

2. **Prepare `Ollama` Refinement Model (`Qwen 2.5:7B`):**
   * Install Ollama (`curl -fsSL https://ollama.com/install.sh | sh`) and pull the quantized model:
     ```bash
     ollama pull qwen2.5:7b-instruct-q4_K_M
     ```

3. **Prepare `NLLB-200` & `BAAI/bge-m3` ONNX Weights:**
   * `@huggingface/transformers` in Node.js automatically downloads and caches quantized ONNX weights (`Xenova/nllb-200-distilled-600M` and `Xenova/bge-m3`) on first boot, which can then be locked to offline mode via `env.allowRemoteModels = false`.

4. **Prepare `sherpa-onnx-node` MMS-TTS Models:**
   * Export `facebook/mms-tts-sin` and `facebook/mms-tts-tam` VITS checkpoints to `model.onnx` + `tokens.txt` using Next-gen Kaldi's MMS export recipe, and load both instances inside `sherpa-onnx-node` (`OfflineTts`) for sub-200ms CPU synthesis.