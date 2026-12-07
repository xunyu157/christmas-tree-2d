import { describe, expect, it } from 'vitest';
import { createRng, hashSeed } from './rng';

const take = (seed: number, count: number): number[] => {
  const rng = createRng(seed);
  return Array.from({ length: count }, () => rng.next());
};

describe('createRng', () => {
  it('gives the same sequence for the same seed', () => {
    expect(take(42, 50)).toEqual(take(42, 50));
  });

  it('gives a different sequence for a different seed', () => {
    expect(take(42, 50)).not.toEqual(take(43, 50));
  });

  it('stays inside [0, 1)', () => {
    for (const v of take(7, 5000)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('respects range and int bounds', () => {
    const rng = createRng(3);
    for (let i = 0; i < 2000; i++) {
      const r = rng.range(-5, 5);
      expect(r).toBeGreaterThanOrEqual(-5);
      expect(r).toBeLessThan(5);
      const n = rng.int(2, 4);
      expect([2, 3, 4]).toContain(n);
    }
  });

  it('forks into streams that depend only on the seed and the key', () => {
    const a = createRng(9);
    a.next(); // consuming the parent must not change what a fork yields
    const b = createRng(9);
    expect(a.fork('x').next()).toBe(b.fork('x').next());
    expect(b.fork('x').next()).not.toBe(b.fork('y').next());
  });

  it('refuses to pick from nothing', () => {
    expect(() => createRng(1).pick([])).toThrow();
  });
});

describe('hashSeed', () => {
  it('is stable and sensitive to every part', () => {
    expect(hashSeed(1, 'a')).toBe(hashSeed(1, 'a'));
    expect(hashSeed(1, 'a')).not.toBe(hashSeed(1, 'b'));
    expect(hashSeed(1, 'a')).not.toBe(hashSeed(2, 'a'));
    expect(Number.isInteger(hashSeed('anything'))).toBe(true);
  });
});
