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
import { cx } from "../ui/cx";
import { ROLL_PITCHES, isOctaveStart, rowAuthors, rowName } from "./rollRows";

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

/** One pitch: a white piano key as the header, then 16 step cells. */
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
      className={cx("flex w-max items-center gap-1", octave && "mb-1")}
    >
      <div
        role="rowheader"
        className={cx(
          // Every row is a white key: the roll is locked to C major (plan §2.4).
          "flex h-cell w-20 shrink-0 items-center justify-end rounded-r-cell bg-ink/90 pr-2 font-mono text-xs text-surface-900",
          octave ? "font-bold" : "text-surface-900/75",
        )}
      >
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
        />
      ))}
    </div>
  );
});

/**
 * The keys piano roll (plan §2.4): C major from B4 at the top to C3 at the bottom, 16 steps,
 * styled like the drum grid. Presentational: the room store feeds `notes`, toggles go out
 * through `onToggle`. Keyboard: arrows move, Home/End jump within a row, Space/Enter toggles.
 */
export function PianoRoll({
  label,
  notes,
  colorFor,
  playheadStep,
  onToggle,
  onPreview,
  readOnly = false,
  muted = false,
  className,
}: PianoRollProps) {
  const rootRef = useRef<HTMLDivElement>(null);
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

  const toggleAt = useCallback((row: number, step: number) => {
    const target = latest.current.rows[row];
    if (!target) return;
    latest.current.onToggle(step, target.pitch);
    if (target.authors[step] === null) latest.current.onPreview?.(target.pitch);
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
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
      className={cx(
        "flex max-w-full flex-col gap-1 overflow-x-auto p-1",
        muted && "opacity-40",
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
