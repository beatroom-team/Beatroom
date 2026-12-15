import { MIX_TRACK_IDS } from "@beatroom/shared";
import { useEffect } from "react";
import type { PresenceUser } from "../../components/presence";
import { chaosStore } from "../../store/chaosStore";
import { roomStore } from "../../store/roomStore";
import { TRACK_IDS } from "../../store/roomState";
import { CHAOS_EFFECT_MS, canEditTrack, type ChaosEventType } from "./chaosRules";
import {
  assignOwnership,
  chaosPracticePlayers,
  mirrorPattern,
  nextEventDelay,
  pickEvent,
  rotateOwnership,
} from "./standInChaos";

export interface ChaosStandInOptions {
  roomCode: string;
  me: PresenceUser;
  now: () => number;
  rng: () => number;
  roundMs: number;
  /** How often a practice player places a step. */
  practiceStepMs: number;
}

/** A server broadcast, as the stand-in engine would send it. */
const SERVER = "server";

/**
 * Plays the server's part (#57) locally: starts the round, fires events and applies their
 * effects through the stores' `receive*` actions, the way real broadcasts will arrive.
 * These timers pace game events, not musical timing. TODO(#57/#24): remove.
 */
export function useChaosStandIn({
  roomCode,
  me,
  now,
  rng,
  roundMs,
  practiceStepMs,
}: ChaosStandInOptions): void {
  useEffect(() => {
    const players = [me, ...chaosPracticePlayers()];
    roomStore.getState().enterRoom({ code: roomCode, mode: "chaos", users: players });
    const chaos = chaosStore.getState();
    const roundEndsAt = now() + roundMs;
    chaos.receiveStarted(
      assignOwnership(
        players.map((p) => p.id),
        MIX_TRACK_IDS,
      ),
      roundEndsAt,
    );

    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (fn: () => void, ms: number) => {
      const t = setTimeout(() => {
        timers.delete(t);
        fn();
      }, ms);
      timers.add(t);
    };
    const room = () => roomStore.getState();
    const track = (id: string) => room().grids.main?.tracks.find((t) => t.id === id);
    const baseBpm = room().bpm;
    // As if the server sent bpm-changed: setBpm would send set-bpm from every window (#29).
    const tempo = (bpm: number) =>
      room().receiveBpmChanged({ bpm, startAt: null, version: room().version });
    let last: ChaosEventType | null = null;

    const fire = () => {
      if (now() >= roundEndsAt) return;
      // Tempo Shift lasts until the next event.
      if (last === "tempoShift") tempo(baseBpm);
      const event = pickEvent(rng, last, TRACK_IDS, now());
      last = event.type;
      const { trackId } = event.params;
      if (event.type === "tempoShift") tempo(baseBpm + (event.params.bpmDelta ?? 0));
      if (event.type === "trackSwap") {
        const current = chaosStore.getState().chaos?.ownership ?? {};
        chaosStore.getState().receiveOwnership(rotateOwnership(current));
      }
      if (event.type === "mirror" && trackId) {
        const before = track(trackId)?.pattern ?? [];
        mirrorPattern(before).forEach((author, step) => {
          if (author === before[step]) return;
          room().receiveStepChanged({
            gridId: "main",
            trackId,
            step,
            value: author !== null,
            version: room().version + 1,
            by: author ?? SERVER,
          });
        });
      }
      if (event.type === "muteRoulette" && trackId) {
        const wasMuted = track(trackId)?.muted ?? false;
        const mute = (muted: boolean) =>
          room().receiveTrackChanged({
            gridId: "main",
            trackId,
            patch: { muted },
            version: room().version + 1,
            by: SERVER,
          });
        mute(true);
        later(() => mute(wasMuted), CHAOS_EFFECT_MS);
      }
      chaosStore.getState().receiveEvent(event);
      later(fire, nextEventDelay(rng));
    };
    later(fire, nextEventDelay(rng));
    later(() => {
      if (last === "tempoShift") tempo(baseBpm);
      chaosStore.getState().receiveEnded();
    }, roundMs);

    // Practice players add steps to their own, unfrozen tracks.
    const bots = players.slice(1);
    const practice = setInterval(() => {
      const state = chaosStore.getState().chaos;
      const bot = bots[Math.floor(rng() * bots.length)];
      if (!state || !bot) return;
      const editable = (state.ownership[bot.id] ?? []).filter((id) =>
        canEditTrack(state, bot.id, id, now()),
      );
      const trackId = editable[Math.floor(rng() * editable.length)];
      const step = Math.floor(rng() * 4) * 4 + Math.floor(rng() * 2) * 2;
      if (!trackId || track(trackId)?.pattern[step] !== null) return;
      room().receiveStepChanged({
        gridId: "main",
        trackId,
        step,
        value: true,
        version: room().version + 1,
        by: bot.id,
      });
    }, practiceStepMs);

    return () => {
      timers.forEach(clearTimeout);
      clearInterval(practice);
    };
  }, [roomCode, me, now, rng, roundMs, practiceStepMs]);
}
