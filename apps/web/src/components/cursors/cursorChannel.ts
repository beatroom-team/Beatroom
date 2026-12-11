/**
 * Where cursor positions come from and go to. The socket client (#24) will implement
 * this with cursor-move / cursor-moved on the room or side channel (plan §4.1, §10.2).
 * Until then, a BroadcastChannel stand-in links tabs of the same browser, so two tabs in
 * one room really do see each other's cursors. TODO(#24): socket-backed channel.
 */
import type { CursorPoint } from "./cursorMath";

/** cursor-moved, plus who it is so a stand-in peer can be labelled without room state. */
export interface CursorMessage extends CursorPoint {
  userId: string;
  nickname: string;
  color: string;
}

export interface CursorChannel {
  send: (message: CursorMessage) => void;
  subscribe: (listener: (message: CursorMessage) => void) => () => void;
  close: () => void;
}

function isCursorMessage(data: unknown): data is CursorMessage {
  if (typeof data !== "object" || data === null) return false;
  const m = data as Record<string, unknown>;
  return (
    typeof m.userId === "string" &&
    typeof m.nickname === "string" &&
    typeof m.color === "string" &&
    typeof m.x === "number" &&
    typeof m.y === "number"
  );
}

type BroadcastChannelLike = Pick<
  BroadcastChannel,
  "postMessage" | "addEventListener" | "removeEventListener" | "close"
>;

/** A channel shared by every tab on this device with the same `name`; null if unsupported. */
export function createLocalCursorChannel(
  name: string,
  open: ((name: string) => BroadcastChannelLike) | null = typeof BroadcastChannel === "undefined"
    ? null
    : (n) => new BroadcastChannel(n),
): CursorChannel | null {
  if (!open) return null;
  const channel = open(`beatroom-cursors:${name}`);
  return {
    send: (message) => channel.postMessage(message),
    subscribe(listener) {
      const onMessage = (event: Event) => {
        const { data } = event as MessageEvent<unknown>;
        // Other tabs are untrusted input too: ignore anything malformed.
        if (isCursorMessage(data)) listener(data);
      };
      channel.addEventListener("message", onMessage);
      return () => channel.removeEventListener("message", onMessage);
    },
    close: () => channel.close(),
  };
}
