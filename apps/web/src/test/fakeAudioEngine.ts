import { vi } from "vitest";

type StepListener = (step: number | null) => void;

/**
 * Stand-in for the app's AudioEngine in component tests: jsdom has no Web Audio. Use with
 * `vi.mock("<path>/audio", () => import("<path>/test/fakeAudioEngine").then((m) => m.fakeAudioModule))`.
 */
function createFakeAudioEngine() {
  let step: number | null = null;
  const listeners = new Set<StepListener>();
  return {
    unlock: vi.fn(() => Promise.resolve()),
    load: vi.fn((onProgress: (fraction: number) => void) => {
      onProgress(1);
      return Promise.resolve();
    }),
    subscribeStep: (listener: StepListener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getStep: () => step,
    /** Test control: what the engine's Draw callback would emit. */
    emitStep(next: number | null) {
      step = next;
      listeners.forEach((listener) => listener(next));
    },
  };
}

export const fakeAudioEngine = createFakeAudioEngine();

/** Replacement for `src/audio/index.ts`. */
export const fakeAudioModule = { getAudioEngine: () => fakeAudioEngine };
