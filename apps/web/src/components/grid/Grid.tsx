import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import { cx } from "../ui/cx";
import { nextCell, type CellPos } from "./gridNav";
import { TrackRow, type GridTrack } from "./TrackRow";
import { useFollowPlayhead } from "./useFollowPlayhead";
import { usePaintStroke } from "./usePaintStroke";

/** "kick" → "Kick". */
function defaultTrackName(trackId: string): string {
  return trackId.charAt(0).toUpperCase() + trackId.slice(1);
}

export interface GridProps {
  /** Accessible name of the grid, e.g. "Main grid" or "Side A". */
  label: string;
  tracks: readonly GridTrack[];
  /** Author color for a step; pass a stable function. */
  colorFor: (userId: string) => string;
  /** Current playhead step from the audio engine, or null when stopped. */
  playheadStep: number | null;
  onToggle: (trackId: string, step: number) => void;
  /** Spectators and locked phases: navigable but not editable. */
  readOnly?: boolean;
  /** Keeps the playing step in view when the grid is wider than its panel (Reveal, #61). */
  followPlayhead?: boolean;
  trackName?: (trackId: string) => string;
  className?: string;
}

/**
 * The 32-step (two-bar) sequencer grid (plan §2). Presentational: the room store and audio
 * engine feed it `tracks` and `playheadStep`; toggles go out through `onToggle`.
 * Keyboard: arrows move, Home/End jump within a row, Space/Enter toggles.
 * Pointer: press and drag to paint several steps in one stroke (gridPaint.ts).
 */
export function Grid({
  label,
  tracks,
  colorFor,
  playheadStep,
  onToggle,
  readOnly = false,
  followPlayhead = false,
  trackName = defaultTrackName,
  className,
}: GridProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  useFollowPlayhead(rootRef, playheadStep, followPlayhead);
  const [savedFocus, setFocus] = useState<CellPos>({ row: 0, col: 0 });
  const cols = tracks[0]?.pattern.length ?? 0;
  // Clamp so one cell stays tabbable if tracks are removed.
  const focus = {
    row: Math.max(0, Math.min(savedFocus.row, tracks.length - 1)),
    col: Math.max(0, Math.min(savedFocus.col, cols - 1)),
  };

  // Keep the latest props for the stable toggle callback, so memoized cells don't re-render.
  const latest = useRef({ tracks, onToggle });
  useEffect(() => {
    latest.current = { tracks, onToggle };
  });

  // Press and drag paints several steps in one stroke (usePaintStroke).
  const paint = usePaintStroke(rootRef, {
    readOnly,
    cellState: (row, step) => {
      const track = tracks[row];
      if (!track || track.locked || step < 0 || step >= track.pattern.length) return null;
      return track.pattern[step] != null;
    },
    toggle: (row, step) => {
      const track = latest.current.tracks[row];
      if (track) latest.current.onToggle(track.id, step);
    },
  });
  const { skipClick } = paint;

  const toggleAt = useCallback(
    (row: number, step: number) => {
      // The press already toggled this step: skip the click that follows it.
      if (skipClick(row, step)) return;
      const track = latest.current.tracks[row];
      if (track) latest.current.onToggle(track.id, step);
    },
    [skipClick],
  );

  function focusCell(pos: CellPos) {
    setFocus(pos);
    rootRef.current
      ?.querySelector<HTMLButtonElement>(`[data-row="${pos.row}"][data-step="${pos.col}"]`)
      ?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // Space/Enter clicks come from the keyboard, never from an earlier press.
    paint.forgetPress();
    const next = nextCell(focus, event.key, tracks.length, cols, event.ctrlKey || event.metaKey);
    if (!next) return;
    event.preventDefault();
    focusCell(next);
  }

  // Clicking or tabbing into a cell moves the roving focus there.
  function onFocus(event: FocusEvent<HTMLDivElement>) {
    const { row, step } = (event.target as HTMLElement).dataset;
    if (row === undefined || step === undefined) return;
    const pos = { row: Number(row), col: Number(step) };
    if (pos.row !== focus.row || pos.col !== focus.col) setFocus(pos);
  }

  return (
    <div
      ref={rootRef}
      role="grid"
      aria-label={label}
      aria-readonly={readOnly || undefined}
      aria-rowcount={tracks.length}
      aria-colcount={cols + 1}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      onPointerDown={paint.onPointerDown}
      onPointerMove={paint.onPointerMove}
      className={cx(
        // The channel rack: a dark, slightly raised panel holding one strip per track.
        "flex max-w-full flex-col gap-1.5 overflow-x-auto select-none rounded-[6px] border border-black/60 bg-[#1d1b19] p-2",
        "shadow-[inset_0_1px_0_rgb(255_255_255/0.05),0_6px_16px_-8px_rgb(0_0_0/0.8)]",
        className,
      )}
    >
      {tracks.map((track, row) => (
        <TrackRow
          key={track.id}
          row={row}
          track={track}
          name={trackName(track.id)}
          colorFor={colorFor}
          playheadStep={playheadStep}
          focusStep={focus.row === row ? focus.col : null}
          readOnly={readOnly}
          onToggle={toggleAt}
        />
      ))}
    </div>
  );
}
