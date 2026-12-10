/**
 * Design tokens needed from TypeScript (e.g. inline styles for a user's color).
 * PLACEHOLDER values until #8; keep in sync with the @theme block in src/index.css.
 */
export const PLAYER_COLORS = ["#ff5d73", "#22d3ee", "#a3e635", "#fbbf24"] as const;

export type PlayerColor = (typeof PLAYER_COLORS)[number];

/** Upper bound for UI animations in seconds (guide §6.4: under ~300 ms). */
export const MOTION_MAX_S = 0.3;
