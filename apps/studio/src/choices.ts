import { hashSeed, type PluginRegistry, type TreeDocument } from '@christmastree-2d/engine';

export const GREETING_MAX = 28;
export const NOTE_MAX = 80;
export const NAME_MAX = 12;
export const DEFAULT_GREETING = 'Merry Christmas';

export type FontId = 'script' | 'kai' | 'serif' | 'sans';
export const FONTS: Readonly<Record<FontId, { name: string; family: string }>> = {
  script: { name: '花体', family: "'Pinyon Script', 'KaiTi', 'STKaiti', 'Kaiti SC', cursive" },
  kai: { name: '楷体', family: "'KaiTi', 'STKaiti', 'Kaiti SC', 'Pinyon Script', serif" },
  serif: { name: '宋体', family: "Georgia, 'Songti SC', 'SimSun', serif" },
  sans: { name: '黑体', family: "system-ui, 'PingFang SC', 'Microsoft YaHei', sans-serif" },
};

/** The greeting written across the picture. Places are fractions of the sheet. */
export interface Greet {
  on: boolean;
  /** Empty means the usual greeting. */
  text: string;
  /** Left end of the writing. */
  x: number;
  /** Foot of the writing. */
  y: number;
  /** 1 is the usual size. */
  size: number;
  /** `null`: light on a dark sheet, dark on a light one. */
  color: string | null;
  font: FontId;
  /** On the front of the card: who it is for and who it is from. Either may be empty. */
  to: string;
  from: string;
}

/**
 * What the maker has chosen for the scene round the tree. `null` leaves a
 * thing as the look itself has it.
 */
export interface SceneChoice {
  /** Flakes in the air. */
  snow: number | null;
  /** Out-of-focus lights. */
  bokeh: number | null;
  ground: boolean | null;
  stars: number;
  moon: boolean;
  farTrees: number;
  snowman: boolean;
  lamp: boolean;
  deer: boolean;
  cabin: boolean;
  /** Northern lights. */
  aurora: boolean;
  /** Colour of the sheet. */
  paper: string | null;
  greet: Greet;
}

/** What the maker has chosen for the tree itself. */
export interface TreeLook {
  leaf: string | null;
  star: string | null;
  /** One colour for every light, instead of the look's mixture. */
  lights: string | null;
  ornaments: number | null;
  garlands: number | null;
}

export const DEFAULT_GREET: Greet = { on: true, text: '', x: 0.292, y: 0.984, size: 1, color: null, font: 'script', to: '', from: '' };
export const DEFAULT_SCENE: SceneChoice = {
  snow: null,
  bokeh: null,
  ground: null,
  stars: 0,
  moon: false,
  farTrees: 0,
  snowman: false,
  lamp: false,
  deer: false,
  cabin: false,
  aurora: false,
  paper: null,
  greet: DEFAULT_GREET,
};
export const DEFAULT_LOOK: TreeLook = { leaf: null, star: null, lights: null, ornaments: null, garlands: null };

const GROUNDS = ['snow-ground', 'snow-mound'];
const HEX = /^#[0-9a-f]{6}$/i;

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
const colour = (value: unknown): string | null => (typeof value === 'string' && HEX.test(value) ? value : null);
const count = (value: unknown, max: number): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(0, Math.round(value))) : null;
const within = (value: unknown, min: number, max: number, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

/** A scene choice read from somewhere that cannot be trusted: storage, or a link. */
export function readScene(value: unknown): SceneChoice {
  const raw = record(value);
  const greet = record(raw.greet);
  const font = greet.font;
  // Written by an earlier version: snow in three steps, switches for the rest, the greeting as bare text.
  const oldSnow = raw.snow === 'none' ? 0 : raw.snow === 'lots' ? 250 : null;
  return {
    snow: typeof raw.snow === 'string' ? oldSnow : count(raw.snow, 300),
    bokeh: raw.bokeh === false ? 0 : count(raw.bokeh, 60),
    ground: typeof raw.ground === 'boolean' && (raw.ground === false || 'greet' in raw) ? raw.ground : null,
    stars: count(raw.stars, 300) ?? 0,
    moon: raw.moon === true,
    farTrees: count(raw.farTrees, 14) ?? 0,
    snowman: raw.snowman === true,
    lamp: raw.lamp === true,
    deer: raw.deer === true,
    cabin: raw.cabin === true,
    aurora: raw.aurora === true,
    paper: colour(raw.paper),
    greet: {
      on: greet.on !== false,
      text:
        typeof greet.text === 'string'
          ? greet.text.slice(0, GREETING_MAX)
          : typeof raw.greeting === 'string'
            ? raw.greeting.slice(0, GREETING_MAX)
            : '',
      x: within(greet.x, 0, 0.95, DEFAULT_GREET.x),
      y: within(greet.y, 0.05, 1, DEFAULT_GREET.y),
      size: within(greet.size, 0.4, 2.5, 1),
      color: colour(greet.color),
      font: font === 'kai' || font === 'serif' || font === 'sans' ? font : 'script',
      to: typeof greet.to === 'string' ? greet.to.trim().slice(0, NAME_MAX) : '',
      from: typeof greet.from === 'string' ? greet.from.trim().slice(0, NAME_MAX) : '',
    },
  };
}

export function readLook(value: unknown): TreeLook {
  const raw = record(value);
  return {
    leaf: colour(raw.leaf),
    star: colour(raw.star),
    lights: colour(raw.lights),
    ornaments: count(raw.ornaments, 30),
    garlands: count(raw.garlands, 6),
  };
}

/** What a look brings by itself: where the sliders start, and which of them mean anything. */
export interface Own {
  snow: number;
  bokeh: number;
  ground: boolean;
  /** `null` when the tree of this look has no such thing to count. */
  ornaments: number | null;
  ornamentsMax: number;
  garlands: number | null;
  garlandsMax: number;
  paper: string;
  leaf: string;
  star: string;
  lights: string;
  dark: boolean;
}

const numberOf = (value: unknown, fallback: number): number => (typeof value === 'number' ? value : fallback);

/** True for the layer that is the tree: the one generator that hangs ornaments. */
const isTree = (generator: string, registry: PluginRegistry): boolean =>
  'ornaments' in registry.generator(generator).params;

export function ownOf(doc: TreeDocument, registry: PluginRegistry): Own {
  const own: Own = {
    snow: 0,
    bokeh: 0,
    ground: false,
    ornaments: null,
    ornamentsMax: 30,
    garlands: null,
    garlandsMax: 6,
    paper: doc.theme.palette.paper,
    leaf: doc.theme.palette.leaf ?? '#3e9b55',
    star: doc.theme.palette.star ?? '#f4c531',
    lights: doc.theme.palette.accent1 ?? '#ffffff',
    dark: luminance(doc.theme.palette.paper) < 0.4,
  };
  for (const layer of doc.layers) {
    if (layer.type !== 'generated') continue;
    const schema = registry.generator(layer.generator).params;
    const preset = (key: string): number => {
      const spec = schema[key];
      return numberOf(layer.params[key], spec && spec.type === 'number' ? spec.default : 0);
    };
    const most = (key: string, fallback: number): number => {
      const spec = schema[key];
      return spec && spec.type === 'number' && spec.max !== undefined ? spec.max : fallback;
    };
    if (layer.generator === 'snowfall') own.snow = preset('flakes');
    else if (layer.generator === 'bokeh') own.bokeh = preset('lights');
    else if (GROUNDS.includes(layer.generator)) own.ground = true;
    else if (isTree(layer.generator, registry)) {
      own.ornaments = preset('ornaments');
      own.ornamentsMax = most('ornaments', 30);
      if ('garlands' in schema) {
        own.garlands = preset('garlands');
        own.garlandsMax = most('garlands', 6);
      }
    }
  }
  return own;
}

/** 0 (black) to 1 (white), near enough for choosing ink to write on it with. */
export function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  if (!HEX.test(hex) || Number.isNaN(n)) return 1;
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

/** The part of a scene choice that changes the painting (the greeting is laid over it and does not). */
export type Drawn = Omit<SceneChoice, 'greet'>;

/** A look's own document, with the maker's choices applied. */
export function dress(doc: TreeDocument, scene: Drawn, look: TreeLook, registry: PluginRegistry): TreeDocument {
  const palette = { ...doc.theme.palette };
  if (scene.paper) palette.paper = scene.paper;
  if (look.leaf) palette.leaf = look.leaf;
  if (look.star) palette.star = look.star;
  if (look.lights) for (const slot of ['accent1', 'accent2', 'accent3', 'accent4']) palette[slot] = look.lights;

  const extra = (generator: string, params: Record<string, number>): TreeDocument['layers'][number] => ({
    type: 'generated',
    generator,
    params,
    seed: hashSeed(doc.seed, `extra:${generator}`),
  });
  const own = { snow: false, bokeh: false, ground: false };
  const behind: TreeDocument['layers'] = [];
  const inFront: TreeDocument['layers'] = [];
  let seenTree = false;

  for (const layer of doc.layers) {
    const into = seenTree ? inFront : behind;
    if (layer.type !== 'generated') {
      into.push(layer);
      continue;
    }
    if (GROUNDS.includes(layer.generator)) {
      own.ground = true;
      if (scene.ground !== false) into.push(layer);
    } else if (layer.generator === 'bokeh') {
      own.bokeh = true;
      if (scene.bokeh === null) into.push(layer);
      else if (scene.bokeh > 0) into.push({ ...layer, params: { ...layer.params, lights: scene.bokeh } });
    } else if (layer.generator === 'snowfall') {
      own.snow = true;
      if (scene.snow === null) into.push(layer);
      else if (scene.snow > 0) into.push({ ...layer, params: { ...layer.params, flakes: scene.snow } });
    } else if (!seenTree && isTree(layer.generator, registry)) {
      // Whatever the maker adds to the scene stands behind the tree, in front of what was there.
      if (!own.bokeh && scene.bokeh) behind.push(extra('bokeh', { lights: scene.bokeh }));
      if (scene.stars > 0) behind.push(extra('stars', { count: scene.stars }));
      if (scene.aurora) behind.push(extra('aurora', {}));
      if (scene.moon) behind.push(extra('moon', {}));
      if (scene.farTrees > 0) behind.push(extra('far-trees', { count: scene.farTrees }));
      if (!own.ground && scene.ground) behind.push(extra('snow-ground', {}));
      // The snowman on one side, the lamp and the deer on the other; which is which goes by the seed.
      const side = doc.seed % 2 === 0 ? 1 : -1;
      // On an upright sheet there is no room beside the tree: they stand at its foot, in front of it.
      const figures = doc.canvas.width < doc.canvas.height * 1.1 ? inFront : behind;
      // The cabin is a way off: always behind the tree, on the snowman's side, further out.
      if (scene.cabin) behind.push(extra('cabin', { side }));
      if (scene.deer) figures.push(extra('deer', { side: -side }));
      if (scene.lamp) figures.push(extra('lamp', { side: -side }));
      if (scene.snowman) figures.push(extra('snowman', { side }));
      const params = { ...layer.params };
      const schema = registry.generator(layer.generator).params;
      if (look.ornaments !== null) params.ornaments = look.ornaments;
      if (look.garlands !== null && 'garlands' in schema) params.garlands = look.garlands;
      behind.push({ ...layer, params });
      seenTree = true;
    } else {
      into.push(layer);
    }
  }
  if (!own.snow && scene.snow) inFront.push(extra('snowfall', { flakes: scene.snow }));

  return { ...doc, theme: { ...doc.theme, palette }, layers: [...behind, ...inFront] };
}

/** How wide a line of writing is, counting a Chinese character as two letters. */
export const inkLength = (text: string): number =>
  [...text].reduce((n, ch) => n + (ch.charCodeAt(0) > 0x2e7f ? 2 : 1), 0);
