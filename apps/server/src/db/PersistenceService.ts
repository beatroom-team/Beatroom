import { PERSIST_DEBOUNCE_MS, ROOM_IDLE_EVICT_MS, type Room } from "@beatroom/shared";
import mongoose from "mongoose";
import { logger, type Logger } from "../logger.js";
import type { RoomManager } from "../rooms/RoomManager.js";
import type { LiveRoom } from "../rooms/types.js";
import { RoomModel } from "./models/RoomModel.js";

export interface RoomRepository {
  upsert(room: Room): Promise<void>;
  findById(code: string): Promise<Room | null>;
}

/** Extracts only the persisted Room document fields from a LiveRoom (plan §9.1, guide §5.7). */
export function toRoomDocument(room: LiveRoom): Room {
  return {
    _id: room._id,
    mode: room.mode,
    maxPlayers: room.maxPlayers,
    bpm: room.bpm,
    grids: room.grids,
    version: room.version,
    ...(room.finished ? { finished: { ...room.finished } } : {}),
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
  };
}

/** Default Mongoose-backed RoomRepository; gracefully skips writes when DB is disconnected. */
export class MongooseRoomRepository implements RoomRepository {
  async upsert(room: Room): Promise<void> {
    if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) {
      throw new Error("MongoDB is not connected");
    }
    await RoomModel.findByIdAndUpdate(room._id, room, { upsert: true, new: true }).lean().exec();
  }

  async findById(code: string): Promise<Room | null> {
    if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) {
      return null;
    }
    const doc = await RoomModel.findById(code).lean<Room>().exec();
    return doc ?? null;
  }
}

export type PersistenceOptions = {
  debounceMs?: number;
  idleEvictMs?: number;
  log?: Logger;
  onBeforeEvict?: (room: LiveRoom) => void;
};

/**
 * Manages debounced MongoDB room saves, immediate save on last user leave,
 * 10-minute idle eviction, and DB hydration on reload (plan §6.9, guide §5.7).
 */
export class PersistenceService {
  private readonly saveTimers = new Map<string, NodeJS.Timeout>();
  private readonly evictTimers = new Map<string, NodeJS.Timeout>();
  private readonly debounceMs: number;
  private readonly idleEvictMs: number;
  private readonly log: Logger;
  private readonly onBeforeEvict: ((room: LiveRoom) => void) | undefined;

  constructor(
    private readonly repo: RoomRepository,
    private readonly rooms: RoomManager,
    options: PersistenceOptions = {},
  ) {
    this.debounceMs = options.debounceMs ?? PERSIST_DEBOUNCE_MS;
    this.idleEvictMs = options.idleEvictMs ?? ROOM_IDLE_EVICT_MS;
    this.log = options.log ?? logger;
    this.onBeforeEvict = options.onBeforeEvict;

    this.rooms.setLoader((code) => this.loadRoom(code));
  }

  /** Marks room dirty and starts the 3 s debounce save timer if not already running. */
  markDirty(room: LiveRoom): void {
    room.dirty = true;
    if (this.saveTimers.has(room._id)) return;

    const timer = setTimeout(() => {
      this.saveTimers.delete(room._id);
      void this.flush(room);
    }, this.debounceMs);

    this.saveTimers.set(room._id, timer);
  }

  /** Cancels any pending debounce timer and persists the room immediately. */
  async saveNow(room: LiveRoom): Promise<boolean> {
    const existing = this.saveTimers.get(room._id);
    if (existing) {
      clearTimeout(existing);
      this.saveTimers.delete(room._id);
    }
    return this.flush(room);
  }

  /** Cancels pending idle eviction when someone joins the room. */
  cancelIdleEviction(code: string): void {
    const timer = this.evictTimers.get(code);
    if (timer) {
      clearTimeout(timer);
      this.evictTimers.delete(code);
    }
  }

  /** Called when a user leaves; if the room is now empty, saves immediately and schedules eviction. */
  handleUserLeft(room: LiveRoom): void {
    if (room.users.size > 0) return;

    void this.saveNow(room);
    this.cancelIdleEviction(room._id);

    const timer = setTimeout(() => {
      this.evictTimers.delete(room._id);
      const current = this.rooms.getRoom(room._id);
      if (!current || current.users.size > 0) return;
      this.onBeforeEvict?.(current);
      this.rooms.evictRoom(current._id);
      this.log.info(current._id, "Evicted idle room from memory");
    }, this.idleEvictMs);

    this.evictTimers.set(room._id, timer);
  }

  /** Hydrates a room document from the repository; DB errors are logged and return null. */
  async loadRoom(code: string): Promise<Room | null> {
    try {
      return await this.repo.findById(code);
    } catch (err) {
      this.log.error(code, "Failed to load room from DB", err);
      return null;
    }
  }

  private async flush(room: LiveRoom): Promise<boolean> {
    if (!room.dirty) return true;
    try {
      await this.repo.upsert(toRoomDocument(room));
      room.dirty = false;
      this.log.info(room._id, "Saved room snapshot", { version: room.version });
      return true;
    } catch (err) {
      // Keep room.dirty = true so the next mutation retries; never crash a live room.
      this.log.error(room._id, "Failed to save room snapshot; will retry on next dirty cycle", err);
      return false;
    }
  }

  /** Clears all pending save and eviction timers (called on shutdown). */
  stopAll(): void {
    for (const timer of this.saveTimers.values()) clearTimeout(timer);
    for (const timer of this.evictTimers.values()) clearTimeout(timer);
    this.saveTimers.clear();
    this.evictTimers.clear();
  }
}
