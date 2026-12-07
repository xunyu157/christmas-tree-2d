import { mixColor, parseColor, toHex, toneColor, type Rgb } from '../../core/color/color';
import { resolveColor } from '../../core/color/palette';
import type { Stroke, StrokePoint } from '../../core/document/types';
import { boundsOf, centerOf, crossingsAtY } from '../../core/math/polygon';
import { clamp } from '../../core/math/vec';
import type { ParamSchema } from '../../core/plugin/params';
import { defineBrush, type PigmentRibbon, type SurfaceFinish } from '../../core/plugin/types';
import { createNoise } from '../../core/random/noise';

const params = {
  pixelSize: {
    type: 'number',
    label: { zh: '像素大小', en: 'Pixel size' },
    default: 5,
    min: 3,
    max: 12,
    step: 1,
  },
  shading: {
    type: 'number',
    label: { zh: '明暗对比', en: 'Shading' },
    default: 0.7,
    min: 0,
    max: 1,
    step: 0.01,
  },
  dither: {
    type: 'number',
    label: { zh: '抖色过渡', en: 'Dithering' },
    default: 0.6,
    min: 0,
    max: 1,
    step: 0.01,
  },
  lights: {
    type: 'number',
    label: { zh: '灯光亮度', en: 'Light strength' },
    default: 1,
    min: 0,
    max: 1.5,
    step: 0.01,
  },
} satisfies ParamSchema;

/** Flat, fully opaque colour that ignores the paper: what a screen pixel is. */
const FLAT: SurfaceFinish = { grain: 0, gain: 1, body: 1, opacity: 1 };

/** A stroke this brush makes for itself: a pool of light rather than squares. */
const GLOW = 'pixel:glow';

/** Time to place one square when filling an area, in ms. */
const MS_PER_PIXEL = 0.35;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** Ordered-dither threshold for a square of the grid, in (0, 1). */
const bayer = (i: number, j: number): number =>
  (BAYER[(((i % 4) + 4) % 4) + (((j % 4) + 4) % 4) * 4]! + 0.5) / 16;

interface Cell {
  i: number;
  j: number;
  t: number;
}

/**
 * The squares a stroke passes through, as a pixel artist would place them:
 * one square wide, touching corner to corner on diagonals, never doubling up
 * into an L where the line turns.
 */
function cellsAlong(points: readonly StrokePoint[], size: number): Cell[] {
  const visited: Cell[] = [];
  for (const [x, y, , t] of points) {
    const i = Math.floor(x / size);
    const j = Math.floor(y / size);
    const last = visited[visited.length - 1];
    if (last && last.i === i && last.j === j) continue;
    if (last) {
      // Points further apart than one square: bridge the gap in a straight line.
      const gap = Math.max(Math.abs(i - last.i), Math.abs(j - last.j));
      for (let s = 1; s < gap; s++) {
        visited.push({
          i: Math.round(last.i + ((i - last.i) * s) / gap),
          j: Math.round(last.j + ((j - last.j) * s) / gap),
          t: last.t + ((t - last.t) * s) / gap,
        });
      }
    }
    visited.push({ i, j, t });
  }

  const cells: Cell[] = [];
  for (let k = 0; k < visited.length; k++) {
    const before = cells[cells.length - 1];
    const here = visited[k]!;
    const after = visited[k + 1];
    const corner =
      before !== undefined &&
      after !== undefined &&
      (before.i === here.i || before.j === here.j) &&
      (after.i === here.i || after.j === here.j) &&
      before.i !== after.i &&
      before.j !== after.j;
    if (!corner) cells.push(here);
  }
  return cells;
}

/** One filled square of the grid, as a drawing instruction. */
function square(
  layer: 'line' | 'paint',
  cell: Cell,
  size: number,
  color: Rgb,
  seed: number,
): PigmentRibbon {
  const point = {
    x: (cell.i + 0.5) * size,
    y: (cell.j + 0.5) * size,
    halfWidth: size / 2,
    flow: 1,
    t: cell.t,
  };
  return {
    layer,
    points: [point, { ...point }],
    material: { color, softness: 0, roughness: 0, streak: 0 },
    seed,
  };
}

/** A soft pool of light. The renderer bands and dithers it to fit the grid. */
function pool(
  x: number,
  y: number,
  radius: number,
  color: Rgb,
  strength: number,
  t: number,
  seed: number,
): PigmentRibbon {
  const point = { x, y, halfWidth: radius, flow: clamp(strength, 0, 1), t };
  return {
    layer: 'glow',
    points: [point, { ...point, t: t + 40 }],
    material: { color, softness: 1, roughness: 0, streak: 0 },
    seed,
  };
}

/**
 * Pixel art: everything snaps to a grid of squares. Outlines are one square
 * wide in a darker shade of what they enclose, areas are shaded with a short
 * ramp of colours blended by ordered dithering, and lights glow in bands.
 */
export const pixel = defineBrush({
  id: 'pixel',
  label: { zh: '像素', en: 'Pixel art' },
  params,
  // The grid does the "drawing"; the hand itself is perfectly steady.
  hand: {
    wobble: 0,
    bow: 0,
    overshoot: 0,
    rounding: 0,
    taper: 0,
    pressureJitter: 0,
    cornerSlowdown: 0.2,
    speed: 2400,
  },

  surface: (p) => ({ line: FLAT, paint: FLAT, pixel: p.pixelSize, boil: 0 }),

  layout(stroke, { params: p, palette }) {
    const size = p.pixelSize;
    const base = resolveColor(stroke.color, palette);
    const first = stroke.points[0];
    const last = stroke.points[stroke.points.length - 1];
    if (!first || !last) return [];

    if (stroke.role === 'fill') {
      if (stroke.part === GLOW) {
        return [pool(first[0], first[1], stroke.size, base, first[2] * p.lights, 0, stroke.seed)];
      }
      // A run of same-coloured squares along one row of the grid.
      return [
        {
          layer: 'paint',
          points: [
            { x: first[0], y: first[1], halfWidth: size / 2, flow: 1, t: first[3] },
            { x: last[0], y: last[1], halfWidth: size / 2, flow: 1, t: last[3] },
          ],
          material: { color: base, softness: 0, roughness: 0, streak: 0 },
          seed: stroke.seed,
        },
      ];
    }

    const cells = cellsAlong(stroke.points, size);

    if (stroke.part === 'snow') {
      // Far flakes are small and dim, near ones bright.
      const near = clamp((stroke.size - 1.1) / 3.4, 0, 1);
      const color = mixColor(parseColor(palette.paper), base, 0.45 + 0.55 * near);
      const cell = { ...cells[0]!, t: 0 };
      const flake = [square('line', cell, size, color, stroke.seed)];
      if (near > 0.6) flake.push(square('line', { ...cell, i: cell.i + 1 }, size, color, stroke.seed));
      // Give the scheduler something to pace by: flakes land one after another.
      flake[0]!.points[1]!.t = 10;
      return flake;
    }

    if (stroke.part === 'garland') {
      // A string of fairy lights: every other square is a bulb, every other
      // bulb is caught mid-twinkle, and now and then one flares into a sparkle.
      const ribbons: PigmentRibbon[] = [];
      const bulb = toneColor(base, 0.8);
      const flare = toneColor(base, 2.6);
      cells.forEach((cell, k) => {
        if (k % 2 !== 0) return;
        ribbons.push(square('line', cell, size, bulb, stroke.seed + k));
        if (k % 4 === 0) {
          const x = (cell.i + 0.5) * size;
          const y = (cell.j + 0.5) * size;
          ribbons.push(pool(x, y, size * 2.6, base, 0.55 * p.lights, cell.t, stroke.seed + k));
        }
        if (k % 16 === 8) {
          for (const [di, dj] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const arm = { i: cell.i + di, j: cell.j + dj, t: cell.t };
            ribbons.push(square('line', arm, size, flare, stroke.seed + k));
          }
        }
      });
      return ribbons;
    }

    const color = stroke.color === 'ink' ? parseColor(palette.ink) : toneColor(base, -2.4);
    return cells.map((cell, k) => square('line', cell, size, color, stroke.seed + k));
  },

  fill(region, { params: p, palette, rng }) {
    const outer = region.rings[0];
    if (!outer || outer.length < 3) return [];
    const size = p.pixelSize;
    const box = boundsOf(outer);
    const width = Math.max(size, box.maxX - box.minX);
    const height = Math.max(size, box.maxY - box.minY);
    const base = resolveColor(region.color, palette);

    // Four shades, from deep shadow to highlight, and a fifth colour for snow.
    const contrast = 0.35 + 0.9 * p.shading;
    const ramp = [-1.9, -0.75, 0.25, 1.25].map((step) => toHex(toneColor(base, step * contrast)));
    const SNOW = ramp.length;
    ramp.push(toHex(resolveColor('snow', { ...palette, snow: palette.snow ?? '#ffffff' })));

    const foliage = region.part === 'foliage';
    const ground = region.part === 'ground';
    const noise = createNoise(rng.seed);
    // Small shapes read better with clean bands than with dither speckle, and
    // foliage gets its texture from clumps of needles rather than from dither.
    const dither = p.dither * (width < size * 9 ? 0.35 : foliage ? 0.55 : 1);

    const strokes: Stroke[] = [];
    let count = 0;
    const run = (level: number, from: number, to: number, j: number): void => {
      const y = (j + 0.5) * size;
      const stroke: Stroke = {
        role: 'fill',
        color: ramp[level]!,
        size,
        seed: (rng.seed + count++) >>> 0,
        points: [
          [(from + 0.5) * size, y, 1, 0],
          [(to + 0.5) * size, y, 1, (to - from + 1) * MS_PER_PIXEL],
        ],
      };
      if (region.part) stroke.part = region.part;
      strokes.push(stroke);
    };

    for (let j = Math.floor(box.minY / size); j <= Math.floor(box.maxY / size); j++) {
      const y = (j + 0.5) * size;
      const crossings = region.rings.flatMap((ring) => crossingsAtY(ring, y)).sort((a, b) => a - b);
      const v = (y - box.minY) / height;
      // Snow settles along the sloping edge of a bough, deepest at the tip and
      // never evenly: it thins out and breaks off from row to row.
      const lump = noise(j * 0.45, 91);
      const deepest = foliage ? (v > 0.72 ? 3 : v > 0.38 ? 2 : 0) : 0;
      const drift = Math.max(0, deepest - (lump > 0.3 ? 2 : lump > -0.2 ? 1 : 0));
      const leftEdge = Math.ceil(crossings[0]! / size - 0.5);
      const rightEdge = Math.floor(crossings[crossings.length - 1]! / size - 0.5);

      for (let k = 0; k + 1 < crossings.length; k += 2) {
        const from = Math.ceil(crossings[k]! / size - 0.5);
        const to = Math.floor(crossings[k + 1]! / size - 0.5);
        let start = from;
        let current = -1;
        for (let i = from; i <= to; i++) {
          const u = ((i + 0.5) * size - box.minX) / width;
          const grain = noise((i * size) / 34, (j * size) / 22);
          const fine = noise((i * size) / 11, (j * size) / 8 + 40);
          let light: number;
          if (foliage) {
            // Each tier sits in the shadow of the one above and catches the
            // light towards its tips; the noise breaks it into clumps of needles.
            light = 0.36 + 0.42 * (v - 0.25) + 0.2 * (0.5 - u) + 0.2 * grain + 0.13 * fine;
          } else if (ground) {
            // Bright along the crest, sinking into shadow below.
            light = 0.95 - 0.75 * v + 0.12 * grain;
          } else {
            // Anything else is lit from the upper left like a little solid.
            light = 0.52 + 0.55 * (0.5 - u) + 0.6 * (0.5 - v);
          }
          const snowy = drift > 0 && (i - leftEdge < drift || rightEdge - i < drift);
          const level = snowy
            ? SNOW
            : clamp(Math.floor(light * 4 + (bayer(i, j) - 0.5) * dither * 1.5), 0, 3);
          if (level !== current) {
            if (current >= 0) run(current, start, i - 1, j);
            current = level;
            start = i;
          }
        }
        if (current >= 0) run(current, start, to, j);
      }
    }

    // The star gives off light.
    if (region.part === 'star') {
      const c = centerOf(outer);
      strokes.push({
        role: 'fill',
        color: region.color,
        size: width * 1.15,
        seed: (rng.seed + count++) >>> 0,
        part: GLOW,
        points: [
          [c.x, c.y, 0.7, 0],
          [c.x, c.y, 0.7, 60],
        ],
      });
    }
    return strokes;
  },
});
