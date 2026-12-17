import { clockStore } from "../store/clockStore";
import { matchStore } from "../store/matchStore";
import { roomStore } from "../store/roomStore";
import { AudioEngine } from "./AudioEngine";
import { followMatchReveals, type RevealFollower } from "./followMatchReveals";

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
 * The app's one AudioEngine, following the room store, and playing the match store's
 * reveals (#41). Created on first use, so importing this module builds no engine; its Tone
 * nodes wait for `load()` after the gesture.
 */
export function getAudioEngine(): AudioEngine {
  if (engine) return engine;
  let reveals: RevealFollower | null = null;
  const created = new AudioEngine({
    store: roomStore,
    now: Date.now,
    getOffset: () => clockStore.getState().offset,
    onLoaded: () => reveals?.catchUp(),
  });
  reveals = followMatchReveals(matchStore, created);
  engine = created;
  return engine;
}
