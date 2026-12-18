import type {
  CallControlResult,
  VoiceTransportHealth,
  VoiceTransportRuntimeConfig,
} from "@voice-rag/shared";
import { LiveKitTransportAdapter } from "./livekit-adapter.js";
import type {
  TransportAudioInFrame,
  TransportAudioOutFrame,
  TransportConnectParams,
  TransportSessionEvent,
  VoiceTransportAdapter,
} from "./types.js";

/**
 * OpenSIPS SIP Proxy / SBC / Registrar integration adapter.
 * OpenSIPS acts as the carrier-grade SIP signaling front-end forwarding RTP media rooms
 * via LiveKit SIP (`livekit-sip`), while exposing `mi_http` JSON-RPC monitoring and
 * `dlg_end_dlg` / `refer` call control.
 */
export class OpenSipsTransportAdapter implements VoiceTransportAdapter {
  public readonly id = "opensips" as const;
  private readonly mediaBridge: LiveKitTransportAdapter;

  constructor(private config: VoiceTransportRuntimeConfig) {
    this.mediaBridge = new LiveKitTransportAdapter(config);
  }

  updateConfig(config: VoiceTransportRuntimeConfig): void {
    this.config = config;
    this.mediaBridge.updateConfig(config);
  }

  onAudioIn(handler: (frame: TransportAudioInFrame) => void): () => void {
    return this.mediaBridge.onAudioIn(handler);
  }

  onSessionEvent(handler: (evt: TransportSessionEvent) => void): () => void {
    return this.mediaBridge.onSessionEvent(handler);
  }

  async connect(params?: TransportConnectParams): Promise<void> {
    await this.mediaBridge.connect(params);
  }

  async sendAudioOut(frame: TransportAudioOutFrame): Promise<void> {
    await this.mediaBridge.sendAudioOut(frame);
  }

  async interrupt(callId: string, reason: "barge_in" | "reset"): Promise<void> {
    await this.mediaBridge.interrupt(callId, reason);
  }

  private async callMiHttp(
    method: string,
    params: Record<string, unknown> = {}
  ): Promise<{ ok: boolean; result?: unknown; detail: string }> {
    const miUrl = this.config.opensipsMiUrl?.trim() || "http://127.0.0.1:8888/mi";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1400);
    try {
      const res = await fetch(miUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      if (!res.ok) {
        return { ok: false, detail: `OpenSIPS MI HTTP ${res.status}` };
      }
      const json = (await res.json()) as { result?: unknown; error?: { message?: string } };
      if (json.error) {
        return { ok: false, detail: json.error.message ?? "OpenSIPS MI error" };
      }
      return { ok: true, result: json.result, detail: `OpenSIPS ${method} OK` };
    } catch (err) {
      return {
        ok: false,
        detail: err instanceof Error ? err.message : "OpenSIPS MI unreachable",
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async transferCall(params: {
    callId?: string;
    extension: string;
    reason?: string;
  }): Promise<CallControlResult> {
    return this.mediaBridge.transferCall(params);
  }

  async hangup(callId?: string): Promise<CallControlResult> {
    if (callId) {
      await this.callMiHttp("dlg_end_dlg", { callid: callId });
    }
    return this.mediaBridge.hangup(callId);
  }

  async sendDtmf(params: { callId?: string; digits: string }): Promise<CallControlResult> {
    return this.mediaBridge.sendDtmf(params);
  }

  async healthCheck(): Promise<VoiceTransportHealth> {
    const start = performance.now();
    const [miCheck, mediaHealth] = await Promise.all([
      this.callMiHttp("version"),
      this.mediaBridge.healthCheck(),
    ]);
    return {
      transport: "opensips",
      connected: miCheck.ok && mediaHealth.connected,
      livekit: mediaHealth.livekit,
      sipBridge: {
        ok: miCheck.ok,
        detail: miCheck.ok
          ? `OpenSIPS MI online (${this.config.opensipsMiUrl ?? "http://127.0.0.1:8888/mi"})`
          : `OpenSIPS offline: ${miCheck.detail}`,
      },
      pbxRegistered: {
        ok: miCheck.ok && mediaHealth.sipBridge.ok,
        detail: miCheck.ok
          ? "OpenSIPS proxy connected to SIP bridge"
          : mediaHealth.pbxRegistered.detail,
      },
      endpointUrl: this.config.opensipsMiUrl?.trim() || "http://127.0.0.1:8888/mi",
      latencyMs: Math.round(performance.now() - start),
      activeCalls: mediaHealth.activeCalls,
    };
  }

  async disconnect(): Promise<void> {
    await this.mediaBridge.disconnect();
  }
}
