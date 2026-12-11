/**
 * Pure helpers for the FFT visualizer (#54). No DOM, canvas or Tone.js here.
 */

/**
 * What the visualizer reads each frame. `Tone.Analyser("fft", size)` already has this
 * shape (decibel values, -Infinity for silence), so the AudioEngine (#13) can pass its
 * analyser straight in.
 */
export interface SpectrumSource {
  getValue(): Float32Array;
}

export const MIN_DB = -100;
export const MAX_DB = -20;

/** Maps a decibel value to 0..1 between `minDb` and `maxDb`; silence and NaN are 0. */
export function normalizeDb(db: number, minDb = MIN_DB, maxDb = MAX_DB): number {
  if (!Number.isFinite(db)) return 0;
  return Math.min(1, Math.max(0, (db - minDb) / (maxDb - minDb)));
}

/**
 * Groups FFT bins into `barCount` bars on a log scale, so bass isn't squeezed into the
 * first bar and treble doesn't take over the width. Each bar is the loudest of its bins.
 */
export function binsToBars(
  values: Float32Array,
  barCount: number,
  out?: Float32Array,
): Float32Array {
  const bars = out ?? new Float32Array(barCount);
  const bins = values.length;
  if (bins === 0 || barCount <= 0) return bars.fill(0);
  // Bin 0 is DC; start at 1. Edges grow geometrically to `bins`, at least one bin per
  // bar, and each bin belongs to exactly one bar.
  let from = 1;
  for (let bar = 0; bar < barCount; bar++) {
    const edge = Math.floor(Math.pow(bins, (bar + 1) / barCount));
    const to = bar === barCount - 1 ? bins : Math.min(bins, Math.max(from + 1, edge));
    let peak = 0;
    for (let i = from; i < to; i++) peak = Math.max(peak, normalizeDb(values[i]!));
    bars[bar] = peak;
    from = to;
  }
  return bars;
}

/**
 * Eases `current` toward `target` in place: fast attack so hits read instantly, slow
 * release so bars fall smoothly. Factors are per frame, 0..1.
 */
export function smoothBars(
  current: Float32Array,
  target: Float32Array,
  attack = 0.6,
  release = 0.12,
): Float32Array {
  for (let i = 0; i < current.length; i++) {
    const to = target[i] ?? 0;
    const from = current[i]!;
    current[i] = from + (to - from) * (to > from ? attack : release);
  }
  return current;
}

/** Device pixels for a CSS size, capped so a 3x phone doesn't draw a huge canvas. */
export function canvasPixels(cssWidth: number, cssHeight: number, dpr: number, maxDpr = 2) {
  const scale = Math.min(Math.max(dpr, 1), maxDpr);
  return {
    width: Math.max(1, Math.round(cssWidth * scale)),
    height: Math.max(1, Math.round(cssHeight * scale)),
    scale,
  };
}

/** Bar rectangles in canvas pixels, bottom-aligned, with a gap between bars. */
export function barRects(
  heights: Float32Array,
  width: number,
  height: number,
  gap: number,
  minHeight = 0,
): { x: number; y: number; w: number; h: number }[] {
  const count = heights.length;
  if (count === 0) return [];
  const w = Math.max(1, (width - gap * (count - 1)) / count);
  return Array.from(heights, (value, i) => {
    const h = Math.max(minHeight, value * height);
    return { x: i * (w + gap), y: height - h, w, h };
  });
}

export interface FakeSpectrumOptions {
  /** Bins, like an analyser's size. */
  size?: number;
  /** Playback clock: BPM and start time (ms), or null while stopped. */
  transport: () => { bpm: number; startAt: number | null };
  now?: () => number;
}

/**
 * A made-up spectrum that pulses on each beat, so the visualizer can be built before
 * the AudioEngine exists. Deterministic for a given time.
 * TODO(#13): replace with the engine's Tone.Analyser.
 */
export function createFakeSpectrum({
  size = 64,
  transport,
  now = () => performance.now(),
}: FakeSpectrumOptions): SpectrumSource {
  const values = new Float32Array(size);
  return {
    getValue() {
      const { bpm, startAt } = transport();
      if (startAt === null) return values.fill(-Infinity);
      const elapsed = Math.max(0, now() - startAt);
      const beat = 60_000 / bpm;
      // Kick-like hit on each beat and a lighter hat on the off-beat.
      const kick = Math.exp(-((elapsed % beat) / beat) * 6);
      const hat = Math.exp(-(((elapsed + beat / 2) % beat) / beat) * 10);
      for (let i = 0; i < size; i++) {
        const f = i / size;
        const low = kick * Math.exp(-f * 8);
        const high = hat * Math.exp(-((f - 0.7) ** 2) * 30);
        const body = 0.25 * Math.exp(-f * 3) * (0.8 + 0.2 * Math.sin(elapsed / 180 + i));
        const level = Math.min(1, low + high * 0.7 + body);
        values[i] = level <= 0 ? -Infinity : MIN_DB + level * (MAX_DB - MIN_DB);
      }
      return values;
    },
  };
}
