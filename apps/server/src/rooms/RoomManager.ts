import {
  createEmptyGrid,
  createEmptyKeysTrack,
  DEFAULT_BPM,
  ERROR_CODES,
  gridIdsForMode,
  MAX_PLAYERS,
  ROOM_CODE_LENGTH,
  STEPS,
  type ErrorCode,
  type Grid,
  type Mode,
  type Role,
  type Room,
} from "@beatroom/shared";
import type { LiveRoom, LiveUser, RoomCounts, SocketMembership } from "./types.js";

const CODE_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const MAX_CODE_ATTEMPTS = 100;

export type RoomLoader = (code: string) => Promise<Room | null>;

export type RoomManagerOptions = {
  rng?: () => number;
  now?: () => number;
  loadFromDb?: RoomLoader;
};

export type AddUserInput = {
  roomCode: string;
  socketId: string;
  userId?: string;
  /** The seat's account (plan §2.7, #175). Its id is also the userId. */
  accountId?: string;
  nickname: string;
  color: string;
  role: Role;
};

export type AddUserResult =
  { ok: true; room: LiveRoom; user: LiveUser } | { ok: false; code: ErrorCode; message: string };

/**
 * Single source of truth for in-memory live rooms and socket memberships (guide §5.3).
 * Contains no Socket.io calls — handlers inspect its results and broadcast.
 */
export class RoomManager {
  private readonly rooms = new Map<string, LiveRoom>();
  private readonly memberships = new Map<string, SocketMembership>();
  private readonly rng: () => number;
  private readonly now: () => number;
  private loadFromDb: RoomLoader | undefined;
  private userSeq = 0;

  constructor(options: RoomManagerOptions = {}) {
    this.rng = options.rng ?? Math.random;
    this.now = options.now ?? Date.now;
    this.loadFromDb = options.loadFromDb;
  }

  /** Attaches or replaces the optional DB hydration loader (used by PersistenceService in #35). */
  setLoader(loader: RoomLoader): void {
    this.loadFromDb = loader;
  }

  /** Generates a 6-character lowercase alphanumeric room code with collision checks. */
  generateCode(): string {
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
      let code = "";
      for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
        const index = Math.min(
          CODE_ALPHABET.length - 1,
          Math.floor(this.rng() * CODE_ALPHABET.length),
        );
        code += CODE_ALPHABET[index] ?? "a";
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new Error("Failed to generate a unique room code");
  }

  /** Creates and registers a fresh LiveRoom for the chosen mode (plan §9.1). */
  createRoom(mode: Mode): LiveRoom {
    const code = this.generateCode();
    const timestamp = this.now();
    const createdAt = new Date(timestamp);

    const grids: LiveRoom["grids"] = {};
    for (const gridId of gridIdsForMode(mode)) {
      grids[gridId] = createEmptyGrid();
    }

    const room: LiveRoom = {
      _id: code,
      mode,
      maxPlayers: MAX_PLAYERS[mode],
      bpm: DEFAULT_BPM,
      grids,
      version: 0,
      createdAt,
      updatedAt: createdAt,
      users: new Map(),
      transport: { playing: false, startAt: null },
      dirty: true,
      lastActivity: timestamp,
    };

    if (mode === "duel" || mode === "team") {
      room.match = {
        phase: "lobby",
        phaseId: 0,
        phaseEndsAt: null,
        theme: null,
        votes: { A: 0, B: 0 },
        votedBy: new Set(),
        disconnectedPlayers: new Map(),
        phaseTimer: null,
        revealTimer: null,
      };
    }

    this.rooms.set(code, room);
    return room;
  }

  /** Hydrates a persisted Room document into live memory without marking it dirty. */
  hydrateRoom(doc: Room): LiveRoom {
    const existing = this.rooms.get(doc._id);
    if (existing) return existing;

    const room: LiveRoom = {
      ...doc,
      grids: withStepCount(withKeysTracks(doc.grids)),
      users: new Map(),
      transport: { playing: false, startAt: null },
      dirty: false,
      lastActivity: this.now(),
    };

    if (doc.mode === "duel" || doc.mode === "team") {
      room.match = {
        phase: "lobby",
        phaseId: 0,
        phaseEndsAt: null,
        theme: null,
        votes: { A: 0, B: 0 },
        votedBy: new Set(),
        disconnectedPlayers: new Map(),
        phaseTimer: null,
        revealTimer: null,
      };
    }

    this.rooms.set(room._id, room);
    return room;
  }

  getRoom(code: string): LiveRoom | undefined {
    return this.rooms.get(code);
  }

  /** Returns the in-memory room or hydrates it from MongoDB if a loader is configured (plan §6.2). */
  async getOrLoad(code: string): Promise<LiveRoom | undefined> {
    const cached = this.rooms.get(code);
    if (cached) return cached;
    if (!this.loadFromDb) return undefined;

    const doc = await this.loadFromDb(code);
    if (!doc) return undefined;
    return this.hydrateRoom(doc);
  }

  getCounts(room: LiveRoom): RoomCounts {
    let players = 0;
    let spectators = 0;
    for (const user of room.users.values()) {
      if (user.role === "player") players += 1;
      else spectators += 1;
    }
    return { players, spectators };
  }

  /** Adds a socket/user to a room, enforcing mode player slot caps (spectators unlimited). */
  addUser(input: AddUserInput): AddUserResult {
    const room = this.rooms.get(input.roomCode);
    if (!room) {
      return {
        ok: false,
        code: ERROR_CODES.ROOM_NOT_FOUND,
        message: `Room ${input.roomCode} not found`,
      };
    }

    // If this socket was previously in a room, clean up the old membership first.
    if (this.memberships.has(input.socketId)) {
      this.removeUser(input.socketId);
    }

    if (input.role === "player") {
      const { players } = this.getCounts(room);
      const reservedDisconnected = room.match?.disconnectedPlayers.size ?? 0;
      const isReconnecting =
        room.match !== undefined &&
        Array.from(room.match.disconnectedPlayers.values()).some(
          (entry) => entry.user.nickname === input.nickname,
        );

      if (!isReconnecting && players + reservedDisconnected >= room.maxPlayers) {
        return {
          ok: false,
          code: ERROR_CODES.ROOM_FULL,
          message: `Room ${room._id} is full (${room.maxPlayers} players max)`,
        };
      }
    }

    this.userSeq += 1;
    const user: LiveUser = {
      id: input.accountId ?? input.userId ?? `u_${this.userSeq}`,
      socketId: input.socketId,
      nickname: input.nickname,
      color: input.color,
      role: input.role,
    };
    if (input.accountId) user.accountId = input.accountId;

    room.users.set(input.socketId, user);
    room.lastActivity = this.now();
    this.memberships.set(input.socketId, { roomCode: room._id, userId: user.id });

    return { ok: true, room, user };
  }

  /** Removes a user by socketId and returns the affected room and user, if any. */
  removeUser(socketId: string): { room: LiveRoom; user: LiveUser } | undefined {
    const membership = this.memberships.get(socketId);
    if (!membership) return undefined;

    this.memberships.delete(socketId);
    const room = this.rooms.get(membership.roomCode);
    if (!room) return undefined;

    const user = room.users.get(socketId);
    if (!user) return undefined;

    room.users.delete(socketId);
    room.lastActivity = this.now();
    return { room, user };
  }

  /** Looks up the LiveRoom and LiveUser for an active socketId. */
  lookup(socketId: string): { room: LiveRoom; user: LiveUser } | undefined {
    const membership = this.memberships.get(socketId);
    if (!membership) return undefined;

    const room = this.rooms.get(membership.roomCode);
    if (!room) return undefined;

    const user = room.users.get(socketId);
    if (!user) return undefined;

    return { room, user };
  }

  /** Removes a room from memory (called after idle eviction in #35). */
  evictRoom(code: string): boolean {
    const room = this.rooms.get(code);
    if (!room) return false;
    for (const socketId of room.users.keys()) {
      this.memberships.delete(socketId);
    }
    return this.rooms.delete(code);
  }

  /** Returns all currently loaded live rooms. */
  allRooms(): IterableIterator<LiveRoom> {
    return this.rooms.values();
  }
}

/**
 * Gives every grid a keys track: rooms saved before the Keys section have none (plan §9.1).
 * Grids that already have one are kept as they are.
 */
export function withKeysTracks(grids: LiveRoom["grids"]): LiveRoom["grids"] {
  const out: LiveRoom["grids"] = {};
  for (const [id, grid] of Object.entries(grids) as [keyof LiveRoom["grids"], Grid | undefined][]) {
    if (grid) out[id] = grid.keys ? grid : { ...grid, keys: createEmptyKeysTrack() };
  }
  return out;
}

/**
 * Fits every grid to STEPS: rooms saved with 16-step patterns get empty steps added at the
 * end, longer patterns are cut, and keys notes past the last step are dropped (plan §9.1).
 */
export function withStepCount(grids: LiveRoom["grids"]): LiveRoom["grids"] {
  const out: LiveRoom["grids"] = {};
  for (const [id, grid] of Object.entries(grids) as [keyof LiveRoom["grids"], Grid | undefined][]) {
    if (!grid) continue;
    out[id] = {
      ...grid,
      tracks: grid.tracks.map((track) =>
        track.pattern.length === STEPS
          ? track
          : {
              ...track,
              pattern: Array.from({ length: STEPS }, (_, step) => track.pattern[step] ?? null),
            },
      ),
      keys: { ...grid.keys, notes: grid.keys.notes.filter((note) => note.step < STEPS) },
    };
  }
  return out;
}
