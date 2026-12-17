import { STEPS } from "@beatroom/shared";
import { useEffect, useState } from "react";

/**
 * Visual-only playhead: derives the step from the frame clock at the given BPM.
 * PLACEHOLDER until the AudioEngine (#13) exposes its step signal. It makes no
 * sound and is not musical timing; never schedule audio from it.
 */
export function useVisualPlayhead(running: boolean, bpm: number, steps = STEPS): number | null {
  const [step, setStep] = useState<number | null>(null);

  useEffect(() => {
    if (!running) {
      setStep(null);
      return;
    }
    const start = performance.now();
    const stepMs = 60_000 / bpm / 4;
    let frame = requestAnimationFrame(function tick(now) {
      // React skips the re-render when the step hasn't changed.
      setStep(Math.floor((now - start) / stepMs) % steps);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [running, bpm, steps]);

  return step;
}
