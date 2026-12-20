import type {
  ChaosEventType,
  MixTrackId,
  Phase,
  Room,
  Side,
  Theme,
  TransportState,
  User,
} from "@beatroom/shared";

/** Server-side user entry keyed by socketId inside a LiveRoom (plan §9.3). */
export type LiveUser = User & {
  socketId: string;
  /** Set when this seat is a signed-in account (plan §2.7); then it equals `id`. Server only. */
  accountId?: string;
};

/** In-memory match state (never persisted to MongoDB, plan §9.3). */
export type LiveMatchState = {
  phase: Phase;
  phaseId: number;
  phaseEndsAt: number | null;
  theme: Theme | null;
  votes: { A: number; B: number };
  votedBy: Set<string>;
  /** Players temporarily disconnected during Build (30 s grace, #53). */
  disconnectedPlayers: Map<string, { user: User; side: Side; graceTimer: NodeJS.Timeout }>;
  phaseTimer: NodeJS.Timeout | null;
  revealTimer: NodeJS.Timeout | null;
};

/** In-memory chaos state (never persisted to MongoDB, plan §9.3). */
export type LiveChaosState = {
  ownership: Record<string, MixTrackId[]>;
  frozen: Partial<Record<MixTrackId, number>>;
  /** Tracks a Mute Roulette holds muted, and their mute state before it. Never sent to clients. */
  muted: Partial<Record<MixTrackId, { until: number; restoreTo: boolean }>>;
  roundEndsAt: number;
  lastEventType: ChaosEventType | null;
  eventTimer: NodeJS.Timeout | null;
  roundTimer: NodeJS.Timeout | null;
  effectTimers: Set<NodeJS.Timeout>;
};

/** Authoritative live room state held in server memory (plan §9.3). */
export type LiveRoom = Room & {
  users: Map<string, LiveUser>;
  transport: TransportState;
  match?: LiveMatchState;
  chaos?: LiveChaosState;
  dirty: boolean;
  lastActivity: number;
};

export type SocketMembership = {
  roomCode: string;
  userId: string;
};

export type RoomCounts = {
  players: number;
  spectators: number;
};
