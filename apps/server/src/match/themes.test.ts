import { MIX_TRACK_IDS, type Theme } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { DEFAULT_THEME } from "./lobby.js";
import rawThemes from "./themes.json" with { type: "json" };
import { drawTheme, parseThemePool, THEME_POOL } from "./themes.js";

const theme = (title: string, bpm = 100): Theme => ({
  title,
  bpm,
  constraints: [{ kind: "maxTracks", value: 4 }],
});

const pool = Array.from({ length: 12 }, (_, i) => theme(`Theme ${i}`, 80 + i));

describe("theme pool (#38)", () => {
  it("parses the real themes.json into at least ten themes", () => {
    expect(THEME_POOL.length).toBeGreaterThanOrEqual(10);
    expect(parseThemePool(rawThemes)).toEqual(THEME_POOL);
  });

  it("keeps the Lo-fi fallback theme in the pool", () => {
    expect(THEME_POOL).toContainEqual(DEFAULT_THEME);
  });

  it("uses only shared track ids, some themes name keys, and every theme is achievable", () => {
    const usesKeys = THEME_POOL.some((t) =>
      t.constraints.some((c) => c.kind !== "maxTracks" && c.trackId === "keys"),
    );
    expect(usesKeys).toBe(true);

    for (const t of THEME_POOL) {
      const required = new Set<string>();
      const forbidden = new Set<string>();
      for (const c of t.constraints) {
        if (c.kind === "maxTracks") continue;
        expect(MIX_TRACK_IDS).toContain(c.trackId);
        (c.kind === "requireStep" ? required : forbidden).add(c.trackId);
      }
      for (const trackId of required) {
        expect(forbidden.has(trackId), `${t.title}: ${trackId}`).toBe(false);
      }
    }
  });

  it("throws a readable error naming the bad theme and the issue path", () => {
    const bad = rawThemes.map((t) => ({ ...t }));
    bad[3] = { ...bad[3]!, bpm: 300 };

    expect(() => parseThemePool(bad)).toThrow(/Invalid theme pool/);
    expect(() => parseThemePool(bad)).toThrow(`theme #3 "${rawThemes[3]!.title}" at bpm`);
  });

  it("reports pool-level problems such as too few themes", () => {
    expect(() => parseThemePool(rawThemes.slice(0, 9))).toThrow(/- pool: /);
    expect(() => parseThemePool({})).toThrow(/Invalid theme pool/);
  });

  it("draws with the injected rng, clamping values near 1 to the last theme", () => {
    expect(drawTheme(pool, () => 0)).toEqual(pool[0]);
    expect(drawTheme(pool, () => 0.999999)).toEqual(pool[11]);
    expect(drawTheme(pool, () => 1)).toEqual(pool[11]);
    expect(drawTheme(pool, () => 0.5)).toEqual(pool[6]);
  });

  it("returns a copy so callers cannot change the pool", () => {
    const drawn = drawTheme(THEME_POOL, () => 0);
    expect(drawn).toEqual(THEME_POOL[0]);
    expect(drawn).not.toBe(THEME_POOL[0]);

    drawn.title = "Changed";
    drawn.constraints.push({ kind: "forbidTrack", trackId: "hat" });
    expect(THEME_POOL[0]?.title).not.toBe("Changed");
    expect(drawTheme(THEME_POOL, () => 0)).toEqual(THEME_POOL[0]);
    expect(THEME_POOL[0]?.constraints).not.toContainEqual({ kind: "forbidTrack", trackId: "hat" });
  });

  it("refuses an empty pool", () => {
    expect(() => drawTheme([], () => 0)).toThrow(/Cannot draw a theme/);
  });
});
