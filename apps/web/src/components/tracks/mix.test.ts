import { describe, expect, it } from "vitest";
import {
  BPM_MAX,
  BPM_MIN,
  FILTER_MAX_HZ,
  FILTER_MIN_HZ,
  clampBpm,
  formatDb,
  formatHz,
  formatPercent,
  freqToNorm,
  normToFreq,
} from "./mix";

describe("clampBpm", () => {
  it("keeps values in 60–180 (plan §9.1)", () => {
    expect(clampBpm(20)).toBe(BPM_MIN);
    expect(clampBpm(400)).toBe(BPM_MAX);
    expect(clampBpm(120)).toBe(120);
  });

  it("rounds to whole BPM", () => {
    expect(clampBpm(99.6)).toBe(100);
  });

  it("returns null for non-numbers", () => {
    expect(clampBpm(Number.NaN)).toBeNull();
    expect(clampBpm(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("filter frequency mapping", () => {
  it("maps the range ends to 0 and 1", () => {
    expect(freqToNorm(FILTER_MIN_HZ)).toBe(0);
    expect(freqToNorm(FILTER_MAX_HZ)).toBe(1);
    expect(normToFreq(0)).toBe(FILTER_MIN_HZ);
    expect(normToFreq(1)).toBe(FILTER_MAX_HZ);
  });

  it("is logarithmic: the midpoint is the geometric mean", () => {
    expect(normToFreq(0.5)).toBe(Math.round(Math.sqrt(FILTER_MIN_HZ * FILTER_MAX_HZ)));
  });

  it("round-trips within 1 Hz", () => {
    for (const hz of [100, 440, 1200, 9000]) {
      expect(Math.abs(normToFreq(freqToNorm(hz)) - hz)).toBeLessThanOrEqual(1);
    }
  });

  it("clamps out-of-range input", () => {
    expect(freqToNorm(5)).toBe(0);
    expect(normToFreq(2)).toBe(FILTER_MAX_HZ);
  });
});

describe("formatters", () => {
  it("formats Hz and kHz", () => {
    expect(formatHz(480)).toBe("480 Hz");
    expect(formatHz(1234)).toBe("1.2 kHz");
  });

  it("formats dB with a sign", () => {
    expect(formatDb(3)).toBe("+3 dB");
    expect(formatDb(-12.4)).toBe("−12 dB");
    expect(formatDb(-0.2)).toBe("0 dB");
  });

  it("formats percents", () => {
    expect(formatPercent(0.35)).toBe("35%");
  });
});
