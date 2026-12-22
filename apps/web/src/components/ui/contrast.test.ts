// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../../index.css", import.meta.url), "utf8");

/** WCAG 2.x relative luminance of a #rrggbb color. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** `top` at `alpha` over `bottom`. */
function mix(top: string, bottom: string, alpha: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  return `#${[1, 3, 5]
    .map((i) => Math.round(channel(top, i) * alpha + channel(bottom, i) * (1 - alpha)))
    .map((c) => c.toString(16).padStart(2, "0"))
    .join("")}`;
}

function token(name: string): string {
  const match = new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (!match?.[1]) throw new Error(`no token --color-${name}`);
  return match[1];
}

// Text-on-background pairs the components use (#61). AA: 4.5 for normal text.
const PAIRS: [text: string, background: string][] = [
  ...[
    "ink",
    "ink-muted",
    "ink-subtle",
    "accent-strong",
    "warning",
    "success",
    "danger",
    "player-1",
    "player-2",
    "player-3",
    "player-4",
  ].flatMap((t) =>
    ["surface-950", "surface-900", "surface-800"].map((b): [string, string] => [t, b]),
  ),
  ["ink", "surface-700"],
  ["ink-muted", "surface-700"],
  ["ink-subtle", "surface-700"],
  ["danger", "surface-900"],
  // Labels in player colors (cursors) use the darkest surface as text.
  ...[1, 2, 3, 4].map((n): [string, string] => ["surface-950", `player-${n}`]),
];

describe("design token contrast (WCAG AA)", () => {
  it.each(PAIRS)("%s on %s is at least 4.5:1", (text, background) => {
    expect(contrast(token(text), token(background))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["accent", "success", "warning", "danger"])("%s badge text on its tint", (tone) => {
    // Badge fills are 15% of the tone over the surface (Badge.tsx).
    const text = tone === "accent" ? "accent-strong" : tone;
    for (const surface of ["surface-950", "surface-900", "surface-800"]) {
      const tint = mix(token(tone), token(surface), 0.15);
      expect(contrast(token(text), tint)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("filled buttons keep white text readable", () => {
    // Cream fills take dark text, never white (docs/visual-direction.md §2).
    expect(contrast(token("surface-950"), token("accent"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#ffffff", token("danger-strong"))).toBeGreaterThanOrEqual(4.5);
  });
});
