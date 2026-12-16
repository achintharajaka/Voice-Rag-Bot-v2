import { useEffect, useRef, useState, type ReactNode } from "react";
import type { LangCode } from "@voice-rag/shared";

export type VisualizerMode = "spectrum" | "orb" | "waveform";

interface AudioVisualizerProps {
  getAnalysers: () => {
    micAnalyser: AnalyserNode | null;
    ttsAnalyser: AnalyserNode | null;
  };
  micActive: boolean;
  vadSpeaking: boolean;
  ttsPlaying: boolean;
  activeLang: LangCode;
  theme: "dark" | "light";
  fallbackRms: number;
  footer?: ReactNode;
}

const LANG_PALETTE: Record<
  LangCode,
  { lightPrimary: string; lightSecondary: string; darkPrimary: string; darkSecondary: string }
> = {
  sin_Sinh: {
    lightPrimary: "#2c5277",
    lightSecondary: "#5d7294",
    darkPrimary: "#7ab5ee",
    darkSecondary: "#a7d0f8",
  },
  tam_Taml: {
    lightPrimary: "#325c74",
    lightSecondary: "#617c98",
    darkPrimary: "#83c5be",
    darkSecondary: "#b0e0da",
  },
  eng_Latn: {
    lightPrimary: "#3b5284",
    lightSecondary: "#687aa6",
    darkPrimary: "#9bb1f4",
    darkSecondary: "#c4d1fa",
  },
};

export function AudioVisualizer({
  getAnalysers,
  micActive,
  vadSpeaking,
  ttsPlaying,
  activeLang,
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
        // Gentle reactive wireframe-style dual-pulse motion when idle or server-RMS driven
        const synth = vadSpeaking ? Math.min(1, Math.max(0.25, fallbackRms * 6)) : micActive ? 0.12 : 0.04;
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

      const langColors = LANG_PALETTE[activeLang];
      const primary = ttsPlaying
        ? theme === "dark"
          ? "#8cbef2"
          : "#2c5277"
        : theme === "dark"
          ? langColors.darkPrimary
          : langColors.lightPrimary;
      const secondary = ttsPlaying
        ? theme === "dark"
          ? "#b8d7f9"
          : "#5b6e91"
        : theme === "dark"
          ? langColors.darkSecondary
          : langColors.lightSecondary;

      if (mode === "spectrum") {
        // Material capsule equalizer bars matching wireframe silhouette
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
          grad.addColorStop(0, secondary);
          grad.addColorStop(0.5, primary);
          grad.addColorStop(1, secondary);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.roundRect(x, centerY - barH / 2, bw, barH, bw * 0.5);
          ctx.fill();
        }
      } else if (mode === "orb") {
        const cx = w / 2;
        const cy = h / 2;
        const baseR = Math.min(w, h) * 0.22;
        const r = baseR * (1 + bass * 0.42 + beatImpulse * 0.16);

        const grad = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 2.2);
        grad.addColorStop(0, `${secondary}77`);
        grad.addColorStop(0.55, `${primary}28`);
        grad.addColorStop(1, "transparent");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 2.2, 0, Math.PI * 2);
        ctx.fill();

        const bars = 40;
        ctx.lineCap = "round";
        for (let i = 0; i < bars; i++) {
          const angle = (i / bars) * Math.PI * 2 + phase * 0.25;
          const mag = (freqBuf[i % 40]! / 255) * (baseR * 0.95);
          ctx.strokeStyle = i % 2 === 0 ? secondary : primary;
          ctx.lineWidth = 3 * dpr;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(angle) * (r * 0.9), cy + Math.sin(angle) * (r * 0.9));
          ctx.lineTo(
            cx + Math.cos(angle) * (r * 0.96 + mag),
            cy + Math.sin(angle) * (r * 0.96 + mag)
          );
          ctx.stroke();
        }

        ctx.fillStyle = primary;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
        ctx.fill();
      } else {
        for (let layer = 0; layer < 2; layer++) {
          ctx.beginPath();
          ctx.lineWidth = (layer === 0 ? 3 : 1.8) * dpr;
          ctx.strokeStyle = layer === 0 ? primary : `${secondary}99`;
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
  }, [getAnalysers, micActive, vadSpeaking, ttsPlaying, activeLang, theme, fallbackRms, mode]);

  const statusText = ttsPlaying
    ? "AI Voice · Synthesizing"
    : micActive
      ? vadSpeaking
        ? "User Voice · Reactive Beat"
        : "Mic Armed · Listening"
      : "AI Voice · Reactive Beat";

  return (
    <div className="visualizer-card">
      <div className="visualizer-header">
        <div className="visualizer-status">
          <span
            className={`pulse-dot ${
              ttsPlaying ? "ai" : micActive && vadSpeaking ? "speaking" : micActive ? "armed" : ""
            }`}
          />
          <span>{statusText}</span>
          {bands.beat && <span className="m3-badge primary">BEAT</span>}
        </div>

        <div className="visualizer-controls">
          <span className="pcm-label mono">
            16kHz PCM{micActive || ttsPlaying ? ` · B:${bands.bass}%` : ""}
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
