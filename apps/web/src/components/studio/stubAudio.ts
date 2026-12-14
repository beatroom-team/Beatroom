import type { StudioAudio } from "./StudioGate";

/**
 * Silent stand-in for the AudioEngine (`audio/`), for tests and previews. It resolves at
 * once and makes no sound. The app passes the real engine's `unlock` and `load`.
 */
export const stubAudio: StudioAudio = {
  unlock: () => Promise.resolve(),
  load: (onProgress) => {
    onProgress(1);
    return Promise.resolve();
  },
};
