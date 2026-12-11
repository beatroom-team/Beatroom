import { act, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { roomStore } from "../../store/roomStore";
import { ChaosView } from "./ChaosView";

const ME = { id: "me", nickname: "Arda", color: "#ff5d73", role: "player" as const };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function renderChaos() {
  render(
    <MemoryRouter>
      <ToastProvider>
        <ChaosView
          roomCode="k7x2mq"
          me={ME}
          now={Date.now}
          rng={() => 0.3}
          roundMs={60_000}
          practiceStepMs={60_000}
        />
      </ToastProvider>
    </MemoryRouter>,
  );
}

const tick = (seconds: number) => {
  for (let i = 0; i < seconds; i++) {
    act(() => {
      vi.advanceTimersByTime(1000);
    });
  }
};

describe("ChaosView", () => {
  it("colors tracks by owner and lets you edit only yours", () => {
    renderChaos();
    const owners = screen.getByRole("complementary", { name: "Who owns what" });
    expect(within(owners).getByText("Kick, Bass")).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Kick (yours)" })).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Snare (Practice 1's)" })).toBeInTheDocument();

    act(() => {
      screen.getByRole("button", { name: "Kick, step 1" }).click();
    });
    expect(screen.getByRole("button", { name: "Kick, step 1" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    act(() => {
      screen.getByRole("button", { name: "Snare, step 1" }).click();
    });
    expect(roomStore.getState().grids.main!.tracks[1]!.pattern[0]).toBeNull();
    expect(screen.getByRole("region", { name: "Your tracks" })).toBeInTheDocument();
  });

  it("announces events, follows ownership changes and ends the round", () => {
    renderChaos();
    // rng 0.3: first event after 28 s, a Track Swap (index 1 of the five types).
    tick(28);
    expect(screen.getByRole("status", { name: "Chaos event" })).toHaveTextContent("Track Swap");
    // Ownership rotated: Practice 3's Clap is ours now, our Kick went to Practice 1.
    expect(screen.getByRole("rowheader", { name: "Clap (yours)" })).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Kick (Practice 1's)" })).toBeInTheDocument();
    tick(33);
    expect(screen.getByRole("heading", { name: "Round over" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export beat" })).toBeInTheDocument();
    expect(screen.getByRole("grid", { name: "Chaos grid" })).toHaveAttribute(
      "aria-readonly",
      "true",
    );
  });
});
