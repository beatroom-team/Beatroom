import { describe, expect, it } from "vitest";
import { TRACK_IDS } from "../../store/roomState";
import {
  CHAOS_EVENT_TYPES,
  assignOwnership,
  chaosPracticePlayers,
  mirrorPattern,
  nextEventDelay,
  pickEvent,
  rotateOwnership,
} from "./standInChaos";

const ids = ["me", "practice-1", "practice-2", "practice-3"];

describe("chaos stand-in engine", () => {
  it("gives four players 1–2 tracks each, covering every track once", () => {
    const own = assignOwnership(ids, TRACK_IDS);
    expect(Object.values(own).map((t) => t.length)).toEqual([2, 2, 1, 1]);
    expect(Object.values(own).flat().sort()).toEqual([...TRACK_IDS].sort());
    expect(chaosPracticePlayers()).toHaveLength(3);
  });

  it("rotates ownership to the next player", () => {
    const own = { a: ["kick"], b: ["snare"], c: ["hat"] };
    expect(rotateOwnership(own)).toEqual({ a: ["hat"], b: ["kick"], c: ["snare"] });
  });

  it("waits 25–35 s between events", () => {
    expect(nextEventDelay(() => 0)).toBe(25_000);
    expect(nextEventDelay(() => 0.99999)).toBe(35_000);
  });

  it("never repeats the last event type", () => {
    for (const last of CHAOS_EVENT_TYPES) {
      for (const r of [0, 0.3, 0.6, 0.99]) {
        expect(pickEvent(() => r, last, TRACK_IDS, 0).type).not.toBe(last);
      }
    }
  });

  it("gives Freeze and Mute Roulette 10 s and Tempo Shift ±1..20", () => {
    const freeze = pickEvent(() => 0.3, "tempoShift", TRACK_IDS, 1_000);
    expect(freeze).toMatchObject({ type: "freeze", endsAt: 11_000 });
    expect(TRACK_IDS).toContain(freeze.params.trackId);
    const tempo = pickEvent(() => 0, null, TRACK_IDS, 0);
    expect(tempo).toMatchObject({ type: "tempoShift", params: { bpmDelta: -1 }, endsAt: null });
    expect(pickEvent(() => 0.99, "trackSwap", TRACK_IDS, 0).params.bpmDelta).toBeUndefined();
  });

  it("mirrors a pattern without touching the original", () => {
    const p = ["a", null, null, "b"];
    expect(mirrorPattern(p)).toEqual(["b", null, null, "a"]);
    expect(p[0]).toBe("a");
  });
});
