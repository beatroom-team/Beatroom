import {
  BPM_MAX,
  BPM_MIN,
  CHAOS_EFFECT_DURATION_MS,
  CHAOS_EVENT_MAX_MS,
  CHAOS_EVENT_MIN_MS,
  CHAOS_ROUND_MS,
  EVENTS,
  KEYS_TRACK_ID,
  MIX_TRACK_IDS,
  mirrorNotes,
  type ChaosEventPayload,
  type ChaosEventType,
  type MixTrackId,
} from "@beatroom/shared";
import { logger, type Logger } from "../logger.js";
import { roomChannel } from "../rooms/channels.js";
import { findMixTrack } from "../rooms/mutations.js";
import type { LiveRoom } from "../rooms/types.js";
import type { BeatroomIO } from "../server.js";
import { assignTrackOwnership, pickNextChaosEventType, rotateOwnership } from "./ownership.js";

export type ChaosEventDefinition = {
  type: ChaosEventType;
  apply: (
    room: LiveRoom,
    rng: () => number,
    nowMs: number,
  ) => {
    params: ChaosEventPayload["params"];
    endsAt: number | null;
    ownershipChanged?: boolean;
    expire?: () => void;
  };
};

/** Any mixable track can be hit, keys included (plan §2.4). */
function pickTrack(rng: () => number): MixTrackId {
  const index = Math.min(MIX_TRACK_IDS.length - 1, Math.floor(rng() * MIX_TRACK_IDS.length));
  return MIX_TRACK_IDS[index]!;
}

/** Default registry of the five plan §2.3 chaos events (extensible per guide §8.3). */
export const DEFAULT_CHAOS_EVENTS: readonly ChaosEventDefinition[] = [
  {
    type: "tempoShift",
    apply(room, rng) {
      const sign = rng() < 0.5 ? -1 : 1;
      const magnitude = 10 + Math.floor(rng() * 11); // 10..20
      const delta = sign * magnitude;
      room.bpm = Math.min(BPM_MAX, Math.max(BPM_MIN, room.bpm + delta));
      return { params: { bpmDelta: delta }, endsAt: null };
    },
  },
  {
    type: "trackSwap",
    apply(room) {
      if (room.chaos) {
        room.chaos.ownership = rotateOwnership(room.chaos.ownership);
      }
      return { params: {}, endsAt: null, ownershipChanged: true };
    },
  },
  {
    type: "freeze",
    apply(room, rng, nowMs) {
      const trackId = pickTrack(rng);
      const endsAt = nowMs + CHAOS_EFFECT_DURATION_MS;
      if (room.chaos) {
        room.chaos.frozen[trackId] = endsAt;
      }
      return {
        params: { trackId },
        endsAt,
        expire: () => {
          if (room.chaos && room.chaos.frozen[trackId] === endsAt) {
            delete room.chaos.frozen[trackId];
          }
        },
      };
    },
  },
  {
    type: "mirror",
    apply(room, rng) {
      const trackId = pickTrack(rng);
      const grid = room.grids.main;
      if (grid && trackId === KEYS_TRACK_ID) {
        grid.keys.notes = mirrorNotes(grid.keys.notes);
      } else {
        grid?.tracks.find((t) => t.id === trackId)?.pattern.reverse();
      }
      return { params: { trackId }, endsAt: null };
    },
  },
  {
    type: "muteRoulette",
    apply(room, rng, nowMs) {
      const trackId = pickTrack(rng);
      const endsAt = nowMs + CHAOS_EFFECT_DURATION_MS;
      const grid = room.grids.main;
      const track = grid ? findMixTrack(grid, trackId) : undefined;
      const previousMuted = track?.muted ?? false;
      if (track) {
        track.muted = true;
      }
      return {
        params: { trackId },
        endsAt,
        expire: () => {
          if (track) {
            track.muted = previousMuted;
          }
        },
      };
    },
  },
];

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

    const playerIds = Array.from(room.users.values())
      .filter((u) => u.role === "player")
      .map((u) => u.id);

    if (playerIds.length === 0) return false;

    this.stopRound(room);

    const ownership = assignTrackOwnership(playerIds);
    const roundEndsAt = this.now() + CHAOS_ROUND_MS;

    room.chaos = {
      ownership,
      frozen: {},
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
    const outcome = definition.apply(room, this.rng, nowMs);

    chaos.lastEventType = type;
    room.version += 1;
    room.dirty = true;
    room.lastActivity = nowMs;
    room.updatedAt = new Date(nowMs);
    this.onRoomDirty?.(room);

    this.io.to(roomChannel(room._id)).emit(EVENTS.CHAOS_EVENT, {
      type,
      params: outcome.params,
      endsAt: outcome.endsAt,
    });

    if (outcome.ownershipChanged) {
      this.io.to(roomChannel(room._id)).emit(EVENTS.OWNERSHIP_CHANGED, {
        ownership: { ...chaos.ownership },
      });
    }

    if (outcome.expire && outcome.endsAt !== null) {
      const expireDelay = Math.max(0, outcome.endsAt - nowMs);
      const effectTimer = setTimeout(() => {
        chaos.effectTimers.delete(effectTimer);
        outcome.expire?.();
      }, expireDelay);
      chaos.effectTimers.add(effectTimer);
    }

    this.log.info(room._id, "Chaos event fired", { type, endsAt: outcome.endsAt });
    this.scheduleNextEvent(room);
  }

  private endRound(room: LiveRoom): void {
    const finalGrid = room.grids.main;
    this.stopRound(room);
    room.chaos = undefined;

    if (finalGrid) {
      this.io.to(roomChannel(room._id)).emit(EVENTS.CHAOS_ENDED, { finalGrid });
    }
    this.log.info(room._id, "Chaos round ended");
  }
}
