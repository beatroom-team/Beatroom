import { useCallback, useState } from "react";
import { useNavigate } from "react-router";
import { useToast } from "../components/ui/Toast";
import { SLOW_CREATE_MS, useDelayedFlag } from "../landing/useDelayedFlag";
import { useRoomsApi } from "./RoomsApiContext";
import type { RoomMode } from "./roomsApi";

/**
 * Creates a room and opens it: used by the landing page and by the outcome screen's
 * "New room" button (#139). While it runs, `creating` is true, and `slow` turns true after
 * 2 s, when the server is most likely waking up (#168, #169). A failure shows a toast and
 * resets both, so the user can try again.
 */
export function useCreateRoom() {
  const api = useRoomsApi();
  const navigate = useNavigate();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const slow = useDelayedFlag(creating, SLOW_CREATE_MS);

  const create = useCallback(
    async (mode: RoomMode) => {
      setCreating(true);
      try {
        const { code } = await api.createRoom(mode);
        // Stays "creating" until the room page replaces this screen.
        void navigate(`/room/${code}`);
      } catch (error) {
        toast.show(error instanceof Error ? error.message : "Couldn't create the room.", "error");
        setCreating(false);
      }
    },
    [api, navigate, toast],
  );

  return { create, creating, slow };
}
