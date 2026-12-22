import {
  createEmptyGrid,
  type MatchResultsPayload,
  type RoomStatePayload,
  type Theme,
  type User,
} from "@beatroom/shared";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reviewOf } from "../../test/reviewFixture";
import { TestProviders } from "../../test/TestProviders";
import { fakeAudioEngine } from "../../test/fakeAudioEngine";
import { createClockStore } from "../../store/clockStore";
import { matchStore, type MatchIntent } from "../../store/matchStore";
import { roomStore, type RoomIntent } from "../../store/roomStore";
import { MatchView } from "./MatchView";

vi.mock("../../audio", () => import("../../test/fakeAudioEngine").then((m) => m.fakeAudioModule));

const THEME: Theme = {
  title: "Lo-fi",
  bpm: 85,
  constraints: [{ kind: "maxTracks", value: 4 }],
};
const RESULTS: MatchResultsPayload = {
  scores: {
    A: {
      groove: 20,
      density: 15,
      syncopation: 10,
      variety: 15,
      theme: 20,
      algorithm: 80,
      vote: 25,
      final: 58,
    },
    B: {
      groove: 18,
      density: 18,
      syncopation: 12,
      variety: 16,
      theme: 10,
      algorithm: 74,
      vote: 75,
      final: 74.4,
    },
  },
  winner: "B",
  judgeComment: "B swung harder.",
  reviews: { A: reviewOf("Side A review."), B: reviewOf("Side B review.") },
};

/** This device's clock; the server is OFFSET ms ahead of it. */
const LOCAL_NOW = 100_000;
const BEN: User = {
  id: "u-ben",
  nickname: "Ben",
  color: "#4dd4ac",
  role: "player",
  side: "A",
  ready: true,
};

let matchSent: MatchIntent[] = [];
let roomSent: RoomIntent[] = [];

/** room-state as the server sends it to "me" in a Duel. */
function roomState(me: Partial<User>, grids: RoomStatePayload["grids"]): RoomStatePayload {
  return {
    code: "k7x2mq",
    mode: "duel",
    maxPlayers: 2,
    bpm: 120,
    grids,
    transport: { playing: false, startAt: null },
    users: [{ id: "me", nickname: "Arda", color: "#fff", role: "player", ...me }, BEN],
    version: 1,
    selfId: "me",
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  matchSent = [];
  roomSent = [];
  matchStore.getState().reset();
  matchStore.getState().setSender((intent) => matchSent.push(intent));
  roomStore.getState().setSender((intent) => roomSent.push(intent));
  roomStore.getState().hydrate(roomState({}, { A: createEmptyGrid() }));
});

function renderMatch(role: "player" | "spectator" = "player", offset = 0) {
  const clock = createClockStore();
  clock.getState().setSample({ offset, rtt: 20 });
  render(
    <MemoryRouter>
      <TestProviders>
        <MatchView
          roomCode="k7x2mq"
          mode="duel"
          me={{ id: "me", nickname: "Arda", color: "#fff", role }}
          now={() => LOCAL_NOW}
          clock={clock}
          shuffleMs={0}
          suspenseMs={0}
        />
      </TestProviders>
    </MemoryRouter>,
  );
}

/** A room-state seating "me", as the socket client would hydrate it. */
const server = {
  seat: (me: Partial<User>, grids: RoomStatePayload["grids"] = { A: createEmptyGrid() }) =>
    act(() => roomStore.getState().hydrate(roomState(me, grids))),
};

describe("MatchView on the server's match (#41)", () => {
  it("shows the real seats and sends choose-side and set-ready, changing nothing itself", () => {
    renderMatch();
    expect(screen.getByText("Waiting for a player on side B")).toBeInTheDocument();
    expect(screen.getByText("Ben")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Join side B" }));
    expect(matchSent).toEqual([{ kind: "chooseSide", side: "B" }]);
    // Not optimistic: the seat changes only with the server's room-state.
    expect(screen.getByText("Waiting for a player on side B")).toBeInTheDocument();

    server.seat({ side: "B" }, { B: createEmptyGrid() });
    expect(screen.getByText("Waiting for Arda to get ready")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ready" }));
    expect(matchSent.at(-1)).toEqual({ kind: "setReady", ready: true });
    expect(screen.getByRole("button", { name: "Ready" })).toHaveAttribute("aria-pressed", "false");
  });

  it.each([
    [0, "0:05"],
    [2_000, "0:03"],
    [-2_000, "0:07"],
  ])("counts the theme draw down in server time (offset %i ms)", (offset, shown) => {
    renderMatch("player", offset);
    act(() => {
      matchStore.getState().receiveMatchStarted({ theme: THEME, buildEndsAt: LOCAL_NOW + 185_000 });
      matchStore.getState().receivePhaseChanged({ phase: "themeDraw", endsAt: LOCAL_NOW + 5_000 });
    });
    expect(screen.getByRole("heading", { name: "Lo-fi" })).toBeInTheDocument();
    expect(screen.getByRole("timer", { name: "Build starts in" })).toHaveTextContent(shown);
  });

  it("lets a player build only their own side, with the theme's tempo and constraints", () => {
    server.seat({ side: "B", ready: true }, { B: createEmptyGrid() });
    renderMatch("player", 1_000);
    act(() => {
      matchStore.getState().receiveMatchStarted({
        theme: THEME,
        constraints: THEME.constraints,
        buildEndsAt: LOCAL_NOW + 61_000,
      });
      matchStore.getState().receivePhaseChanged({ phase: "build", endsAt: LOCAL_NOW + 61_000 });
    });
    expect(screen.getByRole("timer", { name: "Build" })).toHaveTextContent("1:00");
    expect(screen.getByText("Max 4 tracks")).toBeInTheDocument();
    expect(fakeAudioEngine.setActiveGrid).toHaveBeenLastCalledWith("B");

    fireEvent.click(screen.getByRole("button", { name: "Kick, step 1" }));
    expect(roomSent).toEqual([
      { kind: "toggleStep", gridId: "B", trackId: "kick", step: 0, value: true },
    ]);
    // The opponent's grid is never in the room before the reveal, so never shown.
    expect(screen.getByRole("grid", { name: "Side B grid" })).toBeInTheDocument();
    expect(screen.queryByRole("grid", { name: /Side A/ })).not.toBeInTheDocument();
    // No practice skip any more: the server ends the build.
    expect(screen.queryByRole("button", { name: /End the build/ })).not.toBeInTheDocument();
  });

  it("lets a player hear their own beat in the build; Play/Stop wait for the server", () => {
    server.seat({ side: "B", ready: true }, { B: createEmptyGrid() });
    renderMatch();
    act(() => {
      matchStore.getState().receiveMatchStarted({ theme: THEME, buildEndsAt: LOCAL_NOW + 61_000 });
      matchStore.getState().receivePhaseChanged({ phase: "build", endsAt: LOCAL_NOW + 61_000 });
    });

    fireEvent.click(screen.getByRole("button", { name: "Play my beat" }));
    expect(roomSent).toEqual([{ kind: "play" }]);
    // Not optimistic: it plays once transport-started comes back on the side channel.
    expect(screen.getByRole("button", { name: "Play my beat" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    act(() => roomStore.getState().receiveTransportStarted({ bpm: 85, startAt: 200_000 }));
    expect(screen.getByRole("button", { name: "Stop" })).toHaveAttribute("aria-pressed", "true");

    // The playhead follows the engine.
    act(() => fakeAudioEngine.emitStep(3));
    expect(screen.getByRole("button", { name: "Kick, step 4" })).toHaveAttribute(
      "aria-current",
      "step",
    );

    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(roomSent).toEqual([{ kind: "play" }, { kind: "stop" }]);
    act(() => {
      roomStore.getState().receiveTransportStopped();
      fakeAudioEngine.emitStep(null);
    });
    expect(screen.getByRole("button", { name: "Play my beat" })).toBeInTheDocument();
  });

  it("shows spectators the build without any grid", () => {
    roomStore.getState().hydrate({ ...roomState({ role: "spectator" }, {}) });
    renderMatch("spectator");
    act(() => {
      matchStore.getState().receiveMatchStarted({ theme: THEME, buildEndsAt: LOCAL_NOW + 60_000 });
      matchStore.getState().receivePhaseChanged({ phase: "build", endsAt: LOCAL_NOW + 60_000 });
    });
    expect(screen.getByRole("heading", { name: "Both sides are building" })).toBeInTheDocument();
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
  });

  it("draws the reveal from the reveal-play payloads, and never moves the phase itself", () => {
    server.seat({ side: "B" }, { B: createEmptyGrid() });
    renderMatch("player", 500);
    act(() => matchStore.getState().receivePhaseChanged({ phase: "reveal", endsAt: null }));
    // A late joiner with no payload.
    expect(screen.getByText("Reveal in progress…")).toBeInTheDocument();

    const grid = createEmptyGrid();
    grid.tracks[0]!.pattern[0] = "u-ben";
    act(() => {
      roomStore.getState().receiveRevealedGrid("A", grid);
      matchStore.getState().receiveRevealPlay({
        side: "A",
        grid,
        bpm: 85,
        startAt: LOCAL_NOW + 500 + 2_000,
        loops: 2,
      });
    });
    expect(screen.getByRole("heading", { name: "Side A plays in 2…" })).toBeInTheDocument();
    expect(matchStore.getState().phase).toBe("reveal");
  });

  it("shows side A's revealed beat while it plays, and side B only once it is revealed", () => {
    server.seat({ side: "B" }, { B: createEmptyGrid() });
    renderMatch();
    const grid = createEmptyGrid();
    act(() => {
      matchStore.getState().receivePhaseChanged({ phase: "reveal", endsAt: null });
      roomStore.getState().receiveRevealedGrid("A", grid);
      matchStore.getState().receiveRevealPlay({
        side: "A",
        grid,
        bpm: 85,
        startAt: LOCAL_NOW - 100,
        loops: 2,
      });
    });
    expect(screen.getByRole("heading", { name: "Side A is playing" })).toBeInTheDocument();
    expect(screen.getByRole("grid", { name: "Side A beat" })).toBeInTheDocument();
    expect(screen.queryByRole("grid", { name: "Side B beat" })).not.toBeInTheDocument();
  });

  it("lets spectators vote once; the tally changes only on vote-progress", () => {
    roomStore.getState().hydrate(roomState({ role: "spectator" }, {}));
    renderMatch("spectator", -1_000);
    act(() =>
      matchStore.getState().receivePhaseChanged({ phase: "voting", endsAt: LOCAL_NOW + 29_000 }),
    );
    expect(screen.getByRole("timer", { name: "Voting" })).toHaveTextContent("0:30");

    fireEvent.click(screen.getByRole("button", { name: /^Vote for side A/ }));
    expect(matchSent).toEqual([{ kind: "castVote", side: "A" }]);
    expect(screen.getByRole("button", { name: /^Vote for side B/ })).toBeDisabled();
    expect(screen.getByRole("img", { name: "No votes yet" })).toBeInTheDocument();

    act(() => matchStore.getState().receiveVoteProgress({ A: 1, B: 0 }));
    expect(screen.getByRole("img", { name: /^Side A 1, side B 0/ })).toBeInTheDocument();
  });

  it("lets players watch the vote but not cast one", () => {
    server.seat({ side: "B" });
    renderMatch();
    act(() =>
      matchStore.getState().receivePhaseChanged({ phase: "voting", endsAt: LOCAL_NOW + 30_000 }),
    );
    expect(screen.getByText(/Spectators are voting/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Vote for side A/ })).not.toBeInTheDocument();
  });

  it("waits for match-results, then shows the server's scores and sends rematch", () => {
    server.seat({ side: "B" });
    renderMatch();
    act(() => matchStore.getState().receivePhaseChanged({ phase: "results", endsAt: null }));
    expect(screen.getByText("Counting the scores…")).toBeInTheDocument();

    act(() => matchStore.getState().receiveMatchResults(RESULTS));
    expect(screen.getByRole("heading", { name: "Side B wins!" })).toBeInTheDocument();
    expect(screen.getByText(/B swung harder\./)).toBeInTheDocument();
    expect(screen.queryByText(/Sample scores/)).not.toBeInTheDocument();
    // Nobody watched, so the server skipped Voting and the vote column says why.
    expect(screen.getByRole("row", { name: /Votes/ })).toHaveTextContent("No spectators");

    fireEvent.click(screen.getByRole("button", { name: "Rematch" }));
    expect(matchSent).toEqual([{ kind: "rematch" }]);
    // The server answers with phase-changed and the lobby snapshot.
    expect(screen.getByRole("heading", { name: "Side B wins!" })).toBeInTheDocument();
    act(() => matchStore.getState().receivePhaseChanged({ phase: "lobby", endsAt: null }));
    expect(screen.getByRole("button", { name: "Ready" })).toBeInTheDocument();
  });

  it("starts the outcome loop once through play, and Play/Stop wait for the server", () => {
    server.seat({ side: "B" }, { A: createEmptyGrid(), B: createEmptyGrid() });
    renderMatch();
    act(() => {
      matchStore.getState().receivePhaseChanged({ phase: "results", endsAt: null });
      matchStore.getState().receiveMatchResults(RESULTS);
    });
    // On the scores, the screen hears the winner.
    expect(fakeAudioEngine.setActiveGrid).toHaveBeenLastCalledWith("B");

    // The reviews stay with the records, never on the scores (#141).
    expect(screen.queryByRole("region", { name: "Beat review" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "See the records" }));
    expect(screen.getByRole("region", { name: "Beat review" })).toHaveTextContent("Side A review.");
    expect(
      screen.getByRole("heading", { name: /^Face-Off Session · .* · Side A$/ }),
    ).toBeInTheDocument();
    expect(fakeAudioEngine.setActiveGrid).toHaveBeenLastCalledWith("A");
    expect(roomSent).toEqual([{ kind: "play" }]);

    act(() => roomStore.getState().receiveTransportStarted({ bpm: 85, startAt: 200_000 }));
    fireEvent.click(screen.getByRole("button", { name: "Side B" }));
    expect(screen.getByRole("region", { name: "Beat review" })).toHaveTextContent("Side B review.");
    expect(fakeAudioEngine.setActiveGrid).toHaveBeenLastCalledWith("B");
    expect(roomSent).toEqual([{ kind: "play" }]);

    // The WAV export renders the side on screen at the room's BPM (#60).
    fakeAudioEngine.exportWav.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Export WAV" }));
    expect(fakeAudioEngine.exportWav).toHaveBeenCalledWith({
      bpm: roomStore.getState().bpm,
      grid: roomStore.getState().grids.B,
    });

    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(roomSent).toEqual([{ kind: "play" }, { kind: "stop" }]);
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
    act(() => roomStore.getState().receiveTransportStopped());
    expect(screen.getByRole("button", { name: "Play the loop" })).toBeInTheDocument();

    // Back on the scores, focus follows instead of falling to the page (#61).
    const back = screen.getByRole("button", { name: "Back to the scores" });
    back.focus();
    fireEvent.click(back);
    expect(screen.getByRole("region", { name: /wins!$/ })).toHaveFocus();
  });

  it("gives spectators the records to hear, with no loop controls and no rematch", () => {
    roomStore
      .getState()
      .hydrate(roomState({ role: "spectator" }, { A: createEmptyGrid(), B: createEmptyGrid() }));
    renderMatch("spectator");
    act(() => {
      matchStore.getState().receivePhaseChanged({ phase: "results", endsAt: null });
      matchStore.getState().receiveMatchResults(RESULTS);
    });
    expect(screen.queryByRole("button", { name: "Rematch" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "See the records" }));
    expect(screen.queryByRole("button", { name: "Play the loop" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument();
    expect(roomSent).toEqual([]);
  });
});
