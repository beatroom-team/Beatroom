import { describe, expect, it } from "vitest";
import { contributors, defaultRecordName, recordFileName, recordToJson } from "./outcomeRules";

const people = [
  { id: "u1", nickname: "Ana", color: "#e0805f" },
  { id: "u2", nickname: "Bo", color: "#7fb7a4" },
  { id: "u3", nickname: "Cy", color: "#e9b872" },
];
const row = (...authors: (string | null)[]) => [
  ...authors,
  ...Array<string | null>(16 - authors.length).fill(null),
];

describe("contributors", () => {
  it("counts each person's steps and notes, most first, and skips people who placed nothing", () => {
    const tracks = [
      { id: "kick", pattern: row("u1", null, "u2", "u1") },
      { id: "hat", pattern: row("u1") },
    ];
    const notes = [
      { step: 0, pitch: 60, by: "u2" },
      { step: 1, pitch: 62, by: "u2" },
    ];
    expect(contributors(tracks, notes, people)).toEqual([
      { id: "u1", nickname: "Ana", color: "#e0805f", steps: 3, notes: 0 },
      { id: "u2", nickname: "Bo", color: "#7fb7a4", steps: 1, notes: 2 },
    ]);
  });

  it("keeps someone who has left, under a neutral name", () => {
    const [gone] = contributors([{ id: "kick", pattern: row("u9") }], [], people);
    expect(gone).toMatchObject({ id: "u9", nickname: "Someone who left", steps: 1 });
  });

  it("breaks ties by name, so every screen lists them in the same order", () => {
    const list = contributors([{ id: "kick", pattern: row("u2", "u1") }], [], people);
    expect(list.map((c) => c.nickname)).toEqual(["Ana", "Bo"]);
  });
});

describe("defaultRecordName", () => {
  it("names the record after the mode and the day", () => {
    expect(defaultRecordName("Wild Card", new Date(2026, 11, 15))).toBe(
      "Wild Card Session · 15 Dec 2026",
    );
  });
});

describe("recordFileName", () => {
  it("turns the record name into a safe file name", () => {
    expect(recordFileName("Wild Card Session · 15 Dec 2026")).toBe(
      "beatroom-wild-card-session-15-dec-2026.json",
    );
    expect(recordFileName("  ¡¡  ")).toBe("beatroom-record.json");
  });

  it("names the WAV export the same way (#60)", () => {
    expect(recordFileName("Night Drive", "wav")).toBe("beatroom-night-drive.wav");
  });
});

describe("recordToJson", () => {
  it("keeps the name, BPM, steps and notes but no user ids", () => {
    const json = recordToJson({
      name: "Night Drive",
      bpm: 92,
      tracks: [{ id: "kick", pattern: row("u1", null, "u2") }],
      notes: [{ step: 3, pitch: 64, by: "u2" }],
    });
    const beat = JSON.parse(json) as {
      name: string;
      bpm: number;
      tracks: { id: string; steps: number[] }[];
      notes: { step: number; pitch: number }[];
    };
    expect(beat.name).toBe("Night Drive");
    expect(beat.bpm).toBe(92);
    expect(beat.tracks[0]!.steps.slice(0, 3)).toEqual([1, 0, 1]);
    expect(beat.notes).toEqual([{ step: 3, pitch: 64 }]);
    expect(json).not.toMatch(/u1|u2/);
  });
});
