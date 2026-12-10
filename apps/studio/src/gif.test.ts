import { describe, expect, it } from 'vitest';
import { choosePalette, encodeGif, lzw } from './gif';

/** Undo `lzw`: the other half of the format, written here only to check the first half. */
function unpack(data: Uint8Array): number[] {
  const min = data[0]!;
  const stream: number[] = [];
  for (let at = 1; data[at]! > 0; at += data[at]! + 1) {
    for (let k = 1; k <= data[at]!; k++) stream.push(data[at + k]!);
  }
  const clear = 1 << min;
  const end = clear + 1;
  let width = min + 1;
  let table: number[][] = [];
  const reset = (): void => {
    table = [];
    for (let i = 0; i < clear; i++) table.push([i]);
    table.push([], []);
    width = min + 1;
  };
  reset();
  const out: number[] = [];
  let hold = 0;
  let bits = 0;
  let at = 0;
  let before: number[] | undefined;
  for (;;) {
    while (bits < width) {
      hold |= stream[at++]! << bits;
      bits += 8;
    }
    const code = hold & ((1 << width) - 1);
    hold >>>= width;
    bits -= width;
    if (code === clear) {
      reset();
      before = undefined;
      continue;
    }
    if (code === end) break;
    const entry = code < table.length ? table[code]! : [...before!, before![0]!];
    out.push(...entry);
    if (before) {
      table.push([...before, entry[0]!]);
      if (table.length === 1 << width && width < 12) width++;
    }
    before = entry;
  }
  return out;
}

describe('gif', () => {
  it('packs pixels so that they unpack to the same pixels', () => {
    const runs = Uint8Array.from({ length: 5000 }, (_, i) => (i % 97 < 60 ? 3 : (i * 7) % 251));
    expect(unpack(lzw(runs))).toEqual([...runs]);
    // Enough different pairs to fill the table and start it again.
    let seed = 1;
    const noise = Uint8Array.from({ length: 30000 }, () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % 254);
    expect(unpack(lzw(noise))).toEqual([...noise]);
    expect(unpack(lzw(Uint8Array.from([9])))).toEqual([9]);
  });

  it('chooses the colours that are there', () => {
    const histogram = new Uint32Array(1 << 15);
    histogram[(31 << 10) | 0] = 500; // red
    histogram[31] = 300; // blue
    const palette = choosePalette(histogram);
    expect([...palette.slice(0, 6)].sort((a, b) => a - b)).toEqual([4, 4, 4, 4, 252, 252]);
  });

  it('writes a file a browser will take for a GIF, and keeps only what changed', () => {
    const width = 16;
    const height = 8;
    const frame = (lit: number): Uint8ClampedArray => {
      const pixels = new Uint8ClampedArray(width * height * 4);
      for (let i = 0; i < width * height; i++) {
        const on = i < lit;
        pixels.set(on ? [250, 240, 200, 255] : [20, 16, 40, 255], i * 4);
      }
      return pixels;
    };
    const gif = encodeGif(
      [
        { pixels: frame(0), delay: 100 },
        { pixels: frame(20), delay: 100 },
        { pixels: frame(20), delay: 100 },
        { pixels: frame(40), delay: 2000 },
      ],
      width,
      height,
    );
    expect(String.fromCharCode(...gif.slice(0, 6))).toBe('GIF89a');
    expect(gif[6]! | (gif[7]! << 8)).toBe(width);
    expect(gif[gif.length - 1]).toBe(0x3b);
    // Three pictures, not four: the one with nothing new only lengthens the one before.
    const pictures: { delay: number; width: number; height: number }[] = [];
    for (let at = 13 + 768 + 19; gif[at] === 0x21; ) {
      const delay = (gif[at + 4]! | (gif[at + 5]! << 8)) * 10;
      at += 8;
      expect(gif[at]).toBe(0x2c);
      pictures.push({ delay, width: gif[at + 5]! | (gif[at + 6]! << 8), height: gif[at + 7]! | (gif[at + 8]! << 8) });
      at += 11;
      while (gif[at]! > 0) at += gif[at]! + 1;
      at += 1;
    }
    expect(pictures.map((p) => p.delay)).toEqual([100, 200, 2000]);
    expect(pictures[0]).toMatchObject({ width, height });
    // The second holds the rows that changed and no more.
    expect(pictures[1]!.height).toBe(2);
    expect(pictures[2]!.height).toBe(2);
  });
});
