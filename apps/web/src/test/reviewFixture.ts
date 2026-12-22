import type { BeatReview } from "@beatroom/shared";

/** A beat review as the server sends it (#141), with a recognizable text. */
export function reviewOf(text: string): BeatReview {
  return {
    text,
    ratings: {
      groove: { value: 4, reason: "Kick on 1 and 9, snare on 5 and 13, 0% of hits offbeat" },
      variety: { value: 3, reason: "3 of 7 tracks active, 3 different patterns" },
      melody: { value: 1, reason: "No keys notes" },
      energy: { value: 2, reason: "Hi-hat on 8 of 32 steps at 96 BPM" },
    },
  };
}
