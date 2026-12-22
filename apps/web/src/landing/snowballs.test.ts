import { describe, expect, it } from "vitest";
import {
  MAX_BALLS,
  MAX_DEPTH,
  MAX_RADIUS,
  depthAt,
  makeSnowPile,
  stepSnowPile,
  type Point,
  type SnowPile,
} from "./snowballs";

const ledge = { left: 100, right: 500, top: 200 };
const rng = () => 0.5;
const FRAME = 16;

function run(pile: SnowPile, frames: number, cursor: (i: number) => Point | null = () => null) {
  for (let i = 0; i < frames; i++) stepSnowPile(pile, FRAME, cursor(i), rng);
  return pile;
}
const inSnow = (x: number): Point => ({ x, y: ledge.top - 8 });

describe("snow pile", () => {
  it("builds up to its full depth and stops there", () => {
    const pile = makeSnowPile(ledge);
    const start = depthAt(pile, 300);
    run(pile, 60);
    expect(depthAt(pile, 300)).toBeGreaterThan(start);
    run(pile, 2_000);
    const full = depthAt(pile, 300);
    expect(full).toBeLessThanOrEqual(MAX_DEPTH);
    run(pile, 200);
    expect(depthAt(pile, 300)).toBeCloseTo(full, 1);
  });

  it("lies only on the ledge, thinning out at both ends", () => {
    const pile = makeSnowPile(ledge, 1);
    expect(depthAt(pile, 99)).toBe(0);
    expect(depthAt(pile, 501)).toBe(0);
    expect(depthAt(pile, 102)).toBeLessThan(depthAt(pile, 140));
    expect(depthAt(pile, 498)).toBeLessThan(depthAt(pile, 460));
  });

  it("thins out to nothing at the right end whatever the width", () => {
    const pile = makeSnowPile({ left: 0, right: 327, top: 200 }, 1);
    expect(pile.depth.at(-1)).toBe(0);
  });

  it("makes a snowball where the cursor touches the snow, and only there", () => {
    const pile = makeSnowPile(ledge, 1);
    stepSnowPile(pile, FRAME, { x: 300, y: 100 }, rng);
    stepSnowPile(pile, FRAME, { x: 300, y: 260 }, rng);
    stepSnowPile(pile, FRAME, { x: 60, y: 195 }, rng);
    expect(pile.balls).toHaveLength(0);
    stepSnowPile(pile, FRAME, inSnow(300), rng);
    expect(pile.balls).toHaveLength(1);
    expect(pile.balls[0]!.x).toBe(300);
  });

  it("doesn't keep making balls under a cursor that rests", () => {
    const pile = run(makeSnowPile(ledge, 1), 120, () => inSnow(300));
    expect(pile.balls).toHaveLength(1);
  });

  it("pushes the ball along, which grows and leaves a track", () => {
    const pile = makeSnowPile(ledge, 1);
    const before = depthAt(pile, 280);
    run(pile, 1, () => inSnow(250));
    const small = pile.balls[0]!.r;
    run(pile, 30, (i) => inSnow(250 + i * 3));
    const ball = pile.balls[0]!;
    expect(ball.x).toBeGreaterThan(330);
    expect(ball.r).toBeGreaterThan(small);
    expect(ball.r).toBeLessThanOrEqual(MAX_RADIUS);
    expect(depthAt(pile, 280)).toBeLessThan(before);
  });

  it.each([
    ["right", 1, 440],
    ["left", -1, 160],
  ])("drops a ball pushed off the %s end beside the ledge, then removes it", (_, dir, from) => {
    const pile = makeSnowPile(ledge, 1);
    run(pile, 40, (i) => inSnow(from + dir * i * 4));
    const falling = pile.balls.filter((b) => b.falling);
    expect(falling.length).toBeGreaterThan(0);
    for (let i = 0; i < 80; i++) {
      stepSnowPile(pile, FRAME, null, rng);
      for (const b of pile.balls.filter((ball) => ball.falling && ball.y > ledge.top)) {
        const clear = dir > 0 ? b.x - b.r >= ledge.right - 0.01 : b.x + b.r <= ledge.left + 0.01;
        expect(clear).toBe(true);
      }
    }
    expect(pile.balls.filter((b) => b.falling)).toHaveLength(0);
  });

  it("leaves the balls alone when the cursor lifts out of the snow", () => {
    const pile = run(makeSnowPile(ledge, 1), 1, () => inSnow(300));
    run(pile, 30, () => ({ x: 120, y: 20 }));
    expect(pile.balls).toHaveLength(1);
    expect(pile.balls[0]!.x).toBeCloseTo(300, 0);
  });

  it("never holds more than the maximum number of balls", () => {
    const pile = makeSnowPile({ left: 0, right: 3_000, top: 200 }, 1);
    // Lifting the cursor between touches leaves a new ball each time.
    run(pile, 80, (i) => (i % 2 ? null : inSnow(50 + i * 35)));
    expect(pile.balls).toHaveLength(MAX_BALLS);
  });

  it("lets a ball nobody touches sink back into the snow", () => {
    const pile = run(makeSnowPile(ledge, 1), 1, () => inSnow(300));
    run(pile, 400);
    expect(pile.balls).toHaveLength(1);
    run(pile, 400);
    expect(pile.balls).toHaveLength(0);
  });

  it("keeps balls from overlapping", () => {
    const pile = makeSnowPile(ledge, 1);
    run(pile, 1, () => inSnow(300));
    run(pile, 1);
    run(pile, 1, () => inSnow(340));
    run(pile, 1);
    run(pile, 20, (i) => inSnow(285 + i * 2));
    run(pile, 60);
    const balls = [...pile.balls].sort((a, b) => a.x - b.x);
    expect(balls.length).toBeGreaterThan(1);
    balls.slice(1).forEach((b, i) => {
      const a = balls[i]!;
      expect(b.x - a.x).toBeGreaterThan((a.r + b.r) * 0.9);
    });
  });

  it("copes with a ledge that has no width yet", () => {
    expect(() =>
      run(makeSnowPile({ left: 0, right: 0, top: 0 }), 5, () => inSnow(0)),
    ).not.toThrow();
  });
});
