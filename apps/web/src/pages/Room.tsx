import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { JoinScreen } from "../components/room/JoinScreen";
import { MODE_INFO } from "../components/room/ModePicker";
import type { JoinIdentity } from "../components/room/join";
import { StudioGate, stubAudio } from "../components/studio";
import { JamView } from "../modes/jam/JamView";
import { MatchView } from "../modes/match/MatchView";
import { useRoomsApi } from "../net/RoomsApiContext";
import { isRoomCode } from "../net/roomCode";
import type { RoomInfo } from "../net/roomsApi";
import { roomStore } from "../store/roomStore";
import { useRollbackToast } from "../store/useRollbackToast";

type RoomLoad =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error"; message: string }
  | { status: "ready"; room: RoomInfo };

function Notice({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="font-display text-2xl font-semibold">{title}</h1>
      {children}
      <Link className="text-ink-muted underline underline-offset-4 hover:text-ink" to="/">
        Back to Beatroom
      </Link>
    </main>
  );
}

/**
 * A room (plan §6.1): look it up, pick nickname/color/role, Enter studio, then the
 * mode view. Jam and the match lobby (Duel, Team Battle) have views; Chaos comes later.
 */
export function Room() {
  const params = useParams();
  // Codes are lowercase; accept links typed in caps.
  const code = (params.code ?? "").toLowerCase();
  const api = useRoomsApi();
  const [load, setLoad] = useState<RoomLoad>({ status: "loading" });
  const [me, setMe] = useState<JoinIdentity | null>(null);
  useRollbackToast();

  useEffect(() => {
    setMe(null);
    if (!isRoomCode(code)) {
      setLoad({ status: "missing" });
      return;
    }
    let current = true;
    setLoad({ status: "loading" });
    api.getRoom(code).then(
      (room) => {
        if (current) setLoad(room ? { status: "ready", room } : { status: "missing" });
      },
      (error: unknown) => {
        if (current) {
          const message = error instanceof Error ? error.message : "Couldn't load the room.";
          setLoad({ status: "error", message });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [api, code]);

  if (load.status === "loading") {
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <p role="status" className="text-ink-muted">
          Finding room…
        </p>
      </main>
    );
  }
  if (load.status === "missing") {
    return <Notice title="Room not found">That room doesn’t exist or has closed.</Notice>;
  }
  if (load.status === "error") {
    return (
      <Notice title="Couldn’t open the room">
        <p role="alert" className="text-ink-muted">
          {load.message}
        </p>
      </Notice>
    );
  }

  const { room } = load;
  if (!me) {
    // TODO(#24): join-room's room-state hydrates the store instead.
    const join = (identity: JoinIdentity) => {
      roomStore.getState().enterRoom({ code: room.code, mode: room.mode, users: [identity] });
      setMe(identity);
    };
    return <JoinScreen room={room} onJoin={join} />;
  }

  const modeName = MODE_INFO[room.mode].name;
  return (
    <StudioGate
      roomCode={room.code}
      mode={modeName}
      unlock={stubAudio.unlock}
      load={stubAudio.load}
    >
      {room.mode === "jam" ? (
        <JamView roomCode={room.code} me={me} readOnly={me.role === "spectator"} />
      ) : room.mode === "duel" || room.mode === "team" ? (
        <MatchView roomCode={room.code} mode={room.mode} me={me} />
      ) : (
        <Notice title={`${modeName} is coming soon`}>
          <p className="text-ink-muted">Jam, Duel and Team Battle rooms work so far.</p>
        </Notice>
      )}
    </StudioGate>
  );
}
