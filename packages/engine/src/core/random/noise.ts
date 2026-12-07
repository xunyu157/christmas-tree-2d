import { createNoise2D } from 'simplex-noise';
import { createRng } from './rng';

/** Smooth 2D noise in [-1, 1], fully determined by `seed`. */
export type Noise2D = (x: number, y: number) => number;

export function createNoise(seed: number): Noise2D {
  return createNoise2D(createRng(seed).next);
}

/** Smooth 1D noise in [-1, 1] along a line; `lane` selects an independent track. */
export function noise1D(noise: Noise2D, x: number, lane = 0): number {
  return noise(x, lane * 17.31 + 0.5);
}
