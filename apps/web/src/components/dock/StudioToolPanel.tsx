import type { ReactNode } from "react";
import { cx } from "../ui/cx";
import { toolLabel, type DockToolId } from "./dockTools";

export interface StudioToolPanelProps {
  /** The panel's id: the dock's `panelId`, so the open tool button controls it. */
  id: string;
  tool: DockToolId;
  /** Short status after the tool's name, e.g. "yours, frozen". */
  status?: string;
  /** Owner color (Chaos), shown as a stripe like a mixer strip. */
  accent?: string;
  className?: string;
  children: ReactNode;
}

/** The panel under the grid that holds the dock's open tool, titled with its name. */
export function StudioToolPanel({
  id,
  tool,
  status,
  accent,
  className,
  children,
}: StudioToolPanelProps) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={cx(
        "flex min-w-0 flex-col gap-3 rounded-panel bg-surface-900 p-4 shadow-panel",
        className,
      )}
      style={accent ? { boxShadow: `inset 3px 0 0 ${accent}` } : undefined}
    >
      <h2 id={`${id}-title`} className="text-sm font-semibold text-ink-muted">
        {toolLabel(tool)}
        {status && <span className="font-normal text-ink-subtle"> · {status}</span>}
      </h2>
      {children}
    </section>
  );
}

/**
 * Classes for a studio page with the dock: room for it along the bottom on phones and
 * on the left edge from md, and a wide page so the 32-step grid fits.
 */
export const DOCK_PAGE_CLASS = "max-w-screen-2xl pb-28 md:pb-6 md:pl-28";

/** Where the dock sits: centered along the bottom on phones, on the left edge from md. */
export const DOCK_POSITION_CLASS =
  "fixed inset-x-0 bottom-3 z-30 mx-auto w-max md:inset-x-auto md:top-1/2 md:bottom-auto md:left-4 md:-translate-y-1/2";
