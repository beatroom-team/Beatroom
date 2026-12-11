import { useEffect, useState } from "react";
import { createLocalCursorChannel, type CursorChannel } from "./cursorChannel";

/**
 * A cursor channel for one room or side (`room:{code}` or `room:{code}:side:A`), closed
 * when the name changes or the view unmounts. Null name or no support → null.
 * TODO(#24): return the socket-backed channel instead of the local stand-in.
 */
export function useCursorChannel(name: string | null): CursorChannel | null {
  const [channel, setChannel] = useState<CursorChannel | null>(null);
  useEffect(() => {
    if (!name) return;
    const next = createLocalCursorChannel(name);
    setChannel(next);
    return () => {
      next?.close();
      setChannel(null);
    };
  }, [name]);
  return channel;
}
