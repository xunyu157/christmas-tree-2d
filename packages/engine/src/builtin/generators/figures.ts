import { circlePoints } from '../../core/math/polygon';
import type { Vec2 } from '../../core/math/vec';
import type { ParamSchema } from '../../core/plugin/params';
import { defineGenerator, type FillRegion } from '../../core/plugin/types';

/*
 * Things that stand in the snow to one side of the tree: a snowman, a street
 * lamp, a deer. Each is a handful of plain shapes; the brush of the look
 * decides how they are painted.
 */

const standing = {
  side: {
    type: 'number',
    label: { zh: '哪一侧（-1 左，1 右）', en: 'Side (-1 left, 1 right)' },
    default: 1,
    min: -1,
    max: 1,
    step: 2,
  },
  size: {
    type: 'number',
    label: { zh: '大小', en: 'Size' },
    default: 1,
    min: 0.6,
    max: 1.6,
    step: 0.05,
  },
} satisfies ParamSchema;

/**
 * Where a figure stands, and how big. `out` runs from 0, beside the tree, to 1,
 * at the edge of the sheet. On a sheet too narrow to leave room beside the tree
 * (an upright one) the figures are smaller and stand at its foot, in the corners.
 */
function footing(canvas: { width: number; height: number }, side: number, out: number): { at: Vec2; scale: number } {
  const { width: W, height: H } = canvas;
  const way = side < 0 ? -1 : 1;
  // The tree takes the middle of the sheet.
  const clear = Math.min(W * 0.46, H * 0.36);
  const room = W / 2 - clear;
  if (room < H * 0.2) {
    return { at: { x: W / 2 + way * (W / 2 - H * (0.06 + 0.19 * out)), y: H * 0.905 }, scale: 0.62 };
  }
  return { at: { x: W / 2 + way * (clear + room * out), y: H * 0.925 }, scale: 1 };
}

/** A little trodden snow for a figure to stand on. */
function patch(foot: Vec2, halfWidth: number, unit: number): FillRegion {
  const ring = circlePoints({ x: 0, y: 0 }, 1, 18).map((v) => ({
    x: foot.x + v.x * halfWidth,
    y: foot.y + (6 + v.y * 17) * unit,
  }));
  return { rings: [ring], color: 'snow', part: 'ground' };
}

const quad = (a: Vec2, b: Vec2, half: number): Vec2[] => {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const n = { x: (-(b.y - a.y) / length) * half, y: ((b.x - a.x) / length) * half };
  return [
    { x: a.x + n.x, y: a.y + n.y },
    { x: b.x + n.x, y: b.y + n.y },
    { x: b.x - n.x, y: b.y - n.y },
    { x: a.x - n.x, y: a.y - n.y },
  ];
};

/** A snowman in a hat and scarf, facing the tree. */
export const snowman = defineGenerator({
  id: 'snowman',
  label: { zh: '雪人', en: 'Snowman' },
  params: standing,

  generate({ params: p, rng, canvas }) {
    const { at: foot, scale } = footing(canvas, p.side, rng.range(0.16, 0.24));
    const u = (p.size * scale * canvas.height) / 1000;
    // It looks towards the tree.
    const f = p.side < 0 ? 1 : -1;
    const lean = rng.normal(0, 2.5) * u;
    const at = (dx: number, up: number): Vec2 => ({ x: foot.x + f * dx * u + (lean * up) / 200, y: foot.y - up * u });
    // The hat, and the patch round it that moves when it jumps.
    const hat = { center: at(0, 216), radius: 40 * u };
    const ball = (dx: number, up: number, r: number, color: string, n = 26): FillRegion => ({
      rings: [circlePoints(at(dx, up), r * u, n, rng.range(0, 1))],
      color,
      part: 'charm',
      // Touch any of the three snowballs and the hat jumps.
      ...(n > 20 ? { touch: 'hop' as const, focus: hat } : {}),
    });
    const shape = (points: Vec2[], color: string): FillRegion => ({ rings: [points], color, part: 'charm' });
    const twig = '#8a6548';
    const coal = '#221d2c';

    return {
      frame: [],
      details: [],
      fills: [
        patch(foot, 120 * u, u),
        // Arms first, so the body covers where they join.
        shape(quad(at(28, 128), at(74, 160), 2.6 * u), twig),
        shape(quad(at(58, 149), at(70, 172), 1.9 * u), twig),
        shape(quad(at(-28, 128), at(-72, 152), 2.6 * u), twig),
        shape(quad(at(-56, 143), at(-74, 136), 1.9 * u), twig),
        ball(0, 48, 52, 'snow'),
        ball(0, 124, 38, 'snow'),
        ball(0, 179, 27, 'snow'),
        // Scarf: once round the neck, one end hanging.
        shape([at(-27, 162), at(0, 157), at(27, 162), at(29, 150), at(0, 145), at(-29, 150)], '#c9353d'),
        shape([at(11, 150), at(22, 151), at(26, 125), at(21, 119), at(15, 122)], '#c9353d'),
        // Hat: brim, crown, band.
        shape([at(-31, 201), at(31, 201), at(31, 194), at(-31, 194)], '#4a4560'),
        { ...shape([at(-19, 234), at(19, 236), at(20, 200), at(-20, 200)], '#4a4560'), touch: 'hop', focus: hat },
        shape([at(-20, 209), at(20, 209), at(20, 201), at(-20, 201)], '#c9353d'),
        // Face.
        shape([at(5, 183), at(36, 177), at(5, 173)], '#f08a2b'),
        ball(-6, 188, 3.2, coal, 10),
        ball(13, 188, 3.2, coal, 10),
        ball(1, 138, 3.6, coal, 10),
        ball(0, 121, 3.6, coal, 10),
        ball(1, 104, 3.6, coal, 10),
      ],
    };
  },
});

/** An old street lamp, lit. */
export const lamp = defineGenerator({
  id: 'lamp',
  label: { zh: '路灯', en: 'Street lamp' },
  params: standing,

  generate({ params: p, rng, canvas }) {
    const { at: foot, scale } = footing(canvas, p.side, rng.range(0.26, 0.34));
    const u = (p.size * scale * canvas.height) / 1000;
    const at = (dx: number, up: number): Vec2 => ({ x: foot.x + dx * u, y: foot.y - up * u });
    const iron = '#55536b';
    const shape = (points: Vec2[], color: string): FillRegion => ({ rings: [points], color, part: 'charm' });
    return {
      frame: [],
      details: [],
      fills: [
        patch(foot, 80 * u, u),
        // The light it throws comes first: the lantern is painted over the middle of it.
        { rings: [circlePoints(at(0, 342), 30 * u, 20)], color: 'star', part: 'lamplight', touch: 'light' },
        shape([at(-17, 0), at(17, 0), at(9, 28), at(-9, 28)], iron),
        shape([at(-4.5, 26), at(4.5, 26), at(4, 312), at(-4, 312)], iron),
        shape([at(-11, 318), at(11, 318), at(11, 308), at(-11, 308)], iron),
        // Glass, wider at the top.
        shape([at(-13, 318), at(13, 318), at(22, 368), at(-22, 368)], 'star'),
        shape([at(-28, 368), at(28, 368), at(7, 392), at(-7, 392)], iron),
        { rings: [circlePoints(at(0, 398), 5 * u, 10)], color: iron, part: 'charm' },
      ],
    };
  },
});

// A deer seen from the side, facing right, in a box 100 high with its hooves on the bottom edge.
const DEER: readonly (readonly [number, number])[] = [
  [7, 44], [10, 40], [15, 41], [24, 39], [36, 41], [48, 41], [56, 38], [61, 29], [64, 20], [66, 14], [62, 6],
  [69, 11], [74, 12], [80, 15], [88, 20], [88.5, 23], [85, 25], [78, 25], [73, 27], [71, 34], [70, 44],
  [69, 52], [66, 58], [66, 60], [66.5, 76], [65.5, 90], [66.5, 100], [62.5, 100], [62, 90], [62.5, 77],
  [60, 62], [57, 62], [57, 76], [55, 89], [55.5, 100], [51.5, 100], [51.5, 89], [53, 76], [51, 63],
  [44, 65], [36, 63], [35, 66], [37, 78], [34, 86], [34.5, 100], [30.5, 100], [30, 87], [32, 78], [27, 68],
  [24, 70], [26, 80], [22, 88], [22, 100], [18, 100], [18, 87], [21, 79], [16, 68], [10, 58], [8, 50],
];
const ANTLERS: readonly (readonly (readonly [number, number])[])[] = [
  [[67, 15], [70, 15], [66, 2], [60, -9], [58, -8], [63, 3]],
  [[65, 5], [72, -4], [73.5, -3], [67.5, 6]],
  [[61, -3], [66, -13], [67.5, -12], [63.5, -2]],
  [[70, 14], [73, 14], [75, 3], [72, -6], [70.5, -5], [72.5, 3]],
];

/** A deer that has wandered up to look at the tree. */
export const deer = defineGenerator({
  id: 'deer',
  label: { zh: '小鹿', en: 'Deer' },
  params: standing,

  generate({ params: p, rng, canvas }) {
    const { at: foot, scale } = footing(canvas, p.side, rng.range(0.66, 0.78));
    const u = (p.size * scale * canvas.height * 1.55) / 1000;
    const f = p.side < 0 ? 1 : -1;
    const place = (points: readonly (readonly [number, number])[]): Vec2[] =>
      points.map(([x, y]) => ({ x: foot.x + f * (x - 45) * u, y: foot.y + (y - 100) * u }));
    return {
      frame: [],
      details: [],
      fills: [
        patch(foot, 95 * u * 0.65, u * 0.65),
        ...ANTLERS.map((tine): FillRegion => ({ rings: [place(tine)], color: '#a58468', part: 'figure' })),
        // Touch it and it lifts its head and shakes its ears.
        { rings: [place(DEER)], color: '#b9814f', part: 'figure', touch: 'nod', focus: { center: place([[74, 12]])[0]!, radius: 24 * u } },
        // Pale rump and a dark eye.
        { rings: [circlePoints(place([[12, 50]])[0]!, 4.2 * u, 10)], color: '#efe3d3', part: 'charm' },
        { rings: [circlePoints(place([[77, 19.5]])[0]!, 1.5 * u, 8)], color: '#221d2c', part: 'charm' },
      ],
    };
  },
});

/** A cabin a little way off, with a lit window and smoke going up from the chimney. */
export const cabin = defineGenerator({
  id: 'cabin',
  label: { zh: '小木屋', en: 'Cabin' },
  params: standing,

  generate({ params: p, rng, canvas }) {
    const { at: foot, scale } = footing(canvas, p.side, rng.range(0.6, 0.7));
    // Further off than the figures: smaller, and standing a little higher up the sheet.
    const u = (p.size * scale * canvas.height * 1.3) / 1000;
    const ground = { x: foot.x, y: foot.y - canvas.height * 0.03 };
    // Its window is on the side nearer the tree.
    const f = p.side < 0 ? 1 : -1;
    const at = (dx: number, up: number): Vec2 => ({ x: ground.x + f * dx * u, y: ground.y - up * u });
    const shape = (points: Vec2[], color: string, part = 'figure'): FillRegion => ({ rings: [points], color, part });
    const timber = '#5d4737';
    const dark = '#33273a';
    const pane = at(26, 36);
    const smoke: FillRegion[] = [];
    for (let i = 0; i < 6; i++) {
      // Each puff higher, wider and further downwind than the last.
      const drift = i * i * 2.2 + rng.normal(0, 3);
      smoke.push({
        rings: [circlePoints(at(-34 - drift, 136 + i * 24 + rng.normal(0, 4)), (11 + i * 5.5) * u, 12)],
        color: 'snow',
        part: 'smoke',
      });
    }
    return {
      frame: [],
      details: [],
      fills: [
        patch(ground, 130 * u, u),
        ...smoke,
        // The light the window throws comes first; the pane is painted over the middle of it.
        { rings: [circlePoints(pane, 15 * u, 18)], color: 'star', part: 'lamplight', touch: 'window' },
        // Chimney, behind the roof.
        shape([at(-42, 84), at(-26, 84), at(-26, 132), at(-42, 132)], '#6b4a3f'),
        shape([at(-46, 132), at(-22, 132), at(-22, 139), at(-46, 139)], 'snow', 'charm'),
        // Walls and door.
        shape([at(-62, 0), at(62, 0), at(62, 64), at(-62, 64)], timber),
        shape([at(-44, 0), at(-18, 0), at(-18, 42), at(-44, 42)], dark),
        // The window: a warm pane, crossed by its bars.
        shape([at(9, 22), at(43, 22), at(43, 50), at(9, 50)], 'star', 'charm'),
        shape(quad(at(26, 22), at(26, 50), 1.7 * u), dark),
        shape(quad(at(9, 36), at(43, 36), 1.7 * u), dark),
        // Roof, and the snow lying on it.
        shape([at(-78, 58), at(78, 58), at(0, 120)], dark),
        shape([at(-82, 60), at(-68, 56), at(0, 108), at(68, 56), at(82, 60), at(0, 126)], 'snow', 'charm'),
      ],
    };
  },
});
