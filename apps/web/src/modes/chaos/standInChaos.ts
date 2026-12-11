/**
 * A local stand-in for the server's chaos engine (#57) so the Chaos view can be played
 * before it exists. It follows plan §6.7: ownership round-robin, an event every 25–35 s,
 * no repeat of the last type, Freeze and Mute Roulette last 10 s. TODO(#57): delete.
 */
import { PLAYER_COLORS } from "../../components/ui/tokens";
import type { PresenceUser } from "../../components/presence";
import {
  CHAOS_EFFECT_MS,
  CHAOS_EVENT_MAX_MS,
  CHAOS_EVENT_MIN_MS,
  type ChaosEvent,
  type ChaosEventType,
  type Ownership,
} from "./chaosRules";

export const CHAOS_EVENT_TYPES: readonly ChaosEventType[] = [
  "tempoShift",
  "trackSwap",
  "freeze",
  "mirror",
  "muteRoulette",
];

/** Three practice players fill the other seats (4 players, plan §2.3). */
export function chaosPracticePlayers(): PresenceUser[] {
  return [1, 2, 3].map((i) => ({
    id: `practice-${i}`,
    nickname: `Practice ${i}`,
    color: PLAYER_COLORS[i % PLAYER_COLORS.length]!,
    role: "player",
  }));
}

/** Deals tracks round-robin, so 4 players get 1–2 tracks each. */
export function assignOwnership(
  userIds: readonly string[],
  trackIds: readonly string[],
): Ownership {
  const ownership: Ownership = Object.fromEntries(userIds.map((id) => [id, []]));
  trackIds.forEach((trackId, i) => ownership[userIds[i % userIds.length]!]!.push(trackId));
  return ownership;
}

/** Track Swap: every player's tracks move to the next player. */
export function rotateOwnership(ownership: Ownership): Ownership {
  const ids = Object.keys(ownership);
  return Object.fromEntries(
    ids.map((id, i) => [id, ownership[ids[(i - 1 + ids.length) % ids.length]!] ?? []]),
  );
}

export function nextEventDelay(rng: () => number): number {
  return CHAOS_EVENT_MIN_MS + Math.floor(rng() * (CHAOS_EVENT_MAX_MS - CHAOS_EVENT_MIN_MS + 1));
}

/** A random event, never the same type twice in a row. */
export function pickEvent(
  rng: () => number,
  last: ChaosEventType | null,
  trackIds: readonly string[],
  now: number,
): ChaosEvent {
  const types = CHAOS_EVENT_TYPES.filter((t) => t !== last);
  const type = types[Math.floor(rng() * types.length)]!;
  const trackId = trackIds[Math.floor(rng() * trackIds.length)]!;
  switch (type) {
    case "tempoShift": {
      // ±(1..20), never 0.
      const size = 1 + Math.floor(rng() * 20);
      return { type, params: { bpmDelta: rng() < 0.5 ? -size : size }, endsAt: null };
    }
    case "trackSwap":
      return { type, params: {}, endsAt: null };
    case "freeze":
    case "muteRoulette":
      return { type, params: { trackId }, endsAt: now + CHAOS_EFFECT_MS };
    case "mirror":
      return { type, params: { trackId }, endsAt: null };
  }
}

/** Mirror: the pattern reversed, authors and all. */
export function mirrorPattern<T>(pattern: readonly T[]): T[] {
  return [...pattern].reverse();
}
