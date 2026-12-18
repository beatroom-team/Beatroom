import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Grid } from "./Grid";
import type { GridTrack } from "./TrackRow";

const STEPS = 16;
const empty = () => Array<string | null>(STEPS).fill(null);
const COLORS: Record<string, string> = { arda: "rgb(255, 93, 115)", emir: "rgb(34, 211, 238)" };
const colorFor = (userId: string) => COLORS[userId] ?? "gray";

function makeTracks(): GridTrack[] {
  const kick = empty();
  kick[0] = "arda";
  kick[8] = "emir";
  return [
    { id: "kick", pattern: kick },
    { id: "snare", pattern: empty() },
    { id: "hat", pattern: empty(), muted: true },
  ];
}

/** Toggles locally as the room store will, with `me` as the author. */
function Harness({ readOnly = false, playheadStep = null as number | null }) {
  const [tracks, setTracks] = useState(makeTracks);
  return (
    <Grid
      label="Main grid"
      tracks={tracks}
      colorFor={colorFor}
      playheadStep={playheadStep}
      readOnly={readOnly}
      onToggle={(trackId, step) =>
        setTracks((current) =>
          current.map((t) =>
            t.id === trackId
              ? { ...t, pattern: t.pattern.map((v, i) => (i === step ? (v ? null : "arda") : v)) }
              : t,
          ),
        )
      }
    />
  );
}

const cell = (name: string) => screen.getByRole("button", { name });

describe("Grid", () => {
  it("renders a labelled grid with one row per track and aria-pressed cells", () => {
    render(<Harness />);
    expect(screen.getByRole("grid", { name: "Main grid" })).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(3);
    expect(screen.getAllByRole("button")).toHaveLength(3 * STEPS);
    expect(cell("Kick, step 1")).toHaveAttribute("aria-pressed", "true");
    expect(cell("Kick, step 2")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("rowheader", { name: "Hat (muted)" })).toBeInTheDocument();
  });

  it("colors steps by their author", () => {
    render(<Harness />);
    const fill = (name: string) => cell(name).querySelector("span") as HTMLElement;
    expect(fill("Kick, step 1").style.backgroundColor).toBe(COLORS.arda);
    expect(fill("Kick, step 9").style.backgroundColor).toBe(COLORS.emir);
  });

  it("toggles a step on click", () => {
    render(<Harness />);
    fireEvent.click(cell("Snare, step 5"));
    expect(cell("Snare, step 5")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(cell("Snare, step 5"));
    expect(cell("Snare, step 5")).toHaveAttribute("aria-pressed", "false");
  });

  it("calls onToggle with the track id and step", () => {
    const onToggle = vi.fn();
    render(
      <Grid
        label="g"
        tracks={makeTracks()}
        colorFor={colorFor}
        playheadStep={null}
        onToggle={onToggle}
      />,
    );
    fireEvent.click(cell("Snare, step 3"));
    expect(onToggle).toHaveBeenCalledWith("snare", 2);
  });

  it("has one tab stop and moves focus with arrows, Home and End", () => {
    render(<Harness />);
    const tabbable = screen.getAllByRole("button").filter((b) => b.tabIndex === 0);
    expect(tabbable).toEqual([cell("Kick, step 1")]);

    const grid = screen.getByRole("grid");
    act(() => cell("Kick, step 1").focus());
    fireEvent.keyDown(grid, { key: "ArrowRight" });
    expect(cell("Kick, step 2")).toHaveFocus();
    fireEvent.keyDown(grid, { key: "ArrowDown" });
    expect(cell("Snare, step 2")).toHaveFocus();
    fireEvent.keyDown(grid, { key: "End" });
    expect(cell("Snare, step 16")).toHaveFocus();
    fireEvent.keyDown(grid, { key: "Home", ctrlKey: true });
    expect(cell("Kick, step 1")).toHaveFocus();
  });

  it("moves the tab stop to a clicked cell", () => {
    render(<Harness />);
    act(() => cell("Snare, step 7").focus());
    expect(cell("Snare, step 7")).toHaveAttribute("tabindex", "0");
    expect(cell("Kick, step 1")).toHaveAttribute("tabindex", "-1");
  });

  it("marks the playhead step in every row", () => {
    render(<Harness playheadStep={4} />);
    expect(cell("Kick, step 5")).toHaveAttribute("aria-current", "step");
    expect(cell("Hat, step 5")).toHaveAttribute("aria-current", "step");
    expect(cell("Kick, step 4")).not.toHaveAttribute("aria-current");
  });

  it("ignores toggles when read-only but stays navigable", () => {
    render(<Harness readOnly />);
    expect(screen.getByRole("grid")).toHaveAttribute("aria-readonly", "true");
    fireEvent.click(cell("Snare, step 1"));
    expect(cell("Snare, step 1")).toHaveAttribute("aria-pressed", "false");

    act(() => cell("Kick, step 1").focus());
    fireEvent.keyDown(screen.getByRole("grid"), { key: "ArrowRight" });
    expect(cell("Kick, step 2")).toHaveFocus();
  });
});

/** A mouse press, drag and release as the browser sends them. */
let pressedName: string | null = null;
function press(name: string) {
  pressedName = name;
  fireEvent.pointerDown(cell(name), { pointerId: 1, button: 0, pointerType: "mouse" });
}
function slideTo(name: string) {
  fireEvent.pointerMove(cell(name), { pointerId: 1, buttons: 1, pointerType: "mouse" });
}
function release(name: string) {
  fireEvent.pointerUp(cell(name), { pointerId: 1, button: 0, pointerType: "mouse" });
  // The browser clicks a button only when the press and the release hit that same button;
  // otherwise the click goes to their common ancestor, which toggles nothing.
  if (name === pressedName) fireEvent.click(cell(name), { detail: 1 });
  else fireEvent.click(screen.getByRole("grid"), { detail: 1 });
  pressedName = null;
}
const pressed = (name: string) => cell(name).getAttribute("aria-pressed");

describe("press and drag", () => {
  it("turns on every step you slide over, then plays them like any other", () => {
    render(<Harness />);
    press("Snare, step 1");
    slideTo("Snare, step 2");
    slideTo("Snare, step 3");
    slideTo("Snare, step 4");
    release("Snare, step 4");
    for (const step of [1, 2, 3, 4]) expect(pressed(`Snare, step ${step}`)).toBe("true");
    expect(pressed("Snare, step 5")).toBe("false");
  });

  it("fills the steps a fast swipe jumped over", () => {
    render(<Harness />);
    press("Snare, step 1");
    // The browser reports the pointer every few pixels: one move can land 4 pads on.
    slideTo("Snare, step 5");
    release("Snare, step 5");
    for (const step of [1, 2, 3, 4, 5]) expect(pressed(`Snare, step ${step}`)).toBe("true");
  });

  it("toggles once for a plain click, not twice (press and click)", () => {
    const onToggle = vi.fn();
    render(
      <Grid
        label="g"
        tracks={makeTracks()}
        colorFor={colorFor}
        playheadStep={null}
        onToggle={onToggle}
      />,
    );
    press("Snare, step 3");
    release("Snare, step 3");
    expect(onToggle).toHaveBeenCalledOnce();
    expect(onToggle).toHaveBeenCalledWith("snare", 2);
  });

  it("erases when the press starts on a step that is on, and skips steps already off", () => {
    render(<Harness />);
    // Kick has steps 1 (arda) and 9 (emir) on.
    press("Kick, step 1");
    for (let step = 2; step <= 9; step++) slideTo(`Kick, step ${step}`);
    release("Kick, step 9");
    expect(pressed("Kick, step 1")).toBe("false");
    expect(pressed("Kick, step 9")).toBe("false");
    expect(pressed("Kick, step 5")).toBe("false");
  });

  it("changes each step once per stroke, even if you slide back over it", () => {
    render(<Harness />);
    press("Snare, step 1");
    slideTo("Snare, step 2");
    slideTo("Snare, step 1");
    slideTo("Snare, step 2");
    release("Snare, step 2");
    expect(pressed("Snare, step 1")).toBe("true");
    expect(pressed("Snare, step 2")).toBe("true");
  });

  it("stops painting once the button is released, even outside the grid", () => {
    render(<Harness />);
    press("Snare, step 1");
    slideTo("Snare, step 2");
    fireEvent.pointerUp(window, { pointerId: 1 });
    slideTo("Snare, step 3");
    expect(pressed("Snare, step 2")).toBe("true");
    expect(pressed("Snare, step 3")).toBe("false");
  });

  it("does nothing when moving without a press, or when read-only", () => {
    render(<Harness readOnly />);
    slideTo("Snare, step 2");
    press("Snare, step 1");
    slideTo("Snare, step 3");
    expect(pressed("Snare, step 1")).toBe("false");
    expect(pressed("Snare, step 3")).toBe("false");
  });

  it("ignores right-clicks", () => {
    render(<Harness />);
    fireEvent.pointerDown(cell("Snare, step 1"), { pointerId: 1, button: 2, pointerType: "mouse" });
    slideTo("Snare, step 2");
    expect(pressed("Snare, step 1")).toBe("false");
    expect(pressed("Snare, step 2")).toBe("false");
  });

  it("never paints with a touch: a swipe scrolls, a tap toggles one step (#151)", () => {
    render(<Harness />);
    const touch = { pointerId: 2, button: 0, pointerType: "touch" };
    fireEvent.pointerDown(cell("Snare, step 1"), touch);
    fireEvent.pointerMove(cell("Snare, step 2"), { ...touch, buttons: 1 });
    fireEvent.pointerMove(cell("Snare, step 3"), { ...touch, buttons: 1 });
    expect(pressed("Snare, step 1")).toBe("false");
    expect(pressed("Snare, step 2")).toBe("false");
    expect(pressed("Snare, step 3")).toBe("false");

    // The tap's own click is what toggles, exactly once.
    fireEvent.pointerUp(cell("Snare, step 1"), touch);
    fireEvent.click(cell("Snare, step 1"), { detail: 1 });
    expect(pressed("Snare, step 1")).toBe("true");
  });
});

describe("per-track state (Chaos)", () => {
  it("locks one row, adds its status to the header and shows the owner color", () => {
    const onToggle = vi.fn();
    render(
      <Grid
        label="Chaos grid"
        tracks={[
          { id: "kick", pattern: Array<string | null>(16).fill(null), status: "yours" },
          {
            id: "snare",
            pattern: Array<string | null>(16).fill(null),
            locked: true,
            accent: "#22d3ee",
            status: "Ana's, frozen",
            muted: true,
          },
        ]}
        colorFor={() => "#fff"}
        playheadStep={null}
        onToggle={onToggle}
      />,
    );
    const snare = screen.getByRole("rowheader", { name: "Snare (Ana's, frozen, muted)" });
    expect(snare).toHaveStyle({ borderLeftColor: "#22d3ee" });
    fireEvent.click(screen.getByRole("button", { name: "Snare, step 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Kick, step 1" }));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledWith("kick", 0);
  });
});
