import { Container, Geometry, Mesh, Shader, type RenderTexture, type Texture } from 'pixi.js';
import type { Rgb } from '../../core/color/color';
import type { Surface, SurfaceFinish } from '../../core/plugin/types';
import type { LayerTargets } from '../painter/RibbonPainter';
import { COMPOSITE_FRAGMENT, COMPOSITE_VERTEX } from '../painter/shaders';

const finishVector = (f: SurfaceFinish): Float32Array =>
  new Float32Array([f.grain, f.gain, f.body, f.opacity]);

/**
 * The final pass: paper, then the colouring layer, then the line layer, each
 * pressed into the paper's tooth, then the glow added on top. One full-sheet
 * quad with one shader.
 */
export class Compositor {
  /** Render this to show the picture. */
  readonly root = new Container();
  private readonly geometry: Geometry;
  private readonly shader: Shader;
  private readonly mesh: Mesh<Geometry, Shader>;

  constructor(paper: Texture, paperTile: number, targets: LayerTargets, fx: RenderTexture) {
    this.geometry = new Geometry({
      attributes: {
        aPosition: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2' },
        aUV: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2' },
      },
      indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]),
    });
    this.shader = Shader.from({
      gl: { vertex: COMPOSITE_VERTEX, fragment: COMPOSITE_FRAGMENT },
      resources: {
        uPaint: targets.paint.source,
        uLine: targets.line.source,
        uGlow: targets.glow.source,
        uFx: fx.source,
        uPaper: paper.source,
        compositeUniforms: {
          uDocSize: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
          uPaperTile: { value: paperTile, type: 'f32' },
          uPaperColor: { value: new Float32Array([1, 1, 1]), type: 'vec3<f32>' },
          uPaintFinish: { value: new Float32Array([0, 1, 0, 1]), type: 'vec4<f32>' },
          uLineFinish: { value: new Float32Array([0, 1, 0, 1]), type: 'vec4<f32>' },
          uBoil: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
          uLook: { value: new Float32Array([1, 0, 0, 0]), type: 'vec4<f32>' },
          uMist: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
          uPoke: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
          uShove: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
          uShade: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
        },
      },
    });
    this.mesh = new Mesh({ geometry: this.geometry, shader: this.shader });
    this.root.addChild(this.mesh);
  }

  private get uniforms(): Record<string, Float32Array | number> {
    return this.shader.resources.compositeUniforms.uniforms;
  }

  setTargets(targets: LayerTargets, fx: RenderTexture): void {
    this.shader.resources.uFx = fx.source;
    this.shader.resources.uPaint = targets.paint.source;
    this.shader.resources.uLine = targets.line.source;
    this.shader.resources.uGlow = targets.glow.source;
  }

  setSheet(width: number, height: number, paper: Rgb): void {
    // The quad is a unit square; scaling the mesh makes it cover the sheet.
    this.mesh.scale.set(width, height);
    this.uniforms.uDocSize = new Float32Array([width, height]);
    this.uniforms.uPaperColor = new Float32Array(paper);
  }

  setSurface(surface: Surface): void {
    this.uniforms.uLineFinish = finishVector(surface.line);
    this.uniforms.uPaintFinish = finishVector(surface.paint);
    this.uniforms.uLook = new Float32Array([
      surface.glow ?? 1,
      0,
      surface.relief ?? 0,
      surface.vignette ?? 0,
    ]);
    this.uniforms.uMist = new Float32Array([surface.bloom ?? 0, 0, 0, 0]);
  }

  /** `lineShove` / `paintShove` in document units; `offset` picks which frame of the boil this is. */
  setBoil(lineShove: number, paintShove: number, offsetX: number, offsetY: number): void {
    this.uniforms.uBoil = new Float32Array([lineShove, paintShove, offsetX, offsetY]);
  }

  /**
   * Shove the painting round `(x, y)` by `(shoveX, shoveY)` document units, most at the centre and
   * fading out to `radius` across; `squash` is how tall the patch is next to how wide.
   */
  setPoke(x: number, y: number, radius: number, shoveX: number, shoveY: number, squash: number): void {
    this.uniforms.uPoke = new Float32Array([x, y, radius, squash]);
    this.uniforms.uShove = new Float32Array([shoveX, shoveY, 0, 0]);
  }

  /** Darken the picture round `(x, y)` out to `radius`; `amount` 1 puts it out altogether. */
  setShade(x: number, y: number, radius: number, amount: number): void {
    this.uniforms.uShade = new Float32Array([x, y, radius, amount]);
  }

  destroy(): void {
    this.root.destroy({ children: true });
    this.geometry.destroy(true);
    this.shader.destroy();
  }
}
