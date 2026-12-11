import { describe, expect, it, vi } from "vitest";
import { approach, createThrottle, glide, normalizePoint } from "./cursorMath";

describe("normalizePoint", () => {
  const box = { left: 100, top: 50, width: 400, height: 200 };

  it("maps the pointer to fractions of the grid", () => {
    expect(normalizePoint(300, 150, box)).toEqual({ x: 0.5, y: 0.5 });
    expect(normalizePoint(100, 50, box)).toEqual({ x: 0, y: 0 });
  });

  it("lines up across screen sizes", () => {
    const small = { left: 0, top: 0, width: 200, height: 100 };
    expect(normalizePoint(50, 25, small)).toEqual(normalizePoint(200, 100, box));
  });

  it("clamps outside the grid and survives an empty box", () => {
    expect(normalizePoint(0, 999, box)).toEqual({ x: 0, y: 1 });
    expect(normalizePoint(5, 5, { left: 0, top: 0, width: 0, height: 0 })).toEqual({ x: 0, y: 0 });
  });
});

describe("createThrottle", () => {
  function setup() {
    let time = 0;
    const scheduled: { fn: () => void; at: number }[] = [];
    const sent: number[] = [];
    const throttle = createThrottle<number>(
      (v) => sent.push(v),
      50,
      () => time,
      {
        set: (fn, wait) => {
          const entry = { fn, at: time + wait };
          scheduled.push(entry);
          return entry;
        },
        clear: (id) => {
          const i = scheduled.indexOf(id as (typeof scheduled)[number]);
          if (i >= 0) scheduled.splice(i, 1);
        },
      },
    );
    const advance = (ms: number) => {
      time += ms;
      for (const entry of scheduled.filter((e) => e.at <= time)) {
        scheduled.splice(scheduled.indexOf(entry), 1);
        entry.fn();
      }
    };
    return { throttle, sent, advance };
  }

  it("sends the first move at once, then at most one per 50 ms", () => {
    const { throttle, sent, advance } = setup();
    throttle.push(1);
    expect(sent).toEqual([1]);
    throttle.push(2);
    throttle.push(3);
    expect(sent).toEqual([1]);
    advance(50);
    expect(sent).toEqual([1, 3]);
  });

  it("always delivers the last position", () => {
    const { throttle, sent, advance } = setup();
    for (let i = 1; i <= 10; i++) {
      throttle.push(i);
      advance(10);
    }
    advance(100);
    expect(sent.at(-1)).toBe(10);
    // 100 ms of moves → no more than 3 sends (t = 0, 50, 100).
    expect(sent.length).toBeLessThanOrEqual(3);
  });

  it("drops a pending move when cancelled", () => {
    const { throttle, sent, advance } = setup();
    throttle.push(1);
    throttle.push(2);
    throttle.cancel();
    advance(100);
    expect(sent).toEqual([1]);
  });

  it("uses real timers by default", () => {
    vi.useFakeTimers();
    const sent: number[] = [];
    const throttle = createThrottle<number>((v) => sent.push(v), 50, Date.now);
    throttle.push(1);
    throttle.push(2);
    vi.advanceTimersByTime(50);
    expect(sent).toEqual([1, 2]);
    vi.useRealTimers();
  });
});

describe("approach", () => {
  it("covers half the gap per half-life and never overshoots", () => {
    const from = { x: 0, y: 0 };
    const to = { x: 1, y: 0.5 };
    expect(approach(from, to, 40, 40)).toEqual({ x: 0.5, y: 0.25 });
    expect(approach(from, to, 0, 40)).toEqual(from);
    const far = approach(from, to, 10_000, 40);
    expect(far.x).toBeCloseTo(1);
    expect(far.x).toBeLessThanOrEqual(1);
  });
});

describe("glide", () => {
  it("smooths normally and jumps under reduced motion", () => {
    const from = { x: 0, y: 0 };
    const to = { x: 1, y: 1 };
    expect(glide(from, to, 40, false)).toEqual(approach(from, to, 40));
    expect(glide(from, to, 1, true)).toEqual(to);
  });
});
