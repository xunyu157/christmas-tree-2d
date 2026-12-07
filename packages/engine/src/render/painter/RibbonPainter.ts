import {
  Buffer,
  BufferUsage,
  Container,
  Geometry,
  Mesh,
  Shader,
  type RenderTexture,
  type Texture,
  type WebGLRenderer,
} from 'pixi.js';
import type { PigmentRibbon } from '../../core/plugin/types';
import { FLOATS_PER_VERTEX, RibbonBatch, type RibbonSink } from './ribbonBatch';
import { RIBBON_FRAGMENT, RIBBON_VERTEX } from './shaders';

export interface LayerTargets {
  line: RenderTexture;
  paint: RenderTexture;
  glow: RenderTexture;
}

const STRIDE = FLOATS_PER_VERTEX * 4;

/**
 * Draws ribbons into the layer textures. Ribbons are collected into one batch
 * per layer and each batch goes to the GPU as a single draw call on `flush`.
 */
export class RibbonPainter implements RibbonSink {
  private readonly batches = {
    line: new RibbonBatch(),
    paint: new RibbonBatch(),
    glow: new RibbonBatch(),
  };
  /** For ribbons drawn outside the three layers, such as the light of an effect. */
  private readonly loose = new RibbonBatch();
  private readonly vertexBuffer: Buffer;
  private readonly indexBuffer: Buffer;
  private readonly geometry: Geometry;
  private readonly shader: Shader;
  private readonly mesh: Mesh<Geometry, Shader>;
  private readonly root = new Container();

  constructor(
    private readonly renderer: WebGLRenderer,
    noise: Texture,
    noiseTile: number,
  ) {
    this.vertexBuffer = new Buffer({
      data: new Float32Array(FLOATS_PER_VERTEX * 4),
      usage: BufferUsage.VERTEX | BufferUsage.COPY_DST,
    });
    this.indexBuffer = new Buffer({
      data: new Uint32Array(6),
      usage: BufferUsage.INDEX | BufferUsage.COPY_DST,
    });
    this.geometry = new Geometry({
      attributes: {
        aPosition: { buffer: this.vertexBuffer, format: 'float32x2', stride: STRIDE, offset: 0 },
        aRibbon: { buffer: this.vertexBuffer, format: 'float32x4', stride: STRIDE, offset: 8 },
        aColor: { buffer: this.vertexBuffer, format: 'float32x4', stride: STRIDE, offset: 24 },
        aMaterial: { buffer: this.vertexBuffer, format: 'float32x4', stride: STRIDE, offset: 40 },
      },
      indexBuffer: this.indexBuffer,
    });
    this.shader = Shader.from({
      gl: { vertex: RIBBON_VERTEX, fragment: RIBBON_FRAGMENT },
      resources: {
        uNoise: noise.source,
        ribbonUniforms: {
          uNoiseTile: { value: noiseTile, type: 'f32' },
        },
      },
    });
    this.mesh = new Mesh({ geometry: this.geometry, shader: this.shader });
    this.root.addChild(this.mesh);
  }

  add(ribbon: PigmentRibbon, from: number, to: number): void {
    this.batches[ribbon.layer].add(ribbon, from, to);
  }

  /** Send everything collected since the last flush to the layer textures. */
  flush(targets: LayerTargets): void {
    this.draw(this.batches.paint, targets.paint);
    this.draw(this.batches.line, targets.line);
    this.draw(this.batches.glow, targets.glow);
  }

  /** Draw whole ribbons straight into a texture of the caller's choosing, over what is already there. */
  paint(ribbons: readonly PigmentRibbon[], target: RenderTexture): void {
    for (const ribbon of ribbons) this.loose.add(ribbon, 0, ribbon.points.length - 1);
    this.draw(this.loose, target);
  }

  private draw(batch: RibbonBatch, target: RenderTexture): void {
    if (batch.isEmpty) return;
    // Exact-size copies: the batch's own arrays are reused for the next frame.
    this.vertexBuffer.data = batch.vertices.slice(0, batch.vertexCount * FLOATS_PER_VERTEX);
    this.indexBuffer.data = batch.indices.slice(0, batch.indexCount);
    this.renderer.render({ container: this.root, target, clear: false });
    batch.clear();
  }

  destroy(): void {
    this.root.destroy({ children: true });
    this.geometry.destroy(true);
    this.shader.destroy();
  }
}
