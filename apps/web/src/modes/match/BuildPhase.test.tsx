import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GridTrack } from "../../components/grid";
import { BuildPhase } from "./BuildPhase";
import type { Theme } from "./lobbyRules";

const theme: Theme = {
  title: "Lo-fi",
  bpm: 85,
  constraints: [
    { kind: "maxTracks", value: 4 },
    { kind: "requireStep", trackId: "clap", steps: [4] },
  ],
};
const empty = (id: string): GridTrack => ({ id, pattern: Array<string | null>(16).fill(null) });
const tracks = [empty("kick"), empty("clap")];

beforeEach(() => localStorage.clear());
afterEach(() => {
  vi.useRealTimers();
});

describe("BuildPhase", () => {
  it("shows the private grid, the constraint checklist and the countdown", () => {
    const onToggle = vi.fn();
    render(
      <BuildPhase
        theme={theme}
        endsAt={180_000}
        now={() => 0}
        side="A"
        tracks={tracks}
        colorFor={() => "#fff"}
        onToggle={onToggle}
      />,
    );
    expect(screen.getByRole("timer", { name: "Build" })).toHaveTextContent("3:00");
    expect(screen.getByText("Max 4 tracks").parentElement).toHaveTextContent("(met)");
    expect(screen.getByText("Clap on step 5").parentElement).toHaveTextContent("(not met yet)");
    fireEvent.click(screen.getByRole("button", { name: "Clap, step 5" }));
    expect(onToggle).toHaveBeenCalledWith("clap", 4);
  });

  it("locks the grid at time up", () => {
    vi.useFakeTimers();
    const start = Date.now();
    const onToggle = vi.fn();
    render(
      <BuildPhase
        theme={theme}
        endsAt={start + 1000}
        now={Date.now}
        side="A"
        tracks={tracks}
        colorFor={() => "#fff"}
        onToggle={onToggle}
      />,
    );
    expect(screen.queryByText(/Grids are locked/)).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByText(/Grids are locked/)).toBeInTheDocument();
    expect(screen.getByRole("grid")).toHaveAttribute("aria-readonly", "true");
    fireEvent.click(screen.getByRole("button", { name: "Kick, step 1" }));
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("shows spectators the theme but no grid", () => {
    render(<BuildPhase theme={theme} endsAt={180_000} now={() => 0} />);
    expect(screen.getByRole("heading", { name: "Both sides are building" })).toBeInTheDocument();
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
    expect(screen.getByText("Clap on step 5")).toBeInTheDocument();
  });

  it("puts the side's keys under its grid and locks them at time up", () => {
    vi.useFakeTimers();
    const start = Date.now();
    const onToggleNote = vi.fn();
    const onPreviewNote = vi.fn();
    render(
      <BuildPhase
        theme={theme}
        endsAt={start + 1000}
        now={Date.now}
        side="A"
        tracks={tracks}
        colorFor={() => "#fff"}
        onToggle={vi.fn()}
        notes={[{ step: 0, pitch: 60, by: "me" }]}
        onToggleNote={onToggleNote}
        onPreviewNote={onPreviewNote}
      />,
    );
    expect(screen.getByRole("button", { name: "C4, step 1" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "G4, step 2" }));
    expect(onToggleNote).toHaveBeenCalledWith(1, 67);
    expect(onPreviewNote).toHaveBeenCalledWith(67);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole("grid", { name: "Side A keys" })).toHaveAttribute(
      "aria-readonly",
      "true",
    );
  });
});
