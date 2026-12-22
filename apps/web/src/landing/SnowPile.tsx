import { useReducedMotion } from "framer-motion";
import { useEffect, useRef, type RefObject } from "react";
import { cx } from "../components/ui/cx";
import { startFrameLoop } from "../visualizer/frameLoop";
import { COLUMN, makeSnowPile, stepSnowPile, type Point, type SnowPile as Pile } from "./snowballs";

export interface SnowPileProps {
  /** The element whose top edge the snow lies on. */
  ledgeRef: RefObject<HTMLElement | null>;
  rng?: () => number;
  className?: string;
}

const SNOW = "#f4efe6";
const SNOW_SHADE = "#c3c4c6";

/** How far the snow hangs over the front of the ledge: uneven, and less where it is thin. */
function overhang(at: number, depth: number): number {
  const wave = Math.sin(at * 0.07) + Math.sin(at * 0.031 + 2);
  return Math.min(1, depth / 12) * (4.5 + wave * 1.8);
}

function drawPile(ctx: CanvasRenderingContext2D, { ledge, depth, balls }: Pile) {
  const shade = ctx.createLinearGradient(0, ledge.top - 14, 0, ledge.top + 9);
  shade.addColorStop(0, SNOW);
  shade.addColorStop(1, SNOW_SHADE);
  ctx.fillStyle = shade;
  const columnX = (i: number) => Math.min(ledge.left + i * COLUMN, ledge.right);
  ctx.beginPath();
  ctx.moveTo(ledge.left, ledge.top);
  depth.forEach((d, i) => ctx.lineTo(columnX(i), ledge.top - d));
  for (let i = depth.length - 1; i >= 0; i--) {
    ctx.lineTo(columnX(i), ledge.top + overhang(i * COLUMN, depth[i]!));
  }
  ctx.closePath();
  ctx.fill();

  for (const b of balls) {
    ctx.globalAlpha = Math.max(0, b.alpha);
    const light = ctx.createRadialGradient(
      b.x - b.r * 0.35,
      b.y - b.r * 0.4,
      b.r * 0.1,
      b.x,
      b.y,
      b.r,
    );
    light.addColorStop(0, "#ffffff");
    light.addColorStop(0.6, SNOW);
    light.addColorStop(1, "#a9abb0");
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
    // Dents that turn with the ball, so it reads as rolling and not sliding.
    ctx.fillStyle = "rgb(130 134 142 / 0.4)";
    for (const [turn, out, size] of [
      [0, 0.55, 0.13],
      [2.2, 0.4, 0.17],
      [4.1, 0.62, 0.1],
    ] as const) {
      ctx.beginPath();
      ctx.arc(
        b.x + Math.cos(b.angle + turn) * b.r * out,
        b.y + Math.sin(b.angle + turn) * b.r * out,
        b.r * size,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

/**
 * Snow that piles up on top of an element. Moving the cursor through it rolls snowballs,
 * which drop off the ends of the ledge and fade out. A toy, not musical timing, so it runs
 * on animation frames, and only while it is on screen. It never takes a click: the canvas
 * lets the pointer through. With reduced motion the snow just lies there.
 */
export function SnowPile({ ledgeRef, rng = Math.random, className }: SnowPileProps) {
  const reduceMotion = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const ledge = ledgeRef.current;
    if (!canvas || !ctx || !ledge) return;

    let pile: Pile;
    const draw = () => {
      ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
      drawPile(ctx, pile);
    };
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const box = canvas.getBoundingClientRect();
      const { left, right, top } = ledge.getBoundingClientRect();
      pile = makeSnowPile(
        { left: left - box.left, right: right - box.left, top: top - box.top },
        reduceMotion ? 1 : undefined,
      );
      draw();
    };
    resize();
    window.addEventListener("resize", resize);
    if (reduceMotion) return () => window.removeEventListener("resize", resize);

    // Kept in window px: the snow can also scroll past under a cursor that rests.
    let cursor: Point | null = null;
    const onMove = (event: PointerEvent) => {
      cursor = { x: event.clientX, y: event.clientY };
    };
    const onGone = () => {
      cursor = null;
    };
    const onUp = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") onGone();
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onMove, { passive: true });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onGone);
    document.documentElement.addEventListener("pointerleave", onGone);

    let last: number | null = null;
    const stop = startFrameLoop((time) => {
      const dt = last === null ? 0 : time - last;
      last = time;
      const box = canvas.getBoundingClientRect();
      if (box.bottom < 0 || box.top > window.innerHeight) return;
      const at = cursor && { x: cursor.x - box.left, y: cursor.y - box.top };
      stepSnowPile(pile, dt, at, rng);
      draw();
    });
    return () => {
      stop();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onGone);
      document.documentElement.removeEventListener("pointerleave", onGone);
    };
  }, [ledgeRef, rng, reduceMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      data-testid="snow-pile"
      className={cx("pointer-events-none", className)}
    />
  );
}
