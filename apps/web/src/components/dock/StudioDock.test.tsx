import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { StudioDock } from "./StudioDock";
import { JAM_DOCK_TOOLS, toggleTool, type DockToolId } from "./dockTools";

function Harness({ start = "keys" as DockToolId | null }) {
  const [active, setActive] = useState<DockToolId | null>(start);
  return (
    <>
      <StudioDock
        tools={JAM_DOCK_TOOLS}
        active={active}
        onSelect={(t) => setActive(toggleTool(active, t))}
        panelId="p"
      />
      <output aria-label="open tool">{active ?? "none"}</output>
    </>
  );
}

const tool = (name: string) => screen.getByRole("button", { name });
const openTool = () => screen.getByRole("status", { name: "open tool" }).textContent;

describe("StudioDock", () => {
  it("lists every tool and marks the open one", () => {
    render(<Harness />);
    expect(screen.getByRole("toolbar", { name: "Studio tools" })).toBeInTheDocument();
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "Keys",
      "Mixer",
      "Effects",
      "Visualizer",
      "Shortcuts",
    ]);
    expect(tool("Keys")).toHaveAttribute("aria-pressed", "true");
    expect(tool("Keys")).toHaveAttribute("aria-controls", "p");
    expect(tool("Mixer")).toHaveAttribute("aria-pressed", "false");
  });

  it("switches tools on click and closes the open one on a second click", () => {
    render(<Harness />);
    fireEvent.click(tool("Effects"));
    expect(openTool()).toBe("effects");
    expect(tool("Effects")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(tool("Effects"));
    expect(openTool()).toBe("none");
  });

  it("keeps one icon in the tab order and moves focus with the arrow keys", () => {
    render(<Harness start={null} />);
    expect(tool("Keys")).toHaveAttribute("tabindex", "0");
    tool("Keys").focus();
    fireEvent.keyDown(tool("Keys"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(tool("Mixer"));
    expect(tool("Mixer")).toHaveAttribute("tabindex", "0");
    expect(tool("Keys")).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(document.activeElement).toBe(tool("Shortcuts"));
  });

  it("magnifies the icon under a mouse and its neighbours, and resets on leave", () => {
    render(<Harness />);
    fireEvent.pointerEnter(tool("Effects"), { pointerType: "mouse" });
    expect(tool("Effects").style.transform).toBe("scale(1.3)");
    expect(tool("Mixer").style.transform).toBe("scale(1.12)");
    expect(tool("Keys").style.transform).toBe("scale(1)");
    fireEvent.pointerLeave(screen.getByRole("toolbar"));
    expect(tool("Effects").style.transform).toBe("scale(1)");
  });
});
