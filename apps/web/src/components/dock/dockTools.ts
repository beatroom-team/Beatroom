/** The studio tools the dock switches between, in dock order. */
export const DOCK_TOOLS = [
  { id: "keys", label: "Keys" },
  { id: "mixer", label: "Mixer" },
  { id: "effects", label: "Effects" },
  { id: "visualizer", label: "Visualizer" },
  { id: "shortcuts", label: "Shortcuts" },
] as const;

export type DockToolId = (typeof DOCK_TOOLS)[number]["id"];

/** The tool that opens first: the melody, so nobody misses a partner's keys notes. */
export const DEFAULT_DOCK_TOOL: DockToolId = "keys";

/** Clicking the open tool closes it, so the grid gets the whole studio; any other opens. */
export function toggleTool(open: DockToolId | null, clicked: DockToolId): DockToolId | null {
  return open === clicked ? null : clicked;
}

/** Scale of the hovered icon and of its neighbours, like a magnifying dock. */
export const DOCK_MAGNIFY = [1.3, 1.12] as const;

/** How much a dock icon grows while the pointer is over `hovered` (null: no hover). */
export function dockScale(index: number, hovered: number | null): number {
  if (hovered === null) return 1;
  return DOCK_MAGNIFY[Math.abs(index - hovered)] ?? 1;
}

/**
 * Next focused dock item for a key (WAI-ARIA toolbar): arrows move along the dock and
 * wrap, Home/End jump to the ends. Null for any other key.
 */
export function nextDockIndex(index: number, key: string, count: number): number | null {
  switch (key) {
    case "ArrowDown":
    case "ArrowRight":
      return (index + 1) % count;
    case "ArrowUp":
    case "ArrowLeft":
      return (index - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}
