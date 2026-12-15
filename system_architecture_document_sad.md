# System Architecture Document (SAD)
## Bidirectional Sinhala ↔ Tamil Voice RAG Translation System (Node.js & React)

**Version:** 2.0  
**Runtime Stack:** Node.js v22 (TypeScript), React 19 (Vite), WebSockets / WebRTC, MCP TypeScript SDK, LanceDB, whisper.cpp, ONNX Runtime Node, Ollama, sherpa-onnx-node

---

## 1. Architectural Overview & Design Philosophy

The system implements a **Zero-Python, Event-Driven Streaming Pipeline** built on Node.js non-blocking streams (`TransformStream` / `EventEmitter`) and decoupled from domain knowledge via the **Model Context Protocol (MCP)**.

### 1.1 Core Architectural Principles
1. **Zero-Python Polyglot Execution:** Rather than relying on Python's Global Interpreter Lock (GIL), orchestration, WebSocket framing, and MCP JSON-RPC run in **Node.js (TypeScript)** while heavy tensor math executes in native C++/Rust runtimes (`whisper.cpp`, `onnxruntime-node`, `Ollama`, `sherpa-onnx-node`) outside the V8 main thread.
2. **Parallel Speculative Execution:** Context retrieval (`BAAI/bge-m3` + `OpenViking`) and baseline sequence-to-sequence translation (`NLLB-200-600M`) have no mutual dependency. Running them concurrently via `Promise.all()` eliminates $\sim 100\text{ ms}$ from the critical path.
3. **Clause-Level Streaming Pipelining:** Instead of waiting for `Qwen 2.5:7B` to finish generating an entire multi-sentence turn before invoking TTS, a Node.js `TransformStream` detects clause punctuation boundaries and streams synthesized speech chunks immediately.
4. **Protocol-Decoupled Knowledge Layer:** All glossary lookups and session history reads/writes pass through `@modelcontextprotocol/sdk`, allowing glossaries to be hot-reloaded or inspected independently of the real-time audio server.

---

## 2. High-Level System Topology

```text
┌──────────────────────────────────────────────────────────────────────────────────┐
│                         REACT 19 CLIENT (BROWSER / PWA)                          │
│  ┌───────────────────────────────┐        ┌───────────────────────────────────┐  │
│  │ AudioWorklet Capture (16kHz)  │        │ AudioWorklet RingBuffer Playback  │  │
│  │ (WebRTC AEC + Noise Suppress) │        │ (Gapless Clause PCM Queue)        │  │
│  └───────────────┬───────────────┘        └─────────────────▲─────────────────┘  │
│                  │ Binary PCM (20ms frames)                 │ Binary TTS PCM     │
└──────────────────┼──────────────────────────────────────────┼────────────────────┘
                   │          Bi-Directional WebSocket        │
                   ▼                                          │
┌──────────────────────────────────────────────────────────────────────────────────┐
│                    NODE.JS VOICE ORCHESTRATOR (FASTIFY + WS)                     │
│                                                                                  │
│  [1. Silero VAD (@ricky0123/vad-node)] ──► Barge-In Interrupt Signal             │
│           │ (speech_end @ 350ms silence)                                         │
│           ▼                                                                      │
│  [2. Language Router] ──► Sinhala Channel (sin_Sinh) / Tamil Channel (tam_Taml)  │
│           │                                                                      │
│           ├──► [3a. whisper.cpp HTTP :8081] (kasunw Whisper Large-v3 Sinhala)    │
│           └──► [3b. whisper.cpp HTTP :8082] (santhakumar Whisper Tamil)          │
│                     │                                                            │
│                     ▼ (Raw Transcribed Text)                                     │
│  ┌────────────────────────────────────────────────────────────────────────────┐  │
│  │ 4. PARALLEL STAGE: Promise.all([                                           │  │
│  │      A. MCP Client (@modelcontextprotocol/sdk) ──► MCP Server Bridge       │  │
│  │      B. NLLB-200-600M (@huggingface/transformers ONNX)                     │  │
│  │    ])                                                                      │  │
│  └──────────────────────────────────────┬─────────────────────────────────────┘  │
│                                         ▼                                        │
│  [5. Ollama Streaming Client] ──► Qwen 2.5:7B (Q4_K_M) Constrained Refinement    │
│           │ (Token AsyncGenerator)                                               │
│           ▼                                                                      │
│  [6. Clause-Level Streaming Buffer (Node.js TransformStream)]                    │
│           │ (Clause chunks split on . ? ! , ।)                                   │
│           ▼                                                                      │
│  [7. Dual TTS Engine (sherpa-onnx-node)]                                         │
│      ├──► facebook/mms-tts-sin (VITS ONNX)                                       │
│      └──► facebook/mms-tts-tam (VITS ONNX)                                       │
└──────────────────────────────────────────────────────────────────────────────────┘
                                          ▲
                                          │ JSON-RPC 2.0 (stdio / HTTP)
┌─────────────────────────────────────────┴────────────────────────────────────────┐
│                 MCP SERVER BRIDGE (@modelcontextprotocol/sdk)                    │
│                                                                                  │
│  ┌────────────────────────────────────┐   ┌───────────────────────────────────┐  │
│  │ BAAI/bge-m3 (@huggingface/trans.)  │   │ OpenViking Context DB (LanceDB)   │  │
│  │ (1024-dim Multilingual Embeddings) │◄─►│ • viking://resources/glossaries/  │  │
│  └────────────────────────────────────┘   │ • viking://sessions/{id}/turns    │  │
│                                           └───────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. End-to-End Sequence & Latency Budget ($< 2.5\text{s}$ Target)

| Pipeline Stage | Runtime Component | Execution Mode | Target Latency |
| :--- | :--- | :--- | :--- |
| **1. Audio Framing & VAD Endpointing** | React `AudioWorklet` + `@ricky0123/vad-node` | Streaming (`350ms` trailing silence) | `350 ms` |
| **2. Speech-to-Text (ASR)** | `whisper.cpp` (`kasunw` / `santhakumar` GGML) | Local HTTP REST (`localhost:8081/8082`) | `420 ms` |
| **3a. MCP Context & Glossary RAG** | `@modelcontextprotocol/sdk` + `bge-m3` + `LanceDB` | Parallel (`Promise.all` Branch A) | `75 ms` *(masked)* |
| **3b. Baseline NMT Draft** | `Xenova/nllb-200-distilled-600M` (ONNX INT8) | Parallel (`Promise.all` Branch B) | `130 ms` |
| **4. Context-Aware LLM Refinement** | Ollama (`qwen2.5:7b` Q4_K_M) | HTTP Streaming (Time-to-First-Clause) | `440 ms` |
| **5. Clause-Level TTS Synthesis** | `sherpa-onnx-node` (`mms-tts-sin` / `tam`) | Native C++ ONNX Threadpool | `210 ms` |
| **6. WebSocket Delivery & Buffer** | Fastify `ws` + React `AudioWorklet` | Binary PCM Frame | `30 ms` |
| **Total Time to First Audio (TTFA)** | **End-to-End Glass-to-Glass** | | **`~1,580 ms` ($1.58\text{s}$)** |

---

## 4. Component Design & Data Schemas

### 4.1 React Frontend Audio Architecture
To prevent main-thread UI jank during real-time visualization and audio resampling, audio processing runs on dedicated Web Audio rendering threads:
* **`capture-worklet.js`:** Receives `128`-sample `Float32Array` blocks at the browser's native sample rate (`44.1kHz` or `48kHz`), applies linear/sinc decimation to `16kHz`, converts to `Int16Array`, and posts `ArrayBuffer` transfers (`postMessage(buf, [buf])`) to the WebSocket sender.
* **`playback-worklet.js`:** Implements a lock-free circular ring buffer (`Float32Array`) that consumes incoming TTS PCM chunks from WebSocket. When an `interrupt_playback` event arrives (user barge-in), the read/write pointers reset to `0` within one audio quantum (`2.67 ms`).

### 4.2 Node.js Streaming Pipeline (`VoiceSessionOrchestrator`)
Each active conversation spawns an isolated `VoiceSessionOrchestrator` instance managing:
1. **Utterance Accumulator:** Buffers `Int16Array` frames while `SileroVAD` state is `SPEAKING`.
2. **Parallel RAG + NMT Executor:**
   ```typescript
   const [contextResult, baselineDraft] = await Promise.all([
     mcpClient.callTool({
       name: "retrieve_translation_context",
       arguments: { session_id, source_text, src_lang, tgt_lang, domain, dialect_hint }
     }),
     nllbTranslator.translate(source_text, { src_lang, tgt_lang })
   ]);
   ```
3. **Clause-Level `TransformStream`:** Buffers incoming UTF-8 tokens from Ollama and flushes whenever a regex boundary `/(?<=[.?!,।])\s+/` or maximum clause length (`65` characters) is reached, guaranteeing rapid first-word vocalization even for long sentences.

### 4.3 OpenViking Context DB Schema (LanceDB Tables)
The MCP Server Bridge maps `viking://` URIs to two embedded **LanceDB** tables stored on local NVMe SSD:

#### Table 1: `viking_glossaries` (`viking://resources/glossaries/...`)
```typescript
interface GlossaryRecord {
  id: string;                  // e.g., "med_jaffna_0142"
  uri: string;                 // "viking://resources/glossaries/medical/jaffna_ta"
  domain: "medical" | "legal" | "civic" | "general";
  dialect: "standard" | "jaffna_ta" | "upcountry";
  sinhala_term: string;        // "පපුවේ මහන්සිය"
  tamil_standard: string;      // "நெஞ்சு வலி"
  tamil_dialect: string;       // "நெஞ்சு அடைப்பு / மூச்சு வாங்குதல்"
  english_alias: string;       // "chest tightness / dyspnea" (handles code-switching)
  context_note: string;        // "Used by patients describing cardiac or respiratory distress"
  vector: number[];            // 1024-dim BAAI/bge-m3 embedding
}
```

#### Table 2: `viking_session_turns` (`viking://sessions/{session_id}/turns`)
```typescript
interface SessionTurnRecord {
  turn_id: string;
  session_id: string;
  turn_index: number;
  timestamp: number;
  src_lang: "sin_Sinh" | "tam_Taml";
  tgt_lang: "sin_Sinh" | "tam_Taml";
  raw_asr_text: string;
  refined_target_text: string;
  applied_glossary_ids: string[];
  vector: number[];            // 1024-dim BAAI/bge-m3 embedding for semantic recall
}
```

### 4.4 Constrained LLM Prompt Template (`Qwen 2.5:7B` via Ollama)
```text
<|im_start|>system
You are an expert Sri Lankan Sinhala-Tamil real-time interpreter.
Refine the NLLB Baseline Translation into natural, accurate spoken target language.

STRICT CONSTRAINTS:
1. Return ONLY the final translated target text. Never output explanations, notes, or quotation marks.
2. Mandatory Glossary Substitutions: You MUST use the exact Target Term listed in [GLOSSARY] if the concept appears.
3. Regional Dialect Alignment: Adapt vocabulary and verb endings to match [DIALECT] (e.g., Jaffna Tamil vs. Up-Country Tamil).
4. ASR Error Correction: Use [HISTORY] to fix homophone or phonetic errors in the Source ASR text.
<|im_end|>
<|im_start|>user
[DIRECTION]: ${src_lang} -> ${tgt_lang}
[DOMAIN]: ${domain}
[DIALECT]: ${dialect}
[GLOSSARY]: ${JSON.stringify(glossaryMatches)}
[HISTORY]: ${JSON.stringify(recentTurns)}
[SOURCE ASR]: ${rawAsrText}
[NLLB BASELINE]: ${nllbDraft}
<|im_end|>
<|im_start|>assistant
```

---

## 5. Deployment Topology & Hardware Resource Allocation

### 5.1 Local Process Layout (Managed via PM2 / Docker Compose)
1. **`react-ui` (Port `5173` / Nginx `80`):** Static React bundle served locally.
2. **`voice-orchestrator` (Node.js v22, Port `3000`):** Fastify WebSocket server + `Silero VAD` + `NLLB-200 ONNX` + `sherpa-onnx TTS`.
3. **`mcp-openviking-server` (Node.js v22, `stdio` or Port `3333`):** MCP JSON-RPC server + `BAAI/bge-m3 ONNX` + `LanceDB`.
4. **`whisper-si` (C++ binary, Port `8081`):** `whisper.cpp` server loaded with `ggml-whisper-large-v3-sinhala-kasunw-q5_1.bin`.
5. **`whisper-ta` (C++ binary, Port `8082`):** `whisper.cpp` server loaded with `ggml-whisper-tamil-santhakumar-q5_1.bin`.
6. **`ollama` (Go/C++ daemon, Port `11434`):** Serving `qwen2.5:7b-instruct-q4_K_M` with `OLLAMA_KEEP_ALIVE=-1` and `OLLAMA_NUM_PARALLEL=2`.

### 5.2 GPU VRAM & System RAM Budget
* **GPU VRAM (~12.4 GB total on a 16GB RTX 4060 Ti / 4080 / 3090):**
  * `whisper.cpp` Sinhala (`Q5_1` GGML): `~1.6 GB`
  * `whisper.cpp` Tamil (`Q5_1` GGML): `~1.6 GB`
  * `Ollama` (`qwen2.5:7b` `Q4_K_M` + 4k context KV cache): `~5.4 GB`
  * `ONNX Runtime CUDA` (`NLLB-200-600M` INT8 + `BAAI/bge-m3` FP16): `~2.2 GB`
  * CUDA Driver & Workspace Reserve: `~1.6 GB`
* **System CPU / RAM (~4.5 GB RAM):**
  * `sherpa-onnx-node` (`mms-tts-sin` & `mms-tts-tam` VITS models are ~36M parameters each and synthesize faster than real-time on CPU threads, freeing GPU VRAM for ASR and Qwen 2.5).
  * `Silero VAD` (`~2 MB` ONNX model on CPU) + `LanceDB` memory-mapped vector index.

---

## 6. Resilience & Fault Tolerance

* **Circuit Breakers on Inference Workers:**
  * If `MCP Server Bridge` takes $> 200\text{ ms}$, the orchestrator proceeds with empty glossary context rather than stalling speech.
  * If `Ollama (Qwen 2.5:7B)` takes $> 800\text{ ms}$ to emit its first token, the orchestrator aborts the HTTP stream (`AbortController`) and routes the `NLLB-200` baseline translation directly to `sherpa-onnx` TTS.
* **Acoustic Echo Prevention:**
  * Dual defense: WebRTC hardware AEC (`echoCancellation: true`) in the browser plus optional half-duplex mic gating on the React client while incoming TTS playback amplitude exceeds threshold.