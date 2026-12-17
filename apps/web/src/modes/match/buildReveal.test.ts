import { describe, expect, it } from "vitest";
import {
  constraintChecklist,
  loopMs,
  meetsConstraint,
  revealMoment,
  revealSlots,
  type PatternTrack,
} from "./buildReveal";
import type { Constraint } from "./lobbyRules";

const track = (id: string, on: number[] = []): PatternTrack => ({
  id,
  pattern: Array.from({ length: 16 }, (_, i) => (on.includes(i) ? "me" : null)),
});

describe("constraints", () => {
  it("counts only tracks with steps toward maxTracks", () => {
    const tracks = [track("kick", [0]), track("hat", [2]), track("clap")];
    expect(meetsConstraint({ kind: "maxTracks", value: 2 }, tracks)).toBe(true);
    expect(meetsConstraint({ kind: "maxTracks", value: 1 }, tracks)).toBe(false);
  });

  it("fails forbidTrack once that track has a step", () => {
    const c = { kind: "forbidTrack", trackId: "hat" } as const;
    expect(meetsConstraint(c, [track("hat")])).toBe(true);
    expect(meetsConstraint(c, [track("hat", [3])])).toBe(false);
  });

  it("needs every required step on", () => {
    const c: Constraint = { kind: "requireStep", trackId: "clap", steps: [4, 12] };
    expect(meetsConstraint(c, [track("clap", [4])])).toBe(false);
    expect(meetsConstraint(c, [track("clap", [4, 12, 7])])).toBe(true);
    expect(meetsConstraint(c, [])).toBe(false);
  });

  it("lists every constraint with its state", () => {
    const theme = {
      title: "Lo-fi",
      bpm: 85,
      constraints: [
        { kind: "maxTracks" as const, value: 4 },
        { kind: "forbidTrack" as const, trackId: "kick" },
      ],
    };
    expect(constraintChecklist(theme, [track("kick", [0])])).toEqual([
      { label: "Max 4 tracks", met: true },
      { label: "No kick", met: false },
    ]);
  });
});

describe("reveal timing", () => {
  it("makes one loop two bars of sixteenths", () => {
    expect(loopMs(120)).toBe(4000);
    expect(loopMs(60)).toBe(8000);
  });

  it("plays the sides back to back", () => {
    expect(revealSlots(10_000, 120, 2)).toEqual([
      { side: "A", startAt: 10_000, endsAt: 18_000 },
      { side: "B", startAt: 18_000, endsAt: 26_000 },
    ]);
  });

  it("says which side, loop and step is playing", () => {
    const slots = revealSlots(10_000, 120, 2);
    expect(revealMoment(slots, 120, 2, 9_000)).toEqual({
      state: "waiting",
      next: "A",
      startsIn: 1_000,
    });
    expect(revealMoment(slots, 120, 2, 10_000)).toEqual({
      state: "playing",
      side: "A",
      loop: 1,
      step: 0,
      progress: 0,
    });
    // 120 BPM: a step is 125 ms. 4.5 s in = loop 2, step 4, 56.25% through side A.
    expect(revealMoment(slots, 120, 2, 14_500)).toEqual({
      state: "playing",
      side: "A",
      loop: 2,
      step: 4,
      progress: 0.5625,
    });
    expect(revealMoment(slots, 120, 2, 18_000)).toMatchObject({ side: "B", loop: 1, step: 0 });
    expect(revealMoment(slots, 120, 2, 26_000)).toEqual({ state: "done" });
  });
});
