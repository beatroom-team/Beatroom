import { describe, expect, it } from "vitest";
import { isBarStart, isBeatStart, isOddBeat, nextCell } from "./gridNav";

const ROWS = 6;
const COLS = 16;

describe("nextCell", () => {
  it("moves one cell with arrows", () => {
    const pos = { row: 2, col: 5 };
    expect(nextCell(pos, "ArrowRight", ROWS, COLS)).toEqual({ row: 2, col: 6 });
    expect(nextCell(pos, "ArrowLeft", ROWS, COLS)).toEqual({ row: 2, col: 4 });
    expect(nextCell(pos, "ArrowDown", ROWS, COLS)).toEqual({ row: 3, col: 5 });
    expect(nextCell(pos, "ArrowUp", ROWS, COLS)).toEqual({ row: 1, col: 5 });
  });

  it("stops at the edges instead of wrapping", () => {
    expect(nextCell({ row: 0, col: 0 }, "ArrowLeft", ROWS, COLS)).toEqual({ row: 0, col: 0 });
    expect(nextCell({ row: 0, col: 0 }, "ArrowUp", ROWS, COLS)).toEqual({ row: 0, col: 0 });
    expect(nextCell({ row: 5, col: 15 }, "ArrowRight", ROWS, COLS)).toEqual({ row: 5, col: 15 });
    expect(nextCell({ row: 5, col: 15 }, "ArrowDown", ROWS, COLS)).toEqual({ row: 5, col: 15 });
  });

  it("jumps within the row with Home/End", () => {
    expect(nextCell({ row: 3, col: 7 }, "Home", ROWS, COLS)).toEqual({ row: 3, col: 0 });
    expect(nextCell({ row: 3, col: 7 }, "End", ROWS, COLS)).toEqual({ row: 3, col: 15 });
  });

  it("jumps to the grid corners with Ctrl+Home/End", () => {
    expect(nextCell({ row: 3, col: 7 }, "Home", ROWS, COLS, true)).toEqual({ row: 0, col: 0 });
    expect(nextCell({ row: 3, col: 7 }, "End", ROWS, COLS, true)).toEqual({ row: 5, col: 15 });
  });

  it("ignores other keys", () => {
    expect(nextCell({ row: 0, col: 0 }, " ", ROWS, COLS)).toBeNull();
    expect(nextCell({ row: 0, col: 0 }, "Tab", ROWS, COLS)).toBeNull();
  });
});

describe("isBeatStart", () => {
  it("marks the first step of every beat", () => {
    const starts = Array.from({ length: 16 }, (_, i) => i).filter((i) => isBeatStart(i));
    expect(starts).toEqual([0, 4, 8, 12]);
  });
});

describe("isOddBeat", () => {
  it("shades every other group of four steps, like a channel rack", () => {
    const odd = Array.from({ length: 16 }, (_, s) => isOddBeat(s));
    expect(odd.slice(0, 4)).toEqual([false, false, false, false]);
    expect(odd.slice(4, 8)).toEqual([true, true, true, true]);
    expect(odd[8]).toBe(false);
    expect(odd[15]).toBe(true);
  });
});

describe("isBarStart", () => {
  it("marks the first step of the second bar only", () => {
    const starts = Array.from({ length: 32 }, (_, i) => i).filter((i) => isBarStart(i));
    expect(starts).toEqual([16]);
  });

  it("follows a custom bar length", () => {
    expect(isBarStart(8, 8)).toBe(true);
    expect(isBarStart(0, 8)).toBe(false);
  });
});
