import {
  decodeTtsAudioFrame,
  type ChannelMode,
  type DialectHint,
  type DomainMode,
  type LangCode,
  type ServerControlEvent,
} from "@voice-rag/shared";

export interface SessionSettings {
  sessionId: string;
  speakerRole: LangCode;
  channelMode: ChannelMode;
  domain: DomainMode;
  dialect: DialectHint;
  ttsEnabled: boolean;
}

export class VoiceWebSocketClient {
  private ws: WebSocket | null = null;
  private audioCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private captureNode: AudioWorkletNode | null = null;
  private playbackNode: AudioWorkletNode | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private halfDuplexGuard = false;
  private isCapturing = false;
  private captureModuleLoaded = false;
  private playbackInitPromise: Promise<AudioContext> | null = null;

  constructor(
    private readonly onEvent: (event: ServerControlEvent) => void,
    private readonly onConnectionChange: (connected: boolean) => void,
    private readonly onPlaybackChange: (playing: boolean) => void
  ) {}

  async connect(wsUrl: string, initialConfig: SessionSettings): Promise<void> {
    this.disconnect();

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      ws.binaryType = "arraybuffer";

      ws.onopen = () => {
        this.ws = ws;
        this.onConnectionChange(true);
        this.sendSessionConfig(initialConfig);
        resolve();
      };

      ws.onerror = () => {
        reject(new Error(`Failed to connect WebSocket to ${wsUrl}`));
      };

      ws.onclose = () => {
        this.onConnectionChange(false);
        this.ws = null;
      };

      ws.onmessage = (evt) => {
        if (evt.data instanceof ArrayBuffer) {
          this.handleBinaryTtsFrame(evt.data);
          return;
        }
        try {
          const parsed = JSON.parse(String(evt.data)) as ServerControlEvent;
          if (parsed.type === "interrupt_playback") {
            this.clearPlayback();
          }
          this.onEvent(parsed);
        } catch {
          // ignore malformed event
        }
      };
    });
  }

  disconnect(): void {
    void this.stopMicrophone();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
      this.playbackNode = null;
      this.playbackInitPromise = null;
      this.captureModuleLoaded = false;
    }
    this.onConnectionChange(false);
  }

  sendSessionConfig(config: SessionSettings): void {
    this.sendJson({
      type: "session_config",
      ...config,
    });
  }

  sendTextTurn(text: string, speakerRole?: LangCode): void {
    this.sendJson({
      type: "text_turn",
      text,
      speakerRole,
    });
  }

  flushAudio(): void {
    this.sendJson({ type: "flush_audio" });
  }

  clearSession(): void {
    this.clearPlayback();
    this.sendJson({ type: "clear_session" });
  }

  setHalfDuplexGuard(enabled: boolean): void {
    this.halfDuplexGuard = enabled;
    if (!enabled && this.captureNode) {
      this.captureNode.port.postMessage({ type: "gate", muted: false });
    }
  }

  private async ensurePlaybackContext(): Promise<AudioContext> {
    if (!this.playbackInitPromise) {
      this.playbackInitPromise = (async () => {
        const ctx = new AudioContext();
        await ctx.audioWorklet.addModule("/worklets/playback-worklet.js");
        const playbackNode = new AudioWorkletNode(ctx, "pcm-playback-processor");
        playbackNode.port.onmessage = (evt) => {
          if (evt.data?.type === "playback_state") {
            const playing = Boolean(evt.data.playing);
            this.onPlaybackChange(playing);
            if (this.halfDuplexGuard && this.captureNode) {
              this.captureNode.port.postMessage({ type: "gate", muted: playing });
            }
          }
        };
        playbackNode.connect(ctx.destination);
        this.audioCtx = ctx;
        this.playbackNode = playbackNode;
        return ctx;
      })();
    }
    const ctx = await this.playbackInitPromise;
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    return ctx;
  }

  async startMicrophone(): Promise<void> {
    if (this.isCapturing) return;
    const ctx = await this.ensurePlaybackContext();

    if (!this.captureModuleLoaded) {
      await ctx.audioWorklet.addModule("/worklets/capture-worklet.js");
      this.captureModuleLoaded = true;
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });

    const source = ctx.createMediaStreamSource(stream);
    const captureNode = new AudioWorkletNode(ctx, "pcm-capture-processor");

    captureNode.port.onmessage = (evt) => {
      if (evt.data instanceof ArrayBuffer && this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(evt.data);
      }
    };

    // Connect capture node to a silent gain node so Web Audio pulls process() without feedback
    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;
    source.connect(captureNode);
    captureNode.connect(silentGain);
    silentGain.connect(ctx.destination);

    this.micStream = stream;
    this.micSource = source;
    this.captureNode = captureNode;
    this.isCapturing = true;
  }

  async stopMicrophone(): Promise<void> {
    this.isCapturing = false;
    this.flushAudio();

    if (this.captureNode) {
      this.captureNode.disconnect();
      this.captureNode = null;
    }
    if (this.micSource) {
      this.micSource.disconnect();
      this.micSource = null;
    }
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) {
        track.stop();
      }
      this.micStream = null;
    }
  }

  clearPlayback(): void {
    this.playbackNode?.port.postMessage({ type: "clear" });
  }

  private handleBinaryTtsFrame(buf: ArrayBuffer): void {
    void this.ensurePlaybackContext().then(() => {
      if (!this.playbackNode) return;
      const decoded = decodeTtsAudioFrame(buf);
      this.playbackNode.port.postMessage(
        {
          type: "enqueue",
          sequence: decoded.sequence,
          sampleRate: decoded.sampleRate,
          samples: decoded.samples,
        },
        [decoded.samples.buffer]
      );
    });
  }

  private sendJson(payload: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }
}
