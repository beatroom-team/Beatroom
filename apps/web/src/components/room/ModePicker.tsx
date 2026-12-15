import { MAX_PLAYERS, ROOM_MODES, type RoomMode } from "../../net/roomsApi";
import { cx } from "../ui/cx";

export const MODE_INFO: Record<RoomMode, { name: string; blurb: string }> = {
  jam: { name: "Open Floor", blurb: "One shared grid, no timer." },
  duel: { name: "Face-Off", blurb: "1v1 on a theme. Spectators vote." },
  team: { name: "Tag Team", blurb: "2v2, teammates share a grid." },
  chaos: { name: "Wild Card", blurb: "Four players, random chaos events." },
};

export interface ModePickerProps {
  value: RoomMode;
  onChange: (mode: RoomMode) => void;
}

/** Mode cards built on native radios, so arrow keys and screen readers work for free. */
export function ModePicker({ value, onChange }: ModePickerProps) {
  return (
    <fieldset className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <legend className="mb-2 text-sm font-medium text-ink-muted">Mode</legend>
      {ROOM_MODES.map((mode) => {
        const checked = mode === value;
        return (
          <label
            key={mode}
            className={cx(
              "flex cursor-pointer flex-col gap-1 rounded-control border p-3 transition-colors duration-150",
              "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent-strong",
              checked
                ? "border-accent bg-accent/10"
                : "border-surface-600 bg-surface-800 hover:border-ink-subtle",
            )}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-medium">
                <input
                  type="radio"
                  name="mode"
                  value={mode}
                  checked={checked}
                  onChange={() => onChange(mode)}
                  className="sr-only"
                />
                {MODE_INFO[mode].name}
              </span>
              <span className="text-xs text-ink-subtle">{MAX_PLAYERS[mode]} players</span>
            </span>
            <span className="text-xs text-ink-muted">{MODE_INFO[mode].blurb}</span>
          </label>
        );
      })}
    </fieldset>
  );
}
