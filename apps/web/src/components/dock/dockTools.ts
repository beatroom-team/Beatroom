/** Every studio tool a dock can hold. Each screen picks the ones it has. */
export type DockToolId =
  "keys" | "mixer" | "effects" | "visualizer" | "constraints" | "owners" | "shortcuts";

export interface DockTool {
  id: DockToolId;
  label: string;
}

const TOOL: Record<DockToolId, DockTool> = {
  keys: { id: "keys", label: "Keys" },
  mixer: { id: "mixer", label: "Mixer" },
  effects: { id: "effects", label: "Effects" },
  visualizer: { id: "visualizer", label: "Visualizer" },
  constraints: { id: "constraints", label: "Constraints" },
  owners: { id: "owners", label: "Owners" },
  shortcuts: { id: "shortcuts", label: "Shortcuts" },
};

/** Jam: the whole studio. Keys opens first, so nobody misses a partner's keys notes. */
export const JAM_DOCK_TOOLS: readonly DockTool[] = [
  TOOL.keys,
  TOOL.mixer,
  TOOL.effects,
  TOOL.visualizer,
  TOOL.shortcuts,
];

/** Build phase: the theme's live checklist first, since it counts toward the score. */
export const BUILD_DOCK_TOOLS: readonly DockTool[] = [TOOL.constraints, TOOL.keys, TOOL.shortcuts];

/** Chaos: mixer and effects show only your own tracks; Owners shows who owns what. */
export const CHAOS_DOCK_TOOLS: readonly DockTool[] = [
  TOOL.keys,
  TOOL.mixer,
  TOOL.effects,
  TOOL.owners,
  TOOL.shortcuts,
];

/** The tool's name, for the open panel's heading. */
export function toolLabel(id: DockToolId): string {
  return TOOL[id].label;
}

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
