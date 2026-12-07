import { jitterColor, parseColor } from '../../core/color/color';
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
    label: { zh: '涂色笔宽', en: 'Marker width' },
    default: 22,
    min: 10,
    max: 40,
    step: 1,
  },
  fillOpacity: {
    type: 'number',
    label: { zh: '涂色浓度', en: 'Ink strength' },
    default: 0.7,
    min: 0.3,
    max: 1,
    step: 0.01,
  },
  colorVariation: {
    type: 'number',
    label: { zh: '颜色变化', en: 'Colour variation' },
    default: 0.5,
    min: 0,
    max: 1,
    step: 0.01,
  },
} satisfies ParamSchema;

/**
 * Fineliner outlines with marker colouring: crisp dark lines, flat translucent
 * colour laid down in wide bands that darken where they overlap.
 */
export const marker = defineBrush({
  id: 'marker',
  label: { zh: '线稿马克笔', en: 'Ink & marker' },
  params,
  hand: { wobble: 1.3, taper: 0.7 },

  surface: () => ({
    line: { grain: 0.18, gain: 1.6, body: 0, opacity: 1 },
    paint: { grain: 0.1, gain: 1.4, body: 0, opacity: 1 },
  }),

  layout(stroke, { params: p, palette, rng }) {
    if (stroke.role === 'line') {
      const points: RibbonPoint[] = stroke.points.map(([x, y, pressure, t]) => ({
        x,
        y,
        halfWidth: stroke.size * 0.42 * p.lineWidth * (0.6 + 0.55 * pressure),
        flow: 1,
        t,
      }));
      return [
        {
          layer: 'line',
          points,
          material: { color: parseColor(palette.ink), softness: 0, roughness: 0.18, streak: 0.08 },
          seed: stroke.seed,
        },
      ];
    }

    const color = jitterColor(resolveColor(stroke.color, palette), rng, p.colorVariation * 0.6);
    const points: RibbonPoint[] = stroke.points.map(([x, y, pressure, t]) => ({
      x,
      y,
      halfWidth: (stroke.size / 2) * (0.94 + 0.08 * pressure),
      flow: p.fillOpacity * (0.92 + 0.1 * pressure),
      t,
    }));
    return [
      {
        layer: 'paint',
        points,
        material: { color, softness: 0.04, roughness: 0.06, streak: 0.3 },
        seed: stroke.seed,
      },
    ];
  },

  fill(region, { params: p, rng, hand }) {
    const outer = region.rings[0];
    if (!outer) return [];
    // A small shape gets a finer tip, as if the artist switched to the thin end.
    const width = clamp(Math.sqrt(polygonArea(outer)) * 0.075, 7, p.fillWidth);
    const scribbles = hatchRegion(
      region.rings,
      {
        angle: rng.range(-0.75, -0.35),
        spacing: width * 0.8,
        spacingJitter: 0.12,
        inset: 1,
        insetJitter: 2,
        clearance: width * 0.42,
        overshootChance: 0.04,
        overshoot: 3,
        minLength: width * 0.3,
        // One pass per stroke: a wide tip dragged round a hairpin turn smears.
        minRun: 1,
        maxRun: 1,
      },
      rng.fork('hatch'),
    );
    const fillHand: HandOptions = {
      ...hand,
      speed: 2200,
      wobble: 0.8,
      overshoot: 2,
      taper: 0.25,
      pressure: 0.9,
      rounding: 1,
      cornerSlowdown: 0.35,
      bow: 0.003,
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
