import { PLAYER_COLORS } from "@beatroom/shared";

/**
 * Design tokens needed from TypeScript (e.g. inline styles for a user's color).
 * Values from docs/visual-direction.md; keep in sync with the @theme block in src/index.css.
 * The player colors live in shared, so the server can give a new account a default (#174).
 */
export { PLAYER_COLORS };

export type PlayerColor = (typeof PLAYER_COLORS)[number];

/** Accessible names for PLAYER_COLORS, in the same order. */
export const COLOR_NAMES = ["Pink", "Cyan", "Orange", "Violet"] as const;

/** Upper bound for UI animations in seconds (guide §6.4: under ~300 ms). */
export const MOTION_MAX_S = 0.3;
