import {
  computeOffset,
  pickBestSample,
  type ClockPingPayload,
  type ClockPongPayload,
  type ClockSample,
} from "@beatroom/shared";
import type { StoreApi } from "zustand/vanilla";
import type { ClockStore } from "../store/clockStore";

/** A one-shot timer that returns its cancel function. */
export type Timer = (callback: () => void, ms: number) => () => void;

/**
 * Network timers only: they pace pings and re-syncs, never musical timing (guide §1).
 * Musical time is always Tone.Transport.
 */
const networkTimer: Timer = (callback, ms) => {
  const id = setTimeout(callback, ms);
  return () => clearTimeout(id);
};

export interface ClockSyncDeps {
  /** Sends one clock-ping (the socket client emits EVENTS.CLOCK_PING). */
  ping: (payload: ClockPingPayload) => void;
  store: StoreApi<Pick<ClockStore, "setSample">>;
  now?: () => number;
  timer?: Timer;
  /** Pings per round (plan §8). */
  samples?: number;
  /** Time between rounds while connected (plan §8). */
  intervalMs?: number;
  /** A ping without a pong after this long counts as lost; the round goes on. */
  timeoutMs?: number;
}

export interface ClockSync {
  /** Starts a round now and another every `intervalMs` until `stop()`. Restarts if running. */
  start(): void;
  stop(): void;
  /** clock-pong from the server. Pongs that don't answer the ping in flight are ignored. */
  receivePong(payload: ClockPongPayload): void;
}

/**
 * Clock sync (plan §8): one ping at a time, `samples` per round; each pong gives a sample
 * from `computeOffset(t0, serverTime, now())`, and the round keeps the lowest RTT
 * (`pickBestSample`) in the clock store.
 */
export function createClockSync({
  ping,
  store,
  now = Date.now,
  timer = networkTimer,
  samples = 5,
  intervalMs = 30_000,
  timeoutMs = 2_000,
}: ClockSyncDeps): ClockSync {
  let running = false;
  let round: { taken: ClockSample[]; sent: number; inFlight: number | null } | null = null;
  let cancelTimer: (() => void) | null = null;

  const wait = (callback: () => void, ms: number) => {
    cancelTimer?.();
    cancelTimer = timer(() => {
      cancelTimer = null;
      callback();
    }, ms);
  };

  const finish = (taken: ClockSample[]) => {
    round = null;
    const best = pickBestSample(taken);
    if (best) store.getState().setSample(best);
    if (running) wait(beginRound, intervalMs);
  };

  const sendNext = () => {
    if (!round) return;
    if (round.sent >= samples) {
      finish(round.taken);
      return;
    }
    const t0 = now();
    round.sent += 1;
    round.inFlight = t0;
    const current = round;
    wait(() => {
      // Lost pong: move on with the next ping.
      if (round !== current) return;
      current.inFlight = null;
      sendNext();
    }, timeoutMs);
    ping({ t0 });
  };

  function beginRound() {
    round = { taken: [], sent: 0, inFlight: null };
    sendNext();
  }

  return {
    start() {
      running = true;
      beginRound();
    },
    stop() {
      running = false;
      round = null;
      cancelTimer?.();
      cancelTimer = null;
    },
    receivePong({ t0, serverTime }) {
      if (!round || round.inFlight === null || round.inFlight !== t0) return;
      round.inFlight = null;
      try {
        round.taken.push(computeOffset(t0, serverTime, now()));
      } catch {
        // An impossible sample (t1 before t0): skip it.
      }
      sendNext();
    },
  };
}
