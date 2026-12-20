import {
  MIX_TRACK_IDS,
  type ChaosEventPayload,
  type ChaosEventType,
  type MixTrackId,
} from "@beatroom/shared";
import type { LiveRoom } from "../../rooms/types.js";

/**
 * What the engine must send besides `chaos-event` (plan §6.7). Only the kind: the engine reads
 * the values from the room after its version bump, so no payload can carry a stale version.
 */
export type ChaosBroadcast =
  | { kind: "bpm" }
  | { kind: "ownership" }
  | { kind: "track"; trackId: MixTrackId }
  | { kind: "snapshot" };

export type ChaosEffect = {
  params: ChaosEventPayload["params"];
  /** Server ms, or null when the effect has no end of its own. */
  endsAt: number | null;
  broadcasts: readonly ChaosBroadcast[];
};

/**
 * One chaos event (plan §2.3, guide §8.3). Pure: changes the room, but never bumps `version`,
 * emits or starts timers. The ChaosEngine does that, once per event.
 */
export type ChaosEventDefinition = {
  type: ChaosEventType;
  apply: (room: LiveRoom, rng: () => number, nowMs: number) => ChaosEffect;
  /** Timed events only: undoes `effect`. No broadcasts means nothing clients see changed. */
  expire?: (room: LiveRoom, effect: ChaosEffect, nowMs: number) => ChaosBroadcast[];
};

/** Any mixable track can be hit, keys included (plan §2.4). */
export function pickTrack(rng: () => number): MixTrackId {
  const index = Math.min(MIX_TRACK_IDS.length - 1, Math.floor(rng() * MIX_TRACK_IDS.length));
  return MIX_TRACK_IDS[index]!;
}
