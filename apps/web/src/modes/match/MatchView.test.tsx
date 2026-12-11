import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { MatchView } from "./MatchView";

afterEach(() => {
  vi.useRealTimers();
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
        />
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe("MatchView (local stand-in)", () => {
  it("goes lobby → pick side → Ready → theme draw → build", () => {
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
    expect(screen.getByRole("heading", { name: "Build: Lo-fi" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Back to lobby" }));
    expect(screen.getByRole("button", { name: "Ready" })).toHaveAttribute("aria-pressed", "false");
  });

  it("fills a Team Battle with three practice players", () => {
    renderMatch("player", "team");
    fireEvent.click(screen.getByRole("button", { name: "Join side A" }));
    expect(screen.getAllByText(/^Practice \d$/)).toHaveLength(3);
    expect(screen.getByText("Waiting for Arda to get ready")).toBeInTheDocument();
  });

  it("shows spectators the lobby without controls", () => {
    renderMatch("spectator");
    expect(screen.getByRole("heading", { name: "Duel lobby" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ready" })).not.toBeInTheDocument();
    expect(screen.getByText("Spectator")).toBeInTheDocument();
  });
});
