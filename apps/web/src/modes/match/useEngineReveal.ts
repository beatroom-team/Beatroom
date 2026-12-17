import { useSyncExternalStore } from "react";
import { getAudioEngine, type RevealPosition, type RevealSignal } from "../../audio";

/**
 * The side, loop and step the reveal is playing, or null outside a reveal (#40). The engine
 * emits it from the Draw scheduler, in step with the audio (guide §7).
 */
export function useEngineReveal(signal: RevealSignal = getAudioEngine()): RevealPosition | null {
  return useSyncExternalStore(signal.subscribeReveal, signal.getReveal);
}
