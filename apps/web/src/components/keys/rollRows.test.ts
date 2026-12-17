import { describe, expect, it } from "vitest";
import { ROLL_PITCHES, blackKeyAbove, isOctaveStart, rowAuthors } from "./rollRows";

describe("piano roll helpers", () => {
  it("lists the 14 scale pitches high to low", () => {
    expect(ROLL_PITCHES).toHaveLength(14);
    expect(ROLL_PITCHES[0]).toBe(71);
    expect(ROLL_PITCHES.at(-1)).toBe(48);
  });

  it("marks each C as an octave start", () => {
    expect(ROLL_PITCHES.filter(isOctaveStart)).toEqual([60, 48]);
  });

  it("maps one pitch's notes to authors per step", () => {
    const authors = rowAuthors(
      [
        { step: 0, pitch: 60, by: "a" },
        { step: 5, pitch: 60, by: "b" },
        { step: 5, pitch: 64, by: "c" },
      ],
      60,
    );
    expect(authors).toHaveLength(32);
    expect(authors[0]).toBe("a");
    expect(authors[5]).toBe("b");
    expect(authors.filter(Boolean)).toHaveLength(2);
  });
});

describe("blackKeyAbove", () => {
  it("puts a black key above C, D, F, G and A, never above E or B", () => {
    // C3 D3 E3 F3 G3 A3 B3 = 48 50 52 53 55 57 59
    expect([48, 50, 52, 53, 55, 57, 59].map(blackKeyAbove)).toEqual([
      true,
      true,
      false,
      true,
      true,
      true,
      false,
    ]);
  });
  it("draws five black keys per octave on the roll's keyboard", () => {
    expect(ROLL_PITCHES.filter(blackKeyAbove)).toHaveLength(10);
  });
});
