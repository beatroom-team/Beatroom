import { useEffect, useRef } from "react";
import { useToast } from "../components/ui/Toast";
import { useRoomStore } from "./roomStore";

/** Shows a short toast whenever the server refuses an optimistic edit (guide §6.3, #28). */
export function useRollbackToast(): void {
  const rollback = useRoomStore((s) => s.rollback);
  const toast = useToast();
  const shown = useRef<number | null>(null);
  useEffect(() => {
    if (!rollback || rollback.id === shown.current) return;
    shown.current = rollback.id;
    toast.show(`Change undone: ${rollback.message}`, "error");
  }, [rollback, toast]);
}
