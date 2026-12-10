import { useParams } from "react-router";
import { StudioGate, stubAudio } from "../components/studio";
import { PLAYER_COLORS } from "../components/ui/tokens";
import { JamView } from "../modes/jam/JamView";

/** Local placeholder until nickname/color come from the join screen (#25) and join-room. */
const LOCAL_ME = { id: "me", nickname: "You", color: PLAYER_COLORS[0] };

/**
 * A room: Enter studio gate, then the mode view (plan §6.1). Every room is a local
 * Jam for now; the mode comes from room-state once the server exists (#23/#24).
 */
export function Room() {
  const { code = "" } = useParams();

  return (
    <StudioGate roomCode={code} mode="Jam" unlock={stubAudio.unlock} load={stubAudio.load}>
      <JamView roomCode={code} me={LOCAL_ME} />
    </StudioGate>
  );
}
