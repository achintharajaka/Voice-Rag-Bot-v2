import {
  decodeTtsAudioFrame,
  type AiRuntimeConfig,
  type ChannelMode,
  type DialectHint,
  type DomainMode,
  type InteractionMode,
  type LangCode,
  type ReplyLanguageMode,
  type ServerControlEvent,
  type VoiceGender,
} from "@voice-rag/shared";

export interface SessionSettings {
  sessionId: string;
  interactionMode?: InteractionMode;
  replyLangMode?: ReplyLanguageMode;
  speakerRole: LangCode;
  targetLang: LangCode;
  channelMode: ChannelMode;
  domain: DomainMode;
  dialect: DialectHint;
  voiceGender: VoiceGender;
  ttsEnabled: boolean;
  autoLearnEnabled?: boolean;
  aiConfig?: AiRuntimeConfig;
}

const BARGE_IN_RMS_THRESHOLD = 0.036;
const BARGE_IN_CONSECUTIVE_FRAMES = 3;
const BARGE_IN_COOLDOWN_MS = 650;

export function computeInt16Rms(buf: ArrayBuffer): number {
  const samples = new Int16Array(buf);
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i]! / 32768;
    sum += s * s;
  }
  return Math.sqrt(sum / samples.length);
}

export class VoiceWebSocketClient {
  private ws: WebSocket | null = null;
  private audioCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private captureNode: AudioWorkletNode | null = null;
  private playbackNode: AudioWorkletNode | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micAnalyser: AnalyserNode | null = null;
  private ttsAnalyser: AnalyserNode | null = null;
  private halfDuplexGuard = false;
  private ttsPlayingLocal = false;
  private bargeInStreak = 0;
  private lastBargeInAt = 0;
  private isCapturing = false;
  private captureModuleLoaded = false;
  private playbackInitPromise: Promise<AudioContext> | null = null;
  private intentionalClose = false;
  private connectEpoch = 0;

  constructor(
    private readonly onEvent: (event: ServerControlEvent) => void,
    private readonly onConnectionChange: (connected: boolean) => void,
    private readonly onPlaybackChange: (playing: boolean) => void
  ) {}

  getAnalysers(): {
    micAnalyser: AnalyserNode | null;
    ttsAnalyser: AnalyserNode | null;
  } {
    return {
      micAnalyser: this.micAnalyser,
      ttsAnalyser: this.ttsAnalyser,
    };
  }

  async connect(wsUrl: string, initialConfig: SessionSettings): Promise<void> {
    this.disconnect(true);
    this.intentionalClose = false;
    const epoch = ++this.connectEpoch;

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      ws.binaryType = "arraybuffer";
      let settled = false;

      ws.onopen = () => {
        if (this.intentionalClose || epoch !== this.connectEpoch) {
          ws.close();
          if (!settled) {
            settled = true;
            resolve();
          }
          return;
        }
        this.ws = ws;
        this.onConnectionChange(true);
        this.sendSessionConfig(initialConfig);
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      ws.onerror = () => {
        if (this.intentionalClose || epoch !== this.connectEpoch) {
          if (!settled) {
            settled = true;
            resolve();
          }
          return;
        }
        if (!settled) {
          settled = true;
          reject(new Error(`Failed to connect WebSocket to ${wsUrl}`));
        }
      };

      ws.onclose = () => {
        const isCurrent = !this.intentionalClose && epoch === this.connectEpoch;
        if (this.ws === ws) {
          this.ws = null;
        }
        if (isCurrent) {
          this.onConnectionChange(false);
        }
        if (!settled) {
          settled = true;
          if (isCurrent) {
            reject(new Error(`WebSocket closed before opening (${wsUrl})`));
          } else {
            resolve();
          }
        }
      };

      ws.onmessage = (evt) => {
        if (epoch !== this.connectEpoch) return;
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
          // ignore malformed JSON
        }
      };
    });
  }

  disconnect(silent = false): void {
    this.intentionalClose = true;
    this.connectEpoch++;
    void this.stopMicrophone();
    if (this.ws) {
      const sock = this.ws;
      this.ws = null;
      sock.onopen = null;
      sock.onmessage = null;
      sock.onerror = null;
      sock.onclose = null;
      sock.close();
    }
    if (this.audioCtx && !silent) {
      void this.audioCtx.close();
      this.audioCtx = null;
      this.playbackNode = null;
      this.ttsAnalyser = null;
      this.micAnalyser = null;
      this.playbackInitPromise = null;
      this.captureModuleLoaded = false;
    }
    if (!silent) {
      this.onConnectionChange(false);
    }
  }

  sendSessionConfig(config: SessionSettings): void {
    this.sendJson({
      type: "session_config",
      ...config,
    });
  }

  sendTextTurn(
    text: string,
    speakerRole?: LangCode,
    targetLang?: LangCode,
    interactionMode?: InteractionMode,
    replyLangMode?: ReplyLanguageMode
  ): void {
    this.sendJson({
      type: "text_turn",
      text,
      speakerRole,
      targetLang,
      interactionMode,
      replyLangMode,
    });
  }

  triggerBargeIn(reason: "voice_barge_in" | "manual_stop" = "voice_barge_in"): void {
    this.clearPlayback();
    this.ttsPlayingLocal = false;
    this.bargeInStreak = 0;
    this.onPlaybackChange(false);
    this.sendJson({ type: "barge_in", reason });
  }

  speakText(text: string, lang: LangCode, voiceGender?: VoiceGender): void {
    const trimmed = text.trim();
    if (!trimmed) return;
    this.clearPlayback();
    this.sendJson({
      type: "speak_text",
      text: trimmed,
      lang,
      voiceGender,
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
        const ttsAnalyser = ctx.createAnalyser();
        ttsAnalyser.fftSize = 256;
        ttsAnalyser.smoothingTimeConstant = 0.78;

        playbackNode.port.onmessage = (evt) => {
          if (evt.data?.type === "playback_state") {
            const playing = Boolean(evt.data.playing);
            this.ttsPlayingLocal = playing;
            if (!playing) {
              this.bargeInStreak = 0;
            }
            this.onPlaybackChange(playing);
            if (this.halfDuplexGuard && this.captureNode) {
              this.captureNode.port.postMessage({ type: "gate", muted: playing });
            }
          }
        };

        playbackNode.connect(ttsAnalyser);
        ttsAnalyser.connect(ctx.destination);

        this.audioCtx = ctx;
        this.playbackNode = playbackNode;
        this.ttsAnalyser = ttsAnalyser;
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
    const micAnalyser = ctx.createAnalyser();
    micAnalyser.fftSize = 256;
    micAnalyser.smoothingTimeConstant = 0.76;

    const captureNode = new AudioWorkletNode(ctx, "pcm-capture-processor");
    captureNode.port.onmessage = (evt) => {
      if (evt.data instanceof ArrayBuffer && this.ws && this.ws.readyState === WebSocket.OPEN) {
        if (!this.halfDuplexGuard && this.ttsPlayingLocal) {
          const rms = computeInt16Rms(evt.data);
          if (rms >= BARGE_IN_RMS_THRESHOLD) {
            this.bargeInStreak++;
            const now = Date.now();
            if (
              this.bargeInStreak >= BARGE_IN_CONSECUTIVE_FRAMES &&
              now - this.lastBargeInAt > BARGE_IN_COOLDOWN_MS
            ) {
              this.lastBargeInAt = now;
              this.triggerBargeIn("voice_barge_in");
            }
          } else {
            this.bargeInStreak = Math.max(0, this.bargeInStreak - 1);
          }
        }
        this.ws.send(evt.data);
      }
    };

    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;

    source.connect(micAnalyser);
    micAnalyser.connect(captureNode);
    captureNode.connect(silentGain);
    silentGain.connect(ctx.destination);

    this.micStream = stream;
    this.micSource = source;
    this.micAnalyser = micAnalyser;
    this.captureNode = captureNode;
    this.isCapturing = true;
  }

  async stopMicrophone(): Promise<void> {
    const wasCapturing = this.isCapturing;
    this.isCapturing = false;
    if (wasCapturing) {
      this.flushAudio();
    }

    if (this.captureNode) {
      this.captureNode.disconnect();
      this.captureNode = null;
    }
    if (this.micAnalyser) {
      this.micAnalyser.disconnect();
      this.micAnalyser = null;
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
    this.ttsPlayingLocal = false;
    this.bargeInStreak = 0;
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
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }
}
