import { circlePoints } from '../../core/math/polygon';
import type { Vec2 } from '../../core/math/vec';
import { defineSticker, type PathSpec, type StickerContext } from '../../core/plugin/types';

/** Points given as fractions of the sticker's size, placed round its centre and nudged a little off true. */
function place(ctx: StickerContext, points: readonly (readonly [number, number])[]): Vec2[] {
  const wobble = ctx.size * 0.018;
  return points.map(([x, y]) => ({
    x: ctx.at.x + x * ctx.size + ctx.rng.normal(0, wobble),
    y: ctx.at.y + y * ctx.size + ctx.rng.normal(0, wobble),
  }));
}

/** Round the corners of a closed shape by cutting each one off, `times` over. */
function rounded(points: readonly Vec2[], times = 2): Vec2[] {
  let ring = [...points];
  for (let n = 0; n < times; n++) {
    const next: Vec2[] = [];
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length]!;
      next.push({ x: p.x * 0.75 + q.x * 0.25, y: p.y * 0.75 + q.y * 0.25 }, { x: p.x * 0.25 + q.x * 0.75, y: p.y * 0.25 + q.y * 0.75 });
    });
    ring = next;
  }
  return ring;
}

const outline = (points: Vec2[], part: string, size: number): PathSpec => ({
  points,
  closed: true,
  color: 'ink',
  size: Math.max(2, size * 0.06),
  part,
});

/** A light: one round bauble. A painter makes it glow; a crayon colours it in. */
export const lightSticker = defineSticker({
  id: 'light',
  label: { zh: '光球', en: 'Light' },
  color: '#fffaf0',
  size: 26,
  reacts: 'light',
  shape(ctx) {
    const ring = circlePoints(ctx.at, ctx.size / 2, 20, ctx.rng.range(0, Math.PI * 2));
    return {
      frame: [],
      details: [
        {
          points: circlePoints(ctx.at, ctx.size / 2, 8, ctx.rng.range(0, Math.PI * 2)),
          closed: true,
          curve: true,
          color: ctx.color,
          size: 3.4,
          part: 'ornament',
        },
      ],
      fills: [{ rings: [ring], color: ctx.color, part: 'ornament' }],
    };
  },
});

/** A small star to tuck among the boughs. */
export const starSticker = defineSticker({
  id: 'star',
  label: { zh: '小星星', en: 'Little star' },
  color: 'star',
  size: 58,
  reacts: 'star',
  shape(ctx) {
    const tilt = -Math.PI / 2 + ctx.rng.normal(0, 0.12);
    const star: Vec2[] = [];
    for (let i = 0; i < 10; i++) {
      const radius = (ctx.size / 2) * (i % 2 === 0 ? 1 : 0.5) * (1 + ctx.rng.normal(0, 0.04));
      const angle = tilt + (i * Math.PI) / 5;
      star.push({ x: ctx.at.x + Math.cos(angle) * radius, y: ctx.at.y + Math.sin(angle) * radius });
    }
    return {
      frame: [{ points: star, closed: true, color: ctx.color, size: 3, part: 'charm' }],
      details: [],
      fills: [{ rings: [star], color: ctx.color, part: 'charm' }],
    };
  },
});

/** A ribbon bow: two loops, two tails and a knot. */
export const bowSticker = defineSticker({
  id: 'bow',
  label: { zh: '蝴蝶结', en: 'Bow' },
  color: '#f08fb8',
  size: 86,
  shape(ctx) {
    const part = 'bow';
    const loop = (side: 1 | -1): Vec2[] =>
      rounded(
        place(ctx, [
          [side * 0.02, -0.03],
          [side * 0.22, -0.24],
          [side * 0.5, -0.3],
          [side * 0.54, -0.02],
          [side * 0.48, 0.25],
          [side * 0.2, 0.17],
          [side * 0.02, 0.04],
        ]),
        1,
      );
    const tail = (side: 1 | -1): Vec2[] =>
      place(ctx, [
        [side * 0.02, 0.04],
        [side * 0.14, 0.08],
        [side * 0.32, 0.46],
        [side * 0.2, 0.4],
        [side * 0.12, 0.48],
      ]);
    const knot = circlePoints(ctx.at, ctx.size * 0.1, 10);
    const shapes = [tail(-1), tail(1), loop(-1), loop(1), knot];
    return {
      frame: shapes.map((points) => outline(points, part, ctx.size)),
      details: [],
      fills: shapes.map((ring) => ({ rings: [ring], color: ctx.color, part })),
    };
  },
});

/** A bell with its clapper showing. */
export const bellSticker = defineSticker({
  id: 'bell',
  label: { zh: '铃铛', en: 'Bell' },
  color: '#f2c867',
  size: 76,
  shape(ctx) {
    const part = 'bell';
    // One side of the bell from crown to lip; the other mirrors it.
    const half: [number, number][] = [
      [0.07, -0.36],
      [0.17, -0.3],
      [0.23, -0.16],
      [0.25, 0.0],
      [0.3, 0.12],
      [0.42, 0.2],
    ];
    const dome = rounded(
      place(ctx, [...half, [0.42, 0.24], [-0.42, 0.24], ...half.map(([x, y]): [number, number] => [-x, y]).reverse()]),
      1,
    );
    // The lip: a band that stands a little proud of the dome all the way round.
    const lip = rounded(
      place(ctx, [
        [-0.49, 0.2],
        [0.49, 0.2],
        [0.5, 0.31],
        [-0.5, 0.31],
      ]),
      1,
    );
    const ring = circlePoints({ x: ctx.at.x, y: ctx.at.y - ctx.size * 0.42 }, ctx.size * 0.085, 12);
    const clapper = circlePoints({ x: ctx.at.x, y: ctx.at.y + ctx.size * 0.38 }, ctx.size * 0.095, 12);
    const shapes = [ring, clapper, dome, lip];
    return {
      frame: shapes.map((points) => outline(points, part, ctx.size)),
      details: [],
      fills: [
        { rings: [ring], color: ctx.color, part },
        { rings: [clapper], color: ctx.color, part },
        { rings: [dome], color: ctx.color, part },
        { rings: [lip], color: 'star', part },
      ],
    };
  },
});

/** A wrapped present, tied with a ribbon. */
export const giftSticker = defineSticker({
  id: 'gift',
  label: { zh: '礼物', en: 'Gift' },
  color: '#9db8f2',
  size: 84,
  shape(ctx) {
    const part = 'gift';
    const box = place(ctx, [
      [-0.38, -0.2],
      [0.38, -0.2],
      [0.38, 0.42],
      [-0.38, 0.42],
    ]);
    const lid = place(ctx, [
      [-0.45, -0.38],
      [0.45, -0.38],
      [0.45, -0.18],
      [-0.45, -0.18],
    ]);
    const band = place(ctx, [
      [-0.08, -0.38],
      [0.08, -0.38],
      [0.08, 0.42],
      [-0.08, 0.42],
    ]);
    return {
      frame: [outline(box, part, ctx.size), outline(lid, part, ctx.size)],
      details: [],
      fills: [
        { rings: [box], color: ctx.color, part },
        { rings: [lid], color: ctx.color, part },
        { rings: [band], color: 'star', part },
      ],
    };
  },
});

export const builtinStickers = [lightSticker, starSticker, bowSticker, bellSticker, giftSticker] as const;
