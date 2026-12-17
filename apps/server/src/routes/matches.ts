import { Router } from "express";
import type { MatchArchive } from "../db/MatchArchive.js";

/**
 * REST endpoints for finished matches (plan §10.1, guide §5.8). `/recent` takes no params
 * or body, so there is nothing to validate.
 */
export function createMatchesRouter(archive: MatchArchive): Router {
  const router = Router();

  router.get("/recent", async (_req, res, next) => {
    try {
      res.status(200).json(await archive.recent());
    } catch (err) {
      next(err);
    }
  });

  return router;
}
