import { Router } from "express";

/**
 * Health check for Render and uptime monitors (plan §10.1). Always 200, also without the
 * database: the server keeps running without it, so the host must not restart it.
 */
export function createHealthRouter(isDbConnected: () => boolean): Router {
  const router = Router();

  router.get("/", (_req, res) => {
    res.status(200).json({
      status: "ok",
      service: "beatroom-server",
      db: isDbConnected() ? "connected" : "disconnected",
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}
