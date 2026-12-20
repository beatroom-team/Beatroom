import { CHAOS_EFFECT_DURATION_MS } from "@beatroom/shared";
import { pickTrack, type ChaosEventDefinition } from "./types.js";

/**
 * Locks one track for 10 s (plan §2.3); canEditTrack enforces it. Clients lock and unlock from
 * the `endsAt` in `chaos-event`, so neither end needs another broadcast.
 */
export const freeze: ChaosEventDefinition = {
  type: "freeze",
  apply(room, rng, nowMs) {
    const trackId = pickTrack(rng);
    const endsAt = nowMs + CHAOS_EFFECT_DURATION_MS;
    if (room.chaos) room.chaos.frozen[trackId] = endsAt;
    return { params: { trackId }, endsAt, broadcasts: [] };
  },
  expire(room, { params: { trackId }, endsAt }) {
    // A newer freeze of the same track has its own end and must survive this one.
    if (room.chaos && trackId && room.chaos.frozen[trackId] === endsAt) {
      delete room.chaos.frozen[trackId];
    }
    return [];
  },
};
