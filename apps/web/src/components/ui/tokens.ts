/**
 * Design tokens needed from TypeScript (e.g. inline styles for a user's color).
 * Values from docs/visual-direction.md; keep in sync with the @theme block in src/index.css.
 */
export const PLAYER_COLORS = ["#e0805f", "#7fb7a4", "#e9b872", "#a99bd1"] as const;

export type PlayerColor = (typeof PLAYER_COLORS)[number];

/** Upper bound for UI animations in seconds (guide §6.4: under ~300 ms). */
export const MOTION_MAX_S = 0.3;
