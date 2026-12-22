import {
  CHAOS_EVENT_MAX_MS,
  CHAOS_EVENT_MIN_MS,
  CHAOS_ROUND_MS,
  EVENTS,
  type ChaosEventType,
} from "@beatroom/shared";
import { logger, type Logger } from "../logger.js";
import { roomChannel } from "../rooms/channels.js";
import { findMixTrack, touch } from "../rooms/mutations.js";
import { broadcastFilteredSnapshots } from "../rooms/snapshot.js";
import type { LiveRoom, LiveUser } from "../rooms/types.js";
import { reviewRecord } from "../scoring/review/reviewBeat.js";
import type { BeatroomIO } from "../server.js";
import {
  DEFAULT_CHAOS_EVENTS,
  type ChaosBroadcast,
  type ChaosEventDefinition,
} from "./events/index.js";
import { assignTrackOwnership, pickNextChaosEventType } from "./ownership.js";

/**
 * `by` on a track-changed the server caused. Clients treat a change as the echo of their own
 * edit when `by` is their user id; ids are `u_<n>` or an account UUID, so this never matches.
 */
export const CHAOS_ACTOR = "chaos";

export type ChaosEngineOptions = {
  rng?: () => number;
  now?: () => number;
  log?: Logger;
  events?: readonly ChaosEventDefinition[];
  onRoomDirty?: (room: LiveRoom) => void;
};

/**
 * Drives Chaos mode rounds: track ownership assignment, 25–35 s random event scheduling
 * without consecutive repeats, timed effect expiration, and 5-minute round completion
 * (plan §2.3, §6.7, guide §5.4).
 */
export class ChaosEngine {
  private readonly rng: () => number;
  private readonly now: () => number;
  private readonly log: Logger;
  private readonly eventMap: Map<ChaosEventType, ChaosEventDefinition>;
  private readonly eventTypes: ChaosEventType[];
  private readonly onRoomDirty: ((room: LiveRoom) => void) | undefined;
  /** What each pending effect timer will run, so endRound can run it early. */
  private readonly expiries = new WeakMap<NodeJS.Timeout, () => void>();

  constructor(
    private readonly io: BeatroomIO,
    options: ChaosEngineOptions = {},
  ) {
    this.rng = options.rng ?? Math.random;
    this.now = options.now ?? Date.now;
    this.log = options.log ?? logger;
    this.onRoomDirty = options.onRoomDirty;

    const defs = options.events ?? DEFAULT_CHAOS_EVENTS;
    this.eventMap = new Map(defs.map((d) => [d.type, d]));
    this.eventTypes = defs.map((d) => d.type);
  }

  /** Computes the next random event delay inside [25 s, 35 s] (plan §2.3). */
  nextEventDelayMs(): number {
    const span = CHAOS_EVENT_MAX_MS - CHAOS_EVENT_MIN_MS;
    return CHAOS_EVENT_MIN_MS + Math.floor(this.rng() * (span + 1));
  }

  /** Starts a 5-minute Chaos round for a Chaos room and broadcasts `chaos-started`. */
  startRound(room: LiveRoom): boolean {
    if (room.mode !== "chaos") return false;

    const playerIds = this.playerIdsOf(room);

    if (playerIds.length === 0) return false;

    this.stopRound(room);

    const ownership = assignTrackOwnership(playerIds);
    const roundEndsAt = this.now() + CHAOS_ROUND_MS;

    room.chaos = {
      ownership,
      frozen: {},
      muted: {},
      roundEndsAt,
      lastEventType: null,
      eventTimer: null,
      roundTimer: null,
      effectTimers: new Set(),
    };

    this.io.to(roomChannel(room._id)).emit(EVENTS.CHAOS_STARTED, {
      ownership,
      roundEndsAt,
    });

    this.log.info(room._id, "Chaos round started", { players: playerIds.length, roundEndsAt });

    room.chaos.roundTimer = setTimeout(() => {
      this.endRound(room);
    }, CHAOS_ROUND_MS);

    this.scheduleNextEvent(room);
    return true;
  }

  /**
   * Starts the Chaos round when the first player joins an unfinished Chaos room, or
   * re-deals track ownership across all seated players when another player joins mid-round
   * (#188, plan §2.3). Spectators never start a round or claim tracks.
   */
  handlePlayerJoined(room: LiveRoom, user: LiveUser): void {
    if (room.mode !== "chaos" || user.role !== "player" || room.finished) return;
    if (!room.chaos) {
      this.startRound(room);
      return;
    }

    const playerIds = this.playerIdsOf(room);
    if (playerIds.length === 0) return;

    room.chaos.ownership = assignTrackOwnership(playerIds);
    this.io.to(roomChannel(room._id)).emit(EVENTS.OWNERSHIP_CHANGED, {
      ownership: { ...room.chaos.ownership },
    });
    this.log.info(room._id, "Chaos ownership updated on join", { players: playerIds.length });
  }

  /**
   * Re-deals track ownership across remaining players when a player leaves mid-round, or
   * stops the round cleanly if the last player left (#188).
   */
  handlePlayerLeft(room: LiveRoom, user: LiveUser): void {
    if (room.mode !== "chaos" || user.role !== "player" || !room.chaos) return;

    const remaining = this.playerIdsOf(room);
    if (remaining.length === 0) {
      this.stopRound(room);
      room.chaos = undefined;
      this.log.info(room._id, "Chaos round stopped (no players left)");
      return;
    }

    room.chaos.ownership = assignTrackOwnership(remaining);
    this.io.to(roomChannel(room._id)).emit(EVENTS.OWNERSHIP_CHANGED, {
      ownership: { ...room.chaos.ownership },
    });
    this.log.info(room._id, "Chaos ownership updated on leave", { players: remaining.length });
  }

  private playerIdsOf(room: LiveRoom): string[] {
    return Array.from(room.users.values())
      .filter((u) => u.role === "player")
      .map((u) => u.id);
  }

  /** Stops all timers for a room's active Chaos round (called on eviction or shutdown). */
  stopRound(room: LiveRoom): void {
    const chaos = room.chaos;
    if (!chaos) return;

    if (chaos.eventTimer) {
      clearTimeout(chaos.eventTimer);
      chaos.eventTimer = null;
    }
    if (chaos.roundTimer) {
      clearTimeout(chaos.roundTimer);
      chaos.roundTimer = null;
    }
    for (const timer of chaos.effectTimers) {
      clearTimeout(timer);
    }
    chaos.effectTimers.clear();
  }

  private scheduleNextEvent(room: LiveRoom): void {
    const chaos = room.chaos;
    if (!chaos) return;

    const delay = this.nextEventDelayMs();
    if (this.now() + delay >= chaos.roundEndsAt) {
      return;
    }

    chaos.eventTimer = setTimeout(() => {
      this.fireNextEvent(room);
    }, delay);
  }

  private fireNextEvent(room: LiveRoom): void {
    const chaos = room.chaos;
    if (!chaos) return;
    chaos.eventTimer = null;

    if (this.now() >= chaos.roundEndsAt) return;

    const type = pickNextChaosEventType(this.eventTypes, chaos.lastEventType, this.rng);
    const definition = this.eventMap.get(type);
    if (!definition) return;

    const nowMs = this.now();
    const effect = definition.apply(room, this.rng, nowMs);

    chaos.lastEventType = type;
    this.commit(room, nowMs);

    this.io.to(roomChannel(room._id)).emit(EVENTS.CHAOS_EVENT, {
      type,
      params: effect.params,
      endsAt: effect.endsAt,
    });

    this.broadcast(room, effect.broadcasts);

    if (definition.expire && effect.endsAt !== null) {
      const expire = () => {
        chaos.effectTimers.delete(effectTimer);
        const expiredAt = this.now();
        const broadcasts = definition.expire?.(room, effect, expiredAt) ?? [];
        // Nothing to send means no saved or visible state changed (a freeze is in-memory only).
        if (broadcasts.length === 0) return;
        this.commit(room, expiredAt);
        this.broadcast(room, broadcasts);
      };
      const effectTimer = setTimeout(expire, Math.max(0, effect.endsAt - nowMs));
      chaos.effectTimers.add(effectTimer);
      this.expiries.set(effectTimer, expire);
    }

    this.log.info(room._id, "Chaos event fired", { type, endsAt: effect.endsAt });
    this.scheduleNextEvent(room);
  }

  /**
   * One version per event (or expiry): bumped here, after the whole change and before any
   * payload is built. Definitions never bump it, so every payload of the event carries the
   * same, final number.
   */
  private commit(room: LiveRoom, nowMs: number): void {
    touch(room, nowMs);
    this.onRoomDirty?.(room);
  }

  /** Sends what an effect changed, read from the room as it is now (plan §6.7). */
  private broadcast(room: LiveRoom, broadcasts: readonly ChaosBroadcast[]): void {
    const channel = this.io.to(roomChannel(room._id));
    const { version } = room;

    for (const item of broadcasts) {
      switch (item.kind) {
        case "bpm":
          channel.emit(EVENTS.BPM_CHANGED, {
            bpm: room.bpm,
            startAt: room.transport.startAt,
            version,
          });
          break;
        case "ownership":
          if (room.chaos) {
            channel.emit(EVENTS.OWNERSHIP_CHANGED, { ownership: { ...room.chaos.ownership } });
          }
          break;
        case "track": {
          const { trackId } = item;
          const track = room.grids.main && findMixTrack(room.grids.main, trackId);
          if (!track) break;
          channel.emit(EVENTS.TRACK_CHANGED, {
            gridId: "main",
            trackId,
            patch: { muted: track.muted },
            version,
            by: CHAOS_ACTOR,
          });
          break;
        }
        case "snapshot":
          broadcastFilteredSnapshots(this.io, room);
          break;
      }
    }
  }

  private endRound(room: LiveRoom): void {
    // Settle running effects first: a roulette cut short must not leave the final beat muted.
    for (const timer of [...(room.chaos?.effectTimers ?? [])]) {
      clearTimeout(timer);
      this.expiries.get(timer)?.();
    }

    const finalGrid = room.grids.main;
    this.stopRound(room);
    room.chaos = undefined;

    if (finalGrid) {
      this.io.to(roomChannel(room._id)).emit(EVENTS.CHAOS_ENDED, {
        finalGrid,
        review: reviewRecord(finalGrid, room.bpm),
      });
    }
    this.log.info(room._id, "Chaos round ended");
  }
}
