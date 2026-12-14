import express from "express";
import type { ErrorRequestHandler, Express } from "express";
import { healthRouter } from "./routes/health.js";

/**
 * Builds and configures the Express application (routes and middleware).
 * Kept separate from index.ts so tests can exercise HTTP routes without opening a fixed port.
 */
export function createApp(): Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(express.json());

  // REST routes (plan §10.1)
  app.use("/api/health", healthRouter);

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
