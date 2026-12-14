import { Router } from "express";

export const healthRouter: Router = Router();

// Health check for Render and uptime monitors (plan §10.1).
healthRouter.get("/", (_req, res) => {
  res.status(200).json({
    status: "ok",
    service: "beatroom-server",
    timestamp: new Date().toISOString(),
  });
});
