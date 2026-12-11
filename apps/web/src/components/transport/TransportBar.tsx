import { useEffect, useRef } from "react";
import { cx } from "../ui/cx";
import { BpmInput } from "./BpmInput";
import { canUseSpaceShortcut } from "./shortcuts";

/** Transport states from plan §6.8. */
export type TransportStatus = "stopped" | "scheduled" | "playing";

const statusText: Record<TransportStatus, string> = {
  stopped: "Stopped",
  scheduled: "Starting…",
  playing: "Playing",
};

export interface TransportBarProps {
  status: TransportStatus;
  bpm: number;
  /** Intent only: the store sends `play` and the server schedules the start. */
  onPlay: () => void;
  onStop: () => void;
  onBpmChange: (bpm: number) => void;
  /** Spectators: show status and BPM, hide the controls. */
  readOnly?: boolean;
  /** Toggle play with Space anywhere on the page that doesn't use Space itself. */
  spaceShortcut?: boolean;
  className?: string;
}

/**
 * Play/stop and BPM (#16). Presentational: no Tone.js here. The room store turns
 * these callbacks into `play` / `stop` / `set-bpm` intents.
 */
export function TransportBar({
  status,
  bpm,
  onPlay,
  onStop,
  onBpmChange,
  readOnly = false,
  spaceShortcut = true,
  className,
}: TransportBarProps) {
  const running = status !== "stopped";
  const toggle = running ? onStop : onPlay;

  // Read the latest toggle from the window listener without re-subscribing.
  const toggleRef = useRef(toggle);
  useEffect(() => {
    toggleRef.current = toggle;
  });

  useEffect(() => {
    if (readOnly || !spaceShortcut) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== " " || event.repeat || event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (!canUseSpaceShortcut(event.target)) return;
      event.preventDefault();
      toggleRef.current();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [readOnly, spaceShortcut]);

  return (
    <div
      role="toolbar"
      aria-label="Transport"
      className={cx(
        "flex flex-wrap items-center gap-4 rounded-panel bg-surface-900 px-4 py-3 shadow-panel",
        className,
      )}
    >
      {!readOnly && (
        <button
          type="button"
          aria-label={running ? "Stop" : "Play"}
          aria-keyshortcuts={spaceShortcut ? "Space" : undefined}
          onClick={toggle}
          className={cx(
            "flex size-12 items-center justify-center rounded-full transition-[background-color,transform] duration-150 active:scale-95",
            running
              ? "bg-surface-700 text-ink hover:bg-surface-600"
              : "bg-accent text-surface-950 hover:bg-accent-strong",
          )}
        >
          {running ? (
            <svg aria-hidden viewBox="0 0 24 24" className="size-5 fill-current">
              <rect x="6" y="6" width="12" height="12" rx="2" />
            </svg>
          ) : (
            <svg aria-hidden viewBox="0 0 24 24" className="ml-0.5 size-5 fill-current">
              <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
            </svg>
          )}
        </button>
      )}

      <p role="status" className="flex min-w-24 items-center gap-2 text-sm text-ink-muted">
        <span
          aria-hidden
          className={cx(
            "size-2 rounded-full",
            status === "playing" && "bg-success motion-safe:animate-pulse",
            status === "scheduled" && "bg-warning",
            status === "stopped" && "bg-ink-subtle",
          )}
        />
        {statusText[status]}
      </p>

      {readOnly ? (
        <p className="font-mono text-lg text-ink tabular-nums">
          {bpm} <span className="text-xs text-ink-subtle">BPM</span>
        </p>
      ) : (
        <BpmInput bpm={bpm} onChange={onBpmChange} />
      )}
    </div>
  );
}
