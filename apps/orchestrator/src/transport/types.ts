import type {
  CallControlResult,
  TelephonyCodec,
  VoiceTransportHealth,
  VoiceTransportId,
  VoiceTransportRuntimeConfig,
} from "@voice-rag/shared";

export interface TransportAudioInFrame {
  callId: string;
  sessionId: string;
  samples16k: Float32Array;
  sourceSampleRate: number;
  codec: TelephonyCodec;
  callerId?: string;
  participantIdentity?: string;
  timestamp: number;
}

export interface TransportAudioOutFrame {
  callId: string;
  sessionId: string;
  samples: Float32Array;
  sampleRate: number;
  codec?: TelephonyCodec;
  sequence?: number;
}

export type TransportSessionEventType =
  | "call_started"
  | "call_ended"
  | "dtmf"
  | "barge_in";

export interface TransportSessionEvent {
  callId: string;
  sessionId: string;
  type: TransportSessionEventType;
  callerId?: string;
  participantIdentity?: string;
  digits?: string;
  codec?: TelephonyCodec;
  sampleRate?: number;
  timestamp: number;
}

export interface TransportConnectParams {
  roomName?: string;
  callId?: string;
  sessionId?: string;
}

export interface TelephonySessionSink {
  readonly isTelephony: true;
  readonly callId: string;
  readonly sessionId: string;
  onTtsAudio: (samples: Float32Array, sampleRate: number) => Promise<void> | void;
  onInterrupt: (reason: "barge_in" | "reset") => Promise<void> | void;
  onCallAction?: (
    action:
      | { type: "transfer"; extension: string; reason?: string }
      | { type: "hangup" }
      | { type: "dtmf"; digits: string }
  ) => Promise<CallControlResult | void> | CallControlResult | void;
}

/**
 * Pluggable real-time voice transport contract mirroring MemoryEngine/AI provider abstractions.
 * Implemented by LiveKit, Pipecat, Jambonz/FreeSWITCH, and Browser WebSocket adapters.
 */
export interface VoiceTransportAdapter {
  readonly id: VoiceTransportId;
  connect(params?: TransportConnectParams): Promise<void>;
  disconnect(): Promise<void>;
  onAudioIn(handler: (frame: TransportAudioInFrame) => void): () => void;
  sendAudioOut(frame: TransportAudioOutFrame): Promise<void>;
  interrupt(callId?: string, reason?: "barge_in" | "reset"): Promise<void>;
  transferCall(params: {
    callId?: string;
    extension: string;
    reason?: string;
  }): Promise<CallControlResult>;
  hangup(callId?: string): Promise<CallControlResult>;
  sendDtmf?(params: { callId?: string; digits: string }): Promise<CallControlResult>;
  healthCheck(): Promise<VoiceTransportHealth>;
  onSessionEvent?(handler: (evt: TransportSessionEvent) => void): () => void;
  updateConfig?(config: VoiceTransportRuntimeConfig): void;
}
