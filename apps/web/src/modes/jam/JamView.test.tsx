import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../../components/ui/Toast";
import { roomStore, type RoomIntent } from "../../store/roomStore";
import { fakeAudioEngine } from "../../test/fakeAudioEngine";
import { JamView } from "./JamView";

// jsdom has no Web Audio: the playhead reads the fake engine's step signal.
vi.mock("../../audio", () => import("../../test/fakeAudioEngine").then((m) => m.fakeAudioModule));

const ME = { id: "me", nickname: "Arda", color: "rgb(255, 93, 115)", role: "player" as const };

/** Intents the store sent (the socket client's place). */
let sent: RoomIntent[] = [];

beforeEach(() => {
  sent = [];
  roomStore.getState().setSender((intent) => sent.push(intent));
  roomStore.getState().enterRoom({ code: "k7x2mq", mode: "jam", users: [ME] });
  fakeAudioEngine.emitStep(null);
});

function setup() {
  render(
    <MemoryRouter>
      <ToastProvider>
        <JamView roomCode="k7x2mq" me={ME} />
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe("JamView", () => {
  it("composes the transport, the grid and the mixer", () => {
    setup();
    expect(screen.getByRole("toolbar", { name: "Transport" })).toBeInTheDocument();
    expect(screen.getByRole("grid", { name: "Shared grid" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Track controls" })).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(6);
    expect(screen.getByRole("img", { name: "Arda (you)" })).toBeInTheDocument();
  });

  it("makes a beat: toggling a step colors it with my color", () => {
    setup();
    const cell = screen.getByRole("button", { name: "Kick, step 1" });
    fireEvent.click(cell);
    expect(cell).toHaveAttribute("aria-pressed", "true");
    expect((cell.querySelector("span") as HTMLElement).style.backgroundColor).toBe(ME.color);
    expect(roomStore.getState().grids.main!.tracks[0]!.pattern[0]).toBe("me");
  });

  it("shows changes made to the store elsewhere, colored by their author", () => {
    roomStore.getState().enterRoom({
      code: "k7x2mq",
      mode: "jam",
      users: [ME, { id: "emir", nickname: "Emir", color: "rgb(34, 211, 238)", role: "player" }],
    });
    setup();
    act(() => roomStore.getState().toggleStep("main", "snare", 2, "emir"));
    const cell = screen.getByRole("button", { name: "Snare, step 3" });
    expect(cell).toHaveAttribute("aria-pressed", "true");
    expect((cell.querySelector("span") as HTMLElement).style.backgroundColor).toBe(
      "rgb(34, 211, 238)",
    );
    expect(screen.getByRole("img", { name: "Emir" })).toBeInTheDocument();
  });

  it("plays and stops with Space once the server answers (#29: not optimistic)", () => {
    setup();
    fireEvent.keyDown(document.body, { key: " " });
    expect(sent).toEqual([{ kind: "play" }]);
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
    act(() => roomStore.getState().receiveTransportStarted({ startAt: Date.now(), bpm: 120 }));
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();

    fireEvent.keyDown(document.body, { key: " " });
    expect(sent).toEqual([{ kind: "play" }, { kind: "stop" }]);
    act(() => roomStore.getState().receiveTransportStopped());
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
  });

  it("changes BPM and track settings", () => {
    setup();
    const bpm = screen.getByRole("spinbutton", { name: "BPM" });
    fireEvent.change(bpm, { target: { value: "95" } });
    fireEvent.keyDown(bpm, { key: "Enter" });
    expect(sent).toEqual([{ kind: "setBpm", bpm: 95 }]);
    act(() => roomStore.getState().receiveBpmChanged({ bpm: 95, startAt: null, version: 1 }));
    expect(bpm).toHaveValue(95);

    const snare = within(screen.getByRole("group", { name: "Snare" }));
    fireEvent.click(snare.getByRole("button", { name: "Mute" }));
    expect(snare.getByRole("button", { name: "Mute" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("rowheader", { name: "Snare (muted)" })).toBeInTheDocument();
  });

  it("moves the playhead with the audio engine's step", () => {
    setup();
    act(() => fakeAudioEngine.emitStep(4));
    expect(screen.getByRole("button", { name: "Kick, step 5" })).toHaveAttribute(
      "aria-current",
      "step",
    );
    expect(screen.getByRole("button", { name: "Synth, step 5" })).toHaveAttribute(
      "aria-current",
      "step",
    );
    expect(screen.getByRole("button", { name: "Kick, step 4" })).not.toHaveAttribute(
      "aria-current",
    );

    act(() => fakeAudioEngine.emitStep(null));
    expect(screen.getByRole("button", { name: "Kick, step 5" })).not.toHaveAttribute(
      "aria-current",
    );
  });
});
