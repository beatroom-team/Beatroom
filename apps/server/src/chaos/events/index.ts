import { freeze } from "./freeze.js";
import { mirror } from "./mirror.js";
import { muteRoulette } from "./muteRoulette.js";
import { tempoShift } from "./tempoShift.js";
import { trackSwap } from "./trackSwap.js";
import type { ChaosEventDefinition } from "./types.js";

export type { ChaosBroadcast, ChaosEffect, ChaosEventDefinition } from "./types.js";

/** The five chaos events, in plan §2.3 order. Register a new one here (guide §8.3). */
export const DEFAULT_CHAOS_EVENTS: readonly ChaosEventDefinition[] = [
  tempoShift,
  trackSwap,
  freeze,
  mirror,
  muteRoulette,
];
