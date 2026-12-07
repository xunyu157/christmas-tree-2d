import { hashSeed } from '../../core/random/rng';

/**
 * Which frame of the "boil" is showing at a given moment.
 *
 * The value only changes `fps` times a second and holds still in between.
 * That stepping is the whole effect: lines that jump a few times a second read
 * as redrawn-by-hand animation, while lines that move every frame read as a
 * wobble filter.
 */
export function boilFrame(nowMs: number, fps: number): number {
  return Math.floor((nowMs * fps) / 1000);
}

/** Where in the shove field a given boil frame samples from. Both components are in [0, 1]. */
export function boilOffset(frame: number): readonly [x: number, y: number] {
  const h = hashSeed('boil', frame);
  return [(h & 0xffff) / 0xffff, (h >>> 16) / 0xffff];
}
