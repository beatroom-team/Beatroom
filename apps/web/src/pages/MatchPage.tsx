import { SIDES, type MatchDetail, type Side } from "@beatroom/shared";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { AccountButton } from "../components/auth";
import { Grid } from "../components/grid";
import { PianoRoll } from "../components/keys";
import { People } from "../components/profile/HistoryLists";
import { MODE_INFO } from "../components/room/ModePicker";
import { Button } from "../components/ui/Button";
import { cx } from "../components/ui/cx";
import { getConfig } from "../config";
import { SIDE_COLOR, sideName } from "../modes/match/lobbyRules";
import { CRITERIA, formatPoints } from "../modes/match/scoreDisplay";
import { SideTag } from "../modes/match/sideIdentity";
import { usePageTitle } from "./usePageTitle";
import { createHttpProfileApi, type ProfileApi } from "../net/profileApi";

type Load =
  | { status: "loading" }
  | { status: "missing" }
  | { status: "error"; message: string }
  | { status: "ready"; match: MatchDetail };

export interface MatchPageProps {
  /** Injected in tests; the app uses the server. */
  api?: Pick<ProfileApi, "match">;
}

const noop = () => {};

function SidePanel({ match, side }: { match: MatchDetail; side: Side }) {
  const s = match.sides[side];
  const won = match.winner === side;
  const colorFor = () => SIDE_COLOR[side];
  const name = sideName(match.mode, side);
  return (
    <section
      aria-label={name}
      className="flex min-w-0 flex-col gap-4 rounded-panel border-t-4 bg-surface-900 p-4"
      style={{ borderTopColor: SIDE_COLOR[side] }}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <SideTag mode={match.mode} side={side} className="font-semibold" />
        <span className="font-mono text-2xl font-bold tabular-nums">
          {formatPoints(s.score.final)}
        </span>
      </div>
      <p className="text-sm text-ink-muted">
        <People accounts={s.accounts} players={s.players} />
        {won && <span className="ml-2 font-semibold text-success">Winner</span>}
        {s.ratingChange !== null && (
          <span className="ml-2 font-mono">
            {s.ratingChange >= 0 ? "+" : ""}
            {s.ratingChange}
          </span>
        )}
      </p>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
        {CRITERIA.map((c) => (
          <div key={c.key} className="contents">
            <dt className="text-ink-muted">{c.label}</dt>
            <dd className="text-right font-mono tabular-nums">
              {formatPoints(s.score[c.key])}/{c.max}
            </dd>
          </div>
        ))}
        <dt className="text-ink-muted">Votes</dt>
        <dd className="text-right font-mono tabular-nums">{match.votes[side]}</dd>
      </dl>
      <Grid
        label={`${name}, final drums`}
        tracks={s.finalGrid.tracks}
        colorFor={colorFor}
        playheadStep={null}
        onToggle={noop}
        readOnly
      />
      {s.finalGrid.keys.notes.length > 0 && (
        <PianoRoll
          label={`${name}, final keys`}
          notes={s.finalGrid.keys.notes}
          colorFor={colorFor}
          playheadStep={null}
          onToggle={noop}
          readOnly
        />
      )}
    </section>
  );
}

/** One finished Face-Off or Tag Team match, read-only (plan §2.8). The match is over. */
export function MatchPage({ api: injected }: MatchPageProps) {
  const { id = "" } = useParams();
  const [api] = useState(() => injected ?? createHttpProfileApi(getConfig().serverUrl));
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  usePageTitle(load.status === "ready" ? `Match: ${load.match.theme.title}` : "Match");

  useEffect(() => {
    let current = true;
    setLoad({ status: "loading" });
    api.match(id).then(
      (match) => {
        if (current) setLoad(match ? { status: "ready", match } : { status: "missing" });
      },
      (error: unknown) => {
        if (current)
          setLoad({
            status: "error",
            message: error instanceof Error ? error.message : "Couldn't load the match.",
          });
      },
    );
    return () => {
      current = false;
    };
  }, [api, id, attempt]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-6 p-6">
      <header className="flex items-center gap-4">
        <Link
          to="/"
          className="py-1 text-sm text-ink-muted underline-offset-4 hover:text-ink hover:underline"
        >
          ← Beatroom
        </Link>
        <AccountButton className="ml-auto" />
      </header>

      {load.status !== "ready" && <h1 className="font-display text-3xl font-bold">Match</h1>}
      {load.status === "loading" && (
        <p role="status" className="text-ink-muted">
          Loading the match…
        </p>
      )}
      {load.status === "missing" && (
        <p className="rounded-panel bg-surface-900 p-6 text-ink-muted">
          This match doesn’t exist, or it was never saved.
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
          <div className="flex flex-col gap-1">
            <p className="text-sm text-ink-muted">
              {MODE_INFO[load.match.mode].name} ·{" "}
              {new Date(load.match.playedAt).toLocaleString(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
              })}{" "}
              · {load.match.theme.bpm} BPM
            </p>
            <h1 className="font-display text-3xl font-bold break-words">
              {load.match.theme.title}
            </h1>
            <p className={cx("text-lg")}>{sideName(load.match.mode, load.match.winner)} won</p>
          </div>
          {load.match.judgeComment && (
            <blockquote className="rounded-panel bg-surface-900 p-4 text-ink-muted italic">
              “{load.match.judgeComment}”
            </blockquote>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            {SIDES.map((side) => (
              <SidePanel key={side} match={load.match} side={side} />
            ))}
          </div>
        </>
      )}
    </main>
  );
}
