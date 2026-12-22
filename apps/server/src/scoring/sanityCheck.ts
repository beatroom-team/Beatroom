import { evaluateSanityBeats, formatBeatPattern } from "./sanityBeats.js";

/**
 * CLI runner for the Issue #63 scoring sanity check (plan §13).
 * Run with:
 *   pnpm --filter @beatroom/server exec tsx --conditions=@beatroom/source src/scoring/sanityCheck.ts
 */
const results = evaluateSanityBeats();

const header = [
  "# Scoring Sanity Test — 10 Beats (Issue #63)",
  "",
  "| # | Beat | Theme / BPM | Groove (25) | Density (20) | Sync (15) | Variety (20) | Theme (20) | **Algo (100)** | **Algo Rank** | Classmate Feedback |",
  "|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---|",
];

const rows = results.map(
  ({ spec, score, algoRank }) =>
    `| ${spec.id} | ${spec.name} | ${spec.themeTitle} (${spec.bpm}) | ${score.groove} | ${score.density} | ${score.syncopation} | ${score.variety} | ${score.theme} | **${score.algorithm}** | #${algoRank} | ${spec.classmateFeedback ?? ""} |`,
);

const patterns = results.map(({ spec }) => formatBeatPattern(spec));

process.stdout.write(
  `${header.join("\n")}\n${rows.join("\n")}\n\n## Beat Patterns (1-based steps 1..32, two bars)\n\n${patterns.join("\n\n")}\n`,
);
