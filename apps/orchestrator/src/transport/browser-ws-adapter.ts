import type {
  CallControlResult,
  VoiceTransportHealth,
  VoiceTransportRuntimeConfig,
} from "@voice-rag/shared";
import type {
  TransportAudioInFrame,
  TransportAudioOutFrame,
  TransportConnectParams,
  TransportSessionEvent,
  VoiceTransportAdapter,
} from "./types.js";

/**
 * Fallback/local Web Studio transport adapter preserving direct Fastify WebSocket `/ws`.
 */
export class BrowserWsTransportAdapter implements VoiceTransportAdapter {
  public readonly id = "browser_ws" as const;
  private connected = true;
  private activeBrowserSessions = 0;
  private readonly audioHandlers = new Set<(frame: TransportAudioInFrame) => void>();
  private readonly sessionHandlers = new Set<(evt: TransportSessionEvent) => void>();

  constructor(private config: VoiceTransportRuntimeConfig) {}

  updateConfig(config: VoiceTransportRuntimeConfig): void {
    this.config = config;
  }

  registerBrowserSession(delta: 1 | -1): void {
    this.activeBrowserSessions = Math.max(0, this.activeBrowserSessions + delta);
  }

  async connect(_params?: TransportConnectParams): Promise<void> {
    this.connected = true;
  }

  async disconnect(): Promise<void> {
    this.connected = false;
  }

  onAudioIn(handler: (frame: TransportAudioInFrame) => void): () => void {
    this.audioHandlers.add(handler);
    return () => {
      this.audioHandlers.delete(handler);
    };
  }

  onSessionEvent(handler: (evt: TransportSessionEvent) => void): () => void {
    this.sessionHandlers.add(handler);
    return () => {
      this.sessionHandlers.delete(handler);
    };
  }

  emitBrowserAudio(frame: TransportAudioInFrame): void {
    for (const handler of this.audioHandlers) {
      handler(frame);
    }
  }

  async sendAudioOut(_frame: TransportAudioOutFrame): Promise<void> {
    // Handled directly by VoiceSessionOrchestrator binary WebSocket frames in browser Studio mode
  }

  async interrupt(_callId?: string, _reason: "barge_in" | "reset" = "barge_in"): Promise<void> {
    // Handled directly by VoiceSessionOrchestrator `interrupt_playback` event
  }

  async transferCall(params: {
    callId?: string;
    extension: string;
    reason?: string;
  }): Promise<CallControlResult> {
    return {
      ok: false,
      action: "transfer",
      callId: params.callId,
      extension: params.extension,
      detail:
        "Browser WebSocket mode does not have a SIP trunk; switch VOICE_TRANSPORT to livekit or jambonz to transfer calls.",
    };
  }

  async hangup(callId?: string): Promise<CallControlResult> {
    return {
      ok: true,
      action: "hangup",
      callId,
      detail: "Browser WebSocket session ended locally.",
    };
  }

  async sendDtmf(params: {
    callId?: string;
    digits: string;
  }): Promise<CallControlResult> {
    return {
      ok: false,
      action: "dtmf",
      callId: params.callId,
      digits: params.digits,
      detail: "DTMF requires a SIP-enabled transport (LiveKit SIP, Pipecat, or Jambonz).",
    };
  }

  async healthCheck(): Promise<VoiceTransportHealth> {
    return {
      transport: "browser_ws",
      connected: this.connected,
      livekit: {
        ok: false,
        detail: "Not active (Browser WS fallback selected)",
      },
      sipBridge: {
        ok: false,
        detail: "SIP bridge inactive in Browser WS mode",
      },
      pbxRegistered: {
        ok: false,
        detail: "PBX inactive in Browser WS mode",
      },
      endpointUrl: this.config.livekitUrl,
      latencyMs: 0,
      activeCalls: this.activeBrowserSessions,
    };
  }
}
