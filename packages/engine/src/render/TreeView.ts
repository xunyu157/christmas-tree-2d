import { Container, RenderTexture, WebGLRenderer, type Texture } from 'pixi.js';
import type { TreeDocument } from '../core/document/types';
import { pointInPolygon } from '../core/math/polygon';
import type { Vec2 } from '../core/math/vec';
import type { PluginRegistry } from '../core/plugin/registry';
import { buildScene, type Hotspot } from '../core/scene/buildScene';
import { boilFrame, boilOffset } from './animator/boil';
import { DrawOnPlayer } from './animator/DrawOnPlayer';
import { Compositor } from './compositor/Compositor';
import { Effects } from './effects/Effects';
import { RibbonPainter, type LayerTargets } from './painter/RibbonPainter';
import { generatePaperField } from './paper/paperField';
import { createPaperTexture } from './paper/paperTexture';

/** How many document units one repeat of the paper texture covers. */
const PAPER_TILE = 256;

export interface TreeViewOptions {
  /** Where brushes and generators come from. */
  registry: PluginRegistry;
  /** Rendered pixels per document unit. Default 2. */
  resolution?: number;
  /** Drawing-animation speed; 1 is real time. Default 1. */
  speed?: number;
  /** Whether the finished drawing keeps gently jittering. Default true. */
  boil?: boolean;
  /** How many times a second the jitter changes. Hand-drawn animation sits around 6–12. Default 8. */
  boilFps?: number;
  /** How far lines move when they jitter, in document units. Default 1.3. */
  boilAmount?: number;
  /** Seed for the paper texture. Default 1. */
  paperSeed?: number;
  /** Called while the drawing animation runs, with progress from 0 to 1. */
  onProgress?: (progress: number) => void;
}

export interface SetDocumentOptions {
  /** Play the drawing animation (default) or show the finished picture at once. */
  animate?: boolean;
  /**
   * With `animate`, where in the drawing to begin: everything before is shown
   * at once and only the rest is drawn. Either a time in ms, or the id of a
   * placed object, to watch just that ornament (and anything hung after it)
   * being painted.
   */
  from?: number | string;
}

/**
 * Shows a document in a canvas: draws it stroke by stroke, then keeps it
 * alive with a low-frame-rate "boil". Framework-agnostic — give it any element.
 */
export class TreeView {
  /** Drawing-animation speed; 1 is real time. */
  speed: number;

  private readonly blank = new Container();
  private player: DrawOnPlayer | undefined;
  private playhead = 0;
  private playing = true;
  private frameRequest = 0;
  private lastTime = 0;
  private lastBoilFrame = -2;
  private dirty = true;
  private destroyed = false;
  private boilEnabled: boolean;
  private readonly boilFps: number;
  private readonly boilAmount: number;
  /** The current medium's say in how much it jitters; one that asks for none holds still. */
  private boilScale = 1;
  private readonly effects = new Effects();
  private effectsShown = false;
  private hotspots: readonly Hotspot[] = [];
  private objectStarts: Readonly<Record<string, number>> = {};
  private sheet = { width: 800, height: 1000 };

  private constructor(
    private readonly renderer: WebGLRenderer,
    private readonly paper: Texture,
    private readonly painter: RibbonPainter,
    private readonly compositor: Compositor,
    private targets: LayerTargets,
    private fx: RenderTexture,
    private readonly options: TreeViewOptions,
  ) {
    this.speed = options.speed ?? 1;
    this.boilEnabled = options.boil ?? true;
    this.boilFps = options.boilFps ?? 8;
    this.boilAmount = options.boilAmount ?? 1.3;
    this.frameRequest = requestAnimationFrame(this.frame);
  }

  static async create(host: HTMLElement, options: TreeViewOptions): Promise<TreeView> {
    const resolution = options.resolution ?? 2;
    const renderer = new WebGLRenderer();
    await renderer.init({
      width: 800,
      height: 1000,
      resolution,
      autoDensity: false,
      antialias: false,
      background: '#ffffff',
    });

    const paper = createPaperTexture(generatePaperField(options.paperSeed ?? 1));
    const targets = TreeView.createTargets(800, 1000, resolution);
    const painter = new RibbonPainter(renderer, paper, PAPER_TILE);
    const fx = TreeView.createFx(800, 1000, resolution);
    const compositor = new Compositor(paper, PAPER_TILE, targets, fx);

    const canvas = renderer.canvas;
    canvas.style.display = 'block';
    canvas.style.maxWidth = '100%';
    canvas.style.maxHeight = '100%';
    host.appendChild(canvas);

    return new TreeView(renderer, paper, painter, compositor, targets, fx, options);
  }

  private static createTargets(width: number, height: number, resolution: number): LayerTargets {
    const make = (): RenderTexture =>
      RenderTexture.create({ width, height, resolution, antialias: false, scaleMode: 'linear' });
    return { line: make(), paint: make(), glow: make() };
  }

  /** The sheet passing light is drawn on. Half the resolution is plenty for something soft and brief. */
  private static createFx(width: number, height: number, resolution: number): RenderTexture {
    return RenderTexture.create({ width, height, resolution: Math.max(1, resolution / 2), antialias: false, scaleMode: 'linear' });
  }

  private static destroyTargets(targets: LayerTargets): void {
    targets.line.destroy(true);
    targets.paint.destroy(true);
    targets.glow.destroy(true);
  }

  /** The canvas element the picture is drawn on. */
  get canvas(): HTMLCanvasElement {
    return this.renderer.canvas;
  }

  /** 0 before the first stroke, 1 once the drawing is complete. */
  get progress(): number {
    if (!this.player) return 0;
    if (this.player.finished) return 1;
    return Math.min(1, this.playhead / Math.max(1, this.player.duration));
  }

  get boil(): boolean {
    return this.boilEnabled;
  }

  set boil(enabled: boolean) {
    this.boilEnabled = enabled;
    if (enabled) {
      this.lastBoilFrame = -2; // the next frame picks up the current tick
    } else {
      // Settle straight away rather than waiting for a frame that, in a
      // background tab, may be a long time coming.
      this.compositor.setBoil(0, 0, 0, 0);
      this.lastBoilFrame = -1;
    }
    this.dirty = true;
  }

  /** Show a document. Throws if it names a brush or generator that is not registered. */
  setDocument(doc: TreeDocument, { animate = true, from = 0 }: SetDocumentOptions = {}): void {
    const scene = buildScene(doc, this.options.registry);
    this.hotspots = scene.hotspots;
    this.objectStarts = scene.objectStarts;
    this.sheet = { width: scene.width, height: scene.height };

    if (this.targets.line.width !== scene.width || this.targets.line.height !== scene.height) {
      this.renderer.resize(scene.width, scene.height);
      // Swap the new textures in before destroying the old ones, so the
      // compositor is never left pointing at a destroyed texture.
      const old = this.targets;
      const oldFx = this.fx;
      this.targets = TreeView.createTargets(scene.width, scene.height, this.renderer.resolution);
      this.fx = TreeView.createFx(scene.width, scene.height, this.renderer.resolution);
      this.compositor.setTargets(this.targets, this.fx);
      TreeView.destroyTargets(old);
      oldFx.destroy(true);
      this.effects.clear();
    }

    this.compositor.setSheet(scene.width, scene.height, scene.paper);
    this.compositor.setSurface(scene.surface);
    this.boilScale = scene.surface.boil ?? 1;
    // Re-apply the boil at this medium's strength on the next frame. A medium
    // that holds still settles now, without waiting for that frame.
    this.lastBoilFrame = -2;
    if (this.boilScale <= 0) this.compositor.setBoil(0, 0, 0, 0);
    this.player = new DrawOnPlayer(scene.ribbons, scene.duration);
    this.clearLayers();
    this.playhead = 0;
    this.playing = true;
    if (!animate) {
      this.finish();
      return;
    }
    const start = typeof from === 'string' ? (scene.objectStarts[from] ?? scene.duration) : from;
    if (start > 0) {
      // What was already there appears at once; only what follows is drawn.
      this.playhead = Math.min(this.player.duration, start);
      this.player.advance(this.playhead, this.painter);
      this.painter.flush(this.targets);
    }
    this.dirty = true;
  }

  /** When the drawing of a placed object begins, in ms; undefined if there is no such object. */
  objectStart(id: string): number | undefined {
    return this.objectStarts[id];
  }

  /** A point on the page (as in a pointer event's `clientX` / `clientY`) in document units. */
  toDocument(clientX: number, clientY: number): Vec2 {
    const rect = this.renderer.canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / Math.max(1, rect.width)) * this.sheet.width,
      y: ((clientY - rect.top) / Math.max(1, rect.height)) * this.sheet.height,
    };
  }

  /** Everything in the picture that answers a touch, in painting order. */
  get spots(): readonly Hotspot[] {
    return this.hotspots;
  }

  /** What is at a point of the document: the frontmost thing that answers a touch, if any. */
  hitTest(x: number, y: number): Hotspot | undefined {
    for (let i = this.hotspots.length - 1; i >= 0; i--) {
      const spot = this.hotspots[i]!;
      if (Math.hypot(x - spot.center.x, y - spot.center.y) > spot.radius) continue;
      if (spot.ring && !pointInPolygon({ x, y }, spot.ring)) continue;
      return spot;
    }
    return undefined;
  }

  /**
   * Touch the picture at a point of the document. Whatever is there answers:
   * a light flares, the star throws sparks, a bough shakes its snow off.
   * Returns what was touched. The painting itself is never changed.
   */
  touch(x: number, y: number): Hotspot | undefined {
    const spot = this.hitTest(x, y);
    if (!spot) {
      // Nothing there but the night, or the snow under it: those answer too.
      const { width, height } = this.sheet;
      if (x >= 0 && x <= width && y >= 0 && y <= height) {
        if (y > height * 0.88) this.effects.puff({ x, y });
        else this.effects.shootingStar({ x, y }, height);
      }
      return undefined;
    }
    // Where it answers from: the flame of a candle, the hat of a snowman.
    const at = spot.focus?.center ?? spot.center;
    const reach = spot.focus?.radius ?? spot.radius;
    if (spot.kind === 'light') this.effects.light(at, reach, spot.color);
    else if (spot.kind === 'hop') this.effects.hop(at, reach);
    else if (spot.kind === 'nod') this.effects.nod(at, reach);
    else if (spot.kind === 'window') this.effects.blink(at, reach, spot.color);
    else if (spot.kind === 'star') this.effects.star(spot.center, spot.radius, spot.color);
    else if (spot.kind === 'foliage' && spot.ring) this.effects.foliage(spot.center, spot.ring, { x, y });
    else this.effects.shimmer(spot.center, spot.radius, spot.color);
    return spot;
  }

  /** Every lamp in the picture, from the top of the sheet down. */
  private lamps(): Hotspot[] {
    return this.hotspots.filter((spot) => spot.kind === 'light' || spot.kind === 'window').sort((a, b) => a.center.y - b.center.y);
  }

  /**
   * Light every lamp in the picture, one after another from the top down, and
   * keep them alight until `release`. Returns, for each lamp, how long after
   * now it catches (ms) and how far up the sheet it is (0 at the foot, 1 at the
   * top): enough to ring a note for each as it lights.
   */
  kindle(): { wait: number; height: number }[] {
    const lamps = this.lamps();
    const waits = this.effects.kindle(
      lamps.map((spot) => ({ center: spot.focus?.center ?? spot.center, radius: spot.focus?.radius ?? spot.radius, color: spot.color })),
    );
    return lamps.map((spot, i) => ({ wait: waits[i] ?? 0, height: 1 - spot.center.y / this.sheet.height }));
  }

  /** Let the lamps lit by `kindle` die down. */
  release(): void {
    this.effects.release();
  }

  /**
   * A finale: shooting stars cross the sky while every lamp lights, holds for
   * a few seconds and dies down by itself. Returns what `kindle` returns.
   */
  celebrate(): { wait: number; height: number }[] {
    this.effects.shower(this.sheet.width, this.sheet.height);
    const lit = this.kindle();
    this.effects.after(4200, () => this.effects.release());
    return lit;
  }

  /** Length of the drawing animation at speed 1, in ms. */
  get duration(): number {
    return this.player?.duration ?? 0;
  }

  /** Wipe the sheet and draw the current document again from the first stroke. */
  replay(): void {
    this.seek(0);
    this.playing = true;
  }

  /** Resume the drawing animation from wherever it is. */
  play(): void {
    this.playing = true;
  }

  /** Hold the drawing animation where it is. The boil keeps going. */
  pause(): void {
    this.playing = false;
  }

  /**
   * Show the drawing exactly as it stands `timeMs` into the animation, and
   * hold there. The result depends only on the document and the time, never
   * on the clock, so it can be used for scrubbing, export and tests.
   */
  seek(timeMs: number): void {
    if (!this.player) return;
    this.clearLayers();
    this.player.reset();
    this.playhead = Math.min(this.player.duration, Math.max(0, timeMs));
    this.player.advance(this.playhead, this.painter);
    this.painter.flush(this.targets);
    this.playing = false;
    this.options.onProgress?.(this.progress);
    this.present();
  }

  /**
   * Carry the drawing on to `timeMs` and hold there, without starting it again:
   * for stepping through it a frame at a time. Going back starts it again, as `seek` does.
   */
  advanceTo(timeMs: number): void {
    if (!this.player) return;
    if (timeMs < this.playhead) {
      this.seek(timeMs);
      return;
    }
    this.playhead = Math.min(this.player.duration, timeMs);
    this.player.advance(this.playhead, this.painter);
    this.painter.flush(this.targets);
    this.playing = false;
    this.options.onProgress?.(this.progress);
    this.present();
  }

  /** Skip the rest of the drawing animation. */
  finish(): void {
    if (!this.player) return;
    this.player.advance(Infinity, this.painter);
    this.painter.flush(this.targets);
    this.playhead = this.player.duration;
    this.options.onProgress?.(1);
    this.present();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.frameRequest);
    this.painter.destroy();
    this.compositor.destroy();
    TreeView.destroyTargets(this.targets);
    this.fx.destroy(true);
    this.paper.destroy(true);
    this.blank.destroy();
    const canvas = this.renderer.canvas;
    this.renderer.destroy();
    canvas.remove();
  }

  private clearLayers(): void {
    for (const target of [this.targets.paint, this.targets.line, this.targets.glow]) {
      this.renderer.render({ container: this.blank, target, clear: true, clearColor: [0, 0, 0, 0] });
    }
  }

  private readonly frame = (now: number): void => {
    if (this.destroyed) return;
    this.frameRequest = requestAnimationFrame(this.frame);

    // Cap the step so a background tab does not dump the whole drawing in one frame.
    const elapsed = this.lastTime === 0 ? 0 : Math.min(100, now - this.lastTime);
    this.lastTime = now;

    if (this.player && this.playing && !this.player.finished) {
      this.playhead += elapsed * this.speed;
      this.player.advance(this.playhead, this.painter);
      this.painter.flush(this.targets);
      this.dirty = true;
      this.options.onProgress?.(this.progress);
    }

    const amount = this.boilAmount * this.boilScale;
    const frame = this.boilEnabled && amount > 0 ? boilFrame(now, this.boilFps) : -1;
    if (frame !== this.lastBoilFrame) {
      this.lastBoilFrame = frame;
      if (frame < 0) {
        this.compositor.setBoil(0, 0, 0, 0);
      } else {
        const [x, y] = boilOffset(frame);
        this.compositor.setBoil(amount, amount * 0.6, x, y);
      }
      this.dirty = true;
    }

    // Passing light is redrawn from scratch every frame for as long as it lasts.
    if (this.effects.active || this.effectsShown) {
      this.effects.step(elapsed);
      this.renderer.render({ container: this.blank, target: this.fx, clear: true, clearColor: [0, 0, 0, 0] });
      this.painter.paint(this.effects.ribbons(), this.fx);
      this.compositor.setPoke(...this.effects.poke());
      this.compositor.setShade(...this.effects.shade());
      // One more pass after the last spark dies, to wipe it away.
      this.effectsShown = this.effects.active;
      this.dirty = true;
    }

    // Nothing changed, nothing to draw: a finished picture with the boil off costs no GPU time.
    if (this.dirty) this.present();
  };

  /** The picture as it stands this moment, copied to a canvas of its own: for saving as an image. */
  snapshot(): HTMLCanvasElement {
    // Drawn and copied in one go: the browser may clear a WebGL canvas once it has been shown.
    this.present();
    const copy = document.createElement('canvas');
    copy.width = this.canvas.width;
    copy.height = this.canvas.height;
    copy.getContext('2d')?.drawImage(this.canvas, 0, 0);
    return copy;
  }

  /** Draw the picture as it stands this moment onto another canvas, at any size: for filming the drawing. */
  drawOnto(pen: CanvasRenderingContext2D, width: number, height: number): void {
    // Drawn and copied in one go, as for a snapshot.
    this.present();
    pen.drawImage(this.canvas, 0, 0, width, height);
  }

  private present(): void {
    this.renderer.render({ container: this.compositor.root });
    this.dirty = false;
  }
}
