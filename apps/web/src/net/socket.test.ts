import { EVENTS, ERROR_CODES, type JoinRoomPayload, type User } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { createRoomStore } from "../store/roomStore";
import { FakeSocket, roomStateFor } from "../test/fakeSocket";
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
  const urls: string[] = [];
  const client = createSocketClient({
    url: "http://server.test",
    store,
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
  return { socket, store, client, urls, joined };
}

const joinEmits = (socket: FakeSocket) =>
  socket.emitted.filter((e) => e.event === EVENTS.JOIN_ROOM);

describe("createSocketClient", () => {
  it("creates one socket for the URL and opens nothing until a join", () => {
    const { socket, urls } = setup();
    expect(urls).toEqual(["http://server.test"]);
    expect(socket.connectCalls).toBe(0);
    expect(socket.emitted).toEqual([]);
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
      EVENTS.ERROR,
      "connect",
      "disconnect",
      "io:reconnect_attempt",
      "io:reconnect",
    ]) {
      expect(socket.listenerCount(event), event).toBe(1);
    }
    // Not wired in #24: clock sync (#30), cursors (#34), challenge (#41) and chaos events.
    for (const event of [EVENTS.CLOCK_PONG, EVENTS.CURSOR_MOVED, EVENTS.PHASE_CHANGED]) {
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
    expect(socket.emitted).toEqual([]);

    socket.serverConnect();
    expect(store.getState().connection).toBe("connected");
    expect(socket.emitted).toEqual([{ event: EVENTS.JOIN_ROOM, payload: ARDA }]);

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
    expect(socket.emitted).toEqual([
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

  it("emits play, stop and set-bpm and waits for the server's answer (#29)", () => {
    const { socket, store, joined } = setup();
    joined();
    store.getState().play();
    store.getState().setBpm(96);
    store.getState().stop();
    expect(socket.emitted).toEqual([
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
    expect(socket.emitted).toEqual([]);
  });
});
