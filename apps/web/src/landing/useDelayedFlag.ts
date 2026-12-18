import { useEffect, useState } from "react";

/** How long creating a room may take before the landing page explains the wait (#169). */
export const SLOW_CREATE_MS = 2_000;

/**
 * True once `active` has stayed true for `delayMs`; false again as soon as it turns false.
 * The landing page uses it to tell a slow room creation (a waking server, #168) from a
 * quick one (#169).
 */
export function useDelayedFlag(active: boolean, delayMs: number): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!active) {
      setLate(false);
      return;
    }
    const timer = setTimeout(() => setLate(true), delayMs);
    return () => clearTimeout(timer);
  }, [active, delayMs]);
  return active && late;
}
