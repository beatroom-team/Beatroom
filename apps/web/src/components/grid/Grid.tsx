import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { cx } from "../ui/cx";
import { paintStep, pathTo, startStroke, type Stroke } from "./gridPaint";
import { nextCell, type CellPos } from "./gridNav";
import { TrackRow, type GridTrack } from "./TrackRow";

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
  trackName?: (trackId: string) => string;
  className?: string;
}

/**
 * The 16-step sequencer grid (plan §2). Presentational: the room store and audio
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
  trackName = defaultTrackName,
  className,
}: GridProps) {
  const rootRef = useRef<HTMLDivElement>(null);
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

  // A press toggles its step itself; the click that follows the same press is skipped.
  const stroke = useRef<Stroke | null>(null);
  const pressedKey = useRef<string | null>(null);

  const toggleAt = useCallback((row: number, step: number) => {
    if (pressedKey.current === `${row}:${step}`) {
      pressedKey.current = null;
      return;
    }
    const track = latest.current.tracks[row];
    if (track) latest.current.onToggle(track.id, step);
  }, []);

  // Releasing anywhere, even outside the grid or the window, ends the stroke.
  useEffect(() => {
    const end = () => {
      stroke.current = null;
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, []);

  /** The step button of this grid under `target`, editable or not. */
  function cellAt(target: EventTarget | null): { row: number; step: number } | null {
    if (!(target instanceof Element)) return null;
    const button = target.closest<HTMLElement>("[data-row][data-step]");
    if (!button || !rootRef.current?.contains(button)) return null;
    return { row: Number(button.dataset.row), step: Number(button.dataset.step) };
  }

  /** (row, step) if it can be edited, with whether it is on. Locked rows can't. */
  function editable(row: number, step: number) {
    const track = latest.current.tracks[row];
    if (readOnly || !track || track.locked || step < 0 || step >= track.pattern.length) {
      return null;
    }
    return { row, step, trackId: track.id, isOn: track.pattern[step] != null };
  }

  function stepAt(target: EventTarget | null) {
    const cell = cellAt(target);
    return cell ? editable(cell.row, cell.step) : null;
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    pressedKey.current = null;
    if (readOnly || event.button !== 0) return;
    const hit = stepAt(event.target);
    if (!hit) return;
    stroke.current = startStroke(hit.row, hit.step, hit.isOn);
    pressedKey.current = `${hit.row}:${hit.step}`;
    latest.current.onToggle(hit.trackId, hit.step);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const current = stroke.current;
    if (!current) return;
    if (event.buttons === 0) {
      // Released somewhere we never heard about.
      stroke.current = null;
      return;
    }
    // Touch keeps sending events to the pressed button: ask what is under the finger.
    const under =
      typeof document.elementFromPoint === "function"
        ? (document.elementFromPoint(event.clientX, event.clientY) ?? event.target)
        : event.target;
    const cell = cellAt(under);
    if (!cell) return;
    // Every step between the last one seen and this one, so a fast swipe misses none.
    for (const { row, step } of pathTo(current, cell.row, cell.step)) {
      const hit = editable(row, step);
      if (hit && paintStep(current, row, step, hit.isOn)) {
        latest.current.onToggle(hit.trackId, step);
      }
    }
  }

  function focusCell(pos: CellPos) {
    setFocus(pos);
    rootRef.current
      ?.querySelector<HTMLButtonElement>(`[data-row="${pos.row}"][data-step="${pos.col}"]`)
      ?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // Space/Enter clicks come from the keyboard, never from an earlier press.
    pressedKey.current = null;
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
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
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
