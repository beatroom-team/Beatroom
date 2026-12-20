import { AVATAR_PRESETS, AVATAR_SEED_MAX } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { GENERATED_SIZE, generatedCells, PRESET_GLYPHS, randomAvatarSeed } from "./avatarArt";

describe("PRESET_GLYPHS", () => {
  it("draws every preset", () => {
    for (const id of AVATAR_PRESETS) expect(PRESET_GLYPHS[id].length).toBeGreaterThan(0);
  });
});

describe("generatedCells", () => {
  it("is the same for the same seed and differs between seeds", () => {
    expect(generatedCells(42)).toEqual(generatedCells(42));
    const distinct = new Set(
      [1, 2, 3, 4, 5, 6, 7, 8].map((s) => JSON.stringify(generatedCells(s))),
    );
    expect(distinct.size).toBeGreaterThan(4);
  });

  it("is a 5×5 grid mirrored left to right", () => {
    for (const seed of [0, 7, 123456, AVATAR_SEED_MAX]) {
      const cells = generatedCells(seed);
      expect(cells).toHaveLength(GENERATED_SIZE);
      for (const row of cells) {
        expect(row).toHaveLength(GENERATED_SIZE);
        expect(row).toEqual([...row].reverse());
      }
    }
  });

  it("never draws an empty or near-empty picture", () => {
    for (let seed = 0; seed < 500; seed += 1) {
      expect(generatedCells(seed).flat().filter(Boolean).length).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("randomAvatarSeed", () => {
  it("stays in the range the server accepts", () => {
    expect(randomAvatarSeed(() => 0)).toBe(0);
    expect(randomAvatarSeed(() => 0.999999999)).toBeLessThanOrEqual(AVATAR_SEED_MAX);
    expect(Number.isInteger(randomAvatarSeed())).toBe(true);
  });
});
