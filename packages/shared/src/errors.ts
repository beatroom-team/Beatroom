/**
 * Server error codes emitted via the `error` socket event and REST responses (guide §3, §4).
 */
export const ERROR_CODES = {
  INVALID_PAYLOAD: "INVALID_PAYLOAD",
  NOT_IN_ROOM: "NOT_IN_ROOM",
  WRONG_PHASE: "WRONG_PHASE",
  NOT_OWNER: "NOT_OWNER",
  TRACK_FROZEN: "TRACK_FROZEN",
  ROOM_FULL: "ROOM_FULL",
  ALREADY_VOTED: "ALREADY_VOTED",
  INTERNAL: "INTERNAL",
  ROOM_NOT_FOUND: "ROOM_NOT_FOUND",
  NOT_ALLOWED: "NOT_ALLOWED",
  SIDE_FULL: "SIDE_FULL",
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];
