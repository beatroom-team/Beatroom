import { cx } from "../components/ui/cx";

const PANEL_COLS = 9;
const PANEL_ROWS = 3;
const FADERS = 24;

/** A speaker cabinet: a woofer, a tweeter and a thin rim of light. */
function Speaker({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  const cx_ = x + w / 2;
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx="10" fill="#141210" />
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx="10"
        fill="none"
        stroke="#e9dfc9"
        strokeOpacity="0.08"
      />
      <circle
        cx={cx_}
        cy={y + h * 0.32}
        r={w * 0.16}
        fill="#0a0908"
        stroke="#c9a36b"
        strokeOpacity="0.35"
      />
      <circle
        cx={cx_}
        cy={y + h * 0.68}
        r={w * 0.34}
        fill="#0a0908"
        stroke="#c9a36b"
        strokeOpacity="0.3"
      />
      <circle cx={cx_} cy={y + h * 0.68} r={w * 0.12} fill="#2b2622" />
    </g>
  );
}

/**
 * A music studio at night, drawn in SVG so there is no image to fetch or license: acoustic
 * panels, monitors with waveforms, speakers, a mixing desk with lit faders and warm lamps.
 * Blurred and darkened behind the landing page, so it reads as a room, not as detail.
 */
export function StudioBackdrop({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cx("pointer-events-none overflow-hidden bg-black", className)}>
      <svg
        viewBox="0 0 1600 900"
        preserveAspectRatio="xMidYMid slice"
        className="size-full scale-110 blur-[14px] saturate-[1.15]"
      >
        <defs>
          <radialGradient id="studio-lamp-l" cx="0.2" cy="0.25" r="0.45">
            <stop offset="0" stopColor="#c8674a" stopOpacity="0.7" />
            <stop offset="1" stopColor="#c8674a" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="studio-lamp-r" cx="0.82" cy="0.3" r="0.4">
            <stop offset="0" stopColor="#c9a36b" stopOpacity="0.65" />
            <stop offset="1" stopColor="#c9a36b" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="studio-desk" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2a241f" />
            <stop offset="1" stopColor="#0d0b0a" />
          </linearGradient>
        </defs>

        <rect width="1600" height="900" fill="#050505" />
        {/* Acoustic panels on the back wall. */}
        {Array.from({ length: PANEL_ROWS * PANEL_COLS }, (_, i) => {
          const col = i % PANEL_COLS;
          const row = Math.floor(i / PANEL_COLS);
          return (
            <rect
              key={i}
              x={80 + col * 160}
              y={60 + row * 130}
              width="140"
              height="110"
              rx="6"
              fill={(col + row) % 2 ? "#17130f" : "#1d1813"}
            />
          );
        })}
        <rect width="1600" height="900" fill="url(#studio-lamp-l)" />
        <rect width="1600" height="900" fill="url(#studio-lamp-r)" />
        {/* A neon strip along the ceiling. */}
        <rect x="200" y="30" width="1200" height="6" rx="3" fill="#8fb3a0" opacity="0.6" />

        {/* Monitors above the desk, with a waveform each. */}
        {[520, 820].map((x, i) => (
          <g key={x}>
            <rect
              x={x}
              y="300"
              width="260"
              height="160"
              rx="8"
              fill="#0b0d0e"
              stroke="#e9dfc9"
              strokeOpacity="0.12"
            />
            <path
              d={`M${x + 16} 380 ${Array.from({ length: 22 }, (_, k) => `L${x + 16 + k * 10.5} ${380 + Math.sin(k * (1.3 + i)) * (18 + (k % 5) * 6)}`).join(" ")}`}
              fill="none"
              stroke={i ? "#c9a36b" : "#8fb3a0"}
              strokeWidth="3"
            />
            <rect x={x + 120} y="460" width="20" height="40" fill="#141210" />
          </g>
        ))}

        <Speaker x={300} y={300} w={150} h={240} />
        <Speaker x={1150} y={300} w={150} h={240} />

        {/* The mixing desk, faders lit in the studio palette. */}
        <path d="M120 900 L330 560 L1270 560 L1480 900 Z" fill="url(#studio-desk)" />
        {Array.from({ length: FADERS }, (_, i) => {
          const x = 380 + i * 36;
          const lit = ["#c8674a", "#8fb3a0", "#c9a36b", "#e9dfc9"][i % 4];
          return (
            <g key={i}>
              <rect x={x} y="600" width="6" height="110" rx="3" fill="#0a0908" />
              <rect
                x={x - 6}
                y={620 + ((i * 37) % 70)}
                width="18"
                height="12"
                rx="2"
                fill="#3b3733"
              />
              <circle cx={x + 3} cy="585" r="5" fill={lit} opacity={i % 3 ? 0.9 : 0.4} />
            </g>
          );
        })}
      </svg>
      {/* The blur layer: darken the room and fade it into black at the edges. */}
      <div className="absolute inset-0 bg-black/30" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgb(0_0_0/0.7)_100%)]" />
    </div>
  );
}
