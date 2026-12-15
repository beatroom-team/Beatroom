import { pitchName, type CursorArea } from "@beatroom/shared";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { CursorChannel, CursorMessage } from "./cursorChannel";
import {
  CURSOR_SEND_MS,
  glide,
  createThrottle,
  normalizePoint,
  type CursorPoint,
} from "./cursorMath";

/** A cursor with no news for this long fades out (the person left the grid or the room). */
export const CURSOR_STALE_MS = 4000;

export interface LiveCursorsProps {
  /** Null when there is nothing to connect to: the grid renders without cursors. */
  channel: CursorChannel | null;
  me: { id: string; nickname: string; color: string };
  /** Spectators watch cursors but don't send their own. */
  readOnly?: boolean;
  now?: () => number;
  /** Which box this is: cursors from another area of the same channel are not shown here. */
  area?: CursorArea;
  /** Over the keys: the pitch row under the pointer, sent so others see "Emir · E4". */
  pitchAt?: (target: EventTarget | null) => number | undefined;
  children: ReactNode;
}

interface Remote extends CursorMessage {
  at: number;
}

/**
 * Live cursors (#34) over whatever grid it wraps. Pointer moves go out throttled as
 * fractions of the box; other people's cursors glide toward their latest position in a
 * frame loop that writes styles directly, so React doesn't re-render 60 times a second.
 */
export function LiveCursors({
  channel,
  me,
  readOnly = false,
  now = Date.now,
  area = "grid",
  pitchAt,
  children,
}: LiveCursorsProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [remotes, setRemotes] = useState<Record<string, Remote>>({});
  const targets = useRef<Record<string, CursorPoint>>({});
  const shown = useRef<Record<string, CursorPoint>>({});
  const els = useRef<Record<string, HTMLDivElement | null>>({});

  // Incoming cursor-moved.
  useEffect(() => {
    if (!channel) return;
    return channel.subscribe((m) => {
      if (m.userId === me.id) return;
      // One channel carries every area; a cursor shows only over the box it is in.
      if ((m.area ?? "grid") !== area) {
        setRemotes((prev) => {
          if (!(m.userId in prev)) return prev;
          const { [m.userId]: _gone, ...rest } = prev;
          return rest;
        });
        return;
      }
      targets.current[m.userId] = { x: m.x, y: m.y };
      setRemotes((prev) => ({ ...prev, [m.userId]: { ...m, at: now() } }));
    });
  }, [channel, me.id, now, area]);

  // Drop cursors that went quiet.
  useEffect(() => {
    const timer = setInterval(() => {
      setRemotes((prev) => {
        const fresh = Object.entries(prev).filter(([, r]) => now() - r.at < CURSOR_STALE_MS);
        if (fresh.length === Object.keys(prev).length) return prev;
        return Object.fromEntries(fresh);
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [now]);

  // Outgoing cursor-move, throttled.
  useEffect(() => {
    const box = boxRef.current;
    if (!channel || readOnly || !box) return;
    const throttle = createThrottle<CursorPoint & { pitch?: number }>(
      (p) =>
        channel.send({
          userId: me.id,
          nickname: me.nickname,
          color: me.color,
          ...(area === "grid" ? {} : { area }),
          ...p,
        }),
      CURSOR_SEND_MS,
      now,
    );
    const onMove = (e: PointerEvent) => {
      const point = normalizePoint(e.clientX, e.clientY, box.getBoundingClientRect());
      const pitch = pitchAt?.(e.target);
      throttle.push(pitch === undefined ? point : { ...point, pitch });
    };
    box.addEventListener("pointermove", onMove);
    return () => {
      box.removeEventListener("pointermove", onMove);
      throttle.cancel();
    };
  }, [channel, readOnly, me.id, me.nickname, me.color, now, area, pitchAt]);

  // Glide shown positions toward targets.
  const active = Object.keys(remotes).length > 0;
  useEffect(() => {
    if (!active) return;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(time) {
      const dt = time - last;
      last = time;
      for (const [id, target] of Object.entries(targets.current)) {
        const next = glide(shown.current[id] ?? target, target, dt, reduceMotion);
        shown.current[id] = next;
        const el = els.current[id];
        if (el) {
          el.style.left = `${next.x * 100}%`;
          el.style.top = `${next.y * 100}%`;
        }
      }
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);

  return (
    <div ref={boxRef} className="relative">
      {children}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {Object.values(remotes).map((r) => {
          const start = shown.current[r.userId] ?? targets.current[r.userId] ?? r;
          return (
            <div
              key={r.userId}
              ref={(el) => {
                els.current[r.userId] = el;
              }}
              data-testid={`cursor-${r.userId}`}
              className="absolute flex items-start"
              style={{ left: `${start.x * 100}%`, top: `${start.y * 100}%` }}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" className="drop-shadow">
                <path d="M1 1l5 14 2-6 6-2z" fill={r.color} stroke="white" strokeWidth="1" />
              </svg>
              <span
                className="mt-3 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap text-surface-950"
                style={{ background: r.color }}
              >
                {r.pitch === undefined ? r.nickname : `${r.nickname} · ${pitchName(r.pitch)}`}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
