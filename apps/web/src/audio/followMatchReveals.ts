import { SIDES, type RevealPlayPayload, type Side } from "@beatroom/shared";

type Reveals = Partial<Record<Side, RevealPlayPayload>>;

/** The part of the match store the follower reads. */
export interface RevealSource {
  getState(): { reveals: Reveals };
  subscribe(
    listener: (state: { reveals: Reveals }, prev: { reveals: Reveals }) => void,
  ): () => void;
}

/** The part of the AudioEngine the follower drives. */
export interface RevealPlayer {
  playReveal(reveal: RevealPlayPayload): void;
  isLoaded(): boolean;
  stop(): void;
}

export interface RevealFollower {
  /** Plays what arrived before the engine loaded (the engine's `onLoaded`). */
  catchUp(): void;
  unsubscribe(): void;
}

/**
 * Plays every new reveal-play payload in the match store once (#41, guide §6.1: the engine
 * follows stores outside React, so no render can replay or miss a reveal). Side A goes
 * before side B, so a late joiner who has both lines B up behind A (#40). A payload that
 * arrives before `load()` plays (or joins late) once the engine has loaded. When the
 * reveals are cleared (a new match, leaving the room), the reveal audio stops.
 */
export function followMatchReveals(source: RevealSource, engine: RevealPlayer): RevealFollower {
  const played = new WeakSet<RevealPlayPayload>();
  const playNew = () => {
    if (!engine.isLoaded()) return;
    const { reveals } = source.getState();
    for (const side of SIDES) {
      const reveal = reveals[side];
      if (!reveal || played.has(reveal)) continue;
      played.add(reveal);
      engine.playReveal(reveal);
    }
  };
  const hasAny = (reveals: Reveals) => SIDES.some((side) => reveals[side]);
  const unsubscribe = source.subscribe((state, prev) => {
    if (state.reveals === prev.reveals) return;
    if (hasAny(prev.reveals) && !hasAny(state.reveals) && engine.isLoaded()) engine.stop();
    playNew();
  });
  playNew();
  return { catchUp: playNew, unsubscribe };
}
