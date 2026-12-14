// @vitest-environment node
/// <reference types="node" />
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TRACK_IDS } from "@beatroom/shared";
import { describe, expect, it } from "vitest";

// Sample files served at /samples/<id>.wav (guide §7, plan §11). Resolved from this file, not the cwd.
const SAMPLES_DIR = new URL("../../public/samples/", import.meta.url);
const MAX_TOTAL_BYTES = 1_000_000;

function samplePath(id: string): string {
  return fileURLToPath(new URL(`${id}.wav`, SAMPLES_DIR));
}

type WavFormat = {
  audioFormat: number;
  channels: number;
  sampleRate: number;
  bitsPerSample: number;
};

/** Reads the RIFF/WAVE header and the "fmt " chunk, walking chunks so extra chunks before it are allowed. */
function readWavFormat(buf: Buffer): WavFormat | undefined {
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE")
    return undefined;
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    if (id === "fmt ") {
      return {
        audioFormat: buf.readUInt16LE(offset + 8),
        channels: buf.readUInt16LE(offset + 10),
        sampleRate: buf.readUInt32LE(offset + 12),
        bitsPerSample: buf.readUInt16LE(offset + 22),
      };
    }
    offset += 8 + size + (size % 2);
  }
  return undefined;
}

describe("sample set", () => {
  it.each(TRACK_IDS)("%s.wav is a mono 44.1 kHz 16-bit PCM WAV", (id) => {
    const format = readWavFormat(readFileSync(samplePath(id)));
    expect(format).toEqual({ audioFormat: 1, channels: 1, sampleRate: 44100, bitsPerSample: 16 });
  });

  it("keeps the whole set under 1 MB", () => {
    const total = TRACK_IDS.reduce((sum, id) => sum + statSync(samplePath(id)).size, 0);
    expect(total).toBeLessThan(MAX_TOTAL_BYTES);
  });
});
