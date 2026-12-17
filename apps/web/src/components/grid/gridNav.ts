import { STEPS_PER_BAR } from "@beatroom/shared";

export interface CellPos {
  row: number;
  col: number;
}

/**
 * Next focused cell for a key in the step grid (WAI-ARIA grid pattern), or null if the
 * key isn't a navigation key. Arrows move one cell and stop at the edges; Home/End jump
 * to the first/last step of the row; Ctrl/Cmd+Home/End jump to the first/last cell.
 */
export function nextCell(
  pos: CellPos,
  key: string,
  rows: number,
  cols: number,
  withModifier = false,
): CellPos | null {
  const clampRow = (row: number) => Math.min(rows - 1, Math.max(0, row));
  const clampCol = (col: number) => Math.min(cols - 1, Math.max(0, col));

  switch (key) {
    case "ArrowRight":
      return { row: pos.row, col: clampCol(pos.col + 1) };
    case "ArrowLeft":
      return { row: pos.row, col: clampCol(pos.col - 1) };
    case "ArrowDown":
      return { row: clampRow(pos.row + 1), col: pos.col };
    case "ArrowUp":
      return { row: clampRow(pos.row - 1), col: pos.col };
    case "Home":
      return withModifier ? { row: 0, col: 0 } : { row: pos.row, col: 0 };
    case "End":
      return withModifier ? { row: rows - 1, col: cols - 1 } : { row: pos.row, col: cols - 1 };
    default:
      return null;
  }
}

/** True for the first step of each beat (steps 1, 5, 9, 13, 17… in the 32-step loop). */
export function isBeatStart(step: number, stepsPerBeat = 4): boolean {
  return step % stepsPerBeat === 0;
}

/** True for steps in the 2nd and 4th beat, which a channel rack shades differently. */
export function isOddBeat(step: number, stepsPerBeat = 4): boolean {
  return Math.floor(step / stepsPerBeat) % 2 === 1;
}

/** True for the first step of each bar after the first (step 17 of the 32-step loop). */
export function isBarStart(step: number, stepsPerBar = STEPS_PER_BAR): boolean {
  return step > 0 && step % stepsPerBar === 0;
}
