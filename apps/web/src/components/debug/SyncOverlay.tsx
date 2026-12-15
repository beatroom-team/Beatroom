import { useEffect, useState, type ReactNode } from "react";
import { getAudioEngine, type AudioStateSignal, type SyncStatsSignal } from "../../audio";
import { SYNC_TARGET_MS, withinTarget } from "../../audio/syncStats";
import { useClockStore } from "../../store/clockStore";
import { useRoomStore } from "../../store/roomStore";
import { selectBpm } from "../../store/selectors";
import { useAudioState } from "../studio/useAudioState";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { formatAge, formatLatency, formatMs, formatServerMs, formatSignedMs } from "./syncFormat";
import { useSyncStats } from "./useSyncStats";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="font-sans text-ink-muted">{label}</dt>
      <dd className="text-right tabular-nums">{children}</dd>
    </>
  );
}

export interface SyncOverlayProps {
  /** The engine's diagnostics; the app's engine by default. */
  signal?: SyncStatsSignal;
  /** The engine's audio state (#32); the app's engine by default. */
  audio?: AudioStateSignal;
  /** Wall-clock ms for "last sync"; injectable for tests. */
  now?: () => number;
}

/**
 * Dev-only sync debug panel (#31, guide §7 "Measure drift"): clock offset and RTT, the last
 * start (planned time, late-join position) and its first step's error against the shared
 * grid. "Actual" is the scheduled audio time converted to server time, not a microphone
 * measurement: the recorded two-device test is the real proof. Mounted by `SyncDebug`.
 */
export function SyncOverlay({
  signal = getAudioEngine(),
  audio = getAudioEngine(),
  now = Date.now,
}: SyncOverlayProps) {
  const stats = useSyncStats(signal);
  const audioState = useAudioState(audio);
  const synced = useClockStore((s) => s.synced);
  const offset = useClockStore((s) => s.offset);
  const rtt = useClockStore((s) => s.rtt);
  const syncedAt = useClockStore((s) => s.syncedAt);
  const bpm = useRoomStore(selectBpm);
  const [open, setOpen] = useState(true);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!open) return;
    // UI refresh for "last sync … ago" only; not musical timing.
    const id = window.setInterval(() => setTick((tick) => tick + 1), 1_000);
    return () => window.clearInterval(id);
  }, [open]);

  const { start, firstStep } = stats;
  return (
    <aside
      aria-label="Sync debug"
      aria-live="off"
      className="pointer-events-none fixed right-2 bottom-2 z-50 w-72 max-w-[calc(100vw-1rem)] rounded-panel bg-surface-900/95 p-3 font-mono text-xs text-ink shadow-panel"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-sans text-sm font-semibold text-ink-muted">Sync debug</h2>
        <Button
          variant="ghost"
          size="sm"
          className="pointer-events-auto"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? "Hide" : "Show"}
        </Button>
      </div>
      {open && (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          <Row label="Audio">{audioState}</Row>
          <Row label="Synced">{synced ? "yes" : "no"}</Row>
          <Row label="Offset">{formatSignedMs(offset)}</Row>
          <Row label="RTT">{formatMs(rtt)}</Row>
          <Row label="Last sync">{formatAge(syncedAt, now())}</Row>
          <Row label="BPM">{start ? `${bpm} (started ${start.bpm})` : String(bpm)}</Row>
          <Row label="startAt">{formatServerMs(start?.startAtMs ?? null)}</Row>
          <Row label="Planned">{formatServerMs(start?.plannedServerMs ?? null)}</Row>
          <Row label="Late join">
            {start ? (start.lateJoin ? `yes @ ${start.positionSec.toFixed(3)} s` : "no") : "n/a"}
          </Row>
          <Row label="Actual">
            {firstStep
              ? `${formatServerMs(firstStep.actualServerMs)} (step ${firstStep.step + 1})`
              : "n/a"}
          </Row>
          <Row label="Error">
            {firstStep ? (
              <span className="inline-flex items-center gap-2">
                {formatSignedMs(firstStep.errorMs)}
                {withinTarget(firstStep.errorMs) ? (
                  <Badge tone="success">{`< ${SYNC_TARGET_MS} ms`}</Badge>
                ) : (
                  <Badge tone="danger">{`≥ ${SYNC_TARGET_MS} ms`}</Badge>
                )}
              </span>
            ) : (
              "n/a"
            )}
          </Row>
          <Row label="Base latency">{formatLatency(stats.baseLatencySec)}</Row>
          <Row label="Output latency">{formatLatency(stats.outputLatencySec)}</Row>
        </dl>
      )}
    </aside>
  );
}
