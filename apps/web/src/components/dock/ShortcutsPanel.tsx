/** The studio's keyboard shortcuts, as the grid, piano roll and transport handle them. */
export const SHORTCUTS: readonly (readonly [keys: string, action: string])[] = [
  ["Space", "Play or stop (outside the grid)"],
  ["Arrow keys", "Move between steps"],
  ["Space / Enter", "Turn the focused step on or off"],
  ["Home / End", "First or last step of the row"],
  ["Ctrl / ⌘ + Home / End", "First or last step of the grid"],
  ["Arrow keys in the dock", "Move between tools"],
];

/** The Shortcuts tool: a plain two-column list. */
export function ShortcutsPanel() {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
      {SHORTCUTS.map(([keys, action]) => (
        <div key={keys} className="contents">
          <dt>
            <kbd className="rounded-[3px] bg-surface-800 px-1.5 py-0.5 font-mono text-xs text-ink shadow-panel">
              {keys}
            </kbd>
          </dt>
          <dd className="text-ink-muted">{action}</dd>
        </div>
      ))}
    </dl>
  );
}
