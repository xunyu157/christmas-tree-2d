import type { PigmentRibbon } from '../../core/plugin/types';

/**
 * Per-vertex layout, 14 floats:
 *   0–1   position (document units)
 *   2–5   across (-1…1), cap (0 on the body, 1 at the tip of an end cap),
 *         distance along the stroke, flow
 *   6–9   colour r g b, dryness
 *   10–13 softness, roughness, streak, seed
 */
export const FLOATS_PER_VERTEX = 14;

/** Anything ribbons can be drawn into. The animation player only knows this. */
export interface RibbonSink {
  /** Draw the part of `ribbon` between point indices `from` and `to`, inclusive. */
  add(ribbon: PigmentRibbon, from: number, to: number): void;
}

/**
 * Turns ribbons into triangles. No GPU code here, so it runs (and is tested) in Node.
 *
 * A ribbon can be added a piece at a time: consecutive pieces share an edge
 * exactly, which is what lets the drawing animation append only what is new.
 */
export class RibbonBatch implements RibbonSink {
  vertices = new Float32Array(FLOATS_PER_VERTEX * 2048);
  indices = new Uint32Array(6 * 2048);
  vertexCount = 0;
  indexCount = 0;

  private readonly lengths = new WeakMap<PigmentRibbon, Float32Array>();

  get isEmpty(): boolean {
    return this.indexCount === 0;
  }

  clear(): void {
    this.vertexCount = 0;
    this.indexCount = 0;
  }

  add(ribbon: PigmentRibbon, from: number, to: number): void {
    const points = ribbon.points;
    const last = points.length - 1;
    const start = Math.max(0, Math.min(last, from));
    const end = Math.max(0, Math.min(last, to));
    if (end <= start) return;

    const along = this.arcLengths(ribbon);
    const { color, softness, roughness, streak } = ribbon.material;
    const dry = ribbon.material.dry ?? 0;
    const seed = (Math.abs(ribbon.seed) % 9973) / 9973;
    const count = end - start + 1;
    this.reserve(count * 2 + 4, (count - 1) * 6 + 12);

    const vertex = (x: number, y: number, across: number, cap: number, u: number, flow: number): number => {
      const o = this.vertexCount * FLOATS_PER_VERTEX;
      const v = this.vertices;
      v[o] = x;
      v[o + 1] = y;
      v[o + 2] = across;
      v[o + 3] = cap;
      v[o + 4] = u;
      v[o + 5] = flow;
      v[o + 6] = color[0];
      v[o + 7] = color[1];
      v[o + 8] = color[2];
      v[o + 9] = dry;
      v[o + 10] = softness;
      v[o + 11] = roughness;
      v[o + 12] = streak;
      v[o + 13] = seed;
      return this.vertexCount++;
    };
    const quad = (a: number, b: number, c: number, d: number): void => {
      const i = this.indices;
      let o = this.indexCount;
      i[o++] = a;
      i[o++] = b;
      i[o++] = c;
      i[o++] = b;
      i[o++] = d;
      i[o++] = c;
      this.indexCount = o;
    };

    let previousLeft = -1;
    let previousRight = -1;
    let tx = 1;
    let ty = 0;
    for (let i = start; i <= end; i++) {
      const p = points[i]!;
      const before = points[Math.max(0, i - 1)]!;
      const after = points[Math.min(last, i + 1)]!;
      const dx = after.x - before.x;
      const dy = after.y - before.y;
      const d = Math.hypot(dx, dy);
      if (d > 1e-6) {
        tx = dx / d;
        ty = dy / d;
      }
      const hw = Math.max(0.3, p.halfWidth);
      const nx = -ty * hw;
      const ny = tx * hw;
      const u = along[i]!;

      const left = vertex(p.x + nx, p.y + ny, 1, 0, u, p.flow);
      const right = vertex(p.x - nx, p.y - ny, -1, 0, u, p.flow);
      if (previousLeft >= 0) quad(previousLeft, previousRight, left, right);

      if (i === 0) {
        const capLeft = vertex(p.x + nx - tx * hw, p.y + ny - ty * hw, 1, 1, u, p.flow);
        const capRight = vertex(p.x - nx - tx * hw, p.y - ny - ty * hw, -1, 1, u, p.flow);
        quad(capLeft, capRight, left, right);
      }
      if (i === last) {
        const capLeft = vertex(p.x + nx + tx * hw, p.y + ny + ty * hw, 1, 1, u, p.flow);
        const capRight = vertex(p.x - nx + tx * hw, p.y - ny + ty * hw, -1, 1, u, p.flow);
        quad(left, right, capLeft, capRight);
      }
      previousLeft = left;
      previousRight = right;
    }
  }

  private arcLengths(ribbon: PigmentRibbon): Float32Array {
    let lengths = this.lengths.get(ribbon);
    if (!lengths) {
      const points = ribbon.points;
      lengths = new Float32Array(points.length);
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1]!;
        const b = points[i]!;
        lengths[i] = lengths[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y);
      }
      this.lengths.set(ribbon, lengths);
    }
    return lengths;
  }

  private reserve(extraVertices: number, extraIndices: number): void {
    const needVertices = (this.vertexCount + extraVertices) * FLOATS_PER_VERTEX;
    if (needVertices > this.vertices.length) {
      const grown = new Float32Array(Math.max(needVertices, this.vertices.length * 2));
      grown.set(this.vertices);
      this.vertices = grown;
    }
    const needIndices = this.indexCount + extraIndices;
    if (needIndices > this.indices.length) {
      const grown = new Uint32Array(Math.max(needIndices, this.indices.length * 2));
      grown.set(this.indices);
      this.indices = grown;
    }
  }
}
