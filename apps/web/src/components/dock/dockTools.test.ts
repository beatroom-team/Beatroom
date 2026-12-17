import { describe, expect, it } from "vitest";
import { DOCK_TOOLS, dockScale, nextDockIndex, toggleTool } from "./dockTools";

describe("toggleTool", () => {
  it("opens a closed tool and switches between tools", () => {
    expect(toggleTool(null, "mixer")).toBe("mixer");
    expect(toggleTool("mixer", "effects")).toBe("effects");
  });

  it("closes the tool that is already open", () => {
    expect(toggleTool("keys", "keys")).toBeNull();
  });
});

describe("dockScale", () => {
  it("is 1 everywhere without hover", () => {
    expect(DOCK_TOOLS.map((_, i) => dockScale(i, null))).toEqual([1, 1, 1, 1, 1]);
  });

  it("grows the hovered icon most, its neighbours a little, the rest not at all", () => {
    expect(DOCK_TOOLS.map((_, i) => dockScale(i, 2))).toEqual([1, 1.12, 1.3, 1.12, 1]);
    expect(dockScale(0, 0)).toBe(1.3);
    expect(dockScale(4, 0)).toBe(1);
  });
});

describe("nextDockIndex", () => {
  it("moves with the arrows in either orientation and wraps", () => {
    expect(nextDockIndex(0, "ArrowDown", 5)).toBe(1);
    expect(nextDockIndex(0, "ArrowRight", 5)).toBe(1);
    expect(nextDockIndex(4, "ArrowDown", 5)).toBe(0);
    expect(nextDockIndex(0, "ArrowUp", 5)).toBe(4);
    expect(nextDockIndex(2, "ArrowLeft", 5)).toBe(1);
  });

  it("jumps to the ends with Home and End and ignores other keys", () => {
    expect(nextDockIndex(3, "Home", 5)).toBe(0);
    expect(nextDockIndex(1, "End", 5)).toBe(4);
    expect(nextDockIndex(1, "Enter", 5)).toBeNull();
  });
});
