import type { PlacedObject } from '@christmastree-2d/engine';
import { describe, expect, it } from 'vitest';
import { onTree, rehang, type Ring } from './rehang';

const square = (x: number, y: number, size: number): Ring => [
  { x, y },
  { x: x + size, y },
  { x: x + size, y: y + size },
  { x, y: y + size },
];
const thing = (id: string, x: number, y: number): PlacedObject => ({ id, sticker: 'bow', x, y, size: 60, seed: 1 });

describe('rehang', () => {
  const before = [square(0, 0, 100)];
  const after = [square(200, 0, 100)];

  it('moves an ornament that would hang in the air onto the new tree', () => {
    const [moved] = rehang([thing('a', 50, 50)], before, after);
    expect(onTree(moved!.x, moved!.y, after)).toBe(true);
    expect(moved!.y).toBeCloseTo(50, 6);
  });

  it('leaves alone what is still on the tree, and what never was', () => {
    const still = thing('b', 250, 50);
    const onSnow = thing('c', 400, 300);
    expect(rehang([still, onSnow], [...before, ...after], after)).toEqual([still, onSnow]);
  });

  it('does nothing when there is no tree to hang on', () => {
    const items = [thing('a', 50, 50)];
    expect(rehang(items, before, [])).toBe(items);
  });
});
