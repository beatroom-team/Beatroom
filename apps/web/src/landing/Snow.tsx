import { useReducedMotion } from "framer-motion";
import { useEffect, useRef } from "react";
import { cx } from "../components/ui/cx";
import { startFrameLoop } from "../visualizer/frameLoop";
import { flakeCount, isSnowSeason, makeFlakes, stepFlakes, type Flake } from "./snowfall";

export interface SnowProps {
  /** Today, for the season check; injected in tests. */
  now?: () => Date;
  rng?: () => number;
  className?: string;
}

/**
 * Falling snow for the winter holidays (December and January). A decoration, not musical
 * timing, so it runs on animation frames. It pauses in hidden tabs, and isn't drawn at all
 * for people who ask for reduced motion.
 */
export function Snow({ now = () => new Date(), rng = Math.random, className }: SnowProps) {
  const reduceMotion = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inSeason = isSnowSeason(now());

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    let width = 0;
    let height = 0;
    let flakes: Flake[] = [];
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      flakes = makeFlakes(flakeCount(width, height), width, height, rng);
    };
    resize();
    window.addEventListener("resize", resize);

    let last: number | null = null;
    const stop = startFrameLoop((time) => {
      stepFlakes(flakes, last === null ? 0 : time - last, time, width, height, rng);
      last = time;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = "#f4efe6";
      for (const f of flakes) {
        ctx.globalAlpha = f.alpha;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
    return () => {
      stop();
      window.removeEventListener("resize", resize);
    };
  }, [rng, inSeason, reduceMotion]);

  if (!inSeason || reduceMotion) return null;
  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      data-testid="snow"
      className={cx("pointer-events-none size-full", className)}
    />
  );
}
