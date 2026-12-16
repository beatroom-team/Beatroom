import { describe, expect, it } from "vitest";
import { paintStep, pathTo, startStroke } from "./gridPaint";

describe("press-and-drag painting", () => {
  it("pressing an off step paints: every step passed over turns on", () => {
    const stroke = startStroke(0, 0, false);
    expect(stroke.mode).toBe("on");
    expect(paintStep(stroke, 0, 1, false)).toBe(true);
    expect(paintStep(stroke, 0, 2, false)).toBe(true);
  });

  it("leaves steps that are already on alone while painting", () => {
    const stroke = startStroke(0, 0, false);
    expect(paintStep(stroke, 0, 1, true)).toBe(false);
  });

  it("pressing an on step erases: only on steps turn off", () => {
    const stroke = startStroke(2, 4, true);
    expect(stroke.mode).toBe("off");
    expect(paintStep(stroke, 2, 5, true)).toBe(true);
    expect(paintStep(stroke, 2, 6, false)).toBe(false);
  });

  it("changes each step once per stroke, even when the pointer comes back", () => {
    const stroke = startStroke(0, 0, false);
    expect(paintStep(stroke, 0, 1, false)).toBe(true);
    // The store may not have re-rendered yet: it still reads as off.
    expect(paintStep(stroke, 0, 1, false)).toBe(false);
    // The step the stroke started on was already toggled by the press.
    expect(paintStep(stroke, 0, 0, false)).toBe(false);
  });

  it("paints across rows too", () => {
    const stroke = startStroke(0, 3, false);
    expect(paintStep(stroke, 1, 3, false)).toBe(true);
    expect(paintStep(stroke, 2, 3, false)).toBe(true);
  });

  it("fills the steps a fast swipe jumped over, in order", () => {
    const stroke = startStroke(3, 0, false);
    expect(pathTo(stroke, 3, 3)).toEqual([
      { row: 3, step: 1 },
      { row: 3, step: 2 },
      { row: 3, step: 3 },
    ]);
    // From where it got to, back the other way.
    expect(pathTo(stroke, 3, 1)).toEqual([
      { row: 3, step: 2 },
      { row: 3, step: 1 },
    ]);
  });

  it("follows a diagonal swipe one cell at a time", () => {
    const stroke = startStroke(0, 0, false);
    expect(pathTo(stroke, 2, 4)).toEqual([
      { row: 0, step: 1 },
      { row: 1, step: 2 },
      { row: 1, step: 3 },
      { row: 2, step: 4 },
    ]);
  });

  it("returns nothing while the pointer stays on the same step", () => {
    const stroke = startStroke(1, 5, false);
    expect(pathTo(stroke, 1, 5)).toEqual([]);
  });
});
