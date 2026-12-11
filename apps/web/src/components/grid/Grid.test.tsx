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
