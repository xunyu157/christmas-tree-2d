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

const CREAM = '#fffaf0';

/** A candy cane: a white crook wound with stripes of its colour. */
export const caneSticker = defineSticker({
  id: 'cane',
  label: { zh: '拐杖糖', en: 'Candy cane' },
  color: '#e0465a',
  size: 92,
  shape(ctx) {
    const part = 'charm';
    // The middle of the stick, foot to tip: straight up, then over in a half circle and a little way down.
    const spine: [number, number][] = [];
    for (let i = 0; i <= 6; i++) spine.push([0.14, 0.46 - (i / 6) * 0.6]);
    for (let i = 1; i <= 8; i++) {
      const a = (i / 8) * Math.PI;
      spine.push([-0.06 + Math.cos(a) * 0.2, -0.14 - Math.sin(a) * 0.2]);
    }
    spine.push([-0.26, -0.06]);
    const half = 0.075;
    const side = (i: number, way: 1 | -1): [number, number] => {
      const [x, y] = spine[i]!;
      const [ax, ay] = spine[Math.max(0, i - 1)]!;
      const [bx, by] = spine[Math.min(spine.length - 1, i + 1)]!;
      const length = Math.hypot(bx - ax, by - ay) || 1;
      return [x - ((by - ay) / length) * half * way, y + ((bx - ax) / length) * half * way];
    };
    const stick = place(ctx, [...spine.map((_, i) => side(i, 1)), ...spine.map((_, i) => side(i, -1)).reverse()]);
    // Stripes: every other stretch of the stick, cut on the slant.
    const stripes: Vec2[][] = [];
    for (let i = 1; i + 2 < spine.length; i += 2) {
      stripes.push(place(ctx, [side(i, 1), side(i + 1, 1), side(i + 2, -1), side(i + 1, -1)]));
    }
    return {
      frame: [outline(stick, part, ctx.size)],
      details: [],
      fills: [{ rings: [stick], color: CREAM, part }, ...stripes.map((ring) => ({ rings: [ring], color: ctx.color, part }))],
    };
  },
});

/** A stocking with a white cuff, toe and heel. */
export const stockingSticker = defineSticker({
  id: 'stocking',
  label: { zh: '圣诞袜', en: 'Stocking' },
  color: '#d8404f',
  size: 88,
  shape(ctx) {
    const part = 'charm';
    // The leg comes straight down, the foot goes off to the left.
    const sock = rounded(
      place(ctx, [
        [-0.14, -0.3],
        [0.2, -0.3],
        [0.21, 0.14],
        [0.24, 0.3],
        [0.14, 0.46],
        [-0.3, 0.47],
        [-0.47, 0.4],
        [-0.46, 0.22],
        [-0.3, 0.13],
        [-0.14, 0.08],
      ]),
      1,
    );
    const cuff = rounded(
      place(ctx, [
        [-0.22, -0.47],
        [0.28, -0.47],
        [0.29, -0.27],
        [-0.22, -0.27],
      ]),
      1,
    );
    // The whole front of the foot, and the corner under the leg: big enough for a loaded brush.
    const toe = rounded(
      place(ctx, [
        [-0.26, 0.13],
        [-0.22, 0.46],
        [-0.34, 0.46],
        [-0.46, 0.39],
        [-0.45, 0.23],
        [-0.33, 0.15],
      ]),
      1,
    );
    const heel = rounded(
      place(ctx, [
        [0.0, 0.22],
        [0.22, 0.2],
        [0.23, 0.31],
        [0.13, 0.45],
        [-0.02, 0.45],
      ]),
      1,
    );
    return {
      frame: [outline(sock, part, ctx.size), outline(cuff, part, ctx.size)],
      details: [],
      fills: [
        { rings: [sock], color: ctx.color, part },
        { rings: [toe], color: CREAM, part },
        { rings: [heel], color: CREAM, part },
        { rings: [cuff], color: CREAM, part },
      ],
    };
  },
});

/** A gingerbread man with icing buttons. */
export const gingerbreadSticker = defineSticker({
  id: 'gingerbread',
  label: { zh: '姜饼人', en: 'Gingerbread man' },
  color: '#c98a52',
  size: 92,
  shape(ctx) {
    const part = 'figure';
    const side: [number, number][] = [
      [0.07, -0.16],
      [0.36, -0.2],
      [0.42, -0.08],
      [0.14, 0.0],
      [0.14, 0.12],
      [0.3, 0.4],
      [0.16, 0.48],
      [0.0, 0.24],
    ];
    const body = rounded(place(ctx, [...side, ...side.slice(0, -1).map(([x, y]): [number, number] => [-x, y]).reverse()]), 2);
    const head = circlePoints({ x: ctx.at.x, y: ctx.at.y - ctx.size * 0.3 }, ctx.size * 0.17, 16);
    const dot = (x: number, y: number, r: number): Vec2[] => circlePoints({ x: ctx.at.x + x * ctx.size, y: ctx.at.y + y * ctx.size }, ctx.size * r, 8);
    const icing = [dot(0, -0.05, 0.035), dot(0, 0.08, 0.035), dot(-0.065, -0.33, 0.026), dot(0.065, -0.33, 0.026)];
    return {
      frame: [outline(body, part, ctx.size), outline(head, part, ctx.size)],
      details: [],
      fills: [
        { rings: [body], color: ctx.color, part },
        { rings: [head], color: ctx.color, part },
        ...icing.map((ring) => ({ rings: [ring], color: CREAM, part: 'charm' })),
      ],
    };
  },
});

/** A bar from `a` to `b`, `half` wide to either side, in fractions of the sticker's size. */
const bar = (a: readonly [number, number], b: readonly [number, number], half: number): [number, number][] => {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const nx = (-(b[1] - a[1]) / length) * half;
  const ny = ((b[0] - a[0]) / length) * half;
  return [
    [a[0] + nx, a[1] + ny],
    [b[0] + nx, b[1] + ny],
    [b[0] - nx, b[1] - ny],
    [a[0] - nx, a[1] - ny],
  ];
};

/** A snowflake: six arms, each with a pair of barbs, round a small hub. */
export const snowflakeSticker = defineSticker({
  id: 'snowflake',
  label: { zh: '雪花', en: 'Snowflake' },
  color: '#eaf3ff',
  size: 84,
  shape(ctx) {
    const part = 'charm';
    const tilt = ctx.rng.range(0, Math.PI / 3);
    const way = (angle: number, r: number): [number, number] => [Math.cos(angle) * r, Math.sin(angle) * r];
    const shapes: Vec2[][] = [];
    for (let i = 0; i < 6; i++) {
      const a = tilt + (i * Math.PI) / 3;
      shapes.push(place(ctx, bar(way(a, 0.05), way(a, 0.48), 0.036)));
      // Two barbs two-thirds of the way out, swept towards the tip.
      const [bx, by] = way(a, 0.3);
      for (const side of [-1, 1]) {
        const [dx, dy] = way(a + side * 0.95, 0.17);
        shapes.push(place(ctx, bar([bx, by], [bx + dx, by + dy], 0.03)));
      }
    }
    shapes.push(circlePoints(ctx.at, ctx.size * 0.085, 10));
    return {
      frame: [],
      details: [],
      fills: shapes.map((ring) => ({ rings: [ring], color: ctx.color, part })),
    };
  },
});

/** A pine cone, with a cap of snow. */
export const pineconeSticker = defineSticker({
  id: 'pinecone',
  label: { zh: '松果', en: 'Pine cone' },
  color: '#8a5a3c',
  size: 84,
  shape(ctx) {
    const part = 'figure';
    // Broad at the shoulder, drawn in to a blunt tip below.
    const side: [number, number][] = [
      [0.1, -0.36],
      [0.24, -0.28],
      [0.31, -0.1],
      [0.28, 0.1],
      [0.19, 0.3],
      [0.07, 0.44],
    ];
    const body = rounded(place(ctx, [...side, ...side.map(([x, y]): [number, number] => [-x, y]).reverse()]), 2);
    // Rows of scales, fewer as the cone narrows; each row sits between the scales of the one above.
    const scales: Vec2[][] = [];
    [
      [-0.2, 3, 0.2],
      [-0.03, 2, 0.19],
      [0.13, 3, 0.15],
      [0.28, 2, 0.1],
    ].forEach(([y, n, spread]) => {
      for (let i = 0; i < n!; i++) {
        const x = n === 1 ? 0 : -spread! + (2 * spread! * i) / (n! - 1);
        scales.push(
          rounded(
            place(ctx, [
              [x - 0.075, y! - 0.05],
              [x + 0.075, y! - 0.05],
              [x + 0.06, y! + 0.04],
              [x, y! + 0.085],
              [x - 0.06, y! + 0.04],
            ]),
            1,
          ),
        );
      }
    });
    const snow = rounded(
      place(ctx, [
        [-0.2, -0.3],
        [-0.1, -0.42],
        [0.1, -0.42],
        [0.2, -0.3],
        [0.1, -0.25],
        [0, -0.3],
        [-0.1, -0.25],
      ]),
      1,
    );
    const loop = circlePoints({ x: ctx.at.x, y: ctx.at.y - ctx.size * 0.46 }, ctx.size * 0.055, 10);
    return {
      frame: [outline(body, part, ctx.size)],
      details: [],
      fills: [
        { rings: [loop], color: 'star', part: 'charm' },
        { rings: [body], color: ctx.color, part },
        // The lips of the scales catch what light there is.
        ...scales.map((ring) => ({ rings: [ring], color: '#c79a6c', part })),
        { rings: [snow], color: CREAM, part: 'charm' },
      ],
    };
  },
});

/** A candle in a clip, alight. */
export const candleSticker = defineSticker({
  id: 'candle',
  label: { zh: '蜡烛', en: 'Candle' },
  color: '#fff1d6',
  size: 92,
  reacts: 'light',
  shape(ctx) {
    const part = 'charm';
    const wax = rounded(
      place(ctx, [
        [-0.1, -0.16],
        [0.1, -0.16],
        [0.1, 0.34],
        [-0.1, 0.34],
      ]),
      1,
    );
    // A run of wax down one side.
    const drip = rounded(
      place(ctx, [
        [0.02, -0.16],
        [0.11, -0.16],
        [0.115, 0.0],
        [0.07, 0.05],
        [0.03, -0.02],
      ]),
      1,
    );
    const dish = rounded(
      place(ctx, [
        [-0.22, 0.33],
        [0.22, 0.33],
        [0.17, 0.43],
        [-0.17, 0.43],
      ]),
      1,
    );
    const wick = place(ctx, bar([0, -0.16], [0, -0.23], 0.012));
    const flame = circlePoints({ x: ctx.at.x, y: ctx.at.y - ctx.size * 0.31 }, ctx.size * 0.085, 14);
    return {
      frame: [outline(wax, part, ctx.size)],
      details: [],
      fills: [
        { rings: [dish], color: 'star', part },
        { rings: [wax], color: ctx.color, part },
        { rings: [drip], color: CREAM, part },
        { rings: [wick], color: '#3a2d2a', part: 'figure' },
        // The flame is light, not paint; it is also where the candle answers a touch.
        { rings: [flame], color: '#ffc862', part: 'ornament', touch: 'light' },
      ],
    };
  },
});

export const builtinStickers = [
  lightSticker,
  starSticker,
  bowSticker,
  bellSticker,
  giftSticker,
  caneSticker,
  stockingSticker,
  gingerbreadSticker,
  snowflakeSticker,
  pineconeSticker,
  candleSticker,
] as const;
