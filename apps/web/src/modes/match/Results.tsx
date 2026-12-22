import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { cx } from "../../components/ui/cx";
import { useKeepFocus } from "../../components/ui/useKeepFocus";
import { SIDES, sideName, type MatchMode, type Side } from "./lobbyRules";
import { SideTag } from "./sideIdentity";
import { CRITERIA, formatPoints, leader, type MatchResults, type Score } from "./scoreDisplay";
import { votesLabel, type VoteCounts } from "./voting";

export interface ResultsProps {
  /** Duel sides or Team Battle teams (#56); only changes names. */
  mode?: MatchMode;
  /** match-results from the server (plan §10.3); shown as sent, never recomputed. */
  results: MatchResults;
  players: Record<Side, readonly string[]>;
  votes: VoteCounts;
  /** Nobody watched, so nobody voted: the vote column says so (plan §6.4, §7). */
  noSpectators?: boolean;
  /** Players can ask for a rematch; spectators only leave. */
  canRematch: boolean;
  onRematch: () => void;
  /** Opens the outcome screen (#139) with both sides' records; hidden when not given. */
  onSeeRecords?: () => void;
  /** Marks stand-in numbers so nobody mistakes them for real scores. */
  sample?: boolean;
  /** "And the winner is…" pause before the reveal; skipped under reduced motion. */
  suspenseMs?: number;
}

function Cell({
  scores,
  side,
  field,
  max,
}: {
  scores: Record<Side, Score>;
  side: Side;
  field: keyof Score;
  max?: number;
}) {
  const ahead = leader(scores, field) === side;
  return (
    <td
      className={cx(
        "px-3 py-2 text-right tabular-nums",
        ahead ? "font-semibold text-ink" : "text-ink-muted",
      )}
    >
      {formatPoints(scores[side][field])}
      {max !== undefined && <span className="text-ink-subtle"> / {max}</span>}
    </td>
  );
}

/** Results (#51, plan §2.2 phase 6): the winner, the breakdown, the judge, rematch. */
export function Results({
  results,
  players,
  votes,
  noSpectators = false,
  canRematch,
  onRematch,
  onSeeRecords,
  sample = false,
  suspenseMs = 1500,
  mode = "duel",
}: ResultsProps) {
  // Back to the scores goes away with the records screen (#61).
  const sectionRef = useRef<HTMLElement>(null);
  useKeepFocus(sectionRef);
  const reduceMotion = useReducedMotion();
  const suspense = !reduceMotion && suspenseMs > 0;
  const [revealed, setRevealed] = useState(!suspense);

  // A UI flourish, not musical timing.
  useEffect(() => {
    if (!suspense) {
      setRevealed(true);
      return;
    }
    setRevealed(false);
    const timer = setTimeout(() => setRevealed(true), suspenseMs);
    return () => clearTimeout(timer);
  }, [suspense, suspenseMs, results]);

  const { scores, winner, judgeComment } = results;
  const loser: Side = winner === "A" ? "B" : "A";

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-labelledby="results-title"
      className="outline-none mx-auto flex w-full max-w-2xl flex-col items-center gap-6 text-center"
    >
      {sample && <Badge tone="warning">Sample scores until the server scores matches</Badge>}

      <div aria-live="polite" className="flex min-h-32 flex-col items-center justify-center gap-2">
        {revealed ? (
          <motion.div
            className="flex flex-col items-center gap-2"
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.3, ease: "easeOut" }}
          >
            <h2 id="results-title" className="font-display text-4xl font-bold text-accent-strong">
              {sideName(mode, winner)} wins!
            </h2>
            <p className="text-ink-muted">{players[winner].join(" & ")}</p>
            <p className="font-mono text-3xl font-semibold tabular-nums">
              {formatPoints(scores[winner].final)}
              <span className="text-ink-subtle"> – {formatPoints(scores[loser].final)}</span>
            </p>
          </motion.div>
        ) : (
          <h2
            id="results-title"
            className="font-display text-3xl font-semibold text-ink-muted motion-safe:animate-pulse"
          >
            And the winner is…
          </h2>
        )}
      </div>

      {revealed && (
        <motion.div
          className="flex w-full flex-col gap-6"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.15 }}
        >
          <figure className="rounded-panel bg-surface-900 p-4 shadow-panel">
            <blockquote className="font-display text-lg">“{judgeComment}”</blockquote>
            <figcaption className="mt-2 text-sm text-ink-subtle">The judge</figcaption>
          </figure>

          <div className="overflow-x-auto rounded-panel bg-surface-900 shadow-panel">
            <table className="w-full text-sm">
              <caption className="px-3 pt-3 text-left text-sm font-semibold text-ink-muted">
                Score breakdown
              </caption>
              <thead>
                <tr className="text-ink-subtle">
                  <th scope="col" className="px-3 py-2 text-left font-medium">
                    Criterion
                  </th>
                  {SIDES.map((side) => (
                    <th key={side} scope="col" className="px-3 py-2 text-right font-medium">
                      <SideTag mode={mode} side={side} className="justify-end" />
                      {side === winner && <span className="sr-only"> (winner)</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {CRITERIA.map((c) => (
                  <tr key={c.key} className="border-t border-surface-700">
                    <th scope="row" className="px-3 py-2 text-left font-normal">
                      {c.label}
                    </th>
                    {SIDES.map((side) => (
                      <Cell key={side} scores={scores} side={side} field={c.key} max={c.max} />
                    ))}
                  </tr>
                ))}
                <tr className="border-t border-surface-600">
                  <th scope="row" className="px-3 py-2 text-left font-medium">
                    Algorithm (60%)
                  </th>
                  {SIDES.map((side) => (
                    <Cell key={side} scores={scores} side={side} field="algorithm" max={100} />
                  ))}
                </tr>
                <tr className="border-t border-surface-700">
                  <th scope="row" className="px-3 py-2 text-left font-medium">
                    Votes (40%)
                  </th>
                  {SIDES.map((side) => (
                    <td key={side} className="px-3 py-2 text-right tabular-nums text-ink-muted">
                      {formatPoints(scores[side].vote)}
                      <span className="text-ink-subtle">
                        {" "}
                        · {noSpectators ? "No spectators" : votesLabel(votes[side])}
                      </span>
                    </td>
                  ))}
                </tr>
                <tr className="border-t border-surface-600 text-base">
                  <th scope="row" className="px-3 py-2 text-left font-semibold">
                    Final
                  </th>
                  {SIDES.map((side) => (
                    <Cell key={side} scores={scores} side={side} field="final" />
                  ))}
                </tr>
              </tbody>
            </table>
          </div>

          <div className="flex flex-col items-center gap-3">
            {onSeeRecords && (
              <Button variant="secondary" onClick={onSeeRecords}>
                See the records
              </Button>
            )}
            {canRematch ? (
              <div className="flex gap-3">
                <Button size="lg" onClick={onRematch}>
                  Rematch
                </Button>
                <Link
                  to="/"
                  className="inline-flex h-12 items-center rounded-control bg-surface-700 px-6 text-base font-medium hover:bg-surface-600"
                >
                  Leave
                </Link>
              </div>
            ) : (
              <>
                <p className="text-ink-muted">Waiting for the players to call a rematch.</p>
                <Link to="/" className="text-ink-muted underline underline-offset-4 hover:text-ink">
                  Leave
                </Link>
              </>
            )}
          </div>
        </motion.div>
      )}
    </section>
  );
}
