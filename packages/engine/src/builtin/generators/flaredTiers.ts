import {
  circlePoints,
  distanceToPath,
  distanceToRing,
  pointInPolygon,
} from '../../core/math/polygon';
import { distance, mix, type Vec2 } from '../../core/math/vec';
import type { ParamSchema } from '../../core/plugin/params';
import { defineGenerator, type FillRegion, type PathSpec } from '../../core/plugin/types';
import { createNoise } from '../../core/random/noise';

const params = {
  wobble: {
    type: 'number',
    label: { zh: '手绘偏差', en: 'Hand wobble' },
    default: 0.5,
    min: 0,
    max: 1,
    step: 0.01,
  },
  curl: {
    type: 'number',
    label: { zh: '翘梢弧度', en: 'Curl' },
    default: 1,
    min: 0,
    max: 1.5,
    step: 0.01,
  },
  garlands: {
    type: 'number',
    label: { zh: '灯串圈数', en: 'Garland turns' },
    default: 3,
    min: 0,
    max: 6,
    step: 1,
  },
  ornaments: {
    type: 'number',
    label: { zh: '彩球数量', en: 'Ornaments' },
    default: 11,
    min: 0,
    max: 30,
    step: 1,
  },
} satisfies ParamSchema;

const ACCENTS = ['accent1', 'accent2', 'accent3', 'accent4'] as const;

type P = readonly [number, number];

/*
 * The outline below is the drawing in docs/tree-outline.svg, on its own
 * 900 x 1100 sheet. Only the left half is written down; the right is its
 * mirror image about x = 450.
 *
 * Each tier sweeps down and out in one long curve, ends in a tip that flicks
 * up, hooks back under to the end of its hem, and steps in to where the next
 * tier starts.
 */
const AXIS = 450;
const APEX: P = [450, 150];

interface TierSide {
  /** Control points of the sweep from where the tier starts to its tip. */
  sweep: readonly [P, P];
  tip: P;
  /** Control point of the hook from the tip round to the end of the hem. */
  hook: P;
  hemEnd: P;
  /** Control point and end of the step in to where the next tier starts. */
  step?: readonly [P, P];
}

const SIDES: readonly TierSide[] = [
  { sweep: [[415, 185], [365, 235]], tip: [318, 266], hook: [306, 280], hemEnd: [326, 284], step: [[350, 286], [362, 296]] },
  { sweep: [[330, 330], [290, 370]], tip: [250, 398], hook: [236, 412], hemEnd: [258, 418], step: [[290, 422], [306, 434]] },
  { sweep: [[270, 480], [230, 535]], tip: [190, 566], hook: [174, 582], hemEnd: [198, 588], step: [[236, 592], [254, 606]] },
  { sweep: [[215, 655], [180, 705]], tip: [140, 736], hook: [122, 752], hemEnd: [148, 758], step: [[190, 762], [208, 778]] },
  { sweep: [[165, 830], [115, 890]], tip: [72, 924], hook: [52, 942], hemEnd: [80, 950] },
];

/** Each hem, left to right, as quadratic scallops: [control, end] pairs after its left end. */
const HEMS: readonly (readonly P[])[] = [
  [[360, 300], [395, 286], [425, 302], [455, 288], [490, 302], [520, 286], [555, 298], [594, 284]],
  [[300, 438], [340, 422], [380, 442], [420, 424], [460, 442], [500, 424], [545, 442], [585, 422], [625, 436], [662, 418]],
  [[245, 610], [290, 592], [335, 614], [380, 594], [425, 614], [470, 594], [515, 614], [560, 594], [610, 612], [655, 592], [690, 606], [722, 588]],
  [[200, 782], [250, 762], [300, 786], [350, 764], [400, 786], [450, 764], [500, 786], [550, 764], [600, 786], [650, 762], [710, 780], [772, 758]],
  // The lowest hem is cut by the trunk; this is its left half, the right mirrors it.
  [[120, 975], [160, 955], [200, 985], [245, 962], [290, 990], [335, 965], [370, 985], [400, 968]],
];

const TRUNK: readonly P[] = [
  [400, 962], [400, 1010], [395, 1040], [372, 1062], [460, 1070], [548, 1062], [525, 1040], [520, 1010], [520, 962],
];
const STAR: readonly P[] = [
  [450, 10], [470, 57], [521, 62], [482, 96], [494, 146], [450, 119], [406, 146], [418, 96], [379, 62], [430, 57],
];

const mirror = ([x, y]: P): P => [2 * AXIS - x, y];

function quad(a: P, c: P, b: P, steps: number): P[] {
  const out: P[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]);
  }
  return out;
}

function cubic(a: P, c1: P, c2: P, b: P, steps: number): P[] {
  const out: P[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push([
      u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b[0],
      u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b[1],
    ]);
  }
  return out;
}

/** A hem from its left end through its scallops. */
function hemPath(start: P, scallops: readonly P[]): P[] {
  const out: P[] = [start];
  let from = start;
  for (let i = 0; i + 1 < scallops.length; i += 2) {
    out.push(...quad(from, scallops[i]!, scallops[i + 1]!, 5));
    from = scallops[i + 1]!;
  }
  return out;
}

const lerp = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/**
 * The drawn sides are nearly straight. Curling them turns each into the eave
 * of a pagoda roof: it drops steeply at first, flattens, dips a little and
 * then rises into a tip that points up and out.
 */
function curlSides(curl: number): TierSide[] {
  return SIDES.map((side, i) => {
    const start = i === 0 ? APEX : SIDES[i - 1]!.step![1];
    const dx = start[0] - side.tip[0];
    const dy = side.tip[1] - start[1];
    const tip: P = [side.tip[0] - 0.05 * dx * curl, side.tip[1] - 0.11 * dy * curl];
    return {
      ...side,
      tip,
      sweep: [
        lerp(side.sweep[0], [start[0] - 0.1 * dx, start[1] + 0.62 * dy], Math.min(1, curl)),
        lerp(side.sweep[1], [tip[0] + 0.45 * dx, tip[1] + 0.17 * dy], Math.min(1, curl)),
      ],
      // The tip is a point, not a scroll: the hook runs almost straight back to the hem.
      hook: lerp(side.hook, lerp(tip, side.hemEnd, 0.5), Math.min(1, curl) * 0.7),
    };
  });
}

/** The left side of tier `i`, from where it starts to the end of its hem. */
function sidePath(i: number, sides: readonly TierSide[]): P[] {
  const side = sides[i]!;
  const start = i === 0 ? APEX : SIDES[i - 1]!.step![1];
  return [
    start,
    ...cubic(start, side.sweep[0], side.sweep[1], side.tip, 12),
    ...quad(side.tip, side.hook, side.hemEnd, 5),
  ];
}

/**
 * A five-tier tree with swept boughs and upturned tips, taken from a drawn
 * outline. The drawing is fixed; the seed only nudges it the way a hand
 * would when tracing it, and decides the garland and baubles.
 */
export const flaredTiers = defineGenerator({
  id: 'flared-tiers',
  stage: 'upright',
  label: { zh: '翘梢分层', en: 'Flared tiers' },
  params,

  generate({ params: p, rng, canvas }) {
    const { width: W, height: H } = canvas;
    // Fit the 900 x 1100 drawing on the sheet, standing on the ground line.
    const scale = Math.min(W / 900, H / 1100) * 0.9;
    const ox = W / 2 - AXIS * scale;
    const oy = H * 0.885 - 1062 * scale;
    const noise = createNoise(rng.int(0, 0x7fffffff));
    const sway = 7 * p.wobble;
    const place = ([x, y]: P): Vec2 => ({
      x: ox + (x + noise(x / 260, y / 260) * sway) * scale,
      y: oy + (y + noise(x / 260 + 31.7, y / 260 + 5.3) * sway) * scale,
    });
    const placeAll = (points: readonly P[]): Vec2[] => points.map(place);

    const tiers = SIDES.length;
    const sides = curlSides(p.curl);
    const leftSides = SIDES.map((_, i) => sidePath(i, sides));
    const rightSides = leftSides.map((side) => side.map(mirror));
    const hems: P[][] = HEMS.map((scallops, i) => {
      const left = hemPath(SIDES[i]!.hemEnd, scallops);
      // The lowest hem is given as a half: join it to its mirror across the trunk.
      const hem = i === tiers - 1 ? [...left, ...left.map(mirror).reverse()] : left;
      // Curled, the hem hangs in an arc: lowest in the middle, rising to both ends.
      const from = SIDES[i]!.hemEnd[0];
      const span = 2 * (AXIS - from);
      const start = i === 0 ? APEX : SIDES[i - 1]!.step![1];
      const sag = 0.14 * (SIDES[i]!.tip[1] - start[1]) * p.curl;
      return hem.map(([x, y]): P => [x, y + sag * Math.sin((Math.PI * (x - from)) / span)]);
    });

    // Each tier runs from the hem above it down to its own.
    const tierRings: Vec2[][] = [];
    for (let i = 0; i < tiers; i++) {
      const above: P[] =
        i === 0
          ? []
          : [
              ...hems[i - 1]!.slice().reverse(),
              ...quad(SIDES[i - 1]!.hemEnd, SIDES[i - 1]!.step![0], SIDES[i - 1]!.step![1], 4),
            ];
      const stepIn: P[] =
        i === 0
          ? []
          : quad(mirror(SIDES[i - 1]!.step![1]), mirror(SIDES[i - 1]!.step![0]), mirror(SIDES[i - 1]!.hemEnd), 4);
      tierRings.push(
        placeAll([
          ...above,
          ...leftSides[i]!.slice(1),
          ...hems[i]!.slice(1, -1),
          ...rightSides[i]!.slice(1).reverse(),
          ...stepIn.slice(0, -1),
        ]),
      );
    }

    const silhouette = placeAll([
      ...leftSides.flatMap((side, i) => [
        ...side,
        ...(SIDES[i]!.step ? quad(SIDES[i]!.hemEnd, SIDES[i]!.step![0], SIDES[i]!.step![1], 4).slice(0, -1) : []),
      ]),
      ...hems[tiers - 1]!.slice(1, -1),
      ...rightSides
        .flatMap((side, i) => [
          ...side,
          ...(SIDES[i]!.step
            ? quad(mirror(SIDES[i]!.hemEnd), mirror(SIDES[i]!.step![0]), mirror(SIDES[i]!.step![1]), 4).slice(0, -1)
            : []),
        ])
        .reverse(),
    ]);
    const trunk = placeAll([
      TRUNK[0]!,
      ...cubic(TRUNK[0]!, TRUNK[1]!, TRUNK[2]!, TRUNK[3]!, 6),
      ...quad(TRUNK[3]!, TRUNK[4]!, TRUNK[5]!, 6),
      ...cubic(TRUNK[5]!, TRUNK[6]!, TRUNK[7]!, TRUNK[8]!, 6),
    ]);
    const star = placeAll(STAR);

    // Ribbons of light flung round the tree, wider than the boughs.
    const top = place(APEX).y;
    const bottom = place(SIDES[tiers - 1]!.hemEnd).y;
    const cx = W / 2;
    const reachOf = (level: number): number => mix(90, 385, level) * scale;
    const garlands: Vec2[][] = [];
    const strands = Math.round(p.garlands);
    const slope = rng.chance(0.5) ? 1 : -1;
    for (let k = 0; k < strands; k++) {
      const level = mix(0.26, 0.9, strands === 1 ? 0.5 : k / (strands - 1)) + rng.normal(0, 0.02);
      const rx = reachOf(level) * rng.range(0.98, 1.1);
      const ry = rx * rng.range(0.1, 0.2);
      const tiltBy = rng.range(0.1, 0.24);
      const start = rng.range(-0.9, -0.55) * Math.PI;
      const sweep = rng.range(1.7, 1.9) * Math.PI;
      const loop: Vec2[] = [];
      for (let n = 0; n <= 30; n++) {
        const angle = start + (n / 30) * sweep;
        const x = Math.cos(angle) * rx;
        loop.push({ x: cx + x, y: mix(top, bottom, level) + Math.sin(angle) * ry + slope * x * tiltBy });
      }
      garlands.push(loop);
    }

    // Baubles: inside one tier, clear of its edges, the ribbons and each other.
    const unit = W / 800;
    const baubles: { center: Vec2; radius: number; color: string; tier: number }[] = [];
    const wanted = Math.round(p.ornaments);
    for (let attempt = 0; attempt < 1500 && baubles.length < wanted; attempt++) {
      const radius = rng.range(9, 14) * unit;
      const center: Vec2 = { x: rng.range(cx - 385 * scale, cx + 385 * scale), y: rng.range(top, bottom) };
      const tier = tierRings.findIndex((ring) => pointInPolygon(center, ring));
      if (tier < 0) continue;
      if (distanceToRing(center, tierRings[tier]!) < radius + 6 * unit) continue;
      if (garlands.some((g) => distanceToPath(center, g) < radius + 7 * unit)) continue;
      if (baubles.some((b) => distance(b.center, center) < b.radius + radius + 26 * unit)) continue;
      baubles.push({ center, radius, color: ACCENTS[baubles.length % ACCENTS.length]!, tier });
    }

    const frame: PathSpec[] = [
      { points: silhouette, closed: true, color: 'leaf', size: 4, part: 'foliage' },
      { points: trunk, color: 'trunk', size: 4, part: 'trunk' },
      { points: star, closed: true, color: 'star', size: 4, part: 'star' },
    ];

    const details: PathSpec[] = [
      ...hems
        .slice(0, -1)
        .map((hem): PathSpec => ({ points: placeAll(hem), color: 'leaf', size: 3.4, part: 'foliage' })),
      ...garlands.map(
        (points): PathSpec => ({ points, curve: true, color: 'star', size: 3, part: 'garland' }),
      ),
      ...baubles.map(
        (b): PathSpec => ({
          points: circlePoints(b.center, b.radius, 8, rng.range(0, Math.PI * 2)),
          closed: true,
          curve: true,
          color: b.color,
          size: 3.4,
          part: 'ornament',
        }),
      ),
    ];

    // Back to front: trunk, tiers from the ground up, then what sits on the tree.
    const fills: FillRegion[] = [{ rings: [trunk], color: 'trunk', part: 'trunk' }];
    for (let i = tiers - 1; i >= 0; i--) {
      fills.push({
        rings: [
          tierRings[i]!,
          ...baubles.filter((b) => b.tier === i).map((b) => circlePoints(b.center, b.radius + 1, 20)),
        ],
        color: 'leaf',
        part: 'foliage',
      });
    }
    fills.push({ rings: [star], color: 'star', part: 'star' });
    for (const b of baubles) {
      fills.push({ rings: [circlePoints(b.center, b.radius, 20)], color: b.color, part: 'ornament' });
    }

    return { frame, details, fills };
  },
});
