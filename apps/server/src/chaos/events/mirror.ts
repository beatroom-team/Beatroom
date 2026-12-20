import { KEYS_TRACK_ID, mirrorNotes } from "@beatroom/shared";
import { pickTrack, type ChaosEventDefinition } from "./types.js";

/** Plays one track backwards: step s moves to 31 - s, authors kept (plan §2.3, §2.4). */
export const mirror: ChaosEventDefinition = {
  type: "mirror",
  apply(room, rng) {
    const trackId = pickTrack(rng);
    const grid = room.grids.main;
    if (grid && trackId === KEYS_TRACK_ID) {
      grid.keys.notes = mirrorNotes(grid.keys.notes);
    } else {
      grid?.tracks.find((t) => t.id === trackId)?.pattern.reverse();
    }
    // No event carries a whole pattern, so every member gets a fresh snapshot.
    return { params: { trackId }, endsAt: null, broadcasts: [{ kind: "snapshot" }] };
  },
};
