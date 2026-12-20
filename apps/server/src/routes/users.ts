import {
  ERROR_CODES,
  HistoryQuerySchema,
  UpdateProfileSchema,
  UsernameSchema,
} from "@beatroom/shared";
import { Router, type Response } from "express";
import type { AuthService } from "../auth/AuthService.js";
import { bearerToken } from "../auth/sessionToken.js";
import type { History } from "../profiles/History.js";
import type { Profiles } from "../profiles/Profiles.js";

/**
 * Profiles (plan §2.8, §10.1): `GET /api/users/:username` is public; `PATCH /api/users/me`
 * edits the Bearer caller's own profile and nobody else's.
 */
export function createUsersRouter(profiles: Profiles, auth: AuthService, history: History): Router {
  const router = Router();
  const notFound = (res: Response) =>
    res.status(404).json({ code: ERROR_CODES.NOT_FOUND, message: "No player with that name" });

  // History and records (plan §2.8): 20 per page, newest first, public like the profile.
  for (const [path, list] of [
    ["matches", (u: string, p: number) => history.matches(u, p)],
    ["records", (u: string, p: number) => history.records(u, p)],
  ] as const) {
    router.get(`/:username/${path}`, async (req, res, next) => {
      const username = UsernameSchema.safeParse(req.params.username);
      if (!username.success) {
        notFound(res);
        return;
      }
      const query = HistoryQuerySchema.safeParse(req.query);
      if (!query.success) {
        res.status(400).json({ code: ERROR_CODES.INVALID_PAYLOAD, message: "Invalid page" });
        return;
      }
      try {
        const body = await list(username.data, query.data.page);
        if (!body) {
          notFound(res);
          return;
        }
        res.status(200).json(body);
      } catch (err) {
        next(err);
      }
    });
  }

  router.patch("/me", async (req, res, next) => {
    try {
      const token = bearerToken(req.headers.authorization);
      const caller = token ? await auth.resolve(token) : null;
      if (!caller) {
        res.status(401).json({ code: ERROR_CODES.UNAUTHORIZED, message: "Not signed in" });
        return;
      }
      const parsed = UpdateProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: ERROR_CODES.INVALID_PAYLOAD,
          message: parsed.error.issues[0]?.message ?? "Invalid profile",
        });
        return;
      }
      const account = await auth.updateProfile(caller.id, parsed.data);
      if (!account) {
        res.status(401).json({ code: ERROR_CODES.UNAUTHORIZED, message: "Not signed in" });
        return;
      }
      res.status(200).json({ account });
    } catch (err) {
      next(err);
    }
  });

  router.get("/:username", async (req, res, next) => {
    const parsed = UsernameSchema.safeParse(req.params.username);
    if (!parsed.success) {
      notFound(res);
      return;
    }
    try {
      const profile = await profiles.byUsername(parsed.data);
      if (!profile) {
        notFound(res);
        return;
      }
      res.status(200).json({ profile });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
