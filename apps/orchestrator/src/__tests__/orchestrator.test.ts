import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { buildRefinementUserPrompt, LlmRefinementEngine } from "../llm/refinement-stream.js";
import { streamClausesFromTokens } from "../streaming/clause-chunker.js";
import { VoiceActivityDetector } from "../vad/silero-vad.js";
import { VoiceSessionOrchestrator } from "../session/voice-session-orchestrator.js";
import type { OrchestratorConfig } from "../config.js";

async function* chunksFromArray(items: string[]): AsyncGenerator<string> {
  for (const item of items) {
    yield item;
  }
}

describe("Voice Orchestrator pipeline units", () => {
  it("splits streamed Sinhala/Tamil LLM tokens into clean clauses without breaking graphemes", async () => {
    const tokens = [
      "நெஞ்சு ",
      "அடைப்பு ",
      "உள்ளதா? ",
      "உடனே ",
      "அவசர ",
      "சிகிச்சைப் ",
      "பிரிவுக்குச் ",
      "செல்லுங்கள்.",
    ];

    const clauses: string[] = [];
    for await (const c of streamClausesFromTokens(chunksFromArray(tokens), 65)) {
      clauses.push(c);
    }

    expect(clauses.length).toBeGreaterThanOrEqual(2);
    expect(clauses[0]).toBe("நெஞ்சு அடைப்பு உள்ளதா?");
    expect(clauses.slice(1).join(" ")).toBe(
      "உடனே அவசர சிகிச்சைப் பிரிவுக்குச் செல்லுங்கள்."
    );
  });

  it("builds constrained prompt matching SAD 4.4 and falls back to NLLB on LLM timeout/unavailable", async () => {
    const prompt = buildRefinementUserPrompt({
      srcLang: "sin_Sinh",
      tgtLang: "tam_Taml",
      domain: "medical",
      dialect: "jaffna_ta",
      rawAsrText: "පපුවේ මහන්සිය තියෙනවා",
      nllbDraft: "நெஞ்சில் சோர்வு உள்ளது",
      context: {
        glossary_matches: [
          {
            id: "med_jaffna_001",
            uri: "viking://resources/glossaries/medical/jaffna_ta",
            domain: "medical",
            dialect: "jaffna_ta",
            source_term: "පපුවේ මහන්සිය",
            target_term: "நெஞ்சு அடைப்பு / மூச்சு வாங்குதல்",
            english_alias: "chest tightness",
            context_note: "OPD respiratory distress",
            score: 1.0,
            match_type: "hybrid",
          },
        ],
        recent_turns: [],
        semantic_turns: [],
        retrieval_ms: 12,
        uris_queried: [],
      },
      signal: new AbortController().signal,
    });

    expect(prompt).toContain("[DIRECTION]: sin_Sinh -> tam_Taml");
    expect(prompt).toContain("[DIALECT]: jaffna_ta");
    expect(prompt).toContain("நெஞ்சு அடைப்பு / மூச்சு வாங்குதல்");

    // Unreachable local port triggers immediate fallback to NLLB draft
    const llm = new LlmRefinementEngine(
      "ollama",
      "http://127.0.0.1:59999",
      "qwen2.5:3b",
      "http://127.0.0.1:59998",
      150
    );
    const gen = llm.streamRefinedTokens(
      {
        srcLang: "sin_Sinh",
        tgtLang: "tam_Taml",
        domain: "medical",
        dialect: "standard",
        rawAsrText: "පපුවේ මහන්සිය",
        nllbDraft: "நெஞ்சு வலி",
        context: {
          glossary_matches: [],
          recent_turns: [],
          semantic_turns: [],
          retrieval_ms: 0,
          uris_queried: [],
        },
        signal: new AbortController().signal,
      },
      false
    );

    const emitted: string[] = [];
    let stats: unknown;
    while (true) {
      const step = await gen.next();
      if (step.done) {
        stats = step.value;
        break;
      }
      emitted.push(step.value);
    }

    expect(emitted.join("")).toBe("நெஞ்சு வலி");
    expect((stats as { fallbackMode: string }).fallbackMode).toBe("llm_unavailable");
  });

  it("detects speech start and speech end over PCM stream in VAD fallback mode", () => {
    const vad = new VoiceActivityDetector("./nonexistent-silero.onnx", 0.5, 100);
    const starts: number[] = [];
    const ends: number[] = [];
    vad.on("speech_start", () => starts.push(1));
    vad.on("speech_end", (e) => ends.push(e.samples.length));

    // 250ms speech (4000 samples @ 16kHz) at amplitude 0.2
    const speech = new Float32Array(4000).fill(0.2);
    vad.pushFloat32Samples(speech);
    // 150ms silence (2400 samples @ 16kHz)
    const silence = new Float32Array(2400).fill(0);
    vad.pushFloat32Samples(silence);

    expect(starts.length).toBe(1);
    expect(ends.length).toBe(1);
    expect(ends[0]).toBeGreaterThanOrEqual(4000);
  });

  it("orchestrates text_turn end-to-end emitting transcript_source, target deltas, binary TTS audio, and latency_metrics", async () => {
    class MockWs extends EventEmitter {
      readyState = 1;
      sentJson: Record<string, unknown>[] = [];
      sentBinary: Uint8Array[] = [];
      send(data: string | Uint8Array, opts?: { binary?: boolean }) {
        if (opts?.binary || data instanceof Uint8Array) {
          this.sentBinary.push(data as Uint8Array);
        } else {
          this.sentJson.push(JSON.parse(data as string) as Record<string, unknown>);
        }
      }
    }

    const ws = new MockWs();
    const appendTurnSpy = vi.fn(async () => undefined);

    const config: OrchestratorConfig = {
      host: "127.0.0.1",
      port: 3000,
      hfCacheDir: ".",
      hfLocalOnly: true,
      vadModelPath: "./nonexistent-vad.onnx",
      vadThreshold: 0.5,
      vadTrailSilenceMs: 350,
      whisperSiUrl: "http://127.0.0.1:8081",
      whisperTaUrl: "http://127.0.0.1:8082",
      asrTimeoutMs: 1000,
      asrFallbackOnnx: false,
      nllbModel: "Xenova/nllb-200-distilled-600M",
      nllbDtype: "q8",
      llmProvider: "ollama",
      ollamaHost: "http://127.0.0.1:11434",
      ollamaModel: "qwen2.5:3b",
      llamaCppUrl: "http://127.0.0.1:8083",
      mcpTimeoutMs: 200,
      llmFirstTokenTimeoutMs: 800,
      maxClauseChars: 65,
      mcpServerEntry: "",
      ttsSiModel: "",
      ttsSiTokens: "",
      ttsSiMode: "piper",
      ttsTaModel: "",
      ttsTaTokens: "",
      ttsTaMode: "mms",
      ttsNumThreads: 1,
    };

    const orchestrator = new VoiceSessionOrchestrator(
      ws as unknown as import("ws").WebSocket,
      {
        config,
        asr: {
          refreshHealth: async () => ({ whisperSi: "ready", whisperTa: "ready" }),
          transcribeUtterance: async () => null,
        } as unknown as import("../asr/asr-engine.js").AsrEngine,
        mcp: {
          isConnected: true,
          retrieveContextWithWatchdog: async () => ({
            mcpMs: 9,
            timedOut: false,
            context: {
              glossary_matches: [
                {
                  id: "med_jaffna_001",
                  uri: "viking://resources/glossaries/medical/jaffna_ta",
                  domain: "medical",
                  dialect: "jaffna_ta",
                  source_term: "පපුවේ මහන්සිය",
                  target_term: "நெஞ்சு அடைப்பு",
                  english_alias: "chest tightness",
                  context_note: "",
                  score: 1.0,
                  match_type: "hybrid",
                },
              ],
              recent_turns: [],
              semantic_turns: [],
              retrieval_ms: 9,
              uris_queried: [],
            },
          }),
          appendSessionTurn: appendTurnSpy,
        } as unknown as import("../mcp/mcp-client.js").OpenVikingMcpClient,
        nmt: {
          isReady: true,
          translate: async () => ({
            draftText: "நெஞ்சு வலி.",
            nllbMs: 42,
            usedFallbackPassThrough: false,
          }),
        } as unknown as import("../nmt/nllb-translator.js").NllbTranslator,
        llm: {
          refreshHealth: async () => "ollama",
          async *streamRefinedTokens() {
            yield "நெஞ்சு அடைப்பு உள்ளதா? ";
            yield "உடனே வாருங்கள்.";
            return {
              firstTokenMs: 35,
              totalMs: 60,
              fallbackMode: "none",
              fullText: "நெஞ்சு அடைப்பு உள்ளதா? உடனே வாருங்கள்.",
            };
          },
        } as unknown as import("../llm/refinement-stream.js").LlmRefinementEngine,
        tts: {
          getStatus: () => ({ ttsSi: true, ttsTa: true }),
          synthesize: async () => ({
            samples: new Float32Array([0.1, -0.1, 0.2]),
            sampleRate: 16000,
          }),
        } as unknown as import("../tts/tts-engine.js").DualTtsEngine,
      }
    );

    orchestrator.handleWsMessage(
      JSON.stringify({
        type: "session_config",
        sessionId: "sess-1",
        speakerRole: "sin_Sinh",
        domain: "medical",
        dialect: "jaffna_ta",
      }),
      false
    );

    orchestrator.handleWsMessage(
      JSON.stringify({
        type: "text_turn",
        text: "පපුවේ මහන්සිය තියෙනවා",
      }),
      false
    );

    // Wait for async queued turn to finish
    await new Promise((r) => setTimeout(r, 120));

    const eventTypes = ws.sentJson.map((e) => e.type);
    expect(eventTypes).toContain("transcript_source");
    expect(eventTypes).toContain("transcript_target_delta");
    expect(eventTypes).toContain("latency_metrics");
    expect(ws.sentBinary.length).toBe(2); // 2 clauses synthesized into binary frames
    expect(appendTurnSpy).toHaveBeenCalledTimes(1);
  });
});
