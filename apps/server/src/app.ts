import cors from "cors";
import express from "express";
import type { ErrorRequestHandler, Express } from "express";
import { MatchArchive, MongooseMatchRepository } from "./db/MatchArchive.js";
import { RoomManager } from "./rooms/RoomManager.js";
import { healthRouter } from "./routes/health.js";
import { createMatchesRouter } from "./routes/matches.js";
import { createRoomsRouter } from "./routes/rooms.js";

export type AppOptions = {
  clientOrigin?: string;
  rooms?: RoomManager;
  matchArchive?: MatchArchive;
};

/**
 * Builds and configures the Express application (CORS, JSON parsing, REST routes, errors).
 * Kept separate from index.ts so tests can exercise HTTP routes cleanly.
 */
export function createApp(options: AppOptions = {}): Express {
  const app = express();
  const rooms = options.rooms ?? new RoomManager();
  const matchArchive = options.matchArchive ?? new MatchArchive(new MongooseMatchRepository());

  app.disable("x-powered-by");

  if (options.clientOrigin) {
    app.use(cors({ origin: options.clientOrigin, credentials: true }));
  }

  app.use(express.json());

  // REST routes (plan §10.1)
  app.use("/api/health", healthRouter);
  app.use("/api/rooms", createRoomsRouter(rooms));
  app.use("/api/matches", createMatchesRouter(matchArchive));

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
