import { useEffect, type RefObject } from "react";

/**
 * When a screen replaces another, the control that had focus is often gone and focus falls
 * back to the page, so keyboard and screen reader users start over at the top (#61). This
 * moves lost focus to `ref` (give it `tabIndex={-1}`) on mount and whenever `screen`
 * changes. Focus that is still somewhere useful is left alone.
 */
export function useKeepFocus(ref: RefObject<HTMLElement | null>, screen?: string): void {
  useEffect(() => {
    const active = document.activeElement;
    if (active === null || active === document.body) ref.current?.focus({ preventScroll: true });
  }, [ref, screen]);
}
