import { getAudioEngine } from "../../audio";
import { roomStore } from "../../store/roomStore";
import type { GridId } from "../../store/roomState";

/**
 * Renders one of the room's grids as a WAV file (#60, plan §2.1, §2.5) at the room's tempo,
 * with that grid's own mix. Reads the store when called, at the click, so the file is the
 * beat as it is now, not as it was at the last render.
 */
export function exportRoomWav(gridId: GridId): Promise<Blob> {
  const { bpm, grids } = roomStore.getState();
  const grid = grids[gridId];
  if (!grid) return Promise.reject(new Error("There is no beat to export yet."));
  return getAudioEngine().exportWav({ bpm, grid });
}
