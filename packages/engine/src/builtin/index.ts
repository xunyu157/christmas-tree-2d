import { createDocument } from '../core/document/create';
import type { Palette, TreeDocument } from '../core/document/types';
import { definePlugin, PLUGIN_API_VERSION, PluginError, PluginRegistry } from '../core/plugin/registry';
import { defineTheme, type ThemePreset } from '../core/plugin/types';
import { oil } from './brushes/oil';
import { boughTiers } from './generators/boughTiers';
import { classicTiers } from './generators/classicTiers';
import { cabin, deer, lamp, snowman } from './generators/figures';
import { flaredTiers } from './generators/flaredTiers';
import { plumpTiers } from './generators/plumpTiers';
import { aurora, bokeh, farTrees, mist, moon, snowfall, snowGround, snowMound, stars } from './generators/scenery';
import { builtinStickers } from './stickers/ornaments';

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
  brushes: [oil],
  generators: [classicTiers, plumpTiers, flaredTiers, boughTiers, snowGround, snowMound, snowfall, bokeh, mist, stars, moon, farTrees, aurora, snowman, lamp, deer, cabin],
  stickers: builtinStickers,
  themes: builtinThemes,
});

/** A registry with the built-in brushes, generators and themes already in it. */
export function createDefaultRegistry(): PluginRegistry {
  return new PluginRegistry().register(builtinPlugin);
}

export interface DefaultDocumentOptions {
  seed?: number;
  /** Id of a built-in theme. Default `"oil"`. */
  theme?: string;
}

/** A ready-to-render document: one classic tree on a portrait sheet, in a built-in theme. */
export function createDefaultDocument(options: DefaultDocumentOptions = {}): TreeDocument {
  const id = options.theme ?? 'oil';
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

export { aurora, cabin, deer, farTrees, lamp, moon, snowman, stars };
export { bokeh, boughTiers, classicTiers, flaredTiers, mist, plumpTiers, oil, snowfall, snowGround, snowMound };
