import { rotateOwnership } from "../ownership.js";
import type { ChaosEventDefinition } from "./types.js";

/** Every player gets the previous player's tracks, for good (plan §2.3). */
export const trackSwap: ChaosEventDefinition = {
  type: "trackSwap",
  apply(room) {
    if (room.chaos) room.chaos.ownership = rotateOwnership(room.chaos.ownership);
    return { params: {}, endsAt: null, broadcasts: [{ kind: "ownership" }] };
  },
};
