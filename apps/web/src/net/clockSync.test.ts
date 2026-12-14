import { computeOffset, type ClockPingPayload } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { createClockStore } from "../store/clockStore";
import { createFakeTimer } from "../test/fakeTimer";
import { createClockSync } from "./clockSync";

function setup() {
  let clock = 1_000;
  const pings: ClockPingPayload[] = [];
  const store = createClockStore();
  const timers = createFakeTimer();
  const sync = createClockSync({
    ping: (payload) => pings.push(payload),
    store,
    now: () => clock,
    timer: timers.timer,
  });
  /** The server answers the last ping after `rttMs`, its clock `offset` ahead of ours. */
  const answer = (rttMs: number, offset: number) => {
    const { t0 } = pings.at(-1)!;
    clock += rttMs;
    sync.receivePong({ t0, serverTime: t0 + rttMs / 2 + offset });
  };
  return { sync, store, pings, timers, answer, tick: (ms: number) => (clock += ms) };
}

describe("createClockSync", () => {
  it("sends 5 pings one at a time and keeps the lowest-RTT sample", () => {
    const { sync, store, pings, answer } = setup();
    sync.start();
    expect(pings).toHaveLength(1);

    const rtts = [80, 30, 120, 25, 60];
    rtts.forEach((rtt, i) => {
      expect(pings).toHaveLength(i + 1); // the next ping waits for this pong
      answer(rtt, 500 + rtt); // a different offset per sample: the kept one is the 25 ms one
    });
    expect(pings).toHaveLength(5);
    expect(store.getState()).toMatchObject({ offset: 525, rtt: 25, synced: true });
  });

  it("computes each sample with computeOffset(t0, serverTime, now())", () => {
    const { sync, store, pings } = setup();
    sync.start();
    for (let i = 0; i < 5; i++) {
      const { t0 } = pings.at(-1)!;
      sync.receivePong({ t0, serverTime: 9_000 });
    }
    expect(store.getState().offset).toBe(computeOffset(1_000, 9_000, 1_000).offset);
  });

  it("ignores pongs for other pings", () => {
    const { sync, store, pings } = setup();
    sync.receivePong({ t0: 1_000, serverTime: 5_000 }); // no round yet
    sync.start();
    sync.receivePong({ t0: 42, serverTime: 5_000 }); // not ours
    expect(pings).toHaveLength(1);
    expect(store.getState().synced).toBe(false);
  });

  it("times out a lost pong and still finishes the round", () => {
    const { sync, store, pings, timers, answer, tick } = setup();
    sync.start();
    const lost = pings[0]!;
    tick(2_000);
    timers.advance(2_000);
    expect(pings).toHaveLength(2);
    // The late pong of the lost ping is stale now.
    sync.receivePong({ t0: lost.t0, serverTime: 0 });
    expect(pings).toHaveLength(2);
    for (let i = 0; i < 4; i++) answer(50, 100);
    expect(pings).toHaveLength(5);
    expect(store.getState()).toMatchObject({ offset: 100, rtt: 50 });
  });

  it("re-syncs every 30 s while running, and not after stop()", () => {
    const { sync, pings, timers, answer } = setup();
    sync.start();
    for (let i = 0; i < 5; i++) answer(20, 0);
    timers.advance(29_999);
    expect(pings).toHaveLength(5);
    timers.advance(1);
    expect(pings).toHaveLength(6);

    sync.stop();
    expect(timers.pending).toBe(0);
    timers.advance(60_000);
    expect(pings).toHaveLength(6);
  });

  it("restarts the round on start() (a reconnect)", () => {
    const { sync, pings, timers } = setup();
    sync.start();
    sync.start();
    expect(pings).toHaveLength(2);
    expect(timers.pending).toBe(1);
  });
});
