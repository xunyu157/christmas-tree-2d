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
import { catmullRom } from '../../core/stroke/path';

const params = {
  wobble: {
    type: 'number',
    label: { zh: '手绘偏差', en: 'Hand wobble' },
    default: 0.5,
    min: 0,
    max: 1,
    step: 0.01,
  },
  garlands: {
    type: 'number',
    label: { zh: '灯串圈数', en: 'Garland turns' },
    default: 4,
    min: 0,
    max: 6,
    step: 1,
  },
  ornaments: {
    type: 'number',
    label: { zh: '彩球数量', en: 'Ornaments' },
    default: 12,
    min: 0,
    max: 30,
    step: 1,
  },
} satisfies ParamSchema;

const ACCENTS = ['accent1', 'accent2', 'accent3', 'accent4'] as const;

type P = readonly [number, number];

/*
 * Traced from a painted reference, in the reference's own coordinates (a
 * picture 900 wide; the tree stands between y = 400 and y = 1440).
 *
 * The tree is defined by the hems of its five skirts and little else. The
 * points were read off the picture's own pixels (the left- and rightmost
 * bright pixel of each row, and the dark seams down the middle).
 *
 * A hem hangs like a shallow bowl and turns up sharply at each end, into a
 * tip that stands well above its middle.
 * The skirt below is joined on where that tip begins, by a low, nearly flat
 * shoulder; so each skirt is thin at its ends, the outline steps in under
 * every tip, and the skirts are 115, 145, 180, 155 and 180 tall down the
 * middle (of 775).
 */
const HEMS: readonly (readonly P[])[] = [
  [[316, 622], [326, 640], [350, 650], [400, 656], [455, 663], [505, 660], [552, 652], [590, 642], [608, 626]],
  [[250, 742], [266, 764], [292, 784], [335, 790], [385, 802], [450, 808], [510, 806], [560, 798], [610, 790], [645, 776], [664, 758], [674, 738]],
  [[196, 880], [210, 904], [232, 926], [262, 940], [315, 952], [375, 968], [440, 986], [510, 984], [580, 972], [640, 956], [684, 938], [706, 904], [720, 862]],
  [[136, 1040], [154, 1064], [174, 1086], [200, 1100], [250, 1112], [315, 1128], [380, 1140], [450, 1144], [520, 1140], [600, 1128], [675, 1106], [740, 1086], [770, 1056], [788, 1024]],
  [[70, 1188], [80, 1222], [112, 1252], [136, 1292], [200, 1316], [270, 1324], [340, 1318], [400, 1334], [460, 1326], [520, 1332], [590, 1320], [660, 1324], [720, 1314], [798, 1298], [826, 1262], [834, 1224], [843, 1190]],
];
/**
 * How many points at each end of a hem belong to its upturned tip. The skirt
 * below is joined on where the tip ends, so the tip itself hangs free.
 */
const TIPS: readonly P[] = [[2, 2], [3, 3], [3, 2], [3, 2], [3, 3]];
/** The peak of the crown. It runs up behind the star, which hides its very top. */
const APEX: P = [452, 503];
const STAR_CENTER: P = [452, 470];
const STAR_RADIUS = 78;
const TRUNK: readonly P[] = [[424, 1318], [416, 1380], [378, 1440], [572, 1440], [532, 1380], [522, 1318]];
/** The reference frame: x is measured from this axis, y from this line, both scaled to the sheet. */
const AXIS = 450;
const TOP = 385;
const BOTTOM = 1440;

/**
 * The side of a skirt, from the tip of its hem up to the skirt above.
 *
 * `hollow` is 0.5 for a straight line; more runs in first and then rises,
 * which keeps the tip thin.
 */
function shoulder(tip: P, under: P, steps: number, hollow: number): P[] {
  const c: P = [tip[0] + (under[0] - tip[0]) * hollow, tip[1] + (under[1] - tip[1]) * (1 - hollow)];
  const out: P[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    out.push([u * u * tip[0] + 2 * u * t * c[0] + t * t * under[0], u * u * tip[1] + 2 * u * t * c[1] + t * t * under[1]]);
  }
  return out;
}

/**
 * A full tree of five skirts whose hems hang in deep, lobed arcs with upturned
 * ends. The skirts overlap: they are listed from the ground up, and each one
 * covers the top of the one beneath it.
 */
export const boughTiers = defineGenerator({
  id: 'bough-tiers',
  stage: 'upright',
  label: { zh: '垂枝裙摆', en: 'Hanging boughs' },
  params,

  generate({ params: p, rng, canvas }) {
    const { width: W, height: H } = canvas;
    // Stand the reference tree on the ground line and fit its height to the sheet.
    const scale = Math.min((H * 0.872) / (BOTTOM - TOP), (W * 0.93) / 790);
    const noise = createNoise(rng.int(0, 0x7fffffff));
    const sway = 9 * p.wobble;
    const place = ([x, y]: P): Vec2 => ({
      x: W / 2 + (x - AXIS + noise(x / 230, y / 230) * sway) * scale,
      y: H * 0.895 + (y - BOTTOM + noise(x / 230 + 31.7, y / 230 + 5.3) * sway) * scale,
    });
    const smooth = (points: readonly P[]): P[] =>
      catmullRom(
        points.map(([x, y]) => ({ x, y })),
        false,
        5,
      ).map((v): P => [v.x, v.y]);

    const tiers = HEMS.length;
    const hems = HEMS.map(smooth);

    // A skirt: its own hem below; above, a line tucked a little way up under
    // the hem of the skirt above (so that hem's shadow follows the same arc).
    const rings: Vec2[][] = hems.map((hem, i) => {
      const left = hem[0]!;
      const right = hem[hem.length - 1]!;
      let under: P[];
      if (i === 0) {
        under = [APEX];
      } else {
        const above = HEMS[i - 1]!;
        const [l, r] = TIPS[i - 1]!;
        // Only the flat of the hem above: its tips hang free.
        under = smooth(above.slice(l, above.length - r)).map(([x, y]): P => [x, y - 14]);
      }
      // The crown has no skirt above it: its sides run up to the peak, a little full.
      const hollow = i === 0 ? 0.44 : 0.58;
      const up = shoulder(left, under[0]!, 7, hollow);
      const down = shoulder(right, under[under.length - 1]!, 7, hollow).reverse();
      return [...up, ...under.slice(1, -1), ...down, right, ...hem.slice(1, -1).reverse(), left].map(place);
    });
    const edges: Vec2[][] = hems.map((hem) => hem.map(place));

    const trunk = TRUNK.map(place);
    const tilt = -Math.PI / 2 + rng.normal(0, 0.05);
    const star: Vec2[] = [];
    for (let i = 0; i < 10; i++) {
      const radius = (i % 2 === 0 ? STAR_RADIUS : STAR_RADIUS * 0.53) * (1 + rng.normal(0, 0.03));
      const angle = tilt + (i * Math.PI) / 5;
      star.push(place([STAR_CENTER[0] + Math.cos(angle) * radius, STAR_CENTER[1] + Math.sin(angle) * radius]));
    }

    // Ribbons of light: big tilted loops that lean one way and then the other,
    // so they cross over the front of the tree.
    const garlands: Vec2[][] = [];
    const strands = Math.round(p.garlands);
    const first = rng.chance(0.5) ? 1 : -1;
    const cx = W / 2;
    for (let k = 0; k < strands; k++) {
      const level = mix(0.2, 0.9, strands === 1 ? 0.5 : k / (strands - 1)) + rng.normal(0, 0.02);
      const yMid = mix(APEX[1], 1300, level);
      const rx = mix(120, 400, level) * rng.range(0.92, 1.06);
      const ry = rx * rng.range(0.1, 0.18);
      const lean = (k % 2 === 0 ? first : -first) * rng.range(0.22, 0.4);
      const start = rng.range(-0.95, -0.6) * Math.PI;
      const sweep = rng.range(1.65, 1.9) * Math.PI;
      const loop: Vec2[] = [];
      for (let n = 0; n <= 32; n++) {
        const angle = start + (n / 32) * sweep;
        const x = Math.cos(angle) * rx;
        loop.push(place([AXIS + x, yMid + Math.sin(angle) * ry + lean * x]));
      }
      garlands.push(loop);
    }

    // Baubles: on the visible part of a skirt, clear of its edge, the ribbons and each other.
    const unit = W / 800;
    const top = place(APEX).y;
    const bottom = place([AXIS, 1330]).y;
    const baubles: { center: Vec2; radius: number; color: string; tier: number }[] = [];
    const wanted = Math.round(p.ornaments);
    for (let attempt = 0; attempt < 2000 && baubles.length < wanted; attempt++) {
      const radius = rng.range(10, 16) * unit;
      const center: Vec2 = { x: rng.range(cx - 395 * scale, cx + 395 * scale), y: rng.range(top, bottom) };
      const tier = rings.findIndex((ring) => pointInPolygon(center, ring));
      if (tier < 0) continue;
      if (distanceToRing(center, rings[tier]!) < radius + 4 * unit) continue;
      if (garlands.some((g) => distanceToPath(center, g) < radius + 5 * unit)) continue;
      if (baubles.some((b) => distance(b.center, center) < b.radius + radius + 30 * unit)) continue;
      baubles.push({ center, radius, color: ACCENTS[baubles.length % ACCENTS.length]!, tier });
    }

    const frame: PathSpec[] = [
      ...edges.map((points): PathSpec => ({ points, color: 'leaf', size: 4, part: 'foliage' })),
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
          rings[i]!,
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
