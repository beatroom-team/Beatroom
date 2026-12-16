import { ThemePoolSchema, type Theme } from "@beatroom/shared";
// An import (not fs) so tsc copies the file into dist and `node dist/index.js` finds it.
import rawThemes from "./themes.json" with { type: "json" };

/**
 * Validates a raw theme pool (guide §8.4). Throws one readable Error naming each bad theme
 * by index and title with the Zod issue paths, so a broken pool stops the server at start.
 */
export function parseThemePool(raw: unknown): Theme[] {
  const result = ThemePoolSchema.safeParse(raw);
  if (result.success) return result.data;

  const lines = result.error.issues.map((issue) => {
    const [index, ...rest] = issue.path;
    if (typeof index !== "number") {
      return `- pool: ${issue.message}`;
    }
    const title = titleAt(raw, index);
    const where = rest.length > 0 ? ` at ${rest.map(String).join(".")}` : "";
    return `- theme #${index}${title ? ` "${title}"` : ""}${where}: ${issue.message}`;
  });
  throw new Error(`Invalid theme pool (themes.json):\n${lines.join("\n")}`);
}

function titleAt(raw: unknown, index: number): string | null {
  if (!Array.isArray(raw)) return null;
  const entry: unknown = raw[index];
  if (typeof entry !== "object" || entry === null || !("title" in entry)) return null;
  return typeof entry.title === "string" ? entry.title : null;
}

/**
 * Draws one theme with the injected rng (plan §2 "Theme draw"). Returns a deep copy so the
 * caller can never change the pool.
 */
export function drawTheme(pool: readonly Theme[], rng: () => number): Theme {
  // Clamp so rng() values at or near 1 still land on the last theme.
  const index = Math.min(Math.max(Math.floor(rng() * pool.length), 0), pool.length - 1);
  const theme = pool[index];
  if (!theme) {
    throw new Error(`Cannot draw a theme (pool size ${pool.length}, index ${index})`);
  }
  return structuredClone(theme);
}

/** The validated theme pool; parsing runs while the server module graph loads. */
export const THEME_POOL: readonly Theme[] = parseThemePool(rawThemes);
