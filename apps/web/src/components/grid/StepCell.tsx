import { motion } from "framer-motion";
import { memo } from "react";
import { cx } from "../ui/cx";
import { MOTION_MAX_S } from "../ui/tokens";
import { isBarStart, isBeatStart, isOddBeat } from "./gridNav";

export interface StepCellProps {
  row: number;
  step: number;
  /** Accessible name, e.g. "Kick, step 5". */
  label: string;
  /** Author's color when the step is on, null when off. */
  color: string | null;
  /** The playhead is on this step. */
  current: boolean;
  /** Roving tabindex: only one cell in the grid is in the tab order. */
  tabbable: boolean;
  readOnly: boolean;
  onToggle: (row: number, step: number) => void;
  /** "pad": a channel-rack step button. "roll": a piano-roll cell that holds a note bar. */
  variant?: "pad" | "roll";
}

/**
 * One step button. Memoized: with stable `onToggle`, a toggle or playhead move
 * re-renders only the cells whose props changed.
 */
export const StepCell = memo(function StepCell({
  row,
  step,
  label,
  color,
  current,
  tabbable,
  readOnly,
  onToggle,
  variant = "pad",
}: StepCellProps) {
  const on = color !== null;
  const odd = isOddBeat(step);
  const pad = variant === "pad";

  return (
    <div
      role="gridcell"
      // Beats get a small gap; the second bar a wider one, so the two bars read apart.
      className={cx(pad && isBeatStart(step) && step > 0 && (isBarStart(step) ? "ml-4" : "ml-1.5"))}
    >
      <button
        type="button"
        aria-label={label}
        aria-pressed={on}
        aria-disabled={readOnly || undefined}
        aria-current={current ? "step" : undefined}
        tabIndex={tabbable ? 0 : -1}
        data-row={row}
        data-step={step}
        onClick={() => {
          if (!readOnly) onToggle(row, step);
        }}
        className={cx(
          "relative block size-cell overflow-hidden transition-[background-color,box-shadow,filter] duration-100",
          pad
            ? cx(
                // A raised rubber pad: lit from above, shadowed below. Beats alternate
                // between a warm grey and a terracotta-tinted grey, like a channel rack.
                "w-[calc(var(--spacing-cell)*0.72)] rounded-[3px] border border-black/50",
                "shadow-[inset_0_1px_0_rgb(255_255_255/0.12),inset_0_-3px_0_rgb(0_0_0/0.35),0_1px_0_rgb(0_0_0/0.5)]",
                odd ? "bg-[#4a302a]" : "bg-[#3b3733]",
                !readOnly && "hover:brightness-125",
              )
            : cx(
                // A piano-roll cell: flat, with faint lines between steps and beats.
                "h-[calc(var(--spacing-cell)*0.66)] rounded-none border-r border-b border-black/40",
                odd ? "bg-surface-700" : "bg-surface-600/70",
                isBeatStart(step) && "border-l border-l-black/70",
                isBarStart(step) && "border-l-4",
                !readOnly && "hover:bg-surface-600",
              ),
          // Touch never paints (usePaintStroke): a swipe in any direction scrolls the grid
          // or the page, a pinch zooms, and a tap toggles with no double-tap delay.
          "touch-manipulation",
          // Above its neighbours, or they paint over the focus ring (#61).
          "focus-visible:z-10",
          readOnly && "cursor-default",
          current && (pad ? "brightness-150" : "bg-surface-600"),
        )}
      >
        <motion.span
          aria-hidden
          className={cx(
            "absolute",
            pad
              ? "inset-[3px] rounded-[2px]"
              : "inset-x-px inset-y-[3px] rounded-[2px] border-l-4 border-black/30",
          )}
          // Lit steps are the one place that glows (docs/visual-direction.md §1).
          style={{
            backgroundColor: color ?? "transparent",
            backgroundImage: color
              ? "linear-gradient(to bottom, rgb(255 255 255 / 0.35), transparent 45%, rgb(0 0 0 / 0.2))"
              : undefined,
            boxShadow: color ? `0 0 12px -2px ${color}` : undefined,
          }}
          initial={false}
          animate={
            pad
              ? { scale: on ? 1 : 0.5, opacity: on ? 1 : 0 }
              : { scaleX: on ? 1 : 0, opacity: on ? 1 : 0 }
          }
          transition={{ duration: MOTION_MAX_S * 0.5, ease: [0.2, 0.8, 0.2, 1] }}
        />
        {current && (
          <span
            aria-hidden
            className={cx(
              "absolute inset-x-0 bottom-0 h-[3px] bg-brass",
              !pad && "top-0 bottom-auto h-[2px]",
            )}
          />
        )}
      </button>
    </div>
  );
});
