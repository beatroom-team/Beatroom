import type { CSSProperties } from "react";
import type { RoomMode } from "../net/roomsApi";

/*
 * Decorative, per-mode previews for the landing page's modes list. Each acts out the
 * mode's rule in a few seconds of CSS animation; all are hidden from screen readers
 * and still under prefers-reduced-motion (see landing.css).
 */

type Cell = { on: boolean; color?: string };

/** "x" = lit, "." = off, one string per row. */
function parse(rows: readonly string[], colors: readonly string[]): Cell[][] {
  return rows.map((row, r) => [...row].map((c) => ({ on: c === "x", color: colors[r] })));
}

function Pads({
  rows,
  colors,
  cellClass,
  cellStyle,
  rowClass,
}: {
  rows: readonly string[];
  colors: readonly string[];
  cellClass?: (r: number, step: number) => string | undefined;
  cellStyle?: (r: number, step: number) => CSSProperties | undefined;
  rowClass?: (r: number) => string | undefined;
}) {
  const grid = parse(rows, colors);
  return (
    <div className="flex flex-col gap-1">
      {grid.map((row, r) => (
        <div
          key={r}
          className={["grid gap-1", rowClass?.(r)].filter(Boolean).join(" ")}
          style={{ gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))` }}
        >
          {row.map((cell, step) => (
            <span
              key={step}
              className={["h-3.5 rounded-[3px]", cell.on ? cellClass?.(r, step) : undefined]
                .filter(Boolean)
                .join(" ")}
              style={{
                background: cell.on
                  ? cell.color
                  : step % 4 === 0
                    ? "var(--pad-beat)"
                    : "var(--pad-off)",
                boxShadow: cell.on ? `0 0 14px -4px ${cell.color}` : undefined,
                ...(cell.on ? cellStyle?.(r, step) : undefined),
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function Chip({ children, color }: { children: string; color: string }) {
  return (
    <span
      className="landing-label inline-flex h-5 items-center rounded-full px-2 text-[10px] text-surface-950"
      style={{ background: color }}
    >
      {children}
    </span>
  );
}

/** Jam: two players build one beat together, pad by pad, with live cursors. */
function JamPreview() {
  const rows = ["x...x...x...x...", "..x...x...x..xx.", "....x.......x..x"];
  return (
    <div className="relative">
      <Pads
        rows={rows}
        colors={["var(--terra)", "var(--sage)", "var(--brass)"]}
        cellClass={() => "landing-jam-pop"}
        cellStyle={(r, step) => ({ animationDelay: `${((step * 3 + r * 7) % 16) * 0.28}s` })}
      />
      <span className="landing-jam-cursor-a absolute -top-3 left-0">
        <Chip color="var(--terra)">Ada</Chip>
      </span>
      <span className="landing-jam-cursor-b absolute -bottom-3 left-0">
        <Chip color="var(--sage)">Kai</Chip>
      </span>
    </div>
  );
}

/** Duel: your grid in the open, theirs hidden until the reveal, then the vote swings. */
function DuelPreview() {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="landing-label text-[10px] text-ink-subtle">Theme · Night drive</span>
        <span className="landing-label text-[10px] text-[var(--brass)]">Reveal in 0:12</span>
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        <Pads rows={["x..x..x.", "..x...x.", "x.x.x.x."]} colors={["var(--terra)"]} />
        <span className="font-display text-sm font-semibold text-[var(--brass)]">VS</span>
        <div className="landing-duel-hidden">
          <Pads
            rows={["x...x.xx", ".x...x..", "x.x..x.x"]}
            colors={["var(--sage)", "var(--sage)", "var(--sage)"]}
          />
        </div>
      </div>
      <div className="relative h-1.5 overflow-hidden rounded-full bg-[var(--sage)]">
        <span className="landing-duel-vote absolute inset-y-0 left-0 rounded-full bg-[var(--terra)]" />
        <span className="absolute inset-y-[-3px] left-1/2 w-px bg-ink/50" />
      </div>
    </div>
  );
}

/** Team Battle: two lanes, two players each, racing the same clock. */
function TeamPreview() {
  const lane = (name: string, color: string, players: [string, string], rows: string[]) => (
    <div className="grid grid-cols-[auto_1fr] items-center gap-3">
      <div className="flex w-14 flex-col gap-1">
        <span className="landing-label text-[10px]" style={{ color }}>
          {name}
        </span>
        <span className="flex gap-1">
          {players.map((p) => (
            <span
              key={p}
              className="grid size-5 place-items-center rounded-full text-[10px] leading-none font-semibold text-surface-950"
              style={{ background: color }}
            >
              {p}
            </span>
          ))}
        </span>
      </div>
      <Pads
        rows={rows}
        colors={[color, color]}
        cellClass={(r) => (r === 1 ? "landing-team-pulse" : undefined)}
        cellStyle={(_, step) => ({ animationDelay: `${step * 0.121}s` })}
      />
    </div>
  );
  return (
    <div className="flex flex-col gap-2.5">
      <div className="h-1 overflow-hidden rounded-full bg-[var(--pad-off)]">
        <span className="landing-team-clock block h-full bg-[var(--brass)]" />
      </div>
      {lane("Terra", "var(--terra)", ["M", "J"], ["x...x.x.x...x.x.", "..x....x..x....x"])}
      {lane("Sage", "var(--sage)", ["R", "L"], ["x.x...x.x.x...x.", "....x.......x.x."])}
    </div>
  );
}

const CHAOS_EVENTS = ["Tempo shift", "Track swap", "Freeze", "Mirror", "Mute roulette"];

/** Chaos: one grid, four players, and the room keeps changing the rules. */
function ChaosPreview() {
  return (
    <div className="grid grid-cols-[1fr_auto] items-center gap-4">
      <Pads
        rows={["x.x...x.x...x...", "...x...x...x...x", "..x.x....x.x..x."]}
        colors={["var(--brass)", "var(--cream-lit)", "var(--terra)"]}
        rowClass={(r) => ["landing-chaos-mirror", "landing-chaos-freeze", "landing-chaos-mute"][r]}
      />
      <div className="flex w-32 flex-col gap-1 rounded-[4px] border border-[var(--terra)]/50 px-2.5 py-2">
        <span className="landing-label text-[9px] whitespace-nowrap text-ink-subtle">
          Chaos event
        </span>
        <span className="relative h-4 overflow-hidden">
          <span className="landing-chaos-roll absolute inset-x-0 top-0 flex flex-col">
            {[...CHAOS_EVENTS, CHAOS_EVENTS[0]].map((e, i) => (
              <span key={i} className="h-4 text-[12px] leading-4 font-semibold text-[var(--terra)]">
                {e}
              </span>
            ))}
          </span>
        </span>
      </div>
    </div>
  );
}

export function ModePreview({ mode }: { mode: RoomMode }) {
  const Preview = { jam: JamPreview, duel: DuelPreview, team: TeamPreview, chaos: ChaosPreview }[
    mode
  ];
  return (
    <div aria-hidden>
      <Preview />
    </div>
  );
}
