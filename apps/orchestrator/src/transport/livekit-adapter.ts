import {
  AccessToken,
  RoomServiceClient,
  SipClient,
  WebhookReceiver,
} from "livekit-server-sdk";
import {
  AudioFrame,
  AudioSource,
  AudioStream,
  LocalAudioTrack,
  ParticipantKind,
  Room,
  RoomEvent,
  TrackKind,
  TrackPublishOptions,
  TrackSource,
  type RemoteParticipant,
  type RemoteTrack,
} from "@livekit/rtc-node";
import type {
  CallControlResult,
  VoiceTransportHealth,
  VoiceTransportRuntimeConfig,
} from "@voice-rag/shared";
import {
  decodeTelephonyAudioTo16k,
  encodeTtsAudioForTelephony,
  OPUS_SAMPLE_RATE,
} from "./audio-codec.js";
import type {
  TransportAudioInFrame,
  TransportAudioOutFrame,
  TransportConnectParams,
  TransportSessionEvent,
  VoiceTransportAdapter,
} from "./types.js";

const LIVEKIT_OUTPUT_RATE = OPUS_SAMPLE_RATE; // 48 kHz for Opus WebRTC & SIP bridge
const FRAME_SAMPLES_20MS = LIVEKIT_OUTPUT_RATE / 50; // 960 samples @ 48 kHz

const DTMF_CODES: Record<string, number> = {
  "0": 0,
  "1": 1,
  "2": 2,
  "3": 3,
  "4": 4,
  "5": 5,
  "6": 6,
  "7": 7,
  "8": 8,
  "9": 9,
  "*": 10,
  "#": 11,
  A: 12,
  B: 13,
  C: 14,
  D: 15,
};

interface ActiveLiveKitCall {
  callId: string;
  roomName: string;
  room: Room;
  audioSource: AudioSource;
  participantIdentity?: string;
  callerId?: string;
  streams: Set<AudioStream>;
  closed: boolean;
}

export function toLiveKitHttpUrl(wsUrl: string): string {
  const trimmed = wsUrl.trim().replace(/\/$/, "");
  if (trimmed.startsWith("wss://")) return `https://${trimmed.slice(6)}`;
  if (trimmed.startsWith("ws://")) return `http://${trimmed.slice(5)}`;
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) return trimmed;
  return `http://${trimmed}`;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Self-hosted LiveKit + LiveKit SIP bridge adapter (Apache-2.0, zero LiveKit Cloud dependency).
 */
export class LiveKitTransportAdapter implements VoiceTransportAdapter {
  public readonly id = "livekit" as const;
  private roomService!: RoomServiceClient;
  private sipClient!: SipClient;
  private webhookReceiver!: WebhookReceiver;
  private readonly calls = new Map<string, ActiveLiveKitCall>();
  private readonly audioHandlers = new Set<(frame: TransportAudioInFrame) => void>();
  private readonly sessionHandlers = new Set<(evt: TransportSessionEvent) => void>();
  private pollTimer: NodeJS.Timeout | null = null;
  private connected = false;
  private outboundTrunkId: string | null = null;

  constructor(private config: VoiceTransportRuntimeConfig) {
    this.rebuildClients();
  }

  private rebuildClients(): void {
    const httpUrl = toLiveKitHttpUrl(this.config.livekitUrl);
    const key = this.config.livekitApiKey || "devkey";
    const secret = this.config.livekitApiSecret || "secret";
    this.roomService = new RoomServiceClient(httpUrl, key, secret);
    this.sipClient = new SipClient(httpUrl, key, secret);
    this.webhookReceiver = new WebhookReceiver(key, secret);
  }

  updateConfig(config: VoiceTransportRuntimeConfig): void {
    this.config = config;
    this.outboundTrunkId = null;
    this.rebuildClients();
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

  private emitAudioIn(frame: TransportAudioInFrame): void {
    for (const h of this.audioHandlers) h(frame);
  }

  private emitSessionEvent(evt: TransportSessionEvent): void {
    for (const h of this.sessionHandlers) h(evt);
  }

  async connect(params?: TransportConnectParams): Promise<void> {
    this.connected = true;

    if (params?.roomName) {
      await this.joinRoom(params.roomName, params.callId ?? params.roomName);
      return;
    }

    // Best-effort trunk provisioning & room discovery when self-hosted LiveKit is online
    void this.ensureSipTrunks().catch(() => undefined);
    void this.scanCallRooms().catch(() => undefined);

    if (!this.pollTimer) {
      this.pollTimer = setInterval(() => {
        if (this.connected) {
          void this.scanCallRooms().catch(() => undefined);
        }
      }, 3000);
      this.pollTimer.unref();
    }
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    const active = Array.from(this.calls.keys());
    await Promise.all(active.map((id) => this.leaveRoom(id)));
  }

  private async scanCallRooms(): Promise<void> {
    const rooms = await withTimeout(this.roomService.listRooms(), 1200, "listRooms");
    for (const room of rooms) {
      if (room.name.startsWith("call-") && !this.calls.has(room.name) && room.numParticipants > 0) {
        await this.joinRoom(room.name, room.name).catch(() => undefined);
      }
    }
  }

  async ensureSipTrunks(): Promise<{
    inboundTrunkId?: string;
    outboundTrunkId?: string;
    dispatchRuleId?: string;
  }> {
    const mediaOpts = {
      onlyListedCodecs: false,
      codecs: [
        { name: "OPUS", rate: 48000 },
        { name: "PCMU", rate: 8000 },
        { name: "PCMA", rate: 8000 },
      ],
    } as unknown as Parameters<SipClient["createSipInboundTrunk"]>[2] extends infer O
      ? O extends { media?: infer M }
        ? M
        : never
      : never;

    const inboundList = await withTimeout(
      this.sipClient.listSipInboundTrunk(),
      1500,
      "listSipInboundTrunk"
    );
    let inbound = inboundList.find((t) => t.name === "voicerag-inbound") ?? inboundList[0];
    if (!inbound) {
      inbound = await this.sipClient.createSipInboundTrunk("voicerag-inbound", ["*"], {
        authUsername: this.config.pbxSipUsername || undefined,
        authPassword: this.config.pbxSipPassword || undefined,
        allowedAddresses: this.config.pbxSipDomain ? [this.config.pbxSipDomain] : undefined,
        media: mediaOpts,
      });
    }

    const rules = await this.sipClient.listSipDispatchRule();
    let rule = rules.find((r) => r.name === "voicerag-call-dispatch") ?? rules[0];
    if (!rule) {
      rule = await this.sipClient.createSipDispatchRule(
        { type: "individual", roomPrefix: "call-" },
        {
          name: "voicerag-call-dispatch",
          trunkIds: inbound?.sipTrunkId ? [inbound.sipTrunkId] : undefined,
          attributes: { channel: "sip" },
        }
      );
    }

    let outboundId: string | undefined;
    if (this.config.pbxSipDomain) {
      const outboundList = await this.sipClient.listSipOutboundTrunk();
      let outbound =
        outboundList.find((t) => t.name === "voicerag-pbx-outbound") ??
        outboundList.find((t) => t.address.includes(this.config.pbxSipDomain));
      if (!outbound) {
        const address = this.config.pbxSipDomain.includes(":")
          ? this.config.pbxSipDomain
          : `${this.config.pbxSipDomain}:${this.config.sipPort || 5060}`;
        outbound = await this.sipClient.createSipOutboundTrunk(
          "voicerag-pbx-outbound",
          address,
          [this.config.pbxSipUsername || "100"],
          {
            transport: 0, // SIP_TRANSPORT_AUTO
            authUsername: this.config.pbxSipUsername || undefined,
            authPassword: this.config.pbxSipPassword || undefined,
            media: mediaOpts,
          }
        );
      }
      outboundId = outbound?.sipTrunkId;
      this.outboundTrunkId = outboundId ?? null;
    }

    return {
      inboundTrunkId: inbound?.sipTrunkId,
      outboundTrunkId: outboundId,
      dispatchRuleId: rule?.sipDispatchRuleId,
    };
  }

  async joinRoom(roomName: string, callId = roomName): Promise<void> {
    if (this.calls.has(callId)) return;

    const botIdentity = `voicerag-bot-${callId.slice(0, 12)}`;
    const at = new AccessToken(
      this.config.livekitApiKey || "devkey",
      this.config.livekitApiSecret || "secret",
      { identity: botIdentity, name: "Voice RAG Bot" }
    );
    at.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
    });
    const jwt = await at.toJwt();

    const room = new Room();
    const audioSource = new AudioSource(LIVEKIT_OUTPUT_RATE, 1);
    const callState: ActiveLiveKitCall = {
      callId,
      roomName,
      room,
      audioSource,
      streams: new Set(),
      closed: false,
    };
    this.calls.set(callId, callState);

    const trackParticipant = (p: RemoteParticipant) => {
      if (
        p.kind === ParticipantKind.SIP ||
        p.identity.startsWith("sip") ||
        !callState.participantIdentity
      ) {
        callState.participantIdentity = p.identity;
        callState.callerId =
          p.attributes?.["sip.phoneNumber"] ?? p.name ?? p.identity;
      }
    };

    room.on(RoomEvent.ParticipantConnected, (participant) => {
      trackParticipant(participant);
      this.emitSessionEvent({
        callId,
        sessionId: roomName,
        type: "call_started",
        callerId: callState.callerId,
        participantIdentity: participant.identity,
        codec: "opus",
        sampleRate: LIVEKIT_OUTPUT_RATE,
        timestamp: Date.now(),
      });
    });

    room.on(RoomEvent.ParticipantDisconnected, (participant) => {
      if (
        participant.identity === callState.participantIdentity ||
        room.remoteParticipants.size === 0
      ) {
        this.emitSessionEvent({
          callId,
          sessionId: roomName,
          type: "call_ended",
          participantIdentity: participant.identity,
          timestamp: Date.now(),
        });
        void this.leaveRoom(callId);
      }
    });

    room.on(RoomEvent.DtmfReceived, (_code, digit, participant) => {
      this.emitSessionEvent({
        callId,
        sessionId: roomName,
        type: "dtmf",
        digits: digit,
        participantIdentity: participant.identity,
        timestamp: Date.now(),
      });
    });

    room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _pub, participant) => {
      if (track.kind !== TrackKind.KIND_AUDIO || callState.closed) return;
      trackParticipant(participant);
      const stream = new AudioStream(track, LIVEKIT_OUTPUT_RATE, 1);
      callState.streams.add(stream);
      void this.pumpInboundAudioStream(callState, stream, participant.identity);
    });

    room.on(RoomEvent.Disconnected, () => {
      if (!callState.closed) {
        callState.closed = true;
        this.calls.delete(callId);
        this.emitSessionEvent({
          callId,
          sessionId: roomName,
          type: "call_ended",
          timestamp: Date.now(),
        });
      }
    });

    try {
      await room.connect(this.config.livekitUrl, jwt);
      const localTrack = LocalAudioTrack.createAudioTrack("voicerag-tts", audioSource);
      await room.localParticipant?.publishTrack(
        localTrack,
        new TrackPublishOptions({ source: TrackSource.SOURCE_MICROPHONE })
      );

      for (const participant of room.remoteParticipants.values()) {
        trackParticipant(participant);
      }

      this.emitSessionEvent({
        callId,
        sessionId: roomName,
        type: "call_started",
        callerId: callState.callerId,
        participantIdentity: callState.participantIdentity,
        codec: "opus",
        sampleRate: LIVEKIT_OUTPUT_RATE,
        timestamp: Date.now(),
      });
    } catch (err) {
      callState.closed = true;
      this.calls.delete(callId);
      throw err;
    }
  }

  private async pumpInboundAudioStream(
    call: ActiveLiveKitCall,
    stream: AudioStream,
    participantIdentity: string
  ): Promise<void> {
    const reader = stream.getReader();
    try {
      while (!call.closed) {
        const { value: frame, done } = await reader.read();
        if (done || !frame || call.closed) break;
        const samples16k = decodeTelephonyAudioTo16k(
          frame.data,
          "opus",
          frame.sampleRate || LIVEKIT_OUTPUT_RATE
        );
        if (samples16k.length > 0) {
          this.emitAudioIn({
            callId: call.callId,
            sessionId: call.roomName,
            samples16k,
            sourceSampleRate: frame.sampleRate || LIVEKIT_OUTPUT_RATE,
            codec: "opus",
            callerId: call.callerId,
            participantIdentity,
            timestamp: Date.now(),
          });
        }
      }
    } catch {
      // stream closed on track unsubscribe / disconnect
    } finally {
      reader.releaseLock();
      call.streams.delete(stream);
    }
  }

  private async leaveRoom(callId: string): Promise<void> {
    const call = this.calls.get(callId);
    if (!call) return;
    call.closed = true;
    this.calls.delete(callId);
    for (const s of call.streams) {
      await s.cancel().catch(() => undefined);
    }
    call.audioSource.clearQueue();
    await call.audioSource.close().catch(() => undefined);
    await call.room.disconnect().catch(() => undefined);
  }

  private resolveTargetCall(callId?: string): ActiveLiveKitCall | undefined {
    if (callId && this.calls.has(callId)) return this.calls.get(callId);
    const first = this.calls.values().next();
    return first.done ? undefined : first.value;
  }

  async sendAudioOut(frame: TransportAudioOutFrame): Promise<void> {
    const call = this.resolveTargetCall(frame.callId);
    if (!call || call.closed) return;

    const { int16Samples, sampleRate } = encodeTtsAudioForTelephony(
      frame.samples,
      frame.sampleRate,
      "opus",
      LIVEKIT_OUTPUT_RATE
    );

    for (let offset = 0; offset < int16Samples.length && !call.closed; offset += FRAME_SAMPLES_20MS) {
      const slice = int16Samples.subarray(offset, offset + FRAME_SAMPLES_20MS);
      const chunk = new Int16Array(FRAME_SAMPLES_20MS);
      chunk.set(slice);
      await call.audioSource.captureFrame(
        new AudioFrame(chunk, sampleRate, 1, FRAME_SAMPLES_20MS)
      );
    }
  }

  async interrupt(callId?: string, _reason: "barge_in" | "reset" = "barge_in"): Promise<void> {
    const call = this.resolveTargetCall(callId);
    if (!call) return;
    call.audioSource.clearQueue();
  }

  async transferCall(params: {
    callId?: string;
    extension: string;
    reason?: string;
  }): Promise<CallControlResult> {
    const call = this.resolveTargetCall(params.callId);
    if (!call || !call.participantIdentity) {
      return {
        ok: false,
        action: "transfer",
        callId: params.callId,
        extension: params.extension,
        detail: "No active SIP participant found in LiveKit room to transfer.",
      };
    }

    const ext = params.extension.trim() || this.config.pbxFallbackExtension || "100";
    const transferTo =
      ext.startsWith("sip:") || ext.startsWith("tel:")
        ? ext
        : this.config.pbxSipDomain
          ? `sip:${ext}@${this.config.pbxSipDomain}`
          : `tel:${ext}`;

    await this.sipClient.transferSipParticipant(
      call.roomName,
      call.participantIdentity,
      transferTo,
      {
        playDialtone: true,
        headers: params.reason ? { "X-Transfer-Reason": params.reason.slice(0, 120) } : undefined,
      }
    );

    return {
      ok: true,
      action: "transfer",
      callId: call.callId,
      extension: ext,
      detail: `Transferred ${call.participantIdentity} to ${transferTo}`,
    };
  }

  async hangup(callId?: string): Promise<CallControlResult> {
    const call = this.resolveTargetCall(callId);
    if (!call) {
      return {
        ok: false,
        action: "hangup",
        callId,
        detail: "No active LiveKit call to hang up.",
      };
    }

    try {
      if (call.participantIdentity) {
        await this.roomService.removeParticipant(call.roomName, call.participantIdentity);
      } else {
        await this.roomService.deleteRoom(call.roomName);
      }
    } finally {
      await this.leaveRoom(call.callId);
    }

    return {
      ok: true,
      action: "hangup",
      callId: call.callId,
      detail: `Terminated LiveKit call ${call.roomName}`,
    };
  }

  async sendDtmf(params: { callId?: string; digits: string }): Promise<CallControlResult> {
    const call = this.resolveTargetCall(params.callId);
    if (!call || !call.room.localParticipant) {
      return {
        ok: false,
        action: "dtmf",
        callId: params.callId,
        digits: params.digits,
        detail: "No active LiveKit call participant connected to send DTMF.",
      };
    }

    const cleanDigits = params.digits.toUpperCase().replace(/[^0-9*#ABCD]/g, "");
    if (!cleanDigits) {
      return {
        ok: false,
        action: "dtmf",
        callId: call.callId,
        digits: params.digits,
        detail: "No valid DTMF digits (0-9, *, #, A-D) supplied.",
      };
    }

    for (const ch of cleanDigits) {
      const code = DTMF_CODES[ch];
      if (code !== undefined) {
        await call.room.localParticipant.publishDtmf(code, ch);
      }
    }

    return {
      ok: true,
      action: "dtmf",
      callId: call.callId,
      digits: cleanDigits,
      detail: `Sent DTMF digits ${cleanDigits} via LiveKit`,
    };
  }

  async dialOutbound(params: {
    toNumber: string;
    roomName?: string;
  }): Promise<CallControlResult> {
    const trunks = await this.ensureSipTrunks();
    const trunkId = trunks.outboundTrunkId ?? this.outboundTrunkId;
    if (!trunkId) {
      return {
        ok: false,
        action: "outbound",
        detail: "Configure PBX SIP Domain first to place outbound SIP calls.",
      };
    }
    const roomName = params.roomName?.trim() || `call-${Date.now()}`;
    await this.joinRoom(roomName, roomName);
    const sipParticipant = await this.sipClient.createSipParticipant(
      trunkId,
      params.toNumber.trim(),
      roomName,
      {
        participantIdentity: `sip-${params.toNumber.trim()}`,
        playDialtone: true,
      }
    );
    return {
      ok: true,
      action: "outbound",
      callId: roomName,
      extension: params.toNumber.trim(),
      detail: `Dialing ${params.toNumber} into room ${roomName} (${sipParticipant.participantIdentity})`,
    };
  }

  async handleWebhook(rawBody: string, authHeader?: string): Promise<{ handled: boolean; event?: string }> {
    const evt = await this.webhookReceiver.receive(rawBody, authHeader, !authHeader);
    const roomName = evt.room?.name;
    if (
      roomName &&
      roomName.startsWith("call-") &&
      (evt.event === "room_started" || evt.event === "participant_joined")
    ) {
      await this.joinRoom(roomName, roomName);
      return { handled: true, event: evt.event };
    }
    if (roomName && evt.event === "room_finished") {
      await this.leaveRoom(roomName);
      return { handled: true, event: evt.event };
    }
    return { handled: false, event: evt.event };
  }

  async healthCheck(): Promise<VoiceTransportHealth> {
    const start = performance.now();
    let livekitStatus = { ok: false, detail: `Unreachable at ${this.config.livekitUrl}` };
    let sipStatus = { ok: false, detail: "LiveKit SIP bridge offline" };
    let pbxStatus = {
      ok: false,
      detail: this.config.pbxSipDomain
        ? `Pending LiveKit SIP registration (${this.config.pbxSipDomain})`
        : "PBX SIP Domain not configured",
    };

    try {
      const rooms = await withTimeout(this.roomService.listRooms(), 1500, "LiveKit RoomService");
      livekitStatus = {
        ok: true,
        detail: `LiveKit Server online (${rooms.length} room${rooms.length === 1 ? "" : "s"})`,
      };

      try {
        const [inbound, outbound] = await withTimeout(
          Promise.all([
            this.sipClient.listSipInboundTrunk(),
            this.sipClient.listSipOutboundTrunk(),
          ]),
          1500,
          "LiveKit SIP"
        );
        sipStatus = {
          ok: true,
          detail: `SIP Bridge ready (${inbound.length} inbound, ${outbound.length} outbound)`,
        };

        if (this.config.pbxSipDomain) {
          const matched = outbound.some((t) => t.address.includes(this.config.pbxSipDomain));
          if (matched) {
            pbxStatus = {
              ok: true,
              detail: `PBX trunk active (${this.config.pbxSipDomain})`,
            };
          } else {
            pbxStatus = {
              ok: true,
              detail: `PBX target configured (${this.config.pbxSipDomain}); ready to provision`,
            };
          }
        }
      } catch (sipErr) {
        sipStatus = {
          ok: false,
          detail: `LiveKit SIP unreachable: ${sipErr instanceof Error ? sipErr.message : String(sipErr)}`,
        };
      }
    } catch (lkErr) {
      livekitStatus = {
        ok: false,
        detail: `LiveKit unreachable: ${lkErr instanceof Error ? lkErr.message : String(lkErr)}`,
      };
    }

    return {
      transport: "livekit",
      connected: livekitStatus.ok,
      livekit: livekitStatus,
      sipBridge: sipStatus,
      pbxRegistered: pbxStatus,
      endpointUrl: this.config.livekitUrl,
      latencyMs: Math.round(performance.now() - start),
      activeCalls: this.calls.size,
    };
  }
}
