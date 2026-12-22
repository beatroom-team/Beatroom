import { useEffect, type RefObject } from "react";

/**
 * Turns the page of a grid that is wider than its panel, so the playing step stays in view
 * (#61). Only for grids people watch: an editable grid never moves under a finger. It jumps
 * instead of gliding, so it is the same with reduced motion.
 */
export function useFollowPlayhead(
  ref: RefObject<HTMLElement | null>,
  step: number | null,
  enabled: boolean,
): void {
  useEffect(() => {
    const scroller = ref.current;
    if (!enabled || step === null || !scroller) return;
    const cell = scroller.querySelector(`[data-step="${step}"]`);
    if (!cell) return;
    const view = scroller.getBoundingClientRect();
    const { left, right } = cell.getBoundingClientRect();
    // Back at the first step, show the track names again.
    if (step === 0) scroller.scrollLeft = 0;
    else if (left < view.left || right > view.right) scroller.scrollLeft += left - view.left - 8;
  }, [ref, step, enabled]);
}
