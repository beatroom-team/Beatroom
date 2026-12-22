import { STEPS, type Note } from "@beatroom/shared";
import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import { StepCell } from "../grid/StepCell";
import { nextCell, type CellPos } from "../grid/gridNav";
import { useFollowPlayhead } from "../grid/useFollowPlayhead";
import { usePaintStroke } from "../grid/usePaintStroke";
import { cx } from "../ui/cx";
import { ROLL_PITCHES, blackKeyAbove, isOctaveStart, rowAuthors, rowName } from "./rollRows";

export interface PianoRollProps {
  /** Accessible name, e.g. "Keys" or "Keys, side A". */
  label: string;
  notes: readonly Note[];
  /** Author color for a note; pass a stable function. */
  colorFor: (userId: string) => string;
  /** Current playhead step from the audio engine, or null when stopped. */
  playheadStep: number | null;
  /** Turns the note at (step, pitch) on or off. */
  onToggle: (step: number, pitch: number) => void;
  /** Plays a pitch at once, when a click turns a note on (AudioEngine.previewNote). */
  onPreview?: (pitch: number) => void;
  /** Spectators, the Reveal, and keys owned by someone else in Chaos: navigable only. */
  readOnly?: boolean;
  /** Keeps the playing step in view when the grid is wider than its panel (Reveal, #61). */
  followPlayhead?: boolean;
  /** The keys track is muted: drawn dimmed. */
  muted?: boolean;
  className?: string;
}

const COLS = STEPS;

interface RollRowProps {
  row: number;
  pitch: number;
  authors: readonly (string | null)[];
  colorFor: (userId: string) => string;
  playheadStep: number | null;
  focusStep: number | null;
  readOnly: boolean;
  onToggle: (row: number, step: number) => void;
}

/** One pitch: a 3D white piano key as the header, then one cell per step of the note grid. */
const RollRow = memo(function RollRow({
  row,
  pitch,
  authors,
  colorFor,
  playheadStep,
  focusStep,
  readOnly,
  onToggle,
}: RollRowProps) {
  const name = rowName(pitch);
  const octave = isOctaveStart(pitch);
  return (
    <div
      role="row"
      data-pitch={pitch}
      className={cx("flex w-max items-stretch", octave && "border-b-2 border-black/70")}
    >
      <div
        role="rowheader"
        className={cx(
          // Every row is a white key: the roll is locked to C major (plan §2.4). Shaded
          // like ivory seen from above: lit along the front edge, shadowed at the back.
          "relative flex h-[calc(var(--spacing-cell)*0.66)] w-24 shrink-0 items-center justify-end rounded-r-[4px] pr-2 font-mono text-[11px]",
          "border-y border-r border-black/25 bg-gradient-to-r from-[#bdb5a5] via-[#efe8da] to-[#fbf7ee]",
          "shadow-[inset_-4px_0_0_rgb(255_255_255/0.6),inset_0_-2px_0_rgb(0_0_0/0.12),3px_0_4px_-2px_rgb(0_0_0/0.6)]",
          octave ? "font-bold text-surface-900" : "text-surface-900/75",
        )}
      >
        {blackKeyAbove(pitch) && (
          // The black key between this white key and the next one up: shorter, raised,
          // and glossy, overlapping both rows like a real keyboard.
          <span
            aria-hidden
            className={cx(
              "absolute left-0 top-0 z-10 h-[62%] w-[60%] -translate-y-1/2 rounded-r-[3px]",
              "bg-gradient-to-b from-[#3a3633] via-[#161412] to-[#050404]",
              "shadow-[inset_-3px_0_0_rgb(255_255_255/0.08),inset_0_-3px_0_rgb(255_255_255/0.06),2px_3px_4px_rgb(0_0_0/0.7)]",
            )}
          />
        )}
        {name}
      </div>
      {authors.map((author, step) => (
        <StepCell
          key={step}
          row={row}
          step={step}
          label={`${name}, step ${step + 1}`}
          color={author === null ? null : colorFor(author)}
          current={step === playheadStep}
          tabbable={step === focusStep}
          readOnly={readOnly}
          onToggle={onToggle}
          variant="roll"
        />
      ))}
    </div>
  );
});

/**
 * The keys piano roll (plan §2.4): C major from B4 at the top to C3 at the bottom, 32 steps,
 * styled like the drum grid. Presentational: the room store feeds `notes`, toggles go out
 * through `onToggle`. Keyboard: arrows move, Home/End jump within a row, Space/Enter toggles.
 * Pointer: press and drag paints notes in one stroke, along a pitch or across pitches.
 */
export function PianoRoll({
  label,
  notes,
  colorFor,
  playheadStep,
  onToggle,
  onPreview,
  readOnly = false,
  followPlayhead = false,
  muted = false,
  className,
}: PianoRollProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  useFollowPlayhead(rootRef, playheadStep, followPlayhead);
  const [focus, setFocus] = useState<CellPos>({ row: 0, col: 0 });
  const rows = useMemo(
    () => ROLL_PITCHES.map((pitch) => ({ pitch, authors: rowAuthors(notes, pitch) })),
    [notes],
  );

  // Keep the latest props for the stable toggle callback, so memoized cells don't re-render.
  const latest = useRef({ rows, onToggle, onPreview });
  useEffect(() => {
    latest.current = { rows, onToggle, onPreview };
  });

  /** Toggles (row, step), previewing the pitch when a note turns on. */
  const toggleCell = useCallback((row: number, step: number, wasOn: boolean) => {
    const target = latest.current.rows[row];
    if (!target) return;
    latest.current.onToggle(step, target.pitch);
    if (!wasOn) latest.current.onPreview?.(target.pitch);
  }, []);

  // Press and drag paints several notes in one stroke (usePaintStroke).
  const paint = usePaintStroke(rootRef, {
    readOnly,
    cellState: (row, step) => {
      const target = rows[row];
      if (!target || step < 0 || step >= COLS) return null;
      return target.authors[step] !== null;
    },
    toggle: toggleCell,
  });
  const { skipClick } = paint;

  const toggleAt = useCallback(
    (row: number, step: number) => {
      // The press already toggled this note: skip the click that follows it.
      if (skipClick(row, step)) return;
      const target = latest.current.rows[row];
      if (target) toggleCell(row, step, target.authors[step] !== null);
    },
    [skipClick, toggleCell],
  );

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // Space/Enter clicks come from the keyboard, never from an earlier press.
    paint.forgetPress();
    const next = nextCell(focus, event.key, rows.length, COLS, event.ctrlKey || event.metaKey);
    if (!next) return;
    event.preventDefault();
    setFocus(next);
    rootRef.current
      ?.querySelector<HTMLButtonElement>(`[data-row="${next.row}"][data-step="${next.col}"]`)
      ?.focus();
  }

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
      aria-label={muted ? `${label} (muted)` : label}
      aria-readonly={readOnly || undefined}
      aria-rowcount={rows.length}
      aria-colcount={COLS + 1}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      onPointerDown={paint.onPointerDown}
      onPointerMove={paint.onPointerMove}
      className={cx(
        // A piano-roll window: keyboard on the left, a continuous note grid on the right.
        "flex max-w-full flex-col overflow-x-auto select-none rounded-[6px] border border-black/60 bg-[#1d1b19] p-2",
        "shadow-[inset_0_1px_0_rgb(255_255_255/0.05),0_6px_16px_-8px_rgb(0_0_0/0.8)]",
        muted && "[&_[role=gridcell]]:opacity-40",
        className,
      )}
    >
      {rows.map(({ pitch, authors }, row) => (
        <RollRow
          key={pitch}
          row={row}
          pitch={pitch}
          authors={authors}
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
