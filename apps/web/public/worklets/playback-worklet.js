/**
 * playback-worklet.js
 * Lock-free circular ring buffer consuming streamed TTS Float32 PCM chunks.
 * Supports instant barge-in cancellation ("clear" message) within one audio quantum.
 */
class PcmPlaybackProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.capacity = Math.max(48000 * 30, sampleRate * 30);
    this.ring = new Float32Array(this.capacity);
    this.readPtr = 0;
    this.writePtr = 0;
    this.count = 0;
    this.wasPlaying = false;

    this.port.onmessage = (event) => {
      const msg = event.data;
      if (!msg) return;

      if (msg.type === "clear") {
        this.readPtr = 0;
        this.writePtr = 0;
        this.count = 0;
        if (this.wasPlaying) {
          this.wasPlaying = false;
          this.port.postMessage({ type: "playback_state", playing: false });
        }
        return;
      }

      if (msg.type === "enqueue" && msg.samples) {
        const srcSamples = msg.samples;
        const srcRate = msg.sampleRate || 16000;
        this.enqueueResampled(srcSamples, srcRate);
      }
    };
  }

  enqueueResampled(srcSamples, srcRate) {
    if (!srcSamples || srcSamples.length === 0) return;

    if (srcRate === sampleRate) {
      for (let i = 0; i < srcSamples.length; i++) {
        this.pushSample(srcSamples[i]);
      }
      return;
    }

    const ratio = srcRate / sampleRate;
    const outLen = Math.floor(srcSamples.length / ratio);
    for (let i = 0; i < outLen; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = srcSamples[idx] ?? 0;
      const s1 = srcSamples[Math.min(idx + 1, srcSamples.length - 1)] ?? s0;
      this.pushSample(s0 + (s1 - s0) * frac);
    }
  }

  pushSample(val) {
    if (this.count >= this.capacity) {
      this.readPtr = (this.readPtr + 1) % this.capacity;
      this.count--;
    }
    this.ring[this.writePtr] = val;
    this.writePtr = (this.writePtr + 1) % this.capacity;
    this.count++;
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || !output[0]) return true;
    const outChannel = output[0];

    const isPlayingNow = this.count > 0;
    for (let i = 0; i < outChannel.length; i++) {
      if (this.count > 0) {
        outChannel[i] = this.ring[this.readPtr];
        this.readPtr = (this.readPtr + 1) % this.capacity;
        this.count--;
      } else {
        outChannel[i] = 0;
      }
    }

    // Mirror to additional stereo channels if present
    for (let ch = 1; ch < output.length; ch++) {
      output[ch].set(outChannel);
    }

    if (isPlayingNow !== this.wasPlaying) {
      this.wasPlaying = isPlayingNow;
      this.port.postMessage({ type: "playback_state", playing: isPlayingNow });
    }

    return true;
  }
}

registerProcessor("pcm-playback-processor", PcmPlaybackProcessor);
