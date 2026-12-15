import { PERSIST_DEBOUNCE_MS, ROOM_IDLE_EVICT_MS, type Room } from "@beatroom/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLogger } from "../logger.js";
import { RoomManager } from "../rooms/RoomManager.js";
import { PersistenceService, toRoomDocument, type RoomRepository } from "./PersistenceService.js";

const silentLog = createLogger({ stdout: () => {}, stderr: () => {} });

function createMemoryRepo() {
  const store = new Map<string, Room>();
  let shouldFail = false;

  const repo: RoomRepository = {
    upsert(room) {
      if (shouldFail) return Promise.reject(new Error("DB offline"));
      store.set(room._id, structuredClone(room));
      return Promise.resolve();
    },
    findById(code) {
      if (shouldFail) return Promise.reject(new Error("DB offline"));
      const found = store.get(code);
      return Promise.resolve(found ? structuredClone(found) : null);
    },
  };

  return {
    repo,
    store,
    setShouldFail: (v: boolean) => {
      shouldFail = v;
    },
  };
}

describe("PersistenceService", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("strips in-memory-only fields via toRoomDocument", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("duel");
    const doc = toRoomDocument(room);

    expect("users" in doc).toBe(false);
    expect("transport" in doc).toBe(false);
    expect("match" in doc).toBe(false);
    expect("dirty" in doc).toBe(false);
    expect(doc._id).toBe(room._id);
    expect("finished" in doc).toBe(false);
  });

  it("saves the finished record with the room (plan §2.6)", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("jam");
    room.finished = { name: "Night Drive", finishedAt: 5_000, by: "u1" };
    expect(toRoomDocument(room).finished).toEqual(room.finished);
  });

  it("coalesces multiple dirty edits into one debounced save after 3 s", async () => {
    const rooms = new RoomManager();
    const { repo, store } = createMemoryRepo();
    const upsertSpy = vi.spyOn(repo, "upsert");
    const persistence = new PersistenceService(repo, rooms, { log: silentLog });

    const room = rooms.createRoom("jam");
    room.version = 1;
    persistence.markDirty(room);
    room.version = 2;
    persistence.markDirty(room);
    room.version = 3;
    persistence.markDirty(room);

    expect(upsertSpy).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(PERSIST_DEBOUNCE_MS);

    expect(upsertSpy).toHaveBeenCalledTimes(1);
    expect(store.get(room._id)?.version).toBe(3);
    expect(room.dirty).toBe(false);

    persistence.stopAll();
  });

  it("saves immediately when the last user leaves, evicts after 10 min idle, and hydrates on reload", async () => {
    const rooms = new RoomManager();
    const { repo, store } = createMemoryRepo();
    const persistence = new PersistenceService(repo, rooms, { log: silentLog });

    const room = rooms.createRoom("jam");
    rooms.addUser({
      roomCode: room._id,
      socketId: "s1",
      nickname: "Alice",
      color: "#00ffaa",
      role: "player",
    });
    room.bpm = 132;
    room.version = 7;
    room.dirty = true;

    rooms.removeUser("s1");
    persistence.handleUserLeft(room);

    // Flush microtasks for immediate save
    await Promise.resolve();
    expect(store.get(room._id)?.bpm).toBe(132);
    expect(rooms.getRoom(room._id)).toBeDefined();

    // Evicts after 10 minutes idle
    await vi.advanceTimersByTimeAsync(ROOM_IDLE_EVICT_MS);
    expect(rooms.getRoom(room._id)).toBeUndefined();

    // Reloading via getOrLoad hydrates cleanly from the repository
    const restored = await rooms.getOrLoad(room._id);
    expect(restored?._id).toBe(room._id);
    expect(restored?.bpm).toBe(132);
    expect(restored?.version).toBe(7);

    persistence.stopAll();
  });

  it("logs DB failures without crashing and retries on the next dirty cycle", async () => {
    const rooms = new RoomManager();
    const { repo, store, setShouldFail } = createMemoryRepo();
    const persistence = new PersistenceService(repo, rooms, { log: silentLog });

    const room = rooms.createRoom("jam");
    room.version = 1;
    setShouldFail(true);

    persistence.markDirty(room);
    await vi.advanceTimersByTimeAsync(PERSIST_DEBOUNCE_MS);
    // Failed save leaves dirty = true
    expect(room.dirty).toBe(true);
    expect(store.has(room._id)).toBe(false);

    // DB recovers: next dirty cycle saves cleanly
    setShouldFail(false);
    room.version = 2;
    persistence.markDirty(room);
    await vi.advanceTimersByTimeAsync(PERSIST_DEBOUNCE_MS);

    expect(room.dirty).toBe(false);
    expect(store.get(room._id)?.version).toBe(2);

    persistence.stopAll();
  });
});
