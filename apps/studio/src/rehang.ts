import type { Hotspot, PlacedObject } from '@christmastree-2d/engine';

export type Ring = readonly { x: number; y: number }[];
export const boughs = (spots: readonly Hotspot[]): Ring[] => spots.flatMap((s) => (s.kind === 'foliage' && s.ring ? [s.ring] : []));
function inRing(x: number, y: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
export const onTree = (x: number, y: number, rings: readonly Ring[]): boolean => rings.some((ring) => inRing(x, y, ring));

/**
 * Ornaments that hung on the old tree and would hang in the air beside the
 * new one are moved the shortest way onto it. Those the maker stood somewhere
 * else (a present on the snow) stay where they were put.
 */
export function rehang(items: PlacedObject[], before: readonly Ring[], after: readonly Ring[]): PlacedObject[] {
  if (after.length === 0) return items;
  const middles = after.map((ring) => ({
    x: ring.reduce((sum, p) => sum + p.x, 0) / ring.length,
    y: ring.reduce((sum, p) => sum + p.y, 0) / ring.length,
  }));
  return items.map((o) => {
    if (!onTree(o.x, o.y, before) || onTree(o.x, o.y, after)) return o;
    const to = middles.reduce((best, m) => (Math.hypot(m.x - o.x, m.y - o.y) < Math.hypot(best.x - o.x, best.y - o.y) ? m : best));
    for (let t = 0.04; t <= 1; t += 0.04) {
      const x = o.x + (to.x - o.x) * t;
      const y = o.y + (to.y - o.y) * t;
      // A little further than the very edge, so it sits on the bough and not on its tip.
      if (onTree(x, y, after)) return { ...o, x: x + (to.x - o.x) * 0.06, y: y + (to.y - o.y) * 0.06 };
    }
    return o;
  });
}
