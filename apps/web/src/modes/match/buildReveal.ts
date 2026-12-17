/**
 * Build and Reveal helpers (#43, plan §2.2 phases 3–4). Display only: the server checks
 * constraints when scoring (plan §7) and picks each reveal's startAt (plan §6.6).
 */
import { STEPS } from "@beatroom/shared";
import { describeConstraint, type Constraint, type Side, type Theme } from "./lobbyRules";

/** The part of a track the checklist needs. */
export interface PatternTrack {
  id: string;
  pattern: readonly (string | null)[];
}

const isUsed = (t: PatternTrack) => t.pattern.some((s) => s !== null);

/** Whether the grid meets one constraint right now. */
export function meetsConstraint(c: Constraint, tracks: readonly PatternTrack[]): boolean {
  switch (c.kind) {
    case "maxTracks":
      return tracks.filter(isUsed).length <= c.value;
    case "forbidTrack":
      return !tracks.some((t) => t.id === c.trackId && isUsed(t));
    case "requireStep": {
      const track = tracks.find((t) => t.id === c.trackId);
      return c.steps.every((s) => track?.pattern[s] != null);
    }
  }
}

export interface ChecklistItem {
  label: string;
  met: boolean;
}

export function constraintChecklist(
  theme: Theme,
  tracks: readonly PatternTrack[],
): ChecklistItem[] {
  return theme.constraints.map((c) => ({
    label: describeConstraint(c),
    met: meetsConstraint(c, tracks),
  }));
}

/** One loop of the 32-step grid (two bars of sixteenths) in ms. */
export function loopMs(bpm: number, steps = STEPS): number {
  return (steps * 60_000) / bpm / 4;
}

export interface RevealSlot {
  side: Side;
  startAt: number;
  endsAt: number;
}

/** Back-to-back slots, `loops` loops per side, in reveal-play order (plan §6.5). */
export function revealSlots(
  startAt: number,
  bpm: number,
  loops: number,
  order: readonly Side[] = ["A", "B"],
): RevealSlot[] {
  const length = loopMs(bpm) * loops;
  return order.map((side, i) => ({
    side,
    startAt: startAt + i * length,
    endsAt: startAt + (i + 1) * length,
  }));
}

export type RevealMoment =
  | { state: "waiting"; next: Side; startsIn: number }
  | { state: "playing"; side: Side; loop: number; step: number; progress: number }
  | { state: "done" };

/**
 * Where the reveal is at `now` (server ms): which side, which loop (1-based), which step,
 * and how far through that side's slot (0..1). Derived from the shared startAt the same
 * way the audio engine schedules it, so every screen shows the same moment.
 */
export function revealMoment(
  slots: readonly RevealSlot[],
  bpm: number,
  loops: number,
  now: number,
): RevealMoment {
  const first = slots[0];
  if (!first) return { state: "done" };
  if (now < first.startAt)
    return { state: "waiting", next: first.side, startsIn: first.startAt - now };
  const slot = slots.find((s) => now < s.endsAt);
  if (!slot) return { state: "done" };
  const elapsed = now - slot.startAt;
  const stepMs = loopMs(bpm) / STEPS;
  const totalSteps = Math.floor(elapsed / stepMs);
  return {
    state: "playing",
    side: slot.side,
    loop: Math.min(loops, Math.floor(totalSteps / STEPS) + 1),
    step: totalSteps % STEPS,
    progress: elapsed / (slot.endsAt - slot.startAt),
  };
}
