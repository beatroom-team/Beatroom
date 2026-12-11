import { describe, expect, it } from "vitest";
import {
  canEditTrack,
  chaosEventReceived,
  chaosStarted,
  describeEvent,
  formatClock,
  isFrozen,
  ownerOf,
  ownershipChanged,
} from "./chaosRules";

const start = () => chaosStarted({ me: ["kick", "bass"], ana: ["snare"] }, 300_000);

describe("chaos rules", () => {
  it("finds owners and lets you edit only your own tracks", () => {
    const s = start();
    expect(ownerOf(s.ownership, "snare")).toBe("ana");
    expect(ownerOf(s.ownership, "synth")).toBeNull();
    expect(canEditTrack(s, "me", "kick", 0)).toBe(true);
    expect(canEditTrack(s, "me", "snare", 0)).toBe(false);
  });

  it("locks a frozen track until the freeze ends", () => {
    const s = chaosEventReceived(start(), {
      type: "freeze",
      params: { trackId: "kick" },
      endsAt: 10_000,
    });
    expect(isFrozen(s, "kick", 9_999)).toBe(true);
    expect(canEditTrack(s, "me", "kick", 9_999)).toBe(false);
    expect(canEditTrack(s, "me", "kick", 10_000)).toBe(true);
  });

  it("locks everything once the round is over", () => {
    expect(canEditTrack(start(), "me", "kick", 300_000)).toBe(false);
    expect(canEditTrack({ ...start(), ended: true }, "me", "kick", 0)).toBe(false);
  });

  it("numbers events and follows ownership changes", () => {
    let s = chaosEventReceived(start(), {
      type: "mirror",
      params: { trackId: "hat" },
      endsAt: null,
    });
    s = chaosEventReceived(s, { type: "mirror", params: { trackId: "hat" }, endsAt: null });
    expect(s.lastEvent?.seq).toBe(2);
    expect(s.frozen).toEqual({});
    s = ownershipChanged(s, { me: ["snare"], ana: ["kick", "bass"] });
    expect(canEditTrack(s, "me", "snare", 0)).toBe(true);
  });

  it("describes every event type", () => {
    expect(describeEvent({ type: "tempoShift", params: { bpmDelta: -12 }, endsAt: null })).toEqual({
      title: "Tempo Shift",
      detail: "−12 BPM until the next event",
    });
    expect(
      describeEvent({ type: "tempoShift", params: { bpmDelta: 5 }, endsAt: null }).detail,
    ).toMatch(/^\+5/);
    expect(describeEvent({ type: "freeze", params: { trackId: "bass" }, endsAt: 1 }).detail).toBe(
      "Bass is locked for 10 seconds",
    );
    expect(describeEvent({ type: "mirror", params: { trackId: "hat" }, endsAt: null }).title).toBe(
      "Mirror",
    );
    expect(
      describeEvent({ type: "muteRoulette", params: { trackId: "clap" }, endsAt: 1 }).detail,
    ).toBe("Clap is muted for 10 seconds");
    expect(describeEvent({ type: "trackSwap", params: {}, endsAt: null }).title).toBe("Track Swap");
  });

  it("formats the round clock", () => {
    expect(formatClock(300_000)).toBe("5:00");
    expect(formatClock(7_200)).toBe("0:08");
    expect(formatClock(-5)).toBe("0:00");
  });
});
