import { CredentialsSchema, ERROR_CODES } from "@beatroom/shared";
import { Router, type Request, type Response } from "express";
import type { AuthService } from "../auth/AuthService.js";
import { bearerToken } from "../auth/sessionToken.js";
import { SlidingWindowRateLimiter } from "../handlers/rateLimit.js";

const MINUTE = 60_000;

/** Sign-in, sign-up and account deletion limits (plan §2.7). */
export type AuthRateLimits = {
  loginPerIp: SlidingWindowRateLimiter;
  loginPerUsername: SlidingWindowRateLimiter;
  signupPerIp: SlidingWindowRateLimiter;
  /** Keyed by account id, so a stolen token can't be used to guess the password. */
  deletePerAccount: SlidingWindowRateLimiter;
};

export function createAuthRateLimits(now: () => number = Date.now): AuthRateLimits {
  return {
    loginPerIp: new SlidingWindowRateLimiter(10, 15 * MINUTE, now),
    loginPerUsername: new SlidingWindowRateLimiter(5, 15 * MINUTE, now),
    signupPerIp: new SlidingWindowRateLimiter(5, 60 * MINUTE, now),
    deletePerAccount: new SlidingWindowRateLimiter(5, 15 * MINUTE, now),
  };
}

export function tooMany(res: Response): void {
  res
    .status(429)
    .json({ code: ERROR_CODES.RATE_LIMITED, message: "Too many attempts. Try again later." });
}

function invalid(res: Response): void {
  res.status(400).json({
    code: ERROR_CODES.INVALID_PAYLOAD,
    message: "Username or password does not meet the rules",
  });
}

const clientIp = (req: Request) => req.ip ?? "unknown";

/**
 * Account endpoints (plan §10.1). Answers never contain the password hash; unknown users and
 * wrong passwords get the same 401.
 */
export function createAuthRouter(
  auth: AuthService,
  limits: AuthRateLimits = createAuthRateLimits(),
): Router {
  const router = Router();

  router.post("/signup", async (req, res, next) => {
    if (!limits.signupPerIp.allow(clientIp(req))) return tooMany(res);
    const parsed = CredentialsSchema.safeParse(req.body);
    if (!parsed.success) return invalid(res);
    try {
      const result = await auth.signup(parsed.data);
      if (!result.ok) {
        res.status(409).json({ code: result.code, message: "That username is taken" });
        return;
      }
      res.status(201).json({ token: result.token, account: result.account });
    } catch (err) {
      next(err);
    }
  });

  router.post("/login", async (req, res, next) => {
    const parsed = CredentialsSchema.safeParse(req.body);
    // Count the attempt before checking the password, valid or not.
    const ipOk = limits.loginPerIp.allow(clientIp(req));
    const userOk = !parsed.success || limits.loginPerUsername.allow(parsed.data.username);
    if (!ipOk || !userOk) return tooMany(res);
    if (!parsed.success) {
      res
        .status(401)
        .json({ code: ERROR_CODES.INVALID_CREDENTIALS, message: "Wrong username or password" });
      return;
    }
    try {
      const result = await auth.login(parsed.data);
      if (!result.ok) {
        res.status(401).json({ code: result.code, message: "Wrong username or password" });
        return;
      }
      res.status(200).json({ token: result.token, account: result.account });
    } catch (err) {
      next(err);
    }
  });

  router.post("/logout", async (req, res, next) => {
    const token = bearerToken(req.headers.authorization);
    try {
      if (token) await auth.logout(token);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  router.get("/me", async (req, res, next) => {
    const token = bearerToken(req.headers.authorization);
    try {
      const account = token ? await auth.resolve(token) : null;
      if (!account) {
        res.status(401).json({ code: ERROR_CODES.UNAUTHORIZED, message: "Not signed in" });
        return;
      }
      res.status(200).json({ account });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
