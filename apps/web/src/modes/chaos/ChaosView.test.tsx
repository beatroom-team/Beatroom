import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TestProviders } from "../../test/TestProviders";
import { fakeAudioEngine } from "../../test/fakeAudioEngine";
import { chaosStore } from "../../store/chaosStore";
import { roomStore, type RoomIntent } from "../../store/roomStore";
import { ChaosView } from "./ChaosView";

vi.mock("../../audio", () => import("../../test/fakeAudioEngine").then((m) => m.fakeAudioModule));

const ME = { id: "me", nickname: "Arda", color: "#ff5d73", role: "player" as const };

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function renderChaos() {
  render(
    <MemoryRouter>
      <TestProviders>
        <ChaosView
          roomCode="k7x2mq"
          me={ME}
          now={Date.now}
          rng={() => 0.3}
          roundMs={60_000}
          practiceStepMs={60_000}
        />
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
    // Owners is the dock tool that opens first.
    const owners = screen.getByRole("list", { name: "Who owns what" });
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
    // Mixer and Effects show only your own tracks.
    openTool("Mixer");
    const mixer = screen.getByRole("region", { name: "Mixer" });
    expect(
      within(mixer)
        .getAllByRole("group")
        .map((g) => g.getAttribute("aria-label")),
    ).toEqual(["Kick", "Bass"]);
    openTool("Effects");
    expect(
      within(screen.getByRole("region", { name: "Effects" })).getAllByRole("slider", {
        name: "Filter",
      }),
    ).toHaveLength(2);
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
    // The outcome screen (#139) takes over: the record, its credits and the final beat.
    const title = screen.getByRole("heading", { name: /^Wild Card Session · / });
    expect(screen.getByRole("region", { name: title.textContent ?? "" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export JSON" })).toBeInTheDocument();
    // The end of Chaos exports the final beat as WAV too (#60): the main grid at the room's BPM.
    fakeAudioEngine.exportWav.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Export WAV" }));
    const { bpm, grids } = roomStore.getState();
    expect(fakeAudioEngine.exportWav).toHaveBeenCalledWith({ bpm, grid: grids.main });
    expect(screen.getByRole("grid", { name: `${title.textContent ?? ""}, drums` })).toHaveAttribute(
      "aria-readonly",
      "true",
    );
    // The editable studio is gone.
    expect(screen.queryByRole("grid", { name: "Wild Card grid" })).not.toBeInTheDocument();
  });

  it("gives the keys an owner: someone else's keys are shown but locked", () => {
    renderChaos();
    const owners = screen.getByRole("list", { name: "Who owns what" });
    // Seven tracks dealt round-robin: Practice 2 gets Hat and Keys.
    expect(within(owners).getByText("Hat, Keys")).toBeInTheDocument();
    openTool("Keys");
    const keys = screen.getByRole("region", { name: /^Keys/ });
    expect(within(keys).getByText("· Practice 2's")).toBeInTheDocument();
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
    act(() =>
      chaosStore.getState().receiveOwnership({
        me: ["kick", "keys"],
        "practice-1": ["snare", "synth"],
        "practice-2": ["hat"],
        "practice-3": ["clap", "bass"],
      }),
    );
    openTool("Keys");
    const keys = screen.getByRole("region", { name: /^Keys/ });
    expect(within(keys).getByText("· yours")).toBeInTheDocument();
    expect(keys.style.boxShadow).toContain("rgb(255, 93, 115)");
    act(() => {
      screen.getByRole("button", { name: "C4, step 1" }).click();
    });
    expect(roomStore.getState().grids.main!.keys.notes).toEqual([{ step: 0, pitch: 60, by: "me" }]);
    // The keys strip joins your tracks in the mixer.
    openTool("Mixer");
    const mixer = screen.getByRole("region", { name: "Mixer" });
    expect(within(mixer).getByRole("group", { name: "Keys" })).toBeInTheDocument();
  });

  it("lets players name the record once the round is over (#140)", () => {
    const sent: RoomIntent[] = [];
    roomStore.getState().setSender((intent) => sent.push(intent));
    renderChaos();
    expect(screen.queryByRole("button", { name: "Name this record" })).not.toBeInTheDocument();
    tick(61);
    fireEvent.click(screen.getByRole("button", { name: "Name this record" }));
    const dialog = screen.getByRole("dialog", { name: "Finish work" });
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Record name" }), {
      target: { value: "Chaos Theory" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Finish work" }));
    expect(sent).toContainEqual({ kind: "finishWork", name: "Chaos Theory" });

    act(() =>
      roomStore
        .getState()
        .receiveWorkFinished({ name: "Chaos Theory", finishedAt: 1, by: "me", version: 9 }),
    );
    expect(screen.getByRole("heading", { name: "Chaos Theory" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Name this record" })).not.toBeInTheDocument();
  });
});
