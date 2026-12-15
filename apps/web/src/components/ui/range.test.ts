import { describe, expect, it } from "vitest";
import { snapToRange, valueForDrag, valueForKey } from "./range";

const unit = { min: 0, max: 1, step: 0.1 };
const bpm = { min: 60, max: 200, step: 1 };

describe("snapToRange", () => {
  it("clamps to min and max", () => {
    expect(snapToRange(-5, unit)).toBe(0);
    expect(snapToRange(5, unit)).toBe(1);
  });

  it("snaps to the step grid without float noise", () => {
    expect(snapToRange(0.1 + 0.2, unit)).toBe(0.3);
    expect(snapToRange(0.34, unit)).toBe(0.3);
    expect(snapToRange(120.6, bpm)).toBe(121);
  });

  it("snaps relative to min", () => {
    expect(snapToRange(4, { min: 1, max: 10, step: 2 })).toBe(5);
  });
});

describe("valueForKey", () => {
  it("moves one step with arrows", () => {
    expect(valueForKey("ArrowUp", 120, bpm)).toBe(121);
    expect(valueForKey("ArrowRight", 120, bpm)).toBe(121);
    expect(valueForKey("ArrowDown", 120, bpm)).toBe(119);
    expect(valueForKey("ArrowLeft", 120, bpm)).toBe(119);
  });

  it("moves ten steps with PageUp/PageDown, clamped", () => {
    expect(valueForKey("PageUp", 120, bpm)).toBe(130);
    expect(valueForKey("PageDown", 65, bpm)).toBe(60);
  });

  it("jumps to the ends with Home/End", () => {
    expect(valueForKey("Home", 120, bpm)).toBe(60);
    expect(valueForKey("End", 120, bpm)).toBe(200);
  });

  it("returns null for other keys", () => {
    expect(valueForKey("a", 120, bpm)).toBeNull();
  });
});

describe("valueForDrag", () => {
  it("raises the value dragging right and lowers it dragging left", () => {
    expect(valueForDrag(0.5, 32, unit, 160)).toBe(0.7);
    expect(valueForDrag(0.5, -32, unit, 160)).toBe(0.3);
  });

  it("sweeps the full range over dragPx and clamps past it", () => {
    expect(valueForDrag(60, 160, bpm, 160)).toBe(200);
    expect(valueForDrag(0.5, -1000, unit, 160)).toBe(0);
  });

  it("keeps the start value for no movement", () => {
    expect(valueForDrag(0.4, 0, unit, 160)).toBe(0.4);
  });
});
