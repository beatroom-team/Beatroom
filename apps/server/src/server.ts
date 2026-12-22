import { createServer, type Server as HttpServer } from "node:http";
import type { ClientToServerEvents, ServerToClientEvents, Theme } from "@beatroom/shared";
import type { Express } from "express";
import { Server as SocketIOServer, type DefaultEventsMap, type Socket } from "socket.io";
import { createApp } from "./app.js";
import {
  AuthService,
  MongooseSessionRepository,
  MongooseUserRepository,
  type UserRepository,
} from "./auth/AuthService.js";
import { createSocketAuth, type BeatroomSocketData } from "./auth/socketAuth.js";
import { Leaderboard } from "./leaderboard/Leaderboard.js";
import { MongooseRatingStore, type RatingStore } from "./leaderboard/RatingStore.js";
import { ChaosEngine } from "./chaos/ChaosEngine.js";
import { MatchArchive, MongooseMatchRepository, type MatchRepository } from "./db/MatchArchive.js";
import {
  MongooseRoomRepository,
  PersistenceService,
  type RoomRepository,
} from "./db/PersistenceService.js";
import { registerSocketHandlers, type HandlerDeps } from "./handlers/register.js";
import { logger, type Logger } from "./logger.js";
import {
  handlePlayerDisconnectDuringMatch,
  tryRestoreDisconnectedPlayer,
} from "./match/disconnectGrace.js";
import { MatchManager } from "./match/MatchManager.js";
import { drawTheme, THEME_POOL } from "./match/themes.js";
import { RoomManager } from "./rooms/RoomManager.js";
import type { JudgeCommentGenerator } from "./scoring/judge.js";

export type BeatroomIO = SocketIOServer<
  ClientToServerEvents,
  ServerToClientEvents,
  DefaultEventsMap,
  BeatroomSocketData
>;
export type BeatroomSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  DefaultEventsMap,
  BeatroomSocketData
>;

export type BeatroomServerBundle = {
  app: Express;
  httpServer: HttpServer;
  io: BeatroomIO;
  rooms: RoomManager;
  persistence: PersistenceService;
  matchManager: MatchManager;
  matchArchive: MatchArchive;
  chaosEngine: ChaosEngine;
};

export type ServerOptions = {
  /** Exact origins allowed by CORS, for REST and Socket.io. */
  clientOrigins: readonly string[];
  rooms?: RoomManager;
  roomRepo?: RoomRepository;
  matchRepo?: MatchRepository;
  /** Accounts (plan §2.7). Omitted: MongoDB-backed users and sessions. */
  auth?: AuthService;
  /** Accounts for public profiles (plan §2.8). Omitted: the MongoDB users. */
  users?: UserRepository;
  /** Ratings (plan §7, #175). Omitted: on the MongoDB users. */
  ratings?: RatingStore;
  /** For `/api/health`. Omitted: the Mongoose connection state. */
  isDbConnected?: () => boolean;
  drawTheme?: () => Theme;
  hooks?: HandlerDeps["hooks"];
  rng?: () => number;
  now?: () => number;
  log?: Logger;
  /** Optional AI judge comment (plan §7). Omitted: template comments only. */
  generateJudgeComment?: JudgeCommentGenerator;
};

/**
 * Creates the Express app, HTTP server, typed Socket.io gateway, RoomManager,
 * MatchManager and PersistenceService with shared CORS (guide §4.3, §5.1).
 */
export function createBeatroomServer(options: ServerOptions): BeatroomServerBundle {
  const log = options.log ?? logger;
  const rng = options.rng ?? Math.random;
  const rooms = options.rooms ?? new RoomManager({ now: options.now });
  const ratings = options.ratings ?? new MongooseRatingStore();
  const matchArchive = new MatchArchive(options.matchRepo ?? new MongooseMatchRepository(), {
    log,
    now: options.now,
    ratings,
  });
  const users = options.users ?? new MongooseUserRepository();
  const auth = options.auth ?? new AuthService(users, new MongooseSessionRepository());
  const app = createApp({
    clientOrigins: options.clientOrigins,
    rooms,
    matchArchive,
    auth,
    users,
    ratings,
    leaderboard: new Leaderboard(ratings),
    isDbConnected: options.isDbConnected,
  });
  const httpServer = createServer(app);
  const io: BeatroomIO = new SocketIOServer<
    ClientToServerEvents,
    ServerToClientEvents,
    DefaultEventsMap,
    BeatroomSocketData
  >(httpServer, {
    cors: {
      origin: [...options.clientOrigins],
      credentials: true,
    },
  });
  // Plan §2.7: a signed-in handshake carries `auth: { token }`; anything else is a guest.
  io.use((socket, next) => void createSocketAuth(auth, log)(socket, next));

  const matchManager = new MatchManager(io, {
    now: options.now,
    log,
    generateJudgeComment: options.generateJudgeComment,
    hooks: {
      // Plan §6.9: a finished match is inserted once per Results phase.
      onMatchResults: (room, results) => {
        void matchArchive.record(room, results);
      },
    },
  });
  const repo = options.roomRepo ?? new MongooseRoomRepository();
  const chaosEngine = new ChaosEngine(io, {
    rng: options.rng,
    now: options.now,
    log,
    onRoomDirty: (room) => {
      persistence.markDirty(room);
    },
  });
  const persistence = new PersistenceService(repo, rooms, {
    log,
    onBeforeEvict: (room) => {
      matchManager.clearTimers(room);
      chaosEngine.stopRound(room);
    },
  });

  registerSocketHandlers({
    io,
    rooms,
    matchManager,
    drawTheme: options.drawTheme ?? (() => drawTheme(THEME_POOL, rng)),
    hooks: {
      onUserJoined: (room, user, socket) => {
        persistence.cancelIdleEviction(room._id);
        tryRestoreDisconnectedPlayer(room, user, socket, log);
        chaosEngine.handlePlayerJoined(room, user);
        options.hooks?.onUserJoined?.(room, user, socket);
      },
      onUserLeft: (room, user) => {
        handlePlayerDisconnectDuringMatch(io, matchManager, room, user, {
          now: options.now,
          log,
        });
        chaosEngine.handlePlayerLeft(room, user);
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

  return { app, httpServer, io, rooms, persistence, matchManager, matchArchive, chaosEngine };
}
