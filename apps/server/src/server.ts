import { createServer, type Server as HttpServer } from "node:http";
import type { ClientToServerEvents, ServerToClientEvents } from "@beatroom/shared";
import type { Express } from "express";
import { Server as SocketIOServer, type Socket } from "socket.io";
import { createApp } from "./app.js";
import { registerSocketHandlers, type HandlerDeps } from "./handlers/register.js";
import { logger, type Logger } from "./logger.js";
import { RoomManager } from "./rooms/RoomManager.js";

export type BeatroomIO = SocketIOServer<ClientToServerEvents, ServerToClientEvents>;
export type BeatroomSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

export type BeatroomServerBundle = {
  app: Express;
  httpServer: HttpServer;
  io: BeatroomIO;
  rooms: RoomManager;
};

export type ServerOptions = {
  clientOrigin: string;
  rooms?: RoomManager;
  hooks?: HandlerDeps["hooks"];
  now?: () => number;
  log?: Logger;
};

/**
 * Creates the Express app, HTTP server and typed Socket.io gateway with shared CORS
 * (guide §4.3, §5.1). Contains no game logic.
 */
export function createBeatroomServer(options: ServerOptions): BeatroomServerBundle {
  const rooms = options.rooms ?? new RoomManager();
  const app = createApp({ clientOrigin: options.clientOrigin, rooms });
  const httpServer = createServer(app);
  const io: BeatroomIO = new SocketIOServer<ClientToServerEvents, ServerToClientEvents>(
    httpServer,
    {
      cors: {
        origin: options.clientOrigin,
        credentials: true,
      },
    },
  );

  registerSocketHandlers({
    io,
    rooms,
    hooks: options.hooks,
    now: options.now,
    log: options.log ?? logger,
  });

  return { app, httpServer, io, rooms };
}
