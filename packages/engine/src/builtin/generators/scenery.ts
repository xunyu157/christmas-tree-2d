import { circlePoints } from '../../core/math/polygon';
import { mix, type Vec2 } from '../../core/math/vec';
import type { ParamSchema } from '../../core/plugin/params';
import { defineGenerator, type FillRegion, type PathSpec } from '../../core/plugin/types';

/**
 * Snow lying on the ground: a low, uneven bank across the bottom of the sheet,
 * a little higher in the middle where the tree stands.
 */
export const snowGround = defineGenerator({
  id: 'snow-ground',
  label: { zh: '雪地', en: 'Snowy ground' },
  params: {
    height: {
      type: 'number',
      label: { zh: '雪地高度', en: 'Height' },
      default: 0.15,
      min: 0.05,
      max: 0.4,
      step: 0.01,
    },
  } satisfies ParamSchema,

  generate({ params: p, rng, canvas }) {
    const { width: W, height: H } = canvas;
    const level = H * (1 - p.height);
    const crest: Vec2[] = [];
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const x = (W * i) / steps;
      const mound = Math.exp(-(((x - W / 2) / (W * 0.3)) ** 2)) * H * 0.022;
      crest.push({ x, y: level - mound + rng.normal(0, H * 0.006) });
    }
    return {
      frame: [{ points: crest, curve: true, color: 'snow', size: 3, part: 'ground' }],
      details: [],
      fills: [
        {
          rings: [[...crest, { x: W, y: H }, { x: 0, y: H }]],
          color: 'snow',
          part: 'ground',
        },
      ],
    };
  },
});

/**
 * A drift of snow under the tree and nowhere else: a low mound that fades out
 * to either side, leaving the corners of the sheet dark.
 */
export const snowMound = defineGenerator({
  id: 'snow-mound',
  stage: 'upright',
  label: { zh: '树下雪堆', en: 'Snow drift' },
  params: {
    width: {
      type: 'number',
      label: { zh: '雪堆宽度', en: 'Width' },
      default: 0.82,
      min: 0.4,
      max: 1,
      step: 0.01,
    },
  } satisfies ParamSchema,

  generate({ params: p, rng, canvas }) {
    const { width: W, height: H } = canvas;
    // A little to the right, as the wind left it; the dark corner is where a greeting goes.
    const center: Vec2 = { x: W * 0.54 + rng.normal(0, W * 0.01), y: H * 0.912 };
    const rx = (W * p.width) / 2;
    const ry = H * 0.056;
    const ring: Vec2[] = [];
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const wobble = 1 + rng.normal(0, 0.06);
      // Flatter on top than underneath.
      ring.push({
        x: center.x + Math.cos(a) * rx * wobble,
        y: center.y + Math.sin(a) * ry * wobble * (Math.sin(a) < 0 ? 0.75 : 1),
      });
    }
    return { frame: [], details: [], fills: [{ rings: [ring], color: 'snow', part: 'ground' }] };
  },
});

/** Snow in the air: flakes of different sizes scattered over the whole sheet. */
export const snowfall = defineGenerator({
  id: 'snowfall',
  label: { zh: '飘雪', en: 'Falling snow' },
  params: {
    flakes: {
      type: 'number',
      label: { zh: '雪花数量', en: 'Flakes' },
      default: 70,
      min: 0,
      max: 300,
      step: 1,
    },
  } satisfies ParamSchema,

  generate({ params: p, rng, canvas }) {
    const { width: W, height: H } = canvas;
    const details: PathSpec[] = [];
    // The count is for an upright 4:5 sheet; a wider one gets as many to the area.
    const flakes = Math.round(p.flakes * Math.max(1, W / (H * 0.8)));
    for (let i = 0; i < flakes; i++) {
      const at: Vec2 = { x: rng.range(W * 0.02, W * 0.98), y: rng.range(H * 0.02, H * 0.9) };
      // Mostly small and far away, a few large and close.
      const size = 1.1 + 3.4 * rng.next() ** 2.2;
      details.push({
        // A flake is a dot; the slight slant is the way it is falling.
        points: [at, { x: at.x + 0.5, y: at.y + 0.9 }],
        color: 'snow',
        size,
        part: 'snow',
      });
    }
    return { frame: [], details, fills: [] };
  },
});

/** Out-of-focus lights hanging in the dark behind the tree. */
export const bokeh = defineGenerator({
  id: 'bokeh',
  label: { zh: '光斑', en: 'Bokeh' },
  params: {
    lights: {
      type: 'number',
      label: { zh: '光斑数量', en: 'Lights' },
      default: 20,
      min: 0,
      max: 60,
      step: 1,
    },
  } satisfies ParamSchema,

  generate({ params: p, rng, canvas }) {
    const { width: W, height: H } = canvas;
    const fills: FillRegion[] = [];
    const lights = Math.round(p.lights * Math.max(1, W / (H * 0.8)));
    for (let i = 0; i < lights; i++) {
      const radius = (H / 1000) * rng.range(12, 34);
      const center: Vec2 = { x: rng.range(W * 0.04, W * 0.96), y: rng.range(H * 0.12, H * 0.85) };
      fills.push({ rings: [circlePoints(center, radius, 16)], color: 'accent2', part: 'bokeh' });
    }
    return { frame: [], details: [], fills };
  },
});

/** Mist drifting across the scene: wide, soft patches, thickest low down. */
export const mist = defineGenerator({
  id: 'mist',
  label: { zh: '雾气', en: 'Mist' },
  params: {
    density: {
      type: 'number',
      label: { zh: '浓度', en: 'Density' },
      default: 16,
      min: 0,
      max: 40,
      step: 1,
    },
  } satisfies ParamSchema,

  generate({ params: p, rng, canvas }) {
    const { width: W, height: H } = canvas;
    const fills: FillRegion[] = [];
    for (let i = 0; i < Math.round(p.density); i++) {
      const radius = (H / 1000) * rng.range(70, 190);
      // Gathered round the middle of the sheet and sinking towards the ground.
      const center: Vec2 = {
        x: W / 2 + rng.normal(0, H * 0.24),
        y: H * (0.3 + 0.62 * rng.next() ** 0.7),
      };
      fills.push({
        rings: [circlePoints(center, radius, 16)],
        color: rng.chance(0.5) ? 'leaf' : 'accent2',
        part: 'mist',
      });
    }
    return { frame: [], details: [], fills };
  },
});

/** Stars: specks scattered over the upper part of the sky, a few of them bright. */
export const stars = defineGenerator({
  id: 'stars',
  label: { zh: '星空', en: 'Stars' },
  params: {
    count: {
      type: 'number',
      label: { zh: '星星数量', en: 'Stars' },
      default: 90,
      min: 0,
      max: 300,
      step: 1,
    },
  } satisfies ParamSchema,

  generate({ params: p, rng, canvas }) {
    const { width: W, height: H } = canvas;
    const unit = H / 1000;
    const fills: FillRegion[] = [];
    for (let i = 0; i < Math.round(p.count); i++) {
      // Thickest at the top, thinning out towards the ground.
      const center: Vec2 = { x: rng.range(W * 0.01, W * 0.99), y: H * (0.02 + 0.7 * rng.next() ** 1.6) };
      const radius = unit * (0.9 + 2.4 * rng.next() ** 3);
      fills.push({ rings: [circlePoints(center, radius, 6, rng.range(0, 1))], color: 'accent4', part: 'starlight' });
    }
    return { frame: [], details: [], fills };
  },
});

/** The moon, high on one side of the sky. */
export const moon = defineGenerator({
  id: 'moon',
  label: { zh: '月亮', en: 'Moon' },
  params: {
    size: {
      type: 'number',
      label: { zh: '大小', en: 'Size' },
      default: 62,
      min: 30,
      max: 120,
      step: 1,
    },
  } satisfies ParamSchema,

  generate({ params: p, rng, canvas }) {
    const { width: W, height: H } = canvas;
    const side = rng.chance(0.5) ? 1 : -1;
    // Clear of the tree, which keeps to the middle of the sheet.
    const reach = Math.max(0.2, 0.5 - (H * 0.4) / W - 0.07);
    // On an upright sheet the tree fills the width: the moon goes up into a corner, above its shoulder.
    const upright = W < H * 1.1;
    const center: Vec2 = {
      x: W / 2 + side * W * (upright ? rng.range(0.33, 0.37) : rng.range(reach * 0.75, reach)),
      y: H * (upright ? rng.range(0.08, 0.12) : rng.range(0.14, 0.24)),
    };
    return {
      frame: [],
      details: [],
      fills: [{ rings: [circlePoints(center, (p.size * H) / 1000, 28)], color: 'star', part: 'moon' }],
    };
  },
});

/** Small trees a long way off, to either side of the one in front. */
export const farTrees = defineGenerator({
  id: 'far-trees',
  label: { zh: '远处的小树', en: 'Distant trees' },
  params: {
    count: {
      type: 'number',
      label: { zh: '数量', en: 'Trees' },
      default: 6,
      min: 0,
      max: 14,
      step: 1,
    },
  } satisfies ParamSchema,

  generate({ params: p, rng, canvas }) {
    const { width: W, height: H } = canvas;
    // The tree in front takes the middle; these keep to the sides.
    const clear = Math.min(W * 0.46, H * 0.36);
    const room = W / 2 - clear;
    const trees: { x: number; base: number; height: number }[] = [];
    const count = room < H * 0.08 ? 0 : Math.round(p.count);
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const far = rng.next(); // 0 near, 1 far away
      trees.push({
        x: W / 2 + side * (clear + room * rng.range(0.08, 0.96)),
        base: H * mix(0.93, 0.84, far),
        height: H * mix(0.34, 0.13, far) * rng.range(0.85, 1.15),
      });
    }
    // The furthest first, so nearer ones stand in front.
    trees.sort((a, b) => a.base - b.base);
    const fills: FillRegion[] = [];
    const frame: PathSpec[] = [];
    for (const tree of trees) {
      const half = tree.height * rng.range(0.24, 0.3);
      const tiers = 3;
      const left: Vec2[] = [];
      const right: Vec2[] = [];
      for (let k = 0; k < tiers; k++) {
        const top = tree.base - tree.height * (1 - k / tiers) * 0.94;
        const bottom = tree.base - tree.height * (1 - (k + 1) / tiers) * 0.94 - tree.height * 0.06;
        const reach = half * ((k + 1) / tiers) * rng.range(0.9, 1.08);
        const tuck = k === 0 ? 0 : half * (k / tiers) * 0.45;
        left.push({ x: tree.x - tuck, y: top }, { x: tree.x - reach, y: bottom });
        right.push({ x: tree.x + tuck, y: top }, { x: tree.x + reach, y: bottom });
      }
      const ring = [{ x: tree.x, y: tree.base - tree.height }, ...right.slice(1), ...left.slice(1).reverse()];
      fills.push({ rings: [ring], color: 'leaf', part: 'faraway' });
      frame.push({ points: ring, closed: true, color: 'ink', size: 2, part: 'faraway' });
    }
    return { frame, details: [], fills };
  },
});

/** Northern lights: curtains of green light hanging across the top of the sky, violet at their upper edge. */
export const aurora = defineGenerator({
  id: 'aurora',
  label: { zh: '极光', en: 'Northern lights' },
  params: {
    bands: {
      type: 'number',
      label: { zh: '光带', en: 'Bands' },
      default: 2,
      min: 1,
      max: 4,
      step: 1,
    },
  } satisfies ParamSchema,

  generate({ params: p, rng, canvas }) {
    const { width: W, height: H } = canvas;
    const unit = H / 1000;
    const fills: FillRegion[] = [];
    for (let b = 0; b < Math.round(p.bands); b++) {
      // The foot of the curtain: a slow wave across the sheet, each band at its own height.
      const level = H * (0.2 + 0.1 * b + rng.range(-0.02, 0.02));
      const swing = H * rng.range(0.03, 0.07);
      const phase = rng.range(0, Math.PI * 2);
      const waves = rng.range(1.1, 2.1);
      const from = W * rng.range(-0.05, 0.2);
      const to = W * rng.range(0.8, 1.05);
      const rays = Math.max(8, Math.round((to - from) / (unit * 14)));
      for (let i = 0; i <= rays; i++) {
        const s = i / rays;
        const x = from + (to - from) * s + rng.normal(0, unit * 6);
        const foot = level + Math.sin(phase + s * waves * Math.PI * 2) * swing;
        // Fainter towards either end of the band, and never two rays the same height.
        const tall = unit * (150 + 70 * Math.sin(phase * 3 + s * 23) + rng.range(-25, 25)) * (0.45 + 0.55 * Math.sin(Math.PI * s));
        const steps = 7;
        for (let k = 0; k < steps; k++) {
          const up = k / (steps - 1);
          fills.push({
            rings: [circlePoints({ x: x + rng.normal(0, unit * 3), y: foot - tall * up }, unit * (17 + 17 * up), 10)],
            // Green where the curtain is brightest, at its foot; violet where it thins out above.
            color: up < 0.45 ? '#6dffb4' : up < 0.75 ? '#62d8d0' : '#a98cff',
            part: up < 0.2 ? 'aurora' : up < 0.6 ? 'aurora-mid' : 'aurora-high',
          });
        }
      }
    }
    return { frame: [], details: [], fills };
  },
});
