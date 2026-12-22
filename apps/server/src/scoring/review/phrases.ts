import type { ReviewCategory } from "@beatroom/shared";

/**
 * Phrase bank for the beat review (plan §7). One sentence each, playful but never insulting,
 * and never about a player. A phrase must be true for every beat its band can hold, so
 * details (which steps, how many notes) belong in the rating's reason, not here.
 */

export type Band = "low" | "mid" | "high";
/** The categories with a better and a worse end; Energy is only a level. */
export type GradedCategory = Exclude<ReviewCategory, "energy">;

/** Opens the review with the record's best rating. `low` is for beats that barely started. */
export const PRAISE: Record<GradedCategory, Record<Band, readonly string[]>> = {
  groove: {
    low: [
      "Every groove starts somewhere, and this one is just warming up.",
      "The groove is still clearing its throat, which is half the fun.",
      "There is plenty of open floor here for a groove to move into.",
      "This one keeps its groove a mystery for now.",
      "The dance floor is swept and ready for this groove to grow.",
    ],
    mid: [
      "The groove has found its feet.",
      "There is a pulse here worth nodding along to.",
      "The rhythm section is on speaking terms, and it shows.",
      "A steady groove holds this record together.",
      "The beat knows where it is going and gets there in one piece.",
    ],
    high: [
      "The groove is the star of this record.",
      "This one locks in and does not let go.",
      "Good luck keeping your head still through this groove.",
      "The rhythm sits right in the pocket.",
      "This groove would walk itself onto a dance floor.",
    ],
  },
  variety: {
    low: [
      "This record keeps its cards close and its parts few.",
      "Minimal is a style too, and this record commits to it.",
      "There is a lot of blank tape left to fill, and that is exciting.",
      "The arrangement travels light.",
      "This one says what it has to say with very little.",
    ],
    mid: [
      "There is a nice handful of ideas on this record.",
      "The parts are starting to answer each other.",
      "Enough is going on here to keep a second listen interesting.",
      "The layers each bring a little something.",
      "This record has more than one trick up its sleeve.",
    ],
    high: [
      "Every part on this record has its own story to tell.",
      "The layers fit together without stepping on each other's toes.",
      "There is always something new to follow in this arrangement.",
      "This record is packed with ideas, and they all get along.",
      "The parts weave around each other beautifully.",
    ],
  },
  melody: {
    low: [
      "The melody is playing it cool for now.",
      "There is a tune in here waiting to be found.",
      "The keys leave everything to the imagination.",
      "The melody is saving itself for the next take.",
      "The top line is wide open, which is a nice problem to have.",
    ],
    mid: [
      "The keys bring a hint of a tune to hold on to.",
      "There is a melody taking shape on top.",
      "The keys add some welcome color.",
      "A small melody goes a long way here.",
      "The tune has a good first idea.",
    ],
    high: [
      "The melody is the part you will be humming tomorrow.",
      "The keys carry this record with a real tune.",
      "That melody has shape, and it knows it.",
      "The top line sings.",
      "The keys steal the show here.",
    ],
  },
};

/** One tip for the weakest rating; there is none for the high band (plan §7). */
export const TIPS: Record<GradedCategory, Record<Exclude<Band, "high">, readonly string[]>> = {
  groove: {
    low: [
      "Try a kick on step 1 and a snare on 5 and 13 to give it a spine.",
      "A backbeat on 5 and 13 would give everyone something to clap to.",
      "Anchor it with a kick on the downbeat and build out from there.",
      "Start with kick and snare on the strong beats, then sprinkle in some offbeats.",
      "A simple kick and clap conversation would wake the groove right up.",
    ],
    mid: [
      "A few hits between the beats would loosen the groove up.",
      "Try moving one or two hits off the beat for some swing.",
      "Check that the kick and the backbeat are both pulling their weight.",
      "A stray offbeat hat or bass note could tip this groove over the edge.",
      "The groove is close, so try nudging a hit or two and listen again.",
    ],
  },
  variety: {
    low: [
      "Bring in another track with a rhythm of its own.",
      "Try giving each track a different pattern so they can talk to each other.",
      "One more layer with its own rhythm would open this right up.",
      "Next time, let a few more instruments into the room.",
      "Swap a repeated pattern for a new one and see what happens.",
    ],
    mid: [
      "One more track with its own pattern would round it out.",
      "Try changing up a part that doubles another one.",
      "There is still room for one more voice in the mix.",
      "A new rhythm on a quiet track would add some spice.",
      "Let one of the parts wander off and do its own thing.",
    ],
  },
  melody: {
    low: [
      "A short keys line over a few different notes would give it a hook.",
      "Try some keys on top: a handful of notes is all a tune needs.",
      "Open the piano roll and let a small melody climb a few steps.",
      "Give the keys a little phrase, then leave a gap so it can breathe.",
      "Even a tiny keys riff would give people something to hum.",
    ],
    mid: [
      "Let the melody travel a bit further up or down the scale.",
      "A chord or a well-placed rest would give the tune more shape.",
      "Try one more pitch in the melody and see where it leads.",
      "Smaller steps between some notes, or a bolder range, could make the tune stick.",
      "The tune has a start, so give it an answer.",
    ],
  },
};

/** How hard the record pushes: a description, never praise or criticism. */
export const ENERGY_LINES: Record<Band, readonly string[]> = {
  low: [
    "Energy-wise it is one long exhale.",
    "It keeps things calm and leaves a lot of air.",
    "This is one for late nights and low lights.",
    "The mood is laid back from start to finish.",
    "It keeps a light touch the whole way through.",
  ],
  mid: [
    "The energy sits comfortably in the middle.",
    "It cruises along at a medium simmer.",
    "It keeps a steady pace without breaking a sweat.",
    "The energy is balanced, neither sleepy nor frantic.",
    "It sits right between a stroll and a sprint.",
  ],
  high: [
    "The energy is turned all the way up.",
    "Hydrate before playing this one twice.",
    "It charges ahead and dares you to keep up.",
    "This is peak-hour material.",
    "It runs hot from the first step to the last.",
  ],
};
