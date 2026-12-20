import { assignTrackOwnership } from "../chaos/ownership.js";
import { RoomManager } from "../rooms/RoomManager.js";
import type { LiveUser } from "../rooms/types.js";

/** A Chaos room with `playerCount` players in a running round, without any timers. */
export function chaosRoom(playerCount: number) {
  const rooms = new RoomManager();
  const room = rooms.createRoom("chaos");
  const players: LiveUser[] = [];
  for (let i = 0; i < playerCount; i += 1) {
    const added = rooms.addUser({
      roomCode: room._id,
      socketId: `s${i}`,
      nickname: `Player ${i}`,
      color: "#00ffaa",
      role: "player",
    });
    if (!added.ok) throw new Error("setup failed");
    players.push(added.user);
  }
  room.chaos = {
    ownership: assignTrackOwnership(players.map((p) => p.id)),
    frozen: {},
    muted: {},
    roundEndsAt: 300_000,
    lastEventType: null,
    eventTimer: null,
    roundTimer: null,
    effectTimers: new Set(),
  };
  return { room, players };
}

/** An rng that returns the given values in order, then 0. */
export function rngOf(...values: number[]): () => number {
  return () => values.shift() ?? 0;
}
