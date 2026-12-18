import net from "node:net";
import type WebSocket from "ws";
import type {
  CallControlResult,
  TelephonyCodec,
  VoiceTransportHealth,
  VoiceTransportRuntimeConfig,
} from "@voice-rag/shared";
import { JambonzTransportAdapter } from "./jambonz-adapter.js";
import { probeTcpEndpoint } from "./pipecat-adapter.js";
import type {
  TransportAudioInFrame,
  TransportAudioOutFrame,
  TransportConnectParams,
  TransportSessionEvent,
  VoiceTransportAdapter,
} from "./types.js";

/**
 * Dedicated FreeSWITCH adapter using:
 * 1) `mod_audio_stream` WebSocket endpoint (`/ws/freeswitch`) for 8kHz/16kHz PCM/PCMU/PCMA audio
 * 2) FreeSWITCH Event Socket Library (ESL TCP :8021) for uuid_transfer, uuid_kill, uuid_send_dtmf, and health check.
 */
export class FreeSwitchTransportAdapter implements VoiceTransportAdapter {
  public readonly id = "freeswitch" as const;
  private readonly wsBridge: JambonzTransportAdapter;

  constructor(private config: VoiceTransportRuntimeConfig) {
    this.wsBridge = new JambonzTransportAdapter(config);
  }

  updateConfig(config: VoiceTransportRuntimeConfig): void {
    this.config = config;
    this.wsBridge.updateConfig(config);
  }

  onAudioIn(handler: (frame: TransportAudioInFrame) => void): () => void {
    return this.wsBridge.onAudioIn(handler);
  }

  onSessionEvent(handler: (evt: TransportSessionEvent) => void): () => void {
    return this.wsBridge.onSessionEvent(handler);
  }

  attachWebSocket(
    ws: WebSocket,
    opts?: {
      callId?: string;
      codec?: TelephonyCodec;
      sampleRate?: number;
      callerId?: string;
    }
  ): void {
    this.wsBridge.attachWebSocket(ws, {
      ...opts,
      flavor: "freeswitch",
      codec: opts?.codec ?? "pcmu",
      sampleRate: opts?.sampleRate ?? 8000,
    });
  }

  async connect(params?: TransportConnectParams): Promise<void> {
    await this.wsBridge.connect(params);
  }

  async sendAudioOut(frame: TransportAudioOutFrame): Promise<void> {
    await this.wsBridge.sendAudioOut(frame);
  }

  async interrupt(callId: string, _reason: "barge_in" | "reset"): Promise<void> {
    await this.wsBridge.interrupt(callId);
  }

  private async runEslCommand(command: string): Promise<{ ok: boolean; reply: string }> {
    const host = this.config.freeswitchEslHost?.trim() || "127.0.0.1";
    const port = this.config.freeswitchEslPort ?? 8021;
    const password = this.config.freeswitchEslPassword?.trim() || "ClueCon";

    return new Promise((resolve) => {
      const socket = net.createConnection({ host, port });
      let buffer = "";
      let authed = false;
      let done = false;

      const finish = (ok: boolean, reply: string) => {
        if (done) return;
        done = true;
        socket.destroy();
        resolve({ ok, reply });
      };

      socket.setTimeout(1500, () => finish(false, "FreeSWITCH ESL timeout"));
      socket.on("error", (err) => finish(false, err.message));
      socket.on("data", (chunk) => {
        buffer += chunk.toString("utf8");
        if (!authed && buffer.includes("auth/request")) {
          authed = true;
          buffer = "";
          socket.write(`auth ${password}\n\n`);
          return;
        }
        if (authed && buffer.includes("Reply-Text: +OK")) {
          if (buffer.includes(command.split(" ")[0]!)) {
            finish(true, buffer.trim());
            return;
          }
          buffer = "";
          socket.write(`${command}\n\n`);
          return;
        }
        if (authed && buffer.includes("Reply-Text: -ERR")) {
          finish(false, buffer.trim());
          return;
        }
        if (authed && buffer.includes("Content-Type: command/reply")) {
          finish(!buffer.includes("-ERR"), buffer.trim());
        }
      });
    });
  }

  async transferCall(params: {
    callId?: string;
    extension: string;
    reason?: string;
  }): Promise<CallControlResult> {
    if (params.callId) {
      const eslRes = await this.runEslCommand(
        `bgapi uuid_transfer ${params.callId} ${params.extension} XML default`
      );
      if (eslRes.ok) {
        return {
          ok: true,
          action: "transfer",
          callId: params.callId,
          extension: params.extension,
          detail: `FreeSWITCH ESL transferred ${params.callId} to ${params.extension}`,
        };
      }
    }
    return this.wsBridge.transferCall(params);
  }

  async hangup(callId?: string): Promise<CallControlResult> {
    if (callId) {
      await this.runEslCommand(`bgapi uuid_kill ${callId}`);
    }
    return this.wsBridge.hangup(callId);
  }

  async sendDtmf(params: { callId?: string; digits: string }): Promise<CallControlResult> {
    if (params.callId) {
      const eslRes = await this.runEslCommand(
        `bgapi uuid_send_dtmf ${params.callId} ${params.digits}`
      );
      if (eslRes.ok) {
        return {
          ok: true,
          action: "dtmf",
          callId: params.callId,
          digits: params.digits,
          detail: `FreeSWITCH ESL sent DTMF '${params.digits}'`,
        };
      }
    }
    return this.wsBridge.sendDtmf(params);
  }

  async healthCheck(): Promise<VoiceTransportHealth> {
    const start = performance.now();
    const eslHost = this.config.freeswitchEslHost?.trim() || "127.0.0.1";
    const eslPort = this.config.freeswitchEslPort ?? 8021;
    const eslProbe = await probeTcpEndpoint(eslHost, eslPort, 1200);
    const wsHealth = await this.wsBridge.healthCheck();

    return {
      transport: "freeswitch",
      connected: eslProbe.ok || (wsHealth.activeCalls ?? 0) > 0,
      livekit: { ok: false, detail: "Bypassed (FreeSWITCH mode active)" },
      sipBridge: {
        ok: eslProbe.ok,
        detail: eslProbe.ok
          ? `FreeSWITCH ESL reachable at ${eslHost}:${eslPort}`
          : `Waiting for FreeSWITCH ESL at ${eslHost}:${eslPort} or mod_audio_stream on /ws/freeswitch`,
      },
      pbxRegistered: {
        ok: eslProbe.ok,
        detail: eslProbe.ok
          ? `FreeSWITCH ready (${this.config.pbxSipDomain || eslHost})`
          : "FreeSWITCH ESL offline",
      },
      endpointUrl: `/ws/freeswitch (ESL ${eslHost}:${eslPort})`,
      latencyMs: Math.round(performance.now() - start),
      activeCalls: wsHealth.activeCalls ?? 0,
    };
  }

  async disconnect(): Promise<void> {
    await this.wsBridge.disconnect();
  }
}
