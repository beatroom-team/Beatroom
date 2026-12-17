import { describe, expect, it } from "vitest";
import { KEYS_MAX_NOTES_PER_STEP, KEYS_SCALE, STEPS } from "./constants.js";
import {
  hasNote,
  isScalePitch,
  keysPattern,
  mirrorNotes,
  notesAt,
  pitchName,
  setNote,
  snapToScale,
} from "./keys.js";
import type { Note } from "./model.js";

const note = (step: number, pitch: number, by = "u1"): Note => ({ step, pitch, by });

describe("KEYS_SCALE", () => {
  it("is C major from C3 to B4, low to high, 14 rows", () => {
    expect(KEYS_SCALE).toHaveLength(14);
    expect(KEYS_SCALE.map(pitchName)).toEqual([
      "C3",
      "D3",
      "E3",
      "F3",
      "G3",
      "A3",
      "B3",
      "C4",
      "D4",
      "E4",
      "F4",
      "G4",
      "A4",
      "B4",
    ]);
  });
});

describe("isScalePitch / snapToScale", () => {
  it("accepts only scale notes in range", () => {
    expect(isScalePitch(60)).toBe(true);
    expect(isScalePitch(61)).toBe(false);
    expect(isScalePitch(72)).toBe(false);
  });

  it("snaps to the nearest scale note, ties low, clamped to the range", () => {
    expect(snapToScale(61)).toBe(60);
    expect(snapToScale(63)).toBe(62);
    expect(snapToScale(54)).toBe(53);
    expect(snapToScale(10)).toBe(48);
    expect(snapToScale(100)).toBe(71);
  });
});

describe("pitchName", () => {
  it("names sharps and octaves", () => {
    expect(pitchName(60)).toBe("C4");
    expect(pitchName(61)).toBe("C#4");
    expect(pitchName(47)).toBe("B2");
  });
});

describe("notesAt / hasNote", () => {
  it("lists a step's notes low to high", () => {
    const notes = [note(2, 64), note(2, 60), note(3, 62)];
    expect(notesAt(notes, 2).map((n) => n.pitch)).toEqual([60, 64]);
    expect(hasNote(notes, 3, 62)).toBe(true);
    expect(hasNote(notes, 3, 60)).toBe(false);
  });
});

describe("setNote", () => {
  it("adds a note with its author without mutating the input", () => {
    const notes: Note[] = [];
    const result = setNote(notes, { step: 1, pitch: 60, on: true, by: "u2" });
    expect(result).toEqual({ kind: "changed", notes: [note(1, 60, "u2")] });
    expect(notes).toHaveLength(0);
  });

  it("removes a note", () => {
    const result = setNote([note(1, 60), note(1, 64)], { step: 1, pitch: 60, on: false, by: "u2" });
    expect(result).toEqual({ kind: "changed", notes: [note(1, 64)] });
  });

  it("reports no change for a note already in that state", () => {
    expect(setNote([note(1, 60)], { step: 1, pitch: 60, on: true, by: "u2" })).toEqual({
      kind: "unchanged",
    });
    expect(setNote([], { step: 1, pitch: 60, on: false, by: "u2" })).toEqual({ kind: "unchanged" });
  });

  it("refuses a fourth note on a step but still allows removing one", () => {
    const full = [note(0, 60), note(0, 64), note(0, 67)];
    expect(full).toHaveLength(KEYS_MAX_NOTES_PER_STEP);
    expect(setNote(full, { step: 0, pitch: 71, on: true, by: "u1" })).toEqual({ kind: "full" });
    expect(setNote(full, { step: 1, pitch: 71, on: true, by: "u1" }).kind).toBe("changed");
    expect(setNote(full, { step: 0, pitch: 64, on: false, by: "u1" }).kind).toBe("changed");
  });
});

describe("mirrorNotes", () => {
  it("moves step s to 31 - s and keeps pitch and author", () => {
    expect(mirrorNotes([note(0, 60, "a"), note(31, 62, "b"), note(4, 64, "c")])).toEqual([
      note(31, 60, "a"),
      note(0, 62, "b"),
      note(27, 64, "c"),
    ]);
  });

  it("is its own inverse", () => {
    const notes = [note(3, 60), note(9, 71)];
    expect(mirrorNotes(mirrorNotes(notes))).toEqual(notes);
  });
});

describe("keysPattern", () => {
  it("marks each played step with the author of its lowest note", () => {
    const pattern = keysPattern([note(0, 64, "b"), note(0, 60, "a"), note(5, 62, "c")]);
    expect(pattern).toHaveLength(STEPS);
    expect(pattern[0]).toBe("a");
    expect(pattern[5]).toBe("c");
    expect(pattern.filter(Boolean)).toHaveLength(2);
  });
});
