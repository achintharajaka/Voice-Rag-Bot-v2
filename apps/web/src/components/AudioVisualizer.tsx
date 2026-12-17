import { useEffect, useRef, useState, type ReactNode } from "react";
import type { InteractionMode, LangCode } from "@voice-rag/shared";
import { TextSwap } from "./MotionPrimitives.js";

export type VisualizerMode = "spectrum" | "orb" | "waveform";

interface AudioVisualizerProps {
  getAnalysers: () => {
    micAnalyser: AnalyserNode | null;
    ttsAnalyser: AnalyserNode | null;
  };
  micActive: boolean;
  vadSpeaking: boolean;
  ttsPlaying: boolean;
  interactionMode?: InteractionMode;
  activeLang: LangCode;
  theme: "dark" | "light";
  fallbackRms: number;
  footer?: ReactNode;
}

/* Single cohesive Hue 212 slate-blue tonal range across all states */
const HUE_212_SHADES = {
  light: {
    primary: "#2b5278",
    secondary: "#5b799b",
    softRing: "#9eb6d1",
  },
  dark: {
    primary: "#89bcf0",
    secondary: "#5b93cc",
    softRing: "#3e6288",
  },
};

export function AudioVisualizer({
  getAnalysers,
  micActive,
  vadSpeaking,
  ttsPlaying,
  interactionMode = "conversation",
  theme,
  fallbackRms,
  footer,
}: AudioVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState<VisualizerMode>("spectrum");
  const [bands, setBands] = useState({ bass: 0, mids: 0, highs: 0, beat: false });

  useEffect(() => {
    let rafId = 0;
    let phase = 0;
    let avgBass = 0.05;
    let beatImpulse = 0;
    let frameCounter = 0;

    const freqBuf = new Uint8Array(128);
    const timeBuf = new Uint8Array(128);

    const render = () => {
      const canvas = canvasRef.current;
      if (!canvas) {
        rafId = requestAnimationFrame(render);
        return;
      }

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(260, Math.round(rect.width * dpr));
      const targetH = Math.max(110, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        rafId = requestAnimationFrame(render);
        return;
      }

      const w = canvas.width;
      const h = canvas.height;
      ctx.save();
      ctx.clearRect(0, 0, w, h);

      const { micAnalyser, ttsAnalyser } = getAnalysers();
      const activeAnalyser = ttsPlaying
        ? ttsAnalyser
        : micActive
          ? micAnalyser
          : null;

      let bass = 0;
      let mids = 0;
      let highs = 0;

      if (activeAnalyser) {
        activeAnalyser.getByteFrequencyData(freqBuf);
        activeAnalyser.getByteTimeDomainData(timeBuf);

        for (let i = 0; i < 8; i++) bass += freqBuf[i]!;
        for (let i = 8; i < 32; i++) mids += freqBuf[i]!;
        for (let i = 32; i < 96; i++) highs += freqBuf[i]!;

        bass = bass / (8 * 255);
        mids = mids / (24 * 255);
        highs = highs / (64 * 255);
      } else {
        const synth = vadSpeaking
          ? Math.min(1, Math.max(0.25, fallbackRms * 6))
          : micActive
            ? 0.14
            : 0.04;
        bass = synth * 0.68 + (Math.sin(phase * 1.15) * 0.5 + 0.5) * 0.08;
        mids = synth * 0.55 + (Math.cos(phase * 0.9) * 0.5 + 0.5) * 0.06;
        highs = synth * 0.4 + 0.03;

        for (let i = 0; i < freqBuf.length; i++) {
          const normPos = i / 40;
          const twinLobe =
            Math.exp(-Math.pow((normPos - 0.28) * 5.2, 2)) +
            0.9 * Math.exp(-Math.pow((normPos - 0.72) * 5.2, 2));
          const motion = 0.55 + 0.45 * Math.sin(phase * 2.1 + i * 0.38);
          freqBuf[i] = Math.min(255, Math.round((28 + synth * 210) * twinLobe * motion));
          timeBuf[i] = Math.round(
            128 + (synth * 48 + 5) * Math.sin(phase * 2.8 + i * 0.2)
          );
        }
      }

      avgBass = avgBass * 0.9 + bass * 0.1;
      const isBeat = bass > avgBass * 1.25 && bass > 0.14;
      beatImpulse = isBeat ? 1.0 : beatImpulse * 0.88;
      phase += 0.032 + bass * 0.09;

      const palette = theme === "dark" ? HUE_212_SHADES.dark : HUE_212_SHADES.light;

      if (mode === "spectrum") {
        const barCount = 34;
        const padX = w * 0.06;
        const usableW = w - padX * 2;
        const step = usableW / barCount;
        const bw = Math.max(3.2 * dpr, step * 0.56);
        const centerY = h * 0.5;

        for (let i = 0; i < barCount; i++) {
          const mirrorBin = activeAnalyser
            ? Math.min(72, Math.floor((Math.abs(i - (barCount - 1) / 2) / (barCount / 2)) * 46))
            : Math.min(39, i);
          const norm = freqBuf[mirrorBin]! / 255;
          const twinEnvelope = activeAnalyser
            ? 0.55 + 0.45 * Math.sin((i / barCount) * Math.PI)
            : 1;
          const barH = Math.max(
            6 * dpr,
            norm * twinEnvelope * (h * 0.8) * (1 + beatImpulse * 0.22)
          );
          const x = padX + i * step + (step - bw) * 0.5;
          const grad = ctx.createLinearGradient(0, centerY - barH / 2, 0, centerY + barH / 2);
          grad.addColorStop(0, palette.secondary);
          grad.addColorStop(0.5, palette.primary);
          grad.addColorStop(1, palette.secondary);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect(x, centerY - barH / 2, bw, barH, bw * 0.5);
          ctx.fill();
        }
      } else if (mode === "orb") {
        // Crisp geometric orb & concentric vector stroke rings (no blurry background halo)
        const cx = w / 2;
        const cy = h / 2;
        const baseR = Math.min(w, h) * 0.2;
        const r = baseR * (1 + bass * 0.4 + beatImpulse * 0.14);

        ctx.strokeStyle = palette.softRing;
        ctx.lineWidth = 1.6 * dpr;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.45, 0, Math.PI * 2);
        ctx.stroke();

        const bars = 40;
        ctx.lineCap = "round";
        for (let i = 0; i < bars; i++) {
          const angle = (i / bars) * Math.PI * 2 + phase * 0.25;
          const mag = (freqBuf[i % 40]! / 255) * (baseR * 0.9);
          ctx.strokeStyle = i % 2 === 0 ? palette.secondary : palette.primary;
          ctx.lineWidth = 3 * dpr;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(angle) * (r * 0.92), cy + Math.sin(angle) * (r * 0.92));
          ctx.lineTo(
            cx + Math.cos(angle) * (r * 0.98 + mag),
            cy + Math.sin(angle) * (r * 0.98 + mag)
          );
          ctx.stroke();
        }

        ctx.fillStyle = palette.primary;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
        ctx.fill();
      } else {
        for (let layer = 0; layer < 2; layer++) {
          ctx.beginPath();
          ctx.lineWidth = (layer === 0 ? 3 : 1.8) * dpr;
          ctx.strokeStyle = layer === 0 ? palette.primary : palette.softRing;
          for (let i = 0; i < timeBuf.length; i++) {
            const x = (i / (timeBuf.length - 1)) * w;
            const norm = (timeBuf[i]! - 128) / 128;
            const amp = h * (0.28 + bass * 0.22 + beatImpulse * 0.12);
            const y =
              h / 2 +
              norm * amp * (1 - layer * 0.28) +
              Math.sin(phase * (1.4 + layer * 0.5) + i * 0.15) * mids * h * 0.12;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }

      ctx.restore();

      frameCounter++;
      if (frameCounter % 4 === 0) {
        setBands({
          bass: Math.round(bass * 100),
          mids: Math.round(mids * 100),
          highs: Math.round(highs * 100),
          beat: isBeat,
        });
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [getAnalysers, micActive, vadSpeaking, ttsPlaying, theme, fallbackRms, mode]);

  const statusText = ttsPlaying
    ? micActive
      ? "AI Speaking (Speak to Interrupt)"
      : "AI Voice Playback"
    : micActive
      ? vadSpeaking
        ? "Hearing Your Voice"
        : interactionMode === "conversation"
          ? "Live Conversation Listening"
          : "Microphone Listening"
      : "Voice Reactive Visualizer";

  return (
    <div className="visualizer-card">
      <div className="visualizer-header">
        <div className="visualizer-status">
          <span className={`m3-badge ${ttsPlaying || vadSpeaking ? "primary" : ""}`}>
            <TextSwap text={statusText} />
          </span>
          {bands.beat && <span className="m3-badge active-pill num-pop">BEAT</span>}
        </div>

        <div className="visualizer-controls">
          <span className="pcm-label mono">
            16kHz PCM{micActive || ttsPlaying ? ` Bass ${bands.bass}%` : ""}
          </span>
          <div className="m3-segmented compact">
            {(
              [
                { id: "spectrum", label: "Bars" },
                { id: "orb", label: "Orb" },
                { id: "waveform", label: "Wave" },
              ] as { id: VisualizerMode; label: string }[]
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                className={`m3-seg-btn ${mode === m.id ? "active" : ""}`}
                onClick={() => setMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="visualizer-stage">
        <canvas ref={canvasRef} className="visualizer-canvas" />
      </div>

      {footer && <div className="visualizer-footer">{footer}</div>}
    </div>
  );
}
