import { describe, expect, it } from 'vitest';
import { mixColor, parseColor, toHex, toneColor } from './color/color';
import { centerOf, crossingsAtX, crossingsAtY, distanceToPath } from './math/polygon';
import type { PigmentRibbon } from './plugin/types';
import { createRng } from './random/rng';
import { schedule } from './timeline/schedule';

const lightness = ([r, g, b]: readonly [number, number, number]): number =>
  0.299 * r + 0.587 * g + 0.114 * b;

describe('colour helpers', () => {
  const green = parseColor('#3e9b55');

  it('writes colours back out as hex', () => {
    expect(toHex(parseColor('#3e9b55'))).toBe('#3e9b55');
    expect(toHex([1, 1, 1])).toBe('#ffffff');
  });

  it('blends two colours', () => {
    expect(mixColor([0, 0, 0], [1, 1, 1], 0.25)).toEqual([0.25, 0.25, 0.25]);
    expect(mixColor(green, [1, 1, 1], 0)).toEqual(green);
  });

  it('makes shadows darker and highlights lighter, a step at a time', () => {
    const shades = [-2, -1, 0, 1, 2].map((step) => lightness(toneColor(green, step)));
    for (let i = 1; i < shades.length; i++) expect(shades[i]).toBeGreaterThan(shades[i - 1]!);
    expect(toneColor(green, 0)).toEqual(expect.arrayContaining([expect.closeTo(green[0], 3)]));
  });

  it('pushes shadows towards blue and highlights towards yellow', () => {
    const shadow = toneColor(green, -2);
    const highlight = toneColor(green, 2);
    expect(shadow[2] / shadow[0]).toBeGreaterThan(highlight[2] / highlight[0]);
  });
});

describe('polygon helpers', () => {
  const square = [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 10 },
    { x: 0, y: 10 },
  ];

  it('finds where a line crosses an outline', () => {
    expect(crossingsAtY(square, 4)).toEqual([0, 10]);
    expect(crossingsAtX(square, 7)).toEqual([0, 10]);
    expect(crossingsAtY(square, 20)).toEqual([]);
  });

  it('finds the middle of a shape', () => {
    expect(centerOf(square)).toEqual({ x: 5, y: 5 });
  });

  it('measures distance to an open path without closing it', () => {
    const path = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ];
    expect(distanceToPath({ x: 5, y: 3 }, path)).toBe(3);
    // The far corner is 10 from either end; a closed ring would pass straight through here.
    expect(distanceToPath({ x: 0, y: 10 }, path)).toBe(10);
  });
});

describe('schedule', () => {
  const mark = (duration: number): PigmentRibbon => ({
    layer: 'paint',
    seed: 1,
    material: { color: [0, 0, 0], softness: 0, roughness: 0, streak: 0 },
    points: [
      { x: 0, y: 0, halfWidth: 1, flow: 1, t: 0 },
      { x: 1, y: 0, halfWidth: 1, flow: 1, t: duration },
    ],
  });

  it('follows a long stroke with a real pause and a dab with a flick', () => {
    const long = schedule([{ role: 'fill', ribbons: [mark(800)] }], createRng(1)).duration;
    expect(long).toBeGreaterThan(250 + 800 + 30);

    const dabs = Array.from({ length: 1000 }, () => ({ role: 'fill' as const, ribbons: [mark(10)] }));
    const quick = schedule(dabs, createRng(1)).duration;
    expect(quick).toBeLessThanOrEqual(250 + 1000 * 15);
  });

  it('starts each stroke only after the one before has finished', () => {
    const { ribbons } = schedule(
      [
        { role: 'line', ribbons: [mark(300)] },
        { role: 'line', ribbons: [mark(300)] },
      ],
      createRng(2),
    );
    expect(ribbons[1]!.start).toBeGreaterThan(ribbons[0]!.start + 300);
  });
});
