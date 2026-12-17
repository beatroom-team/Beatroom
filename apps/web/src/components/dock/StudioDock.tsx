import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "../ui/cx";
import { dockScale, nextDockIndex, type DockTool, type DockToolId } from "./dockTools";

/** Monochrome line icons, drawn on a 24 px grid in the text color. */
const ICONS: Record<DockToolId, ReactNode> = {
  keys: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="1.5" />
      <path d="M8 5v14M12 5v14M16 5v14" />
      <path d="M6.5 5v7h3V5M14.5 5v7h3V5" fill="currentColor" />
    </>
  ),
  mixer: <path d="M6 4v16M12 4v16M18 4v16M4 15h4M10 8h4M16 13h4" />,
  effects: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 12l4-4" />
      <path d="M12 2v2M2 12h2M20 12h2" />
    </>
  ),
  visualizer: <path d="M4 20v-5M8 20V9M12 20V4M16 20v-8M20 20v-3" />,
  constraints: (
    <>
      <path d="M4 6.5l1.5 1.5L8 5.5M4 12.5l1.5 1.5L8 11.5M4 18.5l1.5 1.5L8 17.5" />
      <path d="M11 7h9M11 13h9M11 19h9" />
    </>
  ),
  owners: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M3.5 19c.6-3 2.8-5 5.5-5s4.9 2 5.5 5" />
      <circle cx="17" cy="9" r="2.25" />
      <path d="M16 14.2c2.4.1 4 1.9 4.5 4.8" />
    </>
  ),
  shortcuts: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="1.5" />
      <path d="M6 10h1M9.5 10h1M13 10h1M16.5 10h1M8 14h8" />
    </>
  ),
};

export interface StudioDockProps {
  /** The tools this screen has, in dock order. */
  tools: readonly DockTool[];
  /** The open tool, or null when every tool is closed and the grid has the room. */
  active: DockToolId | null;
  onSelect: (tool: DockToolId) => void;
  /** Id of the panel the open tool renders into, for aria-controls. */
  panelId: string;
  className?: string;
}

/**
 * The studio's tool dock: a row of tool icons that magnify under the pointer. It sits on
 * the left edge from `md` and along the bottom on phones. Clicking a tool opens it under
 * the grid; clicking the open one closes it. A WAI-ARIA toolbar: Tab reaches one icon,
 * arrows move along the dock.
 */
export function StudioDock({ tools, active, onSelect, panelId, className }: StudioDockProps) {
  const [hovered, setHovered] = useState<number | null>(null);
  const [focusIndex, setFocusIndex] = useState(() =>
    Math.max(
      0,
      tools.findIndex((t) => t.id === active),
    ),
  );
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const next = nextDockIndex(focusIndex, event.key, tools.length);
    if (next === null) return;
    event.preventDefault();
    setFocusIndex(next);
    buttons.current[next]?.focus();
  }

  return (
    <div
      role="toolbar"
      aria-label="Studio tools"
      aria-orientation="vertical"
      onKeyDown={onKeyDown}
      onPointerLeave={() => setHovered(null)}
      className={cx(
        "flex items-end gap-2 rounded-panel bg-surface-900 p-2 shadow-panel",
        "md:flex-col md:items-start",
        className,
      )}
    >
      {tools.map((tool, index) => {
        const open = tool.id === active;
        return (
          <button
            key={tool.id}
            ref={(el) => {
              buttons.current[index] = el;
            }}
            type="button"
            aria-label={tool.label}
            aria-pressed={open}
            aria-controls={open ? panelId : undefined}
            tabIndex={index === focusIndex ? 0 : -1}
            onClick={() => {
              setFocusIndex(index);
              onSelect(tool.id);
            }}
            onPointerEnter={(event) => {
              // Touch has no hover: a tap shouldn't leave an icon magnified.
              if (event.pointerType === "mouse") setHovered(index);
            }}
            onFocus={() => setFocusIndex(index)}
            style={{ transform: `scale(${dockScale(index, hovered)})` }}
            className={cx(
              "group relative flex size-12 shrink-0 items-center justify-center rounded-control",
              "origin-bottom transition-[transform,background-color,color] duration-150 ease-out md:origin-left",
              open
                ? "bg-surface-700 text-ink"
                : "bg-surface-800 text-ink-muted hover:bg-surface-700 hover:text-ink",
            )}
          >
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              className="size-6"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {ICONS[tool.id]}
            </svg>
            {/* The open tool's indicator: a small lit dot, like a running app in a dock. */}
            {open && (
              <span
                aria-hidden
                className="absolute -bottom-1.5 size-1 rounded-full bg-accent md:top-1/2 md:-left-1.5 md:bottom-auto md:-translate-y-1/2"
              />
            )}
            {/* Name tag beside the icon on hover or keyboard focus, from md up. */}
            <span
              aria-hidden
              className={cx(
                "pointer-events-none absolute left-full ml-3 hidden rounded-control bg-surface-700 px-2 py-1",
                "text-xs font-medium whitespace-nowrap text-ink opacity-0 shadow-panel transition-opacity duration-150",
                "md:block md:group-hover:opacity-100 md:group-focus-visible:opacity-100",
              )}
            >
              {tool.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
