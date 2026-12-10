import { parseColor, type Rgb } from '../color/color';
import { resolveColor } from '../color/palette';
import type { GeneratedLayer, Stroke, TreeDocument } from '../document/types';
import { boundsOf, centerOf, polygonArea } from '../math/polygon';
import type { Vec2 } from '../math/vec';
import { resolveParams } from '../plugin/params';
import type { AnyBrush, PluginRegistry } from '../plugin/registry';
import type { BrushContext, FillRegion, Surface, TreeBlueprint } from '../plugin/types';
import type { ParamSchema } from '../plugin/params';
import { createRng, type Rng } from '../random/rng';
import { DEFAULT_HAND, humanize, type HandOptions } from '../stroke/humanize';
import { schedule, type ScheduledRibbon, type StrokeGroup } from '../timeline/schedule';

/**
 * A part of the picture that answers when it is touched.
 *
 * `light` is a bauble or a lamp, `star` the star, `foliage` a tier of the
 * tree, and `thing` any other object hung on it. `hop`, `nod` and `window`
 * are things standing in the snow that move or go dark for a moment.
 */
export interface Hotspot {
  kind: 'light' | 'star' | 'foliage' | 'thing' | 'hop' | 'nod' | 'window';
  /** Set when this is an object placed by hand: its id in the document. */
  object?: string;
  center: Vec2;
  /** Radius of the circle that encloses it. */
  radius: number;
  /** Its outline, where being inside the circle is not enough (a tier of the tree). */
  ring?: Vec2[];
  /** Where its answer shows, when that is not the middle of it. */
  focus?: { center: Vec2; radius: number };
  color: Rgb;
}

/** A document fully worked out into drawing instructions, ready for a renderer. */
export interface Scene {
  width: number;
  height: number;
  paper: Rgb;
  surface: Surface;
  /** Sorted by start time. */
  ribbons: ScheduledRibbon[];
  /** Length of the drawing animation in ms. */
  duration: number;
  /** In painting order: where two overlap, the later one is in front. */
  hotspots: Hotspot[];
  /** When the drawing of each placed object begins, by object id. */
  objectStarts: Record<string, number>;
}

function resolveHand(brush: AnyBrush, overrides: Readonly<Record<string, number>>): HandOptions {
  const hand: HandOptions = { ...DEFAULT_HAND, ...brush.hand };
  for (const key of Object.keys(DEFAULT_HAND) as (keyof HandOptions)[]) {
    const value = overrides[key];
    if (typeof value === 'number' && Number.isFinite(value)) hand[key] = value;
  }
  return hand;
}

/** A blueprint with every point of it put through `to`. */
function moved(blueprint: TreeBlueprint, to: (p: Vec2) => Vec2): TreeBlueprint {
  const move = (points: readonly Vec2[]): Vec2[] => points.map(to);
  return {
    frame: blueprint.frame.map((path) => ({ ...path, points: move(path.points) })),
    details: blueprint.details.map((path) => ({ ...path, points: move(path.points) })),
    fills: blueprint.fills.map((fill) => ({ ...fill, rings: fill.rings.map(move) })),
  };
}

/** A blueprint moved sideways by `dx`. */
function shifted(blueprint: TreeBlueprint, dx: number): TreeBlueprint {
  return dx === 0 ? blueprint : moved(blueprint, (p) => ({ x: p.x + dx, y: p.y }));
}

/** A blueprint turned clockwise by `angle` about `about`. */
function turned(blueprint: TreeBlueprint, angle: number, about: Vec2): TreeBlueprint {
  if (angle === 0) return blueprint;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return moved(blueprint, (p) => {
    const dx = p.x - about.x;
    const dy = p.y - about.y;
    return { x: about.x + dx * cos - dy * sin, y: about.y + dx * sin + dy * cos };
  });
}

/** The places a generated layer offers to be touched. */
function spotsOf(blueprint: TreeBlueprint, colorOf: (ref: string) => Rgb): Hotspot[] {
  const spots: Hotspot[] = [];
  for (const fill of blueprint.fills) {
    const ring = fill.rings[0];
    if (!ring || ring.length < 3) continue;
    const kind =
      fill.touch ??
      (fill.part === 'ornament' ? 'light' : fill.part === 'star' ? 'star' : fill.part === 'foliage' ? 'foliage' : undefined);
    if (!kind) continue;
    const box = boundsOf(ring);
    const center = kind === 'foliage' ? { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 } : centerOf(ring);
    spots.push({
      kind,
      center,
      radius:
        kind === 'foliage'
          ? Math.hypot(box.maxX - box.minX, box.maxY - box.minY) / 2
          : Math.max(Math.sqrt(polygonArea(ring) / Math.PI), kind === 'light' || kind === 'window' ? 14 : 0),
      ...(kind === 'foliage' ? { ring } : {}),
      ...(fill.focus ? { focus: fill.focus } : {}),
      color: colorOf(fill.color),
    });
  }
  return spots;
}

/** What a generated layer draws, set where it belongs on the sheet. */
function generated(layer: GeneratedLayer, doc: TreeDocument, registry: PluginRegistry): TreeBlueprint {
  const generator = registry.generator(layer.generator);
  // Something that stands upright is drawn on an upright sheet of its own and set in the middle.
  const upright = generator.stage === 'upright' ? Math.min(doc.canvas.width, doc.canvas.height * 0.8) : doc.canvas.width;
  return shifted(
    generator.generate({
      params: resolveParams(generator.params, layer.params),
      rng: createRng(layer.seed).fork('shape'),
      canvas: { width: upright, height: doc.canvas.height },
    }),
    (doc.canvas.width - upright) / 2,
  );
}

/**
 * Where the generated parts of a picture can be touched (the tiers of the
 * tree, its lights, its star) without working out a single brush stroke.
 * Quick enough to ask before a document is shown.
 */
export function findHotspots(doc: TreeDocument, registry: PluginRegistry): Hotspot[] {
  const colorOf = (ref: string): Rgb => resolveColor(ref, doc.theme.palette);
  return doc.layers.flatMap((layer) => (layer.type === 'generated' ? spotsOf(generated(layer, doc, registry), colorOf) : []));
}

/** The circle round everything a blueprint colours in. */
function enclosing(fills: readonly FillRegion[]): { center: Vec2; radius: number } | undefined {
  const points = fills.flatMap((fill) => fill.rings[0] ?? []);
  if (points.length === 0) return undefined;
  const box = boundsOf(points);
  const center = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
  return { center, radius: Math.hypot(box.maxX - box.minX, box.maxY - box.minY) / 2 };
}

/**
 * Document → scene. Pure and deterministic: the same document and plugins
 * always give the same scene, which is what makes pictures reproducible.
 *
 * Generators supply clean geometry, the hand model makes it look drawn, and the
 * theme's brush decides how each stroke becomes pigment.
 */
export function buildScene(doc: TreeDocument, registry: PluginRegistry): Scene {
  const brush = registry.brush(doc.theme.brush);
  const params = resolveParams(brush.params, doc.theme.brushParams);
  const hand = resolveHand(brush, doc.theme.hand);
  const root = createRng(doc.seed);
  const context = (key: string): BrushContext<ParamSchema> => ({
    params,
    palette: doc.theme.palette,
    hand,
    rng: root.fork(key),
  });
  const colorOf = (ref: string): Rgb => resolveColor(ref, doc.theme.palette);

  /*
   * Every stroke carries the key its randomness is drawn from. Keys come from
   * the layer or object the stroke belongs to, never from its place in the
   * list, so adding or removing one thing never changes how another is painted.
   */
  const strokes: { stroke: Stroke; key: string; object?: string }[] = [];
  const hotspots: Hotspot[] = [];

  /** Turn clean geometry into strokes, in the order this medium works. */
  const draw = (blueprint: TreeBlueprint, rng: Rng, fillKey: string): Stroke[] => {
    const lines = [...blueprint.frame, ...blueprint.details].map((spec, i) =>
      humanize(spec, 'line', rng.fork(`line:${i}`), hand),
    );
    const fills = blueprint.fills.flatMap((region, i) => brush.fill(region, context(`${fillKey}:${i}`)));
    return brush.sequence === 'paint-first' ? [...fills, ...lines] : [...lines, ...fills];
  };

  /** How many layers so far share a seed, so that two alike still differ. */
  const seen = new Map<number, number>();
  let drawn = 0;

  doc.layers.forEach((layer) => {
    if (layer.type === 'strokes') {
      for (const stroke of layer.items) strokes.push({ stroke, key: `ink:drawn:${drawn++}` });
      return;
    }

    if (layer.type === 'objects') {
      for (const item of layer.items) {
        const sticker = registry.sticker(item.sticker);
        const color = item.color ?? sticker.color;
        const rng = createRng(item.seed);
        const at = { x: item.x, y: item.y };
        const blueprint = turned(
          sticker.shape({ at, size: item.size, color, rng: rng.fork('shape') }),
          item.rotation ?? 0,
          at,
        );
        draw(blueprint, rng, `object:${item.id}`).forEach((stroke, k) => {
          strokes.push({ stroke, key: `ink:object:${item.id}:${k}`, object: item.id });
        });
        const around = enclosing(blueprint.fills) ?? {
          center: { x: item.x, y: item.y },
          radius: item.size / 2,
        };
        // The part of it that answers a touch, if it has one: the flame of a candle.
        const lively = blueprint.fills.find((fill) => fill.touch !== undefined)?.rings[0];
        hotspots.push({
          kind: sticker.reacts ?? 'thing',
          object: item.id,
          ...(lively && lively.length >= 3
            ? { focus: { center: centerOf(lively), radius: Math.sqrt(polygonArea(lively) / Math.PI) } }
            : {}),
          center: around.center,
          // Generous: a small thing should still be easy to pick up with a finger.
          radius: Math.max(around.radius, 16),
          color: colorOf(color),
        });
      }
      return;
    }

    const layerRng = createRng(layer.seed);
    const blueprint = generated(layer, doc, registry);
    // Keyed by the layer's own seed, never by its place in the list: taking the
    // snow away or adding a layer must not repaint the tree.
    const twin = seen.get(layer.seed) ?? 0;
    seen.set(layer.seed, twin + 1);
    const own = twin === 0 ? `${layer.seed}` : `${layer.seed}#${twin}`;
    draw(blueprint, layerRng, `fill:${own}`).forEach((stroke, k) => {
      strokes.push({ stroke, key: `ink:${own}:${k}` });
    });

    hotspots.push(...spotsOf(blueprint, colorOf));
  });

  const groups: StrokeGroup[] = strokes.map(({ stroke, key }) => ({
    role: stroke.role,
    ribbons: brush.layout(stroke, context(key)),
  }));
  const timeline = schedule(groups, root.fork('timeline'));

  const objectStarts: Record<string, number> = {};
  strokes.forEach(({ object }, i) => {
    if (object !== undefined && objectStarts[object] === undefined) objectStarts[object] = timeline.starts[i]!;
  });

  return {
    width: doc.canvas.width,
    height: doc.canvas.height,
    paper: parseColor(doc.theme.palette.paper),
    surface: brush.surface(params),
    ribbons: timeline.ribbons,
    duration: timeline.duration,
    hotspots,
    objectStarts,
  };
}
