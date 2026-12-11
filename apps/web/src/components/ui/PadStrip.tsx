import { PLAYER_COLORS } from "./tokens";

/** A four-on-the-floor-ish pattern: which of the 16 pads are lit, and by which seat. */
const PATTERN: (number | null)[] = [
  0,
  null,
  2,
  null,
  1,
  null,
  null,
  3,
  0,
  null,
  2,
  null,
  1,
  3,
  null,
  null,
];

/**
 * Beatroom's signature: one bar of 16 pads, a few lit in the player colors, like the grid
 * itself (docs/visual-direction.md §1). Decorative only.
 */
export function PadStrip({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`flex gap-1 ${className ?? ""}`}>
      {PATTERN.map((seat, i) => {
        const color = seat === null ? null : PLAYER_COLORS[seat];
        return (
          <span
            key={i}
            className={`h-2 w-4 rounded-[2px] sm:w-5 ${i % 4 === 0 && !color ? "bg-surface-600" : "bg-surface-700"}`}
            style={color ? { background: color, boxShadow: `0 0 10px -2px ${color}` } : undefined}
          />
        );
      })}
    </div>
  );
}
