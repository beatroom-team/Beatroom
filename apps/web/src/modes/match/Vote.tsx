import { useEffect, useRef } from "react";
import { Countdown } from "../../components/ui/Countdown";
import { cx } from "../../components/ui/cx";
import { useTimeUp } from "./BuildPhase";
import { SIDES, SIDE_COLOR, sideName, type MatchMode, type Side } from "./lobbyRules";
import { voteShares, votesLabel, type VoteCounts } from "./voting";

export interface VoteProps {
  /** Duel sides or Team Battle teams (#56); only changes names. */
  mode?: MatchMode;
  /** Nicknames on each side, to help voters tell the beats apart. */
  players: Record<Side, readonly string[]>;
  /** Totals from vote-progress (plan §10.3). */
  votes: VoteCounts;
  /** Server ms when voting closes (phase-changed {voting, endsAt}). */
  endsAt: number;
  now: () => number;
  /** Only spectators vote (plan §2.2); players watch the tally. */
  canVote: boolean;
  /** The side this spectator voted for, once the server accepted it. */
  myVote: Side | null;
  /** cast-vote intent; not optimistic, the server answers with vote-progress. */
  onVote: (side: Side) => void;
}

/**
 * Voting (#50, plan §2.2 phase 5). Mobile first: the jury votes from their phones, so
 * the two sides are big tap targets stacked on narrow screens.
 */
export function Vote({
  players,
  votes,
  endsAt,
  now,
  canVote,
  myVote,
  onVote,
  mode = "duel",
}: VoteProps) {
  const timeUp = useTimeUp(endsAt, now);
  const shares = voteShares(votes);
  const locked = timeUp || myVote !== null;

  // The vote buttons lock once used, and a disabled button can't keep focus: hand it to the
  // section, next to the thank-you (#61).
  const sectionRef = useRef<HTMLElement>(null);
  const choicesRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (locked && choicesRef.current?.contains(document.activeElement)) {
      sectionRef.current?.focus({ preventScroll: true });
    }
  }, [locked]);

  let prompt: string;
  if (!canVote) prompt = "Spectators are voting for their favorite beat.";
  else if (myVote) prompt = `You voted for ${sideName(mode, myVote, true)}. Thanks!`;
  else if (timeUp) prompt = "Voting has closed.";
  else prompt = "Which beat did you like more?";

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-labelledby="vote-title"
      className="outline-none mx-auto flex w-full max-w-xl flex-col items-center gap-6 text-center"
    >
      <header className="flex flex-col items-center gap-3">
        <h2 id="vote-title" className="font-display text-3xl font-bold">
          Vote
        </h2>
        <Countdown endsAt={endsAt} now={now} label="Voting" />
        <p role="status" className="text-ink-muted">
          {prompt}
        </p>
      </header>

      {canVote && (
        <div ref={choicesRef} className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
          {SIDES.map((side) => {
            const chosen = myVote === side;
            return (
              <button
                key={side}
                type="button"
                aria-label={`Vote for ${sideName(mode, side, true)} (${players[side].join(" & ") || "no players"})`}
                aria-pressed={chosen}
                disabled={locked}
                onClick={() => onVote(side)}
                className={cx(
                  "flex min-h-28 flex-col items-center justify-center gap-1 rounded-panel p-4 shadow-panel transition-[transform,opacity] duration-200",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                  "enabled:active:scale-[0.98]",
                  chosen ? "bg-surface-700 ring-4 ring-accent" : "bg-surface-800",
                  locked && !chosen && "opacity-50",
                )}
              >
                <span className="font-display text-3xl font-bold">{sideName(mode, side)}</span>
                <span className="text-sm text-ink-muted">
                  {players[side].join(" & ") || "No players"}
                </span>
                {chosen && (
                  <span className="text-sm font-medium text-accent-strong">Your vote</span>
                )}
              </button>
            );
          })}
        </div>
      )}

      <div className="flex w-full flex-col gap-2">
        <div
          role="img"
          aria-label={
            shares.total === 0
              ? "No votes yet"
              : `${sideName(mode, "A")} ${votes.A}, ${sideName(mode, "B", true)} ${votes.B} (${shares.A}% to ${shares.B}%)`
          }
          className="flex h-4 w-full overflow-hidden rounded-full bg-surface-700"
        >
          {SIDES.map((side) => (
            <div
              key={side}
              className="h-full transition-[width] duration-300"
              style={{ width: `${shares[side]}%`, background: SIDE_COLOR[side] }}
            />
          ))}
        </div>
        <div aria-hidden="true" className="flex justify-between text-sm text-ink-muted">
          <span>
            A · {votes.A} {shares.total > 0 && `(${shares.A}%)`}
          </span>
          <span>{votesLabel(shares.total)}</span>
          <span>
            {shares.total > 0 && `(${shares.B}%)`} {votes.B} · B
          </span>
        </div>
      </div>
    </section>
  );
}
