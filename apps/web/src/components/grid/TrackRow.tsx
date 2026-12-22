import { memo } from "react";
import { cx } from "../ui/cx";
import { StepCell } from "./StepCell";

/** The parts of a track (plan §9.1 `Track`) the grid needs. */
export interface GridTrack {
  id: string;
  /** Length STEPS (32): the userId who placed each step, or null. */
  pattern: readonly (string | null)[];
  muted?: boolean;
  /** This row only can't be edited (Chaos: someone else's or a frozen track). */
  locked?: boolean;
  /** Color stripe beside the name (Chaos: the owner's color). */
  accent?: string;
  /** Extra words for the row header, e.g. "Ana's" or "frozen". */
  status?: string;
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

function rowLabel(name: string, track: GridTrack): string | undefined {
  const notes = [track.status, track.muted && "muted"].filter(Boolean);
  return notes.length > 0 ? `${name} (${notes.join(", ")})` : undefined;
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
    // Muted: only the steps dim, so the name stays readable (#61).
    <div
      role="row"
      className={cx(
        "flex w-max items-center gap-1",
        track.muted && "[&>[role=gridcell]]:opacity-40",
      )}
    >
      <div
        role="rowheader"
        aria-label={rowLabel(name, track)}
        className={cx(
          "mr-1 flex w-28 shrink-0 items-center gap-2 phone-landscape:w-20",
          track.accent && "rounded-l-[2px] border-l-4 pl-1.5",
        )}
        style={track.accent ? { borderLeftColor: track.accent } : undefined}
      >
        {/* Channel LED: lit while the track plays, dark when muted. */}
        <span
          aria-hidden
          className={cx(
            "size-2.5 shrink-0 rounded-full border border-black/60",
            track.muted ? "bg-surface-600" : "bg-sage shadow-[0_0_6px_rgb(143_179_160/0.8)]",
          )}
        />
        {/* Channel button: a raised name plate, like a channel rack's. */}
        <span
          className={cx(
            "flex h-[calc(var(--spacing-cell)*0.8)] min-w-0 flex-1 items-center truncate rounded-[3px] border border-black/60 px-2",
            "bg-gradient-to-b from-[#4a4641] to-[#2e2b28] text-xs font-semibold tracking-wide text-ink",
            "shadow-[inset_0_1px_0_rgb(255_255_255/0.12)]",
          )}
        >
          {name}
        </span>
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
          readOnly={readOnly || !!track.locked}
          onToggle={onToggle}
        />
      ))}
    </div>
  );
});
