import type { ClockSample } from "@beatroom/shared";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";

/**
 * The client clock (plan §8, guide §6.2): `serverTime ≈ Date.now() + offset`. Filled by the
 * clock sync (net/clockSync.ts); 0 until the first round finishes.
 */
export interface ClockState {
  /** Estimated `serverTime - clientTime` in ms. */
  offset: number;
  /** Round-trip time of the kept sample in ms; null before the first sync. */
  rtt: number | null;
  synced: boolean;
  /** Local ms (`Date.now()`) when the last sample was kept; null before the first sync. */
  syncedAt: number | null;
}

export type ClockStore = ClockState & {
  setSample: (sample: ClockSample) => void;
};

export function createClockStore(now: () => number = Date.now): StoreApi<ClockStore> {
  return createStore<ClockStore>()((set) => ({
    offset: 0,
    rtt: null,
    synced: false,
    syncedAt: null,
    setSample: ({ offset, rtt }) => set({ offset, rtt, synced: true, syncedAt: now() }),
  }));
}

/** The app's clock store. */
export const clockStore = createClockStore();

export const selectOffset = (s: ClockStore) => s.offset;

/** Server time in ms now: `Date.now() + offset`. */
export function serverNow(
  store: StoreApi<ClockStore> = clockStore,
  now: () => number = Date.now,
): number {
  return now() + store.getState().offset;
}

/** React hook: always pass a narrow selector. */
export function useClockStore<T>(selector: (state: ClockStore) => T): T {
  return useStore(clockStore, selector);
}
