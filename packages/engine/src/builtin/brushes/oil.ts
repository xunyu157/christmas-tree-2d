import {
  adjustColor,
  jitterColor,
  mixColor,
  parseColor,
  toHex,
  toneColor,
  type Rgb,
} from '../../core/color/color';
import { resolveColor } from '../../core/color/palette';
import type { Stroke, StrokePoint } from '../../core/document/types';
import {
  boundsOf,
  centerOf,
  crossingsAtX,
  crossingsAtY,
  pointInPolygon,
  polygonArea,
} from '../../core/math/polygon';
import { clamp, mix, normalize, perp, smoothstep, type Vec2 } from '../../core/math/vec';
import type { ParamSchema, ParamValues } from '../../core/plugin/params';
import { defineBrush, type FillRegion, type PigmentRibbon } from '../../core/plugin/types';
import { createNoise } from '../../core/random/noise';
import type { Rng } from '../../core/random/rng';

const params = {
  dabSize: {
    type: 'number',
    label: { zh: '笔触大小', en: 'Brush size' },
    default: 22,
    min: 12,
    max: 40,
    step: 1,
  },
  variety: {
    type: 'number',
    label: { zh: '色彩变化', en: 'Colour variety' },
    default: 0.75,
    min: 0,
    max: 1,
    step: 0.01,
  },
  relief: {
    type: 'number',
    label: { zh: '厚涂感', en: 'Impasto' },
    default: 0.6,
    min: 0,
    max: 1,
    step: 0.01,
  },
  glow: {
    type: 'number',
    label: { zh: '发光', en: 'Glow' },
    default: 1,
    min: 0,
    max: 1.5,
    step: 0.01,
  },
  spatter: {
    type: 'number',
    label: { zh: '飞溅', en: 'Spatter' },
    default: 0.6,
    min: 0,
    max: 1,
    step: 0.01,
  },
} satisfies ParamSchema;

type Params = ParamValues<typeof params>;

/** Shapes a painter does not outline: the paint itself gives them their edge. */
const UNOUTLINED = new Set(['foliage', 'trunk', 'star', 'ornament', 'ground', 'bokeh', 'mist', 'bow', 'bell', 'gift', 'charm', 'starlight', 'moon', 'faraway', 'lamplight', 'figure', 'smoke', 'aurora', 'aurora-mid', 'aurora-high']);

/** Kinds of mark this brush makes for itself while filling an area. */
const HALO = 'oil:halo'; // a soft pool of light
const ORB = 'oil:orb'; // a round, soft-edged blob of paint
const FLECK = 'oil:fleck'; // a speck flicked off the brush
const HAIR = 'oil:hair'; // the track of a single bristle
const SHADE = 'oil:shade'; // solid, soft paint for a shadow: no gaps for light to leak through
const SCRAPE = 'oil:scrape'; // paint dragged on nearly dry, so it catches in patches
const BOKEH = 'oil:bokeh'; // an out-of-focus light
const SOLID = 'oil:solid'; // flat colour laid edge to edge, with no ragged tail
const MATTE = 'oil:matte'; // flat colour worked smooth, so the rows it was laid in do not show
const EDGE = 'oil:edge'; // a hard line drawn with the point of the brush
const SMUDGE = 'oil:smudge'; // thin paint with no edge at all, as if rubbed out with a finger

interface Dab {
  from: Vec2;
  /** Unit vector the brush travels along. */
  dir: Vec2;
  length: number;
  /** How far the dab has curled sideways by the time it ends. */
  bend: number;
  width: number;
  color: Rgb;
  /** How hard the brush is pressed at the heaviest point, 0–1. */
  press: number;
}

/** One loaded touch of the brush: lands softly, presses, and lifts into a ragged tail. */
function dabStroke(dab: Dab, seed: number, part: string | undefined): Stroke {
  const steps = Math.max(3, Math.ceil(dab.length / 6));
  const side = perp(dab.dir);
  // Quick: a painting is hundreds of dabs, and nobody watches them one by one.
  const duration = 3 + dab.length * 0.06;
  const points: StrokePoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const s = i / steps;
    const along = s * dab.length;
    const off = dab.bend * s * s;
    const pressure = clamp(
      dab.press * smoothstep(-0.05, 0.18, s) * (1 - 0.85 * smoothstep(0.5, 1, s)),
      0.03,
      1,
    );
    points.push([
      dab.from.x + dab.dir.x * along + side.x * off,
      dab.from.y + dab.dir.y * along + side.y * off,
      pressure,
      s * duration,
    ]);
  }
  const stroke: Stroke = { role: 'fill', color: toHex(dab.color), size: dab.width, seed, points };
  if (part) stroke.part = part;
  return stroke;
}

/** A mark with no direction (a blob or a pool of light), kept as a two-point stroke. */
function spotStroke(
  kind: string,
  at: Vec2,
  radius: number,
  color: Rgb,
  strength: number,
  seed: number,
  /** How long the mark takes, in ms, when it is one of so many that the usual moment would add up. */
  quick?: number,
): Stroke {
  const p = clamp(strength, 0, 1);
  // A fleck is gone in an instant; a blob or a pool of light takes a moment.
  // The rubbing-out of an edge is hundreds of touches; each is over at once.
  const duration = quick ?? (kind === FLECK ? 2 : kind === SMUDGE ? 2.5 : 14);
  return {
    role: 'fill',
    color: toHex(color),
    size: radius,
    seed,
    part: kind,
    points: [
      [at.x, at.y, p, 0],
      [at.x, at.y, p, duration],
    ],
  };
}

/**
 * One tier of foliage, painted the way a loaded flat brush would: long strokes
 * pulled from under the tier above, down and outwards to a feathery hem.
 *
 * Colour is laid in patches (rose here, sky blue there, cream, lilac) rather
 * than mixed stroke by stroke, with white kept for the lights. The top of the
 * tier is left dark, which reads as the shadow of the tier above.
 */
function paintFoliage(region: FillRegion, base: Rgb, cream: Rgb, p: Params, rng: Rng): Stroke[] {
  const outer = region.rings[0]!;
  const box = boundsOf(outer);
  const cx = (box.minX + box.maxX) / 2;
  const half = Math.max(1, (box.maxX - box.minX) / 2);
  const height = Math.max(1, box.maxY - box.minY);
  const size = clamp(height * 0.17, p.dabSize * 0.6, p.dabSize * 1.25);
  const strokes: Stroke[] = [];
  const seed = (): number => rng.int(0, 0x7fffffff);

  const v = p.variety;
  const white = adjustColor(base, { lightness: 1.09, chroma: 0.4 });
  // Pale washes, not saturated blocks: the colours are tints of white, and
  // white itself sits in the middle of the run so that it is met most often.
  const zones: Rgb[] = [
    adjustColor(base, { hue: 52 * v, chroma: 1 + 0.8 * v, lightness: 1.0 }), // rose
    adjustColor(base, { chroma: 1 + 0.45 * v, lightness: 0.97 }), // lilac
    white,
    adjustColor(base, { hue: -58 * v, chroma: 1 + 0.6 * v, lightness: 1.02 }), // sky blue
    mixColor(base, cream, 0.8 * v), // cream
  ];
  const noise = createNoise(seed());
  const zoneAt = (x: number, y: number): Rgb => {
    // Broad patches that run into one another: a neighbour's colour is mixed
    // in near the border, and only now and then does a stray dab cross it.
    const n = clamp(0.5 + noise(x / 250, y / 180) * 0.85, 0, 0.999) * zones.length;
    const pick = clamp(n + rng.normal(0, 0.07), 0, zones.length - 0.001);
    const here = Math.floor(pick);
    const part = pick - here;
    const next = zones[Math.min(zones.length - 1, here + 1)]!;
    return part > 0.6 ? mixColor(zones[here]!, next, (part - 0.6) * 1.25) : zones[here]!;
  };
  const dusk: Rgb = [0.15, 0.09, 0.24];

  // The top tier has nothing above it to cast a shadow.
  const neck = crossingsAtY(outer, box.minY + height * 0.1);
  const crown = neck.length < 2 || neck[neck.length - 1]! - neck[0]! < half * 0.7;

  /** Lays one stroke that ends at `(x, endY)`, having travelled `length` along the fan. */
  const pull = (
    x: number,
    endY: number,
    reach: number,
    width: number,
    color: Rgb,
    press: number,
    part: string | undefined,
  ): void => {
    let length = reach;
    if (length < size * 0.4) return;
    const lean = clamp((x - cx) / half, -1, 1);
    // Towards the ends the brush is swept outwards rather than down, so the
    // ends of a tier lift instead of drooping.
    const out = Math.abs(lean) ** 3;
    const dir = normalize({ x: lean * (0.8 + 1.1 * out) + rng.normal(0, 0.32), y: 1 - 0.7 * out });
    // Never start outside the shape: shorten the stroke until it begins inside.
    for (let k = 0; k < 10; k++) {
      if (pointInPolygon({ x: x - dir.x * length, y: endY - dir.y * length }, outer)) break;
      length *= 0.82;
    }
    if (length < size * 0.3) return;
    strokes.push(
      dabStroke(
        {
          from: { x: x - dir.x * length, y: endY - dir.y * length },
          dir,
          length,
          bend: -lean * length * 0.22 + rng.normal(0, length * 0.05),
          width,
          color,
          press,
        },
        seed(),
        part,
      ),
    );
  };
  const columns = (step: number, visit: (x: number, top: number, bottom: number) => void): void => {
    for (let x = box.minX + step * rng.next(); x < box.maxX; x += step * rng.range(0.8, 1.2)) {
      const column = crossingsAtX(outer, x);
      if (column.length < 2) continue;
      visit(x, column[0]!, column[column.length - 1]!);
    }
  };
  const leanOf = (x: number): number => clamp((x - cx) / half, -1, 1);
  // The hem is not one fringe but a row of small tufts: here the paint stops
  // short and the dark beneath shows, there it hangs a little lower.
  const tuft = (x: number): number => {
    const n = noise(x / (size * 1.5) + 40.3, box.minY / 90);
    return size * (n < 0 ? n * 1.1 : n * 0.3 * (1 - Math.abs(leanOf(x)) ** 2));
  };

  // Light spilling round the tier, so the tree seems to glow from within.
  strokes.push(
    spotStroke(HALO, { x: cx, y: box.minY + height * 0.65 }, half * 1.2, zones[0]!, 0.16 * p.glow, seed()),
  );

  // 1. The shadow under the tier above: deep violet, tinted by the local colour.
  if (!crown) {
    columns(size * 0.5, (x, top, bottom) => {
      // The ends of a tier stick out past the one above and catch the light.
      if (Math.abs(leanOf(x)) > rng.range(0.78, 0.92)) return;
      // A band of shadow, not a share of the tier: a tall tier is mostly in the light.
      const span = Math.min((bottom - top) * rng.range(0.5, 0.75), size * rng.range(1.6, 2.4));
      const color = mixColor(toneColor(zoneAt(x, top), -4 + rng.normal(0, 0.45)), dusk, 0.68);
      pull(x, top + span, span * 0.95, size * rng.range(0.9, 1.3), color, rng.range(0.85, 1), SHADE);
    });
  }

  // 2. The body: short, soft dabs laid in overlapping rows like feathers, each
  //    row a little lighter than the one above, so the tier turns from the
  //    shadow at its top to the light at its hem without a hard step.
  columns(size * 0.45, (x, top, edge) => {
    const bottom = Math.max(top + size, edge + tuft(x));
    const drop = bottom - top;
    const step = size * 0.7;
    // Start below the band of shadow, so the dabs do not paint it out.
    const free = crown || Math.abs(leanOf(x)) > 0.85;
    // The band of shadow under the tier above is left alone: a dab may end
    // below it but never reaches up into it.
    const shade = free ? 0 : Math.min(drop * 0.22, size * 1.1);
    const first = top + shade + size * 0.7 + step * rng.next();
    for (let y = first; y < bottom + step * 0.3; y += step * rng.range(0.8, 1.2)) {
      const depth = clamp((y - top) / drop, 0, 1);
      // Nothing shades the crown: it is light right up to its peak.
      const tone = mix(crown ? -0.9 : -2.6, 0.3, depth ** 0.6) + rng.normal(0, 0.3) - leanOf(x) * 0.4;
      pull(
        x + rng.normal(0, size * 0.2),
        Math.min(y, bottom + size * 0.08),
        // Some reach part of the way in, so the band has a broken, soft lower edge.
        Math.min(size * rng.range(1.0, 1.6), y - top - shade * rng.range(0.35, 1)),
        size * rng.range(0.9, 1.4),
        // Paler towards the hem: colour sits in the half-light, not in the lights.
        mixColor(toneColor(zoneAt(x, y), tone), white, 0.12 + 0.38 * depth ** 1.5),
        rng.range(0.7, 1),
        region.part,
      );
    }
  });

  // 3. The lights: shorter strokes along the hem, hanging past it.
  columns(size * 0.46, (x, top, edge) => {
    const bottom = Math.max(top + size, edge + tuft(x));
    const hang = size * rng.range(0, 0.2);
    const span = Math.min(size * rng.range(0.8, 1.4), (bottom - top) * 0.36 + hang);
    const color = rng.chance(0.32) ? white : toneColor(zoneAt(x, bottom), 1.1 + rng.normal(0, 0.3));
    pull(x, bottom + hang, span, size * rng.range(0.8, 1.25), toneColor(color, -leanOf(x) * 0.5), rng.range(0.8, 1), region.part);
  });

  // 3b. Scraping. Paint dragged across almost dry, in every direction but
  //     mostly along the hang of the boughs: it catches in patches and lets
  //     the layers beneath show, which is what gives the surface its mottled,
  //     worked-over look. Lights first, then a few darks to push some back.
  const scrape = (color: Rgb, x: number, y: number, reach: number, width: number): void => {
    const lean = leanOf(x);
    const dir = normalize({ x: lean * 0.7 + rng.normal(0, 0.55), y: 0.75 + rng.normal(0, 0.3) });
    strokes.push(
      dabStroke(
        {
          from: { x: x - dir.x * reach * 0.5, y: y - dir.y * reach * 0.5 },
          dir,
          length: reach,
          bend: rng.normal(0, reach * 0.12),
          width,
          color,
          press: rng.range(0.75, 1),
        },
        seed(),
        SCRAPE,
      ),
    );
  };
  columns(size * 0.55, (x, top, bottom) => {
    const drop = bottom - top;
    // Kept clear of the band of shadow at the top, which is what separates the tiers.
    for (let y = top + Math.max(size * (crown ? 1 : 3.2), drop * 0.5); y < bottom - size * 0.4; y += size * rng.range(1.1, 2)) {
      const depth = clamp((y - top) / drop, 0, 1);
      const local = zoneAt(x, y);
      if (rng.chance(0.06 + 0.3 * depth)) {
        const color = rng.chance(0.25) ? white : toneColor(local, rng.range(0.2, 1));
        scrape(color, x, y, size * rng.range(1.3, 2.3), size * rng.range(1, 1.6));
      }
      // A few darks only: too many and the tier looks bruised rather than brushed.
      if (rng.chance(0.1)) {
        scrape(mixColor(toneColor(local, -1.9), dusk, 0.25), x, y, size * rng.range(1.2, 2.2), size * rng.range(0.8, 1.4));
      }
    }
  });

  // 3c. The ends of the boughs. A tier does not stop at its tip: the brush is
  //     swept out sideways past it and lifted, so the end is a fan of flicks
  //     that turn up as they leave, brightest where they bunch together, with
  //     a little light caught in them and drops thrown off beyond.
  for (const side of [-1, 1] as const) {
    let tip = outer[0]!;
    for (const q of outer) if ((q.x - tip.x) * side > 0) tip = q;
    const flicks = rng.int(8, 12);
    for (let n = 0; n < flicks; n++) {
      // Fanned from level to well above it: the end of a bough turns up, it does not droop.
      const rise = rng.range(0.05, 0.5);
      const dir = normalize({ x: side, y: -rise + rng.normal(0, 0.08) });
      const across = perp(dir);
      let reach = size * rng.range(1.3, 2.4);
      // The broad ones build the end of the tier; the thin ones break out of it.
      const narrow = rng.chance(0.15);
      const past = size * (narrow ? rng.range(0, 0.35) : rng.range(-0.2, 0.2));
      // Spread down the end of the tier, the lowest ones reaching furthest in.
      const end: Vec2 = {
        x: tip.x + side * past - side * size * rng.range(0, 0.9),
        y: tip.y + size * rng.range(-0.45, 0.3) - rise * past,
      };
      const local = zoneAt(end.x, end.y);
      if (narrow) reach *= 0.7;
      strokes.push(
        dabStroke(
          {
            from: { x: end.x - dir.x * reach, y: end.y - dir.y * reach },
            dir,
            length: reach,
            // Curl upwards on the way out.
            bend: (across.y < 0 ? 1 : -1) * reach * rng.range(0.08, 0.28),
            width: size * (narrow ? rng.range(0.4, 0.55) : rng.range(0.6, 0.95)),
            color: rng.chance(narrow ? 0.85 : 0.55) ? white : mixColor(toneColor(local, rng.range(0.4, 1.2)), white, 0.35),
            press: rng.range(0.8, 1),
          },
          seed(),
          region.part,
        ),
      );
    }
    // The light caught in the tip.
    strokes.push(
      spotStroke(HALO, { x: tip.x - side * size * 0.6, y: tip.y + size * 0.3 }, size * rng.range(1.5, 2), white, rng.range(0.14, 0.22) * p.glow, seed()),
    );
    // Drops thrown off the end of the stroke: thick close in, thinning outwards and upwards.
    const drops = Math.round(rng.range(26, 40) * (p.spatter / 0.6));
    for (let n = 0; n < drops; n++) {
      const far = rng.next() ** 1.7;
      const angle = rng.range(-0.7, 0.9);
      const at: Vec2 = {
        x: tip.x + side * Math.cos(angle) * size * (0.3 + 3.4 * far),
        y: tip.y + size * 0.4 - Math.sin(-angle) * size * (0.3 + 3.4 * far) * -1,
      };
      const big = rng.chance(0.1 * (1 - far));
      if (big) strokes.push(spotStroke(HALO, at, rng.range(8, 14), white, rng.range(0.3, 0.5) * p.glow, seed()));
      strokes.push(
        spotStroke(FLECK, at, big ? rng.range(3.5, 6) : 0.7 + 3.2 * rng.next() ** 2.2, rng.chance(0.75) ? white : toneColor(zoneAt(at.x, at.y), 1.2), rng.range(0.5, 1), seed()),
      );
    }
  }

  // 4. Single bristles dragged through the wet paint: this is what makes it look brushed.
  columns(size * 0.3, (x, top, edge) => {
    const bottom = Math.max(top + size, edge + tuft(x));
    // Not at the ends, where a lone bristle swept outwards reads as a spike.
    if (Math.abs(leanOf(x)) > 0.78) return;
    const hang = size * rng.range(-0.8, 0.15);
    const span = Math.min(size * rng.range(0.8, 1.5), (bottom - top) * 0.6 + Math.max(0, hang));
    const local = zoneAt(x, bottom);
    const color = rng.chance(0.35) ? white : toneColor(local, rng.chance(0.5) ? 1.2 : -1.4);
    pull(x, bottom + hang, span, size * rng.range(0.14, 0.3), color, rng.range(0.6, 0.9), HAIR);
  });

  // 5. The outline itself. Where a bough sweeps down to its tip the paint is
  //    drawn along the edge, just inside it, so the silhouette is stated in
  //    one clean line of light rather than left to the ends of other strokes.
  const middle: Vec2 = { x: cx, y: box.minY + height * 0.45 };
  for (let i = 0; i < outer.length; i++) {
    const v = outer[i]!;
    // Leave out the top, which lies under the tier above.
    if (v.y < box.minY + height * (crown ? 0.1 : 0.2)) continue;
    const a = outer[(i + outer.length - 1) % outer.length]!;
    const b = outer[(i + 1) % outer.length]!;
    let along = normalize({ x: b.x - a.x, y: b.y - a.y });
    let out = perp(along);
    if ((v.x - middle.x) * out.x + (v.y - middle.y) * out.y < 0) out = { x: -out.x, y: -out.y };
    // The hem faces down and is shaped by the strokes that end on it. A little
    // light hangs along it, which is what softens the join with the tier below.
    if (out.y > 0.55) {
      if (rng.chance(0.22)) {
        strokes.push(
          spotStroke(HALO, { x: v.x, y: v.y - size * 0.5 }, size * rng.range(1, 1.6), white, rng.range(0.04, 0.08) * p.glow, seed()),
        );
      }
      continue;
    }
    // Sparse at the ends, where a stroke along the edge sticks out like a twig.
    if (Math.abs(leanOf(v.x)) > 0.8 && rng.chance(0.75)) continue;
    if (along.y < 0) along = { x: -along.x, y: -along.y };
    const length = size * rng.range(1.1, 1.9);
    const inset = size * rng.range(0.22, 0.4);
    const local = zoneAt(v.x, v.y);
    strokes.push(
      dabStroke(
        {
          from: {
            x: v.x - out.x * inset - along.x * length * 0.5,
            y: v.y - out.y * inset - along.y * length * 0.5,
          },
          dir: along,
          length,
          bend: 0,
          width: size * rng.range(0.4, 0.6),
          color: rng.chance(0.4) ? white : toneColor(local, rng.range(0.5, 1.3) - leanOf(v.x) * 0.4),
          press: rng.range(0.8, 1),
        },
        seed(),
        region.part,
      ),
    );
  }

  // 5b. The edge is rubbed out. Measured on the painting this is modelled on,
  //     brightness does not step at the silhouette: it falls away over about
  //     two brush-widths, and the dark beyond is lifted by a haze for several
  //     more. Crisp specks then sit on top of that softness (pass 6), which is
  //     what keeps it from looking out of focus.
  // The lowest tier is the widest; its hem hangs over nothing but the dark.
  const bottomTier = half > p.dabSize * 14;
  let since = 0;
  for (let i = 0; i < outer.length; i++) {
    const v = outer[i]!;
    const a = outer[(i + outer.length - 1) % outer.length]!;
    since += Math.hypot(v.x - a.x, v.y - a.y);
    // Not along the top, which lies under the tier above.
    if (!crown && v.y < box.minY + height * 0.3 && Math.abs(leanOf(v.x)) < 0.8) continue;
    if (since < size * 0.55) continue;
    since = 0;
    const b = outer[(i + 1) % outer.length]!;
    let out = perp(normalize({ x: b.x - a.x, y: b.y - a.y }));
    if ((v.x - middle.x) * out.x + (v.y - middle.y) * out.y < 0) out = { x: -out.x, y: -out.y };
    const local = zoneAt(v.x, v.y);
    // Two puffs: one on the edge, a fainter one further out.
    // Where the hem hangs over the tier below, only a little: the seam must stay dark.
    const over = !bottomTier && out.y > 0.4 && Math.abs(leanOf(v.x)) < 0.7;
    for (const [reach, strength] of [[0.1, 0.36], [0.7, 0.13]] as const) {
      if (over && reach > 0.5) continue;
      const radius = size * rng.range(0.8, 1.25);
      strokes.push(
        spotStroke(
          SMUDGE,
          { x: v.x + out.x * size * reach + rng.normal(0, size * 0.2), y: v.y + out.y * size * reach + rng.normal(0, size * 0.2) },
          radius,
          mixColor(toneColor(local, 0.8), white, 0.6),
          strength * rng.range(0.7, 1.15) * (over ? 0.45 : 1),
          seed(),
        ),
      );
    }
    if (!over && rng.chance(0.5)) {
      strokes.push(
        spotStroke(HALO, { x: v.x + out.x * size * 1.2, y: v.y + out.y * size * 1.2 }, size * rng.range(3, 4.5), mixColor(local, white, 0.5), rng.range(0.05, 0.09) * p.glow, seed()),
      );
    }
  }

  // 6. Paint flicked off the brush: a cloud of specks hugging the edge, thickest low down.
  const wanted = Math.round((p.spatter * (box.maxX - box.minX + height)) / 0.7);
  for (let n = 0; n < wanted; n++) {
    const a = rng.int(0, outer.length - 1);
    const edge = outer[a]!;
    const low = smoothstep(0.2, 1, (edge.y - box.minY) / height);
    // Thickest low down and, above all, in clusters off the two ends of the tier.
    const off = Math.abs(leanOf(edge.x)) ** 3;
    if (!rng.chance(0.2 + 0.5 * low + 0.6 * off)) continue;
    const spread = size * (0.5 + 1.1 * rng.next() ** 1.6);
    const at: Vec2 = {
      x: edge.x + rng.normal(0, spread) + leanOf(edge.x) * spread * 0.5,
      y: edge.y + rng.normal(0, spread * 0.8) + spread * 0.35,
    };
    const big = rng.chance(0.07);
    // The larger drops catch the light.
    if (big || rng.chance(0.08)) {
      strokes.push(spotStroke(HALO, at, rng.range(7, 13), white, rng.range(0.25, 0.5) * p.glow, seed()));
    }
    strokes.push(
      spotStroke(
        FLECK,
        at,
        big ? rng.range(3.5, 6.5) : 0.6 + 3 * rng.next() ** 2.4,
        rng.chance(0.7) ? white : toneColor(zoneAt(at.x, at.y), 1.2),
        rng.range(0.45, 1),
        seed(),
      ),
    );
  }
  return strokes;
}

/** A translucent disc of out-of-focus light in the background. */
function paintBokeh(region: FillRegion, base: Rgb, p: Params, rng: Rng): Stroke[] {
  const outer = region.rings[0]!;
  const radius = Math.sqrt(polygonArea(outer) / Math.PI);
  return [
    spotStroke(BOKEH, centerOf(outer), radius, base, rng.range(0.06, 0.15) * p.glow, rng.int(0, 0x7fffffff)),
  ];
}

/** A bauble, painted as a ball of light. */
function paintOrb(region: FillRegion, base: Rgb, p: Params, rng: Rng): Stroke[] {
  const outer = region.rings[0]!;
  const at = centerOf(outer);
  const radius = Math.sqrt(polygonArea(outer) / Math.PI);
  const seed = (): number => rng.int(0, 0x7fffffff);
  return [
    spotStroke(HALO, at, radius * 4.4, base, 0.32 * p.glow, seed()),
    spotStroke(ORB, at, radius * 1.5, mixColor(base, [1, 1, 1], 0.7), 1, seed()),
    spotStroke(HALO, at, radius * 2.3, mixColor(base, [1, 1, 1], 0.7), 0.66 * p.glow, seed()),
  ];
}

/** The star: one dab out to each point, a blob in the middle, and a wide halo. */
function paintStar(region: FillRegion, base: Rgb, p: Params, rng: Rng): Stroke[] {
  const outer = region.rings[0]!;
  const at = centerOf(outer);
  const reach = outer.map((v) => Math.hypot(v.x - at.x, v.y - at.y));
  const average = reach.reduce((sum, r) => sum + r, 0) / reach.length;
  const longest = Math.max(...reach);
  const seed = (): number => rng.int(0, 0x7fffffff);
  const strokes: Stroke[] = [spotStroke(HALO, at, longest * 3, base, 0.2 * p.glow, seed())];

  outer.forEach((v, i) => {
    const tip = reach[i]! > average;
    const dir = normalize({ x: v.x - at.x, y: v.y - at.y });
    strokes.push(
      dabStroke(
        {
          from: { x: at.x - dir.x * longest * 0.12, y: at.y - dir.y * longest * 0.12 },
          dir,
          length: reach[i]! * (tip ? 1.12 : 1.4),
          bend: rng.normal(0, 1.5),
          width: longest * (tip ? 0.6 : 0.8),
          color: toneColor(base, rng.normal(0.25, 0.25)),
          press: 1,
        },
        seed(),
        region.part,
      ),
    );
  });
  // Thick paint from the middle well out into each arm, so the star is one
  // solid shape of cream and not five strokes with the dark showing between.
  strokes.push(spotStroke(ORB, at, longest * 0.5, toneColor(base, 0.3), 1, seed()));
  outer.forEach((v, i) => {
    if (reach[i]! <= average) return;
    for (const along of [0.38, 0.62]) {
      const spot: Vec2 = { x: at.x + (v.x - at.x) * along, y: at.y + (v.y - at.y) * along };
      strokes.push(spotStroke(ORB, spot, longest * (0.31 - along * 0.27), toneColor(base, rng.normal(0.25, 0.2)), 1, seed()));
    }
  });
  strokes.push(spotStroke(HALO, at, longest * 1.5, toneColor(base, 1), 0.1 * p.glow, seed()));
  return strokes;
}

/** Snow on the ground: long sideways smears, dragged dry so the dark shows through. */
function paintGround(region: FillRegion, base: Rgb, p: Params, rng: Rng): Stroke[] {
  const outer = region.rings[0]!;
  const box = boundsOf(outer);
  const height = Math.max(1, box.maxY - box.minY);
  const size = p.dabSize * 1.4;
  const middle = (box.minX + box.maxX) / 2;
  const reach = (box.maxX - box.minX) * 0.36;
  const strokes: Stroke[] = [];
  for (let y = box.minY + size * 0.35; y < box.maxY + size * 0.2; y += size * 0.7) {
    const row = crossingsAtY(outer, Math.min(y, box.maxY - 1));
    if (row.length < 2) continue;
    const depth = clamp((y - box.minY) / height, 0, 1);
    for (let x = row[0]! - size; x < row[row.length - 1]!; x += size * rng.range(0.8, 1.3)) {
      const leftward = rng.chance(0.5);
      const length = size * rng.range(2.4, 4.2);
      strokes.push(
        dabStroke(
          {
            from: { x: leftward ? x + length : x, y: y + rng.normal(0, size * 0.18) },
            dir: normalize({ x: leftward ? -1 : 1, y: rng.normal(0, 0.06) }),
            length,
            bend: rng.normal(0, size * 0.15),
            width: size * rng.range(0.8, 1.3),
            color: toneColor(base, mix(0.5, -3, depth) + rng.normal(0, 0.25)),
            press: mix(0.8, 0.35, depth) * rng.range(0.8, 1) * (0.25 + 0.75 * Math.exp(-(((x - middle) / reach) ** 2))),
          },
          rng.int(0, 0x7fffffff),
          region.part,
        ),
      );
    }
  }
  // Rubbed soft, like the edge of the tree, and broken into scraps at its two ends.
  const seed = (): number => rng.int(0, 0x7fffffff);
  const width = box.maxX - box.minX;
  for (let n = 0; n < 9; n++) {
    const at: Vec2 = { x: middle + rng.normal(0, width * 0.2), y: box.minY + height * rng.range(0.15, 0.6) };
    strokes.push(spotStroke(SMUDGE, at, height * rng.range(0.5, 0.9), toneColor(base, 0.3), rng.range(0.12, 0.2) * p.glow, seed()));
  }
  for (let n = 0; n < Math.round(70 * (p.spatter / 0.6)); n++) {
    const side = rng.chance(0.5) ? -1 : 1;
    const at: Vec2 = {
      x: middle + side * width * (0.36 + 0.2 * rng.next() ** 1.4),
      y: box.minY + height * rng.range(0, 1.05),
    };
    strokes.push(
      spotStroke(FLECK, at, 0.8 + 5 * rng.next() ** 2.4, toneColor(base, rng.range(-3, 0.3)), rng.range(0.35, 0.9), seed()),
    );
  }
  return strokes;
}

/** Anything else (the trunk, a shape drawn by the user): upright dabs, row by row. */
function paintPlain(region: FillRegion, base: Rgb, p: Params, rng: Rng): Stroke[] {
  const outer = region.rings[0]!;
  const box = boundsOf(outer);
  const size = clamp((box.maxX - box.minX) * 0.3, 5, p.dabSize);
  const strokes: Stroke[] = [];
  for (let y = box.minY + size * 0.1; y < box.maxY - size * 0.3; y += size * 0.75) {
    const row = crossingsAtY(outer, y);
    if (row.length < 2) continue;
    for (let x = row[0]! + size * 0.35; x < row[row.length - 1]! - size * 0.2; x += size * rng.range(0.4, 0.6)) {
      const column = crossingsAtX(outer, x);
      if (column.length < 2) continue;
      const reach = Math.min(size * rng.range(1.6, 2.4), column[column.length - 1]! - y + size * 0.15);
      if (reach < size * 0.4) continue;
      strokes.push(
        dabStroke(
          {
            from: { x: x + rng.normal(0, size * 0.08), y },
            dir: normalize({ x: rng.normal(0, 0.08), y: 1 }),
            length: reach,
            bend: rng.normal(0, 1),
            width: size * rng.range(0.8, 1.1),
            color: toneColor(base, rng.normal(-0.2, 0.6)),
            press: rng.range(0.75, 1),
          },
          rng.int(0, 0x7fffffff),
          region.part,
        ),
      );
    }
  }
  return strokes;
}

/** A stroke that keeps its full width and load from end to end: for solid colour and for hard edges. */
function runStroke(kind: string, path: readonly Vec2[], width: number, color: Rgb, seed: number, press = 1): Stroke {
  let t = 0;
  const points: StrokePoint[] = path.map((v, i) => {
    if (i > 0) t += Math.hypot(v.x - path[i - 1]!.x, v.y - path[i - 1]!.y) * 0.5;
    return [v.x, v.y, press, t];
  });
  return { role: 'fill', color: toHex(color), size: width, seed, part: kind, points };
}

/**
 * A small solid thing hung on the tree (a bow, a bell, a present, a charm).
 * The tree is all broken colour and soft light, so a trinket is painted the
 * opposite way to stand out from it: flat, unbroken colour kept inside its
 * shape, shaded underneath, and then its outline drawn round it with the
 * point of the brush.
 */
function paintTrinket(region: FillRegion, base: Rgb, p: Params, rng: Rng, shiny = true): Stroke[] {
  const outer = region.rings[0]!;
  const box = boundsOf(outer);
  const wide = box.maxX - box.minX;
  const tall = box.maxY - box.minY;
  // Strokes run along the longer side; `turn` swaps the axes so one loop serves both.
  const upright = tall > wide * 1.15;
  const turn = (v: Vec2): Vec2 => (upright ? { x: v.y, y: v.x } : v);
  const ring = outer.map(turn);
  const b = boundsOf(ring);
  const depthOf = (v: Vec2): number => clamp((v.y - box.minY) / Math.max(1, tall), 0, 1);
  const width = clamp((b.maxY - b.minY) * 0.24, 2.6, 9);
  const seed = (): number => rng.int(0, 0x7fffffff);
  // A creature is worked smooth; a trinket keeps the ridges of the brush, which catch the light.
  const flat = shiny ? SOLID : MATTE;
  const strokes: Stroke[] = [];

  // It hangs among the lights, so a little of its own colour is thrown round
  // it: without this it looks stuck on top of the picture rather than in it.
  if (shiny) {
    strokes.push(
      spotStroke(HALO, centerOf(outer), Math.max(wide, tall) * 0.95, mixColor(base, [1, 1, 1], 0.45), 0.2 * p.glow, seed()),
    );
  }

  for (let y = b.minY + width * 0.45; y < b.maxY - width * 0.2; y += width * 0.55) {
    const row = crossingsAtY(ring, y);
    for (let k = 0; k + 1 < row.length; k += 2) {
      const from = row[k]! + width * 0.4;
      const to = row[k + 1]! - width * 0.4;
      if (to - from < 0.5) {
        // Too narrow for the brush: one touch in the middle.
        const mid = turn({ x: (row[k]! + row[k + 1]!) / 2, y });
        if (row[k + 1]! - row[k]! > 1.5) {
          strokes.push(runStroke(flat, [mid, { x: mid.x + 0.5, y: mid.y }], Math.max(1.5, row[k + 1]! - row[k]!), toneColor(base, -1.4 * depthOf(mid)), seed()));
        }
        continue;
      }
      // Several loads of the brush end to end, each mixed a touch differently.
      for (let x = from; x < to; ) {
        const end = Math.min(to, x + width * rng.range(2.2, 3.6));
        const path: Vec2[] = [];
        const steps = Math.max(1, Math.ceil((end - x) / 5));
        for (let i = 0; i <= steps; i++) path.push(turn({ x: mix(x, end, i / steps), y: y + rng.normal(0, 0.25) }));
        const mid = path[Math.floor(path.length / 2)]!;
        const side = clamp((mid.x - box.minX) / Math.max(1, wide), 0, 1);
        strokes.push(runStroke(flat, path, width, toneColor(base, 0.55 - 1.5 * depthOf(mid) - 0.7 * side + rng.normal(0, shiny ? 0.22 : 0.09)), seed()));
        x = end - width * 0.3;
        if (end >= to) break;
      }
    }
  }

  // Where the light catches it: one short touch, up and to the left.
  const lit: Vec2 = { x: mix(box.minX, box.maxX, 0.3), y: mix(box.minY, box.maxY, 0.28) };
  if (shiny && pointInPolygon(lit, outer) && Math.min(wide, tall) > 14) {
    const reach = Math.max(3, (upright ? tall : wide) * 0.16);
    const tip = upright ? { x: lit.x, y: lit.y + reach } : { x: lit.x + reach, y: lit.y };
    strokes.push(runStroke(SOLID, [lit, tip], Math.max(1.6, width * 0.45), mixColor(base, [1, 1, 1], 0.7), seed()));
  }

  // The outline, drawn in one go with a fine brush: this is what gives it an edge.
  // A darker mix of its own colour, not black: a painted edge, not an inked one.
  const edge = mixColor(toneColor(base, -1.2), [0.16, 0.09, 0.22], 0.42);
  const contour: Vec2[] = [];
  for (let i = 0; i <= outer.length; i++) {
    const p0 = outer[i % outer.length]!;
    const p1 = outer[(i + 1) % outer.length]!;
    const n = Math.max(1, Math.round(Math.hypot(p1.x - p0.x, p1.y - p0.y) / 4));
    for (let j = 0; j < n; j++) {
      contour.push({ x: mix(p0.x, p1.x, j / n) + rng.normal(0, 0.2), y: mix(p0.y, p1.y, j / n) + rng.normal(0, 0.2) });
    }
  }
  strokes.push(runStroke(EDGE, contour, clamp(Math.min(wide, tall) * 0.08, 2, 3), edge, seed(), rng.range(0.85, 1)));
  return strokes;
}

/** A soft round mark: two points in the same place make a disc. */
function spot(
  layer: PigmentRibbon['layer'],
  stroke: Stroke,
  color: Rgb,
  softness: number,
  flow: number,
): PigmentRibbon {
  const [x, y, , t] = stroke.points[0]!;
  const end = stroke.points[stroke.points.length - 1]![3];
  const point = { x, y, halfWidth: stroke.size, flow: clamp(flow, 0, 1) };
  return {
    layer,
    points: [
      { ...point, t },
      { ...point, t: end },
    ],
    material: { color, softness, roughness: 0, streak: 0 },
    seed: stroke.seed,
  };
}

/**
 * A dab as the bristles lay it down: several clumps side by side, each
 * carrying a slightly different mix of paint, splaying as the brush presses.
 */
function bristles(stroke: Stroke, base: Rgb, p: Params, rng: Rng, dry = 0): PigmentRibbon[] {
  const pts = stroke.points;
  const last = pts.length - 1;
  const clumps = stroke.size > 17 ? 4 : stroke.size > 10 ? 3 : 2;
  const ribbons: PigmentRibbon[] = [];
  for (let k = 0; k < clumps; k++) {
    const lane = (k + 0.5) / clumps - 0.5;
    const offset = lane * stroke.size * 0.7 + rng.normal(0, stroke.size * 0.03);
    const color = jitterColor(toneColor(base, rng.normal(0, 0.3) * p.variety), rng, p.variety);
    const load = rng.range(0.8, 1);
    ribbons.push({
      layer: 'paint',
      points: pts.map(([x, y, pressure, t], i) => {
        const a = pts[Math.max(0, i - 1)]!;
        const b = pts[Math.min(last, i + 1)]!;
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const spread = offset * (0.75 + 0.35 * pressure);
        return {
          x: x - ((b[1] - a[1]) / d) * spread,
          y: y + ((b[0] - a[0]) / d) * spread,
          halfWidth: (stroke.size / clumps) * 0.85 * (0.6 + 0.55 * pressure),
          // The stroke thins to nothing as the brush lifts, so its end melts away.
          flow: clamp(load * (0.14 + 1.0 * pressure), 0, 1),
          t,
        };
      }),
      material: {
        color,
        softness: dry > 0.5 ? 0.4 : 0.68,
        roughness: 0.6,
        streak: 0.4,
        dry: dry > 0 ? clamp(dry + rng.normal(0, 0.06), 0, 0.95) : 0,
      },
      seed: stroke.seed + k * 17,
    });
  }
  return ribbons;
}

/**
 * A ribbon of light drawn with a loaded liner brush in one sweep: it swells
 * where the brush pressed and thins to a hair where it lifted, skips now and
 * then, and where it was fullest the paint has run down in a few icicles.
 */
function garland(stroke: Stroke, base: Rgb, p: Params, rng: Rng): PigmentRibbon[] {
  const bright = toneColor(base, 0.1);
  const weight = stroke.size / 2.3;
  const pts = stroke.points;
  const along: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    along.push(along[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  }
  const phase = [rng.range(0, 6.3), rng.range(0, 6.3), rng.range(0, 6.3)] as const;
  /** How full the line is at a distance along it: a slow swell with a quicker tremor on top. */
  const swell = (d: number): number => {
    const slow = 0.5 + 0.5 * Math.sin(d / 75 + phase[0]);
    const quick = 0.5 + 0.5 * Math.sin(d / 21 + phase[1]);
    return 0.5 + 1.4 * slow * slow + 0.3 * quick;
  };
  /** 0 where the brush skipped, 1 elsewhere. */
  const contact = (d: number): number => smoothstep(0.02, 0.12, 0.5 + 0.5 * Math.sin(d / 120 + phase[2]));

  const ribbons: PigmentRibbon[] = [
    {
      layer: 'glow',
      points: pts.map(([x, y, , t], i) => ({
        x,
        y,
        halfWidth: 8 * weight,
        flow: 0.2 * p.glow * contact(along[i]!),
        t,
      })),
      material: { color: base, softness: 1, roughness: 0, streak: 0 },
      seed: stroke.seed,
    },
    {
      layer: 'line',
      points: pts.map(([x, y, pressure, t], i) => ({
        x,
        y,
        halfWidth: weight * swell(along[i]!) * (0.75 + 0.4 * pressure),
        flow: 0.95 * contact(along[i]!),
        t,
      })),
      material: { color: bright, softness: 0.35, roughness: 0.2, streak: 0.15 },
      seed: stroke.seed + 1,
    },
  ];

  // Icicles: only where the line is full, and in twos and threes.
  let next = rng.range(60, 200);
  for (let i = 1; i < pts.length; i++) {
    const d = along[i]!;
    if (d < next) continue;
    if (swell(d) < 1.25 || contact(d) < 0.9) continue;
    next = d + rng.range(190, 420);
    const [x, y, , t] = pts[i]!;
    const count = rng.int(1, 3);
    let dx = 0;
    for (let k = 0; k < count; k++) {
      const length = rng.range(26, 70) * (k === 0 ? 1 : rng.range(0.4, 0.8));
      const drift = rng.normal(0, 1.5);
      const thick = weight * rng.range(1.7, 2.6);
      ribbons.push({
        layer: 'line',
        points: [0, 0.3, 0.65, 1].map((u) => ({
          x: x + dx + drift * u,
          y: y - 1 + length * u,
          // Fat where it leaves the line, drawn out to a point.
          halfWidth: thick * mix(1, 0.12, u ** 0.8),
          flow: 0.95,
          t: t + 90 * u,
        })),
        material: { color: bright, softness: 0.4, roughness: 0.2, streak: 0 },
        seed: stroke.seed + i * 7 + k,
      });
      dx += rng.range(7, 15) * (rng.chance(0.5) ? 1 : -1);
    }
  }
  return ribbons;
}

/**
 * Oil paint laid on thick: no outlines, shapes built from loaded dabs that
 * cover what is beneath, ridges that catch the light, and lights painted as
 * glowing orbs. Made for a dark ground.
 */
export const oil = defineBrush({
  id: 'oil',
  label: { zh: '油画厚涂', en: 'Oil impasto' },
  params,
  sequence: 'paint-first',

  surface: (p) => ({
    paint: { grain: 0.45, gain: 1.7, body: 1, opacity: 1 },
    line: { grain: 0.2, gain: 1.8, body: 1, opacity: 1 },
    relief: p.relief,
    glow: 1,
    vignette: 0.6,
    bloom: 0.35,
    boil: 0.55,
  }),

  layout(stroke, { params: p, palette, rng }) {
    const base = resolveColor(stroke.color, palette);

    if (stroke.role === 'line') {
      if (stroke.part === 'garland') return garland(stroke, base, p, rng);

      if (stroke.part === 'snow') {
        // A flake caught falling: a short slanted streak, fainter the further away it is.
        // No two alike: most are short streaks at their own slant, some are
        // round dabs, and a few are big soft ones close to the eye.
        const [x, y] = stroke.points[0]!;
        const kind = rng.next();
        const near = kind > 0.9;
        const round = !near && kind > 0.58;
        const r = stroke.size * (near ? rng.range(2.2, 3.2) : rng.range(1.1, 1.9));
        const color = mixColor(base, parseColor(palette.paper), near ? rng.range(0.35, 0.6) : rng.range(0, 0.5));
        const flow = near ? rng.range(0.3, 0.5) : rng.range(0.45, 0.95);
        const slant = rng.range(0.1, 1.3);
        const fall = round || near ? rng.range(0.2, 0.7) : rng.range(1.6, 3);
        return [
          {
            layer: 'line',
            points: [0, 0.5, 1].map((s) => ({
              x: x + r * slant * s,
              y: y + r * fall * s,
              halfWidth: r * (round || near ? mix(0.75, 0.65, s) : mix(0.6, 0.38, s)),
              flow,
              t: 12 * s,
            })),
            material: { color, softness: near ? 1 : rng.range(0.6, 0.9), roughness: near ? 0 : 0.25, streak: 0 },
            seed: stroke.seed,
          },
        ];
      }

      if (stroke.part !== undefined && UNOUTLINED.has(stroke.part)) return [];

      // Any other line is drawn with the edge of the brush.
      return [
        {
          layer: 'line',
          points: stroke.points.map(([x, y, pressure, t]) => ({
            x,
            y,
            halfWidth: stroke.size * 0.7 * (0.6 + 0.5 * pressure),
            flow: clamp(0.3 + 0.8 * pressure, 0, 1),
            t,
          })),
          material: { color: base, softness: 0.3, roughness: 0.5, streak: 0.6 },
          seed: stroke.seed,
        },
      ];
    }

    const strength = stroke.points[0]![2];
    switch (stroke.part) {
      case HALO:
        return [spot('glow', stroke, base, 1, strength)];
      case ORB:
        return [spot('line', stroke, base, 0.55, strength)];
      case SMUDGE:
        // Laid as light, not pigment: thin pigment shows the grain of the ground
        // and the edge turns sandy instead of soft.
        return [spot('glow', stroke, base, 1, strength)];
      case FLECK:
        return [spot('line', stroke, base, 0.75, strength)];
      case BOKEH: {
        const [x, y] = stroke.points[0]!;
        const rim = Array.from({ length: 19 }, (_, i) => {
          const a = (i / 18) * Math.PI * 2;
          return {
            x: x + Math.cos(a) * stroke.size * 0.93,
            y: y + Math.sin(a) * stroke.size * 0.93,
            halfWidth: 1.1,
            flow: clamp(strength * 0.9, 0, 1),
            t: i,
          };
        });
        return [
          spot('glow', stroke, base, 0.12, strength),
          { layer: 'glow', points: rim, material: { color: base, softness: 0.8, roughness: 0, streak: 0 }, seed: stroke.seed },
        ];
      }
      case SOLID:
      case MATTE:
      case EDGE: {
        const line = stroke.part === EDGE;
        const matte = stroke.part === MATTE;
        const ends = stroke.points.length - 1;
        return [
          // A solid thing stands in front of the light behind it: black on the
          // layer of light puts that light out, where it would otherwise shine
          // through and wash the colour away.
          ...(line
            ? []
            : [
                {
                  layer: 'glow' as const,
                  points: stroke.points.map(([x, y, , t]) => ({ x, y, halfWidth: stroke.size * 0.62, flow: 1, t })),
                  material: { color: [0, 0, 0] as Rgb, softness: 0.3, roughness: 0, streak: 0 },
                  seed: stroke.seed + 5,
                },
              ]),
          {
            layer: line ? 'line' : 'paint',
            points: stroke.points.map(([x, y, pressure, t], i) => ({
              x,
              y,
              // Only the very ends are rounded off.
              halfWidth: stroke.size * (matte ? 0.72 : 0.5) * (line ? 0.75 + 0.3 * pressure : i === 0 || i === ends ? 0.82 : 1),
              flow: 1,
              t,
            })),
            material: matte
              ? { color: base, softness: 0.55, roughness: 0.08, streak: 0.05 }
              : { color: base, softness: line ? 0.22 : 0.26, roughness: line ? 0.3 : 0.25, streak: line ? 0.1 : 0.4 },
            seed: stroke.seed,
          },
        ];
      }
      case HAIR:
        return [
          {
            layer: 'paint',
            points: stroke.points.map(([x, y, pressure, t]) => ({
              x,
              y,
              halfWidth: stroke.size * 0.5 * (0.5 + 0.6 * pressure),
              flow: clamp(1.05 * pressure, 0, 1),
              t,
            })),
            material: { color: base, softness: 0.6, roughness: 0.5, streak: 0.2 },
            seed: stroke.seed,
          },
        ];
      default:
        // Ordinary dabs skip a little; scraped ones are mostly gaps.
        return bristles(
          stroke,
          base,
          p,
          rng,
          stroke.part === SCRAPE ? 0.72 : stroke.part === SHADE ? 0.1 : 0.22,
        );
    }
  },

  fill(region, { params: p, palette, rng }) {
    const outer = region.rings[0];
    if (!outer || outer.length < 3) return [];
    const base = resolveColor(region.color, palette);
    switch (region.part) {
      case 'foliage':
        return paintFoliage(
          region,
          base,
          mixColor(resolveColor('star', palette), [1, 1, 1], 0.3),
          p,
          rng,
        );
      case 'mist': {
        // A drift of mist: nothing but a wide, faint pool of light.
        const ring = region.rings[0]!;
        return [
          spotStroke(
            HALO,
            centerOf(ring),
            Math.sqrt(polygonArea(ring) / Math.PI),
            base,
            rng.range(0.025, 0.06) * p.glow,
            rng.int(0, 0x7fffffff),
          ),
        ];
      }
      case 'bokeh':
        return paintBokeh(region, base, p, rng);
      case 'ornament':
        return paintOrb(region, base, p, rng);
      case 'star':
        return paintStar(region, base, p, rng);
      case 'ground':
        return paintGround(region, base, p, rng);
      case 'starlight': {
        // A star: a speck of paint with a breath of light round it.
        const ring = region.rings[0]!;
        const at = centerOf(ring);
        const radius = Math.sqrt(polygonArea(ring) / Math.PI);
        return [
          spotStroke(HALO, at, radius * 4.5, base, rng.range(0.1, 0.24) * p.glow, rng.int(0, 0x7fffffff)),
          spotStroke(FLECK, at, radius, mixColor(base, [1, 1, 1], 0.5), rng.range(0.55, 1), rng.int(0, 0x7fffffff)),
        ];
      }
      case 'moon': {
        // The moon: a pale disc, soft at the edge, in a wide ring of its own light.
        const ring = region.rings[0]!;
        const at = centerOf(ring);
        const radius = Math.sqrt(polygonArea(ring) / Math.PI);
        const seed = (): number => rng.int(0, 0x7fffffff);
        return [
          spotStroke(HALO, at, radius * 4.2, base, 0.16 * p.glow, seed()),
          spotStroke(HALO, at, radius * 2, base, 0.3 * p.glow, seed()),
          spotStroke(ORB, at, radius * 1.12, mixColor(base, [1, 1, 1], 0.45), 1, seed()),
        ];
      }
      case 'lamplight': {
        // What a lamp throws round itself: light and nothing else.
        const ring = region.rings[0]!;
        const at = centerOf(ring);
        const radius = Math.sqrt(polygonArea(ring) / Math.PI);
        const seed = (): number => rng.int(0, 0x7fffffff);
        return [
          spotStroke(HALO, at, radius * 6.5, base, 0.2 * p.glow, seed()),
          spotStroke(HALO, at, radius * 2.8, base, 0.36 * p.glow, seed()),
        ];
      }
      case 'smoke': {
        // Smoke: paint rubbed thin with a finger, the colour of the snow with the night in it.
        const ring = region.rings[0]!;
        return [
          spotStroke(
            SMUDGE,
            centerOf(ring),
            Math.sqrt(polygonArea(ring) / Math.PI) * 1.5,
            mixColor(base, parseColor(palette.paper), 0.35),
            rng.range(0.1, 0.17) * p.glow,
            rng.int(0, 0x7fffffff),
          ),
        ];
      }
      case 'aurora':
      case 'aurora-mid':
      case 'aurora-high': {
        // Northern lights: nothing but light, strongest at the foot of the curtain.
        const ring = region.rings[0]!;
        const level = region.part === 'aurora' ? 0.07 : region.part === 'aurora-mid' ? 0.048 : 0.026;
        return [
          spotStroke(
            HALO,
            centerOf(ring),
            Math.sqrt(polygonArea(ring) / Math.PI) * 1.6,
            base,
            level * rng.range(0.85, 1.15) * p.glow,
            rng.int(0, 0x7fffffff),
            // A curtain is a thousand touches of light: it is swept in, not dotted.
            0.6,
          ),
        ];
      }
      case 'faraway': {
        // Trees a long way off: the colour of the night with a little of the tree's own in it, then mist over them.
        const ring = region.rings[0]!;
        const box = boundsOf(ring);
        const dim = mixColor(base, parseColor(palette.paper), 0.74);
        const mist = mixColor(base, parseColor(palette.paper), 0.4);
        return [
          ...paintPlain(region, dim, { ...p, dabSize: Math.min(p.dabSize, 14) }, rng),
          spotStroke(
            SMUDGE,
            { x: (box.minX + box.maxX) / 2, y: box.maxY },
            (box.maxX - box.minX) * 0.7,
            mist,
            0.16 * p.glow,
            rng.int(0, 0x7fffffff),
          ),
        ];
      }
      case 'bow':
      case 'bell':
      case 'gift':
      case 'charm':
        return paintTrinket(region, base, p, rng);
      case 'figure':
        // A creature or anything else with no shine to it: the same flat paint, without the catch of light.
        return paintTrinket(region, base, p, rng, false);
      default:
        return paintPlain(region, base, p, rng);
    }
  },
});
