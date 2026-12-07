import { distance, lerp, normalize, sub, type Vec2 } from '../math/vec';

/** Total length of a polyline. */
export function polylineLength(points: readonly Vec2[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1]!, points[i]!);
  return total;
}

/**
 * Re-sample a polyline at (approximately) equal arc-length steps.
 * The first and last points are kept exactly.
 */
export function resample(points: readonly Vec2[], spacing: number): Vec2[] {
  if (points.length < 2) return points.slice();
  const total = polylineLength(points);
  if (total < 1e-9) return [points[0]!, points[points.length - 1]!];

  const steps = Math.max(1, Math.round(total / spacing));
  const step = total / steps;
  const out: Vec2[] = [points[0]!];

  let segment = 1;
  let walked = 0; // arc length at points[segment - 1]
  for (let i = 1; i < steps; i++) {
    const target = i * step;
    while (segment < points.length - 1) {
      const d = distance(points[segment - 1]!, points[segment]!);
      if (walked + d >= target) break;
      walked += d;
      segment++;
    }
    const a = points[segment - 1]!;
    const b = points[segment]!;
    const d = distance(a, b);
    out.push(d < 1e-9 ? a : lerp(a, b, (target - walked) / d));
  }
  out.push(points[points.length - 1]!);
  return out;
}

/**
 * Laplacian smoothing: every interior point moves towards the middle of its
 * neighbours. End points stay put. Rounds off sharp corners the way a hand does.
 */
export function smooth(points: readonly Vec2[], iterations: number, strength = 0.5): Vec2[] {
  let current = points.slice();
  for (let n = 0; n < iterations; n++) {
    const next = current.slice();
    for (let i = 1; i < current.length - 1; i++) {
      const a = current[i - 1]!;
      const b = current[i]!;
      const c = current[i + 1]!;
      next[i] = {
        x: b.x + ((a.x + c.x) / 2 - b.x) * strength,
        y: b.y + ((a.y + c.y) / 2 - b.y) * strength,
      };
    }
    current = next;
  }
  return current;
}

/** Catmull–Rom spline through the given points. */
export function catmullRom(points: readonly Vec2[], closed: boolean, stepsPerSegment = 8): Vec2[] {
  const n = points.length;
  if (n < 3) return points.slice();
  const at = (i: number): Vec2 =>
    closed ? points[((i % n) + n) % n]! : points[Math.min(n - 1, Math.max(0, i))]!;

  const out: Vec2[] = [];
  const segments = closed ? n : n - 1;
  for (let i = 0; i < segments; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    for (let s = 0; s < stepsPerSegment; s++) {
      const t = s / stepsPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x:
          0.5 *
          (2 * p1.x +
            (-p0.x + p2.x) * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y:
          0.5 *
          (2 * p1.y +
            (-p0.y + p2.y) * t +
            (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
            (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  out.push(closed ? points[0]! : points[n - 1]!);
  return out;
}

/** Unit tangent at every point (central difference, one-sided at the ends). */
export function tangents(points: readonly Vec2[]): Vec2[] {
  const n = points.length;
  const out: Vec2[] = new Array<Vec2>(n);
  let previous: Vec2 = { x: 1, y: 0 };
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)]!;
    const b = points[Math.min(n - 1, i + 1)]!;
    previous = normalize(sub(b, a), previous);
    out[i] = previous;
  }
  return out;
}

/**
 * How sharply the path turns at each point: 0 on a straight run, 1 at a right
 * angle or tighter. `window` is how many samples to look either side.
 */
export function cornerness(points: readonly Vec2[], window = 2): number[] {
  const n = points.length;
  const out = new Array<number>(n).fill(0);
  for (let i = window; i < n - window; i++) {
    const before = normalize(sub(points[i]!, points[i - window]!));
    const after = normalize(sub(points[i + window]!, points[i]!));
    const cos = Math.min(1, Math.max(-1, before.x * after.x + before.y * after.y));
    out[i] = Math.min(1, Math.acos(cos) / (Math.PI / 2));
  }
  return out;
}

/** Cumulative arc length at every point; first entry is 0. */
export function arcLengths(points: readonly Vec2[]): number[] {
  const out = new Array<number>(points.length).fill(0);
  for (let i = 1; i < points.length; i++) {
    out[i] = out[i - 1]! + distance(points[i - 1]!, points[i]!);
  }
  return out;
}
