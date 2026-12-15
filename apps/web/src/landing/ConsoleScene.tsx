import { useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { cx } from "../components/ui/cx";
import { canUseWebGL } from "./webgl";

export interface ConsoleSceneProps {
  /** Read every frame: 0–1 progress through the scroll story. */
  getProgress: () => number;
  className?: string;
}

/**
 * The landing page's 3D console. Decorative (hidden from screen readers): the copy
 * beside it says everything. three.js loads only here, after first paint; without
 * WebGL, or if the model fails to load, the box stays empty and the page still reads.
 */
export function ConsoleScene({ getProgress, className }: ConsoleSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = useReducedMotion() ?? false;
  const [ready, setReady] = useState(false);
  const latest = useRef(getProgress);
  useEffect(() => {
    latest.current = getProgress;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !canUseWebGL()) return;
    let stop: (() => void) | undefined;
    let cancelled = false;
    void import("./consoleRenderer").then(({ startConsoleRenderer }) => {
      if (cancelled) return;
      stop = startConsoleRenderer({
        canvas,
        getProgress: () => latest.current(),
        reducedMotion,
        onReady: () => setReady(true),
        onError: () => setReady(false),
      });
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className={cx(
        "block h-full w-full transition-opacity duration-700",
        ready ? "opacity-100" : "opacity-0",
        className,
      )}
    />
  );
}
