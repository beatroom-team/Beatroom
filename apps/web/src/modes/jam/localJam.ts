/**
 * Local-only Jam state so one person can build a beat before the network exists.
 * TEMPORARY: the room store (#12) replaces this with the same actions backed by the
 * server (toggle-step, set-bpm, set-track). Keep these pure so they can move there.
 */
import { STEPS } from "@beatroom/shared";
import type { GridTrack } from "../../components/grid";
import { clampBpm, type TrackMix, type TrackPatch } from "../../components/tracks";
import type { TransportStatus } from "../../components/transport";

/** Track ids from plan §9.1. TODO(#5): use TRACK_IDS from @beatroom/shared. */
export const JAM_TRACK_IDS = ["kick", "snare", "hat", "clap", "bass", "synth"] as const;

export type JamTrack = GridTrack & TrackMix;

export interface LocalJamState {
  bpm: number;
  transport: TransportStatus;
  tracks: JamTrack[];
}

export type LocalJamAction =
  | { type: "toggleStep"; trackId: string; step: number; userId: string }
  | { type: "setBpm"; bpm: number }
  | { type: "setTrack"; trackId: string; patch: TrackPatch }
  | { type: "play" }
  | { type: "stop" };

export function createLocalJam(): LocalJamState {
  return {
    bpm: 120,
    transport: "stopped",
    tracks: JAM_TRACK_IDS.map((id) => ({
      id,
      pattern: Array<string | null>(STEPS).fill(null),
      volume: 0,
      muted: false,
      effects: { filterFreq: 18_000, reverbWet: 0, delayWet: 0 },
    })),
  };
}

function updateTrack(
  state: LocalJamState,
  trackId: string,
  update: (track: JamTrack) => JamTrack,
): LocalJamState {
  if (!state.tracks.some((t) => t.id === trackId)) return state;
  return { ...state, tracks: state.tracks.map((t) => (t.id === trackId ? update(t) : t)) };
}

export function localJamReducer(state: LocalJamState, action: LocalJamAction): LocalJamState {
  switch (action.type) {
    case "toggleStep": {
      const { trackId, step, userId } = action;
      if (!Number.isInteger(step) || step < 0 || step >= STEPS) return state;
      return updateTrack(state, trackId, (t) => ({
        ...t,
        // Off → on stores the author; on → off clears it (plan §9.1).
        pattern: t.pattern.map((author, i) => (i === step ? (author ? null : userId) : author)),
      }));
    }
    case "setBpm": {
      const bpm = clampBpm(action.bpm);
      return bpm === null || bpm === state.bpm ? state : { ...state, bpm };
    }
    case "setTrack":
      return updateTrack(state, action.trackId, (t) => ({
        ...t,
        ...(action.patch.volume !== undefined && { volume: action.patch.volume }),
        ...(action.patch.muted !== undefined && { muted: action.patch.muted }),
        effects: { ...t.effects, ...action.patch.effects },
      }));
    case "play":
      return state.transport === "stopped" ? { ...state, transport: "playing" } : state;
    case "stop":
      return state.transport === "stopped" ? state : { ...state, transport: "stopped" };
  }
}
