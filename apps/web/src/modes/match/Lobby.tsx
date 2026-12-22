import { useEffect, useRef } from "react";
import { watchingLabel } from "../../components/presence";
import { MODE_INFO } from "../../components/room/ModePicker";
import { Avatar } from "../../components/ui/Avatar";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { cx } from "../../components/ui/cx";
import {
  SIDES,
  SIDE_COLOR,
  canTakeSide,
  lobbySides,
  lobbyStatus,
  seatsPerSide,
  sideName,
  type LobbyUser,
  type MatchMode,
  type Side,
} from "./lobbyRules";
import { SideTag } from "./sideIdentity";

export interface LobbyProps {
  mode: MatchMode;
  users: readonly LobbyUser[];
  meId: string;
  /** choose-side intent (plan §10.3); the server answers with the updated users. */
  onChooseSide: (side: Side) => void;
  /** set-ready intent (plan §10.3). */
  onSetReady: (ready: boolean) => void;
}

function Seat({ user, isMe }: { user: LobbyUser | undefined; isMe: boolean }) {
  if (!user) {
    return (
      <li className="flex h-14 items-center rounded-control border border-dashed border-surface-600 px-3 text-sm text-ink-subtle">
        Open seat
      </li>
    );
  }
  return (
    <li className="flex h-14 items-center gap-3 rounded-control bg-surface-800 px-3">
      <Avatar nickname={user.nickname} color={user.color} avatar={user.avatar} size="sm" />
      <span className="flex-1 truncate font-medium">
        {user.nickname}
        {isMe && <span className="text-ink-subtle"> (you)</span>}
      </span>
      {user.ready ? <Badge tone="success">Ready</Badge> : <Badge>Not ready</Badge>}
    </li>
  );
}

/**
 * Match lobby (#42, plan §2.2 phase 1): players pick a side and get ready; spectators
 * see the same lobby without controls (guide §6.4).
 */
export function Lobby({ mode, users, meId, onChooseSide, onSetReady }: LobbyProps) {
  const sides = lobbySides(users);
  const me = users.find((u) => u.id === meId);
  const isPlayer = me?.role === "player";
  const seats = seatsPerSide(mode);
  const status = lobbyStatus(users, mode);

  // Taking a side removes the button that did it: go on to Ready, the next step (#61).
  const readyRef = useRef<HTMLDivElement>(null);
  const mySide = me?.side;
  useEffect(() => {
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (mySide && lost) readyRef.current?.querySelector("button")?.focus();
  }, [mySide]);

  return (
    <section aria-labelledby="lobby-title" className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <header className="text-center">
        <h2 id="lobby-title" className="font-display text-2xl font-semibold">
          {MODE_INFO[mode].name} lobby
        </h2>
        <p role="status" className="mt-1 text-ink-muted">
          {status}
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        {SIDES.map((side) => {
          const seated = sides[side];
          const mine = me?.side === side;
          return (
            <section
              key={side}
              aria-label={sideName(mode, side)}
              style={{ borderTopColor: SIDE_COLOR[side] }}
              className={cx(
                "flex flex-col gap-3 rounded-panel border-t-4 bg-surface-900 p-4 shadow-panel",
                mine && "ring-2 ring-accent",
              )}
            >
              <h3 className="font-display text-lg font-semibold">
                <SideTag mode={mode} side={side} />
              </h3>
              <ul className="flex flex-col gap-2">
                {Array.from({ length: seats }, (_, i) => (
                  <Seat key={seated[i]?.id ?? i} user={seated[i]} isMe={seated[i]?.id === meId} />
                ))}
              </ul>
              {isPlayer && !mine && (
                <Button
                  variant="secondary"
                  disabled={!canTakeSide(users, mode, side, meId)}
                  onClick={() => onChooseSide(side)}
                >
                  Join {sideName(mode, side, true)}
                </Button>
              )}
            </section>
          );
        })}
      </div>

      {sides.unseated.length > 0 && (
        <p className="text-center text-sm text-ink-subtle">
          Picking a side:{" "}
          {sides.unseated
            .map((u) => (u.id === meId ? `${u.nickname} (you)` : u.nickname))
            .join(", ")}
        </p>
      )}

      {isPlayer ? (
        <div ref={readyRef} className="flex justify-center">
          <Button
            size="lg"
            variant={me.ready ? "secondary" : "primary"}
            aria-pressed={Boolean(me.ready)}
            disabled={!me.side}
            onClick={() => onSetReady(!me.ready)}
          >
            Ready{me.ready && <span aria-hidden="true"> ✓</span>}
          </Button>
        </div>
      ) : (
        <p className="text-center text-ink-muted">
          You’re watching. You’ll hear both beats at the reveal and vote for your favorite.
        </p>
      )}

      <p className="text-center text-sm text-ink-subtle">
        {watchingLabel(sides.spectators.length)}
      </p>
    </section>
  );
}
