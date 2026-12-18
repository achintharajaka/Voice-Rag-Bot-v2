import { EventEmitter } from "node:events";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VoiceTransportRuntimeConfig } from "@voice-rag/shared";
import type { OrchestratorConfig } from "../config.js";
import { VoiceSessionOrchestrator } from "../session/voice-session-orchestrator.js";
import { LocalPersistenceStore } from "../storage/local-store.js";
import { AsteriskTransportAdapter } from "../transport/asterisk-adapter.js";
import {
  decodeTelephonyAudioTo16k,
  encodeTtsAudioForTelephony,
} from "../transport/audio-codec.js";
import { OpenSipsTransportAdapter } from "../transport/opensips-adapter.js";
import { VoiceTransportManager } from "../transport/transport-manager.js";
import type { TelephonySessionSink } from "../transport/types.js";

const tempDirs: string[] = [];

async function makeTempDb(): Promise<LocalPersistenceStore> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "voicerag-transport-"));
  tempDirs.push(dir);
  return new LocalPersistenceStore(path.join(dir, "local.db"), {
    authSecret: "transport-test-secret",
  });
}

afterEach(async () => {
  for (const dir of tempDirs.splice(0, tempDirs.length)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

function makeTransportConfig(
  overrides?: Partial<VoiceTransportRuntimeConfig>
): VoiceTransportRuntimeConfig {
  return {
    transport: "browser_ws",
    livekitUrl: "ws://127.0.0.1:7880",
    livekitApiKey: "devkey",
    livekitApiSecret: "secret",
    sipPort: 5060,
    sipRtpPortRange: "10000-20000",
    pbxSipDomain: "pbx.local",
    pbxSipUsername: "voicerag",
    pbxSipPassword: "pbx-password",
    pbxFallbackExtension: "100",
    pipecatUrl: "ws://127.0.0.1:59997",
    jambonzWsUrl: "ws://127.0.0.1:59996",
    codecPreference: "opus",
    ...overrides,
  };
}

function makeDummyOrchConfig(): OrchestratorConfig {
  const dummyVoice = {
    modelPath: "",
    tokensPath: "",
    mode: "piper" as const,
    espeakVoice: "si" as const,
  };
  return {
    host: "127.0.0.1",
    port: 3456,
    hfCacheDir: ".",
    hfLocalOnly: true,
    vadModelPath: "./nonexistent-vad.onnx",
    vadThreshold: 0.5,
    vadTrailSilenceMs: 120,
    whisperSiUrl: "http://127.0.0.1:8081",
    whisperTaUrl: "http://127.0.0.1:8082",
    asrTimeoutMs: 1000,
    asrFallbackOnnx: false,
    nllbModel: "Xenova/nllb-200-distilled-600M",
    nllbDtype: "q8",
    llmProvider: "ollama",
    aiModel: "qwen2.5:3b",
    ollamaHost: "http://127.0.0.1:11434",
    llamaCppUrl: "http://127.0.0.1:8083",
    providerApiKeys: {},
    providerBaseUrls: {},
    mcpTimeoutMs: 800,
    llmFirstTokenTimeoutMs: 800,
    maxClauseChars: 65,
    mcpServerEntry: "",
    ttsVoices: {
      sin_Sinh: { female: dummyVoice, male: dummyVoice },
      tam_Taml: {
        female: { ...dummyVoice, espeakVoice: "ta" },
        male: { ...dummyVoice, espeakVoice: "ta" },
      },
      eng_Latn: {
        female: { ...dummyVoice, espeakVoice: "en-us" },
        male: { ...dummyVoice, espeakVoice: "en-us" },
      },
    },
    ttsNumThreads: 1,
  };
}

describe("Voice Transport Layer, Telephony Codecs & Voice-Only Guardrails", () => {
  it("resamples Opus 48kHz and transcodes G.711 PCMU/PCMA 8kHz <-> 16kHz VAD/TTS cleanly", () => {
    // 20ms of 48 kHz Opus-decoded PCM (960 samples) -> 16 kHz (320 samples)
    const opus48k = new Float32Array(960);
    for (let i = 0; i < opus48k.length; i++) {
      opus48k[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.4;
    }
    const pcm16k = decodeTelephonyAudioTo16k(opus48k, "opus", 48000);
    expect(pcm16k.length).toBeGreaterThanOrEqual(315);
    expect(pcm16k.length).toBeLessThanOrEqual(325);

    // Piper TTS 22.05kHz -> 8kHz PCMU and PCMA -> back to 16kHz
    const tts22k = new Float32Array(2205);
    for (let i = 0; i < tts22k.length; i++) {
      tts22k[i] = Math.sin((2 * Math.PI * 600 * i) / 22050) * 0.5;
    }
    const pcmu = encodeTtsAudioForTelephony(tts22k, 22050, "pcmu");
    expect(pcmu.sampleRate).toBe(8000);
    expect(pcmu.payload.length).toBeGreaterThanOrEqual(795);
    expect(pcmu.payload.length).toBeLessThanOrEqual(805);

    const decodedPcmu16k = decodeTelephonyAudioTo16k(pcmu.payload, "pcmu", 8000);
    expect(decodedPcmu16k.length).toBeGreaterThanOrEqual(1590);

    const pcma = encodeTtsAudioForTelephony(tts22k, 22050, "pcma");
    const decodedPcma16k = decodeTelephonyAudioTo16k(pcma.payload, "pcma", 8000);
    expect(decodedPcma16k.length).toBeGreaterThanOrEqual(1590);
  });

  it("enforces voice-only guardrails (strips markdown/URLs/emojis/code, caps 3 sentences) and triggers barge-in on TelephonySessionSink", async () => {
    const spokenTexts: string[] = [];
    const ttsAudioOut: { samples: Float32Array; sampleRate: number }[] = [];
    const interrupts: string[] = [];

    const sink: TelephonySessionSink = {
      isTelephony: true,
      callId: "call-sip-1",
      sessionId: "call-sip-1",
      onTtsAudio: (samples, sampleRate) => {
        ttsAudioOut.push({ samples, sampleRate });
      },
      onInterrupt: (reason) => {
        interrupts.push(reason);
      },
    };

    const orchestrator = new VoiceSessionOrchestrator(sink, {
      config: makeDummyOrchConfig(),
      asr: {
        refreshHealth: async () => ({
          whisperSi: "ready",
          whisperTa: "ready",
          whisperEn: "shared_multilingual",
        }),
        transcribeUtterance: vi.fn(async () => ({
          text: "මට හෙට සායනය ගැන කියන්න",
          srcLang: "sin_Sinh" as const,
          tgtLang: "sin_Sinh" as const,
          confidence: 0.96,
          asrMs: 25,
          provider: "whisper_cpp" as const,
        })),
      } as unknown as import("../asr/asr-engine.js").AsrEngine,
      mcp: {
        isConnected: true,
        retrieveContextWithWatchdog: async () => ({
          mcpMs: 4,
          timedOut: false,
          context: {
            glossary_matches: [],
            knowledge_matches: [],
            memory_matches: [],
            recent_turns: [],
            semantic_turns: [],
            retrieval_ms: 4,
            uris_queried: [],
          },
        }),
        appendSessionTurn: vi.fn(),
      } as unknown as import("../mcp/mcp-client.js").OpenVikingMcpClient,
      nmt: {
        isReady: true,
        translate: vi.fn(),
      } as unknown as import("../nmt/nllb-translator.js").NllbTranslator,
      llm: {
        refreshHealth: async () => "ollama",
        getPublicSettings: () => ({ active: { model: "qwen2.5:3b" } }),
        updateDefaultConfig: vi.fn(),
        async *streamConversationalReply(req: { voiceOnlyTelephony?: boolean }) {
          expect(req.voiceOnlyTelephony).toBe(true);
          yield "# Clinic Info\n- **හෙට උදේ අටට සායනය විවෘතයි!** 😊 ";
          yield "https://hospital.lk/opd හි බලන්න. ";
          yield "තව විස්තර අවශ්‍යද? ";
          yield "```js\nconsole.log(1)\n``` ";
          yield "හතරවන වාක්‍යය නොකියවිය යුතුයි.";
          return {
            firstTokenMs: 12,
            totalMs: 30,
            fallbackMode: "none" as const,
            providerUsed: "ollama" as const,
            modelUsed: "qwen2.5:3b",
            fullText:
              "# Clinic Info\n- **හෙට උදේ අටට සායනය විවෘතයි!** 😊 https://hospital.lk/opd හි බලන්න. තව විස්තර අවශ්‍යද?",
          };
        },
      } as unknown as import("../llm/refinement-stream.js").LlmRefinementEngine,
      tts: {
        getStatus: () => ({
          ttsSi: true,
          ttsTa: true,
          ttsEn: true,
          ttsVoices: {
            sin_Sinh: { female: true, male: true },
            tam_Taml: { female: true, male: true },
            eng_Latn: { female: true, male: true },
          },
        }),
        synthesize: vi.fn(async (text: string) => {
          spokenTexts.push(text);
          return {
            samples: new Float32Array([0.1, -0.1, 0.2]),
            sampleRate: 22050,
            genderUsed: "female" as const,
          };
        }),
      } as unknown as import("../tts/tts-engine.js").DualTtsEngine,
    });

    // Push voiced PCM + trailing silence to trigger VAD speech_start -> speech_end
    orchestrator.pushTelephonyAudio(new Float32Array(4000).fill(0.25));
    orchestrator.pushTelephonyAudio(new Float32Array(2400).fill(0));
    await new Promise((r) => setTimeout(r, 140));

    const combinedSpoken = spokenTexts.join(" ");
    expect(combinedSpoken).toContain("හෙට උදේ අටට සායනය විවෘතයි");
    expect(combinedSpoken).not.toContain("**");
    expect(combinedSpoken).not.toContain("https://");
    expect(combinedSpoken).not.toContain("😊");
    expect(combinedSpoken).not.toContain("console.log");
    expect(combinedSpoken).not.toContain("හතරවන වාක්‍යය");
    expect(ttsAudioOut.length).toBeGreaterThanOrEqual(1);

    // Start a second turn whose TTS takes 120ms and interrupt mid-stream via VAD speech_start
    const slowResolveRef: { fn?: () => void } = {};
    const ttsMock = (orchestrator as unknown as {
      deps: { tts: { synthesize: ReturnType<typeof vi.fn> } };
    }).deps.tts;
    ttsMock.synthesize.mockImplementationOnce(async () => {
      await new Promise<void>((r) => {
        slowResolveRef.fn = r;
        setTimeout(r, 120);
      });
      return {
        samples: new Float32Array([0.1]),
        sampleRate: 22050,
        genderUsed: "female" as const,
      };
    });

    orchestrator.pushTelephonyAudio(new Float32Array(4000).fill(0.25));
    orchestrator.pushTelephonyAudio(new Float32Array(2400).fill(0));
    await new Promise((r) => setTimeout(r, 45));

    // Caller speaks while AI TTS is mid-turn -> triggers VAD barge-in callback
    orchestrator.pushTelephonyAudio(new Float32Array(1024).fill(0.3));
    expect(interrupts).toContain("barge_in");
    slowResolveRef.fn?.();
    orchestrator.dispose();
  });

  it("switches transports cleanly and executes Jambonz transfer, DTMF, and hangup hooks", async () => {
    const store = await makeTempDb();
    try {
      const manager = new VoiceTransportManager(makeTransportConfig({ transport: "browser_ws" }), {
        config: makeDummyOrchConfig(),
        asr: {
          refreshHealth: async () => ({
            whisperSi: "ready",
            whisperTa: "ready",
            whisperEn: "shared_multilingual",
          }),
        } as unknown as import("../asr/asr-engine.js").AsrEngine,
        mcp: {
          isConnected: true,
        } as unknown as import("../mcp/mcp-client.js").OpenVikingMcpClient,
        nmt: { isReady: true } as unknown as import("../nmt/nllb-translator.js").NllbTranslator,
        llm: {
          refreshHealth: async () => "ollama",
          getPublicSettings: () => ({ active: { model: "qwen2.5:3b" } }),
        } as unknown as import("../llm/refinement-stream.js").LlmRefinementEngine,
        tts: {
          getStatus: () => ({
            ttsSi: true,
            ttsTa: true,
            ttsEn: true,
            ttsVoices: {
              sin_Sinh: { female: true, male: true },
              tam_Taml: { female: true, male: true },
              eng_Latn: { female: true, male: true },
            },
          }),
        } as unknown as import("../tts/tts-engine.js").DualTtsEngine,
        localStore: store,
      });

      await manager.start();
      const wsHealth = await manager.healthCheck();
      expect(wsHealth.transport).toBe("browser_ws");
      expect(wsHealth.connected).toBe(true);

      // Hot-switch to Jambonz/FreeSWITCH adapter
      await manager.applyConfig(makeTransportConfig({ transport: "jambonz" }));
      expect(manager.getActiveAdapter().id).toBe("jambonz");

      class MockTelWs extends EventEmitter {
        readyState = 1; // OPEN
        sent: string[] = [];
        send(data: string | Uint8Array) {
          if (typeof data === "string") this.sent.push(data);
        }
        close() {
          this.readyState = 3;
          this.emit("close");
        }
      }

      const mockWs = new MockTelWs();
      const attached = manager.attachInboundTelephonyWs(
        "jambonz",
        mockWs as unknown as import("ws").WebSocket,
        { callId: "call-jambonz-1", flavor: "jambonz", codec: "pcmu", sampleRate: 8000 }
      );
      expect(attached).toBe(true);

      const dtmfRes = await manager.sendDtmf({ callId: "call-jambonz-1", digits: "123" });
      expect(dtmfRes.ok).toBe(true);
      expect(mockWs.sent.some((s) => s.includes('"dtmf":"123"'))).toBe(true);

      const xferRes = await manager.transferCall({
        callId: "call-jambonz-1",
        extension: "202",
        reason: "Needs human nurse",
      });
      expect(xferRes.ok).toBe(true);
      expect(mockWs.sent.some((s) => s.includes("sip:202@pbx.local"))).toBe(true);

      const hangupRes = await manager.hangup("call-jambonz-1");
      expect(hangupRes.ok).toBe(true);

      await manager.stop();
    } finally {
      store.close();
    }
  });

  it("handles Asterisk AudioSocket TCP frames (UUID, 8k->16k PCM, DTMF, hangup) and OpenSIPS MI health", async () => {
    const adapter = new AsteriskTransportAdapter(
      makeTransportConfig({
        transport: "asterisk",
        asteriskAudiosocketPort: 0,
        asteriskAriUrl: "",
      })
    );
    const events: string[] = [];
    const framesIn: number[] = [];
    adapter.onSessionEvent((e) => events.push(`${e.type}:${e.digits ?? e.callId}`));
    adapter.onAudioIn((f) => framesIn.push(f.samples16k.length));

    await adapter.connect();
    const port = adapter.getListeningPort();
    expect(port).toBeGreaterThan(0);

    await new Promise<void>((resolve, reject) => {
      const sock = net.createConnection({ host: "127.0.0.1", port }, () => {
        const makeFrame = (kind: number, payload: Buffer) => {
          const hdr = Buffer.allocUnsafe(3);
          hdr[0] = kind;
          hdr.writeUInt16BE(payload.length, 1);
          return Buffer.concat([hdr, payload]);
        };
        const uuid = Buffer.alloc(16, 0xab);
        const pcm8k = Buffer.alloc(320, 0x05); // 20ms @ 8kHz -> 320 samples @ 16kHz
        const dtmf = Buffer.from("5", "ascii");
        sock.write(
          Buffer.concat([
            makeFrame(0x01, uuid),
            makeFrame(0x10, pcm8k),
            makeFrame(0x03, dtmf),
            makeFrame(0x00, Buffer.alloc(0)),
          ])
        );
        setTimeout(() => {
          sock.destroy();
          resolve();
        }, 60);
      });
      sock.on("error", reject);
    });

    expect(events.some((e) => e.startsWith("call_started:"))).toBe(true);
    expect(events.some((e) => e === "dtmf:5")).toBe(true);
    expect(events.some((e) => e.startsWith("call_ended:"))).toBe(true);
    expect(framesIn[0]).toBe(320);

    const h = await adapter.healthCheck();
    expect(h.transport).toBe("asterisk");
    expect(h.connected).toBe(true);
    await adapter.disconnect();

    // OpenSIPS MI JSON-RPC check
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({ jsonrpc: "2.0", id: 1, result: { Server: "OpenSIPS (3.4.0)" } }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;
    try {
      const opensips = new OpenSipsTransportAdapter(
        makeTransportConfig({ transport: "opensips", opensipsMiUrl: "http://127.0.0.1:8888/mi" })
      );
      const osHealth = await opensips.healthCheck();
      expect(osHealth.transport).toBe("opensips");
      expect(osHealth.sipBridge.detail).toContain("OpenSIPS");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
