import { adjustColor, jitterColor, parseColor } from '../../core/color/color';
import { resolveColor } from '../../core/color/palette';
import { polygonArea } from '../../core/math/polygon';
import { clamp } from '../../core/math/vec';
import type { ParamSchema } from '../../core/plugin/params';
import { defineBrush, type RibbonPoint } from '../../core/plugin/types';
import { hatchRegion } from '../../core/stroke/hatch';
import { humanize, type HandOptions } from '../../core/stroke/humanize';

const params = {
  lineWidth: {
    type: 'number',
    label: { zh: '线条粗细', en: 'Line weight' },
    default: 1,
    min: 0.5,
    max: 2.5,
    step: 0.05,
  },
  fillWidth: {
    type: 'number',
    label: { zh: '蜡笔粗细', en: 'Crayon width' },
    default: 14,
    min: 8,
    max: 26,
    step: 1,
  },
  pressure: {
    type: 'number',
    label: { zh: '涂色力度', en: 'Colouring pressure' },
    default: 0.7,
    min: 0.3,
    max: 1,
    step: 0.01,
  },
  outside: {
    type: 'number',
    label: { zh: '涂出界', en: 'Outside the lines' },
    default: 0.04,
    min: 0,
    max: 0.5,
    step: 0.01,
  },
  colorVariation: {
    type: 'number',
    label: { zh: '颜色变化', en: 'Colour variation' },
    default: 0.6,
    min: 0,
    max: 1,
    step: 0.01,
  },
} satisfies ParamSchema;

/**
 * Wax crayon: waxy pigment that only catches the raised tooth of the paper,
 * thick wobbly outlines in a darker shade, and colouring done in overlapping
 * back-and-forth scribbles that leave the paper showing through.
 */
export const crayon = defineBrush({
  id: 'crayon',
  label: { zh: '蜡笔', en: 'Crayon' },
  params,
  hand: {
    wobble: 1.5,
    wobbleLength: 90,
    overshoot: 4,
    pressureJitter: 0.2,
    taper: 0.55,
    rounding: 3,
    speed: 760,
  },

  surface: () => ({
    line: { grain: 1, gain: 1.25, body: 0.75, opacity: 0.96 },
    paint: { grain: 1, gain: 1.15, body: 0.6, opacity: 0.95 },
  }),

  layout(stroke, { params: p, palette, rng }) {
    const base = resolveColor(stroke.color, palette);

    if (stroke.role === 'line') {
      // Outlines are drawn with a darker crayon of the same family.
      const color =
        stroke.color === 'ink'
          ? parseColor(palette.ink)
          : jitterColor(adjustColor(base, { lightness: 0.68, chroma: 1.08 }), rng, 0.3);
      const points: RibbonPoint[] = stroke.points.map(([x, y, pressure, t]) => ({
        x,
        y,
        halfWidth: stroke.size * 0.95 * p.lineWidth * (0.7 + 0.45 * pressure),
        flow: clamp(0.35 + 0.75 * pressure, 0, 1),
        t,
      }));
      return [
        {
          layer: 'line',
          points,
          material: { color, softness: 0.5, roughness: 0.3, streak: 0.5 },
          seed: stroke.seed,
        },
      ];
    }

    const color = jitterColor(base, rng, p.colorVariation);
    const points: RibbonPoint[] = stroke.points.map(([x, y, pressure, t]) => ({
      x,
      y,
      halfWidth: (stroke.size / 2) * (0.8 + 0.3 * pressure),
      flow: clamp(p.pressure * (0.55 + 0.6 * pressure), 0, 1),
      t,
    }));
    return [
      {
        layer: 'paint',
        points,
        material: { color, softness: 0.65, roughness: 0.25, streak: 0.6 },
        seed: stroke.seed,
      },
    ];
  },

  fill(region, { params: p, rng, hand }) {
    const outer = region.rings[0];
    if (!outer) return [];
    const width = clamp(Math.sqrt(polygonArea(outer)) * 0.06, 8, p.fillWidth);
    const scribbles = hatchRegion(
      region.rings,
      {
        // Mostly the "/" slant of a right hand, with some variety between shapes.
        angle: rng.range(-1.0, -0.4),
        // Close, even strokes: careful colouring rather than a quick scribble.
        spacing: width * 0.33,
        spacingJitter: 0.22,
        inset: width * 0.1,
        insetJitter: width * 0.2,
        clearance: width * 0.3,
        overshootChance: p.outside,
        overshoot: width * 0.5,
        minLength: 2,
        minRun: 5,
        maxRun: 13,
      },
      rng.fork('hatch'),
    );
    const fillHand: HandOptions = {
      ...hand,
      speed: 5200,
      wobble: 1,
      wobbleLength: 40,
      overshoot: 3,
      taper: 0.4,
      pressure: 0.78,
      pressureJitter: 0.3,
      rounding: 2,
      cornerSlowdown: 0.25,
      bow: 0.004,
    };
    return scribbles.map((points, i) =>
      humanize(
        { points, color: region.color, size: width, part: region.part },
        'fill',
        rng.fork(i),
        fillHand,
      ),
    );
  },
});
