import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Results, type ResultsProps } from "./Results";
import type { MatchResults } from "./scoreDisplay";

/** Side B wins on votes despite a lower algorithm score (the 60/40 split, plan §7). */
const RESULTS: MatchResults = {
  scores: {
    A: {
      groove: 22,
      density: 16,
      syncopation: 11,
      variety: 15,
      theme: 20,
      algorithm: 84,
      vote: 40,
      final: 66.4,
    },
    B: {
      groove: 18,
      density: 18,
      syncopation: 13,
      variety: 18,
      theme: 10,
      algorithm: 77,
      vote: 60,
      final: 70.2,
    },
  },
  winner: "B",
  judgeComment:
    "Side B's hats danced around the beat and the crowd loved it. Side A nailed the theme but played it safe.",
};

afterEach(() => {
  vi.useRealTimers();
});

function renderResults(props: Partial<ResultsProps> = {}) {
  const onRematch = vi.fn();
  render(
    <MemoryRouter>
      <Results
        results={RESULTS}
        players={{ A: ["Ana"], B: ["Ben"] }}
        votes={{ A: 2, B: 3 }}
        canRematch
        onRematch={onRematch}
        suspenseMs={0}
        {...props}
      />
    </MemoryRouter>,
  );
  return onRematch;
}

describe("Results", () => {
  it("builds suspense, then reveals the winner and the final scores", () => {
    vi.useFakeTimers();
    renderResults({ suspenseMs: 1500 });
    expect(screen.getByRole("heading", { name: "And the winner is…" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(screen.getByRole("heading", { name: "Side B wins!" })).toBeInTheDocument();
    expect(screen.getByText("Ben")).toBeInTheDocument();
    expect(
      screen.getByText((_, el) => el?.tagName === "P" && el.textContent === "70 – 66"),
    ).toBeInTheDocument();
  });

  it("shows the breakdown for both sides as sent, with vote share and final", () => {
    renderResults();
    const table = screen.getByRole("table", { name: "Score breakdown" });
    const row = (name: RegExp) => within(table).getByRole("row", { name });
    expect(row(/Groove/)).toHaveTextContent("22 / 25");
    expect(row(/Groove/)).toHaveTextContent("18 / 25");
    expect(row(/Theme compliance/)).toHaveTextContent("20 / 20");
    expect(row(/Algorithm/)).toHaveTextContent("84 / 100");
    expect(row(/Votes/)).toHaveTextContent("40 · 2 votes");
    expect(row(/Votes/)).toHaveTextContent("60 · 3 votes");
    expect(row(/Final/)).toHaveTextContent("6670");
  });

  it("says there were no spectators instead of a vote count when nobody watched", () => {
    renderResults({ votes: { A: 0, B: 0 }, noSpectators: true });
    const row = within(screen.getByRole("table", { name: "Score breakdown" })).getByRole("row", {
      name: /Votes/,
    });
    expect(row).toHaveTextContent("No spectators");
    expect(row).not.toHaveTextContent("No votes yet");
  });

  it("shows the judge comment", () => {
    renderResults();
    expect(screen.getByText(/hats danced around the beat/)).toBeInTheDocument();
    expect(screen.getByText("The judge")).toBeInTheDocument();
  });

  it("offers players a rematch and a way out", () => {
    const onRematch = renderResults();
    fireEvent.click(screen.getByRole("button", { name: "Rematch" }));
    expect(onRematch).toHaveBeenCalled();
    expect(screen.getByRole("link", { name: "Leave" })).toHaveAttribute("href", "/");
  });

  it("gives spectators only Leave", () => {
    renderResults({ canRematch: false });
    expect(screen.queryByRole("button", { name: "Rematch" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Leave" })).toBeInTheDocument();
  });

  it("labels sample scores", () => {
    renderResults({ sample: true });
    expect(screen.getByText(/Sample scores/)).toBeInTheDocument();
  });

  it("names the winning team in Team Battle", () => {
    renderResults({ mode: "team", players: { A: ["Ana", "Cem"], B: ["Ben", "Dan"] } });
    expect(screen.getByRole("heading", { name: "Team B wins!" })).toBeInTheDocument();
    expect(screen.getByText("Ben & Dan")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Team A/ })).toBeInTheDocument();
  });

  it("opens the records from the results, for players and spectators alike", () => {
    const onSeeRecords = vi.fn();
    renderResults({ canRematch: false, onSeeRecords });
    fireEvent.click(screen.getByRole("button", { name: "See the records" }));
    expect(onSeeRecords).toHaveBeenCalledOnce();
  });

  it("hides the records button when there is nothing to open", () => {
    renderResults();
    expect(screen.queryByRole("button", { name: "See the records" })).not.toBeInTheDocument();
  });
});
