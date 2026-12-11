import { motion } from "framer-motion";
import { PadStrip } from "../components/ui/PadStrip";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { ModePicker } from "../components/room/ModePicker";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { useToast } from "../components/ui/Toast";
import { MOTION_MAX_S } from "../components/ui/tokens";
import { useRoomsApi } from "../net/RoomsApiContext";
import { parseRoomCode } from "../net/roomCode";
import type { RoomMode } from "../net/roomsApi";

const card = "flex flex-col gap-5 rounded-panel bg-surface-900 p-6 shadow-panel";

/** Landing (plan §6.1): create a room with a mode, or join one by code or link. */
export function Landing() {
  const api = useRoomsApi();
  const navigate = useNavigate();
  const toast = useToast();

  const [mode, setMode] = useState<RoomMode>("jam");
  const [creating, setCreating] = useState(false);
  const [joinInput, setJoinInput] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);

  async function create() {
    setCreating(true);
    try {
      const { code } = await api.createRoom(mode);
      void navigate(`/room/${code}`);
    } catch (error) {
      toast.show(error instanceof Error ? error.message : "Couldn't create the room.", "error");
      setCreating(false);
    }
  }

  function join(event: FormEvent) {
    event.preventDefault();
    const code = parseRoomCode(joinInput);
    if (!code) {
      setJoinError("Enter a 6-character room code or paste a room link.");
      return;
    }
    void navigate(`/room/${code}`);
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-4xl flex-col justify-center gap-10 p-6">
      <motion.header
        className="flex flex-col items-center gap-3 text-center"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: MOTION_MAX_S }}
      >
        <h1 className="font-display text-5xl font-bold tracking-tight">Beatroom</h1>
        <PadStrip />
        <p className="text-ink-muted">Make beats together, in sync, in the browser.</p>
      </motion.header>

      <div className="grid gap-6 md:grid-cols-[3fr_2fr]">
        <section aria-labelledby="create-title" className={card}>
          <h2 id="create-title" className="font-display text-xl font-semibold">
            Create a room
          </h2>
          <ModePicker value={mode} onChange={setMode} />
          <Button size="lg" disabled={creating} onClick={() => void create()}>
            {creating ? "Creating…" : "Create room"}
          </Button>
        </section>

        <section aria-labelledby="join-room-title" className={card}>
          <h2 id="join-room-title" className="font-display text-xl font-semibold">
            Join a room
          </h2>
          <form noValidate onSubmit={join} className="flex flex-col gap-4">
            <Input
              label="Room code or link"
              placeholder="k7x2mq"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={joinInput}
              onChange={(event) => {
                setJoinInput(event.target.value);
                setJoinError(null);
              }}
              error={joinError ?? undefined}
            />
            <Button type="submit" variant="secondary" size="lg">
              Join
            </Button>
          </form>
          <p className="text-xs text-ink-subtle">
            Got a QR code? Scan it with your camera to open the room.
          </p>
        </section>
      </div>
    </main>
  );
}
