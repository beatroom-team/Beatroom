import { AnimatePresence, motion } from "framer-motion";
import { getAudioEngine, type AudioStateSignal } from "../../audio";
import { Button } from "../ui/Button";
import { MOTION_MAX_S } from "../ui/tokens";
import { useAudioState } from "./useAudioState";

export interface AudioResumeBannerProps {
  /** The engine's audio state; the app's engine by default. */
  signal?: AudioStateSignal;
}

/**
 * "Audio paused. Tap to resume." while the browser (iOS Safari, mostly) won't resume the
 * AudioContext without a gesture (#32). The button resumes inside the click, before any
 * await; the engine then re-aligns playback with the room. Mounted once in the room page.
 */
export function AudioResumeBanner({ signal = getAudioEngine() }: AudioResumeBannerProps) {
  const state = useAudioState(signal);

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-2 z-40 flex justify-center px-2"
    >
      <AnimatePresence>
        {state === "needs-gesture" && (
          <motion.div
            key="needs-gesture"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: MOTION_MAX_S * 0.8 }}
            className="pointer-events-auto flex items-center gap-3 rounded-panel bg-surface-900 py-1.5 pr-1.5 pl-4 text-sm shadow-panel"
          >
            <p className="font-medium text-ink">Audio paused.</p>
            <Button size="sm" onClick={() => signal.resume()}>
              Tap to resume
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
