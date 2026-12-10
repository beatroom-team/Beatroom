/**
 * "Enter studio" gate (#17). Audio must be unlocked by a user gesture (plan §15), then
 * samples load before the studio shows.
 */
export type GateState =
  | { status: "idle" }
  | { status: "unlocking" }
  | { status: "loading"; progress: number }
  | { status: "ready" }
  | { status: "error"; message: string };

export type GateEvent =
  | { type: "enter" }
  | { type: "unlocked" }
  | { type: "progress"; fraction: number }
  | { type: "loaded" }
  | { type: "failed"; message: string };

export const initialGateState: GateState = { status: "idle" };

/** Pure gate transitions. Events that don't fit the current state are ignored. */
export function gateReducer(state: GateState, event: GateEvent): GateState {
  switch (event.type) {
    case "enter":
      return state.status === "idle" || state.status === "error" ? { status: "unlocking" } : state;
    case "unlocked":
      return state.status === "unlocking" ? { status: "loading", progress: 0 } : state;
    case "progress": {
      if (state.status !== "loading") return state;
      const fraction = Math.min(1, Math.max(0, event.fraction));
      // Progress never moves backwards.
      return fraction > state.progress ? { status: "loading", progress: fraction } : state;
    }
    case "loaded":
      return state.status === "loading" ? { status: "ready" } : state;
    case "failed":
      return state.status === "unlocking" || state.status === "loading"
        ? { status: "error", message: event.message }
        : state;
  }
}

/** A readable message from anything thrown by unlock/load. */
export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "Something went wrong while starting the audio.";
}
