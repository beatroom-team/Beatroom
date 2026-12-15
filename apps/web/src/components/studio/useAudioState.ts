import { useSyncExternalStore } from "react";
import type { AudioState, AudioStateSignal } from "../../audio";

/** The engine's audio state; re-renders when the context stops, needs a tap or runs (#32). */
export function useAudioState(signal: AudioStateSignal): AudioState {
  return useSyncExternalStore(signal.subscribeAudioState, signal.getAudioState);
}
