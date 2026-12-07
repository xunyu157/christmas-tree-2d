import { boundsOf, distanceToRing } from '../math/polygon';
import { rotate, type Vec2 } from '../math/vec';
import type { Rng } from '../random/rng';

export interface HatchOptions {
  /** Direction of the hatch lines, radians. */
  angle: number;
  /** Distance between neighbouring lines. */
  spacing: number;
  /** 0–1: how uneven that distance is. */
  spacingJitter: number;
  /** How far each line stops short of the region's edge. */
  inset: number;
  /** Random variation of the inset, either way. */
  insetJitter: number;
  /**
   * Line ends are pulled in until they are at least this far from the outline
   * in every direction. Set it to about half the width of the mark to keep the
   * colour inside the lines; 0 turns it off.
   */
  clearance: number;
  /** Chance that a line end runs past the edge instead ("colouring outside the lines"). */
  overshootChance: number;
  /** How far past the edge it runs when it does. */
  overshoot: number;
  /** Lines shorter than this are dropped. */
  minLength: number;
  /** Fewest and most back-and-forth passes before the hand lifts. */
  minRun: number;
  maxRun: number;
}

interface Segment {
  a: number;
  b: number;
}

interface HatchLine {
  y: number;
  segments: Segment[];
}

/** Where a set of parallel lines crosses a region, in a frame rotated so the lines are horizontal. */
function hatchLines(rings: readonly Vec2[][], opts: HatchOptions, rng: Rng): HatchLine[] {
  const turned = rings.map((ring) => ring.map((p) => rotate(p, -opts.angle)));
  const box = boundsOf(turned.flat());
  const lines: HatchLine[] = [];

  // Keep the first and last lines far enough in that the width of the mark
  // itself does not spill over the edge.
  const margin = Math.max(0, opts.inset);
  let y = box.minY + margin + opts.spacing * rng.range(0.05, 0.5);
  while (y < box.maxY - margin * 0.5) {
    const crossings: number[] = [];
    for (const ring of turned) {
      for (let i = 0; i < ring.length; i++) {
        const p = ring[i]!;
        const q = ring[(i + 1) % ring.length]!;
        if (p.y <= y !== q.y <= y) {
          crossings.push(p.x + ((y - p.y) / (q.y - p.y)) * (q.x - p.x));
        }
      }
    }
    crossings.sort((m, n) => m - n);

    // Where a line ends: usually a little short of the edge and clear of the
    // outline, occasionally deliberately past it.
    const lineY = y;
    const end = (edge: number, inward: 1 | -1, other: number): number => {
      if (rng.chance(opts.overshootChance)) return edge - inward * opts.overshoot * rng.range(0.3, 1);
      let at = edge + inward * (opts.inset + rng.range(-opts.insetJitter, opts.insetJitter));
      if (opts.clearance <= 0) return at;
      // The edge may run nearly parallel to the line, so stepping back along
      // the line is not enough; walk inward until the outline is far enough away.
      const step = Math.max(1, opts.clearance * 0.25);
      for (let n = 0; n < 400 && inward * (other - at) > 0; n++) {
        const p = rotate({ x: at, y: lineY }, opts.angle);
        let nearest = Infinity;
        for (const ring of rings) nearest = Math.min(nearest, distanceToRing(p, ring));
        if (nearest >= opts.clearance) break;
        at += inward * step;
      }
      return at;
    };

    const segments: Segment[] = [];
    for (let i = 0; i + 1 < crossings.length; i += 2) {
      const a = end(crossings[i]!, 1, crossings[i + 1]!);
      const b = end(crossings[i + 1]!, -1, crossings[i]!);
      if (b - a >= opts.minLength) segments.push({ a, b });
    }
    if (segments.length > 0) lines.push({ y, segments });

    y += opts.spacing * (1 + rng.range(-opts.spacingJitter, opts.spacingJitter));
  }
  return lines;
}

interface Chain {
  points: Vec2[];
  last: Segment;
  count: number;
  limit: number;
  leftToRight: boolean;
}

/**
 * Colour in a region the way a hand does: back-and-forth scribbles that follow
 * the shape, lifting every so often. Returns one polyline per scribble.
 */
export function hatchRegion(rings: readonly Vec2[][], opts: HatchOptions, rng: Rng): Vec2[][] {
  const lines = hatchLines(rings, opts, rng);
  const finished: Vec2[][] = [];
  let active: Chain[] = [];

  const close = (chain: Chain): void => {
    finished.push(chain.points.map((p) => rotate(p, opts.angle)));
  };
  const extend = (chain: Chain, segment: Segment, y: number): void => {
    if (chain.leftToRight) chain.points.push({ x: segment.a, y }, { x: segment.b, y });
    else chain.points.push({ x: segment.b, y }, { x: segment.a, y });
    chain.leftToRight = !chain.leftToRight;
    chain.last = segment;
    chain.count++;
  };

  for (const line of lines) {
    const continuing: Chain[] = [];
    const used = new Set<Chain>();

    for (const segment of line.segments) {
      const chain = active.find(
        (c) =>
          !used.has(c) &&
          c.count < c.limit &&
          Math.min(c.last.b, segment.b) - Math.max(c.last.a, segment.a) > 0,
      );
      if (chain) {
        used.add(chain);
        extend(chain, segment, line.y);
        continuing.push(chain);
      } else {
        const fresh: Chain = {
          points: [],
          last: segment,
          count: 0,
          limit: rng.int(opts.minRun, opts.maxRun),
          leftToRight: rng.chance(0.5),
        };
        extend(fresh, segment, line.y);
        continuing.push(fresh);
      }
    }

    for (const chain of active) if (!used.has(chain)) close(chain);
    active = continuing;
  }
  for (const chain of active) close(chain);

  return finished;
}
