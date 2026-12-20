import { ERROR_CODES, LeaderboardQuerySchema } from "@beatroom/shared";
import { Router } from "express";
import type { AuthService } from "../auth/AuthService.js";
import { bearerToken } from "../auth/sessionToken.js";
import type { Leaderboard } from "../leaderboard/Leaderboard.js";

/**
 * `GET /api/leaderboard?mode=duel|team&limit=50` (plan §10.1). Public; a Bearer token only adds
 * the caller's own standing. An unknown or expired token is treated as a guest, never a 401.
 */
export function createLeaderboardRouter(leaderboard: Leaderboard, auth: AuthService): Router {
  const router = Router();

  router.get("/", async (req, res, next) => {
    const parsed = LeaderboardQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        code: ERROR_CODES.INVALID_PAYLOAD,
        message: "mode must be duel or team, and limit 1–100",
      });
      return;
    }
    try {
      const token = bearerToken(req.headers.authorization);
      const account = token ? await auth.resolve(token) : null;
      const { mode, limit } = parsed.data;
      res.status(200).json(await leaderboard.get(mode, limit, account?.id));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
