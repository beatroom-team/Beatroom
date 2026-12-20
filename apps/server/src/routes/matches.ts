import { ERROR_CODES } from "@beatroom/shared";
import { Router } from "express";
import type { MatchArchive } from "../db/MatchArchive.js";
import type { History } from "../profiles/History.js";

/**
 * REST endpoints for finished matches (plan §10.1, guide §5.8). `/recent` takes no params
 * or body, so there is nothing to validate.
 */
export function createMatchesRouter(archive: MatchArchive, history?: History): Router {
  const router = Router();

  router.get("/recent", async (_req, res, next) => {
    try {
      res.status(200).json(await archive.recent());
    } catch (err) {
      next(err);
    }
  });

  // One finished match, read-only (plan §2.8). Grids are fine to show: the match is over.
  router.get("/:id", async (req, res, next) => {
    if (!history || !/^[\w-]{1,64}$/.test(req.params.id)) {
      res.status(404).json({ code: ERROR_CODES.NOT_FOUND, message: "No such match" });
      return;
    }
    try {
      const match = await history.match(req.params.id);
      if (!match) {
        res.status(404).json({ code: ERROR_CODES.NOT_FOUND, message: "No such match" });
        return;
      }
      res.status(200).json({ match });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
