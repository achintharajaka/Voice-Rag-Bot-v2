import { useRef, useState, type ReactNode } from "react";
import { RefreshCw, X } from "lucide-react";

/** Animation 03: Rolling number digits staggered 100ms apart */
export function RollingNumber({ value }: { value: number }) {
  const digits = String(Math.max(0, Math.floor(value))).split("");
  return (
    <span className="rolling-num mono" aria-label={String(value)}>
      {digits.map((ch, idx) => {
        const d = Number(ch);
        if (Number.isNaN(d)) return <span key={idx}>{ch}</span>;
        return (
          <span key={`${digits.length}-${idx}`} className="rolling-digit-col">
            <span
              className="rolling-digit-strip"
              style={{
                transform: `translateY(-${d * 10}%)`,
                transitionDelay: `${idx * 100}ms`,
              }}
            >
              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <span key={n} className="rolling-digit-cell">
                  {n}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** Animation 06 & Transition 07: Encircle first (260ms) then draw tick (210ms) = 470ms total */
export function SuccessCheck({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className="success-check-svg"
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        className="success-check-circle"
      />
      <path
        d="M7.5 12.5 L10.6 15.5 L16.8 9"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="success-check-tick"
      />
    </svg>
  );
}

/** Animation 05: Card expand fast first then slow, 350ms */
export function ExpandablePanel({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`expand-shell ${open ? "open" : ""}`} aria-hidden={!open}>
      <div className="expand-inner">{children}</div>
    </div>
  );
}

/** Transition 03: Text state swap */
export function TextSwap({ text }: { text: string }) {
  return (
    <span key={text} className="text-swap">
      {text}
    </span>
  );
}

/** Transition 04: Single-hue geometric confetti burst */
export function ConfettiBurst({ burstKey }: { burstKey: number }) {
  if (burstKey === 0) return null;
  const pieces = [
    { tx: "-28px", ty: "32px" },
    { tx: "-18px", ty: "54px" },
    { tx: "-4px", ty: "42px" },
    { tx: "12px", ty: "58px" },
    { tx: "24px", ty: "36px" },
    { tx: "-36px", ty: "18px" },
    { tx: "8px", ty: "26px" },
    { tx: "32px", ty: "48px" },
    { tx: "-12px", ty: "24px" },
    { tx: "18px", ty: "20px" },
  ];
  return (
    <div key={burstKey} className="confetti-host" aria-hidden="true">
      {pieces.map((p, idx) => (
        <span
          key={idx}
          className="confetti-piece"
          style={
            {
              "--tx": p.tx,
              "--ty": p.ty,
              opacity: idx % 2 === 0 ? 0.9 : 0.65,
              animationDelay: `${idx * 18}ms`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** Transition 01: Subtle pointer-driven 3D perspective tilt */
export function InteractiveTilt({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  return (
    <div
      className={`tilt-shell ${className}`}
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
        const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
        setTilt({
          rx: Number((-ny * 1.8).toFixed(2)),
          ry: Number((nx * 1.8).toFixed(2)),
        });
      }}
      onPointerLeave={() => setTilt({ rx: 0, ry: 0 })}
      style={{
        transform: `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
      }}
    >
      {children}
    </div>
  );
}

/** Animation 02: Pull-to-refresh where finger/pointer moves 100%, list moves 35% */
export function PullToRefreshContainer({
  onRefresh,
  children,
  className = "",
}: {
  onRefresh: () => Promise<void> | void;
  children: ReactNode;
  className?: string;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const startYRef = useRef<number | null>(null);
  const [pullPx, setPullPx] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const listOffset = Number((pullPx * 0.35).toFixed(1));
  const triggered = pullPx >= 72;

  const handlePointerDown = (e: React.PointerEvent) => {
    if (refreshing) return;
    if ((scrollRef.current?.scrollTop ?? 0) <= 0) {
      startYRef.current = e.clientY;
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (startYRef.current === null || refreshing) return;
    if ((scrollRef.current?.scrollTop ?? 0) > 0) {
      startYRef.current = null;
      setPullPx(0);
      return;
    }
    const delta = e.clientY - startYRef.current;
    if (delta > 0) {
      setPullPx(Math.min(120, delta));
    }
  };

  const handlePointerEnd = async () => {
    if (startYRef.current === null) return;
    startYRef.current = null;
    if (triggered && !refreshing) {
      setRefreshing(true);
      setPullPx(72);
      try {
        await onRefresh();
      } finally {
        setRefreshing(false);
        setPullPx(0);
      }
    } else {
      setPullPx(0);
    }
  };

  return (
    <div
      className={`ptr-viewport ${className}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={() => void handlePointerEnd()}
      onPointerCancel={() => void handlePointerEnd()}
    >
      <div
        className="ptr-indicator"
        style={{
          opacity: pullPx > 10 || refreshing ? 1 : 0,
          transform: `translateY(${listOffset}px)`,
        }}
      >
        <RefreshCw size={14} className={refreshing ? "spin-icon" : ""} />
        <span>
          {refreshing
            ? "Refreshing saved items"
            : triggered
              ? "Release to refresh"
              : "Pull down to refresh"}
        </span>
      </div>
      <div
        ref={scrollRef}
        className="ptr-list-layer"
        style={{
          transform: `translateY(${listOffset}px)`,
          transition: startYRef.current === null ? "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)" : "none",
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** Transition 11: Input clear with smooth opacity & scale dissolve */
export function ClearableInput({
  value,
  onChange,
  placeholder,
  className = "",
  ariaLabel,
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div className="input-wrap">
      <input
        className={`m3-input has-clear ${className}`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
      />
      <button
        type="button"
        className={`input-clear-btn ${value.length > 0 ? "visible" : ""}`}
        onClick={() => onChange("")}
        aria-label="Clear input"
        tabIndex={value.length > 0 ? 0 : -1}
      >
        <X size={13} />
      </button>
    </div>
  );
}

/** Transition 20: Custom Material SVG Animated Checkbox */
export function AnimatedCheckbox({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <label className="m3-checkbox-row">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        style={{ position: "absolute", opacity: 0, width: 1, height: 1 }}
      />
      <span className={`m3-checkbox-box ${checked ? "checked" : ""}`} aria-hidden="true">
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
          <path
            d="M3 8.5 L6.5 12 L13 4.5"
            stroke="var(--md-on-primary, #ffffff)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="m3-checkbox-path"
          />
        </svg>
      </span>
      <span>{label}</span>
    </label>
  );
}

/** Transition 12 & 15: Organic Shimmer Skeleton Loader */
export function SkeletonLines({ rows = 3 }: { rows?: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="m3-skeleton"
          style={{
            height: i === 0 ? 22 : 16,
            width: i === rows - 1 ? "64%" : "100%",
          }}
        />
      ))}
    </div>
  );
}

/** Transition 05: Inline SVG Goo Filter definition for smooth pill merging */
export function GooeyFilterDef() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs>
        <filter id="vrag-goo">
          <feGaussianBlur in="SourceGraphic" stdDeviation="4" result="blur" />
          <feColorMatrix
            in="blur"
            mode="matrix"
            values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7"
            result="goo"
          />
          <feBlend in="SourceGraphic" in2="goo" />
        </filter>
      </defs>
    </svg>
  );
}
