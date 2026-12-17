import { describe, expect, it } from "vitest";
import {
  computeOffset,
  loopDurationSec,
  loopPosition,
  nextBarBoundary,
  pickBestSample,
  revealLoops,
} from "./clock.js";
import { BPM_MAX, BPM_MIN, REVEAL_LOOPS, REVEAL_MIN_SIDE_MS } from "./constants.js";

describe("computeOffset", () => {
  it("computes positive offset when client clock is behind server", () => {
    // Server is 100 ms ahead of client; 20 ms each way (40 ms RTT).
    expect(computeOffset(1000, 1120, 1040)).toEqual({ offset: 100, rtt: 40 });
  });

  it("computes negative offset when client clock is ahead of server", () => {
    // Server is 50 ms behind client; 20 ms each way (40 ms RTT).
    expect(computeOffset(1000, 970, 1040)).toEqual({ offset: -50, rtt: 40 });
  });

  it("handles zero RTT and synchronized clocks without -0", () => {
    const sample = computeOffset(5000, 5000, 5000);
    expect(sample).toEqual({ offset: 0, rtt: 0 });
    expect(Object.is(sample.offset, 0)).toBe(true);
    expect(Object.is(sample.rtt, 0)).toBe(true);
  });

  it("follows ts + rtt / 2 - t1 for odd RTT values", () => {
    expect(computeOffset(1000, 1010, 1025)).toEqual({ offset: -2.5, rtt: 25 });
  });

  it("throws when t1 < t0 or any timestamp is non-finite", () => {
    expect(() => computeOffset(1050, 1000, 1000)).toThrow(RangeError);
    expect(() => computeOffset(Number.NaN, 1000, 1010)).toThrow(RangeError);
    expect(() => computeOffset(1000, Number.POSITIVE_INFINITY, 1010)).toThrow(RangeError);
  });
});

describe("pickBestSample", () => {
  it("picks the sample with the lowest RTT from 5 samples", () => {
    const samples = [
      computeOffset(1000, 1150, 1090), // rtt 90
      computeOffset(2000, 2115, 2030), // rtt 30
      computeOffset(3000, 3108, 3016), // rtt 16 (lowest)
      computeOffset(4000, 4125, 4050), // rtt 50
      computeOffset(5000, 5140, 5080), // rtt 80
    ];

    expect(pickBestSample(samples)).toEqual({ offset: 100, rtt: 16 });
  });

  it("keeps the earliest sample when RTT ties", () => {
    const first = { offset: 10, rtt: 20 };
    const second = { offset: 99, rtt: 20 };
    expect(pickBestSample([first, second])).toEqual(first);
  });

  it("returns null for an empty list", () => {
    expect(pickBestSample([])).toBeNull();
  });

  it("ignores invalid negative or non-finite RTT samples", () => {
    const valid = { offset: 42, rtt: 25 };
    expect(
      pickBestSample([
        { offset: 0, rtt: -5 },
        { offset: 0, rtt: Number.NaN },
        { offset: Number.POSITIVE_INFINITY, rtt: 1 },
        valid,
      ]),
    ).toEqual(valid);
    expect(pickBestSample([{ offset: 0, rtt: -1 }])).toBeNull();
  });
});

describe("loopDurationSec", () => {
  it("returns 8 beats worth of seconds for a 32-step (two-bar) loop", () => {
    expect(loopDurationSec(60)).toBe(8);
    expect(loopDurationSec(120)).toBe(4);
    expect(loopDurationSec(180)).toBeCloseTo(8 / 3, 10);
    expect(loopDurationSec(85)).toBeCloseTo(480 / 85, 10);
  });

  it("rejects non-positive or non-finite BPM", () => {
    expect(() => loopDurationSec(0)).toThrow(RangeError);
    expect(() => loopDurationSec(-120)).toThrow(RangeError);
    expect(() => loopDurationSec(Number.NaN)).toThrow(RangeError);
    expect(() => loopDurationSec(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});

describe("loopPosition", () => {
  it("computes the position within the first bar", () => {
    // 120 BPM => 4 s loop; 500 ms elapsed => 0.5 s.
    expect(loopPosition(10_500, 10_000, 120)).toBe(0.5);
  });

  it("wraps across multiple completed loops", () => {
    // 9500 ms elapsed at 120 BPM (4000 ms/loop) => 2 full loops + 1.5 s.
    expect(loopPosition(19_500, 10_000, 120)).toBe(1.5);
  });

  it("returns 0 on exact loop boundaries", () => {
    expect(loopPosition(10_000, 10_000, 120)).toBe(0);
    expect(loopPosition(14_000, 10_000, 120)).toBe(0);
    expect(loopPosition(22_000, 10_000, 120)).toBe(0);
  });

  it("returns 0 for negative elapsed (transport scheduled in the future)", () => {
    expect(loopPosition(9_700, 10_000, 120)).toBe(0);
    expect(loopPosition(0, 10_000, 120)).toBe(0);
  });
});

describe("nextBarBoundary", () => {
  it("returns the end of the current bar when mid-bar", () => {
    // 120 BPM => 4000 ms per 32-step loop, startAt = 10_000.
    expect(nextBarBoundary(10_000, 120, 10_500)).toBe(14_000);
    expect(nextBarBoundary(10_000, 120, 13_999)).toBe(14_000);
    expect(nextBarBoundary(10_000, 120, 15_500)).toBe(18_000);
  });

  it("advances to the following bar when nowServer is on an exact boundary", () => {
    expect(nextBarBoundary(10_000, 120, 10_000)).toBe(14_000);
    expect(nextBarBoundary(10_000, 120, 14_000)).toBe(18_000);
    expect(nextBarBoundary(10_000, 120, 18_000)).toBe(22_000);
  });

  it("advances strictly past nowServer on non-integer BPM boundaries", () => {
    const startAt = 10_000;
    const oldBpm = 140;
    const barMs = loopDurationSec(oldBpm) * 1000;
    const exactThirdBar = startAt + 3 * barMs;

    const next = nextBarBoundary(startAt, oldBpm, exactThirdBar);
    expect(next).toBeGreaterThan(exactThirdBar);
    expect(next).toBeCloseTo(startAt + 4 * barMs, 8);
  });

  it("returns startAt for negative elapsed (before scheduled start)", () => {
    expect(nextBarBoundary(10_000, 120, 9_700)).toBe(10_000);
    expect(nextBarBoundary(10_000, 120, 9_999)).toBe(10_000);
  });
});

describe("revealLoops", () => {
  it("plays whole loops for at least REVEAL_MIN_SIDE_MS per side", () => {
    // 120 BPM: 4 s loops, 15 s needs 3.75 → 4 loops (16 s).
    expect(revealLoops(120)).toBe(4);
    // 90 BPM: 5.333 s loops → 3 loops (16 s).
    expect(revealLoops(90)).toBe(3);
    // 60 BPM: 8 s loops → 2 loops (16 s).
    expect(revealLoops(60)).toBe(2);
  });

  it("adds no loop when the minimum is an exact multiple", () => {
    // 96 BPM: 5 s loops, exactly 3 of them make 15 s.
    expect(revealLoops(96)).toBe(3);
  });

  it("never plays fewer than REVEAL_LOOPS and always lasts the minimum", () => {
    for (let bpm = BPM_MIN; bpm <= BPM_MAX; bpm++) {
      const loops = revealLoops(bpm);
      expect(loops).toBeGreaterThanOrEqual(REVEAL_LOOPS);
      expect(loops * loopDurationSec(bpm) * 1000).toBeGreaterThanOrEqual(REVEAL_MIN_SIDE_MS - 1e-6);
    }
  });
});
