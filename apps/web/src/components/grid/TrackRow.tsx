import { memo } from "react";
import { cx } from "../ui/cx";
import { StepCell } from "./StepCell";

/** The parts of a track (plan §9.1 `Track`) the grid needs. */
export interface GridTrack {
  id: string;
  /** Length 16: the userId who placed each step, or null. */
  pattern: readonly (string | null)[];
  muted?: boolean;
}

export interface TrackRowProps {
  row: number;
  track: GridTrack;
  name: string;
  colorFor: (userId: string) => string;
  /** Playhead step, or null when stopped. */
  playheadStep: number | null;
  /** Step that holds the grid's roving focus, if it is in this row. */
  focusStep: number | null;
  readOnly: boolean;
  onToggle: (row: number, step: number) => void;
}

export const TrackRow = memo(function TrackRow({
  row,
  track,
  name,
  colorFor,
  playheadStep,
  focusStep,
  readOnly,
  onToggle,
}: TrackRowProps) {
  return (
    <div role="row" className={cx("flex w-max items-center gap-1", track.muted && "opacity-40")}>
      <div
        role="rowheader"
        aria-label={track.muted ? `${name} (muted)` : undefined}
        className="w-20 shrink-0 truncate pr-2 text-sm font-medium text-ink-muted"
      >
        {name}
      </div>
      {track.pattern.map((author, step) => (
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
