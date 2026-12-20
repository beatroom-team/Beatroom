import { vi } from "vitest";

type StepListener = (step: number | null) => void;
type AudioState = "running" | "suspended" | "needs-gesture";

/**
 * Stand-in for the app's AudioEngine in component tests: jsdom has no Web Audio. Use with
 * `vi.mock("<path>/audio", () => import("<path>/test/fakeAudioEngine").then((m) => m.fakeAudioModule))`.
 */
function createFakeAudioEngine() {
  let step: number | null = null;
  const listeners = new Set<StepListener>();
  let audioState: AudioState = "running";
  const audioListeners = new Set<() => void>();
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
    subscribeAudioState: (listener: () => void) => {
      audioListeners.add(listener);
      return () => {
        audioListeners.delete(listener);
      };
    },
    getAudioState: () => audioState,
    resume: vi.fn(),
    previewNote: vi.fn<(pitch: number) => void>(),
    setActiveGrid: vi.fn<(gridId: "main" | "A" | "B") => void>(),
    exportWav: vi.fn((_beat: { bpm: number; grid: unknown }) =>
      Promise.resolve(new Blob([], { type: "audio/wav" })),
    ),
    /** Test control: what the engine's resume watcher would report (#32). */
    setAudioState(next: AudioState) {
      audioState = next;
      audioListeners.forEach((listener) => listener());
    },
  };
}

export const fakeAudioEngine = createFakeAudioEngine();

/** Replacement for `src/audio/index.ts`. */
export const fakeAudioModule = { getAudioEngine: () => fakeAudioEngine };
