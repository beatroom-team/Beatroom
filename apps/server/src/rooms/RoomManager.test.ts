import { createEmptyKeysTrack, ERROR_CODES, MAX_PLAYERS, type Grid } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { RoomManager } from "./RoomManager.js";

describe("RoomManager", () => {
  it("generates 6-char lowercase alphanumeric codes and avoids collisions", () => {
    // First 6 calls produce "aaaaaa", next 6 produce "aaaaaa" (collision!), next 6 produce "bbbbbb".
    const sequence = [
      ...Array<number>(6).fill(0),
      ...Array<number>(6).fill(0),
      ...Array<number>(6).fill(1 / 36),
    ];
    let idx = 0;
    const manager = new RoomManager({ rng: () => sequence[idx++] ?? 0.5 });

    const first = manager.createRoom("jam");
    const second = manager.createRoom("duel");

    expect(first._id).toBe("aaaaaa");
    expect(second._id).toBe("bbbbbb");
    expect(first._id).toMatch(/^[a-z0-9]{6}$/);
    expect(second._id).toMatch(/^[a-z0-9]{6}$/);
  });

  it("initializes mode-appropriate grids and maxPlayers", () => {
    const manager = new RoomManager();
    const jam = manager.createRoom("jam");
    const duel = manager.createRoom("duel");
    const team = manager.createRoom("team");
    const chaos = manager.createRoom("chaos");

    expect(jam.maxPlayers).toBe(MAX_PLAYERS.jam);
    expect(Object.keys(jam.grids)).toEqual(["main"]);
    expect(jam.match).toBeUndefined();

    expect(duel.maxPlayers).toBe(MAX_PLAYERS.duel);
    expect(Object.keys(duel.grids).sort()).toEqual(["A", "B"]);
    expect(duel.match?.phase).toBe("lobby");

    expect(team.maxPlayers).toBe(MAX_PLAYERS.team);
    expect(Object.keys(team.grids).sort()).toEqual(["A", "B"]);

    expect(chaos.maxPlayers).toBe(MAX_PLAYERS.chaos);
    expect(Object.keys(chaos.grids)).toEqual(["main"]);
  });

  it("enforces player slot limits per mode while allowing unlimited spectators", () => {
    const manager = new RoomManager();
    const room = manager.createRoom("jam"); // max 2 players

    const p1 = manager.addUser({
      roomCode: room._id,
      socketId: "s1",
      nickname: "Alice",
      color: "#00ffaa",
      role: "player",
    });
    const p2 = manager.addUser({
      roomCode: room._id,
      socketId: "s2",
      nickname: "Bob",
      color: "#ff00aa",
      role: "player",
    });
    const p3 = manager.addUser({
      roomCode: room._id,
      socketId: "s3",
      nickname: "Charlie",
      color: "#ffaa00",
      role: "player",
    });

    expect(p1.ok).toBe(true);
    expect(p2.ok).toBe(true);
    expect(p3).toMatchObject({ ok: false, code: ERROR_CODES.ROOM_FULL });

    // Spectators can still join a full room
    for (let i = 0; i < 5; i += 1) {
      const spec = manager.addUser({
        roomCode: room._id,
        socketId: `spec-${i}`,
        nickname: `Viewer ${i}`,
        color: "#ffffff",
        role: "spectator",
      });
      expect(spec.ok).toBe(true);
    }

    expect(manager.getCounts(room)).toEqual({ players: 2, spectators: 5 });
  });

  it("supports lookup and removeUser cleanly", () => {
    const manager = new RoomManager();
    const room = manager.createRoom("team");

    const added = manager.addUser({
      roomCode: room._id,
      socketId: "s1",
      nickname: "Mehmet",
      color: "#00ccff",
      role: "player",
    });
    expect(added.ok).toBe(true);

    const found = manager.lookup("s1");
    expect(found?.room._id).toBe(room._id);
    expect(found?.user.nickname).toBe("Mehmet");

    const removed = manager.removeUser("s1");
    expect(removed?.user.nickname).toBe("Mehmet");
    expect(manager.lookup("s1")).toBeUndefined();
    expect(manager.getCounts(room)).toEqual({ players: 0, spectators: 0 });
  });

  it("returns ROOM_NOT_FOUND when adding a user to a missing room", () => {
    const manager = new RoomManager();
    const res = manager.addUser({
      roomCode: "zzz999",
      socketId: "s1",
      nickname: "Ghost",
      color: "#112233",
      role: "player",
    });
    expect(res).toMatchObject({ ok: false, code: ERROR_CODES.ROOM_NOT_FOUND });
  });

  it("hydrates rooms via getOrLoad when not in memory", async () => {
    const manager = new RoomManager();
    const source = manager.createRoom("jam");
    const persistedDoc = {
      _id: "db1234",
      mode: source.mode,
      maxPlayers: source.maxPlayers,
      bpm: 135,
      grids: source.grids,
      version: 4,
      createdAt: source.createdAt,
      updatedAt: source.updatedAt,
    };

    manager.setLoader((code) => Promise.resolve(code === "db1234" ? persistedDoc : null));

    const loaded = await manager.getOrLoad("db1234");
    expect(loaded?._id).toBe("db1234");
    expect(loaded?.bpm).toBe(135);
    expect(loaded?.dirty).toBe(false);

    expect(await manager.getOrLoad("no0000")).toBeUndefined();
  });
});

describe("hydrating rooms saved before the keys track (plan §9.1)", () => {
  it("adds an empty keys track to grids that lack one and keeps existing ones", () => {
    const fresh = new RoomManager().createRoom("duel");
    const { keys: _dropped, ...oldA } = fresh.grids.A!;
    const keptB = fresh.grids.B!;
    keptB.keys.notes = [{ step: 1, pitch: 62, by: "u_1" }];

    const loaded = new RoomManager().hydrateRoom({
      _id: fresh._id,
      mode: "duel",
      maxPlayers: 2,
      bpm: fresh.bpm,
      // An old document: grid A has no keys field at all.
      grids: { A: oldA as Grid, B: keptB },
      version: 7,
      createdAt: fresh.createdAt,
      updatedAt: fresh.updatedAt,
    });

    expect(loaded.grids.A?.keys).toEqual(createEmptyKeysTrack());
    expect(loaded.grids.B?.keys.notes).toEqual([{ step: 1, pitch: 62, by: "u_1" }]);
    expect(loaded.dirty).toBe(false);
  });
});
