import net from "node:net";
import type {
  CallControlResult,
  VoiceTransportHealth,
  VoiceTransportRuntimeConfig,
} from "@voice-rag/shared";
import {
  decodeTelephonyAudioTo16k,
  encodeTtsAudioForTelephony,
  TELEPHONY_PCM_8K_RATE,
} from "./audio-codec.js";
import type {
  TransportAudioInFrame,
  TransportAudioOutFrame,
  TransportConnectParams,
  TransportSessionEvent,
  VoiceTransportAdapter,
} from "./types.js";

const AUDIOSOCKET_KIND_HANGUP = 0x00;
const AUDIOSOCKET_KIND_UUID = 0x01;
const AUDIOSOCKET_KIND_DTMF = 0x03;
const AUDIOSOCKET_KIND_AUDIO = 0x10;
const ASTERISK_CHUNK_BYTES = 320; // 20ms @ 8 kHz signed 16-bit LE

interface AsteriskAudioSocketSession {
  callId: string;
  socket: net.Socket;
  buffer: Buffer;
}

function formatUuid16(bytes: Buffer): string {
  if (bytes.length !== 16) return bytes.toString("hex") || `ast-${Date.now()}`;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function encodeAudioSocketFrame(kind: number, payload: Buffer): Buffer {
  const header = Buffer.allocUnsafe(3);
  header.writeUInt8(kind, 0);
  header.writeUInt16BE(payload.length, 1);
  return Buffer.concat([header, payload]);
}

/**
 * Asterisk / FreePBX adapter using:
 * 1) Asterisk `chan_audiosocket` TCP binary PCM streaming (`0x01` UUID, `0x10` PCM16, `0x03` DTMF, `0x00` hangup)
 * 2) Optional Asterisk ARI HTTP REST API for call redirect/transfer, hangup, DTMF, and health probing.
 */
export class AsteriskTransportAdapter implements VoiceTransportAdapter {
  public readonly id = "asterisk" as const;
  private server: net.Server | null = null;
  private listening = false;
  private listenError: string | null = null;
  private readonly sessions = new Map<string, AsteriskAudioSocketSession>();
  private readonly audioHandlers = new Set<(frame: TransportAudioInFrame) => void>();
  private readonly sessionHandlers = new Set<(evt: TransportSessionEvent) => void>();

  constructor(private config: VoiceTransportRuntimeConfig) {}

  updateConfig(config: VoiceTransportRuntimeConfig): void {
    this.config = config;
  }

  onAudioIn(handler: (frame: TransportAudioInFrame) => void): () => void {
    this.audioHandlers.add(handler);
    return () => this.audioHandlers.delete(handler);
  }

  onSessionEvent(handler: (evt: TransportSessionEvent) => void): () => void {
    this.sessionHandlers.add(handler);
    return () => this.sessionHandlers.delete(handler);
  }

  getListeningPort(): number {
    const addr = this.server?.address();
    if (addr && typeof addr === "object") return addr.port;
    return this.config.asteriskAudiosocketPort ?? 9092;
  }

  async connect(_params?: TransportConnectParams): Promise<void> {
    if (this.server) return;
    const targetPort = this.config.asteriskAudiosocketPort ?? 9092;
    this.listenError = null;

    await new Promise<void>((resolve) => {
      const srv = net.createServer((socket) => this.handleAudioSocketConnection(socket));
      srv.once("error", (err) => {
        this.listening = false;
        this.listenError = err.message;
        resolve();
      });
      srv.listen(targetPort, "0.0.0.0", () => {
        this.listening = true;
        this.server = srv;
        resolve();
      });
    });
  }

  private handleAudioSocketConnection(socket: net.Socket): void {
    const sess: AsteriskAudioSocketSession = {
      callId: `ast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      socket,
      buffer: Buffer.alloc(0),
    };
    let announced = false;

    const announceStart = () => {
      if (announced) return;
      announced = true;
      this.sessions.set(sess.callId, sess);
      for (const h of this.sessionHandlers) {
        h({
          callId: sess.callId,
          sessionId: sess.callId,
          type: "call_started",
          codec: "pcm16",
          sampleRate: TELEPHONY_PCM_8K_RATE,
          timestamp: Date.now(),
        });
      }
    };

    const cleanup = () => {
      if (this.sessions.delete(sess.callId)) {
        for (const h of this.sessionHandlers) {
          h({
            callId: sess.callId,
            sessionId: sess.callId,
            type: "call_ended",
            timestamp: Date.now(),
          });
        }
      }
    };

    socket.on("data", (chunk) => {
      sess.buffer = Buffer.concat([sess.buffer, chunk]);
      while (sess.buffer.length >= 3) {
        const kind = sess.buffer.readUInt8(0);
        const len = sess.buffer.readUInt16BE(1);
        if (sess.buffer.length < 3 + len) break;

        const payload = sess.buffer.subarray(3, 3 + len);
        sess.buffer = sess.buffer.subarray(3 + len);

        if (kind === AUDIOSOCKET_KIND_UUID) {
          sess.callId = formatUuid16(payload);
          announceStart();
        } else if (kind === AUDIOSOCKET_KIND_AUDIO && payload.length > 0) {
          if (!announced) announceStart();
          const samples16k = decodeTelephonyAudioTo16k(
            payload,
            "pcm16",
            TELEPHONY_PCM_8K_RATE
          );
          if (samples16k.length > 0) {
            for (const h of this.audioHandlers) {
              h({
                callId: sess.callId,
                sessionId: sess.callId,
                samples16k,
                sourceSampleRate: TELEPHONY_PCM_8K_RATE,
                codec: "pcm16",
                timestamp: Date.now(),
              });
            }
          }
        } else if (kind === AUDIOSOCKET_KIND_DTMF && payload.length > 0) {
          const digit = payload.toString("ascii", 0, 1);
          for (const h of this.sessionHandlers) {
            h({
              callId: sess.callId,
              sessionId: sess.callId,
              type: "dtmf",
              digits: digit,
              timestamp: Date.now(),
            });
          }
        } else if (kind === AUDIOSOCKET_KIND_HANGUP) {
          socket.end();
          cleanup();
          return;
        }
      }
    });

    socket.on("close", cleanup);
    socket.on("error", cleanup);
  }

  async sendAudioOut(frame: TransportAudioOutFrame): Promise<void> {
    const sess = this.sessions.get(frame.callId);
    if (!sess || sess.socket.destroyed) return;
    const encoded = encodeTtsAudioForTelephony(
      frame.samples,
      frame.sampleRate,
      "pcm16",
      TELEPHONY_PCM_8K_RATE
    );
    for (let i = 0; i < encoded.payload.length; i += ASTERISK_CHUNK_BYTES) {
      const slice = Buffer.from(encoded.payload.subarray(i, i + ASTERISK_CHUNK_BYTES));
      sess.socket.write(encodeAudioSocketFrame(AUDIOSOCKET_KIND_AUDIO, slice));
    }
  }

  async interrupt(callId: string, _reason: "barge_in" | "reset"): Promise<void> {
    void callId;
  }

  private buildAriHeaders(): Record<string, string> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (this.config.asteriskAriUsername) {
      const creds = `${this.config.asteriskAriUsername}:${this.config.asteriskAriPassword ?? ""}`;
      headers.Authorization = `Basic ${Buffer.from(creds).toString("base64")}`;
    }
    return headers;
  }

  async transferCall(params: {
    callId?: string;
    extension: string;
    reason?: string;
  }): Promise<CallControlResult> {
    const targetCall = params.callId ?? Array.from(this.sessions.keys())[0];
    const ariBase = this.config.asteriskAriUrl?.trim().replace(/\/$/, "");
    if (!targetCall) {
      return {
        ok: false,
        action: "transfer",
        extension: params.extension,
        detail: "No active Asterisk AudioSocket call to transfer.",
      };
    }
    if (!ariBase) {
      return {
        ok: false,
        action: "transfer",
        callId: targetCall,
        extension: params.extension,
        detail: "Configure Asterisk ARI URL (e.g. http://127.0.0.1:8088/ari) to trigger channel redirect.",
      };
    }
    try {
      const res = await fetch(
        `${ariBase}/channels/${encodeURIComponent(targetCall)}/redirect?endpoint=${encodeURIComponent(`PJSIP/${params.extension}`)}`,
        { method: "POST", headers: this.buildAriHeaders() }
      );
      return {
        ok: res.ok,
        action: "transfer",
        callId: targetCall,
        extension: params.extension,
        detail: res.ok
          ? `Asterisk ARI redirected call ${targetCall} to PJSIP/${params.extension}`
          : `Asterisk ARI HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        ok: false,
        action: "transfer",
        callId: targetCall,
        extension: params.extension,
        detail: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async hangup(callId?: string): Promise<CallControlResult> {
    const targetCall = callId ?? Array.from(this.sessions.keys())[0];
    if (!targetCall) {
      return { ok: false, action: "hangup", detail: "No active Asterisk call." };
    }
    const sess = this.sessions.get(targetCall);
    if (sess && !sess.socket.destroyed) {
      sess.socket.write(encodeAudioSocketFrame(AUDIOSOCKET_KIND_HANGUP, Buffer.alloc(0)));
      sess.socket.end();
      this.sessions.delete(targetCall);
    }
    const ariBase = this.config.asteriskAriUrl?.trim().replace(/\/$/, "");
    if (ariBase) {
      await fetch(`${ariBase}/channels/${encodeURIComponent(targetCall)}`, {
        method: "DELETE",
        headers: this.buildAriHeaders(),
      }).catch(() => undefined);
    }
    return {
      ok: true,
      action: "hangup",
      callId: targetCall,
      detail: `Ended Asterisk call ${targetCall}`,
    };
  }

  async sendDtmf(params: { callId?: string; digits: string }): Promise<CallControlResult> {
    const targetCall = params.callId ?? Array.from(this.sessions.keys())[0];
    const ariBase = this.config.asteriskAriUrl?.trim().replace(/\/$/, "");
    if (targetCall && ariBase) {
      const res = await fetch(
        `${ariBase}/channels/${encodeURIComponent(targetCall)}/dtmf?dtmf=${encodeURIComponent(params.digits)}`,
        { method: "POST", headers: this.buildAriHeaders() }
      ).catch(() => null);
      if (res?.ok) {
        return {
          ok: true,
          action: "dtmf",
          callId: targetCall,
          digits: params.digits,
          detail: `Sent DTMF '${params.digits}' via Asterisk ARI`,
        };
      }
    }
    return {
      ok: false,
      action: "dtmf",
      callId: targetCall,
      digits: params.digits,
      detail: "Asterisk ARI required for outbound DTMF injection.",
    };
  }

  async healthCheck(): Promise<VoiceTransportHealth> {
    const start = performance.now();
    const ariBase = this.config.asteriskAriUrl?.trim().replace(/\/$/, "");
    let ariOk = false;
    let ariDetail = "ARI URL optional (AudioSocket listening)";

    if (ariBase) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 1400);
        const res = await fetch(`${ariBase}/asterisk/info`, {
          headers: this.buildAriHeaders(),
          signal: controller.signal,
        });
        clearTimeout(timer);
        ariOk = res.ok;
        ariDetail = res.ok ? `Asterisk ARI OK (${res.status})` : `Asterisk ARI HTTP ${res.status}`;
      } catch (err) {
        ariDetail = err instanceof Error ? err.message : "Asterisk ARI unreachable";
      }
    }

    const connected = ariBase ? this.listening && ariOk : this.listening;
    return {
      transport: "asterisk",
      connected,
      livekit: {
        ok: this.listening,
        detail: this.listening
          ? `AudioSocket TCP :${this.getListeningPort()} ready`
          : `AudioSocket error: ${this.listenError ?? "not listening"}`,
      },
      sipBridge: {
        ok: ariBase ? ariOk : this.listening,
        detail: ariDetail,
      },
      pbxRegistered: {
        ok: connected && Boolean(this.config.pbxSipDomain || ariOk),
        detail: this.config.pbxSipDomain
          ? `Asterisk PBX ${this.config.pbxSipDomain}`
          : ariDetail,
      },
      endpointUrl: `tcp://127.0.0.1:${this.getListeningPort()}`,
      latencyMs: Math.round(performance.now() - start),
      activeCalls: this.sessions.size,
    };
  }

  async disconnect(): Promise<void> {
    for (const sess of this.sessions.values()) {
      sess.socket.destroy();
    }
    this.sessions.clear();
    if (this.server) {
      await new Promise<void>((resolve) => {
        this.server!.close(() => resolve());
      });
      this.server = null;
    }
    this.listening = false;
  }
}
