import {
  DeleteAccountSchema,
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
import { createAuthRateLimits, tooMany, type AuthRateLimits } from "./auth.js";

/**
 * Profiles (plan §2.7, §2.8, §10.1): `GET /api/users/:username` is public; `PATCH
 * /api/users/me` edits and `DELETE /api/users/me` deletes the Bearer caller's own account
 * and nobody else's. The account always comes from the token, never from the body or URL.
 */
export function createUsersRouter(
  profiles: Profiles,
  auth: AuthService,
  history: History,
  limits: AuthRateLimits = createAuthRateLimits(),
): Router {
  const router = Router();
  const notFound = (res: Response) =>
    res.status(404).json({ code: ERROR_CODES.NOT_FOUND, message: "No player with that name" });
  const notSignedIn = (res: Response) =>
    res.status(401).json({ code: ERROR_CODES.UNAUTHORIZED, message: "Not signed in" });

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

  // Deleting an account (plan §2.7): asks for the password again; matches are kept.
  router.delete("/me", async (req, res, next) => {
    try {
      const token = bearerToken(req.headers.authorization);
      const caller = token ? await auth.resolve(token) : null;
      if (!caller) {
        notSignedIn(res);
        return;
      }
      const parsed = DeleteAccountSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: ERROR_CODES.INVALID_PAYLOAD, message: "Send your password" });
        return;
      }
      if (!limits.deletePerAccount.allow(caller.id)) {
        tooMany(res);
        return;
      }
      const result = await auth.deleteAccount(caller.id, parsed.data.password);
      if (!result.ok) {
        // 403, not 401: the session is still valid, only the password is wrong.
        if (result.code === ERROR_CODES.INVALID_CREDENTIALS) {
          res.status(403).json({ code: result.code, message: "Wrong password" });
        } else {
          notSignedIn(res);
        }
        return;
      }
      res.status(204).end();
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
