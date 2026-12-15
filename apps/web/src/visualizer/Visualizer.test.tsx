import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_DB, type SpectrumSource } from "./spectrum";
import { Visualizer } from "./Visualizer";

let frames: Map<number, FrameRequestCallback>;
let rects: { h: number }[];

function runFrames(count: number) {
  for (let i = 0; i < count; i++) {
    const callbacks = [...frames.values()];
    frames.clear();
    rects = [];
    callbacks.forEach((cb) => cb(i * 16));
  }
}

beforeEach(() => {
  frames = new Map();
  rects = [];
  let next = 1;
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frames.set(next, cb);
    return next++;
  });
  vi.stubGlobal("cancelAnimationFrame", (h: number) => frames.delete(h));
  vi.stubGlobal("devicePixelRatio", 2);
  // jsdom has no canvas: record what the visualizer draws.
  // Cast through the method type: three.js's types add a WebGPU `getContext` overload.
  const fake2d = {
    clearRect: () => {},
    fillRect: (_x: number, _y: number, _w: number, h: number) => rects.push({ h }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    fillStyle: "",
  } as unknown as CanvasRenderingContext2D;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    (() => fake2d) as unknown as HTMLCanvasElement["getContext"],
  );
  vi.spyOn(HTMLCanvasElement.prototype, "clientWidth", "get").mockReturnValue(320);
  vi.spyOn(HTMLCanvasElement.prototype, "clientHeight", "get").mockReturnValue(64);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const loud: SpectrumSource = { getValue: () => new Float32Array(64).fill(MAX_DB) };

describe("Visualizer", () => {
  it("is a decorative canvas sized for the device pixel ratio", () => {
    render(<Visualizer source={loud} active bars={8} />);
    runFrames(1);
    const canvas = screen.getByTestId<HTMLCanvasElement>("visualizer");
    expect(canvas).toHaveAttribute("aria-hidden", "true");
    expect([canvas.width, canvas.height]).toEqual([640, 128]);
  });

  it("draws one bar per band that rises while active", () => {
    render(<Visualizer source={loud} active bars={8} />);
    runFrames(1);
    expect(rects).toHaveLength(8);
    const first = rects[0]!.h;
    runFrames(5);
    expect(rects[0]!.h).toBeGreaterThan(first);
    expect(rects[0]!.h).toBeLessThanOrEqual(128);
  });

  it("lets the bars fall when stopped, then stops the loop", () => {
    const { rerender } = render(<Visualizer source={loud} active bars={8} />);
    runFrames(10);
    const high = rects[0]!.h;

    rerender(<Visualizer source={loud} active={false} bars={8} />);
    runFrames(5);
    expect(rects[0]!.h).toBeLessThan(high);

    runFrames(200);
    expect(frames.size).toBe(0);
  });

  it("doesn't read the source while stopped", () => {
    const getValue = vi.fn(() => new Float32Array(64));
    render(<Visualizer source={{ getValue }} active={false} bars={8} />);
    runFrames(3);
    expect(getValue).not.toHaveBeenCalled();
  });
});
