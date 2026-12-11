import { useEffect, useRef } from "react";
import { cx } from "../components/ui/cx";
import { startFrameLoop } from "./frameLoop";
import { barRects, binsToBars, canvasPixels, smoothBars, type SpectrumSource } from "./spectrum";

export interface VisualizerProps {
  source: SpectrumSource;
  /** Draw only while audio plays; bars fall to rest and the loop stops otherwise. */
  active: boolean;
  bars?: number;
  className?: string;
}

/** Bars rest at a sliver so the band reads as a visualizer while stopped. */
const REST = 0.03;

/**
 * Canvas FFT visualizer (#54, guide §6.4): a requestAnimationFrame loop reads the
 * analyser and draws directly, with no React state per frame. Scales with the device
 * pixel ratio and pauses while the tab is hidden. Decorative, so hidden from screen
 * readers.
 */
export function Visualizer({ source, active, bars = 32, className }: VisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Heights persist across start/stop so bars fall smoothly instead of snapping.
  const heights = useRef(new Float32Array(bars));

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    if (heights.current.length !== bars) heights.current = new Float32Array(bars);
    const current = heights.current;
    const target = new Float32Array(bars);

    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const styles = getComputedStyle(canvas);
    const bottom = styles.getPropertyValue("--color-accent").trim() || "#6f4ef5";
    const top = styles.getPropertyValue("--color-player-2").trim() || "#22d3ee";
    let gradient: CanvasGradient | null = null;

    function draw() {
      if (!canvas || !ctx) return;
      const { width, height, scale } = canvasPixels(
        canvas.clientWidth,
        canvas.clientHeight,
        window.devicePixelRatio,
      );
      if (!gradient || canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gradient = ctx.createLinearGradient(0, height, 0, 0);
        gradient.addColorStop(0, bottom);
        gradient.addColorStop(1, top);
      }
      if (active) binsToBars(source.getValue(), bars, target);
      else target.fill(0);
      // Reduced motion: follow the level directly instead of animated easing.
      if (reduceMotion) current.set(target);
      else smoothBars(current, target);

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = gradient;
      for (const r of barRects(current, width, height, 3 * scale, REST * height)) {
        ctx.fillRect(r.x, r.y, r.w, r.h);
      }
      return current.every((h) => h < 0.001);
    }

    // Stopped: keep drawing until the bars have fallen, then stop the loop.
    let stop = () => {};
    stop = startFrameLoop(() => {
      const atRest = draw();
      if (!active && atRest) stop();
    });
    return () => stop();
  }, [source, active, bars]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      data-testid="visualizer"
      className={cx("block h-16 w-full", className)}
    />
  );
}
