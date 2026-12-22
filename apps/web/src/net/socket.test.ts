import {
  EVENTS,
  ERROR_CODES,
  createEmptyGrid,
  type JoinRoomPayload,
  type MatchResultsPayload,
  type Theme,
  type User,
} from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { createChaosStore } from "../store/chaosStore";
import { createClockStore } from "../store/clockStore";
import { INITIAL_MATCH } from "../store/matchState";
import { createMatchStore } from "../store/matchStore";
import { createRoomStore } from "../store/roomStore";
import { FakeSocket, roomStateFor } from "../test/fakeSocket";
import { createFakeTimer } from "../test/fakeTimer";
import { reviewOf } from "../test/reviewFixture";
import { createSocketClient } from "./socket";

const ARDA: JoinRoomPayload = {
  roomCode: "k7x2mq",
  nickname: "Arda",
  color: "#ff5d73",
  role: "player",
};
const BEN: User = { id: "u-ben", nickname: "Ben", color: "#4dd4ac", role: "player" };

function setup() {
  const socket = new FakeSocket();
  const store = createRoomStore();
  const clock = createClockStore();
  const match = createMatchStore();
  const chaos = createChaosStore();
  const timers = createFakeTimer();
  const urls: string[] = [];
  const client = createSocketClient({
    url: "http://server.test",
    store,
    clock,
    match,
    chaos,
    timer: timers.timer,
    now: () => 1_000,
    connect: (url) => {
      urls.push(url);
      return socket;
    },
  });
  const joined = () => {
    client.joinRoom(ARDA);
    socket.serverConnect();
    socket.serverEmit(EVENTS.ROOM_STATE, roomStateFor(ARDA, "jam", "u-arda"));
    socket.emitted = [];
  };
  return { socket, store, clock, match, chaos, timers, client, urls, joined };
}

/** What the client emitted, clock pings left out (they have their own tests). */
const sent = (socket: FakeSocket) => socket.emitted.filter((e) => e.event !== EVENTS.CLOCK_PING);
const pings = (socket: FakeSocket) => socket.emitted.filter((e) => e.event === EVENTS.CLOCK_PING);

const joinEmits = (socket: FakeSocket) =>
  socket.emitted.filter((e) => e.event === EVENTS.JOIN_ROOM);

describe("createSocketClient", () => {
  it("creates one socket for the URL and opens nothing until a join", () => {
    const { socket, urls } = setup();
    expect(urls).toEqual(["http://server.test"]);
    expect(socket.connectCalls).toBe(0);
    expect(sent(socket)).toEqual([]);
  });

  it("registers every all-modes server event exactly once", () => {
    const { socket, client } = setup();
    client.joinRoom(ARDA);
    socket.serverConnect();
    client.joinRoom(ARDA);
    socket.drop();
    socket.serverConnect();
    for (const event of [
      EVENTS.ROOM_STATE,
      EVENTS.USER_JOINED,
      EVENTS.USER_LEFT,
      EVENTS.STEP_CHANGED,
      EVENTS.TRACK_CHANGED,
      EVENTS.BPM_CHANGED,
      EVENTS.TRANSPORT_STARTED,
      EVENTS.TRANSPORT_STOPPED,
      EVENTS.WORK_FINISHED,
      EVENTS.MATCH_STARTED,
      EVENTS.PHASE_CHANGED,
      EVENTS.REVEAL_PLAY,
      EVENTS.VOTE_PROGRESS,
      EVENTS.MATCH_RESULTS,
      EVENTS.CHAOS_STARTED,
      EVENTS.CHAOS_EVENT,
      EVENTS.OWNERSHIP_CHANGED,
      EVENTS.CHAOS_ENDED,
      EVENTS.ERROR,
      EVENTS.CLOCK_PONG,
      "connect",
      "disconnect",
      "io:reconnect_attempt",
      "io:reconnect",
    ]) {
      expect(socket.listenerCount(event), event).toBe(1);
    }
    // Not wired yet: cursors (#34).
    for (const event of [EVENTS.CURSOR_MOVED]) {
      expect(socket.listenerCount(event), event).toBe(0);
    }
  });
});

describe("join flow", () => {
  it("connects, emits join-room after connect, and room-state hydrates the store", () => {
    const { socket, store, client } = setup();
    client.joinRoom(ARDA);
    expect(socket.connectCalls).toBe(1);
    expect(store.getState().connection).toBe("connecting");
    expect(sent(socket)).toEqual([]);

    socket.serverConnect();
    expect(store.getState().connection).toBe("connected");
    expect(sent(socket)).toEqual([{ event: EVENTS.JOIN_ROOM, payload: ARDA }]);

    socket.serverEmit(EVENTS.ROOM_STATE, {
      ...roomStateFor(ARDA, "jam", "u-arda"),
      bpm: 96,
      version: 7,
    });
    const s = store.getState();
    expect(s).toMatchObject({ code: "k7x2mq", mode: "jam", bpm: 96, version: 7, meId: "u-arda" });
    expect(s.users.map((u) => u.id)).toEqual(["u-arda"]);
  });

  it("joins at once when the socket is already connected", () => {
    const { socket, client, joined } = setup();
    joined();
    client.joinRoom({ ...ARDA, roomCode: "abc234" });
    expect(socket.connectCalls).toBe(1);
    expect(joinEmits(socket)).toEqual([
      { event: EVENTS.JOIN_ROOM, payload: { ...ARDA, roomCode: "abc234" } },
    ]);
  });

  it("clears the previous room while the new one joins", () => {
    const { store, client, joined } = setup();
    joined();
    client.joinRoom(ARDA);
    expect(store.getState()).toMatchObject({ meId: null, code: "", users: [] });
  });

  it("re-joins automatically after a reconnect, as the new user the server makes", () => {
    const { socket, store, joined } = setup();
    joined();
    socket.drop();
    expect(store.getState().connection).toBe("reconnecting");
    socket.manager("reconnect_attempt");
    expect(store.getState().connection).toBe("reconnecting");

    socket.manager("reconnect");
    socket.serverConnect();
    expect(store.getState().connection).toBe("connected");
    expect(joinEmits(socket)).toEqual([{ event: EVENTS.JOIN_ROOM, payload: ARDA }]);
    socket.serverEmit(EVENTS.ROOM_STATE, roomStateFor(ARDA, "jam", "u-arda-2"));
    expect(store.getState().meId).toBe("u-arda-2");
  });

  it("reconnects itself when the server closed the socket", () => {
    const { socket, joined } = setup();
    joined();
    socket.drop("io server disconnect");
    expect(socket.connectCalls).toBe(2);
  });

  it("shows a refused join and does not retry it on reconnect", () => {
    const { socket, store, client } = setup();
    client.joinRoom(ARDA);
    socket.serverConnect();
    const full = { code: ERROR_CODES.ROOM_FULL, message: "Room is full" };
    socket.serverEmit(EVENTS.ERROR, full);
    expect(store.getState().joinError).toEqual(full);

    socket.drop();
    socket.serverConnect();
    expect(joinEmits(socket)).toHaveLength(1);
  });

  it("says connecting, not reconnecting, while the first connect retries", () => {
    const { socket, store, client } = setup();
    client.joinRoom(ARDA);
    socket.manager("reconnect_attempt");
    expect(store.getState().connection).toBe("connecting");
  });
});

describe("leave", () => {
  it("disconnects, resets the status and does not re-join", () => {
    const { socket, store, client, joined } = setup();
    joined();
    client.leave();
    expect(socket.disconnectCalls).toBe(1);
    expect(socket.connected).toBe(false);
    expect(store.getState().connection).toBe("connecting");

    socket.serverConnect();
    expect(joinEmits(socket)).toEqual([]);
  });
});

describe("server events → store", () => {
  it("adds, replaces and removes users", () => {
    const { socket, store, joined } = setup();
    joined();
    socket.serverEmit(EVENTS.USER_JOINED, { user: BEN });
    socket.serverEmit(EVENTS.USER_JOINED, { user: { ...BEN, nickname: "Benny" } });
    expect(store.getState().users.map((u) => u.nickname)).toEqual(["Arda", "Benny"]);
    socket.serverEmit(EVENTS.USER_LEFT, { user: BEN });
    expect(store.getState().users.map((u) => u.id)).toEqual(["u-arda"]);
  });

  it("applies someone else's step-changed and track-changed once", () => {
    const { socket, store, joined } = setup();
    joined();
    socket.serverEmit(EVENTS.STEP_CHANGED, {
      gridId: "main",
      trackId: "snare",
      step: 4,
      value: true,
      version: 1,
      by: BEN.id,
    });
    socket.serverEmit(EVENTS.TRACK_CHANGED, {
      gridId: "main",
      trackId: "snare",
      patch: { volume: -12 },
      version: 2,
      by: BEN.id,
    });
    const snare = store.getState().grids.main!.tracks[1]!;
    expect(snare.pattern[4]).toBe(BEN.id);
    expect(snare.volume).toBe(-12);
    expect(store.getState().version).toBe(2);
  });

  it("hydrates keys notes and applies note-changed (#122)", () => {
    const { socket, store, joined } = setup();
    joined();
    expect(store.getState().grids.main!.keys.notes).toEqual([]);
    socket.serverEmit(EVENTS.NOTE_CHANGED, {
      gridId: "main",
      step: 3,
      pitch: 62,
      on: true,
      version: 4,
      by: BEN.id,
    });
    expect(store.getState().grids.main!.keys.notes).toEqual([{ step: 3, pitch: 62, by: BEN.id }]);
    expect(store.getState().version).toBe(4);
  });

  it("maps bpm-changed, transport-started and transport-stopped", () => {
    const { socket, store, joined } = setup();
    joined();
    socket.serverEmit(EVENTS.BPM_CHANGED, { bpm: 140, startAt: null, version: 3 });
    expect(store.getState()).toMatchObject({ bpm: 140, version: 3 });
    socket.serverEmit(EVENTS.TRANSPORT_STARTED, { startAt: 9_000, bpm: 128 });
    expect(store.getState()).toMatchObject({
      bpm: 128,
      transport: { playing: true, startAt: 9_000 },
    });
    socket.serverEmit(EVENTS.TRANSPORT_STOPPED, {});
    expect(store.getState().transport).toEqual({ playing: false, startAt: null });
  });
});

describe("store intents → server", () => {
  it("emits toggle-step and set-track with the EVENTS constants", () => {
    const { socket, store, joined } = setup();
    joined();
    store.getState().toggleStep("main", "kick", 3, "u-arda");
    store.getState().toggleStep("main", "kick", 3, "u-arda");
    store.getState().setTrack("main", "bass", { muted: true, effects: { reverbWet: 0.4 } });
    expect(sent(socket)).toEqual([
      {
        event: EVENTS.TOGGLE_STEP,
        payload: { gridId: "main", trackId: "kick", step: 3, value: true },
      },
      {
        event: EVENTS.TOGGLE_STEP,
        payload: { gridId: "main", trackId: "kick", step: 3, value: false },
      },
      {
        event: EVENTS.SET_TRACK,
        payload: {
          gridId: "main",
          trackId: "bass",
          patch: { muted: true, effects: { reverbWet: 0.4 } },
        },
      },
    ]);
  });

  it("emits set-note and set-track for keys (#122)", () => {
    const { socket, store, joined } = setup();
    joined();
    store.getState().toggleNote("main", 3, 60, "u-arda");
    store.getState().toggleNote("main", 3, 60, "u-arda");
    store.getState().setTrack("main", "keys", { volume: -6 });
    expect(sent(socket)).toEqual([
      { event: EVENTS.SET_NOTE, payload: { gridId: "main", step: 3, pitch: 60, on: true } },
      { event: EVENTS.SET_NOTE, payload: { gridId: "main", step: 3, pitch: 60, on: false } },
      {
        event: EVENTS.SET_TRACK,
        payload: { gridId: "main", trackId: "keys", patch: { volume: -6 } },
      },
    ]);
    expect(store.getState().grids.main!.keys.volume).toBe(-6);
  });

  it("emits finish-work and locks in the record only when the server says so (#140)", () => {
    const { socket, store, joined } = setup();
    joined();
    expect(store.getState().finished).toBeNull();
    store.getState().finishWork("Night Drive");
    expect(sent(socket)).toEqual([{ event: EVENTS.FINISH_WORK, payload: { name: "Night Drive" } }]);
    expect(store.getState().finished).toBeNull();

    socket.serverEmit(EVENTS.WORK_FINISHED, {
      name: "Night Drive",
      finishedAt: 9_000,
      by: "u-arda",
      review: reviewOf("Nice."),
      version: 7,
    });
    expect(store.getState()).toMatchObject({
      finished: { name: "Night Drive", finishedAt: 9_000, by: "u-arda", review: reviewOf("Nice.") },
      version: 7,
    });
  });

  it("lands a late joiner on the finished record from room-state (#140)", () => {
    const { socket, store, client } = setup();
    client.joinRoom(ARDA);
    socket.serverConnect();
    socket.serverEmit(EVENTS.ROOM_STATE, {
      ...roomStateFor(ARDA, "jam", "u-arda"),
      finished: { name: "Night Drive", finishedAt: 9_000, by: "u-ben", review: reviewOf("Nice.") },
    });
    expect(store.getState().finished).toEqual({
      name: "Night Drive",
      finishedAt: 9_000,
      by: "u-ben",
      review: reviewOf("Nice."),
    });
  });

  it("emits play, stop and set-bpm and waits for the server's answer (#29)", () => {
    const { socket, store, joined } = setup();
    joined();
    store.getState().play();
    store.getState().setBpm(96);
    store.getState().stop();
    expect(sent(socket)).toEqual([
      { event: EVENTS.PLAY, payload: {} },
      { event: EVENTS.SET_BPM, payload: { bpm: 96 } },
      { event: EVENTS.STOP, payload: {} },
    ]);
    expect(store.getState()).toMatchObject({ bpm: 120, transport: { playing: false } });

    socket.serverEmit(EVENTS.TRANSPORT_STARTED, { startAt: 4_300, bpm: 120 });
    socket.serverEmit(EVENTS.BPM_CHANGED, { bpm: 96, startAt: 6_300, version: 1 });
    expect(store.getState()).toMatchObject({
      bpm: 96,
      transport: { playing: true, startAt: 6_300 },
    });
  });

  it("rolls back the optimistic edit the server refuses", () => {
    const { socket, store, joined } = setup();
    joined();
    store.getState().toggleStep("main", "kick", 0, "u-arda");
    expect(store.getState().grids.main!.tracks[0]!.pattern[0]).toBe("u-arda");

    socket.serverEmit(EVENTS.ERROR, { code: ERROR_CODES.NOT_ALLOWED, message: "Nope" });
    const s = store.getState();
    expect(s.grids.main!.tracks[0]!.pattern[0]).toBeNull();
    expect(s.rollback).toMatchObject({ message: "Nope" });
    expect(s.joinError).toBeNull();
  });

  it("acknowledges our own echo without changing the edit", () => {
    const { socket, store, joined } = setup();
    joined();
    store.getState().toggleStep("main", "kick", 0, "u-arda");
    socket.serverEmit(EVENTS.STEP_CHANGED, {
      gridId: "main",
      trackId: "kick",
      step: 0,
      value: true,
      version: 1,
      by: "u-arda",
    });
    expect(store.getState().pending).toEqual([]);
    expect(store.getState().grids.main!.tracks[0]!.pattern[0]).toBe("u-arda");
  });

  it("sends nothing while disconnected or before room-state", () => {
    const { socket, store, client } = setup();
    client.joinRoom(ARDA);
    socket.serverConnect();
    socket.emitted = [];
    store.getState().enterRoom({ code: "k7x2mq", mode: "jam" });
    store.getState().toggleStep("main", "kick", 0, "u-arda");
    socket.serverEmit(EVENTS.ROOM_STATE, roomStateFor(ARDA, "jam", "u-arda"));
    socket.drop();
    store.getState().toggleStep("main", "kick", 1, "u-arda");
    expect(sent(socket)).toEqual([]);
  });
});

describe("clock sync (#30)", () => {
  /** The server answers every ping with its clock 400 ms ahead (RTT 0 on the fake clock). */
  const answerPings = (socket: FakeSocket) => {
    socket.server = (fake, event, payload) => {
      if (event !== EVENTS.CLOCK_PING) return;
      const { t0 } = payload as { t0: number };
      fake.serverEmit(EVENTS.CLOCK_PONG, { t0, serverTime: t0 + 400 });
    };
  };

  it("syncs on connect through clock-ping / clock-pong into the clock store", () => {
    const { socket, clock, client } = setup();
    answerPings(socket);
    client.joinRoom(ARDA);
    expect(pings(socket)).toEqual([]);
    socket.serverConnect();
    expect(pings(socket)).toHaveLength(5);
    expect(pings(socket)[0]).toEqual({ event: EVENTS.CLOCK_PING, payload: { t0: 1_000 } });
    expect(clock.getState()).toMatchObject({ offset: 400, rtt: 0, synced: true });
  });

  it("re-syncs every 30 s and on reconnect, and stops on disconnect and leave", () => {
    const { socket, timers, client } = setup();
    answerPings(socket);
    client.joinRoom(ARDA);
    socket.serverConnect();
    timers.advance(30_000);
    expect(pings(socket)).toHaveLength(10);

    socket.drop();
    timers.advance(60_000);
    expect(pings(socket)).toHaveLength(10);
    socket.serverConnect();
    expect(pings(socket)).toHaveLength(15);

    client.leave();
    timers.advance(60_000);
    expect(pings(socket)).toHaveLength(15);
    expect(timers.pending).toBe(0);
  });
});

describe("challenge events (#41)", () => {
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

  /** Joined a Duel room as a player. */
  function duel() {
    const ctx = setup();
    ctx.client.joinRoom(ARDA);
    ctx.socket.serverConnect();
    ctx.socket.serverEmit(EVENTS.ROOM_STATE, {
      ...roomStateFor(ARDA, "duel", "u-arda"),
      grids: { A: createEmptyGrid() },
      match: { phase: "lobby", phaseEndsAt: null, votes: { A: 0, B: 0 } },
    });
    ctx.socket.emitted = [];
    return ctx;
  }

  it("hydrates the match and the seats from room-state", () => {
    const { socket, store, match } = duel();
    socket.serverEmit(EVENTS.ROOM_STATE, {
      ...roomStateFor(ARDA, "duel", "u-arda"),
      users: [{ id: "u-arda", nickname: "Arda", color: "#ff5d73", role: "player", side: "A" }],
      match: { phase: "build", phaseEndsAt: 190_000, theme: THEME, votes: { A: 0, B: 0 } },
    });
    expect(match.getState()).toMatchObject({ phase: "build", phaseEndsAt: 190_000, theme: THEME });
    expect(store.getState().users[0]).toMatchObject({ side: "A" });

    socket.serverEmit(EVENTS.ROOM_STATE, roomStateFor(ARDA, "jam", "u-arda"));
    expect(match.getState()).toMatchObject(INITIAL_MATCH);
  });

  it("feeds match-started, phase-changed, vote-progress and match-results to the match store", () => {
    const { socket, store, match } = duel();
    socket.serverEmit(EVENTS.MATCH_STARTED, {
      theme: THEME,
      constraints: THEME.constraints,
      buildEndsAt: 185_000,
    });
    expect(match.getState()).toMatchObject({
      theme: THEME,
      constraints: THEME.constraints,
      buildEndsAt: 185_000,
    });
    // The server set the room to the theme's tempo and sends no bpm-changed for it.
    expect(store.getState().bpm).toBe(85);

    socket.serverEmit(EVENTS.PHASE_CHANGED, { phase: "voting", endsAt: 40_000 });
    socket.serverEmit(EVENTS.VOTE_PROGRESS, { A: 2, B: 1 });
    expect(match.getState()).toMatchObject({
      phase: "voting",
      phaseEndsAt: 40_000,
      votes: { A: 2, B: 1 },
    });

    socket.serverEmit(EVENTS.MATCH_RESULTS, RESULTS);
    expect(match.getState().results).toEqual(RESULTS);
  });

  it("keeps reveal-play in the match store and the revealed grid in the room store", () => {
    const { socket, store, match } = duel();
    expect(store.getState().grids.B).toBeUndefined();
    const grid = createEmptyGrid();
    grid.tracks[1]!.pattern[4] = "u-ben";
    const payload = { side: "B" as const, grid, bpm: 85, startAt: 20_000, loops: 2 };

    socket.serverEmit(EVENTS.REVEAL_PLAY, payload);
    expect(match.getState().reveals.B).toEqual(payload);
    expect(store.getState().grids.B!.tracks[1]!.pattern[4]).toBe("u-ben");
  });

  it("emits choose-side, set-ready, cast-vote and rematch with the shared payloads", () => {
    const { socket, match } = duel();
    match.getState().chooseSide("B");
    match.getState().setReady(true);
    match.getState().castVote("A");
    match.getState().rematch();
    expect(sent(socket)).toEqual([
      { event: EVENTS.CHOOSE_SIDE, payload: { side: "B" } },
      { event: EVENTS.SET_READY, payload: { ready: true } },
      { event: EVENTS.CAST_VOTE, payload: { side: "A" } },
      { event: EVENTS.REMATCH, payload: {} },
    ]);
  });

  it("sends no match intent while joining or disconnected", () => {
    const { socket, match, client } = setup();
    client.joinRoom(ARDA);
    socket.serverConnect();
    socket.emitted = [];
    match.getState().chooseSide("A");
    socket.serverEmit(EVENTS.ROOM_STATE, roomStateFor(ARDA, "duel", "u-arda"));
    socket.drop();
    match.getState().setReady(true);
    match.getState().rematch();
    expect(sent(socket)).toEqual([]);
  });

  it("clears the match when joining another room and when leaving", () => {
    const { socket, match, client } = duel();
    socket.serverEmit(EVENTS.PHASE_CHANGED, { phase: "themeDraw", endsAt: 5_000 });
    client.joinRoom(ARDA);
    expect(match.getState().phase).toBe("lobby");

    socket.serverEmit(EVENTS.PHASE_CHANGED, { phase: "themeDraw", endsAt: 5_000 });
    client.leave();
    expect(match.getState().phase).toBe("lobby");
  });
});

describe("chaos events (#188)", () => {
  it("hydrates chaos state from room-state and wires started, event, ownership and ended", () => {
    const { socket, store, chaos, client } = setup();
    client.joinRoom(ARDA);
    socket.serverConnect();
    socket.serverEmit(EVENTS.ROOM_STATE, {
      ...roomStateFor(ARDA, "chaos", "u-arda"),
      chaos: {
        ownership: {
          "u-arda": ["kick", "hat", "bass", "keys"],
          "u-ben": ["snare", "clap", "synth"],
        },
        frozen: { kick: 15_000 },
        roundEndsAt: 310_000,
      },
    });
    expect(chaos.getState().chaos).toMatchObject({
      ownership: { "u-arda": ["kick", "hat", "bass", "keys"], "u-ben": ["snare", "clap", "synth"] },
      frozen: { kick: 15_000 },
      roundEndsAt: 310_000,
      ended: false,
    });

    // Mirror sends chaos-event followed by a room-state snapshot: banner stays intact.
    socket.serverEmit(EVENTS.CHAOS_EVENT, {
      type: "mirror",
      params: { trackId: "kick" },
      endsAt: null,
    });
    socket.serverEmit(EVENTS.ROOM_STATE, {
      ...roomStateFor(ARDA, "chaos", "u-arda"),
      chaos: {
        ownership: {
          "u-arda": ["kick", "hat", "bass", "keys"],
          "u-ben": ["snare", "clap", "synth"],
        },
        frozen: {},
        roundEndsAt: 310_000,
      },
    });
    expect(chaos.getState().chaos?.lastEvent).toMatchObject({ type: "mirror", seq: 1 });

    // Ownership update and round end with finalGrid.
    socket.serverEmit(EVENTS.OWNERSHIP_CHANGED, {
      ownership: { "u-arda": ["snare", "clap", "synth"], "u-ben": ["kick", "hat", "bass", "keys"] },
    });
    expect(chaos.getState().chaos?.ownership["u-arda"]).toEqual(["snare", "clap", "synth"]);

    const finalGrid = createEmptyGrid();
    finalGrid.tracks[0]!.pattern[3] = "u-ben";
    socket.serverEmit(EVENTS.CHAOS_ENDED, { finalGrid, review: reviewOf("Wild.") });
    expect(chaos.getState().chaos?.ended).toBe(true);
    expect(chaos.getState().chaos?.review).toEqual(reviewOf("Wild."));
    expect(store.getState().grids.main!.tracks[0]!.pattern[3]).toBe("u-ben");

    // Leaving clears chaos state.
    client.leave();
    expect(chaos.getState().chaos).toBeNull();
  });
});
