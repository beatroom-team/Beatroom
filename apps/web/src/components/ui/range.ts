export interface Range {
  min: number;
  max: number;
  step: number;
}

/** Clamps `value` to [min, max] and snaps it to the nearest multiple of `step` from `min`. */
export function snapToRange(value: number, { min, max, step }: Range): number {
  const snapped = min + Math.round((value - min) / step) * step;
  // Round away float noise like 0.30000000000000004.
  const decimals = (step.toString().split(".")[1] ?? "").length;
  const clean = Number(snapped.toFixed(decimals));
  return Math.min(max, Math.max(min, clean));
}

/**
 * New value after a keyboard key on a slider (WAI-ARIA slider pattern), or null if
 * the key is not a slider key. PageUp/PageDown move 10 steps.
 */
export function valueForKey(key: string, value: number, range: Range): number | null {
  const { min, max, step } = range;
  switch (key) {
    case "ArrowUp":
    case "ArrowRight":
      return snapToRange(value + step, range);
    case "ArrowDown":
    case "ArrowLeft":
      return snapToRange(value - step, range);
    case "PageUp":
      return snapToRange(value + step * 10, range);
    case "PageDown":
      return snapToRange(value - step * 10, range);
    case "Home":
      return min;
    case "End":
      return max;
    default:
      return null;
  }
}
