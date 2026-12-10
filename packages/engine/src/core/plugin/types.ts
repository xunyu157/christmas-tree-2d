import type { Rgb } from '../color/color';
import type { ColorRef, HandOverrides, Palette, ParamValue, Stroke } from '../document/types';
import type { Vec2 } from '../math/vec';
import type { Rng } from '../random/rng';
import type { HandOptions } from '../stroke/humanize';
import type { LocalizedText, ParamSchema, ParamValues } from './params';

/* ------------------------------------------------------------------ */
/* What generators produce: clean geometry, not yet "drawn"            */
/* ------------------------------------------------------------------ */

/** A line the hand is meant to follow. The engine adds the wobble. */
export interface PathSpec {
  points: Vec2[];
  /** Join the last point back to the first. */
  closed?: boolean;
  /** Treat the points as a smooth curve instead of straight runs with corners. */
  curve?: boolean;
  color: ColorRef;
  /** Nominal pen width in document units. */
  size: number;
  /** What this line belongs to; see `Stroke.part`. */
  part?: string;
}

/** An area to colour in. Rings follow the even-odd rule, so inner rings are holes. */
export interface FillRegion {
  rings: Vec2[][];
  color: ColorRef;
  /** What this area is; see `Stroke.part`. */
  part?: string;
  /**
   * Makes the area something to touch, and says how it answers: like a lamp,
   * the star, or a bough that shakes; `hop` jumps up and lands again, `nod`
   * bobs and shakes, `window` goes dark and lights again. Left out, the part
   * decides.
   */
  touch?: 'light' | 'star' | 'foliage' | 'hop' | 'nod' | 'window';
  /**
   * Where the answer shows, when that is not the area itself: touching any of
   * a snowman's snowballs makes its hat jump. On a sticker, an area with a
   * `touch` marks the spot the whole sticker answers from (a candle's flame).
   */
  focus?: { center: Vec2; radius: number };
}

/**
 * A tree, described in three parts so each can be used on its own:
 * the frame alone is the base for "draw it yourself" mode.
 */
export interface TreeBlueprint {
  /** Outline or skeleton. */
  frame: PathSpec[];
  /** Further line work drawn inside the frame. */
  details: PathSpec[];
  /**
   * Areas to colour, listed back to front: an opaque medium paints them in
   * this order, so whatever overlaps something else must come after it.
   */
  fills: FillRegion[];
}

export interface GeneratorContext<S extends ParamSchema> {
  params: ParamValues<S>;
  rng: Rng;
  canvas: { width: number; height: number };
}

export interface TreeGenerator<S extends ParamSchema = ParamSchema> {
  id: string;
  label: LocalizedText;
  params: S;
  /**
   * `upright`: what it draws stands in the middle of the sheet and keeps its
   * proportions, however wide the sheet is. It is handed an upright 4:5 sheet
   * as tall as the real one, and the result is moved to the middle. Without
   * it, a generator is given the whole sheet to spread over.
   */
  stage?: 'upright';
  generate(ctx: GeneratorContext<S>): TreeBlueprint;
}

/* ------------------------------------------------------------------ */
/* Stickers: small things hung on the picture by hand                  */
/* ------------------------------------------------------------------ */

export interface StickerContext {
  /** Where its centre goes, in document units. */
  at: Vec2;
  /** Its overall size in document units. */
  size: number;
  color: ColorRef;
  rng: Rng;
}

/**
 * An ornament, described the same way a tree is: clean geometry in three
 * parts, which the theme's brush then draws. A sticker therefore needs no
 * artwork of its own and looks right in every medium.
 */
export interface StickerPlugin {
  id: string;
  label: LocalizedText;
  /** The colour it has unless the person hanging it picks another. */
  color: ColorRef;
  /** The size it is hung at by default, in document units. */
  size: number;
  /**
   * How it answers a touch: `light` flares, `star` throws sparks, anything
   * else gives a small shimmer.
   */
  reacts?: 'light' | 'star';
  shape(ctx: StickerContext): TreeBlueprint;
}

/* ------------------------------------------------------------------ */
/* What brushes produce: drawing instructions for the renderer         */
/* ------------------------------------------------------------------ */

export interface RibbonPoint {
  x: number;
  y: number;
  /** Half the width of the mark at this point, in document units. */
  halfWidth: number;
  /** How much pigment is laid down here, 0–1. */
  flow: number;
  /** Milliseconds since the stroke began; drives the drawing animation. */
  t: number;
}

export interface PigmentMaterial {
  color: Rgb;
  /** 0 = crisp edge, 1 = pigment fades all the way from the centre. */
  softness: number;
  /** How ragged the edge is. */
  roughness: number;
  /** Streaks running along the stroke, like a dry marker or a worn crayon tip. */
  streak: number;
  /**
   * 0–1: how much the paint skips. A dry brush or a knife dragged flat leaves
   * paint only in patches, and whatever is beneath shows through the gaps.
   * Default 0 (solid).
   */
  dry?: number;
}

/**
 * A band of pigment along a path. This is the one drawing instruction brushes
 * emit; the renderer turns it into pixels. Brushes never touch the GPU.
 */
export interface PigmentRibbon {
  /**
   * `paint` is the colouring, `line` is composited above it, and `glow` is
   * light: it is added on top of everything and never touches the paper's tooth.
   */
  layer: 'line' | 'paint' | 'glow';
  points: RibbonPoint[];
  material: PigmentMaterial;
  /** Any number; decorrelates the texture of this ribbon from its neighbours. */
  seed: number;
}

/** How a layer of pigment sits on the paper. Applied once per layer when compositing. */
export interface SurfaceFinish {
  /** 0 = ignores the paper, 1 = pigment only catches where the paper is raised. */
  grain: number;
  /** Above 1, heavy pressure fills the paper's valleys completely. */
  gain: number;
  /** 0 = transparent dye that darkens what is beneath, 1 = opaque wax that covers it. */
  body: number;
  /** Overall strength. */
  opacity: number;
}

/** How a whole medium looks once it is on the sheet. */
export interface Surface {
  line: SurfaceFinish;
  paint: SurfaceFinish;
  /** Strength of the glow layer. Default 1. */
  glow?: number;
  /** 0–1: how much thick paint catches the light along its ridges. Default 0. */
  relief?: number;
  /** 0–1: how much the bare sheet darkens towards its corners and lifts in the middle. Default 0. */
  vignette?: number;
  /** 0–1: how far light bleeds out of the bright paint, as if seen through haze. Default 0. */
  bloom?: number;
  /** Scales the view's "boil" jitter for this medium; 0 holds it perfectly still. Default 1. */
  boil?: number;
}

export interface BrushContext<S extends ParamSchema> {
  params: ParamValues<S>;
  palette: Palette;
  rng: Rng;
  hand: HandOptions;
}

export interface BrushPlugin<S extends ParamSchema = ParamSchema> {
  id: string;
  label: LocalizedText;
  params: S;
  /** How this medium changes the default drawing hand (a crayon is clumsier than a pen). */
  hand?: Partial<HandOptions>;
  /**
   * Which comes first when drawing a shape. Pens and crayons outline, then
   * colour in (`lines-first`, the default). Opaque paint is blocked in first
   * and the line work goes on top (`paint-first`).
   */
  sequence?: 'lines-first' | 'paint-first';
  /** How pigment from this medium sits on paper. */
  surface(params: ParamValues<S>): Surface;
  /** Turn one stroke into drawing instructions. Return nothing to leave the stroke out. */
  layout(stroke: Stroke, ctx: BrushContext<S>): PigmentRibbon[];
  /** Decide how this medium colours in an area. The strokes returned go through `layout` like any other. */
  fill(region: FillRegion, ctx: BrushContext<S>): Stroke[];
}

/* ------------------------------------------------------------------ */
/* Themes: a brush, its colours, and the scenery that goes with them   */
/* ------------------------------------------------------------------ */

/** A generated layer a theme places around the tree, such as snow on the ground. */
export interface SceneryRef {
  generator: string;
  params?: Record<string, ParamValue>;
}

/** A ready-made look: everything a user picks with one click. */
export interface ThemePreset {
  id: string;
  label: LocalizedText;
  brush: string;
  brushParams?: Record<string, ParamValue>;
  palette: Palette;
  hand?: HandOverrides;
  /** The tree this look is made for; without it the caller's default tree is used. */
  tree?: SceneryRef;
  /** Generated layers drawn before the tree, so they sit behind it. */
  behind?: readonly SceneryRef[];
  /** Generated layers drawn after the tree, in front of it. */
  inFront?: readonly SceneryRef[];
}

/** Identity helpers that give plugin authors full type inference on `ctx.params`. */
export const defineBrush = <S extends ParamSchema>(brush: BrushPlugin<S>): BrushPlugin<S> => brush;
export const defineGenerator = <S extends ParamSchema>(g: TreeGenerator<S>): TreeGenerator<S> => g;
export const defineTheme = (theme: ThemePreset): ThemePreset => theme;
export const defineSticker = (sticker: StickerPlugin): StickerPlugin => sticker;
