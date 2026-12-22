import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PresenceUser } from "../../components/presence";
import { reviewOf } from "../../test/reviewFixture";
import { TestProviders } from "../../test/TestProviders";
import { fakeAudioEngine } from "../../test/fakeAudioEngine";
import { chaosStore } from "../../store/chaosStore";
import { roomStore, type RoomIntent } from "../../store/roomStore";
import { ChaosView } from "./ChaosView";

vi.mock("../../audio", () => import("../../test/fakeAudioEngine").then((m) => m.fakeAudioModule));

const ME = { id: "u-arda", nickname: "Arda", color: "#ff5d73", role: "player" as const };
const BOB = { id: "u-bob", nickname: "Bob", color: "#4dd4ac", role: "player" as const };
const SAM = { id: "u-sam", nickname: "Sam", color: "#f6c945", role: "spectator" as const };

const INITIAL_OWNERSHIP = {
  "u-arda": ["kick", "hat", "bass", "keys"],
  "u-bob": ["snare", "clap", "synth"],
};

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(10_000);
  chaosStore.getState().reset();
  roomStore.getState().reset();
});
afterEach(() => {
  vi.useRealTimers();
});

function renderChaos(
  me: PresenceUser = ME,
  users: PresenceUser[] = [ME, BOB],
  ownership: Record<string, string[]> = INITIAL_OWNERSHIP,
) {
  roomStore.getState().enterRoom({ code: "k7x2mq", mode: "chaos", users });
  chaosStore.getState().receiveStarted(ownership, 70_000);
  render(
    <MemoryRouter>
      <TestProviders>
        <ChaosView roomCode="k7x2mq" me={me} now={Date.now} />
      </TestProviders>
    </MemoryRouter>,
  );
}

/** Opens a studio tool from the dock. */
const openTool = (name: string) =>
  act(() => {
    within(screen.getByRole("toolbar", { name: "Studio tools" }))
      .getByRole("button", { name })
      .click();
  });

describe("ChaosView (#188)", () => {
  it("colors tracks by real server owners and lets you edit only yours (no practice bots)", () => {
    renderChaos();
    const owners = screen.getByRole("list", { name: "Who owns what" });
    expect(within(owners).getByText("Kick, Hat, Bass, Keys")).toBeInTheDocument();
    expect(within(owners).getByText("Snare, Clap, Synth")).toBeInTheDocument();
    expect(screen.queryByText(/Practice/)).not.toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Kick (yours)" })).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Snare (Bob's)" })).toBeInTheDocument();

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

    // Mixer and Effects show only your own tracks.
    openTool("Mixer");
    const mixer = screen.getByRole("region", { name: "Mixer" });
    expect(
      within(mixer)
        .getAllByRole("group")
        .map((g) => g.getAttribute("aria-label")),
    ).toEqual(["Kick", "Hat", "Bass", "Keys"]);
    openTool("Effects");
    expect(
      within(screen.getByRole("region", { name: "Effects" })).getAllByRole("slider", {
        name: "Filter",
      }),
    ).toHaveLength(4);
  });

  it("announces server chaos events, follows ownership changes and ends the round", () => {
    renderChaos();
    act(() => {
      chaosStore.getState().receiveEvent({ type: "trackSwap", params: {}, endsAt: null });
      chaosStore.getState().receiveOwnership({
        "u-arda": ["snare", "clap", "synth"],
        "u-bob": ["kick", "hat", "bass", "keys"],
      });
    });
    expect(screen.getByRole("status", { name: "Chaos event" })).toHaveTextContent("Track Swap");
    expect(screen.getByRole("rowheader", { name: "Snare (yours)" })).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "Kick (Bob's)" })).toBeInTheDocument();

    act(() => {
      chaosStore.getState().receiveEnded(reviewOf("Wild."));
    });
    const title = screen.getByRole("heading", { name: /^Wild Card Session · / });
    expect(screen.getByRole("region", { name: title.textContent ?? "" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Beat review" })).toHaveTextContent("Wild.");
    expect(screen.getByRole("button", { name: "Export JSON" })).toBeInTheDocument();
    fakeAudioEngine.exportWav.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Export WAV" }));
    const { bpm, grids } = roomStore.getState();
    expect(fakeAudioEngine.exportWav).toHaveBeenCalledWith({ bpm, grid: grids.main });
    expect(screen.getByRole("grid", { name: `${title.textContent ?? ""}, drums` })).toHaveAttribute(
      "aria-readonly",
      "true",
    );
    expect(screen.queryByRole("grid", { name: "Wild Card grid" })).not.toBeInTheDocument();
  });

  it("gives the keys an owner: someone else's keys are shown but locked", () => {
    renderChaos(ME, [ME, BOB], {
      "u-arda": ["kick", "bass"],
      "u-bob": ["snare", "hat", "clap", "synth", "keys"],
    });
    openTool("Keys");
    const keys = screen.getByRole("region", { name: /^Keys/ });
    expect(within(keys).getByText("· Bob's")).toBeInTheDocument();
    expect(screen.getByRole("grid", { name: "Wild Card keys" })).toHaveAttribute(
      "aria-readonly",
      "true",
    );
    act(() => {
      screen.getByRole("button", { name: "C4, step 1" }).click();
    });
    expect(roomStore.getState().grids.main!.keys.notes).toEqual([]);
  });

  it("lets the keys owner play notes, shown in the owner's color", () => {
    renderChaos();
    openTool("Keys");
    const keys = screen.getByRole("region", { name: /^Keys/ });
    expect(within(keys).getByText("· yours")).toBeInTheDocument();
    expect(keys.style.boxShadow).toContain("rgb(255, 93, 115)");
    act(() => {
      screen.getByRole("button", { name: "C4, step 1" }).click();
    });
    expect(roomStore.getState().grids.main!.keys.notes).toEqual([
      { step: 0, pitch: 60, by: "u-arda" },
    ]);
  });

  it("keeps spectators read-only and hides them from track ownership", () => {
    renderChaos(SAM, [ME, BOB, SAM]);
    expect(screen.getByText("Spectator")).toBeInTheDocument();
    const owners = screen.getByRole("list", { name: "Who owns what" });
    expect(within(owners).queryByText("Sam")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Play" })).not.toBeInTheDocument();
  });

  it("lets players name the record once the round is over (#140)", () => {
    const sent: RoomIntent[] = [];
    roomStore.getState().setSender((intent) => sent.push(intent));
    renderChaos();
    expect(screen.queryByRole("button", { name: "Name this record" })).not.toBeInTheDocument();

    act(() => {
      chaosStore.getState().receiveEnded(reviewOf("Wild."));
    });
    fireEvent.click(screen.getByRole("button", { name: "Name this record" }));
    const dialog = screen.getByRole("dialog", { name: "Finish work" });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Record name" }), {
      target: { value: "Chaos Theory" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Finish work" }));
    expect(sent).toContainEqual({ kind: "finishWork", name: "Chaos Theory" });

    act(() =>
      roomStore.getState().receiveWorkFinished({
        name: "Chaos Theory",
        finishedAt: 1,
        by: "u-arda",
        review: reviewOf("Named."),
        version: 9,
      }),
    );
    expect(screen.getByRole("heading", { name: "Chaos Theory" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Beat review" })).toHaveTextContent("Named.");
    expect(screen.queryByRole("button", { name: "Name this record" })).not.toBeInTheDocument();
  });
});
