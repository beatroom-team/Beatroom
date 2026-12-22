import type { CSSProperties } from "react";
import { PLAYER_COLORS } from "../components/ui/tokens";
import { cx } from "../components/ui/cx";

/** Tiers from the bottom up, so each one hangs over the one below. */
const TIERS = [
  { top: 118, bottom: 218, half: 78, fill: "#223a30" },
  { top: 72, bottom: 164, half: 60, fill: "#294539" },
  { top: 30, bottom: 110, half: 42, fill: "#315143" },
] as const;

/** One light per step of a bar, strung in four rows of four from the top down. */
const LIGHTS = [
  [82, 62],
  [94, 68],
  [106, 70],
  [118, 66],
  [64, 104],
  [84, 113],
  [106, 115],
  [128, 108],
  [54, 150],
  [80, 162],
  [110, 164],
  [142, 154],
  [40, 198],
  [76, 208],
  [116, 210],
  [156, 201],
] as const;

/** Little records instead of baubles. */
const RECORDS = [
  [98, 92, 8],
  [68, 134, 9],
  [122, 138, 9],
  [58, 180, 10],
  [98, 186, 11],
  [138, 182, 10],
] as const;

function tierPath({ top, bottom, half }: (typeof TIERS)[number]): string {
  const x = 100;
  return [
    `M${x} ${top}`,
    `Q${x + half * 0.35} ${bottom - 34} ${x + half} ${bottom - 8}`,
    `Q${x + half * 0.7} ${bottom + 2} ${x + half * 0.5} ${bottom - 3}`,
    `Q${x + half * 0.25} ${bottom + 9} ${x} ${bottom + 2}`,
    `Q${x - half * 0.25} ${bottom + 9} ${x - half * 0.5} ${bottom - 3}`,
    `Q${x - half * 0.7} ${bottom + 2} ${x - half} ${bottom - 8}`,
    `Q${x - half * 0.35} ${bottom - 34} ${x} ${top}Z`,
  ].join(" ");
}

/**
 * A Christmas tree for the landing page, drawn in SVG. Its sixteen lights are a bar of
 * sixteen steps in the four player colors, and light up in order like the groovebox's
 * playhead. With reduced motion they all stay lit.
 */
export function ChristmasTree({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 200 256"
      aria-hidden
      data-testid="christmas-tree"
      className={cx("pointer-events-none", className)}
    >
      <rect x="90" y="212" width="20" height="44" fill="#3d2718" />
      {TIERS.map((tier) => (
        <path key={tier.top} d={tierPath(tier)} fill={tier.fill} />
      ))}
      {/* Snow caught on the tips of the branches. */}
      {TIERS.flatMap(({ top, bottom, half }) =>
        [-1, 1].map((side) => (
          <path
            key={`${top}${side}`}
            d={`M${100 + side * half} ${bottom - 8} Q${100 + side * half * 0.68} ${bottom - 18} ${100 + side * half * 0.46} ${bottom - 34} Q${100 + side * half * 0.62} ${bottom - 12} ${100 + side * half} ${bottom - 8}Z`}
            fill="#f4efe6"
            opacity="0.9"
          />
        )),
      )}
      {RECORDS.map(([x, y, r], i) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r={r} fill="#0b0b0c" />
          <circle cx={x} cy={y} r={r * 0.72} fill="none" stroke="#efe8da" strokeOpacity="0.18" />
          <circle cx={x} cy={y} r={r * 0.4} fill={i % 2 ? "#c9a36b" : "#c8674a"} />
          <circle cx={x} cy={y} r={r * 0.1} fill="#0b0b0c" />
        </g>
      ))}
      {LIGHTS.map(([x, y], step) => (
        <g key={step} fill={PLAYER_COLORS[step % PLAYER_COLORS.length]}>
          <circle cx={x} cy={y} r="2.6" opacity="0.4" />
          <g className="landing-tree-light" style={{ "--step": step } as CSSProperties}>
            <circle cx={x} cy={y} r="7" opacity="0.3" />
            <circle cx={x} cy={y} r="3" />
          </g>
        </g>
      ))}
      <path
        d="M100 6 L105.3 21.7 L121.9 21.9 L108.6 31.8 L113.5 47.6 L100 38 L86.5 47.6 L91.4 31.8 L78.1 21.9 L94.7 21.7Z"
        fill="#c9a36b"
      />
    </svg>
  );
}
