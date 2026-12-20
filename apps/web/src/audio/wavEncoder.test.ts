import { describe, expect, it } from "vitest";
import { encodeWav } from "./wavEncoder";

function ascii(view: DataView, offset: number, length: number): string {
  return String.fromCharCode(...Array.from({ length }, (_, i) => view.getUint8(offset + i)));
}

describe("encodeWav", () => {
  it("writes the standard 44-byte RIFF/WAVE header", () => {
    const left = new Float32Array(3);
    const right = new Float32Array(3);
    const view = new DataView(encodeWav([left, right], 44_100));
    const dataBytes = 3 * 2 * 2;
    expect(view.byteLength).toBe(44 + dataBytes);
    expect(ascii(view, 0, 4)).toBe("RIFF");
    expect(view.getUint32(4, true)).toBe(36 + dataBytes);
    expect(ascii(view, 8, 4)).toBe("WAVE");
    expect(ascii(view, 12, 4)).toBe("fmt ");
    expect(view.getUint32(16, true)).toBe(16);
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(24, true)).toBe(44_100);
    expect(view.getUint32(28, true)).toBe(44_100 * 4);
    expect(view.getUint16(32, true)).toBe(4);
    expect(view.getUint16(34, true)).toBe(16);
    expect(ascii(view, 36, 4)).toBe("data");
    expect(view.getUint32(40, true)).toBe(dataBytes);
  });

  it("writes mono samples in order", () => {
    const view = new DataView(encodeWav([new Float32Array([0, 0.5, -0.5])], 8_000));
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint16(32, true)).toBe(2);
    expect([view.getInt16(44, true), view.getInt16(46, true), view.getInt16(48, true)]).toEqual([
      0,
      Math.round(0.5 * 0x7fff),
      -0x4000,
    ]);
  });

  it("interleaves stereo frames left then right", () => {
    const view = new DataView(
      encodeWav([new Float32Array([1, 0]), new Float32Array([-1, 0.25])], 44_100),
    );
    const samples = [44, 46, 48, 50].map((offset) => view.getInt16(offset, true));
    expect(samples).toEqual([0x7fff, -0x8000, 0, Math.round(0.25 * 0x7fff)]);
  });

  it("clamps out-of-range samples, keeps 0 at 0 and makes NaN silent", () => {
    const view = new DataView(encodeWav([new Float32Array([1.5, -1.5, 0, NaN])], 44_100));
    const samples = [44, 46, 48, 50].map((offset) => view.getInt16(offset, true));
    expect(samples).toEqual([0x7fff, -0x8000, 0, 0]);
  });

  it("gives a valid 44-byte file for an empty render", () => {
    const view = new DataView(encodeWav([new Float32Array(0), new Float32Array(0)], 44_100));
    expect(view.byteLength).toBe(44);
    expect(view.getUint32(4, true)).toBe(36);
    expect(view.getUint32(40, true)).toBe(0);
  });

  it("refuses no channels and channels of different lengths", () => {
    expect(() => encodeWav([], 44_100)).toThrow("at least one channel");
    expect(() => encodeWav([new Float32Array(2), new Float32Array(3)], 44_100)).toThrow(
      "same number of samples",
    );
  });
});
