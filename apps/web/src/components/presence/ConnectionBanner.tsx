import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef } from "react";
import { useToast } from "../ui/Toast";
import { MOTION_MAX_S } from "../ui/tokens";
import type { ConnectionStatus } from "./presence";

export interface ConnectionBannerProps {
  status: ConnectionStatus;
}

/**
 * "Reconnecting…" banner while the socket is down (#26), and a "Back online" toast when
 * it returns. The initial connect is covered by the Enter studio gate, so `connecting`
 * shows nothing here.
 */
export function ConnectionBanner({ status }: ConnectionBannerProps) {
  const toast = useToast();
  const previous = useRef(status);

  useEffect(() => {
    if (previous.current === "reconnecting" && status === "connected") {
      toast.show("Back online", "success");
    }
    previous.current = status;
  }, [status, toast]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none sticky top-0 z-40 flex justify-center"
    >
      <AnimatePresence>
        {status === "reconnecting" && (
          <motion.p
            key="reconnecting"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: MOTION_MAX_S * 0.8 }}
            className="mt-2 flex items-center gap-2 rounded-full bg-warning px-4 py-1.5 text-sm font-medium text-surface-950 shadow-panel"
          >
            <span
              aria-hidden
              className="size-3 rounded-full border-2 border-surface-950 border-t-transparent motion-safe:animate-spin"
            />
            Connection lost. Reconnecting…
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
