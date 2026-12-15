import { useId } from "react";
import { cx } from "../ui/cx";
import { PianoRoll, type PianoRollProps } from "./PianoRoll";
import { useKeysOpen } from "./keysOpen";

export interface KeysSectionProps extends PianoRollProps {
  /** Owner color (Chaos), shown as a stripe like a mixer strip. */
  accent?: string;
  /** Short status after the title, e.g. "yours, frozen". */
  status?: string;
}

/**
 * The Keys section (#124, plan §2.4): a collapsible piano roll under the drum grid. Its
 * open state is remembered per device, so phones can fold it away and keep the grid close.
 */
export function KeysSection({ accent, status, className, ...roll }: KeysSectionProps) {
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
          <PianoRoll {...roll} />
        </div>
      )}
    </section>
  );
}
