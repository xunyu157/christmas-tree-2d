import { describe, expect, it } from 'vitest';
import { circlePoints, pointInPolygon } from '../math/polygon';
import { distance, type Vec2 } from '../math/vec';
import { createRng } from '../random/rng';
import { hatchRegion, type HatchOptions } from './hatch';
import { DEFAULT_HAND, humanize } from './humanize';
import { arcLengths, polylineLength, resample, smooth } from './path';

const line: Vec2[] = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 100, y: 50 },
];

describe('resample', () => {
  it('keeps the end points and the overall length', () => {
    const out = resample(line, 2.5);
    expect(out[0]).toEqual(line[0]);
    expect(out[out.length - 1]).toEqual(line[2]);
    // Cutting the corner slightly is expected; losing real length is not.
    expect(polylineLength(out)).toBeGreaterThan(149);
    expect(polylineLength(out)).toBeLessThanOrEqual(150.0001);
  });

  it('spaces samples evenly', () => {
    const out = resample([line[0]!, line[1]!], 2.5);
    for (let i = 1; i < out.length; i++) {
      expect(distance(out[i - 1]!, out[i]!)).toBeCloseTo(2.5, 6);
    }
  });
});

describe('smooth', () => {
  it('rounds corners without moving the ends', () => {
    const dense = resample(line, 2.5);
    const out = smooth(dense, 3);
    expect(out[0]).toEqual(dense[0]);
    expect(out[out.length - 1]).toEqual(dense[dense.length - 1]);
    const corner = dense.findIndex((p) => p.x === 100 && p.y === 0);
    expect(distance(out[corner]!, dense[corner]!)).toBeGreaterThan(0.1);
  });
});

describe('arcLengths', () => {
  it('accumulates distance', () => {
    expect(arcLengths(line)).toEqual([0, 100, 150]);
  });
});

describe('humanize', () => {
  const spec = { points: line, color: 'ink', size: 4 };
  const draw = (seed: number) => humanize(spec, 'line', createRng(seed), DEFAULT_HAND);

  it('is reproducible from its seed', () => {
    expect(draw(5)).toEqual(draw(5));
    expect(draw(5).points).not.toEqual(draw(6).points);
  });

  it('produces valid pressure and forward-moving time', () => {
    const { points } = draw(11);
    let previous = -1;
    for (const [, , pressure, t] of points) {
      expect(pressure).toBeGreaterThan(0);
      expect(pressure).toBeLessThanOrEqual(1);
      expect(t).toBeGreaterThanOrEqual(previous);
      previous = t;
    }
    expect(points[0]![3]).toBe(0);
  });

  it('wobbles, but stays close to the line it was asked to draw', () => {
    const { points } = draw(21);
    const reference = resample(line, 1);
    let worst = 0;
    for (const [x, y] of points) {
      let nearest = Infinity;
      for (const r of reference) nearest = Math.min(nearest, Math.hypot(x - r.x, y - r.y));
      worst = Math.max(worst, nearest);
    }
    expect(worst).toBeGreaterThan(0.2); // not a ruler-straight copy
    expect(worst).toBeLessThan(12); // nor wandering off
  });

  it('lands and lifts more lightly than it travels', () => {
    const { points } = draw(31);
    const middle = points[Math.floor(points.length / 2)]![2];
    expect(points[points.length - 1]![2]).toBeLessThan(middle);
  });
});

describe('hatchRegion', () => {
  const square: Vec2[] = [
    { x: 0, y: 0 },
    { x: 200, y: 0 },
    { x: 200, y: 200 },
    { x: 0, y: 200 },
  ];
  const options: HatchOptions = {
    angle: -0.6,
    spacing: 8,
    spacingJitter: 0.2,
    inset: 3,
    insetJitter: 1,
    clearance: 0,
    overshootChance: 0,
    overshoot: 0,
    minLength: 2,
    minRun: 3,
    maxRun: 8,
  };

  it('fills the region without leaving it', () => {
    const scribbles = hatchRegion([square], options, createRng(1));
    expect(scribbles.length).toBeGreaterThan(0);
    for (const scribble of scribbles) {
      expect(scribble.length).toBeGreaterThanOrEqual(2);
      for (const p of scribble) expect(pointInPolygon(p, square)).toBe(true);
    }
    const drawn = scribbles.reduce((sum, s) => sum + polylineLength(s), 0);
    // 200×200 at 8 apart is roughly 5000 units of line; allow for insets.
    expect(drawn).toBeGreaterThan(3500);
  });

  it('colours around holes', () => {
    const hole = circlePoints({ x: 100, y: 100 }, 40, 24);
    const scribbles = hatchRegion([square, hole], options, createRng(2));
    for (const scribble of scribbles) {
      // Every other segment is a hatch line; the ones between are the turn-arounds.
      for (let i = 0; i + 1 < scribble.length; i += 2) {
        const a = scribble[i]!;
        const b = scribble[i + 1]!;
        const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        expect(distance(middle, { x: 100, y: 100 })).toBeGreaterThan(38);
      }
    }
  });

  it('is reproducible from its seed', () => {
    expect(hatchRegion([square], options, createRng(3))).toEqual(
      hatchRegion([square], options, createRng(3)),
    );
  });
});
