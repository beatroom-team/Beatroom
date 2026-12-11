import { motion } from "framer-motion";
import { memo } from "react";
import { cx } from "../ui/cx";
import { MOTION_MAX_S } from "../ui/tokens";
import { isBeatStart } from "./gridNav";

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
}: StepCellProps) {
  const on = color !== null;

  return (
    <div role="gridcell" className={cx(isBeatStart(step) && step > 0 && "ml-1.5")}>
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
          "relative block size-cell overflow-hidden rounded-cell transition-[background-color,box-shadow] duration-100",
          isBeatStart(step) ? "bg-surface-700" : "bg-surface-800",
          !readOnly && "hover:bg-surface-600",
          readOnly && "cursor-default",
          current && "ring-2 ring-accent/80 ring-inset",
        )}
      >
        <motion.span
          aria-hidden
          className="absolute inset-1 rounded-[calc(var(--radius-cell)-2px)]"
          // Lit steps are the one place that glows (docs/visual-direction.md §1).
          style={{
            backgroundColor: color ?? "transparent",
            boxShadow: color ? `0 0 12px -2px ${color}` : undefined,
          }}
          initial={false}
          animate={{ scale: on ? 1 : 0.4, opacity: on ? 1 : 0 }}
          transition={{ duration: MOTION_MAX_S * 0.5, ease: [0.2, 0.8, 0.2, 1] }}
        />
        {current && <span aria-hidden className="absolute inset-0 bg-accent/10" />}
      </button>
    </div>
  );
});
