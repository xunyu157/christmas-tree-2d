import type { Stroke, StrokePoint, StrokeRole } from '../document/types';
import { clamp, perp, smoothstep, type Vec2 } from '../math/vec';
import type { PathSpec } from '../plugin/types';
import { createNoise, noise1D } from '../random/noise';
import type { Rng } from '../random/rng';
import { arcLengths, catmullRom, cornerness, resample, smooth, tangents } from './path';

/** How steady, fast and heavy the drawing hand is. All distances are document units. */
export interface HandOptions {
  /** Distance between samples along a stroke. */
  spacing: number;
  /** How far the line strays sideways from where it was aimed. */
  wobble: number;
  /** Wavelength of that straying; longer is a slower drift. */
  wobbleLength: number;
  /** How much a long line bows, as a fraction of its length. */
  bow: number;
  /** Furthest a stroke may run past (or stop short of) its intended end. */
  overshoot: number;
  /** Corner-rounding passes; 0 keeps corners sharp. */
  rounding: number;
  /** Units per second on a straight run. */
  speed: number;
  /** 0–1: how much the hand slows for corners. */
  cornerSlowdown: number;
  /** Typical pressure, 0–1. */
  pressure: number;
  /** 0–1: how much pressure wanders along the stroke. */
  pressureJitter: number;
  /** 0–1: how much lighter the stroke is where the pen lands and lifts. */
  taper: number;
}

export const DEFAULT_HAND: HandOptions = {
  spacing: 2.5,
  wobble: 1.5,
  wobbleLength: 95,
  bow: 0.006,
  overshoot: 5,
  rounding: 2,
  speed: 760,
  cornerSlowdown: 0.6,
  pressure: 0.82,
  pressureJitter: 0.14,
  taper: 0.75,
};

/** Lengthen (positive) or shorten (negative) one end of a polyline along its own direction. */
function adjustEnd(points: Vec2[], atStart: boolean, amount: number, spacing: number): Vec2[] {
  if (points.length < 2 || Math.abs(amount) < 0.25) return points;
  const pts = atStart ? points.slice().reverse() : points.slice();

  if (amount > 0) {
    const last = pts[pts.length - 1]!;
    const before = pts[Math.max(0, pts.length - 4)]!;
    const dx = last.x - before.x;
    const dy = last.y - before.y;
    const l = Math.hypot(dx, dy) || 1;
    const steps = Math.max(1, Math.round(amount / spacing));
    for (let i = 1; i <= steps; i++) {
      const d = (amount * i) / steps;
      pts.push({ x: last.x + (dx / l) * d, y: last.y + (dy / l) * d });
    }
  } else {
    let remaining = -amount;
    while (pts.length > 2 && remaining > 0) {
      const a = pts[pts.length - 2]!;
      const b = pts[pts.length - 1]!;
      remaining -= Math.hypot(b.x - a.x, b.y - a.y);
      pts.pop();
    }
  }
  return atStart ? pts.reverse() : pts;
}

/**
 * Turn a clean geometric path into a stroke that looks hand-drawn: it wobbles,
 * bows, misses its end points slightly, presses harder at corners, lands and
 * lifts lightly, and takes a believable amount of time.
 */
export function humanize(spec: PathSpec, role: StrokeRole, rng: Rng, hand: HandOptions): Stroke {
  const closed = spec.closed === true;
  let path: Vec2[];
  if (spec.curve) {
    path = catmullRom(spec.points, closed);
  } else {
    path = closed ? [...spec.points, spec.points[0]!] : spec.points.slice();
  }
  if (path.length < 2) throw new Error('humanize: a path needs at least two points');

  path = resample(path, hand.spacing);
  if (!spec.curve && hand.rounding > 0) path = smooth(path, Math.round(hand.rounding));

  // Sideways shake plus a gentle overall bow.
  const noise = createNoise(rng.fork('wobble').seed);
  const lane = rng.range(0, 1000);
  {
    const s = arcLengths(path);
    const total = s[s.length - 1]! || 1;
    const tan = tangents(path);
    const bow = clamp(rng.normal(0, hand.bow) * total, -hand.wobble * 4, hand.wobble * 4);
    path = path.map((p, i) => {
      const t = tan[i]!;
      const n = perp(t);
      const along = s[i]! / hand.wobbleLength;
      const side =
        hand.wobble * noise1D(noise, along, lane) + bow * Math.sin((Math.PI * s[i]!) / total);
      const drift = hand.wobble * 0.4 * noise1D(noise, along, lane + 1);
      return { x: p.x + n.x * side + t.x * drift, y: p.y + n.y * side + t.y * drift };
    });
  }

  // The hand rarely stops exactly where it meant to.
  path = adjustEnd(path, true, rng.range(-0.25, 0.6) * hand.overshoot, hand.spacing);
  path = adjustEnd(path, false, rng.range(-0.35, 1) * hand.overshoot, hand.spacing);

  const s = arcLengths(path);
  const total = s[s.length - 1]! || 1;
  const corner = cornerness(path, 2);
  const landing = Math.min(16, total * 0.2);
  const lifting = Math.min(26, total * 0.3);
  const easing = Math.min(30, total * 0.25);

  const points: StrokePoint[] = [];
  let time = 0;
  for (let i = 0; i < path.length; i++) {
    const p = path[i]!;
    const at = s[i]!;
    const c = corner[i]!;

    const rampIn = smoothstep(0, landing, at);
    const rampOut = smoothstep(0, lifting, total - at);
    const taper = (1 - hand.taper * 0.65 * (1 - rampIn)) * (1 - hand.taper * 0.85 * (1 - rampOut));
    const wander = 1 + hand.pressureJitter * noise1D(noise, at / 70, lane + 2);
    const pressure = clamp(hand.pressure * wander * taper + 0.12 * c, 0.04, 1);

    if (i > 0) {
      const ease = 0.45 + 0.55 * Math.min(smoothstep(0, easing, at), smoothstep(0, easing, total - at));
      const velocity = hand.speed * (1 - hand.cornerSlowdown * c) * ease;
      time += ((at - s[i - 1]!) / Math.max(1, velocity)) * 1000;
    }
    points.push([p.x, p.y, pressure, time]);
  }

  const stroke: Stroke = { role, color: spec.color, size: spec.size, seed: rng.fork('stroke').seed, points };
  if (spec.part) stroke.part = spec.part;
  return stroke;
}
