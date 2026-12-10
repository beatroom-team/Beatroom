import type { StudioAudio } from "./StudioGate";

/**
 * Silent stand-in for the AudioEngine until #13 lands. It resolves at once and makes
 * no sound. TODO(#13): replace with the engine's `Tone.start()` unlock and sample `load()`.
 */
export const stubAudio: StudioAudio = {
  unlock: () => Promise.resolve(),
  load: (onProgress) => {
    onProgress(1);
    return Promise.resolve();
  },
};
