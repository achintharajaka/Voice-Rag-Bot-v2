import { afterEach, describe, expect, it, vi } from "vitest";
import { computeInt16Rms, VoiceWebSocketClient, type SessionSettings } from "../lib/audio-client.js";

class MockWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: MockWebSocket[] = [];
  binaryType = "blob";
  readyState = MockWebSocket.CONNECTING;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((evt: { data: unknown }) => void) | null = null;
  sent: string[] = [];

  constructor(public readonly url: string) {
    MockWebSocket.instances.push(this);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.readyState = 3; // CLOSED
    queueMicrotask(() => {
      this.onclose?.();
    });
  }

  triggerOpen(): void {
    this.readyState = 1; // OPEN
    this.onopen?.();
  }

  triggerRemoteClose(): void {
    this.readyState = 3;
    this.onclose?.();
  }
}

const DEFAULT_SETTINGS: SessionSettings = {
  sessionId: "test-session",
  speakerRole: "sin_Sinh",
  targetLang: "tam_Taml",
  channelMode: "auto",
  domain: "general",
  dialect: "standard",
  voiceGender: "female",
  ttsEnabled: true,
};

describe("VoiceWebSocketClient connection lifecycle", () => {
  afterEach(() => {
    MockWebSocket.instances = [];
    vi.unstubAllGlobals();
  });

  it("does not emit false disconnected state before opening or when reconnecting", async () => {
    vi.stubGlobal("WebSocket", MockWebSocket as unknown as typeof WebSocket);
    const changes: boolean[] = [];
    const client = new VoiceWebSocketClient(
      () => {},
      (connected) => changes.push(connected),
      () => {}
    );

    const p1 = client.connect("ws://127.0.0.1:4173/ws", DEFAULT_SETTINGS);
    MockWebSocket.instances[0]!.triggerOpen();
    await p1;

    // Reconnecting silently tears down socket #1 without emitting false before socket #2 opens
    const p2 = client.connect("ws://127.0.0.1:4173/ws", DEFAULT_SETTINGS);
    MockWebSocket.instances[1]!.triggerOpen();
    await p2;

    await Promise.resolve();
    expect(changes).toEqual([true, true]);
  });

  it("ignores StrictMode pre-open silent disconnect and only notifies on unexpected remote drops", async () => {
    vi.stubGlobal("WebSocket", MockWebSocket as unknown as typeof WebSocket);
    const changes: boolean[] = [];
    const client = new VoiceWebSocketClient(
      () => {},
      (connected) => changes.push(connected),
      () => {}
    );

    const p1 = client.connect("ws://127.0.0.1:4173/ws", DEFAULT_SETTINGS);
    client.disconnect(true);
    MockWebSocket.instances[0]!.triggerOpen();
    await expect(p1).resolves.toBeUndefined();
    expect(changes).toEqual([]);

    // Fresh connect opens normally and emits false only on unexpected remote close
    const p2 = client.connect("ws://127.0.0.1:4173/ws", DEFAULT_SETTINGS);
    MockWebSocket.instances[1]!.triggerOpen();
    await p2;
    MockWebSocket.instances[1]!.triggerRemoteClose();
    expect(changes).toEqual([true, false]);
  });

  it("computes PCM RMS energy accurately and sends barge_in frame on triggerBargeIn", async () => {
    const pcm = new Int16Array([0, 16384, -16384, 0]);
    expect(computeInt16Rms(pcm.buffer)).toBeGreaterThan(0.3);

    vi.stubGlobal("WebSocket", MockWebSocket as unknown as typeof WebSocket);
    const playbackChanges: boolean[] = [];
    const client = new VoiceWebSocketClient(
      () => {},
      () => {},
      (p) => playbackChanges.push(p)
    );

    const p = client.connect("ws://127.0.0.1:4173/ws", DEFAULT_SETTINGS);
    MockWebSocket.instances[0]!.triggerOpen();
    await p;

    client.triggerBargeIn("voice_barge_in");
    const lastSent = MockWebSocket.instances[0]!.sent.at(-1)!;
    expect(JSON.parse(lastSent)).toEqual({ type: "barge_in", reason: "voice_barge_in" });
    expect(playbackChanges).toContain(false);
  });
});
