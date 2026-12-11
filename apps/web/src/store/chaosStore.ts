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
  /** chaos-started. */
  receiveStarted: (ownership: Ownership, roundEndsAt: number) => void;
  /** chaos-event. */
  receiveEvent: (event: ChaosEvent) => void;
  /** ownership-changed. */
  receiveOwnership: (ownership: Ownership) => void;
  /** chaos-ended; the final grid arrives through the room store. */
  receiveEnded: () => void;
}

export type ChaosStore = { chaos: ChaosState | null } & ChaosActions;

/**
 * Chaos round state (#59, guide §6.2). Only the server's chaos broadcasts change it; the
 * client sends nothing here, edits still go through the room store. TODO(#24): wire events.
 */
export function createChaosStore(): StoreApi<ChaosStore> {
  return createStore<ChaosStore>()((set) => ({
    chaos: null,
    receiveStarted: (ownership, roundEndsAt) =>
      set({ chaos: chaosStarted(ownership, roundEndsAt) }),
    receiveEvent: (event) =>
      set((s) => (s.chaos ? { chaos: chaosEventReceived(s.chaos, event) } : s)),
    receiveOwnership: (ownership) =>
      set((s) => (s.chaos ? { chaos: ownershipChanged(s.chaos, ownership) } : s)),
    receiveEnded: () => set((s) => (s.chaos ? { chaos: { ...s.chaos, ended: true } } : s)),
  }));
}

export const chaosStore = createChaosStore();

export function useChaosStore<T>(selector: (state: ChaosStore) => T): T {
  return useStore(chaosStore, selector);
}
