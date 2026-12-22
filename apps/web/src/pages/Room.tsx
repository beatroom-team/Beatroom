import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import { JoinScreen } from "../components/room/JoinScreen";
import { useAuth } from "../store/AuthContext";
import { MODE_INFO } from "../components/room/ModePicker";
import { joinErrorMessage, type JoinIdentity } from "../components/room/join";
import { getAudioEngine } from "../audio";
import { SyncDebug } from "../components/debug/SyncDebug";
import { AudioResumeBanner, RotatePrompt, StudioGate } from "../components/studio";
import { Button } from "../components/ui/Button";
import { JamView } from "../modes/jam/JamView";
import { ChaosView } from "../modes/chaos/ChaosView";
import { MatchView } from "../modes/match/MatchView";
import { useRoomsApi } from "../net/RoomsApiContext";
import { isRoomCode } from "../net/roomCode";
import type { RoomInfo } from "../net/roomsApi";
import { getSocketClient, leaveRoom } from "../net/socket";
import { useRoomStore } from "../store/roomStore";
import { selectConnection, selectJoinError, selectMeId } from "../store/selectors";
import { usePageTitle } from "./usePageTitle";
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
 * A room (plan §6.1, §6.2): look it up, pick nickname/color/role, join over the socket,
 * Enter studio once room-state has filled the store, then the mode view.
 */
export function Room() {
  const params = useParams();
  // Codes are lowercase; accept links typed in caps.
  const code = (params.code ?? "").toLowerCase();
  const api = useRoomsApi();
  const [load, setLoad] = useState<RoomLoad>({ status: "loading" });
  const [me, setMe] = useState<JoinIdentity | null>(null);
  const account = useAuth((s) => s.account);
  const meId = useRoomStore(selectMeId);
  const joinedCode = useRoomStore((s) => s.code);
  const joinError = useRoomStore(selectJoinError);
  const connection = useRoomStore(selectConnection);
  useRollbackToast();
  usePageTitle(
    load.status === "ready"
      ? `${MODE_INFO[load.room.mode].name} room ${load.room.code}`
      : load.status === "missing"
        ? "Room not found"
        : "Room",
  );

  // Leave (disconnect) when the page goes away or the room changes.
  useEffect(() => () => leaveRoom(), [code]);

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
    const join = (identity: JoinIdentity) => {
      const { nickname, color, role } = identity;
      getSocketClient().joinRoom({ roomCode: room.code, nickname, color, role });
      setMe(identity);
    };
    return <JoinScreen room={room} onJoin={join} account={account} />;
  }
  if (joinError) {
    return (
      <Notice title="Couldn’t join the room">
        <p role="alert" className="text-ink-muted">
          {joinErrorMessage(joinError)}
        </p>
        <Button variant="secondary" onClick={() => setMe(null)}>
          Try again
        </Button>
      </Notice>
    );
  }
  // Wait for room-state: the server's id for me (selfId) and the room it sent.
  if (meId === null || joinedCode !== room.code) {
    return (
      <main className="flex min-h-dvh items-center justify-center">
        <p role="status" className="text-ink-muted">
          Joining room…
        </p>
      </main>
    );
  }

  const self = { ...me, id: meId };
  const modeName = MODE_INFO[room.mode].name;
  const audio = getAudioEngine();
  return (
    <>
      <StudioGate roomCode={room.code} mode={modeName} unlock={audio.unlock} load={audio.load}>
        {room.mode === "jam" ? (
          <JamView
            roomCode={room.code}
            me={self}
            connection={connection}
            readOnly={me.role === "spectator"}
          />
        ) : room.mode === "duel" || room.mode === "team" ? (
          <MatchView roomCode={room.code} mode={room.mode} me={self} />
        ) : (
          <ChaosView roomCode={room.code} me={self} />
        )}
        {/* Only players tap pads; spectators watch and vote upright (#61). */}
        {me.role === "player" && <RotatePrompt />}
      </StudioGate>
      <AudioResumeBanner signal={audio} />
      <SyncDebug />
    </>
  );
}
