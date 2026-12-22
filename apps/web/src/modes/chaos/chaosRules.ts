/**
 * Chaos mode rules for display (#59, plan §2.3, §6.7, §10.4). The server's chaos engine
 * (#57) decides and enforces all of this; the client mirrors it only to color tracks,
 * lock what you can't edit and announce events. TODO(#5): event types from @beatroom/shared.
 */
import type { BeatReview } from "@beatroom/shared";

export type ChaosEventType = "tempoShift" | "trackSwap" | "freeze" | "mirror" | "muteRoulette";

/** chaos-event `{ type, params, endsAt }`; `endsAt` is null for instant or permanent events. */
export interface ChaosEvent {
  type: ChaosEventType;
  params: { trackId?: string; bpmDelta?: number };
  endsAt: number | null;
}

/** userId → the trackIds they own (plan §9 `chaos.ownership`). */
export type Ownership = Record<string, string[]>;

export interface ChaosState {
  ownership: Ownership;
  /** trackId → until (server ms). */
  frozen: Record<string, number>;
  roundEndsAt: number;
  /** The latest event, numbered so the banner replays for repeats. */
  lastEvent: (ChaosEvent & { seq: number }) | null;
  /** chaos-ended arrived: final playback. */
  ended: boolean;
  /** The final beat's review, from chaos-ended (#141). Feedback only. */
  review: BeatReview | null;
}

export const CHAOS_ROUND_MS = 5 * 60_000;
export const CHAOS_EVENT_MIN_MS = 25_000;
export const CHAOS_EVENT_MAX_MS = 35_000;
export const CHAOS_EFFECT_MS = 10_000;

/** chaos-started `{ ownership, roundEndsAt }`. */
export function chaosStarted(ownership: Ownership, roundEndsAt: number): ChaosState {
  return { ownership, frozen: {}, roundEndsAt, lastEvent: null, ended: false, review: null };
}

/** chaos-event: remember it for the banner; Freeze also locks its track until `endsAt`. */
export function chaosEventReceived(state: ChaosState, event: ChaosEvent): ChaosState {
  const seq = (state.lastEvent?.seq ?? 0) + 1;
  const { trackId } = event.params;
  const frozen =
    event.type === "freeze" && trackId && event.endsAt !== null
      ? { ...state.frozen, [trackId]: event.endsAt }
      : state.frozen;
  return { ...state, frozen, lastEvent: { ...event, seq } };
}

/** ownership-changed `{ ownership }`. */
export function ownershipChanged(state: ChaosState, ownership: Ownership): ChaosState {
  return { ...state, ownership };
}

export function ownerOf(ownership: Ownership, trackId: string): string | null {
  return Object.keys(ownership).find((id) => ownership[id]?.includes(trackId)) ?? null;
}

export function isFrozen(state: ChaosState, trackId: string, now: number): boolean {
  return (state.frozen[trackId] ?? 0) > now;
}

/** The server's rule (plan §10.4): only your own tracks, never while frozen or after the round. */
export function canEditTrack(
  state: ChaosState,
  userId: string,
  trackId: string,
  now: number,
): boolean {
  return (
    !state.ended &&
    now < state.roundEndsAt &&
    ownerOf(state.ownership, trackId) === userId &&
    !isFrozen(state, trackId, now)
  );
}

const TRACK_NAME = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);

/** Banner copy per event type. */
export function describeEvent(event: ChaosEvent): { title: string; detail: string } {
  const track = event.params.trackId ? TRACK_NAME(event.params.trackId) : "A track";
  switch (event.type) {
    case "tempoShift": {
      const delta = event.params.bpmDelta ?? 0;
      return {
        title: "Tempo Shift",
        detail: `${delta >= 0 ? "+" : "−"}${Math.abs(delta)} BPM until the next event`,
      };
    }
    case "trackSwap":
      return { title: "Track Swap", detail: "Everyone's tracks just moved to the next player" };
    case "freeze":
      return { title: "Freeze", detail: `${track} is locked for 10 seconds` };
    case "mirror":
      return { title: "Mirror", detail: `${track} now plays backwards` };
    case "muteRoulette":
      return { title: "Mute Roulette", detail: `${track} is muted for 10 seconds` };
  }
}

/** mm:ss for the round timer. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
