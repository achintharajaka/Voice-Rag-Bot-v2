import { describe, expect, it } from "vitest";
import { decodeTtsAudioFrame, encodeTtsAudioFrame } from "@voice-rag/shared";

describe("web audio binary frame roundtrip", () => {
  it("decodes binary TTS audio chunks sent by orchestrator", () => {
    const samples = new Float32Array([0.125, -0.25, 0.75, -0.5]);
    const encoded = encodeTtsAudioFrame(7, 22050, samples);
    const decoded = decodeTtsAudioFrame(encoded);
    expect(decoded.sequence).toBe(7);
    expect(decoded.sampleRate).toBe(22050);
    expect(decoded.samples[0]).toBeCloseTo(0.125, 5);
    expect(decoded.samples[3]).toBeCloseTo(-0.5, 5);
  });
});
