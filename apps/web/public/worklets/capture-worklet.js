/**
 * capture-worklet.js
 * Runs on Web Audio rendering thread: downsamples browser native sampleRate (44.1kHz/48kHz)
 * to 16,000 Hz Int16 PCM frames (320 samples = 20ms, 640 bytes) and transfers buffers
 * via zero-copy postMessage to the WebSocket sender.
 */
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.frameSamples = 320; // 20ms @ 16kHz
    this.outRing = new Int16Array(this.frameSamples);
    this.outIdx = 0;
    this.srcFrac = 0;
    this.prevSample = 0;
    this.hasPrev = false;
    this.gated = false;

    this.port.onmessage = (event) => {
      if (event.data && event.data.type === "gate") {
        this.gated = Boolean(event.data.muted);
      }
    };
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) {
      return true;
    }

    if (this.gated) {
      return true;
    }

    const channel = input[0];
    const ratio = sampleRate / this.targetRate;

    if (!this.hasPrev) {
      this.prevSample = channel[0];
      this.hasPrev = true;
    }

    // Linear interpolation resampling from `sampleRate` -> 16000 Hz
    let pos = this.srcFrac;
    while (pos < channel.length) {
      const i0 = Math.floor(pos);
      const frac = pos - i0;
      const s0 = i0 === 0 ? this.prevSample : channel[i0 - 1];
      const s1 = channel[i0];
      const sample = s0 + (s1 - s0) * frac;

      const clamped = Math.max(-1, Math.min(1, sample));
      this.outRing[this.outIdx++] =
        clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);

      if (this.outIdx >= this.frameSamples) {
        const packet = new Int16Array(this.outRing);
        this.port.postMessage(packet.buffer, [packet.buffer]);
        this.outIdx = 0;
      }

      pos += ratio;
    }

    this.srcFrac = pos - channel.length;
    this.prevSample = channel[channel.length - 1];
    return true;
  }
}

registerProcessor("pcm-capture-processor", PcmCaptureProcessor);
