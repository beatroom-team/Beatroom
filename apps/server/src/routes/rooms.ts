import { CreateRoomSchema, ERROR_CODES, RoomCodeParamSchema } from "@beatroom/shared";
import { Router } from "express";
import type { RoomManager } from "../rooms/RoomManager.js";

/**
 * REST endpoints for creating and inspecting rooms (plan §10.1, guide §5.8).
 */
export function createRoomsRouter(rooms: RoomManager): Router {
  const router = Router();

  router.post("/", (req, res) => {
    const parsed = CreateRoomSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        code: ERROR_CODES.INVALID_PAYLOAD,
        message: "Invalid room mode",
      });
      return;
    }

    const room = rooms.createRoom(parsed.data.mode);
    res.status(201).json({ code: room._id });
  });

  router.get("/:code", async (req, res, next) => {
    const parsed = RoomCodeParamSchema.safeParse(req.params);
    if (!parsed.success) {
      res.status(400).json({
        code: ERROR_CODES.INVALID_PAYLOAD,
        message: "Invalid room code format",
      });
      return;
    }

    try {
      const room = await rooms.getOrLoad(parsed.data.code);
      if (!room) {
        res.status(404).json({
          code: ERROR_CODES.ROOM_NOT_FOUND,
          message: `Room ${parsed.data.code} not found`,
        });
        return;
      }

      const counts = rooms.getCounts(room);
      res.status(200).json({
        exists: true,
        mode: room.mode,
        players: counts.players,
        spectators: counts.spectators,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
