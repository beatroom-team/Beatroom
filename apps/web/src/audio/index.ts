import { clockStore } from "../store/clockStore";
import { roomStore } from "../store/roomStore";
import { AudioEngine } from "./AudioEngine";

export type {
  AudioEngine,
  AudioState,
  AudioStateSignal,
  RevealPosition,
  RevealSignal,
  StepListener,
  SyncStatsSignal,
} from "./AudioEngine";
export type { SyncStats } from "./syncStats";

let engine: AudioEngine | null = null;

/**
 * The app's one AudioEngine, following the room store. Created on first use, so importing
 * this module builds no engine; its Tone nodes wait for `load()` after the gesture.
 */
export function getAudioEngine(): AudioEngine {
  engine ??= new AudioEngine({
    store: roomStore,
    now: Date.now,
    getOffset: () => clockStore.getState().offset,
  });
  return engine;
}
