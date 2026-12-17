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
  TELEPHONY_PCM_8K_RATE,
  VAD_ASR_SAMPLE_RATE,
} from "./audio-codec.js";
import { probeTcpEndpoint } from "./pipecat-adapter.js";
import type {
  TransportAudioInFrame,
  TransportAudioOutFrame,
  TransportConnectParams,
  TransportSessionEvent,
  VoiceTransportAdapter,
} from "./types.js";

export type TelephonyEngineFlavor = "jambonz" | "freeswitch";

interface TelephonyWsSession {
  callId: string;
  ws: WebSocket;
  flavor: TelephonyEngineFlavor;
  codec: TelephonyCodec;
  sampleRate: number;
  callerId?: string;
}

/**
 * Open-source Jambonz WebSocket (`listen` verb) & FreeSWITCH `mod_audio_stream` adapter.
 * Supports 8 kHz PCMU/PCMA and 16 kHz L16 PCM streams with call transfer, hangup, and DTMF.
 */
export class JambonzTransportAdapter implements VoiceTransportAdapter {
  public readonly id = "jambonz" as const;
  private readonly sessions = new Map<string, TelephonyWsSession>();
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
    if (this.sessions.has(params.callId)) return;

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(this.config.jambonzWsUrl);
      ws.binaryType = "arraybuffer";
      ws.once("open", () => {
        this.attachWebSocket(ws, { callId: params.callId!, flavor: "jambonz" });
        resolve();
      });
      ws.once("error", (err) => reject(err));
    });
  }

  attachWebSocket(
    ws: WebSocket,
    opts?: {
      callId?: string;
      flavor?: TelephonyEngineFlavor;
      codec?: TelephonyCodec;
      sampleRate?: number;
      callerId?: string;
    }
  ): void {
    const callId = opts?.callId || `sip-${Date.now()}`;
    const defaultCodec: TelephonyCodec = opts?.codec ?? "pcm16";
    const defaultRate =
      opts?.sampleRate ??
      (defaultCodec === "pcmu" || defaultCodec === "pcma"
        ? TELEPHONY_PCM_8K_RATE
        : VAD_ASR_SAMPLE_RATE);

    const sess: TelephonyWsSession = {
      callId,
      ws,
      flavor: opts?.flavor ?? "jambonz",
      codec: defaultCodec,
      sampleRate: defaultRate,
      callerId: opts?.callerId,
    };
    this.sessions.set(callId, sess);

    for (const h of this.sessionHandlers) {
      h({
        callId,
        sessionId: callId,
        type: "call_started",
        callerId: sess.callerId,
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
              callerId: sess.callerId,
              timestamp: Date.now(),
            });
          }
        }
        return;
      }

      try {
        const msg = JSON.parse(String(data)) as {
          type?: string;
          sampleRate?: number;
          codec?: string;
          call_sid?: string;
          from?: string;
          dtmf?: string;
          digit?: string;
          data?: { audio?: string; sampleRate?: number; codec?: string };
        };

        if (msg.sampleRate && msg.sampleRate > 0) sess.sampleRate = msg.sampleRate;
        if (msg.codec) {
          const c = msg.codec.toLowerCase();
          if (c === "pcmu" || c === "ulaw" || c === "mulaw") sess.codec = "pcmu";
          else if (c === "pcma" || c === "alaw") sess.codec = "pcma";
          else if (c === "opus") sess.codec = "opus";
          else sess.codec = "pcm16";
        }
        if (msg.from) sess.callerId = msg.from;

        if (msg.type === "dtmf" && (msg.dtmf || msg.digit)) {
          for (const h of this.sessionHandlers) {
            h({
              callId,
              sessionId: callId,
              type: "dtmf",
              digits: msg.dtmf ?? msg.digit,
              timestamp: Date.now(),
            });
          }
        } else if (msg.data?.audio) {
          const raw = Buffer.from(msg.data.audio, "base64");
          const samples16k = decodeTelephonyAudioTo16k(
            raw,
            sess.codec,
            msg.data.sampleRate ?? sess.sampleRate
          );
          for (const h of this.audioHandlers) {
            h({
              callId,
              sessionId: callId,
              samples16k,
              sourceSampleRate: msg.data.sampleRate ?? sess.sampleRate,
              codec: sess.codec,
              callerId: sess.callerId,
              timestamp: Date.now(),
            });
          }
        }
      } catch {
        // ignore non-JSON control text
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

  private resolveSession(callId?: string): TelephonyWsSession | undefined {
    if (callId && this.sessions.has(callId)) return this.sessions.get(callId);
    const first = this.sessions.values().next();
    return first.done ? undefined : first.value;
  }

  async sendAudioOut(frame: TransportAudioOutFrame): Promise<void> {
    const sess = this.resolveSession(frame.callId);
    if (!sess || sess.ws.readyState !== WebSocket.OPEN) return;

    const { payload, sampleRate } = encodeTtsAudioForTelephony(
      frame.samples,
      frame.sampleRate,
      sess.codec,
      sess.sampleRate
    );

    if (sess.flavor === "jambonz") {
      sess.ws.send(
        JSON.stringify({
          type: "playAudio",
          data: {
            audioContent: Buffer.from(payload).toString("base64"),
            audioContentType: "raw",
            sampleRate,
          },
        })
      );
      return;
    }

    // FreeSWITCH mod_audio_stream binary PCM / G.711 return path
    sess.ws.send(payload, { binary: true });
  }

  async interrupt(callId?: string): Promise<void> {
    const sess = this.resolveSession(callId);
    if (!sess || sess.ws.readyState !== WebSocket.OPEN) return;
    sess.ws.send(
      JSON.stringify(
        sess.flavor === "jambonz"
          ? { type: "killAudio" }
          : { command: "break", callId: sess.callId }
      )
    );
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
        detail: "No active Jambonz/FreeSWITCH call stream connected.",
      };
    }

    const ext = params.extension.trim() || this.config.pbxFallbackExtension || "100";
    const sipTarget = this.config.pbxSipDomain
      ? `sip:${ext}@${this.config.pbxSipDomain}`
      : ext;

    sess.ws.send(
      JSON.stringify(
        sess.flavor === "jambonz"
          ? {
              type: "command",
              command: "redirect",
              data: [
                {
                  verb: "dial",
                  target: [{ type: "sip", sipUri: sipTarget }],
                },
              ],
            }
          : {
              command: "uuid_transfer",
              callId: sess.callId,
              destination: ext,
              reason: params.reason,
            }
      )
    );

    return {
      ok: true,
      action: "transfer",
      callId: sess.callId,
      extension: ext,
      detail: `Issued ${sess.flavor} transfer to ${sipTarget}`,
    };
  }

  async hangup(callId?: string): Promise<CallControlResult> {
    const sess = this.resolveSession(callId);
    if (!sess) {
      return {
        ok: false,
        action: "hangup",
        callId,
        detail: "No active Jambonz/FreeSWITCH call.",
      };
    }
    if (sess.ws.readyState === WebSocket.OPEN) {
      sess.ws.send(
        JSON.stringify(
          sess.flavor === "jambonz"
            ? { type: "command", command: "redirect", data: [{ verb: "hangup" }] }
            : { command: "uuid_kill", callId: sess.callId }
        )
      );
      sess.ws.close();
    }
    this.sessions.delete(sess.callId);
    return {
      ok: true,
      action: "hangup",
      callId: sess.callId,
      detail: `Hung up ${sess.flavor} call ${sess.callId}`,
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
        detail: "No active Jambonz/FreeSWITCH call stream connected.",
      };
    }

    sess.ws.send(
      JSON.stringify(
        sess.flavor === "jambonz"
          ? { type: "command", command: "dtmf", data: { dtmf: params.digits } }
          : { command: "uuid_send_dtmf", callId: sess.callId, digits: params.digits }
      )
    );

    return {
      ok: true,
      action: "dtmf",
      callId: sess.callId,
      digits: params.digits,
      detail: `Sent DTMF ${params.digits} via ${sess.flavor}`,
    };
  }

  async healthCheck(): Promise<VoiceTransportHealth> {
    const probe = await probeTcpEndpoint(this.config.jambonzWsUrl, 3001);
    return {
      transport: "jambonz",
      connected: this.connected && (probe.ok || this.sessions.size > 0),
      livekit: { ok: false, detail: "Inactive (Jambonz/FreeSWITCH selected)" },
      sipBridge: {
        ok: probe.ok || this.sessions.size > 0,
        detail: probe.ok
          ? `Jambonz/FreeSWITCH WS reachable (${probe.detail})`
          : `Listening on /ws/jambonz & /ws/freeswitch; outbound ${probe.detail}`,
      },
      pbxRegistered: {
        ok: Boolean(this.config.pbxSipDomain) && (probe.ok || this.sessions.size > 0),
        detail: this.config.pbxSipDomain
          ? `PBX SIP Domain: ${this.config.pbxSipDomain}`
          : "PBX SIP Domain not configured",
      },
      endpointUrl: this.config.jambonzWsUrl,
      latencyMs: probe.latencyMs,
      activeCalls: this.sessions.size,
    };
  }
}
