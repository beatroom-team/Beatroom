import { useEffect, useState } from "react";
import { cx } from "./cx";

/** Formats remaining ms as m:ss, rounding up so "0:00" shows only when time is up. */
export function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export interface CountdownProps {
  /** Server timestamp (ms) when the phase ends (plan §8). */
  endsAt: number;
  /** Current time on the server clock, i.e. Date.now() corrected by the measured offset. */
  now: () => number;
  label: string;
  /** Below this many ms the timer turns urgent. */
  urgentBelowMs?: number;
  /** Re-render interval in ms. This is a game timer, not musical timing. */
  tickMs?: number;
  className?: string;
}

/** Phase countdown (build timer, voting, chaos rounds). */
export function Countdown({
  endsAt,
  now,
  label,
  urgentBelowMs = 10_000,
  tickMs = 250,
  className,
}: CountdownProps) {
  const [remaining, setRemaining] = useState(() => endsAt - now());

  useEffect(() => {
    setRemaining(endsAt - now());
    const timer = setInterval(() => setRemaining(endsAt - now()), tickMs);
    return () => clearInterval(timer);
  }, [endsAt, now, tickMs]);

  const urgent = remaining > 0 && remaining < urgentBelowMs;

  return (
    <div
      role="timer"
      aria-label={label}
      className={cx(
        "inline-flex items-baseline gap-2 rounded-control bg-surface-800 px-3 py-1.5",
        className,
      )}
    >
      <span className="text-xs font-medium tracking-wide text-ink-subtle uppercase">{label}</span>
      <span
        className={cx(
          "font-mono text-2xl font-semibold tabular-nums transition-colors duration-200",
          urgent ? "text-danger motion-safe:animate-pulse" : "text-ink",
        )}
      >
        {formatRemaining(remaining)}
      </span>
    </div>
  );
}
