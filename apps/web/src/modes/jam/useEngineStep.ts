import { useSyncExternalStore } from "react";
import { getAudioEngine } from "../../audio";

/** The engine's playhead signal; the engine emits it from the Draw scheduler (guide §7). */
export interface StepSignal {
  subscribeStep: (listener: (step: number | null) => void) => () => void;
  getStep: () => number | null;
}

/** The step the audio is playing, or null while stopped. Re-renders only when it moves. */
export function useEngineStep(signal: StepSignal = getAudioEngine()): number | null {
  return useSyncExternalStore(signal.subscribeStep, signal.getStep);
}
