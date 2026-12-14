import type { RoomState } from "../store/roomState";

/** The part of the room the transport follows. */
export type TransportView = Pick<RoomState, "bpm" | "transport">;

/** What the engine does for one store change (plan §6.8). */
export type TransportPlan =
  | { kind: "none" }
  | { kind: "stop"; bpm: number }
  /** A new run: start (or restart) at the shared moment, late joiners at the right position. */
  | { kind: "start"; startAt: number; bpm: number }
  /** Keep playing; switch tempo exactly at `atServerMs`, a bar start (plan §8). */
  | { kind: "scheduleBpm"; bpm: number; atServerMs: number }
  /** Not running at a shared anchor (stopped, or not started yet): set the tempo now. */
  | { kind: "setBpm"; bpm: number };

const NONE: TransportPlan = { kind: "none" };

/**
 * Pure decision for a store change. Only a real start goes through a restart: a BPM change
 * while playing whose new `startAt` is a future bar boundary keeps the Transport running and
 * schedules the tempo at that boundary, so there is no gap. `serverNowMs` is server time.
 */
export function planTransport(
  prev: TransportView,
  next: TransportView,
  serverNowMs: number,
): TransportPlan {
  const was = prev.transport;
  const is = next.transport;
  const bpmChanged = next.bpm !== prev.bpm;
  const tempo = (): TransportPlan => (bpmChanged ? { kind: "setBpm", bpm: next.bpm } : NONE);

  if (!is.playing || is.startAt === null) {
    return was.playing ? { kind: "stop", bpm: next.bpm } : tempo();
  }
  if (!was.playing || was.startAt === null) {
    return { kind: "start", startAt: is.startAt, bpm: next.bpm };
  }
  // Same anchor: a repeated transport-started, or a BPM change before the start.
  if (is.startAt === was.startAt) return tempo();
  if (bpmChanged && is.startAt > serverNowMs) {
    return { kind: "scheduleBpm", bpm: next.bpm, atServerMs: is.startAt };
  }
  // A new run, or the boundary already passed: restart where everyone is.
  return { kind: "start", startAt: is.startAt, bpm: next.bpm };
}
