import {
  LEADERBOARD_MIN_PLAYED,
  RATED_MODES,
  type LeaderboardEntry,
  type LeaderboardResponse,
  type RatedMode,
} from "@beatroom/shared";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { AccountButton } from "../components/auth";
import { MODE_INFO } from "../components/room/ModePicker";
import { Avatar } from "../components/ui/Avatar";
import { Button } from "../components/ui/Button";
import { cx } from "../components/ui/cx";
import { Tabs } from "../components/ui/Tabs";
import { getConfig } from "../config";
import { createHttpLeaderboardApi, type LeaderboardApi } from "../net/leaderboardApi";
import { useAuth } from "../store/AuthContext";
import { usePageTitle } from "./usePageTitle";

type Load =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: LeaderboardResponse };

export interface LeaderboardProps {
  /** Injected in tests; the app uses the server. */
  api?: LeaderboardApi;
}

function Row({ entry, mine }: { entry: LeaderboardEntry; mine: boolean }) {
  return (
    <tr
      aria-current={mine ? "true" : undefined}
      className={cx("border-t border-surface-700", mine && "bg-accent/10")}
    >
      <td className="py-3 pr-3 pl-4 font-mono text-ink-muted tabular-nums">{entry.rank}</td>
      <td className="py-3 pr-3">
        <span className="flex items-center gap-3">
          <Avatar
            nickname={entry.displayName}
            color={entry.color}
            avatar={entry.avatar}
            size="sm"
          />
          <span className="font-medium">
            {entry.displayName}
            {mine && <span className="ml-2 text-xs text-ink-muted">(you)</span>}
          </span>
        </span>
      </td>
      <td className="py-3 pr-3 text-right font-mono tabular-nums">{entry.rating}</td>
      <td className="py-3 pr-4 text-right font-mono whitespace-nowrap text-ink-muted tabular-nums">
        {entry.wins}–{entry.losses}
      </td>
    </tr>
  );
}

function MyStanding({ data }: { data: LeaderboardResponse }) {
  const status = useAuth((s) => s.status);
  const { me } = data;
  if (status !== "signed-in" || me === null) {
    return (
      <p className="text-sm text-ink-muted">
        Sign in and play {MODE_INFO[data.mode].name} against other signed-in players to get a
        rating.
      </p>
    );
  }
  if ("provisional" in me) {
    return (
      <p className="text-sm text-ink-muted">
        You’ve played {me.played} of {LEADERBOARD_MIN_PLAYED} rated matches. Finish{" "}
        {LEADERBOARD_MIN_PLAYED - me.played} more to show up here.
      </p>
    );
  }
  return null;
}

/**
 * Rated Face-Off and Tag Team players, best first (plan §7, #175). Ratings come from the
 * server; nothing is computed here.
 */
export function Leaderboard({ api: injected }: LeaderboardProps) {
  usePageTitle("Leaderboard");
  const [api] = useState(() => injected ?? createHttpLeaderboardApi(getConfig().serverUrl));
  const account = useAuth((s) => s.account);
  const [mode, setMode] = useState<RatedMode>("duel");
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  // Reload on a mode change, a retry, or signing in or out (the caller's standing changes).
  useEffect(() => {
    let current = true;
    setLoad({ status: "loading" });
    api.get(mode).then(
      (data) => {
        if (current) setLoad({ status: "ready", data });
      },
      (error: unknown) => {
        if (current) {
          const message = error instanceof Error ? error.message : "Couldn't load the leaderboard.";
          setLoad({ status: "error", message });
        }
      },
    );
    return () => {
      current = false;
    };
  }, [api, mode, attempt, account?.id]);

  const myRank =
    load.status === "ready" && load.data.me && "rank" in load.data.me ? load.data.me : null;
  const listed =
    load.status === "ready" && load.data.entries.some((e) => e.username === account?.username);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 p-6">
      <header className="flex items-center gap-4">
        <Link
          to="/"
          className="py-1 text-sm text-ink-muted underline-offset-4 hover:text-ink hover:underline"
        >
          ← Beatroom
        </Link>
        <AccountButton className="ml-auto" />
      </header>

      <h1 className="font-display text-3xl font-bold">Leaderboard</h1>

      <Tabs
        label="Mode"
        tabs={RATED_MODES.map((m) => ({ id: m, label: MODE_INFO[m].name }))}
        value={mode}
        onChange={setMode}
        panelId="leaderboard-panel"
        className="self-start"
      />

      <div
        id="leaderboard-panel"
        role="tabpanel"
        aria-label={MODE_INFO[mode].name}
        className="flex flex-col gap-6"
      >
        {load.status === "loading" && (
          <p role="status" className="text-ink-muted">
            Loading the leaderboard…
          </p>
        )}

        {load.status === "error" && (
          <div className="flex flex-col items-start gap-3">
            <p role="alert" className="text-ink-muted">
              {load.message}
            </p>
            <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </Button>
          </div>
        )}

        {load.status === "ready" && (
          <>
            <MyStanding data={load.data} />
            {load.data.entries.length === 0 ? (
              <p className="rounded-panel bg-surface-900 p-6 text-ink-muted">
                No one is ranked in {MODE_INFO[mode].name} yet. Players show up after{" "}
                {LEADERBOARD_MIN_PLAYED} rated matches.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-panel bg-surface-900">
                <table className="w-full text-sm">
                  <caption className="sr-only">{MODE_INFO[mode].name} ratings, best first</caption>
                  <thead>
                    <tr className="text-left text-xs text-ink-muted">
                      <th scope="col" className="py-3 pr-3 pl-4 font-medium">
                        Rank
                      </th>
                      <th scope="col" className="py-3 pr-3 font-medium">
                        Player
                      </th>
                      <th scope="col" className="py-3 pr-3 text-right font-medium">
                        Rating
                      </th>
                      <th scope="col" className="py-3 pr-4 text-right font-medium">
                        W–L
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {load.data.entries.map((entry) => (
                      <Row
                        key={entry.username}
                        entry={entry}
                        mine={entry.username === account?.username}
                      />
                    ))}
                    {myRank && !listed && (
                      <>
                        <tr aria-hidden className="border-t border-surface-700">
                          <td colSpan={4} className="py-1 text-center text-ink-subtle">
                            ⋯
                          </td>
                        </tr>
                        <Row entry={myRank.entry} mine />
                      </>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
