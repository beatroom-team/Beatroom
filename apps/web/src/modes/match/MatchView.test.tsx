import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { roomStore } from "../../store/roomStore";
import { MatchView } from "./MatchView";

afterEach(() => {
  vi.useRealTimers();
});

beforeEach(() => {
  roomStore.getState().enterRoom({ code: "k7x2mq", mode: "duel" });
});

function renderMatch(role: "player" | "spectator" = "player", mode: "duel" | "team" = "duel") {
  render(
    <MemoryRouter>
      <ToastProvider>
        <MatchView
          roomCode="k7x2mq"
          mode={mode}
          me={{ id: "me", nickname: "Arda", color: "#fff", role }}
          now={Date.now}
          rng={() => 0}
          shuffleMs={0}
          countdownMs={5000}
          buildMs={10_000}
          lockedMs={1000}
          practiceReadyMs={3000}
          spectatorBuildMs={4000}
          votingMs={10_000}
          practiceVoteMs={1000}
          closedMs={500}
        />
      </ToastProvider>
    </MemoryRouter>,
  );
}

/** Advances fake time a second at a time, letting effects re-arm their timers. */
function tick(seconds: number) {
  for (let i = 0; i < seconds; i++) {
    act(() => {
      vi.advanceTimersByTime(1000);
    });
  }
}

describe("MatchView (local stand-in)", () => {
  it("goes lobby → Ready → theme draw → build → locked → reveal → voting → results", () => {
    vi.useFakeTimers();
    renderMatch();
    expect(screen.getByText("Waiting for a player on side A")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Join side B" }));
    expect(screen.getByText("Waiting for Arda to get ready")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ready" }));
    expect(screen.getByRole("heading", { name: "Lo-fi" })).toBeInTheDocument();
    expect(screen.getByRole("timer", { name: "Build starts in" })).toHaveTextContent("0:05");

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByRole("timer", { name: "Build" })).toHaveTextContent("0:10");
    fireEvent.click(screen.getByRole("button", { name: "Kick, step 1" }));
    expect(screen.getByRole("button", { name: "Kick, step 1" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("Max 4 tracks")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getByText(/Grids are locked/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Kick, step 2" }));
    expect(screen.getByRole("button", { name: "Kick, step 2" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole("heading", { name: "Side A plays in 2…" })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2000 + 2 * 2824 + 100);
    });
    expect(screen.getByRole("heading", { name: "Side B is playing" })).toBeInTheDocument();
    // My side's beat, as I built it, is revealed.
    expect(screen.getByRole("grid", { name: "Side B beat" })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2 * 2824);
    });
    // Players watch the vote but can't cast one.
    expect(screen.getByRole("heading", { name: "Vote" })).toBeInTheDocument();
    expect(screen.getByText(/Spectators are voting/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Vote for side A/ })).not.toBeInTheDocument();

    // Five practice votes, one a second, close the vote early.
    tick(5);
    expect(screen.getByRole("img", { name: /^Side A 5, side B 0/ })).toBeInTheDocument();
    tick(1);
    expect(screen.getByRole("heading", { name: "And the winner is…" })).toBeInTheDocument();
    tick(2);
    expect(screen.getByRole("heading", { name: "Side B wins!" })).toBeInTheDocument();
    expect(screen.getByText(/Sample scores/)).toBeInTheDocument();
    // My side's real vote count sits next to the sample vote score.
    expect(screen.getByRole("row", { name: /Votes/ })).toHaveTextContent("5 votes");

    // The outcome screen (#139): one record per side, the loop starts as it opens.
    fireEvent.click(screen.getByRole("button", { name: "See the records" }));
    expect(
      screen.getByRole("heading", { name: /^Face-Off Session · .* · Side A$/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Side B" }));
    expect(screen.getByRole("button", { name: "Side B" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: /· Side B$/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to the scores" }));
    expect(screen.getByRole("heading", { name: "Side B wins!" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Rematch" }));
    expect(screen.getByRole("button", { name: "Ready" })).toHaveAttribute("aria-pressed", "false");
  });

  it("runs a Team Battle with team names and a teammate on the shared grid", () => {
    vi.useFakeTimers();
    renderMatch("player", "team");
    expect(screen.getByRole("heading", { name: "Tag Team lobby" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Join team A" }));
    expect(screen.getAllByText(/^Practice \d$/)).toHaveLength(3);
    expect(screen.getByText("Waiting for Arda to get ready")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ready" }));
    tick(5);
    expect(screen.getByText("Sharing this grid with Practice 1")).toBeInTheDocument();
    const grid = screen.getByRole("grid", { name: "Team A grid" });
    expect(within(grid).queryAllByRole("button", { pressed: true })).toHaveLength(0);

    // The practice teammate places a step every 4 s on the grid we share.
    tick(4);
    expect(within(grid).queryAllByRole("button", { pressed: true })).toHaveLength(1);
  });

  it("lets spectators watch the lobby and build, then vote once", () => {
    vi.useFakeTimers();
    renderMatch("spectator");
    expect(screen.getByRole("heading", { name: "Face-Off lobby" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ready" })).not.toBeInTheDocument();
    expect(screen.getByText("Spectator")).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole("heading", { name: "Lo-fi" })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByRole("heading", { name: "Both sides are building" })).toBeInTheDocument();
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
    // No practice skip button for spectators: controls stay hidden.
    expect(screen.queryByRole("button", { name: /End the build/ })).not.toBeInTheDocument();

    // Build 4 s, locked 1 s, reveal lead-in 2 s, then 4 loops at 85 BPM (~2.8 s each).
    tick(4 + 1 + 2 + 12);
    expect(screen.getByRole("heading", { name: "Vote" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Vote for side A/ }));
    expect(screen.getByRole("button", { name: /^Vote for side A/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: /^Vote for side B/ })).toBeDisabled();
    expect(screen.getByText("You voted for side A. Thanks!")).toBeInTheDocument();
  });

  it("builds keys on your own side and reveals them with your beat", () => {
    vi.useFakeTimers();
    localStorage.clear();
    renderMatch();
    fireEvent.click(screen.getByRole("button", { name: "Join side B" }));
    fireEvent.click(screen.getByRole("button", { name: "Ready" }));
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    fireEvent.click(screen.getByRole("button", { name: "D4, step 1" }));
    expect(roomStore.getState().grids.B!.keys.notes).toEqual([{ step: 0, pitch: 62, by: "me" }]);
    // The opponent's grid stays private: no side A keys before the reveal.
    expect(screen.queryByRole("grid", { name: "Side A keys" })).not.toBeInTheDocument();

    // Time up, the locked pause, then the reveal's lead-in and side A's two loops.
    tick(10 + 1 + 2 + 8);
    expect(screen.getByRole("grid", { name: "Side B keys" })).toHaveAttribute(
      "aria-readonly",
      "true",
    );
  });
});
