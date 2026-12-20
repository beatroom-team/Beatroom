import { CHAOS_EFFECT_DURATION_MS } from "@beatroom/shared";
import { findMixTrack } from "../../rooms/mutations.js";
import { pickTrack, type ChaosEventDefinition } from "./types.js";

/** Mutes one track for 10 s (plan §2.3); canSetTrack keeps its owner from un-muting it. */
export const muteRoulette: ChaosEventDefinition = {
  type: "muteRoulette",
  apply(room, rng, nowMs) {
    const trackId = pickTrack(rng);
    const endsAt = nowMs + CHAOS_EFFECT_DURATION_MS;
    const track = room.grids.main && findMixTrack(room.grids.main, trackId);
    if (room.chaos && track) {
      // Hit again while still muted by a roulette: keep the state from before the first one.
      const restoreTo = room.chaos.muted[trackId]?.restoreTo ?? track.muted;
      room.chaos.muted[trackId] = { until: endsAt, restoreTo };
      track.muted = true;
    }
    return { params: { trackId }, endsAt, broadcasts: [{ kind: "track", trackId }] };
  },
  expire(room, { params: { trackId }, endsAt }) {
    const active = trackId && room.chaos?.muted[trackId];
    // A newer roulette on the same track restores it later instead.
    if (!room.chaos || !active || active.until !== endsAt) return [];
    delete room.chaos.muted[trackId];

    const track = room.grids.main && findMixTrack(room.grids.main, trackId);
    if (!track || track.muted === active.restoreTo) return [];
    track.muted = active.restoreTo;
    return [{ kind: "track", trackId }];
  },
};
