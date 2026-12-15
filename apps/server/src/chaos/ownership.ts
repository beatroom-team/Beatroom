import { MIX_TRACK_IDS, type ChaosEventType, type MixTrackId } from "@beatroom/shared";

/**
 * Distributes tracks evenly across players so every track has exactly one owner
 * (with 4 players and 7 tracks including keys, each player owns 1–2 tracks; plan §2.3, §2.4).
 */
export function assignTrackOwnership(
  playerIds: readonly string[],
  trackIds: readonly MixTrackId[] = MIX_TRACK_IDS,
): Record<string, MixTrackId[]> {
  const ownership: Record<string, MixTrackId[]> = {};
  if (playerIds.length === 0) return ownership;

  for (const id of playerIds) {
    ownership[id] = [];
  }

  for (let i = 0; i < trackIds.length; i += 1) {
    const ownerId = playerIds[i % playerIds.length];
    const trackId = trackIds[i];
    if (ownerId && trackId) {
      ownership[ownerId]!.push(trackId);
    }
  }

  return ownership;
}

/** Rotates track ownership cyclically across players (Track Swap chaos event, plan §2.3). */
export function rotateOwnership(
  ownership: Record<string, MixTrackId[]>,
): Record<string, MixTrackId[]> {
  const ids = Object.keys(ownership);
  if (ids.length <= 1) return { ...ownership };

  const rotated: Record<string, MixTrackId[]> = {};
  for (let i = 0; i < ids.length; i += 1) {
    const targetId = ids[i]!;
    const sourceId = ids[(i + ids.length - 1) % ids.length]!;
    rotated[targetId] = [...(ownership[sourceId] ?? [])];
  }
  return rotated;
}

/**
 * Picks a random chaos event type without repeating the immediately preceding event (plan §6.7).
 */
export function pickNextChaosEventType(
  available: readonly ChaosEventType[],
  lastEventType: ChaosEventType | null,
  rng: () => number,
): ChaosEventType {
  if (available.length === 0) {
    throw new Error("No chaos event types configured");
  }
  const candidates =
    available.length > 1 && lastEventType !== null
      ? available.filter((t) => t !== lastEventType)
      : available;

  const index = Math.min(candidates.length - 1, Math.floor(rng() * candidates.length));
  return candidates[index]!;
}
