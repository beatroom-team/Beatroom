import { useCallback, useState } from "react";

/** localStorage key for the Keys section's open state, remembered per device (#124). */
export const KEYS_OPEN_KEY = "beatroom:keys-open";

/** Open unless this device closed it before. Storage errors (private mode) mean open. */
export function readKeysOpen(storage: Pick<Storage, "getItem"> | undefined): boolean {
  try {
    return storage?.getItem(KEYS_OPEN_KEY) !== "false";
  } catch {
    return true;
  }
}

export function writeKeysOpen(storage: Pick<Storage, "setItem"> | undefined, open: boolean): void {
  try {
    storage?.setItem(KEYS_OPEN_KEY, String(open));
  } catch {
    // Not remembered; the section still opens and closes for this visit.
  }
}

const browserStorage = (): Storage | undefined =>
  typeof window === "undefined" ? undefined : window.localStorage;

/** The Keys section's open state, shared by every screen on this device. */
export function useKeysOpen(): [boolean, (open: boolean) => void] {
  const [open, setOpenState] = useState(() => readKeysOpen(browserStorage()));
  const setOpen = useCallback((next: boolean) => {
    setOpenState(next);
    writeKeysOpen(browserStorage(), next);
  }, []);
  return [open, setOpen];
}
