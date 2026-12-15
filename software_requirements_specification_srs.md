# Software Requirements Specification (SRS)
## Bidirectional Sinhala ↔ Tamil Voice RAG Translation System (Node.js & React Edition)

**Version:** 2.0  
**Architecture Paradigm:** Zero-Python, Local-First, Event-Driven Streaming Pipeline  
**Primary Stack:** Node.js (TypeScript), React 19, Model Context Protocol (MCP), OpenViking Context DB, whisper.cpp, NLLB-200, Ollama (Qwen 2.5:7B), sherpa-onnx (MMS-TTS)

---

## 1. Introduction

### 1.1 Purpose
This Software Requirements Specification (SRS) defines the functional, non-functional, interface, and operational requirements for the **Bidirectional Sinhala ↔ Tamil Voice RAG Translation System**. It serves as the authoritative engineering specification for building a real-time, zero-API-cost, offline-capable speech-to-speech translation platform using a **Node.js (TypeScript)** backend, a **React** frontend, and **100% open-source** local AI inference runtimes.

### 1.2 Scope
The system enables real-time spoken communication between Sinhala (`sin_Sinh`) and Tamil (`tam_Taml`) speakers across high-stakes Sri Lankan environments—including public hospitals, district courts, divisional secretariats, and civic service counters. Unlike naive cascaded translation systems (`ASR → MT → TTS`), this platform injects domain-specific terminology (Medical, Legal, Civic), regional Sri Lankan dialect mappings (Jaffna Tamil, Up-Country Tamil/Sinhala), and multi-turn conversational memory via **Retrieval-Augmented Generation (RAG)** over the **Model Context Protocol (MCP)** prior to speech synthesis.

### 1.3 Definitions, Acronyms, and Abbreviations
* **ASR:** Automatic Speech Recognition
* **Barge-In:** Interruption of ongoing TTS audio playback when a speaker begins talking.
* **GGML / GGUF:** Quantized binary tensor formats used by `whisper.cpp` and `llama.cpp`/Ollama.
* **MCP:** Model Context Protocol (`@modelcontextprotocol/sdk` over JSON-RPC).
* **NMT:** Neural Machine Translation (`NLLB-200-distilled-600M`).
* **ONNX:** Open Neural Network Exchange runtime (`onnxruntime-node`, `sherpa-onnx-node`).
* **RAG:** Retrieval-Augmented Generation.
* **TTFA:** Time to First Audio (elapsed time from speaker pause to first audible TTS frame).
* **VAD:** Voice Activity Detection (Silero VAD ONNX).

---

## 2. System Overview & Operational Environment

### 2.1 System Context & Boundaries
The system executes entirely on local infrastructure (on-premise workstation, hospital server, or isolated local area network) with **zero dependency on commercial cloud APIs**.

* **Client Tier (Browser):** React 19 + TypeScript application utilizing browser `WebRTC` / `Web Audio API` (`AudioWorkletNode`) for 16kHz PCM audio capture, echo cancellation, live transcript display, and streaming audio playback.
* **Orchestration Tier (Node.js):** Fastify + WebSocket (`ws`) Voice Host managing bidirectional binary audio streams, Silero VAD segmentation, parallel MCP + NMT execution, Ollama streaming, and clause-level TTS chunking.
* **Context & Knowledge Tier (MCP + OpenViking):** Standalone TypeScript MCP Server bridging the Voice Host to the OpenViking URI hierarchy (`viking://`) backed by an embedded vector store (`LanceDB`) and `BAAI/bge-m3` multilingual embeddings.
* **Inference Tier (C++/Rust/ONNX Workers):** Local non-Python model servers (`whisper.cpp`, `Ollama`, `ONNX Runtime Node`, `sherpa-onnx-node`).

### 2.2 User Classes and Characteristics
1. **Sinhala Speaker / Listener (`sin_Sinh`):** Speaks standard or regional Sinhala; views live transcriptions/translations and hears synthesized Sinhala speech.
2. **Tamil Speaker / Listener (`tam_Taml`):** Speaks Jaffna Tamil, Up-Country (Malaiyaha) Tamil, or Standard Sri Lankan Tamil; views live transcriptions/translations and hears synthesized Tamil speech.
3. **Session Operator / Domain Curator:** Configures active domain mode (`medical`, `legal`, `civic`), selects regional dialect hints, and maintains JSON/Markdown glossaries in OpenViking.

---

## 3. Functional Requirements

### FR-1: Client Audio Capture & Real-Time Transport
* **FR-1.1:** The React client shall capture microphone input using `navigator.mediaDevices.getUserMedia` with hardware Acoustic Echo Cancellation (`echoCancellation: true`), noise suppression (`noiseSuppression: true`), and auto-gain control enabled.
* **FR-1.2:** An `AudioWorkletNode` shall downsample captured audio to `16,000 Hz`, 16-bit mono PCM (`Int16Array`) frames and stream binary packets over a persistent WebSocket (`ws`) or WebRTC data/media channel to the Node.js Voice Host.
* **FR-1.3:** The React UI shall allow users to select **Dual-Channel Mode** (explicit Sinhala and Tamil speaker controls/mics) or **Auto-Detect Single-Mic Mode**, as well as Domain (`Medical`, `Legal`, `Civic`) and Dialect (`Standard`, `Jaffna Tamil`, `Up-Country`).

### FR-2: Voice Activity Detection (VAD) & Dynamic Routing
* **FR-2.1:** The Node.js Voice Host shall process incoming 16kHz PCM frames through `@ricky0123/vad-node` (Silero VAD ONNX) in real time.
* **FR-2.2:** Upon detecting continuous silence exceeding the configurable trailing threshold (`350 ms` default), the VAD analyzer shall emit a `speech_end` event and flush the accumulated utterance PCM buffer.
* **FR-2.3:** If a speaker begins talking while TTS playback frames are streaming to their client (`speech_start`), the orchestrator shall immediately emit an `interrupt_playback` control frame to halt client audio playback (full-duplex barge-in).
* **FR-2.4:** The Language Router shall inspect explicit channel bindings or run lightweight Spoken Language Identification (LID) to route Sinhala utterances to the Sinhala ASR worker and Tamil utterances to the Tamil ASR worker.

### FR-3: Speech-to-Text (ASR)
* **FR-3.1:** Sinhala audio buffers shall be transcribed by a local `whisper.cpp` server running the `kasunw` Whisper Large-v3 Sinhala fine-tuned GGML model.
* **FR-3.2:** Tamil audio buffers shall be transcribed by a local `whisper.cpp` server running the `santhakumar` Whisper Tamil fine-tuned GGML model.
* **FR-3.3:** The ASR module shall emit UTF-8 `Raw Transcribed Text`, average token log-probability confidence, and source language code (`sin_Sinh` or `tam_Taml`) within `< 500 ms` of utterance end.
* **FR-3.4:** The Node.js orchestrator shall immediately push a `transcript_partial` JSON message over WebSocket to the React UI so speakers see their recognized speech before translation completes.

### FR-4: Context Retrieval & Session Memory via MCP & OpenViking DB
* **FR-4.1:** The Node.js Voice Host shall communicate with the MCP Server Bridge using `@modelcontextprotocol/sdk` over JSON-RPC 2.0.
* **FR-4.2:** Upon receiving `Raw Transcribed Text`, the orchestrator shall invoke the MCP tool `retrieve_translation_context` passing `session_id`, `source_text`, `src_lang`, `tgt_lang`, `domain`, and `dialect_hint`.
* **FR-4.3:** The MCP Server Bridge shall embed `source_text` using `BAAI/bge-m3` (ONNX) and execute hybrid vector + keyword retrieval against `OpenViking Context Database`:
  * `viking://resources/glossaries/{domain}/` (Medical, Legal, Civic terminology)
  * `viking://resources/glossaries/dialects/{dialect_hint}/` (Jaffna Tamil, Up-Country lexical rules)
  * `viking://sessions/{session_id}/turns` (last $N = 4$ conversational turns for coreference resolution)
* **FR-4.4:** After translation completes for a turn, the orchestrator shall asynchronously call the MCP tool `append_session_turn` to persist the source utterance, refined target translation, and timestamp to `viking://sessions/{session_id}/turns`.

### FR-5: Hybrid Neural Machine Translation & Constrained LLM Refinement
* **FR-5.1:** Concurrently (`Promise.all`) with FR-4.2, the orchestrator shall execute baseline sequence-to-sequence translation using `Xenova/nllb-200-distilled-600M` via `@huggingface/transformers` (ONNX Runtime Node) between `sin_Sinh` and `tam_Taml`.
* **FR-5.2:** Once both the MCP context payload and the NLLB-200 baseline draft resolve, the orchestrator shall send a streaming chat completion request to local **Ollama** (`qwen2.5:7b`, `Q4_K_M`, `temperature: 0.1`).
* **FR-5.3:** `Qwen 2.5:7B` shall output strictly the `Context-Aware Target Text` (no commentary, quotes, or transliteration), enforcing retrieved glossary terms, adapting phrasing to the target Sri Lankan dialect, and repairing ASR phonetic errors using prior turns.
* **FR-5.4:** If MCP retrieval or Ollama exceeds a `200 ms` / `800 ms` watchdog timeout respectively, the orchestrator shall gracefully degrade by passing the `NLLB-200` baseline translation directly to TTS.

### FR-6: Clause-Level Streaming & Text-to-Speech (TTS)
* **FR-6.1:** A Node.js `TransformStream` Clause Chunker shall consume streamed tokens from Ollama and split text on clause/sentence delimiters (`.`, `?`, `!`, `,`, `;`, `।`).
* **FR-6.2:** Each completed clause shall be dispatched immediately to `sherpa-onnx-node` configured with:
  * `facebook/mms-tts-sin` (VITS ONNX) when target language is Sinhala (`sin_Sinh`).
  * `facebook/mms-tts-tam` (VITS ONNX) when target language is Tamil (`tam_Taml`).
* **FR-6.3:** Synthesized PCM audio chunks shall be framed with sequence headers and streamed over WebSocket to the React client for gapless playback via `AudioWorkletNode`.

---

## 4. Non-Functional Requirements

| ID | Attribute | Target Metric & Specification |
| :--- | :--- | :--- |
| **NFR-1** | **End-to-End Latency (TTFA)** | Glass-to-glass latency from speaker silence trigger to first audible TTS playback frame shall be **$< 2.5\text{ seconds}$** (design target: $1.6\text{s} - 2.1\text{s}$). |
| **NFR-2** | **Zero-Python & Open-Source** | Application runtime must use **Node.js (TypeScript)** and **React** exclusively; all AI models, runtimes, and databases must be 100% open-source/open-weights with **$\$0$ API cost**. |
| **NFR-3** | **Offline Autonomy** | System must operate with zero internet access once container images and model weights are cached locally. |
| **NFR-4** | **Dialect & Domain Accuracy** | Glossary term enforcement rate $\ge 95\%$ when exact or semantic glossary matches exist in `viking://resources/glossaries/`. |
| **NFR-5** | **Session Data Privacy** | All `viking://sessions/{session_id}/turns` records must be isolated by cryptographic session UUID and purged automatically upon session termination or configurable TTL (e.g., 24 hours). |
| **NFR-6** | **Hardware Efficiency** | Full stack must run on a single local NVIDIA GPU with $\ge 16\text{ GB}$ VRAM (e.g., RTX 4060 Ti 16GB / RTX 4080 / RTX 3090) or split across a 12GB GPU + multi-core CPU. |

---

## 5. External Interface Requirements

### 5.1 WebSocket Binary & JSON Frame Protocol (React $\leftrightarrow$ Node.js)
* **Client $\rightarrow$ Server (Binary):** Raw 16kHz, 16-bit signed integer little-endian PCM frames (`320` samples = `20 ms` per frame, `640 bytes`).
* **Client $\rightarrow$ Server (JSON Control):**
  ```json
  {
    "type": "session_config",
    "sessionId": "550e8400-e29b-41d4-a716-446655440000",
    "speakerRole": "sin_Sinh",
    "domain": "medical",
    "dialect": "jaffna_ta"
  }
  ```
* **Server $\rightarrow$ Client (JSON Events):** `vad_state`, `transcript_source`, `transcript_target_delta`, `interrupt_playback`, `latency_metrics`.
* **Server $\rightarrow$ Client (Binary):** Prefixed audio frame (`[4-byte sequence uint32][4-byte sampleRate uint32][PCM Float32/Int16 payload]`).

### 5.2 Model Context Protocol (MCP) JSON-RPC Interface
* **Transport:** Local `StdioServerTransport` (child process) or `StreamableHTTPServerTransport` (`http://127.0.0.1:3333/mcp`).
* **Exposed Tools:**
  1. `retrieve_translation_context(session_id, source_text, src_lang, tgt_lang, domain, dialect_hint, top_k)`
  2. `append_session_turn(session_id, turn_data)`
* **Exposed Resources:**
  1. `viking://resources/glossaries/{domain}`
  2. `viking://sessions/{session_id}/turns`