import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { describeEvent, type ChaosEvent, type ChaosEventType } from "./chaosRules";

/** One look per event type, so the room learns them at a glance. Placeholder colors until #8. */
const LOOK: Record<ChaosEventType, { symbol: string; className: string; motion: object }> = {
  tempoShift: {
    symbol: "♩",
    className: "border-warning/60 bg-warning/15 text-warning",
    motion: { initial: { scaleX: 0.6, opacity: 0 }, animate: { scaleX: 1, opacity: 1 } },
  },
  trackSwap: {
    symbol: "⇄",
    className: "border-accent/60 bg-accent/15 text-accent-strong",
    motion: { initial: { x: -40, opacity: 0 }, animate: { x: 0, opacity: 1 } },
  },
  freeze: {
    symbol: "❄",
    className: "border-player-2/60 bg-player-2/15 text-player-2",
    motion: { initial: { y: -24, opacity: 0 }, animate: { y: 0, opacity: 1 } },
  },
  mirror: {
    symbol: "⇋",
    className: "border-success/60 bg-success/15 text-success",
    motion: { initial: { rotateY: 90, opacity: 0 }, animate: { rotateY: 0, opacity: 1 } },
  },
  muteRoulette: {
    symbol: "◎",
    className: "border-danger/60 bg-danger/15 text-danger",
    motion: { initial: { rotate: -8, opacity: 0 }, animate: { rotate: 0, opacity: 1 } },
  },
};

/** How long a banner stays up for events without a duration. */
export const BANNER_MS = 4000;

export interface EventBannerProps {
  event: (ChaosEvent & { seq: number }) | null;
  now: () => number;
}

/** The chaos-event announcement (#59): a banner and an entrance animation per type. */
export function EventBanner({ event, now }: EventBannerProps) {
  const [hiddenSeq, setHiddenSeq] = useState(0);
  useEffect(() => {
    if (!event) return;
    const ms = Math.max(BANNER_MS, (event.endsAt ?? 0) - now());
    const timer = setTimeout(() => setHiddenSeq(event.seq), ms);
    return () => clearTimeout(timer);
  }, [event, now]);

  const visible = event && event.seq !== hiddenSeq ? event : null;
  const look = visible ? LOOK[visible.type] : null;
  const copy = visible ? describeEvent(visible) : null;

  return (
    <div role="status" aria-label="Chaos event" aria-live="assertive" className="min-h-16">
      <AnimatePresence mode="wait">
        {visible && look && copy && (
          <motion.div
            key={visible.seq}
            {...look.motion}
            exit={{ opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 24 }}
            className={`flex items-center gap-3 rounded-panel border px-4 py-3 ${look.className}`}
          >
            <span aria-hidden="true" className="text-2xl leading-none">
              {look.symbol}
            </span>
            <p>
              <span className="font-display text-lg font-semibold">{copy.title}</span>
              <span className="ml-2 text-sm text-ink">{copy.detail}</span>
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
