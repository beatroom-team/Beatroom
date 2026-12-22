import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reviewOf } from "../../test/reviewFixture";
import { TestProviders } from "../../test/TestProviders";
import { clockStore } from "../../store/clockStore";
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
  localStorage.clear();
  fakeAudioEngine.previewNote.mockClear();
  roomStore.getState().setSender((intent) => sent.push(intent));
  roomStore.getState().enterRoom({ code: "k7x2mq", mode: "jam", users: [ME] });
  fakeAudioEngine.emitStep(null);
});

afterEach(() => clockStore.setState({ offset: 0, rtt: null, synced: false }));

/** Opens a studio tool from the dock. */
const openTool = (name: string) =>
  fireEvent.click(
    within(screen.getByRole("toolbar", { name: "Studio tools" })).getByRole("button", { name }),
  );

function setup() {
  render(
    <MemoryRouter>
      <TestProviders>
        <JamView roomCode="k7x2mq" me={ME} />
      </TestProviders>
    </MemoryRouter>,
  );
}

describe("JamView", () => {
  it("composes the transport, the 32-step grid, the dock and the keys tool", () => {
    setup();
    expect(screen.getByRole("toolbar", { name: "Transport" })).toBeInTheDocument();
    const grid = screen.getByRole("grid", { name: "Shared grid" });
    expect(within(grid).getAllByRole("row")).toHaveLength(6);
    expect(screen.getByRole("button", { name: "Kick, step 32" })).toBeInTheDocument();
    expect(screen.getByRole("toolbar", { name: "Studio tools" })).toBeInTheDocument();
    // Keys opens first; the other tools wait in the dock.
    expect(screen.getByRole("grid", { name: "Keys" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Track controls" })).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Arda (you)" })).toBeInTheDocument();
  });

  it("switches tools from the dock and closes the open one", () => {
    setup();
    openTool("Mixer");
    expect(screen.queryByRole("grid", { name: "Keys" })).not.toBeInTheDocument();
    const kick = within(screen.getByRole("group", { name: "Kick" }));
    expect(kick.getByRole("slider", { name: "Volume" })).toBeInTheDocument();
    expect(kick.queryByRole("slider", { name: "Filter" })).not.toBeInTheDocument();

    openTool("Effects");
    expect(
      within(screen.getByRole("group", { name: "Kick" })).getByRole("slider", { name: "Filter" }),
    ).toBeInTheDocument();

    openTool("Shortcuts");
    expect(screen.getByRole("heading", { name: "Shortcuts" })).toBeInTheDocument();

    openTool("Shortcuts");
    expect(screen.queryByRole("heading", { name: "Shortcuts" })).not.toBeInTheDocument();
    // With every tool closed the grid is still there.
    expect(screen.getByRole("grid", { name: "Shared grid" })).toBeInTheDocument();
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

  it("shows the transport status by the server clock, not this device's (#30)", () => {
    // This device's clock is 10 s behind the server.
    clockStore.getState().setSample({ offset: 10_000, rtt: 20 });
    roomStore.getState().receiveTransportStarted({ startAt: Date.now() + 5_000, bpm: 120 });
    setup();
    // In server time the shared start was 5 s ago: playing, not "Starting…".
    expect(screen.getByText("Playing")).toBeInTheDocument();

    act(() => clockStore.getState().setSample({ offset: 0, rtt: 20 }));
    act(() =>
      roomStore.getState().receiveTransportStarted({ startAt: Date.now() + 5_000, bpm: 121 }),
    );
    expect(screen.getByText("Starting…")).toBeInTheDocument();
  });

  it("changes BPM and track settings", () => {
    setup();
    const bpm = screen.getByRole("spinbutton", { name: "BPM" });
    fireEvent.change(bpm, { target: { value: "95" } });
    fireEvent.keyDown(bpm, { key: "Enter" });
    expect(sent).toEqual([{ kind: "setBpm", bpm: 95 }]);
    act(() => roomStore.getState().receiveBpmChanged({ bpm: 95, startAt: null, version: 1 }));
    expect(bpm).toHaveValue(95);

    openTool("Mixer");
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

  it("plays keys under the grid: a note is mine, previews and goes to the server", () => {
    setup();
    const cell = screen.getByRole("button", { name: "E4, step 3" });
    fireEvent.click(cell);
    expect(cell).toHaveAttribute("aria-pressed", "true");
    expect(roomStore.getState().grids.main!.keys.notes).toEqual([{ step: 2, pitch: 64, by: "me" }]);
    expect(fakeAudioEngine.previewNote).toHaveBeenCalledWith(64);
    expect(sent).toContainEqual(
      expect.objectContaining({ kind: "setNote", gridId: "main", step: 2, pitch: 64, on: true }),
    );
  });

  it("has a Keys strip in the mixer that mutes the roll", () => {
    setup();
    openTool("Mixer");
    const keys = within(screen.getByRole("group", { name: "Keys" }));
    fireEvent.click(keys.getByRole("button", { name: "Mute" }));
    expect(roomStore.getState().grids.main!.keys.muted).toBe(true);
    openTool("Keys");
    expect(screen.getByRole("grid", { name: "Keys (muted)" })).toBeInTheDocument();
  });

  it("exports the shared grid as WAV from the header, read at the click (#60)", async () => {
    setup();
    fakeAudioEngine.exportWav.mockClear();
    // The server's tempo lands in the store after the render: the click must still read it.
    act(() => roomStore.setState({ bpm: 97 }));
    const header = within(screen.getByRole("banner"));
    fireEvent.click(header.getByRole("button", { name: "Export WAV" }));
    await header.findByRole("button", { name: "Export WAV" }); // done rendering
    const { bpm, grids } = roomStore.getState();
    expect(bpm).toBe(97);
    expect(fakeAudioEngine.exportWav).toHaveBeenCalledWith({ bpm, grid: grids.main });
  });

  it("offers spectators the WAV export too", () => {
    render(
      <MemoryRouter>
        <TestProviders>
          <JamView roomCode="k7x2mq" me={ME} readOnly />
        </TestProviders>
      </MemoryRouter>,
    );
    expect(
      within(screen.getByRole("banner")).getByRole("button", { name: "Export WAV" }),
    ).toBeInTheDocument();
  });

  it("lets a spectator see the keys but not edit them", () => {
    render(
      <MemoryRouter>
        <TestProviders>
          <JamView roomCode="k7x2mq" me={ME} readOnly />
        </TestProviders>
      </MemoryRouter>,
    );
    expect(screen.getByRole("grid", { name: "Keys" })).toHaveAttribute("aria-readonly", "true");
    expect(screen.queryByRole("button", { name: "Finish work" })).not.toBeInTheDocument();
  });

  it("moves focus from the Finish work dialog to the outcome screen (#61)", async () => {
    setup();
    const opener = screen.getByRole("button", { name: "Finish work" });
    opener.focus();
    fireEvent.click(opener);
    const name = screen.getByRole("textbox", { name: "Record name" });
    expect(name).toHaveFocus();
    fireEvent.submit(name.closest("form")!);
    expect(opener).toHaveFocus();
    act(() =>
      roomStore.getState().receiveWorkFinished({
        name: "Night Drive",
        finishedAt: 1,
        by: "me",
        review: reviewOf("Tight work."),
        version: 3,
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("region", { name: "Night Drive" })).toHaveFocus();
  });

  it("finishes the work: names the record, then everyone lands on the outcome (#140)", async () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Finish work" }));
    const dialog = screen.getByRole("dialog", { name: "Finish work" });
    const name = within(dialog).getByRole("textbox", { name: "Record name" });
    expect((name as HTMLInputElement).value).toMatch(/^Open Floor Session · /);
    fireEvent.change(name, { target: { value: "Night Drive" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Finish work" }));
    // Not optimistic: the studio stays until the server answers.
    expect(sent).toContainEqual({ kind: "finishWork", name: "Night Drive" });
    expect(screen.getByRole("grid", { name: "Shared grid" })).toBeInTheDocument();

    act(() =>
      roomStore.getState().receiveWorkFinished({
        name: "Night Drive",
        finishedAt: 1,
        by: "me",
        review: reviewOf("Tight work."),
        version: 3,
      }),
    );
    expect(screen.getByRole("heading", { name: "Night Drive" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Beat review" })).toHaveTextContent("Tight work.");
    expect(screen.queryByRole("grid", { name: "Shared grid" })).not.toBeInTheDocument();
    // The header no longer offers it (the dialog fades out on its own).
    expect(
      within(screen.getByRole("banner")).queryByRole("button", { name: "Finish work" }),
    ).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    // The WAV export moves from the header to the outcome screen.
    expect(
      within(screen.getByRole("banner")).queryByRole("button", { name: "Export WAV" }),
    ).not.toBeInTheDocument();
    fakeAudioEngine.exportWav.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Export WAV" }));
    await screen.findByRole("button", { name: "Export WAV" }); // done rendering
    expect(fakeAudioEngine.exportWav).toHaveBeenCalledWith({
      bpm: roomStore.getState().bpm,
      grid: roomStore.getState().grids.main,
    });
    // The outcome screen starts the loop through the normal play intent.
    expect(sent).toContainEqual({ kind: "play" });
  });
});
