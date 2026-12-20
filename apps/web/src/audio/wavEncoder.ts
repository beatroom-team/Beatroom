/**
 * A 16-bit PCM WAV encoder for the beat export (#60, guide §7). Pure, no Tone.js. Samples
 * are only clamped, never normalized: the file must sound like the studio, volumes included.
 */

const HEADER_BYTES = 44;
const BYTES_PER_SAMPLE = 2;

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
}

/** One float sample in [-1, 1] as a signed 16-bit integer; NaN is silence. */
function toInt16(sample: number): number {
  if (Number.isNaN(sample)) return 0;
  const s = Math.max(-1, Math.min(1, sample));
  return Math.round(s < 0 ? s * 0x8000 : s * 0x7fff);
}

/**
 * Encodes `channels` (one Float32Array per channel, all the same length) as a little-endian,
 * interleaved 16-bit PCM WAV file with the standard 44-byte RIFF header.
 */
export function encodeWav(channels: readonly Float32Array[], sampleRate: number): ArrayBuffer {
  const [first] = channels;
  if (!first) throw new Error("A WAV file needs at least one channel.");
  const frames = first.length;
  if (channels.some((channel) => channel.length !== frames)) {
    throw new Error("Every WAV channel must have the same number of samples.");
  }
  const count = channels.length;
  const blockAlign = count * BYTES_PER_SAMPLE;
  const dataBytes = frames * blockAlign;
  const buffer = new ArrayBuffer(HEADER_BYTES + dataBytes);
  const view = new DataView(buffer);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // format 1: PCM
  view.setUint16(22, count, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true); // byte rate
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, BYTES_PER_SAMPLE * 8, true); // bits per sample
  writeAscii(view, 36, "data");
  view.setUint32(40, dataBytes, true);

  let offset = HEADER_BYTES;
  for (let frame = 0; frame < frames; frame += 1) {
    for (const channel of channels) {
      view.setInt16(offset, toInt16(channel[frame] ?? 0), true);
      offset += BYTES_PER_SAMPLE;
    }
  }
  return buffer;
}
