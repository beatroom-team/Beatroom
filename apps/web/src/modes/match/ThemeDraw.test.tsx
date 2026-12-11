import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeDraw } from "./ThemeDraw";
import type { Theme } from "./lobbyRules";

const theme: Theme = {
  title: "Lo-fi",
  bpm: 85,
  constraints: [
    { kind: "maxTracks", value: 4 },
    { kind: "requireStep", trackId: "clap", steps: [4, 12] },
  ],
};

afterEach(() => {
  vi.useRealTimers();
});

describe("ThemeDraw", () => {
  it("flicks through decoys, then reveals the title, BPM and constraints", () => {
    vi.useFakeTimers();
    const start = Date.now();
    render(
      <ThemeDraw
        theme={theme}
        buildStartsAt={start + 6200}
        now={Date.now}
        decoys={["Minimal", "Drumless"]}
        shuffleMs={1200}
      />,
    );
    expect(screen.getByText("Drawing a theme…")).toBeInTheDocument();
    expect(screen.queryByText("85 BPM")).not.toBeInTheDocument();
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1200);
    });
    expect(screen.getByRole("heading", { name: "Lo-fi" })).toBeInTheDocument();
    expect(screen.getByText("85 BPM")).toBeInTheDocument();
    const constraints = screen.getByRole("list", { name: "Constraints" });
    expect(constraints).toHaveTextContent("Max 4 tracks");
    expect(constraints).toHaveTextContent("Clap on steps 5 and 13");
    expect(screen.getByRole("timer", { name: "Build starts in" })).toHaveTextContent("0:05");
  });

  it("reveals at once without decoys and counts down to the build", () => {
    render(<ThemeDraw theme={theme} buildStartsAt={5000} now={() => 0} />);
    expect(screen.getByRole("heading", { name: "Lo-fi" })).toBeInTheDocument();
    expect(screen.getByRole("timer", { name: "Build starts in" })).toHaveTextContent("0:05");
  });
});
