import { useId } from "react";
import { cx } from "./cx";

export interface SliderProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Formats the visible value, e.g. `(v) => `${v} BPM``. */
  format?: (value: number) => string;
  disabled?: boolean;
  className?: string;
}

/** Horizontal slider built on a native range input, so keyboard and screen readers work for free. */
export function Slider({
  label,
  value,
  onChange,
  min = 0,
  max = 1,
  step = 0.01,
  format = String,
  disabled,
  className,
}: SliderProps) {
  const id = useId();
  const percent = ((value - min) / (max - min)) * 100;

  return (
    <div className={cx("flex flex-col", className)}>
      <div className="flex items-baseline justify-between text-sm">
        <label htmlFor={id} className="font-medium text-ink-muted">
          {label}
        </label>
        <output htmlFor={id} className="font-mono text-ink">
          {format(value)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={format(value)}
        onChange={(event) => onChange(Number(event.target.value))}
        // 24 px tall to grab (WCAG 2.5.8); only the 8 px in the middle are painted.
        className="h-6 w-full cursor-pointer appearance-none accent-accent disabled:opacity-40"
        style={{
          background: `linear-gradient(to right, var(--color-accent) ${percent}%, var(--color-surface-600) ${percent}%) center / 100% 8px no-repeat`,
        }}
      />
    </div>
  );
}
