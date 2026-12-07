/**
 * The document is the artwork: plain JSON that says *what* was drawn.
 * How it looks (crayon, marker, …) is decided by the theme's brush at render time.
 */

/** Either a palette slot name such as `"leaf"`, or a literal colour such as `"#e2493f"`. */
export type ColorRef = string;

/** Line strokes sit on top; fill strokes are the colouring-in underneath. */
export type StrokeRole = 'line' | 'fill';

/** One sample of a stroke: position in document units, pen pressure 0–1, milliseconds since the stroke began. */
export type StrokePoint = readonly [x: number, y: number, pressure: number, t: number];

export interface Stroke {
  role: StrokeRole;
  color: ColorRef;
  /** Nominal pen width in document units. Each brush scales this to suit its medium. */
  size: number;
  /** Seeds whatever the brush randomises for this stroke. */
  seed: number;
  /**
   * What this stroke is a part of: `"foliage"`, `"trunk"`, `"star"`,
   * `"ornament"`, `"garland"`, `"ground"`, `"snow"`, or anything a plugin
   * invents. Brushes may treat parts differently (a painter leaves out the
   * outline of the foliage but keeps the garland); strokes without one are
   * drawn plainly.
   */
  part?: string;
  points: StrokePoint[];
}

export type ParamValue = number | boolean | string;

/** Named colours. `paper` and `ink` are required; everything else is up to the theme. */
export interface Palette {
  paper: string;
  ink: string;
  [slot: string]: string;
}

/** Overrides for how steady the drawing hand is. See `HandOptions`. */
export type HandOverrides = Record<string, number>;

export interface ThemeSettings {
  /** Id of the brush (medium) everything is drawn with. */
  brush: string;
  brushParams: Record<string, ParamValue>;
  palette: Palette;
  hand: HandOverrides;
}

export interface CanvasSettings {
  /** Size in document units. Rendering resolution is independent of this. */
  width: number;
  height: number;
}

/** A tree produced by a generator plugin. Stored as parameters and expanded to strokes when rendered. */
export interface GeneratedLayer {
  type: 'generated';
  generator: string;
  params: Record<string, ParamValue>;
  seed: number;
}

/** Strokes drawn by hand (or baked from a generated layer). */
export interface StrokesLayer {
  type: 'strokes';
  items: Stroke[];
}

/**
 * Something hung on the picture by hand: an ornament, a bow, a light. It is
 * stored as "which sticker, where, how big" and drawn in the theme's medium
 * like everything else, so it changes with the medium too.
 */
export interface PlacedObject {
  /** Unique within the document; how the object is found again to move or remove it. */
  id: string;
  /** Id of the sticker plugin that knows its shape. */
  sticker: string;
  /** Centre, in document units. */
  x: number;
  y: number;
  /** Overall size in document units. */
  size: number;
  /** Overrides the sticker's own colour. */
  color?: ColorRef;
  seed: number;
  /** Turned clockwise by this many radians about its centre. Default 0. */
  rotation?: number;
  /** Words hidden in it, shown to whoever touches it. Never drawn. */
  note?: string;
}

/** Things placed on the picture, drawn in order: later ones lie over earlier ones. */
export interface ObjectsLayer {
  type: 'objects';
  items: PlacedObject[];
}

export type Layer = GeneratedLayer | StrokesLayer | ObjectsLayer;

export const DOCUMENT_VERSION = 1;

export interface TreeDocument {
  version: typeof DOCUMENT_VERSION;
  seed: number;
  canvas: CanvasSettings;
  theme: ThemeSettings;
  /** Bottom to top. */
  layers: Layer[];
}
