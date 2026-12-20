import type { AccountRef, MatchHistoryItem, RecordItem } from "@beatroom/shared";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { formatPoints } from "../../modes/match/scoreDisplay";
import { MODE_INFO } from "../room/ModePicker";
import { Button } from "../ui/Button";
import { cx } from "../ui/cx";

type Page<T> = { items: T[]; page: number; hasMore: boolean };

type ListState<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; items: T[]; page: number; hasMore: boolean; more: "idle" | "loading" };

/**
 * Loads page 0, then "Load more" appends the next page (plan §2.8: 20 a page). A null page
 * means the player is gone; it shows as an empty list.
 */
function usePagedList<T>(load: (page: number) => Promise<Page<T> | null>, key: string) {
  const [state, setState] = useState<ListState<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  // The caller rebuilds `load` every render; `key` says when the list itself changes.
  const latest = useRef(load);
  latest.current = load;

  useEffect(() => {
    let current = true;
    setState({ status: "loading" });
    latest.current(0).then(
      (res) => {
        if (current)
          setState({
            status: "ready",
            items: res?.items ?? [],
            page: 0,
            hasMore: res?.hasMore ?? false,
            more: "idle",
          });
      },
      (error: unknown) => {
        if (current) setState({ status: "error", message: errorText(error) });
      },
    );
    return () => {
      current = false;
    };
  }, [key, attempt]);

  async function loadMore() {
    if (state.status !== "ready" || !state.hasMore || state.more === "loading") return;
    const next = state.page + 1;
    setState({ ...state, more: "loading" });
    try {
      const res = await latest.current(next);
      setState({
        status: "ready",
        items: [...state.items, ...(res?.items ?? [])],
        page: next,
        hasMore: res?.hasMore ?? false,
        more: "idle",
      });
    } catch {
      setState({ ...state, more: "idle" });
    }
  }

  return { state, retry: () => setAttempt((n) => n + 1), loadMore };
}

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Couldn't load this list.";

const when = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

export function People({ accounts, players }: { accounts: AccountRef[]; players: string[] }) {
  if (accounts.length === 0) return <>{players.join(", ") || "Nobody"}</>;
  const guests = players.length - accounts.length;
  return (
    <>
      {accounts.map((a, i) => (
        <span key={a.username}>
          {i > 0 && ", "}
          <Link to={`/u/${a.username}`} className="underline-offset-4 hover:underline">
            {a.displayName}
          </Link>
        </span>
      ))}
      {guests > 0 && ` +${guests} guest${guests === 1 ? "" : "s"}`}
    </>
  );
}

function ListShell<T>({
  label,
  empty,
  list,
  render,
}: {
  label: string;
  empty: string;
  list: ReturnType<typeof usePagedList<T>>;
  render: (item: T) => ReactNode;
}) {
  const { state } = list;
  if (state.status === "loading") {
    return (
      <p role="status" className="text-ink-muted">
        Loading {label.toLowerCase()}…
      </p>
    );
  }
  if (state.status === "error") {
    return (
      <div className="flex flex-col items-start gap-3">
        <p role="alert" className="text-ink-muted">
          {state.message}
        </p>
        <Button variant="secondary" onClick={list.retry}>
          Try again
        </Button>
      </div>
    );
  }
  if (state.items.length === 0) {
    return <p className="rounded-panel bg-surface-900 p-6 text-ink-muted">{empty}</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      <ul aria-label={label} className="flex flex-col gap-2">
        {state.items.map(render)}
      </ul>
      {state.hasMore && (
        <Button
          variant="secondary"
          className="self-start"
          disabled={state.more === "loading"}
          onClick={() => void list.loadMore()}
        >
          {state.more === "loading" ? "Loading…" : "Load more"}
        </Button>
      )}
    </div>
  );
}

/** A player's Face-Off and Tag Team matches, newest first (plan §2.8). */
export function MatchHistoryList({
  username,
  load,
}: {
  username: string;
  load: (page: number) => Promise<Page<MatchHistoryItem> | null>;
}) {
  const list = usePagedList(load, username);
  return (
    <ListShell
      label="Matches"
      empty="No Face-Off or Tag Team matches yet."
      list={list}
      render={(m) => {
        const other = m.side === "A" ? "B" : "A";
        const change = m.ratingChange;
        return (
          <li key={m.id}>
            <Link
              to={`/matches/${m.id}`}
              aria-label={`${m.won ? "Won" : "Lost"} ${MODE_INFO[m.mode].name}, ${m.themeTitle}, ${when(m.playedAt)}`}
              className="grid grid-cols-[auto_1fr_auto] items-center gap-x-4 gap-y-1 rounded-panel bg-surface-900 p-4 transition-colors duration-150 hover:bg-surface-800"
            >
              <span
                className={cx(
                  "row-span-2 rounded-control px-2 py-1 text-xs font-semibold",
                  m.won ? "bg-success/15 text-success" : "bg-surface-700 text-ink-muted",
                )}
              >
                {m.won ? "Won" : "Lost"}
              </span>
              <span className="min-w-0 truncate font-medium">{m.themeTitle}</span>
              <span className="text-right font-mono tabular-nums">
                {formatPoints(m.finals[m.side])}–{formatPoints(m.finals[other])}
              </span>
              <span className="min-w-0 truncate text-xs text-ink-muted">
                {MODE_INFO[m.mode].name} · {when(m.playedAt)} · vs{" "}
                {m.sides[other].players.join(", ") || "nobody"}
              </span>
              <span
                className={cx(
                  "text-right font-mono text-xs tabular-nums",
                  change === null
                    ? "text-ink-subtle"
                    : change >= 0
                      ? "text-success"
                      : "text-ink-muted",
                )}
              >
                {change === null ? "Unrated" : `${change >= 0 ? "+" : ""}${change}`}
              </span>
            </Link>
          </li>
        );
      }}
    />
  );
}

/** The Open Floor and Wild Card records a player helped finish (plan §2.8). */
export function RecordsList({
  username,
  load,
}: {
  username: string;
  load: (page: number) => Promise<Page<RecordItem> | null>;
}) {
  const list = usePagedList(load, username);
  return (
    <ListShell
      label="Records"
      empty="No finished records yet. Finish a beat in Open Floor or Wild Card to keep it here."
      list={list}
      render={(r) => (
        <li key={r.code}>
          <Link
            to={`/room/${r.code}`}
            className="flex items-center justify-between gap-4 rounded-panel bg-surface-900 p-4 transition-colors duration-150 hover:bg-surface-800"
          >
            <span className="min-w-0 truncate font-medium">{r.name}</span>
            <span className="shrink-0 text-xs text-ink-muted">
              {MODE_INFO[r.mode].name} · {when(r.finishedAt)}
            </span>
          </Link>
        </li>
      )}
    />
  );
}
