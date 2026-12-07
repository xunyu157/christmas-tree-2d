import {
  circlePoints,
  distanceToPath,
  distanceToRing,
  pointInPolygon,
} from '../../core/math/polygon';
import { distance, mix, type Vec2 } from '../../core/math/vec';
import type { ParamSchema } from '../../core/plugin/params';
import { defineGenerator, type FillRegion, type PathSpec } from '../../core/plugin/types';
import type { Rng } from '../../core/random/rng';
import { catmullRom } from '../../core/stroke/path';

const params = {
  tiers: {
    type: 'number',
    label: { zh: '层数', en: 'Tiers' },
    default: 5,
    min: 3,
    max: 8,
    step: 1,
  },
  width: {
    type: 'number',
    label: { zh: '树宽', en: 'Width' },
    default: 0.82,
    min: 0.5,
    max: 0.92,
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

/*
 * The shape was measured from a painted reference: a squat tree, about as wide
 * as it is tall, built from five soft skirts. Three things make it read as
 * round rather than as a stack of triangles:
 *
 *  - a skirt is widest about two fifths of the way down and tucks back in
 *    towards its hem, like a bell;
 *  - the skirts grow taller towards the ground (the lowest is half as tall
 *    again as the highest) while their width grows evenly;
 *  - nothing lines up: each side of each skirt has its own reach and sits a
 *    little higher or lower than the other.
 */

/** One side of a skirt, top to bottom: [fraction of its reach, fraction of its height]. */
const SKIRT: readonly (readonly [number, number])[] = [
  [0.42, 0.0],
  [0.74, 0.07],
  [0.93, 0.23],
  [1.0, 0.43],
  [0.97, 0.66],
  [0.89, 0.85],
  [0.74, 0.98],
];
/** The top one rises to a soft peak under the star instead. */
const CROWN: readonly (readonly [number, number])[] = [
  [0.2, 0.05],
  [0.48, 0.2],
  [0.78, 0.4],
  [1.0, 0.62],
  [0.99, 0.8],
  [0.86, 0.95],
];

interface Skirt {
  ring: Vec2[];
  /** The part that shows: down one side, along the hem, up the other. */
  edge: Vec2[];
}

function buildSkirt(
  cx: number,
  top: number,
  height: number,
  reach: number,
  crown: boolean,
  rng: Rng,
): Skirt {
  const profile = crown ? CROWN : SKIRT;
  const side = (sign: 1 | -1): Vec2[] => {
    const scale = reach * (1 + rng.normal(0, 0.05));
    const shift = rng.normal(0, 0.045) * height;
    return profile.map(([fx, fy]) => ({
      x: cx + sign * scale * fx * (1 + rng.normal(0, 0.03)),
      y: top + height * fy + shift * fy + rng.normal(0, height * 0.015),
    }));
  };
  const right = side(1);
  const left = side(-1);

  // The hem sags in the middle, as the rim of a cone does seen from in front,
  // and ripples a little along the way.
  const from = right[right.length - 1]!;
  const to = left[left.length - 1]!;
  const waves = Math.max(3, Math.round(Math.abs(from.x - to.x) / 95));
  const hem: Vec2[] = [];
  for (let k = 1; k < waves * 2; k++) {
    const t = k / (waves * 2);
    const ripple = (k % 2 === 1 ? 1 : -0.4) * height * 0.045 * rng.range(0.4, 1.3);
    hem.push({
      x: mix(from.x, to.x, t) + rng.normal(0, 4),
      y: mix(from.y, to.y, t) + Math.sin(Math.PI * t) * height * 0.17 + ripple,
    });
  }

  const peak: Vec2 = { x: cx + rng.normal(0, 2), y: top - (crown ? height * 0.04 : 0) };
  const control = [peak, ...right, ...hem, ...left.slice().reverse()];
  const ring = catmullRom(control, true, 6);
  const edge = catmullRom([...right, ...hem, ...left.slice().reverse()], false, 6);
  return { ring, edge };
}

/**
 * A full, soft tree of overlapping skirts, each one a rounded bell that hangs
 * over the one below. Unlike the classic tiers these overlap rather than tile:
 * they are listed from the ground up so each covers the top of the one beneath.
 */
export const plumpTiers = defineGenerator({
  id: 'plump-tiers',
  stage: 'upright',
  label: { zh: '圆润裙摆', en: 'Plump skirts' },
  params,

  generate({ params: p, rng, canvas }) {
    const { width: W, height: H } = canvas;
    const unit = W / 800;
    const tiers = Math.round(p.tiers);
    const cx = W / 2 + rng.range(-5, 5) * unit;
    const halfBase = (W * p.width) / 2;

    const starRadius = halfBase * 0.135;
    const starCenter: Vec2 = { x: cx + rng.range(-4, 4) * unit, y: H * 0.115 };
    const treeTop = starCenter.y + starRadius * 0.85;
    const baseY = H * 0.795;
    const treeHeight = baseY - treeTop;

    // Skirts get taller towards the ground and wider at an even rate.
    const weights = Array.from({ length: tiers }, (_, i) => 1 + 0.55 * (i / (tiers - 1)));
    const total = weights.reduce((sum, w) => sum + w, 0);
    const reachOf = (level: number): number => halfBase * (0.39 + 0.61 * level);

    const skirts: Skirt[] = [];
    let y = treeTop;
    for (let i = 0; i < tiers; i++) {
      const visible = (treeHeight * weights[i]!) / total;
      // Each starts a little way up under the one above.
      const tuck = i === 0 ? 0 : visible * 0.16;
      skirts.push(
        buildSkirt(cx, y - tuck, visible + tuck, reachOf(i / (tiers - 1)), i === 0, rng),
      );
      y += visible;
    }

    // Trunk: short and stout, widening into the ground.
    const trunkWidth = halfBase * 0.3 * (1 + rng.normal(0, 0.05));
    const trunkTop = baseY - treeHeight * 0.04;
    const trunkBottom = baseY + treeHeight * 0.115;
    const trunk: Vec2[] = [
      { x: cx - trunkWidth / 2, y: trunkTop },
      { x: cx - trunkWidth * 0.56, y: mix(trunkTop, trunkBottom, 0.6) },
      { x: cx - trunkWidth * 0.78, y: trunkBottom },
      { x: cx + trunkWidth * 0.78, y: trunkBottom },
      { x: cx + trunkWidth * 0.56, y: mix(trunkTop, trunkBottom, 0.6) },
      { x: cx + trunkWidth / 2, y: trunkTop },
    ];

    // Star: chubby, a little crooked.
    const tilt = -Math.PI / 2 + rng.normal(0, 0.08);
    const star: Vec2[] = [];
    for (let i = 0; i < 10; i++) {
      const radius = (i % 2 === 0 ? starRadius : starRadius * 0.52) * (1 + rng.normal(0, 0.04));
      const angle = tilt + (i * Math.PI) / 5;
      star.push({
        x: starCenter.x + Math.cos(angle) * radius,
        y: starCenter.y + Math.sin(angle) * radius,
      });
    }

    // Ribbons of light flung round the tree: loose, tilted loops, wider than
    // the skirts, each left a little open.
    const garlands: Vec2[][] = [];
    const strands = Math.round(p.garlands);
    const slope = rng.chance(0.5) ? 1 : -1;
    for (let k = 0; k < strands; k++) {
      const level = mix(0.26, 0.93, strands === 1 ? 0.5 : k / (strands - 1)) + rng.normal(0, 0.02);
      const rx = reachOf(level) * rng.range(0.98, 1.12);
      const ry = rx * rng.range(0.1, 0.2);
      const tiltBy = rng.range(0.1, 0.24);
      const start = rng.range(-0.9, -0.55) * Math.PI;
      const sweep = rng.range(1.7, 1.9) * Math.PI;
      const loop: Vec2[] = [];
      for (let n = 0; n <= 30; n++) {
        const angle = start + (n / 30) * sweep;
        const x = Math.cos(angle) * rx;
        loop.push({
          x: cx + x,
          y: treeTop + treeHeight * level + Math.sin(angle) * ry + slope * x * tiltBy,
        });
      }
      garlands.push(loop);
    }

    // Baubles: on the visible part of a skirt, clear of its edge, the ribbons and each other.
    const baubles: { center: Vec2; radius: number; color: string; tier: number }[] = [];
    const wanted = Math.round(p.ornaments);
    for (let attempt = 0; attempt < 1500 && baubles.length < wanted; attempt++) {
      const radius = rng.range(9, 14) * unit;
      const center: Vec2 = {
        x: rng.range(cx - halfBase, cx + halfBase),
        y: rng.range(treeTop + treeHeight * 0.08, baseY),
      };
      // The topmost skirt that contains the spot is the one in front.
      const tier = skirts.findIndex((s) => pointInPolygon(center, s.ring));
      if (tier < 0) continue;
      if (distanceToRing(center, skirts[tier]!.ring) < radius + 6 * unit) continue;
      if (garlands.some((g) => distanceToPath(center, g) < radius + 7 * unit)) continue;
      if (baubles.some((b) => distance(b.center, center) < b.radius + radius + 26 * unit)) continue;
      baubles.push({ center, radius, color: ACCENTS[baubles.length % ACCENTS.length]!, tier });
    }

    const frame: PathSpec[] = [
      ...skirts.map((s): PathSpec => ({ points: s.edge, color: 'leaf', size: 4, part: 'foliage' })),
      { points: trunk, color: 'trunk', size: 4, part: 'trunk' },
      { points: star, closed: true, color: 'star', size: 4, part: 'star' },
    ];

    const details: PathSpec[] = [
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

    // Back to front: trunk, skirts from the ground up, then what sits on the tree.
    const fills: FillRegion[] = [{ rings: [trunk], color: 'trunk', part: 'trunk' }];
    for (let i = tiers - 1; i >= 0; i--) {
      fills.push({
        rings: [
          skirts[i]!.ring,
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
