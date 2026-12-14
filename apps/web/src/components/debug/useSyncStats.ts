import { useSyncExternalStore } from "react";
import type { SyncStats, SyncStatsSignal } from "../../audio";

/** The engine's sync diagnostics; re-renders on a start and on its first measured step. */
export function useSyncStats(signal: SyncStatsSignal): SyncStats {
  return useSyncExternalStore(signal.subscribeSyncStats, signal.getSyncStats);
}
