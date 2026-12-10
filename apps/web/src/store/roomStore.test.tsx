import { act, render } from "@testing-library/react";
import { useStore } from "zustand";
import { describe, expect, it } from "vitest";
import { createRoomStore, type RoomStore } from "./roomStore";
import { selectStep, selectTracks } from "./selectors";
import type { StoreApi } from "zustand/vanilla";

const ME = { id: "me", nickname: "Arda", color: "#ff5d73", role: "player" as const };

function jamStore(now = () => 5_000) {
  const store = createRoomStore({ now });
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

  it("applies the local actions", () => {
    const store = jamStore();
    const { toggleStep, setTrack, setBpm, play, stop } = store.getState();
    toggleStep("main", "kick", 3, "me");
    setTrack("main", "kick", { muted: true });
    setBpm(98);
    play();
    let s = store.getState();
    expect(s.grids.main!.tracks[0]).toMatchObject({ muted: true });
    expect(s.grids.main!.tracks[0]!.pattern[3]).toBe("me");
    expect(s.bpm).toBe(98);
    expect(s.transport).toEqual({ playing: true, startAt: 5_000 });
    expect(s.version).toBe(4);

    stop();
    s = store.getState();
    expect(s.transport.playing).toBe(false);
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
    store.getState().setBpm(100);
    store.getState().play();
    expect(selectTracks("main")(store.getState())).toBe(tracks);
    expect(selectTracks("A")(store.getState())).toEqual([]);
  });
});
