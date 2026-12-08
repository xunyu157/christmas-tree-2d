import { createDocument } from '../core/document/create';
import type { Palette, TreeDocument } from '../core/document/types';
import { definePlugin, PLUGIN_API_VERSION, PluginError, PluginRegistry } from '../core/plugin/registry';
import { defineTheme, type ThemePreset } from '../core/plugin/types';
import { crayon } from './brushes/crayon';
import { marker } from './brushes/marker';
import { oil } from './brushes/oil';
import { pixel } from './brushes/pixel';
import { boughTiers } from './generators/boughTiers';
import { classicTiers } from './generators/classicTiers';
import { deer, lamp, snowman } from './generators/figures';
import { flaredTiers } from './generators/flaredTiers';
import { plumpTiers } from './generators/plumpTiers';
import { bokeh, farTrees, mist, moon, snowfall, snowGround, snowMound, stars } from './generators/scenery';
import { builtinStickers } from './stickers/ornaments';

/** Bright colours on cream paper, for media that tint the sheet. */
export const classicPalette: Palette = {
  paper: '#fbf8f0',
  ink: '#2a2826',
  leaf: '#3e9b55',
  trunk: '#93603c',
  star: '#f4c531',
  accent1: '#e2493f',
  accent2: '#3b7fd1',
  accent3: '#f08a2b',
  accent4: '#b05cc6',
  snow: '#dfe9f5',
};

/** A clear winter night: deep blue sky, a green tree, candy-coloured baubles. */
export const winterNightPalette: Palette = {
  paper: '#1c2048',
  ink: '#0d0f2b',
  leaf: '#23803f',
  trunk: '#7b4a2a',
  star: '#ffd54a',
  accent1: '#e9453f',
  accent2: '#ff86bd',
  accent3: '#4aa9ff',
  accent4: '#a76cf0',
  snow: '#eef3ff',
};

/** A frosted tree in pale lilac on near-black, lit with cream and white. */
export const frostedNightPalette: Palette = {
  paper: '#16141f',
  ink: '#0b0a11',
  leaf: '#cdbde8',
  trunk: '#8d6f5e',
  star: '#f5dfae',
  accent1: '#fff4dc',
  accent2: '#ffe3ef',
  accent3: '#e6edff',
  accent4: '#fffaf0',
  snow: '#e6e2ee',
};

export const builtinThemes: readonly ThemePreset[] = [
  defineTheme({
    id: 'crayon',
    label: { zh: '蜡笔', en: 'Crayon' },
    brush: 'crayon',
    palette: classicPalette,
  }),
  defineTheme({
    id: 'marker',
    label: { zh: '线稿马克笔', en: 'Ink & marker' },
    brush: 'marker',
    palette: classicPalette,
  }),
  defineTheme({
    id: 'pixel',
    label: { zh: '像素', en: 'Pixel art' },
    brush: 'pixel',
    palette: winterNightPalette,
    behind: [{ generator: 'snow-ground' }],
    inFront: [{ generator: 'snowfall' }],
  }),
  defineTheme({
    id: 'oil',
    label: { zh: '油画厚涂', en: 'Oil impasto' },
    brush: 'oil',
    palette: frostedNightPalette,
    tree: { generator: 'bough-tiers' },
    behind: [{ generator: 'bokeh' }, { generator: 'snow-mound', params: { width: 0.66 } }],
    inFront: [{ generator: 'mist' }, { generator: 'snowfall', params: { flakes: 110 } }],
  }),
];

/** Everything that ships with the engine, registered through the same API third-party plugins use. */
export const builtinPlugin = definePlugin({
  id: 'builtin',
  apiVersion: PLUGIN_API_VERSION,
  brushes: [marker, crayon, pixel, oil],
  generators: [classicTiers, plumpTiers, flaredTiers, boughTiers, snowGround, snowMound, snowfall, bokeh, mist, stars, moon, farTrees, snowman, lamp, deer],
  stickers: builtinStickers,
  themes: builtinThemes,
});

/** A registry with the built-in brushes, generators and themes already in it. */
export function createDefaultRegistry(): PluginRegistry {
  return new PluginRegistry().register(builtinPlugin);
}

export interface DefaultDocumentOptions {
  seed?: number;
  /** Id of a built-in theme. Default `"crayon"`. */
  theme?: string;
}

/** A ready-to-render document: one classic tree on a portrait sheet, in a built-in theme. */
export function createDefaultDocument(options: DefaultDocumentOptions = {}): TreeDocument {
  const id = options.theme ?? 'crayon';
  const theme = builtinThemes.find((t) => t.id === id);
  if (!theme) throw new PluginError(`Unknown theme "${id}".`);
  return createDocument({
    seed: options.seed ?? 1,
    theme,
    tree: theme.tree
      ? { generator: theme.tree.generator, params: { ...theme.tree.params } }
      : { generator: 'classic-tiers' },
  });
}

export { deer, farTrees, lamp, moon, snowman, stars };
export { bokeh, boughTiers, classicTiers, flaredTiers, mist, plumpTiers, crayon, marker, oil, pixel, snowfall, snowGround, snowMound };
