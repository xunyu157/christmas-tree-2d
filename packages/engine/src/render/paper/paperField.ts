import { createRng, type Rng } from '../../core/random/rng';

/**
 * A square, seamlessly tiling sheet of noise that stands in for paper.
 * Generated in code, so there are no texture files and nothing to license.
 *
 * Channels (RGBA, 8 bits each):
 *  - R  paper tooth: height of the surface, with every height equally common,
 *       so "pressure 0.6" covers 60% of the sheet
 *  - G  fine grit, independent of the tooth; used for ragged edges and streaks
 *  - B  slow drift; used for mottling and for the wobble of the "boil"
 *  - A  always 255
 */
export interface PaperField {
  size: number;
  data: Uint8Array;
}

interface Octave {
  /** Lattice cells across the tile; more cells means finer detail. */
  period: number;
  weight: number;
}

/** Sum of tiling value-noise octaves. */
function tilingNoise(size: number, octaves: readonly Octave[], rng: Rng): Float32Array {
  const out = new Float32Array(size * size);
  for (const { period, weight } of octaves) {
    const lattice = new Float32Array(period * period);
    for (let i = 0; i < lattice.length; i++) lattice[i] = rng.next();

    const scale = period / size;
    for (let y = 0; y < size; y++) {
      const fy = y * scale;
      const y0 = Math.floor(fy);
      const y1 = (y0 + 1) % period;
      let ty = fy - y0;
      ty = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < size; x++) {
        const fx = x * scale;
        const x0 = Math.floor(fx);
        const x1 = (x0 + 1) % period;
        let tx = fx - x0;
        tx = tx * tx * (3 - 2 * tx);
        const top = lattice[y0 * period + x0]! * (1 - tx) + lattice[y0 * period + x1]! * tx;
        const bottom = lattice[y1 * period + x0]! * (1 - tx) + lattice[y1 * period + x1]! * tx;
        out[y * size + x]! += weight * (top * (1 - ty) + bottom * ty);
      }
    }
  }
  return out;
}

function range(field: Float32Array): { min: number; span: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const v of field) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { min, span: max - min || 1 };
}

/** Rescale to [0, 1]. */
function normalise(field: Float32Array): Float32Array {
  const { min, span } = range(field);
  return field.map((v) => (v - min) / span);
}

/** Remap so every value in [0, 1] is equally likely (histogram equalisation). */
function equalise(field: Float32Array): Float32Array {
  const bins = 4096;
  const { min, span } = range(field);
  const histogram = new Uint32Array(bins);
  const binOf = (v: number): number => Math.min(bins - 1, Math.floor(((v - min) / span) * bins));
  for (const v of field) histogram[binOf(v)]!++;

  const cumulative = new Float32Array(bins);
  let running = 0;
  for (let i = 0; i < bins; i++) {
    running += histogram[i]!;
    cumulative[i] = running / field.length;
  }
  return field.map((v) => cumulative[binOf(v)]!);
}

export function generatePaperField(seed: number, size = 512): PaperField {
  const rng = createRng(seed);
  const tooth = equalise(
    tilingNoise(
      size,
      // Dominated by fine detail: the tooth of drawing paper is a couple of
      // document units across, not blotches.
      [
        { period: size / 4, weight: 1 },
        { period: size / 2, weight: 0.55 },
        { period: size / 8, weight: 0.5 },
        { period: size / 16, weight: 0.2 },
      ],
      rng.fork('tooth'),
    ),
  );
  const grit = equalise(
    tilingNoise(
      size,
      [
        { period: size / 4, weight: 1 },
        { period: size / 2, weight: 0.6 },
        { period: size / 8, weight: 0.3 },
      ],
      rng.fork('grit'),
    ),
  );
  const drift = normalise(
    tilingNoise(
      size,
      [
        { period: 4, weight: 1 },
        { period: 8, weight: 0.5 },
        { period: 16, weight: 0.25 },
      ],
      rng.fork('drift'),
    ),
  );

  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = Math.round(tooth[i]! * 255);
    data[i * 4 + 1] = Math.round(grit[i]! * 255);
    data[i * 4 + 2] = Math.round(drift[i]! * 255);
    data[i * 4 + 3] = 255;
  }
  return { size, data };
}
