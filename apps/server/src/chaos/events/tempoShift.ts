import { BPM_MAX, BPM_MIN } from "@beatroom/shared";
import { changeBpm } from "../../clock/transport.js";
import type { ChaosEventDefinition } from "./types.js";

/** BPM jumps 10-20 up or down, re-anchored at the next bar like set-bpm (plan §2.3, §8). */
export const tempoShift: ChaosEventDefinition = {
  type: "tempoShift",
  apply(room, rng, nowMs) {
    const oldBpm = room.bpm;
    const sign = rng() < 0.5 ? -1 : 1;
    const delta = sign * (10 + Math.floor(rng() * 11)); // 10..20
    const fits = oldBpm + delta >= BPM_MIN && oldBpm + delta <= BPM_MAX;
    // At the edge of the range, jump the other way instead of shrinking to a no-op.
    const target = fits ? oldBpm + delta : oldBpm - delta;
    changeBpm(room, Math.min(BPM_MAX, Math.max(BPM_MIN, target)), nowMs);

    return {
      params: { bpmDelta: room.bpm - oldBpm },
      endsAt: null,
      broadcasts: [{ kind: "bpm" }],
    };
  },
};
