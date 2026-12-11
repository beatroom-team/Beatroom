import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";
import { Countdown } from "../../components/ui/Countdown";
import { describeConstraint, type Theme } from "./lobbyRules";

export interface ThemeDrawProps {
  /** The drawn theme from match-started (plan §10.3). */
  theme: Theme;
  /** Server ms when the build phase starts (the 5 s countdown, plan §6.4). */
  buildStartsAt: number;
  /** Server clock: Date.now() corrected by the clock offset. */
  now: () => number;
  /** Titles flicked through before the reveal, like a slot machine. */
  decoys?: readonly string[];
  /** How long the flicker runs; skipped under reduced motion. */
  shuffleMs?: number;
}

const FLICK_MS = 90;

/** Theme draw (#42, plan §2.2 phase 2): reveals the title, BPM and constraints. */
export function ThemeDraw({
  theme,
  buildStartsAt,
  now,
  decoys = [],
  shuffleMs = 1200,
}: ThemeDrawProps) {
  const reduceMotion = useReducedMotion();
  const shuffling = !reduceMotion && decoys.length > 0 && shuffleMs > 0;
  const [flick, setFlick] = useState<number | null>(shuffling ? 0 : null);

  // A UI flourish, not musical timing, so plain timers are fine here.
  useEffect(() => {
    if (!shuffling) {
      setFlick(null);
      return;
    }
    setFlick(0);
    const tick = setInterval(() => setFlick((i) => (i ?? 0) + 1), FLICK_MS);
    const done = setTimeout(() => {
      clearInterval(tick);
      setFlick(null);
    }, shuffleMs);
    return () => {
      clearInterval(tick);
      clearTimeout(done);
    };
  }, [shuffling, shuffleMs]);

  const revealed = flick === null;

  return (
    <section
      aria-labelledby="theme-title"
      className="mx-auto flex w-full max-w-xl flex-col items-center gap-6 rounded-panel bg-surface-900 p-8 text-center shadow-panel"
    >
      <p className="text-xs font-medium tracking-widest text-ink-subtle uppercase">
        {revealed ? "Your theme" : "Drawing a theme…"}
      </p>

      {revealed ? (
        <motion.h2
          id="theme-title"
          className="font-display text-4xl font-bold text-accent-strong"
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
        >
          {theme.title}
        </motion.h2>
      ) : (
        <h2
          id="theme-title"
          aria-hidden="true"
          className="font-display text-4xl font-bold text-ink-subtle"
        >
          {decoys[(flick ?? 0) % decoys.length]}
        </h2>
      )}

      {revealed && (
        <>
          <motion.p
            className="font-mono text-2xl tabular-nums"
            initial={{ y: 8, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.2, delay: 0.1 }}
          >
            {theme.bpm} BPM
          </motion.p>
          {theme.constraints.length > 0 && (
            <ul aria-label="Constraints" className="flex flex-wrap justify-center gap-2">
              {theme.constraints.map((c, i) => (
                <motion.li
                  key={i}
                  className="rounded-full bg-surface-700 px-3 py-1 text-sm"
                  initial={{ y: 8, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ duration: 0.2, delay: 0.15 + i * 0.05 }}
                >
                  {describeConstraint(c)}
                </motion.li>
              ))}
            </ul>
          )}
        </>
      )}

      {revealed && (
        <Countdown endsAt={buildStartsAt} now={now} label="Build starts in" urgentBelowMs={0} />
      )}
    </section>
  );
}
