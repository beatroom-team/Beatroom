/**
 * Press-and-drag painting on the step grid. Pressing a step starts a stroke: on an off step
 * it paints (every step passed over turns on), on an on step it erases (they turn off).
 * Pure: the Grid feeds it pointer positions and sends a toggle when it returns true.
 */

export interface Stroke {
  mode: "on" | "off";
  /** "row:step" of every cell this stroke has already changed or skipped. */
  visited: Set<string>;
  /** The last cell the pointer was seen on. */
  last: { row: number; step: number };
}

const key = (row: number, step: number) => `${row}:${step}`;

/** The press: the pressed step is toggled by the caller, so it counts as visited. */
export function startStroke(row: number, step: number, isOn: boolean): Stroke {
  return { mode: isOn ? "off" : "on", visited: new Set([key(row, step)]), last: { row, step } };
}

/** Rounds halves towards zero, so a diagonal path steps at the same places both ways. */
const roundHalfDown = (x: number) => Math.sign(x) * Math.ceil(Math.abs(x) - 0.5);

/**
 * The cells from the last one the pointer was seen on (not included) to (row, step), one at a
 * time. Pointer events come every few pixels, so a fast swipe would otherwise jump over pads.
 */
export function pathTo(stroke: Stroke, row: number, step: number): { row: number; step: number }[] {
  const from = stroke.last;
  const dRow = row - from.row;
  const dStep = step - from.step;
  const n = Math.max(Math.abs(dRow), Math.abs(dStep));
  stroke.last = { row, step };
  const path: { row: number; step: number }[] = [];
  for (let i = 1; i <= n; i++) {
    path.push({
      row: from.row + roundHalfDown((i * dRow) / n),
      step: from.step + roundHalfDown((i * dStep) / n),
    });
  }
  return path;
}

/**
 * The pointer reached (row, step). Returns true if that step should be toggled: the first
 * time the stroke reaches it, and only if it is not already in the stroke's state.
 */
export function paintStep(stroke: Stroke, row: number, step: number, isOn: boolean): boolean {
  const k = key(row, step);
  if (stroke.visited.has(k)) return false;
  stroke.visited.add(k);
  return isOn !== (stroke.mode === "on");
}
