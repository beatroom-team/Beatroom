import { useId, useState, type KeyboardEvent } from "react";
import { cx } from "../ui/cx";
import { BPM_MAX, BPM_MIN, clampBpm } from "../tracks/mix";

export interface BpmInputProps {
  bpm: number;
  onChange: (bpm: number) => void;
  disabled?: boolean;
  className?: string;
}

const stepButton =
  "flex size-8 items-center justify-center rounded-control bg-surface-700 text-ink hover:bg-surface-600 disabled:opacity-40";

/**
 * BPM field limited to 60–180. Typing is local until Enter or blur commits it, so one
 * edit sends one `set-bpm`, not one per keystroke. Escape reverts.
 */
export function BpmInput({ bpm, onChange, disabled, className }: BpmInputProps) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);

  /** Empty or non-numeric text reverts to the current BPM. */
  function commit(raw: string | number) {
    setDraft(null);
    if (typeof raw === "string" && raw.trim() === "") return;
    const next = clampBpm(Number(raw));
    if (next !== null && next !== bpm) onChange(next);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      commit(event.currentTarget.value);
    } else if (event.key === "Escape") {
      setDraft(null);
    }
  }

  return (
    <div className={cx("flex items-center gap-2", className)}>
      <label htmlFor={id} className="text-xs font-medium tracking-wide text-ink-subtle uppercase">
        BPM
      </label>
      <button
        type="button"
        aria-label="Decrease BPM"
        className={stepButton}
        disabled={disabled || bpm <= BPM_MIN}
        onClick={() => commit(bpm - 1)}
      >
        −
      </button>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={BPM_MIN}
        max={BPM_MAX}
        step={1}
        disabled={disabled}
        value={draft ?? String(bpm)}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => {
          if (draft !== null) commit(event.target.value);
        }}
        onKeyDown={onKeyDown}
        className="h-10 w-16 rounded-control border border-surface-600 bg-surface-900 text-center font-mono text-lg text-ink tabular-nums [appearance:textfield] disabled:opacity-40 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button
        type="button"
        aria-label="Increase BPM"
        className={stepButton}
        disabled={disabled || bpm >= BPM_MAX}
        onClick={() => commit(bpm + 1)}
      >
        +
      </button>
    </div>
  );
}
