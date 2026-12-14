import {
  DEFAULT_EFFECTS,
  DEFAULT_VOLUME,
  FILTER_MAX_HZ,
  FILTER_MIN_HZ,
  VOLUME_MAX,
  VOLUME_MIN,
  WET_MAX,
  WET_MIN,
} from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_MIX,
  applyMixPatch,
  clampTrackMix,
  eighthNoteSec,
  mixPatch,
  type MixValues,
} from "./trackMix";

function mix(overrides: Partial<MixValues> = {}, effects: Partial<MixValues["effects"]> = {}) {
  return { ...DEFAULT_MIX, ...overrides, effects: { ...DEFAULT_MIX.effects, ...effects } };
}

describe("clampTrackMix", () => {
  it("keeps values inside the ranges", () => {
    const inRange = mix({ volume: -12, muted: true }, { filterFreq: 900, reverbWet: 0.3 });
    expect(clampTrackMix(inRange)).toEqual(inRange);
  });

  it("clamps values below the minimum", () => {
    expect(
      clampTrackMix(mix({ volume: -90 }, { filterFreq: 5, reverbWet: -1, delayWet: -0.2 })),
    ).toEqual(
      mix(
        { volume: VOLUME_MIN },
        { filterFreq: FILTER_MIN_HZ, reverbWet: WET_MIN, delayWet: WET_MIN },
      ),
    );
  });

  it("clamps values above the maximum", () => {
    expect(
      clampTrackMix(mix({ volume: 24 }, { filterFreq: 40_000, reverbWet: 3, delayWet: 1.5 })),
    ).toEqual(
      mix(
        { volume: VOLUME_MAX },
        { filterFreq: FILTER_MAX_HZ, reverbWet: WET_MAX, delayWet: WET_MAX },
      ),
    );
  });

  it("falls back to the defaults for NaN and Infinity", () => {
    const bad = mix(
      { volume: Number.NaN },
      { filterFreq: Number.POSITIVE_INFINITY, reverbWet: Number.NaN, delayWet: -Infinity },
    );
    expect(clampTrackMix(bad)).toEqual(mix({ volume: DEFAULT_VOLUME }, { ...DEFAULT_EFFECTS }));
  });

  it("returns only the mix fields", () => {
    const track = { id: "kick", pattern: [null], ...mix() };
    expect(Object.keys(clampTrackMix(track))).toEqual(["volume", "muted", "effects"]);
  });
});

describe("applyMixPatch", () => {
  it("overrides the given fields, including one nested effect", () => {
    expect(applyMixPatch(mix(), { muted: true, effects: { delayWet: 0.5 } })).toEqual(
      mix({ muted: true }, { delayWet: 0.5 }),
    );
  });
});

describe("mixPatch", () => {
  it("returns null when nothing changed", () => {
    expect(mixPatch(mix(), mix())).toBeNull();
  });

  it("returns a single changed field", () => {
    expect(mixPatch(mix(), mix({ volume: -6 }))).toEqual({ volume: -6 });
    expect(mixPatch(mix(), mix({ muted: true }))).toEqual({ muted: true });
  });

  it("returns only the nested effect that changed", () => {
    expect(mixPatch(mix(), mix({}, { reverbWet: 0.4 }))).toEqual({ effects: { reverbWet: 0.4 } });
  });

  it("ignores everything but the mix fields", () => {
    const prev = { id: "kick", pattern: [null], ...mix() };
    const next = { id: "kick", pattern: ["me"], ...mix() };
    expect(mixPatch(prev, next)).toBeNull();
  });
});

describe("eighthNoteSec", () => {
  it("is half a beat", () => {
    expect(eighthNoteSec(120)).toBe(0.25);
    expect(eighthNoteSec(60)).toBe(0.5);
  });
});
