/*
 * A small GIF writer: enough for a short animation of one picture being
 * drawn. All frames share one palette, and each frame after the first holds
 * only what changed since the one before, which is what keeps a drawing that
 * grows a little at a time down to a size that can be sent.
 */

/** One frame: RGBA pixels, row by row, and how long it stays up, in ms. */
export interface GifFrame {
  pixels: Uint8ClampedArray;
  delay: number;
}

/** Colours are counted in 5 bits a channel: 32 768 bins. */
const BINS = 1 << 15;
const bin = (r: number, g: number, b: number): number => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);

/** The last palette entry is kept for "same as the frame before". */
const CLEAR_INDEX = 255;

/** A 4×4 ordered dither, so soft light does not break into bands. The same at a place in every frame. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

interface Box {
  bins: number[];
  count: number;
}

/** Up to 255 colours that serve the pixels counted in `histogram` best: median cut. */
export function choosePalette(histogram: Uint32Array, size = 255): Uint8Array {
  const used: number[] = [];
  for (let i = 0; i < BINS; i++) if (histogram[i]! > 0) used.push(i);
  const channel = (i: number, c: number): number => (i >> (10 - 5 * c)) & 31;
  const weigh = (bins: number[]): Box => ({ bins, count: bins.reduce((sum, i) => sum + histogram[i]!, 0) });
  const spread = (box: Box): { channel: number; range: number } => {
    let best = { channel: 0, range: -1 };
    for (let c = 0; c < 3; c++) {
      let low = 31;
      let high = 0;
      for (const i of box.bins) {
        const v = channel(i, c);
        if (v < low) low = v;
        if (v > high) high = v;
      }
      if (high - low > best.range) best = { channel: c, range: high - low };
    }
    return best;
  };

  const boxes: Box[] = [weigh(used)];
  while (boxes.length < size) {
    // Split the box that is both widely spread and well used.
    let pick = -1;
    let most = 0;
    boxes.forEach((box, k) => {
      if (box.bins.length < 2) return;
      const score = (spread(box).range + 1) * Math.sqrt(box.count);
      if (score > most) {
        most = score;
        pick = k;
      }
    });
    if (pick < 0) break;
    const box = boxes[pick]!;
    const along = spread(box).channel;
    box.bins.sort((a, b) => channel(a, along) - channel(b, along));
    // Cut where half the pixels lie to either side, never leaving a side empty.
    let seen = 0;
    let cut = 1;
    for (let k = 0; k < box.bins.length - 1; k++) {
      seen += histogram[box.bins[k]!]!;
      cut = k + 1;
      if (seen >= box.count / 2) break;
    }
    boxes.splice(pick, 1, weigh(box.bins.slice(0, cut)), weigh(box.bins.slice(cut)));
  }

  const palette = new Uint8Array(256 * 3);
  boxes.forEach((box, k) => {
    let r = 0;
    let g = 0;
    let b = 0;
    for (const i of box.bins) {
      const n = histogram[i]!;
      r += channel(i, 0) * n;
      g += channel(i, 1) * n;
      b += channel(i, 2) * n;
    }
    const total = Math.max(1, box.count);
    // The middle of the 5-bit step, back in 8 bits.
    palette[k * 3] = Math.min(255, Math.round((r / total) * 8 + 4));
    palette[k * 3 + 1] = Math.min(255, Math.round((g / total) * 8 + 4));
    palette[k * 3 + 2] = Math.min(255, Math.round((b / total) * 8 + 4));
  });
  return palette;
}

/** Pack `indices` (palette entries, 8 bits each) the way a GIF wants them: LZW, in blocks of at most 255 bytes. */
export function lzw(indices: Uint8Array): Uint8Array {
  const MIN = 8;
  const CLEAR = 1 << MIN;
  const END = CLEAR + 1;
  const out: number[] = [MIN];
  let block: number[] = [];
  let hold = 0;
  let bits = 0;
  const put = (code: number, width: number): void => {
    hold |= code << bits;
    bits += width;
    while (bits >= 8) {
      block.push(hold & 255);
      hold >>>= 8;
      bits -= 8;
      if (block.length === 255) {
        out.push(255, ...block);
        block = [];
      }
    }
  };

  let table = new Map<number, number>();
  let next = END + 1;
  let width = MIN + 1;
  put(CLEAR, width);
  let prefix = indices[0] ?? 0;
  for (let i = 1; i < indices.length; i++) {
    const value = indices[i]!;
    const key = (prefix << 8) | value;
    const known = table.get(key);
    if (known !== undefined) {
      prefix = known;
      continue;
    }
    put(prefix, width);
    if (next === 4096) {
      // The table is full: start it again.
      put(CLEAR, width);
      table = new Map();
      next = END + 1;
      width = MIN + 1;
    } else {
      table.set(key, next);
      if (next === 1 << width) width++;
      next++;
    }
    prefix = value;
  }
  if (indices.length > 0) put(prefix, width);
  put(END, width);
  if (bits > 0) block.push(hold & 255);
  if (block.length > 0) out.push(block.length, ...block);
  out.push(0);
  return Uint8Array.from(out);
}

/**
 * Make an animated GIF of `frames`, all `width` by `height`. It plays once
 * through and stays on the last frame for as long as that frame's delay, then
 * starts again.
 */
export function encodeGif(frames: readonly GifFrame[], width: number, height: number): Uint8Array {
  const count = width * height;
  // Count the colours of a spread of frames, the last among them: that is the finished picture.
  const histogram = new Uint32Array(BINS);
  const sampled = new Set([frames.length - 1]);
  for (let k = 0; k < 6; k++) sampled.add(Math.round(((frames.length - 1) * k) / 6));
  for (const k of sampled) {
    const pixels = frames[k]?.pixels;
    if (!pixels) continue;
    // The finished picture counts for more than any moment on the way to it.
    const weight = k === frames.length - 1 ? 3 : 1;
    for (let i = 0; i < count; i += 2) histogram[bin(pixels[i * 4]!, pixels[i * 4 + 1]!, pixels[i * 4 + 2]!)]! += weight;
  }
  const palette = choosePalette(histogram, CLEAR_INDEX);

  // The nearest palette entry to each bin, found the first time it is asked for.
  const nearest = new Int16Array(BINS).fill(-1);
  const closest = (r: number, g: number, b: number): number => {
    const at = bin(r, g, b);
    const known = nearest[at]!;
    if (known >= 0) return known;
    let best = 0;
    let least = Infinity;
    for (let k = 0; k < CLEAR_INDEX; k++) {
      const dr = palette[k * 3]! - r;
      const dg = palette[k * 3 + 1]! - g;
      const db = palette[k * 3 + 2]! - b;
      // The eye minds green most and blue least.
      const d = dr * dr * 3 + dg * dg * 5 + db * db * 2;
      if (d < least) {
        least = d;
        best = k;
      }
    }
    nearest[at] = best;
    return best;
  };
  const clamp = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : v);

  const bytes: number[] = [];
  const word = (v: number): void => {
    bytes.push(v & 255, (v >> 8) & 255);
  };
  const text = (s: string): void => {
    for (const c of s) bytes.push(c.charCodeAt(0));
  };
  text('GIF89a');
  word(width);
  word(height);
  bytes.push(0xf7, 0, 0); // a global table of 256 colours
  bytes.push(...palette);
  // Play it round and round.
  bytes.push(0x21, 0xff, 11);
  text('NETSCAPE2.0');
  bytes.push(3, 1, 0, 0, 0);

  let shown: Uint8Array | undefined;
  /** Where the delay of the last frame written sits, so a frame with nothing new can lengthen it instead. */
  let delayAt = -1;
  let delay = 0;
  for (const frame of frames) {
    const indices = new Uint8Array(count);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        const nudge = (BAYER[(y & 3) * 4 + (x & 3)]! - 7.5) * 0.7;
        indices[i] = closest(
          clamp(frame.pixels[i * 4]! + nudge),
          clamp(frame.pixels[i * 4 + 1]! + nudge),
          clamp(frame.pixels[i * 4 + 2]! + nudge),
        );
      }
    }

    // Only the part that changed is kept, and inside it what did not change is left clear.
    let left = 0;
    let top = 0;
    let right = width - 1;
    let bottom = height - 1;
    if (shown) {
      left = width;
      top = height;
      right = -1;
      bottom = -1;
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (indices[y * width + x] === shown[y * width + x]) continue;
          if (x < left) left = x;
          if (x > right) right = x;
          if (y < top) top = y;
          if (y > bottom) bottom = y;
        }
      }
      if (right < 0) {
        // Nothing new: the frame before stays up that much longer.
        delay += frame.delay;
        const ticks = Math.min(65535, Math.round(delay / 10));
        bytes[delayAt] = ticks & 255;
        bytes[delayAt + 1] = (ticks >> 8) & 255;
        continue;
      }
    }
    const w = right - left + 1;
    const h = bottom - top + 1;
    const part = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (top + y) * width + left + x;
        part[y * w + x] = shown && indices[i] === shown[i] ? CLEAR_INDEX : indices[i]!;
      }
    }

    delay = frame.delay;
    bytes.push(0x21, 0xf9, 4, shown ? 0x05 : 0x04); // leave it in place; clear colour in use after the first
    delayAt = bytes.length;
    word(Math.min(65535, Math.round(delay / 10)));
    bytes.push(CLEAR_INDEX, 0);
    bytes.push(0x2c);
    word(left);
    word(top);
    word(w);
    word(h);
    bytes.push(0);
    const packed = lzw(part);
    for (let i = 0; i < packed.length; i++) bytes.push(packed[i]!);
    shown = indices;
  }
  bytes.push(0x3b);
  return Uint8Array.from(bytes);
}
