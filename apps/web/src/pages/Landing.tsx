import { AccountButton } from "../components/auth";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
} from "react";
import { useReducedMotion } from "framer-motion";
import { useNavigate } from "react-router";
import { ModePicker, MODE_INFO } from "../components/room/ModePicker";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { cx } from "../components/ui/cx";
import { ConsoleScene } from "../landing/ConsoleScene";
import { MobileMenu } from "../landing/MobileMenu";
import { NavLink } from "../landing/NavLink";
import { NAV_LINKS } from "../landing/navLinks";
import { ChristmasTree } from "../landing/ChristmasTree";
import { Snow } from "../landing/Snow";
import { SnowPile } from "../landing/SnowPile";
import { isSnowSeason } from "../landing/snowfall";
import { StudioBackdrop } from "../landing/StudioBackdrop";
import { ModePreview } from "../landing/ModePreviews";
import "../landing/landing.css";
import { chapterAt, chapterPhase, elementPhase, scrollProgress } from "../landing/scrollStory";
import { useRoomsApi } from "../net/RoomsApiContext";
import { useCreateRoom } from "../net/useCreateRoom";
import { usePageTitle } from "./usePageTitle";
import { parseRoomCode } from "../net/roomCode";
import { MAX_PLAYERS, ROOM_MODES, type RoomMode } from "../net/roomsApi";

const CHAPTERS = [
  {
    label: "01 · The room",
    title: ["Make the beat.", "Together."],
    body: "A drum machine and a piano roll you play with friends, live, from any browser.",
    cta: true,
  },
  {
    label: "02 · The grid",
    title: ["Thirty-two steps.", "Four hands on them."],
    body: "Every step someone lights shows up for the whole room in their color, on the next beat.",
    cta: false,
  },
  {
    label: "03 · The sync",
    title: ["Every device.", "One tempo."],
    body: "The bar starts at the same moment on every laptop and phone in the room, so nobody drifts.",
    cta: false,
  },
  {
    label: "04 · The modes",
    title: ["Jam it, or", "battle it out."],
    body: "Open Floor, Face-Off, Tag Team and Wild Card. Same instrument, different rules.",
    cta: true,
  },
] as const;

/*
 * Chapter element motion. Each takes a phase: -1 waiting, 0 shown, 1 gone.
 * Labels wipe in from the left and out to the right, title lines rise out of a mask,
 * and body copy sharpens out of a blur.
 */
function labelWipe(v: number): CSSProperties {
  const cut = Math.abs(v) * 100;
  return {
    clipPath: v <= 0 ? `inset(0 ${cut}% 0 0)` : `inset(0 0 0 ${cut}%)`,
    transform: `translateX(${v * 16}px)`,
  };
}

function bodyBlur(v: number): CSSProperties {
  const a = Math.abs(v);
  return {
    opacity: 1 - a,
    filter: a > 0.01 ? `blur(${a * 10}px)` : undefined,
    transform: `translateY(${-v * 14}px)`,
  };
}

function MaskedLine({ phase, children }: { phase: number; children: ReactNode }) {
  return (
    <span className="block overflow-hidden pb-[0.08em]">
      <span className="block" style={{ transform: `translateY(${-phase * 110}%)` }}>
        {children}
      </span>
    </span>
  );
}

/** Tag lines for the modes list; names come from MODE_INFO. */
const MODE_ROWS: Record<RoomMode, { tag: string }> = {
  jam: { tag: "Open session · no timer, no score" },
  duel: { tag: "1 v 1 · on a theme" },
  team: { tag: "2 v 2 · shared side grid" },
  chaos: { tag: "Four players · random events" },
};

const HOW_STEPS = [
  ["Open a room", "Pick a mode and get a six-letter code. No account needed."],
  ["Share the link", "Friends join from a link or a QR code, on a laptop or a phone."],
  [
    "Play in sync",
    "Every step you light shows up for everyone, and the bar plays on every device at once.",
  ],
] as const;

const ctaPrimary =
  "landing-label inline-flex min-h-11 items-center justify-center rounded-[4px] bg-ink px-5 text-surface-950";
const ctaSecondary =
  "landing-label inline-flex min-h-11 items-center justify-center rounded-[4px] border border-ink/35 px-5";
const panel =
  "flex flex-col gap-5 rounded-[6px] bg-surface-900 p-6 shadow-[inset_0_0_0_1px_rgb(239_232_218/0.1)] sm:p-8 md:p-10";

/** Tracks progress through the pinned story section; re-renders only when it moves. */
function useStoryProgress() {
  const sectionRef = useRef<HTMLElement>(null);
  const progress = useRef(0);
  const [shown, setShown] = useState(0);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const el = sectionRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const p = scrollProgress(rect.top, rect.height, window.innerHeight);
      progress.current = p;
      setShown((prev) => (Math.abs(prev - p) > 0.004 ? p : prev));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const getProgress = useCallback(() => progress.current, []);
  return { sectionRef, progress: shown, getProgress };
}

/**
 * Landing (plan §6.1): a pinned scroll story around a 3D console, the modes, then
 * create a room with a mode or join one by code or link.
 */
export function Landing() {
  const api = useRoomsApi();
  const navigate = useNavigate();
  usePageTitle();
  const reduceMotion = useReducedMotion() ?? false;
  const { sectionRef, progress, getProgress } = useStoryProgress();

  const [mode, setMode] = useState<RoomMode>("jam");
  const { create, creating, slow: slowCreate } = useCreateRoom();
  // Wake a sleeping server (Render free tier, #168) while the user reads and picks a mode,
  // so Create room rarely waits for a cold start. Room links need no ping: the room page
  // asks for the room at once, which wakes it the same way.
  useEffect(() => {
    api.wake?.();
  }, [api]);
  const [joinInput, setJoinInput] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);

  function join(event: FormEvent) {
    event.preventDefault();
    const code = parseRoomCode(joinInput);
    if (!code) {
      setJoinError("Enter a 6-character room code or paste a room link.");
      return;
    }
    void navigate(`/room/${code}`);
  }

  const [winter] = useState(() => isSnowSeason(new Date()));
  const startRef = useRef<HTMLDivElement>(null);

  const active = chapterAt(progress, CHAPTERS.length);

  return (
    <div className="landing-theme relative isolate min-h-dvh font-sans">
      {/* A blurred studio behind the page, and snow for the winter holidays. */}
      <StudioBackdrop className="fixed inset-0 -z-20" />
      <Snow className="fixed inset-0 -z-10" />
      <nav aria-label="Main" className="sticky top-0 z-20 border-b border-ink/5 bg-surface-800/90">
        <div className="mx-auto flex max-w-[1320px] items-center gap-2 px-4 py-3.5 sm:gap-6 sm:px-6 md:px-8">
          <a
            href="#top"
            className="font-display border-[1.5px] border-ink px-2 py-1 text-base leading-none font-extrabold"
          >
            BEAT
            <br />
            ROOM
          </a>
          <div className="landing-label hidden flex-1 justify-center gap-7 md:flex">
            {NAV_LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                label={link.label}
                className="py-1 hover:text-[var(--brass)]"
              />
            ))}
          </div>
          <AccountButton className="ml-auto max-md:whitespace-nowrap" />
          <a
            href="#start"
            aria-label="Start a room"
            className={cx(ctaPrimary, "min-h-10 max-sm:px-3 max-md:whitespace-nowrap")}
          >
            Start<span className="hidden sm:inline"> a room</span>
          </a>
          <MobileMenu />
        </div>
      </nav>

      <main>
        <section
          id="top"
          ref={sectionRef}
          aria-label="What Beatroom is"
          className="relative h-[420vh]"
        >
          <div className="sticky top-0 h-dvh overflow-hidden">
            {/* A soft shade between the 3D device and the copy, so flying parts pass behind
              the text without fighting it. It runs out to the window's left edge, so on
              screens wider than the stage no strip of backdrop shows beside it. It ends
              where 58% of the stage would: the margin plus 58% of the (max 1320px) stage. */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 left-0 z-[5] hidden w-[calc((100%-min(100%,1320px))/2+min(100%,1320px)*0.58)] bg-gradient-to-r from-surface-800 via-surface-800/80 to-transparent md:block"
            />
            <div className="relative mx-auto grid h-full max-w-[1320px] grid-rows-[auto_1fr] px-6 pt-24 md:grid-cols-[5fr_7fr] md:grid-rows-1 md:items-center md:gap-10 md:px-8 md:pt-0">
              <div className="relative z-10 h-[300px] md:h-[340px]">
                {CHAPTERS.map((chapter, i) => {
                  const phase = chapterPhase(progress, i, CHAPTERS.length);
                  const hidden = Math.abs(phase) >= 0.5;
                  const Heading = i === 0 ? "h1" : "h2";
                  const parts = chapter.cta ? 5 : 4;
                  // Reduced motion: chapters swap in place, without the wipes and blurs (#61).
                  const el = (k: number) => (reduceMotion ? 0 : elementPhase(phase, k, parts));
                  return (
                    <div
                      key={chapter.label}
                      aria-hidden={hidden || undefined}
                      className="absolute inset-0 flex flex-col justify-center gap-5"
                      style={{ visibility: Math.abs(phase) < 1 ? "visible" : "hidden" }}
                    >
                      <p className="landing-label text-[var(--brass)]" style={labelWipe(el(0))}>
                        {chapter.label}
                      </p>
                      <Heading className="font-display text-[clamp(36px,4.3vw,66px)] leading-none font-semibold">
                        <MaskedLine phase={el(1)}>{chapter.title[0]}</MaskedLine>
                        <MaskedLine phase={el(2)}>{chapter.title[1]}</MaskedLine>
                      </Heading>
                      <p
                        className="max-w-[27em] text-lg leading-relaxed text-ink-muted"
                        style={bodyBlur(el(3))}
                      >
                        {chapter.body}
                      </p>
                      {chapter.cta && (
                        <div className="flex flex-wrap gap-3" style={bodyBlur(el(4))}>
                          <a
                            href="#start"
                            className={ctaPrimary}
                            tabIndex={hidden ? -1 : undefined}
                          >
                            Create a room
                          </a>
                          <a
                            href="#start"
                            className={ctaSecondary}
                            tabIndex={hidden ? -1 : undefined}
                          >
                            Join with a code
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })}
                <ol
                  aria-hidden
                  className="landing-label absolute -bottom-14 left-0 flex gap-4 text-[11px]"
                >
                  {CHAPTERS.map((chapter, i) => (
                    <li
                      key={chapter.label}
                      className={cx(
                        "border-b pb-1.5",
                        i === active
                          ? "border-[var(--brass)] text-ink"
                          : "border-ink/15 text-ink-subtle",
                      )}
                    >
                      0{i + 1}
                    </li>
                  ))}
                </ol>
              </div>
              {/* On wider screens the canvas spans the whole stage, behind the copy, so the
              flying keys have room to come towards the viewer without being cropped. */}
              <div className="relative h-full min-h-[320px] md:absolute md:inset-0 md:min-h-0">
                <ConsoleScene getProgress={getProgress} />
              </div>
            </div>
          </div>
        </section>

        <section
          id="modes"
          aria-labelledby="modes-title"
          className="mx-auto max-w-[1320px] px-6 py-24 md:px-8"
        >
          <div className="landing-reveal flex flex-wrap items-end justify-between gap-4 border-b border-ink/12 pb-5">
            <div className="flex flex-col gap-3.5">
              <p className="landing-label text-ink-subtle">The modes</p>
              <h2
                id="modes-title"
                className="font-display text-[clamp(34px,4vw,56px)] leading-none font-semibold"
              >
                Four ways into the room.
              </h2>
            </div>
            <p className="landing-label text-ink-subtle">Same instrument · different rules</p>
          </div>
          <ul>
            {ROOM_MODES.map((m) => (
              <li
                key={m}
                className="landing-reveal group flex flex-wrap items-center gap-8 border-b border-ink/12 py-8"
              >
                <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-2.5">
                  <h3 className="font-display text-[clamp(36px,4.4vw,60px)] leading-none font-semibold transition-[color,translate] duration-500 group-hover:translate-x-3 group-hover:text-[var(--brass)]">
                    {MODE_INFO[m].name}
                  </h3>
                  <p className="landing-label text-[var(--brass)]">{MODE_ROWS[m].tag}</p>
                  <p className="text-[15px] text-ink-muted">{MODE_INFO[m].blurb}</p>
                </div>
                <div className="min-w-0 flex-[1_1_360px] rounded-[4px] bg-[var(--well)] p-3.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]">
                  <ModePreview mode={m} />
                </div>
                <p className="landing-label flex-[1_0_140px] md:text-right">
                  {MAX_PLAYERS[m]} players
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section
          id="how"
          aria-labelledby="how-title"
          className="mx-auto flex max-w-[1320px] flex-col gap-7 px-6 pb-24 md:px-8"
        >
          <h2 id="how-title" className="landing-label landing-reveal text-ink-subtle">
            How it works
          </h2>
          <ol className="grid border-t border-ink/12 md:grid-cols-3">
            {HOW_STEPS.map(([title, body], i) => (
              <li
                key={title}
                className={cx(
                  "landing-reveal flex flex-col gap-3 py-7 md:px-7",
                  i === 0 ? "md:pl-0" : "md:border-l md:border-ink/12",
                )}
              >
                <span
                  aria-hidden
                  className="font-display text-[44px] font-semibold text-[var(--brass)]"
                >
                  0{i + 1}
                </span>
                <h3 className="font-display text-[22px] font-semibold">{title}</h3>
                <p className="leading-relaxed text-ink-muted">{body}</p>
              </li>
            ))}
          </ol>
        </section>

        <div id="start" className={cx("scroll-mt-20 pb-28", winter && "pt-56")}>
          {/* Revealed as one, so the winter snow stays on top of the panels as they rise. */}
          <div className="landing-reveal relative">
            <div className="relative mx-auto max-w-[1320px] px-6 md:px-8">
              {winter && (
                <ChristmasTree className="absolute right-10 bottom-full h-48 md:right-20 md:h-54" />
              )}
              <div ref={startRef} className="grid gap-4 md:grid-cols-[3fr_2fr]">
                <section aria-labelledby="create-title" className={panel}>
                  <p className="landing-label text-ink-subtle">Start</p>
                  <h2 id="create-title" className="font-display text-[34px] font-semibold">
                    Create a room
                  </h2>
                  <ModePicker value={mode} onChange={setMode} />
                  <Button size="lg" disabled={creating} onClick={() => void create(mode)}>
                    {slowCreate ? "Waking up the server…" : creating ? "Creating…" : "Create room"}
                  </Button>
                  <p role="status" className="min-h-5 text-sm text-ink-subtle">
                    {slowCreate &&
                      "The server naps when nobody is around. This can take up to a minute."}
                  </p>
                </section>

                <section
                  id="join"
                  aria-labelledby="join-room-title"
                  className={cx(panel, "scroll-mt-20")}
                >
                  <p className="landing-label text-ink-subtle">Got a code?</p>
                  <h2 id="join-room-title" className="font-display text-[34px] font-semibold">
                    Join a room
                  </h2>
                  <form noValidate onSubmit={join} className="flex flex-col gap-4">
                    <Input
                      label="Room code or link"
                      placeholder="k7x2mq"
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      value={joinInput}
                      onChange={(event) => {
                        setJoinInput(event.target.value);
                        setJoinError(null);
                      }}
                      error={joinError ?? undefined}
                    />
                    <Button type="submit" variant="secondary" size="lg">
                      Join
                    </Button>
                  </form>
                  <p className="text-sm text-ink-subtle">
                    Got a QR code? Scan it with your camera to open the room.
                  </p>
                </section>
              </div>
            </div>
            {winter && (
              <SnowPile
                ledgeRef={startRef}
                className="absolute inset-x-0 -top-20 h-[400px] w-full"
              />
            )}
          </div>
        </div>
      </main>

      <footer className="border-t border-ink/10">
        <div className="landing-label mx-auto flex max-w-[1320px] flex-wrap justify-between gap-4 px-6 py-7 text-[11px] text-ink-subtle md:px-8">
          <span>© 2026 Beatroom</span>
          <span className="flex gap-6">
            <a href="#modes" className="py-1.5">
              Modes
            </a>
            <a href="#how" className="py-1.5">
              How it works
            </a>
            <a href="#start" className="py-1.5">
              Join
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
}
