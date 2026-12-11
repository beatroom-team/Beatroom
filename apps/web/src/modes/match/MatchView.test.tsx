import { act, fireEvent, render, screen } from "@testing-library/react";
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
        />
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe("MatchView (local stand-in)", () => {
  it("goes lobby → Ready → theme draw → build → locked → reveal → voting", () => {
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
    expect(screen.getByRole("heading", { name: "Voting comes next" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to lobby" }));
    expect(screen.getByRole("button", { name: "Ready" })).toHaveAttribute("aria-pressed", "false");
  });

  it("fills a Team Battle with three practice players", () => {
    renderMatch("player", "team");
    fireEvent.click(screen.getByRole("button", { name: "Join side A" }));
    expect(screen.getAllByText(/^Practice \d$/)).toHaveLength(3);
    expect(screen.getByText("Waiting for Arda to get ready")).toBeInTheDocument();
  });

  it("lets spectators watch the lobby, then the build without grids", () => {
    vi.useFakeTimers();
    renderMatch("spectator");
    expect(screen.getByRole("heading", { name: "Duel lobby" })).toBeInTheDocument();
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
  });
});
