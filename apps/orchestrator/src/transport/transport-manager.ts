import type WebSocket from "ws";
import type {
  CallControlResult,
  TelephonyCodec,
  VoiceTransportHealth,
  VoiceTransportId,
  VoiceTransportRuntimeConfig,
} from "@voice-rag/shared";
import type { OrchestratorConfig } from "../config.js";
import type { AsrEngine } from "../asr/asr-engine.js";
import type { LlmRefinementEngine } from "../llm/refinement-stream.js";
import type { OpenVikingMcpClient } from "../mcp/mcp-client.js";
import type { NllbTranslator } from "../nmt/nllb-translator.js";
import { VoiceSessionOrchestrator } from "../session/voice-session-orchestrator.js";
import type { LocalPersistenceStore } from "../storage/local-store.js";
import type { DualTtsEngine } from "../tts/tts-engine.js";
import { AsteriskTransportAdapter } from "./asterisk-adapter.js";
import { BrowserWsTransportAdapter } from "./browser-ws-adapter.js";
import { FreeSwitchTransportAdapter } from "./freeswitch-adapter.js";
import { JambonzTransportAdapter, type TelephonyEngineFlavor } from "./jambonz-adapter.js";
import { LiveKitTransportAdapter } from "./livekit-adapter.js";
import { OpenSipsTransportAdapter } from "./opensips-adapter.js";
import { PipecatTransportAdapter } from "./pipecat-adapter.js";
import type {
  TelephonySessionSink,
  TransportAudioInFrame,
  TransportSessionEvent,
  VoiceTransportAdapter,
} from "./types.js";

export interface TransportPipelineDeps {
  config: OrchestratorConfig;
  asr: AsrEngine;
  mcp: OpenVikingMcpClient;
  nmt: NllbTranslator;
  llm: LlmRefinementEngine;
  tts: DualTtsEngine;
  localStore: LocalPersistenceStore;
}

/**
 * Coordinates the active swappable VOICE_TRANSPORT adapter (LiveKit | Pipecat | Jambonz | Browser WS),
 * manages per-call VoiceSessionOrchestrator instances with voice-only telephony guardrails,
 * and exposes PBX call-control operations.
 */
export class VoiceTransportManager {
  private runtimeConfig: VoiceTransportRuntimeConfig;
  private activeAdapter!: VoiceTransportAdapter;
  private readonly browserAdapter: BrowserWsTransportAdapter;
  private readonly callSessions = new Map<string, VoiceSessionOrchestrator>();
  private unsubAudio: (() => void) | null = null;
  private unsubSession: (() => void) | null = null;

  constructor(
    initialConfig: VoiceTransportRuntimeConfig,
    private readonly deps: TransportPipelineDeps
  ) {
    this.runtimeConfig = initialConfig;
    this.browserAdapter = new BrowserWsTransportAdapter(initialConfig);
    this.activeAdapter = this.createAdapter(initialConfig);
  }

  private createAdapter(cfg: VoiceTransportRuntimeConfig): VoiceTransportAdapter {
    switch (cfg.transport) {
      case "livekit":
        return new LiveKitTransportAdapter(cfg);
      case "asterisk":
        return new AsteriskTransportAdapter(cfg);
      case "freeswitch":
        return new FreeSwitchTransportAdapter(cfg);
      case "opensips":
        return new OpenSipsTransportAdapter(cfg);
      case "pipecat":
        return new PipecatTransportAdapter(cfg);
      case "jambonz":
        return new JambonzTransportAdapter(cfg);
      case "browser_ws":
      default:
        this.browserAdapter.updateConfig(cfg);
        return this.browserAdapter;
    }
  }

  getActiveConfig(): VoiceTransportRuntimeConfig {
    return this.runtimeConfig;
  }

  getActiveAdapter(): VoiceTransportAdapter {
    return this.activeAdapter;
  }

  getBrowserAdapter(): BrowserWsTransportAdapter {
    return this.browserAdapter;
  }

  async start(): Promise<void> {
    this.bindAdapterEvents(this.activeAdapter);
    await this.activeAdapter.connect().catch((err) => {
      console.warn(
        `[Transport:${this.activeAdapter.id}] Background connect deferred:`,
        err instanceof Error ? err.message : String(err)
      );
    });
  }

  async stop(): Promise<void> {
    this.unbindAdapterEvents();
    for (const sess of this.callSessions.values()) {
      sess.dispose();
    }
    this.callSessions.clear();
    await this.activeAdapter.disconnect().catch(() => undefined);
  }

  async applyConfig(nextConfig: VoiceTransportRuntimeConfig): Promise<void> {
    const previousId = this.activeAdapter.id;
    this.runtimeConfig = nextConfig;
    this.browserAdapter.updateConfig(nextConfig);

    if (previousId === nextConfig.transport && this.activeAdapter.updateConfig) {
      this.activeAdapter.updateConfig(nextConfig);
      if (this.activeAdapter instanceof LiveKitTransportAdapter) {
        void this.activeAdapter.ensureSipTrunks().catch(() => undefined);
      }
      return;
    }

    await this.stop();
    this.activeAdapter = this.createAdapter(nextConfig);
    await this.start();
  }

  private unbindAdapterEvents(): void {
    this.unsubAudio?.();
    this.unsubAudio = null;
    this.unsubSession?.();
    this.unsubSession = null;
  }

  private bindAdapterEvents(adapter: VoiceTransportAdapter): void {
    this.unbindAdapterEvents();

    this.unsubAudio = adapter.onAudioIn((frame) => {
      this.handleInboundTelephonyAudio(frame);
    });

    if (adapter.onSessionEvent) {
      this.unsubSession = adapter.onSessionEvent((evt) => {
        this.handleTransportSessionEvent(evt);
      });
    }
  }

  private ensureTelephonyOrchestrator(callId: string, sessionId: string): VoiceSessionOrchestrator {
    let orch = this.callSessions.get(callId);
    if (orch) return orch;

    const adapter = this.activeAdapter;
    const sink: TelephonySessionSink = {
      isTelephony: true,
      callId,
      sessionId,
      onTtsAudio: async (samples, sampleRate) => {
        await adapter.sendAudioOut({
          callId,
          sessionId,
          samples,
          sampleRate,
          codec: this.runtimeConfig.codecPreference,
        });
      },
      onInterrupt: async (reason) => {
        await adapter.interrupt(callId, reason);
      },
      onCallAction: async (action) => {
        if (action.type === "transfer") {
          return this.transferCall({
            callId,
            extension: action.extension,
            reason: action.reason,
          });
        }
        if (action.type === "hangup") {
          return this.hangup(callId);
        }
        return this.sendDtmf({ callId, digits: action.digits });
      },
    };

    orch = new VoiceSessionOrchestrator(sink, {
      config: this.deps.config,
      asr: this.deps.asr,
      mcp: this.deps.mcp,
      nmt: this.deps.nmt,
      llm: this.deps.llm,
      tts: this.deps.tts,
      localStore: this.deps.localStore,
      voiceOnlyTelephony: true,
    });
    this.callSessions.set(callId, orch);
    return orch;
  }

  private handleInboundTelephonyAudio(frame: TransportAudioInFrame): void {
    if (this.activeAdapter.id === "browser_ws") return;
    const orch = this.ensureTelephonyOrchestrator(frame.callId, frame.sessionId);
    orch.pushTelephonyAudio(frame.samples16k);
  }

  private handleTransportSessionEvent(evt: TransportSessionEvent): void {
    if (evt.type === "call_started") {
      this.ensureTelephonyOrchestrator(evt.callId, evt.sessionId);
      return;
    }

    if (evt.type === "call_ended") {
      const orch = this.callSessions.get(evt.callId);
      if (orch) {
        orch.dispose();
        this.callSessions.delete(evt.callId);
      }
      return;
    }

    if (evt.type === "barge_in") {
      const orch = this.callSessions.get(evt.callId);
      orch?.flushTelephonyAudio();
      void this.activeAdapter.interrupt(evt.callId, "barge_in");
      return;
    }

    if (evt.type === "dtmf" && evt.digits === "0") {
      const fallbackExt = this.runtimeConfig.pbxFallbackExtension || "100";
      void this.transferCall({
        callId: evt.callId,
        extension: fallbackExt,
        reason: "Caller pressed 0 for operator",
      });
    }
  }

  attachInboundTelephonyWs(
    target: Exclude<VoiceTransportId, "livekit" | "browser_ws">,
    ws: WebSocket,
    opts?: {
      callId?: string;
      flavor?: TelephonyEngineFlavor;
      codec?: TelephonyCodec;
      sampleRate?: number;
      callerId?: string;
    }
  ): boolean {
    if (target === "pipecat" && this.activeAdapter instanceof PipecatTransportAdapter) {
      this.activeAdapter.attachWebSocket(ws, opts?.callId);
      return true;
    }
    if (
      (target === "freeswitch" || target === "jambonz") &&
      this.activeAdapter instanceof FreeSwitchTransportAdapter
    ) {
      this.activeAdapter.attachWebSocket(ws, opts);
      return true;
    }
    if (target === "jambonz" && this.activeAdapter instanceof JambonzTransportAdapter) {
      this.activeAdapter.attachWebSocket(ws, opts);
      return true;
    }
    return false;
  }

  async handleLiveKitWebhook(
    rawBody: string,
    authHeader?: string
  ): Promise<{ handled: boolean; event?: string }> {
    if (!(this.activeAdapter instanceof LiveKitTransportAdapter)) {
      return { handled: false };
    }
    return this.activeAdapter.handleWebhook(rawBody, authHeader);
  }

  async transferCall(params: {
    callId?: string;
    extension?: string;
    reason?: string;
  }): Promise<CallControlResult> {
    const ext = params.extension?.trim() || this.runtimeConfig.pbxFallbackExtension || "100";
    return this.activeAdapter.transferCall({
      callId: params.callId,
      extension: ext,
      reason: params.reason,
    });
  }

  async hangup(callId?: string): Promise<CallControlResult> {
    const res = await this.activeAdapter.hangup(callId);
    if (callId && this.callSessions.has(callId)) {
      this.callSessions.get(callId)?.dispose();
      this.callSessions.delete(callId);
    } else if (!callId) {
      for (const sess of this.callSessions.values()) sess.dispose();
      this.callSessions.clear();
    }
    return res;
  }

  async sendDtmf(params: { callId?: string; digits: string }): Promise<CallControlResult> {
    if (!this.activeAdapter.sendDtmf) {
      return {
        ok: false,
        action: "dtmf",
        callId: params.callId,
        digits: params.digits,
        detail: `Transport ${this.activeAdapter.id} does not support outbound DTMF.`,
      };
    }
    return this.activeAdapter.sendDtmf(params);
  }

  async dialOutbound(params: { toNumber: string; roomName?: string }): Promise<CallControlResult> {
    if (!(this.activeAdapter instanceof LiveKitTransportAdapter)) {
      return {
        ok: false,
        action: "outbound",
        detail: "Outbound SIP dialing is available when LiveKit (Self-Hosted) transport is active.",
      };
    }
    return this.activeAdapter.dialOutbound(params);
  }

  async healthCheck(): Promise<VoiceTransportHealth> {
    const health = await this.activeAdapter.healthCheck();
    return {
      ...health,
      activeCalls: Math.max(health.activeCalls ?? 0, this.callSessions.size),
    };
  }

  async testConnection(overrideConfig?: Partial<VoiceTransportRuntimeConfig>): Promise<VoiceTransportHealth> {
    const merged: VoiceTransportRuntimeConfig = {
      ...this.runtimeConfig,
      ...overrideConfig,
      livekitApiSecret:
        overrideConfig?.livekitApiSecret?.trim() || this.runtimeConfig.livekitApiSecret,
      pbxSipPassword:
        overrideConfig?.pbxSipPassword?.trim() || this.runtimeConfig.pbxSipPassword,
      asteriskAriPassword:
        overrideConfig?.asteriskAriPassword?.trim() || this.runtimeConfig.asteriskAriPassword,
      freeswitchEslPassword:
        overrideConfig?.freeswitchEslPassword?.trim() || this.runtimeConfig.freeswitchEslPassword,
    };

    if (!overrideConfig || overrideConfig.transport === this.activeAdapter.id) {
      if (this.activeAdapter instanceof AsteriskTransportAdapter) {
        this.activeAdapter.updateConfig(merged);
        return this.activeAdapter.healthCheck();
      }
      const tempAdapter = this.createAdapter(merged);
      if (tempAdapter instanceof LiveKitTransportAdapter) {
        await tempAdapter.ensureSipTrunks().catch(() => undefined);
      }
      return tempAdapter.healthCheck();
    }

    const tempAdapter = this.createAdapter(merged);
    if (tempAdapter instanceof AsteriskTransportAdapter) {
      await tempAdapter.connect();
      const health = await tempAdapter.healthCheck();
      await tempAdapter.disconnect();
      return health;
    }
    return tempAdapter.healthCheck();
  }
}
