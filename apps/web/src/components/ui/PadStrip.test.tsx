import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PadStrip } from "./PadStrip";
import { PLAYER_COLORS } from "./tokens";

describe("PadStrip", () => {
  it("draws one hidden bar of 16 pads, lit in every player color", () => {
    const { container } = render(<PadStrip />);
    const strip = container.firstElementChild!;
    expect(strip).toHaveAttribute("aria-hidden", "true");
    const pads = [...strip.children] as HTMLElement[];
    expect(pads).toHaveLength(16);
    const lit = new Set(pads.map((p) => p.style.background).filter(Boolean));
    expect(lit.size).toBe(PLAYER_COLORS.length);
  });
});
