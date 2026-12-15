import { useId } from "react";
import { LiveCursors, type CursorChannel } from "../cursors";
import { cx } from "../ui/cx";
import { PianoRoll, type PianoRollProps } from "./PianoRoll";
import { useKeysOpen } from "./keysOpen";

export interface KeysSectionProps extends PianoRollProps {
  /** Owner color (Chaos), shown as a stripe like a mixer strip. */
  accent?: string;
  /** Short status after the title, e.g. "yours, frozen". */
  status?: string;
  /** Live cursors over the roll, on the same channel as the drum grid's (plan §2.4). */
  cursors?: {
    channel: CursorChannel | null;
    me: { id: string; nickname: string; color: string };
    readOnly?: boolean;
  };
}

/** The pitch row under a pointer, read from the roll's `data-pitch` rows. */
export function pitchUnder(target: EventTarget | null): number | undefined {
  if (!(target instanceof Element)) return undefined;
  const row = target.closest<HTMLElement>("[data-pitch]");
  const pitch = row ? Number(row.dataset.pitch) : NaN;
  return Number.isInteger(pitch) ? pitch : undefined;
}

/**
 * The Keys section (#124, plan §2.4): a collapsible piano roll under the drum grid. Its
 * open state is remembered per device, so phones can fold it away and keep the grid close.
 */
export function KeysSection({ accent, status, cursors, className, ...roll }: KeysSectionProps) {
  const [open, setOpen] = useKeysOpen();
  const bodyId = useId();

  return (
    <section
      aria-label="Keys"
      className={cx(
        "flex min-w-0 flex-col gap-3 rounded-panel bg-surface-900 p-4 shadow-panel",
        className,
      )}
      style={accent ? { boxShadow: `inset 3px 0 0 ${accent}` } : undefined}
    >
      <h2 className="text-sm font-semibold text-ink-muted">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen(!open)}
          className="flex items-center gap-2 rounded hover:text-ink"
        >
          <span aria-hidden="true" className={cx("transition-transform", open && "rotate-90")}>
            ▸
          </span>
          Keys
          {status && <span className="font-normal text-ink-subtle">· {status}</span>}
        </button>
      </h2>
      {open && (
        <div id={bodyId}>
          {cursors ? (
            <LiveCursors
              channel={cursors.channel}
              me={cursors.me}
              readOnly={cursors.readOnly}
              area="keys"
              pitchAt={pitchUnder}
            >
              <PianoRoll {...roll} />
            </LiveCursors>
          ) : (
            <PianoRoll {...roll} />
          )}
        </div>
      )}
    </section>
  );
}
