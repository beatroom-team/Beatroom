export interface FrameLoopDeps {
  raf?: (cb: FrameRequestCallback) => number;
  caf?: (handle: number) => void;
  doc?: Pick<Document, "hidden" | "addEventListener" | "removeEventListener">;
}

/**
 * A requestAnimationFrame loop that stops while the tab is hidden and resumes when it
 * is visible again (#54). Browsers already throttle rAF in background tabs; this also
 * skips the work entirely. Returns a function that stops the loop for good.
 */
export function startFrameLoop(
  draw: (time: number) => void,
  {
    raf = (cb) => requestAnimationFrame(cb),
    caf = (h) => cancelAnimationFrame(h),
    doc = document,
  }: FrameLoopDeps = {},
): () => void {
  let handle: number | null = null;
  let stopped = false;

  const tick = (time: number) => {
    handle = null;
    draw(time);
    // `draw` may have stopped the loop or the tab may have been hidden meanwhile.
    run();
  };
  const run = () => {
    if (!stopped && handle === null && !doc.hidden) handle = raf(tick);
  };
  const pause = () => {
    if (handle !== null) caf(handle);
    handle = null;
  };
  const onVisibility = () => (doc.hidden ? pause() : run());

  doc.addEventListener("visibilitychange", onVisibility);
  run();
  return () => {
    stopped = true;
    pause();
    doc.removeEventListener("visibilitychange", onVisibility);
  };
}
