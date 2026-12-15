import { useId, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { cx } from "./cx";
import { valueForDrag, valueForKey } from "./range";

/** Pixels of horizontal drag to sweep the full range. */
const DRAG_PX = 160;
/** The knob arc spans 270°, from -135° (min) to +135° (max). */
const SWEEP_DEG = 270;

export interface KnobProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  format?: (value: number) => string;
  disabled?: boolean;
  className?: string;
}

/**
 * Rotary knob for effect parameters (WAI-ARIA slider). Drag left/right, or use
 * arrows, PageUp/PageDown, Home and End. Dragging is horizontal so a vertical swipe
 * over a knob still scrolls the page on touch screens.
 */
export function Knob({
  label,
  value,
  onChange,
  min = 0,
  max = 1,
  step = 0.01,
  format = String,
  disabled,
  className,
}: KnobProps) {
  const labelId = useId();
  const drag = useRef<{ x: number; value: number } | null>(null);
  const range = { min, max, step };
  const fraction = (value - min) / (max - min);
  const angle = -SWEEP_DEG / 2 + fraction * SWEEP_DEG;

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    const next = valueForKey(event.key, value, range);
    if (next === null) return;
    event.preventDefault();
    if (next !== value) onChange(next);
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, value };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const dx = event.clientX - drag.current.x;
    const next = valueForDrag(drag.current.value, dx, range, DRAG_PX);
    if (next !== value) onChange(next);
  }

  function endDrag() {
    drag.current = null;
  }

  return (
    <div className={cx("inline-flex flex-col items-center gap-1.5", className)}>
      <div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-labelledby={labelId}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={format(value)}
        aria-disabled={disabled || undefined}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className={cx(
          "relative size-12 touch-pan-y rounded-full bg-surface-700 shadow-panel select-none",
          disabled ? "opacity-40" : "cursor-ew-resize",
        )}
        style={{
          background: `conic-gradient(from ${-SWEEP_DEG / 2}deg, var(--color-accent) ${fraction * SWEEP_DEG}deg, var(--color-surface-600) 0 ${SWEEP_DEG}deg, transparent 0)`,
        }}
      >
        <div className="absolute inset-1.5 rounded-full bg-surface-800" />
        <div
          aria-hidden
          className="absolute inset-0 transition-transform duration-75"
          style={{ transform: `rotate(${angle}deg)` }}
        >
          <div className="mx-auto mt-2 h-3 w-0.5 rounded-full bg-ink" />
        </div>
      </div>
      <span id={labelId} className="text-xs font-medium text-ink-muted">
        {label}
      </span>
      <span aria-hidden className="font-mono text-xs text-ink">
        {format(value)}
      </span>
    </div>
  );
}
