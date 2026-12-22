import cors from "cors";
import express from "express";
import type { ErrorRequestHandler, Express } from "express";
import mongoose from "mongoose";
import {
  AuthService,
  MongooseSessionRepository,
  MongooseUserRepository,
  type UserRepository,
} from "./auth/AuthService.js";
import { MatchArchive, MongooseMatchRepository } from "./db/MatchArchive.js";
import { Leaderboard } from "./leaderboard/Leaderboard.js";
import { MongooseRatingStore, type RatingStore } from "./leaderboard/RatingStore.js";
import { History, MongooseHistoryRepository, type HistoryRepository } from "./profiles/History.js";
import { Profiles } from "./profiles/Profiles.js";
import { RoomManager } from "./rooms/RoomManager.js";
import { createHealthRouter } from "./routes/health.js";
import { createAuthRateLimits, createAuthRouter, type AuthRateLimits } from "./routes/auth.js";
import { createLeaderboardRouter } from "./routes/leaderboard.js";
import { createMatchesRouter } from "./routes/matches.js";
import { createUsersRouter } from "./routes/users.js";
import { createRoomsRouter } from "./routes/rooms.js";

export type AppOptions = {
  /** Exact origins allowed by CORS. Omitted or empty: no CORS headers. */
  clientOrigins?: readonly string[];
  rooms?: RoomManager;
  matchArchive?: MatchArchive;
  auth?: AuthService;
  authLimits?: AuthRateLimits;
  leaderboard?: Leaderboard;
  /** For `/api/health`. Omitted: the Mongoose connection state. */
  isDbConnected?: () => boolean;
  /** Ratings for the profile's ranks (plan §2.8). */
  ratings?: RatingStore;
  /** Accounts for public profiles. Omitted: the MongoDB users. */
  users?: UserRepository;
  /** Match history and records reads (plan §2.8). Omitted: MongoDB. */
  history?: HistoryRepository;
};

/**
 * Builds and configures the Express application (CORS, JSON parsing, REST routes, errors).
 * Kept separate from index.ts so tests can exercise HTTP routes cleanly.
 */
export function createApp(options: AppOptions = {}): Express {
  const app = express();
  const rooms = options.rooms ?? new RoomManager();
  const matchArchive = options.matchArchive ?? new MatchArchive(new MongooseMatchRepository());
  const users = options.users ?? new MongooseUserRepository();
  const auth = options.auth ?? new AuthService(users, new MongooseSessionRepository());
  const ratings = options.ratings ?? new MongooseRatingStore();
  // One set of limits shared by the auth and users routers (plan §2.7).
  const authLimits = options.authLimits ?? createAuthRateLimits();

  const leaderboard = options.leaderboard ?? new Leaderboard(ratings);

  const isDbConnected =
    options.isDbConnected ??
    (() => mongoose.connection.readyState === mongoose.ConnectionStates.connected);

  app.disable("x-powered-by");
  // Render puts one proxy in front of the server: trust it so req.ip is the client's
  // address for the sign-in rate limits (plan §2.7), not the proxy's.
  app.set("trust proxy", 1);

  if (options.clientOrigins?.length) {
    app.use(cors({ origin: [...options.clientOrigins], credentials: true }));
  }

  app.use(express.json());

  // REST routes (plan §10.1)
  app.use("/api/health", createHealthRouter(isDbConnected));
  app.use("/api/rooms", createRoomsRouter(rooms));
  const history = new History(users, options.history ?? new MongooseHistoryRepository());
  app.use("/api/matches", createMatchesRouter(matchArchive, history));
  app.use("/api/auth", createAuthRouter(auth, authLimits));
  app.use("/api/leaderboard", createLeaderboardRouter(leaderboard, auth));
  app.use("/api/users", createUsersRouter(new Profiles(users, ratings), auth, history, authLimits));

  // Fallback for unknown endpoints
  app.use((_req, res) => {
    res.status(404).json({ code: "NOT_FOUND", message: "Route not found" });
  });

  // Centralized JSON error handler (Express 4-arg signature)
  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    const isSyntaxError =
      err instanceof SyntaxError && "status" in err && (err as { status?: unknown }).status === 400;

    if (isSyntaxError) {
      res.status(400).json({ code: "INVALID_JSON", message: "Malformed JSON request body" });
      return;
    }

    res.status(500).json({ code: "INTERNAL", message: "Internal server error" });
  };
  app.use(errorHandler);

  return app;
}
