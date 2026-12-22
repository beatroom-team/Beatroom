import { useEffect } from "react";

/** Names the browser tab, so tabs and screen readers can tell the pages apart (#61). */
export function usePageTitle(title?: string): void {
  useEffect(() => {
    document.title = title ? `${title} · Beatroom` : "Beatroom";
  }, [title]);
}
