import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useReducer, useRef, type ReactNode } from "react";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { MOTION_MAX_S } from "../ui/tokens";
import { errorMessage, gateReducer, initialGateState, type GateState } from "./gateState";

export interface StudioAudio {
  /**
   * Unlocks the AudioContext (`Tone.start()`). Called synchronously inside the click
   * handler, because Safari/iOS only unlock audio during a user gesture.
   */
  unlock: () => Promise<void>;
  /** Preloads every sample, reporting progress from 0 to 1. */
  load: (onProgress: (fraction: number) => void) => Promise<void>;
}

/** Runs the gate: unlock on the gesture, then load. Ignores results after unmount. */
export function useStudioGate({ unlock, load }: StudioAudio): [GateState, () => void] {
  const [state, dispatch] = useReducer(gateReducer, initialGateState);
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const enter = useCallback(() => {
    if (busy.current) return;
    busy.current = true;
    const ifMounted = (fn: () => void) => {
      if (mounted.current) fn();
    };
    dispatch({ type: "enter" });

    let unlocking: Promise<void>;
    try {
      unlocking = unlock(); // must run inside the click, before any await
    } catch (error) {
      unlocking = Promise.reject(error instanceof Error ? error : new Error(errorMessage(error)));
    }

    unlocking
      .then(() => {
        ifMounted(() => dispatch({ type: "unlocked" }));
        return load((fraction) => ifMounted(() => dispatch({ type: "progress", fraction })));
      })
      .then(() => ifMounted(() => dispatch({ type: "loaded" })))
      .catch((error: unknown) => {
        ifMounted(() => dispatch({ type: "failed", message: errorMessage(error) }));
      })
      .finally(() => {
        busy.current = false;
      });
  }, [unlock, load]);

  return [state, enter];
}

export interface StudioGateProps extends StudioAudio {
  roomCode: string;
  /** Mode label, e.g. "Jam". */
  mode: string;
  /** The studio, shown once audio is unlocked and samples are loaded. */
  children: ReactNode;
}

const focusOnMount = (element: HTMLElement | null) => element?.focus({ preventScroll: true });

/** "Enter studio" gate and loading screen in front of every mode (#17, plan §6.1). */
export function StudioGate({ roomCode, mode, unlock, load, children }: StudioGateProps) {
  const [state, enter] = useStudioGate({ unlock, load });

  if (state.status === "ready") {
    // The button that had focus is gone: start keyboard and screen reader users here (#61).
    return (
      <div
        ref={focusOnMount}
        tabIndex={-1}
        role="group"
        aria-label={`${mode} studio`}
        className="outline-none"
      >
        {children}
      </div>
    );
  }

  const starting = state.status === "unlocking" || state.status === "loading";
  const percent = state.status === "loading" ? Math.round(state.progress * 100) : 0;

  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <motion.section
        aria-labelledby="gate-title"
        className="flex w-full max-w-sm flex-col items-center gap-6 rounded-panel bg-surface-900 p-8 text-center shadow-panel"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: MOTION_MAX_S }}
      >
        <div className="flex flex-col items-center gap-2">
          <Badge tone="accent">{mode}</Badge>
          <h1 id="gate-title" className="font-display text-2xl font-bold">
            Room <span className="font-mono">{roomCode}</span>
          </h1>
          <p className="text-sm text-ink-muted">
            Sound starts when you enter. Headphones recommended.
          </p>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {starting ? (
            <motion.div
              key="loading"
              className="flex w-full flex-col gap-2"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: MOTION_MAX_S * 0.5 }}
            >
              <div
                role="progressbar"
                aria-label="Loading sounds"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                className="h-2 w-full overflow-hidden rounded-full bg-surface-700"
              >
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-200"
                  style={{ width: `${percent}%` }}
                />
              </div>
              <p className="text-xs text-ink-subtle">
                {state.status === "unlocking" ? "Starting audio…" : `Loading sounds… ${percent}%`}
              </p>
            </motion.div>
          ) : (
            <motion.div
              key="enter"
              className="flex w-full flex-col items-center gap-3"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: MOTION_MAX_S * 0.5 }}
            >
              {state.status === "error" && (
                <p role="alert" className="text-sm text-danger">
                  {state.message}
                </p>
              )}
              {/* The join form (or the loading bar) had focus and is gone (#61). */}
              <Button size="lg" className="w-full" onClick={enter} autoFocus>
                {state.status === "error" ? "Try again" : "Enter studio"}
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.section>
    </main>
  );
}
