import { useCallback, useEffect, useRef, type PointerEvent, type RefObject } from "react";
import { paintStep, pathTo, startStroke, type Stroke } from "./gridPaint";

export interface PaintStrokeOptions {
  /** Spectators and locked phases: no strokes at all. */
  readOnly: boolean;
  /** Whether (row, step) is on, or null if it can't be edited (locked row, out of range). */
  cellState: (row: number, step: number) => boolean | null;
  /** Toggle (row, step); `wasOn` is its state before the toggle. */
  toggle: (row: number, step: number, wasOn: boolean) => void;
}

/**
 * Press-and-drag painting for a grid of `[data-row][data-step]` buttons (the drum grid and
 * the piano roll). Pressing a cell toggles it and starts a stroke (gridPaint.ts); sliding
 * paints every cell passed over, gaps included; releasing anywhere ends it.
 *
 * Mouse and pen only. A touch never starts a stroke: on a phone a swipe scrolls the grid
 * and a tap toggles one cell through the button's own click (#151).
 *
 * The press does the toggle, so the click that follows the same press must be skipped:
 * call `skipClick(row, step)` first in the cells' click handler, and `forgetPress()` on
 * keydown so Space/Enter clicks always count.
 */
export function usePaintStroke(
  rootRef: RefObject<HTMLElement | null>,
  options: PaintStrokeOptions,
) {
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });

  const stroke = useRef<Stroke | null>(null);
  const pressedKey = useRef<string | null>(null);

  // Releasing anywhere, even outside the grid or the window, ends the stroke.
  useEffect(() => {
    const end = () => {
      stroke.current = null;
    };
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, []);

  const skipClick = useCallback((row: number, step: number) => {
    if (pressedKey.current !== `${row}:${step}`) return false;
    pressedKey.current = null;
    return true;
  }, []);

  const forgetPress = useCallback(() => {
    pressedKey.current = null;
  }, []);

  /** The cell button of this grid under `target`, editable or not. */
  function cellAt(target: EventTarget | null): { row: number; step: number } | null {
    if (!(target instanceof Element)) return null;
    const button = target.closest<HTMLElement>("[data-row][data-step]");
    if (!button || !rootRef.current?.contains(button)) return null;
    return { row: Number(button.dataset.row), step: Number(button.dataset.step) };
  }

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    pressedKey.current = null;
    const { readOnly, cellState, toggle } = latest.current;
    if (readOnly || event.button !== 0 || event.pointerType === "touch") return;
    const cell = cellAt(event.target);
    if (!cell) return;
    const isOn = cellState(cell.row, cell.step);
    if (isOn === null) return;
    stroke.current = startStroke(cell.row, cell.step, isOn);
    pressedKey.current = `${cell.row}:${cell.step}`;
    toggle(cell.row, cell.step, isOn);
  }

  function onPointerMove(event: PointerEvent<HTMLElement>) {
    const current = stroke.current;
    if (!current) return;
    if (event.buttons === 0) {
      // Released somewhere we never heard about.
      stroke.current = null;
      return;
    }
    // Pen pointers can keep sending events to the pressed button: ask what is under the pointer.
    const under =
      typeof document.elementFromPoint === "function"
        ? (document.elementFromPoint(event.clientX, event.clientY) ?? event.target)
        : event.target;
    const cell = cellAt(under);
    if (!cell) return;
    const { readOnly, cellState, toggle } = latest.current;
    if (readOnly) return;
    // Every cell between the last one seen and this one, so a fast swipe misses none.
    for (const { row, step } of pathTo(current, cell.row, cell.step)) {
      const isOn = cellState(row, step);
      if (isOn !== null && paintStep(current, row, step, isOn)) toggle(row, step, isOn);
    }
  }

  return { onPointerDown, onPointerMove, skipClick, forgetPress };
}
