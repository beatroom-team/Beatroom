import { STEPS } from "@beatroom/shared";
import { motion, useReducedMotion } from "framer-motion";
import type { DjLook, SleeveDesign } from "./sleeveDesign";

export interface SleeveProps {
  design: SleeveDesign;
  name: string;
  /** e.g. "Open Floor · 120 BPM", printed small under the name. */
  caption: string;
  /** The record slides out a little and spins while the loop plays. */
  spinning: boolean;
}

const COLS = STEPS;
const GRID_X = 14;
const GRID_W = 172;
const CELL = GRID_W / COLS;

/** Name size: long names get smaller so they stay on one line of the sleeve. */
function nameSize(name: string): number {
  return Math.max(9, Math.min(17, 260 / Math.max(name.length, 1)));
}

/** Archivo is about 0.6 em per character: squeeze names that would still run off. */
function nameFit(name: string): { textLength?: number; lengthAdjust?: "spacingAndGlyphs" } {
  return name.length * nameSize(name) * 0.6 > GRID_W
    ? { textLength: GRID_W, lengthAdjust: "spacingAndGlyphs" }
    : {};
}

function Dj({ look, ink }: { look: DjLook; ink: string }) {
  const dark = "#141210";
  return (
    <g>
      {look.headwear === "curls" && (
        <g fill={look.hair}>
          <circle cx="100" cy="72" r="30" />
          <circle cx="78" cy="82" r="13" />
          <circle cx="122" cy="82" r="13" />
        </g>
      )}
      {/* Shoulders, neck, head. */}
      <path d="M50 158 C54 126 78 116 100 116 C122 116 146 126 150 158 Z" fill={look.shirt} />
      <path d="M88 116 L100 132 L112 116 Z" fill={dark} opacity="0.25" />
      <rect x="92" y="100" width="16" height="18" rx="4" fill={look.skin} />
      <ellipse cx="100" cy="84" rx="21" ry="24" fill={look.skin} />
      {look.headwear === "none" && (
        <path d="M79 80 C79 58 121 58 121 80 C114 70 88 70 79 80 Z" fill={look.hair} />
      )}
      {look.headwear === "cap" && (
        <g fill={dark}>
          <path d="M78 76 C78 54 122 54 122 76 Z" />
          <path d="M100 72 L134 74 C134 78 128 80 118 79 Z" />
        </g>
      )}
      {look.headwear === "beanie" && (
        <g>
          <path d="M78 76 C78 50 122 50 122 76 Z" fill={dark} />
          <rect x="76" y="70" width="48" height="9" rx="3" fill={ink} opacity="0.85" />
        </g>
      )}
      {look.eyewear === "shades" && (
        <g fill={dark}>
          <rect x="82" y="80" width="15" height="9" rx="3" />
          <rect x="103" y="80" width="15" height="9" rx="3" />
          <rect x="96" y="82" width="8" height="2" />
        </g>
      )}
      {look.eyewear === "visor" && <rect x="81" y="80" width="38" height="8" rx="4" fill={dark} />}
      {look.eyewear === "none" && (
        <g fill={dark}>
          <circle cx="92" cy="85" r="2" />
          <circle cx="108" cy="85" r="2" />
        </g>
      )}
      {look.headphones === "on" ? (
        <g>
          <path
            d="M76 84 C76 52 124 52 124 84"
            fill="none"
            stroke={dark}
            strokeWidth="5"
            strokeLinecap="round"
          />
          <rect x="70" y="77" width="11" height="18" rx="4" fill={dark} />
          <rect x="119" y="77" width="11" height="18" rx="4" fill={dark} />
        </g>
      ) : (
        <g>
          <path
            d="M80 114 C80 128 120 128 120 114"
            fill="none"
            stroke={dark}
            strokeWidth="4"
            strokeLinecap="round"
          />
          <rect x="74" y="108" width="11" height="15" rx="4" fill={dark} />
          <rect x="115" y="108" width="11" height="15" rx="4" fill={dark} />
        </g>
      )}
    </g>
  );
}

/**
 * The DJ sleeve (#140): a sleeve printed with the room's DJ, the beat itself as a strip of
 * colored steps, the name and a catalog number, with the record sliding out of it.
 */
export function Sleeve({ design, name, caption, spinning }: SleeveProps) {
  const reduceMotion = useReducedMotion();
  const spin = spinning && !reduceMotion;
  const { background, ink, label, sun } = design;
  return (
    <div className="relative h-40 w-56 shrink-0 md:h-48 md:w-64">
      {/* The record, behind the sleeve; it slides further out while the loop plays. */}
      <motion.div
        aria-hidden
        className="absolute top-[4%] left-[2%] aspect-square h-[92%]"
        animate={{ x: spinning ? "40%" : "12%" }}
        transition={{ duration: reduceMotion ? 0 : 0.3, ease: "easeOut" }}
      >
        <motion.svg
          viewBox="0 0 100 100"
          className="size-full"
          animate={spin ? { rotate: 360 } : { rotate: 0 }}
          transition={spin ? { repeat: Infinity, ease: "linear", duration: 4 } : { duration: 0.4 }}
        >
          <circle cx="50" cy="50" r="49" fill="#0d0e10" />
          {[42, 36, 30, 24].map((r) => (
            <circle
              key={r}
              cx="50"
              cy="50"
              r={r}
              fill="none"
              stroke="#ffffff"
              strokeOpacity="0.08"
            />
          ))}
          <path d="M50 1 A49 49 0 0 1 92 26 L50 50 Z" fill="#efe8da" opacity="0.06" />
          <circle cx="50" cy="50" r="16" fill={label} stroke="#c9a36b" strokeWidth="1.5" />
          <circle cx="50" cy="50" r="1.6" fill="#0b0b0c" />
        </motion.svg>
      </motion.div>

      {/* The sleeve. */}
      <svg
        role="img"
        aria-label={`Record sleeve for ${name}, catalog ${design.catalog}`}
        viewBox="0 0 200 200"
        className="absolute top-0 left-0 h-full w-auto shadow-[0_12px_30px_-10px_rgb(0_0_0/0.9)]"
        style={{ aspectRatio: "1 / 1" }}
      >
        <rect width="200" height="200" fill={background} />
        {/* Sun behind the DJ, in the runner-up's color. */}
        <circle cx="100" cy="98" r="44" fill={sun} opacity="0.9" />
        <circle cx="100" cy="98" r="54" fill="none" stroke={ink} strokeOpacity="0.15" />
        <Dj look={design.dj} ink={ink} />
        {/* A deck under the DJ's hands. */}
        <rect x="14" y="156" width="172" height="4" rx="2" fill={ink} opacity="0.85" />

        {/* The beat: one row per drum track, the keys as small marks above them. */}
        <g aria-hidden>
          {design.keys.map((k, i) => (
            <rect
              key={`k${i}`}
              x={GRID_X + k.col * CELL + 1}
              y={174 - k.level * 9}
              width={CELL - 2}
              height="1.6"
              fill={k.color}
              opacity="0.9"
            />
          ))}
          {design.cells.map((c) => (
            <rect
              key={`${c.row}-${c.col}`}
              x={GRID_X + c.col * CELL + 0.5}
              y={178 + c.row * 3}
              width={CELL - 1}
              height="2"
              fill={c.color}
            />
          ))}
        </g>

        <text
          x="14"
          y="20"
          fill={ink}
          fontFamily="var(--font-mono)"
          fontSize="7"
          letterSpacing="1.2"
          opacity="0.8"
        >
          {design.catalog}
        </text>
        <text
          x="186"
          y="20"
          textAnchor="end"
          fill={ink}
          fontFamily="var(--font-mono)"
          fontSize="7"
          letterSpacing="1.2"
          opacity="0.8"
        >
          BEATROOM
        </text>
        <text
          x="14"
          y={34 + nameSize(name) * 0.35}
          fill={ink}
          fontFamily="var(--font-display)"
          fontWeight="800"
          fontSize={nameSize(name)}
          letterSpacing="-0.3"
          {...nameFit(name)}
        >
          {name}
        </text>
        <text
          x="14"
          y={44 + nameSize(name) * 0.35}
          fill={ink}
          fontFamily="var(--font-mono)"
          fontSize="6"
          letterSpacing="1"
          opacity="0.75"
        >
          {caption.toUpperCase()}
        </text>
      </svg>
    </div>
  );
}
