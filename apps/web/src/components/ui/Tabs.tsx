import type { KeyboardEvent } from "react";
import { cx } from "./cx";

export interface TabsProps<T extends string> {
  /** Names the tab list for screen readers. */
  label: string;
  tabs: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  /** Id of the element the tabs switch; give it `role="tabpanel"` and a name. */
  panelId: string;
  /** Tabs share the full width. */
  stretch?: boolean;
  className?: string;
}

/**
 * A tab list with the standard keyboard pattern (#61): one Tab stop, arrow keys move and
 * select with wrap-around, Home and End jump to the ends.
 */
export function Tabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
  panelId,
  stretch = false,
  className,
}: TabsProps<T>) {
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const current = tabs.findIndex((t) => t.id === value);
    const last = tabs.length - 1;
    let next: number;
    if (event.key === "ArrowRight") next = current === last ? 0 : current + 1;
    else if (event.key === "ArrowLeft") next = current <= 0 ? last : current - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    else return;
    const tab = tabs[next];
    if (!tab) return;
    event.preventDefault();
    onChange(tab.id);
    event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cx("flex gap-1 rounded-control bg-surface-800 p-1", className)}
    >
      {tabs.map((tab) => {
        const selected = tab.id === value;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={cx(
              "rounded-control py-2 text-sm font-medium transition-colors duration-150",
              stretch ? "flex-1 px-3" : "px-4",
              selected ? "bg-surface-700 text-ink" : "text-ink-muted hover:text-ink",
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
