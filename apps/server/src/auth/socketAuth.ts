import { HandshakeAuthSchema, type Account } from "@beatroom/shared";
import type { ExtendedError, Socket } from "socket.io";
import type { Logger } from "../logger.js";
import type { AuthService } from "./AuthService.js";

/** Per-socket data on the server (plan §2.7): the signed-in account, if any. */
export type BeatroomSocketData = { account?: Account };

/**
 * Socket.io middleware: resolves `auth: { token }` from the handshake into
 * `socket.data.account`. A missing, unknown or expired token, or a database error,
 * connects as a guest; it never refuses the connection.
 */
export function createSocketAuth(auth: AuthService, log: Logger) {
  return async (
    socket: Pick<Socket, "handshake" | "data">,
    next: (err?: ExtendedError) => void,
  ): Promise<void> => {
    const parsed = HandshakeAuthSchema.safeParse(socket.handshake.auth);
    if (parsed.success) {
      try {
        const account = await auth.resolve(parsed.data.token);
        if (account) (socket.data as BeatroomSocketData).account = account;
      } catch (err) {
        log.warn("auth", "Could not resolve a socket session, joining as a guest", {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    next();
  };
}
