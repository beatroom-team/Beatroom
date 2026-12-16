import { render, screen } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Snow } from "./Snow";

const motion = vi.hoisted(() => ({ reduce: false }));
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => motion.reduce,
}));

const december = () => new Date(2026, 11, 16);
const july = () => new Date(2026, 6, 4);

afterEach(() => {
  motion.reduce = false;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Snow", () => {
  it("snows in December, behind everything and out of the way", () => {
    render(<Snow now={december} rng={() => 0.5} />);
    const canvas = screen.getByTestId("snow");
    expect(canvas).toHaveAttribute("aria-hidden", "true");
    expect(canvas).toHaveClass("pointer-events-none");
  });

  it("doesn't snow outside the winter holidays", () => {
    render(<Snow now={july} rng={() => 0.5} />);
    expect(screen.queryByTestId("snow")).not.toBeInTheDocument();
  });

  it("doesn't snow for people who ask for reduced motion", () => {
    motion.reduce = true;
    render(<Snow now={december} rng={() => 0.5} />);
    expect(screen.queryByTestId("snow")).not.toBeInTheDocument();
  });

  it("draws every flake on each frame", () => {
    const arc = vi.fn();
    const ctx = {
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      arc,
      fill: vi.fn(),
      fillStyle: "",
      globalAlpha: 1,
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
      ctx as unknown as CanvasRenderingContext2D,
    );
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    render(<Snow now={december} rng={() => 0.5} />);
    frames.shift()?.(16);
    // jsdom has no layout: a 0×0 screen still gets the minimum of 30 flakes.
    expect(arc).toHaveBeenCalledTimes(30);
  });
});
