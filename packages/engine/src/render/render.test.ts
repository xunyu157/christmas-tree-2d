import { describe, expect, it } from 'vitest';
import type { PigmentRibbon } from '../core/plugin/types';
import { boilFrame, boilOffset } from './animator/boil';
import { DrawOnPlayer } from './animator/DrawOnPlayer';
import { FLOATS_PER_VERTEX, RibbonBatch, type RibbonSink } from './painter/ribbonBatch';
import { generatePaperField } from './paper/paperField';

function ribbon(count: number, step = 10): PigmentRibbon {
  return {
    layer: 'line',
    seed: 1,
    material: { color: [0.2, 0.4, 0.6], softness: 0, roughness: 0, streak: 0 },
    points: Array.from({ length: count }, (_, i) => ({
      x: i * step,
      y: 0,
      halfWidth: 2,
      flow: 1,
      t: i * 100,
    })),
  };
}

describe('RibbonBatch', () => {
  it('builds two vertices per point plus a cap at each end', () => {
    const batch = new RibbonBatch();
    batch.add(ribbon(5), 0, 4);
    expect(batch.vertexCount).toBe(5 * 2 + 4);
    expect(batch.indexCount).toBe(4 * 6 + 12);
  });

  it('puts the edges half a width either side of the path', () => {
    const batch = new RibbonBatch();
    batch.add(ribbon(3), 0, 2);
    // First body vertex is the left edge of point 0: (0, +2), across = +1.
    expect(Array.from(batch.vertices.slice(0, 4))).toEqual([0, 2, 1, 0]);
    expect(Array.from(batch.vertices.slice(FLOATS_PER_VERTEX, FLOATS_PER_VERTEX + 4))).toEqual([0, -2, -1, 0]);
  });

  it('draws the same triangles whether a ribbon arrives whole or in pieces', () => {
    const whole = new RibbonBatch();
    whole.add(ribbon(9), 0, 8);
    const pieces = new RibbonBatch();
    const r = ribbon(9);
    pieces.add(r, 0, 3);
    pieces.add(r, 3, 8);
    // The shared edge is emitted twice, so two more vertices but no more triangles.
    expect(pieces.indexCount).toBe(whole.indexCount);
    expect(pieces.vertexCount).toBe(whole.vertexCount + 2);
  });

  it('ignores empty ranges and can be reused after clear', () => {
    const batch = new RibbonBatch();
    batch.add(ribbon(4), 2, 2);
    expect(batch.isEmpty).toBe(true);
    batch.add(ribbon(4), 0, 3);
    batch.clear();
    expect(batch.isEmpty).toBe(true);
  });

  it('grows to hold large drawings', () => {
    const batch = new RibbonBatch();
    batch.add(ribbon(5000, 1), 0, 4999);
    expect(batch.vertexCount).toBe(5000 * 2 + 4);
    expect(batch.vertices.length).toBeGreaterThanOrEqual(batch.vertexCount * FLOATS_PER_VERTEX);
  });
});

describe('DrawOnPlayer', () => {
  const record = (): RibbonSink & { calls: [number, number][] } => {
    const calls: [number, number][] = [];
    return { calls, add: (_ribbon, from, to) => calls.push([from, to]) };
  };

  it('hands over each piece of a stroke exactly once, in order', () => {
    const player = new DrawOnPlayer([{ ribbon: ribbon(6), start: 1000 }], 1600);
    const sink = record();
    player.advance(900, sink); // before the pen touches down
    player.advance(1250, sink); // points at t=100 and t=200 are due
    player.advance(1250, sink); // nothing new
    player.advance(5000, sink);
    expect(sink.calls).toEqual([
      [0, 2],
      [2, 5],
    ]);
    expect(player.finished).toBe(true);
  });

  it('finishes immediately when asked, and can start over', () => {
    const player = new DrawOnPlayer(
      [
        { ribbon: ribbon(4), start: 0 },
        { ribbon: ribbon(3), start: 500 },
      ],
      900,
    );
    const sink = record();
    player.advance(Infinity, sink);
    expect(sink.calls).toEqual([
      [0, 3],
      [0, 2],
    ]);
    expect(player.finished).toBe(true);

    player.reset();
    expect(player.finished).toBe(false);
    player.advance(Infinity, sink);
    expect(sink.calls).toHaveLength(4);
  });
});

describe('boil', () => {
  it('holds still between ticks instead of moving every frame', () => {
    // At 8 changes a second, every screen frame inside the same 125 ms shows the same drawing.
    const shown = [0, 16, 33, 50, 100, 124].map((ms) => boilFrame(ms, 8));
    expect(new Set(shown).size).toBe(1);
    expect(boilFrame(125, 8)).toBe(boilFrame(124, 8) + 1);
  });

  it('changes exactly as many times a second as asked', () => {
    const frames = new Set<number>();
    for (let ms = 0; ms < 1000; ms += 1000 / 60) frames.add(boilFrame(ms, 8));
    expect(frames.size).toBe(8);
  });

  it('moves somewhere new on each tick, reproducibly', () => {
    expect(boilOffset(3)).toEqual(boilOffset(3));
    expect(boilOffset(3)).not.toEqual(boilOffset(4));
    for (let frame = 0; frame < 50; frame++) {
      for (const v of boilOffset(frame)) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('generatePaperField', () => {
  const field = generatePaperField(1, 128);

  it('is reproducible from its seed', () => {
    expect(generatePaperField(1, 128).data).toEqual(field.data);
    expect(generatePaperField(2, 128).data).not.toEqual(field.data);
  });

  it('has tooth heights spread evenly, so pressure maps directly to coverage', () => {
    const tooth: number[] = [];
    for (let i = 0; i < field.data.length; i += 4) tooth.push(field.data[i]!);
    tooth.sort((a, b) => a - b);
    const at = (q: number): number => tooth[Math.floor(q * (tooth.length - 1))]! / 255;
    expect(at(0.25)).toBeCloseTo(0.25, 1);
    expect(at(0.5)).toBeCloseTo(0.5, 1);
    expect(at(0.75)).toBeCloseTo(0.75, 1);
  });

  it('is fully opaque', () => {
    for (let i = 3; i < field.data.length; i += 4) expect(field.data[i]).toBe(255);
  });
});
