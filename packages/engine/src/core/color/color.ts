import { formatHex, modeLrgb, modeOklab, modeOklch, modeRgb, parse, useMode } from 'culori/fn';
import type { Rng } from '../random/rng';

/** sRGB colour, each channel in [0, 1]. */
export type Rgb = readonly [r: number, g: number, b: number];

/*
 * Only the colour spaces used here are brought in (the library's main entry
 * registers all thirty of them). sRGB also brings the parsers for hex, named
 * and rgb() colours; linear RGB and OKLab are the steps between sRGB and OKLCH.
 */
useMode(modeLrgb);
useMode(modeOklab);
const toRgb = useMode(modeRgb);
const toOklch = useMode(modeOklch);

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

export function parseColor(input: string): Rgb {
  const parsed = parse(input);
  if (!parsed) throw new Error(`Unrecognised colour: "${input}"`);
  const c = toRgb(parsed);
  return [clamp01(c.r), clamp01(c.g), clamp01(c.b)];
}

export interface ColorAdjustment {
  /** Multiplies perceptual lightness. */
  lightness?: number;
  /** Multiplies chroma (colourfulness). */
  chroma?: number;
  /** Degrees added to hue. */
  hue?: number;
}

/** Adjust a colour in OKLCH, where equal steps look equal to the eye. */
export function adjustColor(color: Rgb, change: ColorAdjustment): Rgb {
  const lch = toOklch({ mode: 'rgb', r: color[0], g: color[1], b: color[2] });
  const out = toRgb({
    mode: 'oklch',
    l: clamp01(lch.l * (change.lightness ?? 1)),
    c: Math.max(0, lch.c * (change.chroma ?? 1)),
    h: (lch.h ?? 0) + (change.hue ?? 0),
  });
  return [clamp01(out.r), clamp01(out.g), clamp01(out.b)];
}

/** `#rrggbb`, for when a colour worked out in code has to be stored as a `ColorRef`. */
export function toHex(color: Rgb): string {
  return formatHex({ mode: 'rgb', r: color[0], g: color[1], b: color[2] });
}

/** Straight blend of two colours; `t` of 0 is all `a`, 1 is all `b`. */
export function mixColor(a: Rgb, b: Rgb, t: number): Rgb {
  const k = clamp01(t);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

/**
 * The same colour in shadow (`steps` below 0) or in light (above 0), the way
 * painters and pixel artists mix it: shadows go darker, richer and towards
 * violet; highlights go paler and towards yellow. One step is one clearly
 * distinct shade.
 */
export function toneColor(color: Rgb, steps: number): Rgb {
  const lch = toOklch({ mode: 'rgb', r: color[0], g: color[1], b: color[2] });
  const target = steps < 0 ? 285 : 95;
  const hue = lch.h ?? target;
  const away = ((target - hue + 540) % 360) - 180; // shortest way round, signed
  const turn = Math.sign(away) * Math.min(Math.abs(away), 11 * Math.abs(steps));
  const out = toRgb({
    mode: 'oklch',
    l: clamp01(lch.l + 0.085 * steps),
    c: Math.max(0, lch.c * (1 - 0.07 * steps)),
    h: hue + turn,
  });
  return [clamp01(out.r), clamp01(out.g), clamp01(out.b)];
}

/**
 * A slightly different version of a colour, the way two strokes from the same
 * crayon never match exactly. `amount` of 1 is a clearly visible difference.
 */
export function jitterColor(color: Rgb, rng: Rng, amount: number): Rgb {
  return adjustColor(color, {
    lightness: 1 + rng.normal(0, 0.035) * amount,
    chroma: 1 + rng.normal(0, 0.05) * amount,
    hue: rng.normal(0, 3.5) * amount,
  });
}
