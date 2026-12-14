import { createServer, type Server as HttpServer } from "node:http";
import type { ClientToServerEvents, ServerToClientEvents } from "@beatroom/shared";
import type { Express } from "express";
import { Server as SocketIOServer, type Socket } from "socket.io";
import { createApp } from "./app.js";
import {
  MongooseRoomRepository,
  PersistenceService,
  type RoomRepository,
} from "./db/PersistenceService.js";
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
  persistence: PersistenceService;
};

export type ServerOptions = {
  clientOrigin: string;
  rooms?: RoomManager;
  roomRepo?: RoomRepository;
  hooks?: HandlerDeps["hooks"];
  now?: () => number;
  log?: Logger;
};

/**
 * Creates the Express app, HTTP server, typed Socket.io gateway, RoomManager and PersistenceService
 * with shared CORS (guide §4.3, §5.1). Contains no game logic.
 */
export function createBeatroomServer(options: ServerOptions): BeatroomServerBundle {
  const log = options.log ?? logger;
  const rooms = options.rooms ?? new RoomManager({ now: options.now });
  const repo = options.roomRepo ?? new MongooseRoomRepository();
  const persistence = new PersistenceService(repo, rooms, { log });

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
    hooks: {
      onUserJoined: (room, user, socket) => {
        persistence.cancelIdleEviction(room._id);
        options.hooks?.onUserJoined?.(room, user, socket);
      },
      onUserLeft: (room, user) => {
        options.hooks?.onUserLeft?.(room, user);
        persistence.handleUserLeft(room);
      },
      onRoomDirty: (room) => {
        persistence.markDirty(room);
        options.hooks?.onRoomDirty?.(room);
      },
    },
    now: options.now,
    log,
  });

  return { app, httpServer, io, rooms, persistence };
}
