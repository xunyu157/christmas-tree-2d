import {
  circlePoints,
  crossingsAtY,
  distanceToPath,
  distanceToRing,
  pointInPolygon,
} from '../../core/math/polygon';
import { distance, mix, type Vec2 } from '../../core/math/vec';
import type { ParamSchema } from '../../core/plugin/params';
import { defineGenerator, type FillRegion, type PathSpec } from '../../core/plugin/types';
import { catmullRom } from '../../core/stroke/path';

const params = {
  tiers: {
    type: 'number',
    label: { zh: '层数', en: 'Tiers' },
    default: 7,
    min: 2,
    max: 10,
    step: 1,
  },
  width: {
    type: 'number',
    label: { zh: '树宽', en: 'Width' },
    default: 0.64,
    min: 0.35,
    max: 0.85,
    step: 0.01,
  },
  layering: {
    type: 'number',
    label: { zh: '层间收进', en: 'Layer inset' },
    default: 0.58,
    min: 0.3,
    max: 0.8,
    step: 0.01,
  },
  droop: {
    type: 'number',
    label: { zh: '枝梢下垂', en: 'Droop' },
    default: 0.5,
    min: 0,
    max: 1,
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
    default: 14,
    min: 0,
    max: 30,
    step: 1,
  },
  puff: {
    type: 'number',
    label: { zh: '蓬松', en: 'Puff' },
    default: 0,
    min: 0,
    max: 1,
    step: 0.01,
  },
  orbit: {
    type: 'boolean',
    label: { zh: '灯串绕树', en: 'Garland orbits' },
    default: false,
  },
} satisfies ParamSchema;

const ACCENTS = ['accent1', 'accent2', 'accent3', 'accent4'] as const;

/** A shallow curve between two points that sags by `sag` in the middle. */
function saggingCurve(from: Vec2, to: Vec2, sag: number, count: number): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    out.push({ x: mix(from.x, to.x, t), y: mix(from.y, to.y, t) + sag * Math.sin(Math.PI * t) });
  }
  return out;
}

/**
 * The classic children's-book tree: stacked tiers with pointed, drooping tips,
 * a star on top, a trunk below, a garland wound round it and a scattering of
 * baubles.
 *
 * Every tier is its own area, so a medium can shade or paint them one by one.
 */
export const classicTiers = defineGenerator({
  id: 'classic-tiers',
  stage: 'upright',
  label: { zh: '经典分层', en: 'Classic tiers' },
  params,

  generate({ params: p, rng, canvas }) {
    const { width: W, height: H } = canvas;
    const unit = W / 800; // everything below was tuned on an 800-wide canvas
    const tiers = Math.round(p.tiers);

    const cx = W / 2 + rng.range(-6, 6) * unit;
    const starRadius = 42 * unit;
    const starCenter: Vec2 = { x: cx + rng.range(-3, 3) * unit, y: H * 0.135 };
    const apex: Vec2 = { x: cx + rng.range(-2, 2) * unit, y: starCenter.y + starRadius * 0.45 };
    const baseY = H * 0.79;
    const halfBase = (W * p.width) / 2;
    const tierHeight = (baseY - apex.y) / tiers;

    // One side of the silhouette: apex, then for each tier its tip and the
    // notch where the next tier emerges. Left and right are rolled separately
    // so the tree is never perfectly symmetrical.
    const side = (
      sign: 1 | -1,
    ): { outline: Vec2[]; tips: Vec2[]; notches: Vec2[]; sweeps: Vec2[][] } => {
      const outline: Vec2[] = [apex];
      const tips: Vec2[] = [];
      const notches: Vec2[] = [];
      const sweeps: Vec2[][] = [];
      for (let i = 0; i < tiers; i++) {
        // A full tree tapers more, so its rounded tiers still add up to a cone.
        const narrow = 0.3 - 0.13 * p.puff;
        const reach =
          halfBase * (narrow + (1 - narrow) * ((i + 1) / tiers) ** 0.9) * (1 + rng.normal(0, 0.03));
        const y = apex.y + tierHeight * (i + 1) + rng.normal(0, tierHeight * 0.03);
        const tip: Vec2 = { x: cx + sign * reach, y: y + tierHeight * 0.14 * p.droop };
        // A bough sweeps down and out in a curve, not a ruled line.
        const from = outline[outline.length - 1]!;
        const sweep: Vec2[] = [];
        for (const s of [0.14, 0.28, 0.42, 0.56, 0.7, 0.84, 0.94]) {
          // A spare tree: a nearly straight bough that sags a little.
          const spareX = mix(from.x, tip.x, s);
          const spareY = mix(from.y, tip.y, s) + Math.sin(Math.PI * s) * tierHeight * 0.09;
          // A full one: a dome that swells outwards first and turns down at
          // the end, so the tier ends in a round shoulder instead of a point.
          const turn = (s * Math.PI) / 2;
          // The top tier comes to a soft peak under the star rather than a flat cap.
          const domeX = mix(from.x, tip.x, Math.sin(turn) ** (i === 0 ? 1.25 : 0.8));
          const domeY = mix(from.y, tip.y, (1 - Math.cos(turn)) ** 1.15);
          sweep.push({ x: mix(spareX, domeX, p.puff), y: mix(spareY, domeY, p.puff) });
        }
        sweep.push(tip);
        outline.push(...sweep);
        sweeps.push(sweep);
        tips.push(tip);
        if (i < tiers - 1) {
          const notch: Vec2 = {
            x: cx + sign * reach * p.layering * (1 + rng.normal(0, 0.04)),
            y: y - tierHeight * 0.06,
          };
          outline.push(notch);
          notches.push(notch);
        }
      }
      return { outline, tips, notches, sweeps };
    };
    const left = side(-1);
    const right = side(1);
    const bottomLeft = left.tips[tiers - 1]!;
    const bottomRight = right.tips[tiers - 1]!;
    const hemSag = tierHeight * (0.11 + 0.1 * p.puff);

    // A hem is a row of bough tips: it dips into a point for each bough and
    // rises between them, unevenly.
    const scallopedHem = (from: Vec2, to: Vec2, sag: number): Vec2[] => {
      const lobes = Math.max(2, Math.round((to.x - from.x) / ((58 + 40 * p.puff) * unit)));
      const control: Vec2[] = [];
      for (let k = 0; k <= lobes * 2; k++) {
        const t = k / (lobes * 2);
        const inner = k > 0 && k < lobes * 2;
        const dip = k % 2 === 1 ? tierHeight * (0.2 - 0.12 * p.puff) * rng.range(0.6, 1.25) : 0;
        control.push({
          x: mix(from.x, to.x, t) + (inner ? rng.normal(0, 4 * unit) : 0),
          y: mix(from.y, to.y, t) + sag * Math.sin(Math.PI * t) + dip,
        });
      }
      return catmullRom(control, false, 5);
    };
    const bottomHem = scallopedHem(bottomLeft, bottomRight, hemSag);

    // The hem of each tier where it hangs over the next one down.
    const hems: Vec2[][] = [];
    for (let i = 0; i < tiers - 1; i++) {
      hems.push(scallopedHem(left.notches[i]!, right.notches[i]!, tierHeight * (0.12 + 0.1 * p.puff)));
    }

    const silhouette: Vec2[] = [
      ...left.outline,
      ...bottomHem.slice(1, -1),
      ...right.outline.slice(1).reverse(),
    ];

    // The tiers, top to bottom. Together they tile the silhouette exactly:
    // each runs from the hem above it down to its own.
    const tierRings: Vec2[][] = [];
    for (let i = 0; i < tiers; i++) {
      const top = i === 0 ? [apex] : hems[i - 1]!;
      const bottom = i === tiers - 1 ? bottomHem.slice(1, -1) : hems[i]!;
      tierRings.push([
        ...top,
        ...right.sweeps[i]!,
        ...bottom.slice().reverse(),
        ...left.sweeps[i]!.slice().reverse(),
      ]);
    }

    // Trunk
    const trunkWidth = 68 * unit * (1 + rng.normal(0, 0.05));
    const trunkTop = baseY + hemSag - 3 * unit + tierHeight * 0.1 * p.droop;
    const trunkBottom = trunkTop + H * 0.085;
    const trunk: Vec2[] = [
      { x: cx - trunkWidth / 2, y: trunkTop },
      { x: cx - trunkWidth / 2 - 3 * unit, y: trunkBottom },
      { x: cx + trunkWidth / 2 + 3 * unit, y: trunkBottom },
      { x: cx + trunkWidth / 2, y: trunkTop },
    ];

    // Star
    const tilt = -Math.PI / 2 + rng.normal(0, 0.07);
    const star: Vec2[] = [];
    for (let i = 0; i < 10; i++) {
      const radius = i % 2 === 0 ? starRadius : starRadius * 0.42;
      const angle = tilt + (i * Math.PI) / 5;
      star.push({
        x: starCenter.x + Math.cos(angle) * radius,
        y: starCenter.y + Math.sin(angle) * radius,
      });
    }

    // Garland: the front of a spiral, so every strand slopes the same way.
    const garlands: Vec2[][] = [];
    const strands = Math.round(p.garlands);
    const slope = rng.chance(0.5) ? 1 : -1;
    const treeHeight = baseY - apex.y;
    for (let k = 0; k < strands && !p.orbit; k++) {
      const middle = apex.y + treeHeight * mix(0.3, 0.88, strands === 1 ? 0.5 : k / (strands - 1));
      const drop = treeHeight * 0.045 * slope;
      const from = crossingsAtY(silhouette, middle - drop + rng.normal(0, 4 * unit));
      const to = crossingsAtY(silhouette, middle + drop + rng.normal(0, 4 * unit));
      if (from.length < 2 || to.length < 2) continue;
      // The ends run a little past the edge, as if the strand went on round the back.
      const a: Vec2 = { x: from[0]! - 10 * unit, y: middle - drop };
      const b: Vec2 = { x: to[to.length - 1]! + 10 * unit, y: middle + drop };
      garlands.push(saggingCurve(a, b, (b.x - a.x) * 0.08, 9));
    }

    // Or whole loops flung round the tree, wider than the boughs, each tilted
    // the same way and left a little open, like a ribbon of light.
    for (let k = 0; k < strands && p.orbit; k++) {
      const level = mix(0.3, 0.97, strands === 1 ? 0.5 : k / (strands - 1));
      const rx = halfBase * (0.3 + 0.7 * level ** 0.9) * rng.range(1.04, 1.14) + 10 * unit;
      const ry = rx * rng.range(0.1, 0.2);
      const start = rng.range(-0.9, -0.6) * Math.PI;
      const tilt = rng.range(0.1, 0.24);
      const loop: Vec2[] = [];
      for (let n = 0; n <= 30; n++) {
        const angle = start + (n / 30) * Math.PI * 1.86;
        const x = Math.cos(angle) * rx;
        loop.push({
          x: cx + x,
          y: apex.y + treeHeight * level + Math.sin(angle) * ry + slope * x * tilt,
        });
      }
      garlands.push(loop);
    }

    // Baubles: rejection-sample spots that sit inside one tier, clear of its
    // edges, the garland and each other.
    const baubles: { center: Vec2; radius: number; color: string; tier: number }[] = [];
    const wanted = Math.round(p.ornaments);
    for (let attempt = 0; attempt < 1500 && baubles.length < wanted; attempt++) {
      const radius = rng.range(8.5, 13) * unit;
      const center: Vec2 = {
        x: rng.range(cx - halfBase, cx + halfBase),
        y: rng.range(apex.y + tierHeight * 0.5, baseY),
      };
      const tier = tierRings.findIndex((ring) => pointInPolygon(center, ring));
      if (tier < 0) continue;
      if (distanceToRing(center, tierRings[tier]!) < radius + 5 * unit) continue;
      if (garlands.some((g) => distanceToPath(center, g) < radius + 7 * unit)) continue;
      if (baubles.some((b) => distance(b.center, center) < b.radius + radius + 20 * unit)) continue;
      baubles.push({ center, radius, color: ACCENTS[baubles.length % ACCENTS.length]!, tier });
    }

    const frame: PathSpec[] = [
      { points: left.outline, color: 'leaf', size: 4, part: 'foliage' },
      { points: right.outline, color: 'leaf', size: 4, part: 'foliage' },
      { points: bottomHem, color: 'leaf', size: 4, part: 'foliage' },
      { points: trunk, color: 'trunk', size: 4, part: 'trunk' },
      { points: star, closed: true, color: 'star', size: 4, part: 'star' },
    ];

    const details: PathSpec[] = [
      ...hems.map(
        (points): PathSpec => ({ points, color: 'leaf', size: 3.4, part: 'foliage' }),
      ),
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

    // Back to front: the trunk, then the tiers from the ground up (each one
    // hangs over the one below), then what sits on the tree.
    const fills: FillRegion[] = [{ rings: [trunk], color: 'trunk', part: 'trunk' }];
    for (let i = tiers - 1; i >= 0; i--) {
      fills.push({
        // The baubles are holes in the foliage, so the green is coloured around them.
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
