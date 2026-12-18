import { describe, expect, it } from "vitest";
import {
  buildDialectGlossaryUri,
  buildGlossaryUri,
  buildSessionTurnsUri,
  ClientControlMessageSchema,
  decodeTtsAudioFrame,
  detectIndicScript,
  encodeTtsAudioFrame,
  encodeWav16kMono,
  float32ToInt16,
  int16ToFloat32,
  MEMORY_ENGINE_CATALOG,
  MemoryEngineRuntimeConfigSchema,
  parseOpenVikingUri,
  sanitizeVoiceOnlyText,
  UiLanguageSchema,
  VOICE_TRANSPORT_CATALOG,
  VoiceTransportConfigSchema,
} from "../index.js";

describe("shared protocol and OpenViking URI utilities", () => {
  it("encodes and decodes TTS audio frames losslessly", () => {
    const samples = new Float32Array([0, 0.25, -0.5, 0.999, -1]);
    const encoded = encodeTtsAudioFrame(42, 22050, samples);
    const decoded = decodeTtsAudioFrame(encoded);

    expect(decoded.sequence).toBe(42);
    expect(decoded.sampleRate).toBe(22050);
    expect(decoded.samples.length).toBe(samples.length);
    for (let i = 0; i < samples.length; i++) {
      expect(decoded.samples[i]).toBeCloseTo(samples[i]!, 5);
    }
  });

  it("converts Int16 PCM <-> Float32 and produces a valid WAV header", () => {
    const src = new Float32Array([0, 0.5, -0.5]);
    const int16 = float32ToInt16(src);
    const back = int16ToFloat32(int16);
    expect(back[1]).toBeCloseTo(0.5, 3);
    expect(back[2]).toBeCloseTo(-0.5, 3);

    const wav = encodeWav16kMono(int16, 16000);
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe("RIFF");
    expect(String.fromCharCode(...wav.slice(8, 12))).toBe("WAVE");
    expect(wav.byteLength).toBe(44 + int16.byteLength);
  });

  it("builds and parses OpenViking URIs", () => {
    const gUri = buildGlossaryUri("medical", "jaffna_ta");
    expect(gUri).toBe("viking://resources/glossaries/medical/jaffna_ta");
    expect(parseOpenVikingUri(gUri)).toEqual({
      kind: "glossaries",
      domain: "medical",
      dialect: "jaffna_ta",
      raw: gUri,
    });

    const dUri = buildDialectGlossaryUri("upcountry");
    expect(parseOpenVikingUri(dUri)).toEqual({
      kind: "glossaries",
      dialect: "upcountry",
      raw: dUri,
    });

    const sUri = buildSessionTurnsUri("550e8400-e29b-41d4-a716-446655440000");
    expect(parseOpenVikingUri(sUri)).toEqual({
      kind: "session_turns",
      sessionId: "550e8400-e29b-41d4-a716-446655440000",
      raw: sUri,
    });
  });

  it("validates WebSocket client control messages and detects Sinhala/Tamil scripts", () => {
    const parsed = ClientControlMessageSchema.parse({
      type: "session_config",
      sessionId: "abc-123",
      speakerRole: "sin_Sinh",
      domain: "medical",
      dialect: "jaffna_ta",
    });
    expect(parsed.type).toBe("session_config");

    const speakMsg = ClientControlMessageSchema.parse({
      type: "speak_text",
      text: "පපුවේ මහන්සිය",
      lang: "sin_Sinh",
      voiceGender: "female",
    });
    expect(speakMsg.type).toBe("speak_text");

    const convConfig = ClientControlMessageSchema.parse({
      type: "session_config",
      sessionId: "conv-1",
      interactionMode: "conversation",
      replyLangMode: "auto",
      speakerRole: "sin_Sinh",
      domain: "general",
      dialect: "standard",
    });
    if (convConfig.type === "session_config") {
      expect(convConfig.interactionMode).toBe("conversation");
      expect(convConfig.replyLangMode).toBe("auto");
    } else {
      throw new Error("Expected session_config");
    }

    const bargeInMsg = ClientControlMessageSchema.parse({
      type: "barge_in",
      reason: "voice_barge_in",
    });
    expect(bargeInMsg.type).toBe("barge_in");

    expect(Object.keys(MEMORY_ENGINE_CATALOG)).toEqual([
      "openviking",
      "hindsight",
      "supermemory",
    ]);
    expect(
      MemoryEngineRuntimeConfigSchema.parse({ engine: "hindsight", mode: "embedded" }).engine
    ).toBe("hindsight");

    expect(detectIndicScript("පපුවේ මහන්සිය")).toBe("sin_Sinh");
    expect(detectIndicScript("நெஞ்சு வலி")).toBe("tam_Taml");
    expect(detectIndicScript("chest pain")).toBeNull();
  });

  it("validates VOICE_TRANSPORT catalog/schemas and enforces voice-only telephony guardrails", () => {
    expect(Object.keys(VOICE_TRANSPORT_CATALOG)).toEqual([
      "livekit",
      "asterisk",
      "freeswitch",
      "opensips",
      "pipecat",
      "jambonz",
      "browser_ws",
    ]);
    expect(
      VoiceTransportConfigSchema.parse({ transport: "livekit", sipPort: 5060 }).transport
    ).toBe("livekit");
    expect(
      VoiceTransportConfigSchema.parse({ transport: "asterisk", asteriskAudioSocketPort: 9092 })
        .transport
    ).toBe("asterisk");
    expect(
      VoiceTransportConfigSchema.parse({ transport: "freeswitch", freeswitchEslPort: 8021 })
        .transport
    ).toBe("freeswitch");
    expect(
      VoiceTransportConfigSchema.parse({
        transport: "opensips",
        opensipsMiUrl: "http://127.0.0.1:8888/mi",
      }).transport
    ).toBe("opensips");
    expect(UiLanguageSchema.parse("si")).toBe("si");
    expect(UiLanguageSchema.parse("ta")).toBe("ta");
    expect(UiLanguageSchema.parse("en")).toBe("en");

    const dirty = [
      "- **Bold point** with [Clinic Info](https://example.com/opd) 🏥😊",
      "- Second sentence! https://test.org/path",
      "```ts\nconst x = 1;\n```",
      "Third sentence about ශ්‍රී ලංකා clinic.",
      "Fourth sentence should be trimmed.",
    ].join("\n");

    const clean = sanitizeVoiceOnlyText(dirty, 3);
    expect(clean).not.toContain("**");
    expect(clean).not.toContain("https://");
    expect(clean).not.toContain("🏥");
    expect(clean).not.toContain("const x = 1");
    expect(clean).toContain("Clinic Info");
    // Preserves Sinhala ZWJ conjuncts intact!
    expect(clean).toContain("ශ්‍රී ලංකා");
    expect(clean).not.toContain("Fourth sentence");

    const headingClean = sanitizeVoiceOnlyText("# Clinic Hours\nOpen 8 AM.", 3);
    expect(headingClean).toBe("Clinic Hours. Open 8 AM.");
  });
});
