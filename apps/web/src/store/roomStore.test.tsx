import { createEmptyGrid, type RoomStatePayload } from "@beatroom/shared";
import { act, render } from "@testing-library/react";
import { useStore } from "zustand";
import { describe, expect, it } from "vitest";
import { createRoomStore, type RoomIntent, type RoomStore } from "./roomStore";
import { selectStep, selectTracks } from "./selectors";
import type { StoreApi } from "zustand/vanilla";

const ME = { id: "me", nickname: "Arda", color: "#ff5d73", role: "player" as const };

function jamStore() {
  const store = createRoomStore();
  store.getState().enterRoom({ code: "k7x2mq", mode: "jam", users: [ME] });
  return store;
}

describe("createRoomStore", () => {
  it("enters a room with fresh state", () => {
    const store = jamStore();
    store.getState().toggleStep("main", "kick", 0, "me");
    store.getState().enterRoom({ code: "abc234", mode: "duel" });
    const s = store.getState();
    expect(s).toMatchObject({ code: "abc234", mode: "duel", version: 0, users: [] });
    expect(Object.keys(s.grids)).toEqual(["A", "B"]);
  });

  it("applies step and track edits locally", () => {
    const store = jamStore();
    const { toggleStep, setTrack } = store.getState();
    toggleStep("main", "kick", 3, "me");
    setTrack("main", "kick", { muted: true });
    const s = store.getState();
    expect(s.grids.main!.tracks[0]).toMatchObject({ muted: true });
    expect(s.grids.main!.tracks[0]!.pattern[3]).toBe("me");
    expect(s.version).toBe(2);
  });

  it("doesn't notify subscribers for no-ops", () => {
    const store = jamStore();
    let calls = 0;
    const unsubscribe = store.subscribe(() => calls++);
    store.getState().setBpm(120);
    store.getState().stop();
    store.getState().toggleStep("main", "cowbell", 0, "me");
    expect(calls).toBe(0);
    unsubscribe();
  });
});

describe("narrow selectors", () => {
  /** Renders one cell per step of the first two tracks and counts their renders. */
  function renderCells(store: StoreApi<RoomStore>) {
    const renders = new Map<string, number>();
    function Cell({ track, step }: { track: number; step: number }) {
      const author = useStore(store, selectStep("main", track, step));
      const key = `${track}:${step}`;
      renders.set(key, (renders.get(key) ?? 0) + 1);
      return <span data-author={author ?? ""} />;
    }
    render(
      <>
        {[0, 1].flatMap((track) =>
          Array.from({ length: 16 }, (_, step) => (
            <Cell key={`${track}:${step}`} track={track} step={step} />
          )),
        )}
      </>,
    );
    return renders;
  }

  it("re-renders only the cell whose step changed", () => {
    const store = jamStore();
    const renders = renderCells(store);
    act(() => store.getState().toggleStep("main", "kick", 5, "me"));
    const rerendered = [...renders].filter(([, n]) => n > 1).map(([key]) => key);
    expect(rerendered).toEqual(["0:5"]);
  });

  it("keeps the track list stable when only BPM or transport change", () => {
    const store = jamStore();
    const tracks = selectTracks("main")(store.getState());
    store.getState().receiveBpmChanged({ bpm: 100, startAt: null, version: 1 });
    store.getState().receiveTransportStarted({ startAt: 5_300, bpm: 100 });
    expect(selectTracks("main")(store.getState())).toBe(tracks);
    expect(selectTracks("A")(store.getState())).toEqual([]);
  });
});

describe("optimistic edits (#28)", () => {
  function sendingStore() {
    const sent: RoomIntent[] = [];
    const store = createRoomStore({ send: (i) => sent.push(i) });
    store.getState().enterRoom({ code: "k7x2mq", mode: "jam", users: [ME] });
    return { store, sent };
  }

  it("applies at once, sends the intent and tracks it as pending", () => {
    const { store, sent } = sendingStore();
    store.getState().toggleStep("main", "kick", 3, "me");
    store.getState().setTrack("main", "bass", { muted: true });
    expect(sent).toEqual([
      { kind: "toggleStep", gridId: "main", trackId: "kick", step: 3, value: true },
      { kind: "setTrack", gridId: "main", trackId: "bass", patch: { muted: true } },
    ]);
    expect(store.getState().pending).toHaveLength(2);
    expect(store.getState().meId).toBe("me");
  });

  it("sends nothing for an edit that changes nothing", () => {
    const { store, sent } = sendingStore();
    store.getState().toggleStep("main", "kick", 99, "me");
    expect(sent).toEqual([]);
  });

  it("reconciles with the server and rolls back on error", () => {
    const { store } = sendingStore();
    store.getState().toggleStep("main", "kick", 3, "me");
    store.getState().receiveStepChanged({
      gridId: "main",
      trackId: "kick",
      step: 3,
      value: true,
      version: 7,
      by: "me",
    });
    expect(store.getState()).toMatchObject({ pending: [], version: 7 });
    store.getState().setTrack("main", "bass", { volume: -6 });
    store.getState().receiveError({ code: "FORBIDDEN", message: "No" });
    const bass = store.getState().grids.main!.tracks.find((t) => t.id === "bass")!;
    expect(bass.volume).toBe(0);
    expect(store.getState().rollback?.message).toBe("No");
  });

  it("applies other people's track changes", () => {
    const { store } = sendingStore();
    store.getState().receiveTrackChanged({
      gridId: "main",
      trackId: "hat",
      patch: { muted: true },
      version: 2,
      by: "ana",
    });
    expect(store.getState().grids.main!.tracks.find((t) => t.id === "hat")!.muted).toBe(true);
  });
});

describe("server sync (#24)", () => {
  const snapshot: RoomStatePayload = {
    code: "k7x2mq",
    mode: "jam",
    maxPlayers: 2,
    bpm: 101,
    grids: { main: createEmptyGrid() },
    transport: { playing: false, startAt: null },
    users: [
      { id: "ben", nickname: "Ben", color: "#4dd4ac", role: "player" },
      { id: "srv-me", nickname: "Arda", color: "#ff5d73", role: "player" },
    ],
    version: 9,
    selfId: "srv-me",
  };

  it("hydrates from room-state with selfId as me and no pending edits", () => {
    const store = jamStore();
    store.getState().toggleStep("main", "kick", 0, "me");
    store.getState().setJoinError({ code: "ROOM_FULL", message: "Full" });
    store.getState().hydrate(snapshot);
    const s = store.getState();
    expect(s).toMatchObject({ meId: "srv-me", bpm: 101, version: 9, pending: [] });
    expect(s.joinError).toBeNull();
    expect(s.grids.main!.tracks[0]!.pattern[0]).toBeNull();
    expect(s.users.map((u) => u.id)).toEqual(["ben", "srv-me"]);
  });

  it("tracks the connection status", () => {
    const store = createRoomStore();
    expect(store.getState().connection).toBe("connecting");
    store.getState().setConnection("reconnecting");
    expect(store.getState().connection).toBe("reconnecting");
  });

  it("resets to an empty room with no user", () => {
    const store = jamStore();
    store.getState().reset();
    expect(store.getState()).toMatchObject({ code: "", meId: null, users: [], version: 0 });
  });

  it("sends intents to the sender registered later", () => {
    const store = jamStore();
    const sent: RoomIntent[] = [];
    store.getState().setSender((intent) => sent.push(intent));
    store.getState().setTrack("main", "kick", { volume: -3 });
    expect(sent).toEqual([
      { kind: "setTrack", gridId: "main", trackId: "kick", patch: { volume: -3 } },
    ]);
  });
});

describe("transport is not optimistic (#29)", () => {
  function sendingStore() {
    const sent: RoomIntent[] = [];
    const store = createRoomStore({ send: (i) => sent.push(i) });
    store.getState().enterRoom({ code: "k7x2mq", mode: "jam", users: [ME] });
    return { store, sent };
  }

  it("sends play, stop and set-bpm without changing the room", () => {
    const { store, sent } = sendingStore();
    const before = store.getState();
    store.getState().play();
    store.getState().setBpm(98.4);
    store.getState().stop();
    expect(sent).toEqual([{ kind: "play" }, { kind: "setBpm", bpm: 98 }, { kind: "stop" }]);
    expect(store.getState()).toBe(before);
  });

  it("clamps the BPM and sends nothing for the current or an invalid one", () => {
    const { store, sent } = sendingStore();
    store.getState().setBpm(120);
    store.getState().setBpm(Number.NaN);
    store.getState().setBpm(400);
    expect(sent).toEqual([{ kind: "setBpm", bpm: 180 }]);
  });

  it("changes the transport only when the server's events arrive", () => {
    const { store } = sendingStore();
    store.getState().receiveTransportStarted({ startAt: 10_300, bpm: 110 });
    expect(store.getState()).toMatchObject({
      bpm: 110,
      transport: { playing: true, startAt: 10_300 },
    });

    // bpm-changed while playing re-anchors at the server's next bar
    store.getState().receiveBpmChanged({ bpm: 90, startAt: 16_300, version: 4 });
    expect(store.getState()).toMatchObject({
      bpm: 90,
      version: 4,
      transport: { playing: true, startAt: 16_300 },
    });

    store.getState().receiveTransportStopped();
    expect(store.getState().transport).toEqual({ playing: false, startAt: null });
  });

  it("keeps a stopped transport stopped on bpm-changed (Duel: another side is playing)", () => {
    const { store } = sendingStore();
    store.getState().receiveBpmChanged({ bpm: 100, startAt: 7_300, version: 1 });
    expect(store.getState()).toMatchObject({
      bpm: 100,
      transport: { playing: false, startAt: null },
    });
  });
});

describe("match data from the server (#41)", () => {
  it("adds a revealed grid and keeps the other grids by reference", () => {
    const store = createRoomStore();
    store.getState().enterRoom({ code: "k7x2mq", mode: "duel" });
    const own = store.getState().grids.A;
    const grid = createEmptyGrid();
    grid.tracks[0]!.pattern[0] = "u-ben";
    grid.keys.notes.push({ step: 2, pitch: 60, by: "u-ben" });

    store.getState().receiveRevealedGrid("B", grid);
    const b = store.getState().grids.B!;
    expect(b.tracks[0]!.pattern[0]).toBe("u-ben");
    expect(b.keys.notes).toEqual([{ step: 2, pitch: 60, by: "u-ben" }]);
    expect(b.tracks[0]!.pattern).not.toBe(grid.tracks[0]!.pattern);
    expect(store.getState().grids.A).toBe(own);
  });

  it("takes the theme's tempo without touching the transport", () => {
    const store = createRoomStore();
    store.getState().receiveThemeBpm(85);
    expect(store.getState()).toMatchObject({
      bpm: 85,
      transport: { playing: false, startAt: null },
    });
  });

  it("keeps users' seats from user-joined", () => {
    const store = createRoomStore();
    store.getState().userJoined({ ...ME, side: "B", ready: false });
    expect(store.getState().users).toStrictEqual([{ ...ME, side: "B", ready: false }]);
  });
});
