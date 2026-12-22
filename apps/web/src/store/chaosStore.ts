import type { BeatReview, RoomStatePayload } from "@beatroom/shared";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import {
  chaosEventReceived,
  chaosStarted,
  ownershipChanged,
  type ChaosEvent,
  type ChaosState,
  type Ownership,
} from "../modes/chaos/chaosRules";

export interface ChaosActions {
  /** Hydrates from room-state.chaos (plan §6.2, §10.4); preserves lastEvent within the same round. */
  hydrate: (chaos: RoomStatePayload["chaos"]) => void;
  /** chaos-started. */
  receiveStarted: (ownership: Ownership, roundEndsAt: number) => void;
  /** chaos-event. */
  receiveEvent: (event: ChaosEvent) => void;
  /** ownership-changed. */
  receiveOwnership: (ownership: Ownership) => void;
  /** chaos-ended; the final grid arrives through the room store. */
  receiveEnded: (review: BeatReview) => void;
  /** Clears chaos state on leave or before joining another room. */
  reset: () => void;
}

export type ChaosStore = { chaos: ChaosState | null } & ChaosActions;

function toFrozenMap(
  frozen: NonNullable<RoomStatePayload["chaos"]>["frozen"],
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [trackId, until] of Object.entries(frozen)) {
    if (until !== undefined) out[trackId] = until;
  }
  return out;
}

/**
 * Chaos round state (#59, #188, guide §6.2). Only the server's chaos broadcasts and
 * room-state snapshots change it; the client sends nothing here, edits still go through
 * the room store.
 */
export function createChaosStore(): StoreApi<ChaosStore> {
  return createStore<ChaosStore>()((set) => ({
    chaos: null,
    hydrate: (incoming) =>
      set((s) => {
        if (!incoming) return { chaos: null };
        const sameRound = s.chaos?.roundEndsAt === incoming.roundEndsAt;
        return {
          chaos: {
            ownership: incoming.ownership,
            frozen: toFrozenMap(incoming.frozen),
            roundEndsAt: incoming.roundEndsAt,
            lastEvent: sameRound ? (s.chaos?.lastEvent ?? null) : null,
            ended: false,
            review: null,
          },
        };
      }),
    receiveStarted: (ownership, roundEndsAt) =>
      set({ chaos: chaosStarted(ownership, roundEndsAt) }),
    receiveEvent: (event) =>
      set((s) => (s.chaos ? { chaos: chaosEventReceived(s.chaos, event) } : s)),
    receiveOwnership: (ownership) =>
      set((s) => (s.chaos ? { chaos: ownershipChanged(s.chaos, ownership) } : s)),
    receiveEnded: (review) =>
      set((s) => (s.chaos ? { chaos: { ...s.chaos, ended: true, review } } : s)),
    reset: () => set({ chaos: null }),
  }));
}

export const chaosStore = createChaosStore();

export function useChaosStore<T>(selector: (state: ChaosStore) => T): T {
  return useStore(chaosStore, selector);
}
