import { fireEvent, render, screen } from "@testing-library/react";
import type * as FramerMotion from "framer-motion";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SnowPile } from "./SnowPile";

const motion = vi.hoisted(() => ({ reduce: false }));
vi.mock("framer-motion", async (importOriginal) => ({
  ...(await importOriginal<typeof FramerMotion>()),
  useReducedMotion: () => motion.reduce,
}));

function Scene() {
  const ledge = useRef<HTMLDivElement>(null);
  return (
    <>
      <div ref={ledge} data-testid="ledge" />
      <SnowPile ledgeRef={ledge} rng={() => 0.5} />
    </>
  );
}

const arc = vi.fn();
const fill = vi.fn();
let frames: FrameRequestCallback[] = [];

beforeEach(() => {
  frames = [];
  const gradient = { addColorStop: vi.fn() };
  const ctx = {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    arc,
    fill,
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    ctx as unknown as CanvasRenderingContext2D,
  );
  // jsdom has no layout: a 400px wide ledge, 80px below the top of the canvas.
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return this.tagName === "CANVAS" ? new DOMRect(0, 0, 500, 400) : new DOMRect(50, 80, 400, 300);
  });
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => {});
});

afterEach(() => {
  motion.reduce = false;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("SnowPile", () => {
  it("is decoration that never takes a click", () => {
    render(<Scene />);
    const canvas = screen.getByTestId("snow-pile");
    expect(canvas).toHaveAttribute("aria-hidden", "true");
    expect(canvas).toHaveClass("pointer-events-none");
  });

  it("draws a snowball once the cursor moves over the snow", () => {
    render(<Scene />);
    frames.shift()?.(16);
    expect(arc).not.toHaveBeenCalled();
    fireEvent.pointerMove(window, { clientX: 250, clientY: 74 });
    frames.shift()?.(32);
    expect(arc).toHaveBeenCalled();
  });

  it("lies still, with no animation, when motion is reduced", () => {
    motion.reduce = true;
    render(<Scene />);
    expect(fill).toHaveBeenCalledTimes(1);
    expect(frames).toHaveLength(0);
  });
});
