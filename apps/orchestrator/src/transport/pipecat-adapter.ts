import net from "node:net";
import WebSocket from "ws";
import type {
  CallControlResult,
  TelephonyCodec,
  VoiceTransportHealth,
  VoiceTransportRuntimeConfig,
} from "@voice-rag/shared";
import {
  decodeTelephonyAudioTo16k,
  encodeTtsAudioForTelephony,
  VAD_ASR_SAMPLE_RATE,
} from "./audio-codec.js";
import type {
  TransportAudioInFrame,
  TransportAudioOutFrame,
  TransportConnectParams,
  TransportSessionEvent,
  VoiceTransportAdapter,
} from "./types.js";

interface PipecatSession {
  callId: string;
  ws: WebSocket;
  codec: TelephonyCodec;
  sampleRate: number;
}

export async function probeTcpEndpoint(
  rawUrl: string,
  defaultPort: number,
  timeoutMs = 1200
): Promise<{ ok: boolean; latencyMs: number; detail: string }> {
  const start = performance.now();
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname || "127.0.0.1";
    const port = Number(parsed.port) || defaultPort;
    return await new Promise((resolve) => {
      const sock = net.createConnection({ host, port });
      sock.setTimeout(timeoutMs);
      sock.on("connect", () => {
        sock.destroy();
        resolve({
          ok: true,
          latencyMs: Math.round(performance.now() - start),
          detail: `Connected to ${host}:${port}`,
        });
      });
      sock.on("timeout", () => {
        sock.destroy();
        resolve({
          ok: false,
          latencyMs: Math.round(performance.now() - start),
          detail: `Timed out connecting to ${host}:${port}`,
        });
      });
      sock.on("error", (err) => {
        sock.destroy();
        resolve({
          ok: false,
          latencyMs: Math.round(performance.now() - start),
          detail: err.message,
        });
      });
    });
  } catch (err) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - start),
      detail: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Open-source Pipecat voice pipeline adapter (WebRTC/WebSocket bridge via PIPECAT_URL or /ws/pipecat).
 */
export class PipecatTransportAdapter implements VoiceTransportAdapter {
  public readonly id = "pipecat" as const;
  private readonly sessions = new Map<string, PipecatSession>();
  private readonly audioHandlers = new Set<(frame: TransportAudioInFrame) => void>();
  private readonly sessionHandlers = new Set<(evt: TransportSessionEvent) => void>();
  private connected = false;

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

  async connect(params?: TransportConnectParams): Promise<void> {
    this.connected = true;
    if (!params?.callId) return;

    const callId = params.callId;
    if (this.sessions.has(callId)) return;

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(this.config.pipecatUrl);
      ws.binaryType = "arraybuffer";

      ws.once("open", () => {
        this.attachWebSocket(ws, callId);
        resolve();
      });
      ws.once("error", (err) => {
        reject(err);
      });
    });
  }

  attachWebSocket(ws: WebSocket, callId = `pipecat-${Date.now()}`): void {
    const sess: PipecatSession = {
      callId,
      ws,
      codec: "pcm16",
      sampleRate: VAD_ASR_SAMPLE_RATE,
    };
    this.sessions.set(callId, sess);
    for (const h of this.sessionHandlers) {
      h({
        callId,
        sessionId: callId,
        type: "call_started",
        codec: sess.codec,
        sampleRate: sess.sampleRate,
        timestamp: Date.now(),
      });
    }

    ws.on("message", (data, isBinary) => {
      if (isBinary) {
        const raw = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
        const samples16k = decodeTelephonyAudioTo16k(raw, sess.codec, sess.sampleRate);
        if (samples16k.length > 0) {
          for (const h of this.audioHandlers) {
            h({
              callId,
              sessionId: callId,
              samples16k,
              sourceSampleRate: sess.sampleRate,
              codec: sess.codec,
              timestamp: Date.now(),
            });
          }
        }
        return;
      }

      try {
        const msg = JSON.parse(String(data)) as {
          type?: string;
          codec?: TelephonyCodec;
          sampleRate?: number;
          audio?: string;
          digits?: string;
        };
        if (msg.codec) sess.codec = msg.codec;
        if (msg.sampleRate) sess.sampleRate = msg.sampleRate;

        if (msg.type === "audio" && msg.audio) {
          const bytes = Buffer.from(msg.audio, "base64");
          const samples16k = decodeTelephonyAudioTo16k(bytes, sess.codec, sess.sampleRate);
          for (const h of this.audioHandlers) {
            h({
              callId,
              sessionId: callId,
              samples16k,
              sourceSampleRate: sess.sampleRate,
              codec: sess.codec,
              timestamp: Date.now(),
            });
          }
        } else if (msg.type === "interrupt" || msg.type === "barge_in") {
          for (const h of this.sessionHandlers) {
            h({ callId, sessionId: callId, type: "barge_in", timestamp: Date.now() });
          }
        } else if (msg.type === "dtmf" && msg.digits) {
          for (const h of this.sessionHandlers) {
            h({
              callId,
              sessionId: callId,
              type: "dtmf",
              digits: msg.digits,
              timestamp: Date.now(),
            });
          }
        }
      } catch {
        // ignore malformed JSON frames
      }
    });

    ws.on("close", () => {
      this.sessions.delete(callId);
      for (const h of this.sessionHandlers) {
        h({ callId, sessionId: callId, type: "call_ended", timestamp: Date.now() });
      }
    });
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    for (const s of this.sessions.values()) {
      s.ws.close();
    }
    this.sessions.clear();
  }

  private resolveSession(callId?: string): PipecatSession | undefined {
    if (callId && this.sessions.has(callId)) return this.sessions.get(callId);
    const first = this.sessions.values().next();
    return first.done ? undefined : first.value;
  }

  async sendAudioOut(frame: TransportAudioOutFrame): Promise<void> {
    const sess = this.resolveSession(frame.callId);
    if (!sess || sess.ws.readyState !== WebSocket.OPEN) return;
    const { payload } = encodeTtsAudioForTelephony(
      frame.samples,
      frame.sampleRate,
      sess.codec,
      sess.sampleRate
    );
    sess.ws.send(payload, { binary: true });
  }

  async interrupt(callId?: string, reason: "barge_in" | "reset" = "barge_in"): Promise<void> {
    const sess = this.resolveSession(callId);
    if (!sess || sess.ws.readyState !== WebSocket.OPEN) return;
    sess.ws.send(JSON.stringify({ type: "interrupt", reason }));
  }

  async transferCall(params: {
    callId?: string;
    extension: string;
    reason?: string;
  }): Promise<CallControlResult> {
    const sess = this.resolveSession(params.callId);
    if (!sess || sess.ws.readyState !== WebSocket.OPEN) {
      return {
        ok: false,
        action: "transfer",
        callId: params.callId,
        extension: params.extension,
        detail: "No active Pipecat session connected.",
      };
    }
    sess.ws.send(
      JSON.stringify({
        type: "transfer",
        extension: params.extension,
        reason: params.reason,
      })
    );
    return {
      ok: true,
      action: "transfer",
      callId: sess.callId,
      extension: params.extension,
      detail: `Sent transfer command for extension ${params.extension} to Pipecat`,
    };
  }

  async hangup(callId?: string): Promise<CallControlResult> {
    const sess = this.resolveSession(callId);
    if (!sess) {
      return { ok: false, action: "hangup", callId, detail: "No active Pipecat session." };
    }
    if (sess.ws.readyState === WebSocket.OPEN) {
      sess.ws.send(JSON.stringify({ type: "hangup" }));
      sess.ws.close();
    }
    this.sessions.delete(sess.callId);
    return {
      ok: true,
      action: "hangup",
      callId: sess.callId,
      detail: `Closed Pipecat session ${sess.callId}`,
    };
  }

  async sendDtmf(params: { callId?: string; digits: string }): Promise<CallControlResult> {
    const sess = this.resolveSession(params.callId);
    if (!sess || sess.ws.readyState !== WebSocket.OPEN) {
      return {
        ok: false,
        action: "dtmf",
        callId: params.callId,
        digits: params.digits,
        detail: "No active Pipecat session connected.",
      };
    }
    sess.ws.send(JSON.stringify({ type: "dtmf", digits: params.digits }));
    return {
      ok: true,
      action: "dtmf",
      callId: sess.callId,
      digits: params.digits,
      detail: `Sent DTMF ${params.digits} to Pipecat`,
    };
  }

  async healthCheck(): Promise<VoiceTransportHealth> {
    const probe = await probeTcpEndpoint(this.config.pipecatUrl, 8765);
    return {
      transport: "pipecat",
      connected: this.connected && (probe.ok || this.sessions.size > 0),
      livekit: { ok: false, detail: "Inactive (Pipecat selected)" },
      sipBridge: {
        ok: probe.ok,
        detail: probe.ok ? `Pipecat pipeline reachable (${probe.detail})` : `Pipecat unreachable (${probe.detail})`,
      },
      pbxRegistered: {
        ok: Boolean(this.config.pbxSipDomain) && probe.ok,
        detail: this.config.pbxSipDomain
          ? `PBX fallback domain: ${this.config.pbxSipDomain}`
          : "Pipecat local audio pipeline mode",
      },
      endpointUrl: this.config.pipecatUrl,
      latencyMs: probe.latencyMs,
      activeCalls: this.sessions.size,
    };
  }
}
