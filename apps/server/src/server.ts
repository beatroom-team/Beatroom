import { createServer, type Server as HttpServer } from "node:http";
import type { ClientToServerEvents, ServerToClientEvents } from "@beatroom/shared";
import type { Express } from "express";
import { Server as SocketIOServer, type Socket } from "socket.io";
import { createApp } from "./app.js";

export type BeatroomIO = SocketIOServer<ClientToServerEvents, ServerToClientEvents>;
export type BeatroomSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

export type BeatroomServerBundle = {
  app: Express;
  httpServer: HttpServer;
  io: BeatroomIO;
};

export type ServerOptions = {
  clientOrigin: string;
};

/**
 * Creates the Express app, HTTP server and typed Socket.io gateway with shared CORS
 * (guide §4.3, §5.1). Contains no game logic.
 */
export function createBeatroomServer(options: ServerOptions): BeatroomServerBundle {
  const app = createApp({ clientOrigin: options.clientOrigin });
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

  return { app, httpServer, io };
}
