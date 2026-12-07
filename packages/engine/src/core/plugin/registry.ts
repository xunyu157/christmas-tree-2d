import type { ParamSchema } from './params';
import type { BrushPlugin, StickerPlugin, ThemePreset, TreeGenerator } from './types';

/** Bumped whenever a change to the plugin interfaces would break existing plugins. */
export const PLUGIN_API_VERSION = 1;

/*
 * The registry stores plugins with their parameter types erased. Method
 * parameters are checked bivariantly, so a `BrushPlugin<Specific>` is accepted
 * wherever `AnyBrush` is expected without a cast.
 */
export type AnyBrush = BrushPlugin<ParamSchema>;
export type AnyGenerator = TreeGenerator<ParamSchema>;

export interface PluginPack {
  id: string;
  apiVersion: number;
  brushes?: readonly AnyBrush[];
  generators?: readonly AnyGenerator[];
  stickers?: readonly StickerPlugin[];
  themes?: readonly ThemePreset[];
}

export const definePlugin = (pack: PluginPack): PluginPack => pack;

export class PluginError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PluginError';
  }
}

/** Holds everything the engine can use. Built-ins register the same way third parties do. */
export class PluginRegistry {
  private readonly brushes = new Map<string, AnyBrush>();
  private readonly generators = new Map<string, AnyGenerator>();
  private readonly stickers = new Map<string, StickerPlugin>();
  private readonly themes = new Map<string, ThemePreset>();

  register(pack: PluginPack): this {
    if (pack.apiVersion !== PLUGIN_API_VERSION) {
      throw new PluginError(
        `Plugin "${pack.id}" targets plugin API ${pack.apiVersion}, but this engine provides ${PLUGIN_API_VERSION}.`,
      );
    }
    for (const brush of pack.brushes ?? []) {
      if (this.brushes.has(brush.id)) {
        throw new PluginError(`Brush "${brush.id}" is already registered.`);
      }
      this.brushes.set(brush.id, brush);
    }
    for (const generator of pack.generators ?? []) {
      if (this.generators.has(generator.id)) {
        throw new PluginError(`Generator "${generator.id}" is already registered.`);
      }
      this.generators.set(generator.id, generator);
    }
    for (const sticker of pack.stickers ?? []) {
      if (this.stickers.has(sticker.id)) {
        throw new PluginError(`Sticker "${sticker.id}" is already registered.`);
      }
      this.stickers.set(sticker.id, sticker);
    }
    for (const theme of pack.themes ?? []) {
      if (this.themes.has(theme.id)) {
        throw new PluginError(`Theme "${theme.id}" is already registered.`);
      }
      this.themes.set(theme.id, theme);
    }
    return this;
  }

  brush(id: string): AnyBrush {
    const brush = this.brushes.get(id);
    if (!brush) throw new PluginError(`Unknown brush "${id}".`);
    return brush;
  }

  generator(id: string): AnyGenerator {
    const generator = this.generators.get(id);
    if (!generator) throw new PluginError(`Unknown generator "${id}".`);
    return generator;
  }

  sticker(id: string): StickerPlugin {
    const sticker = this.stickers.get(id);
    if (!sticker) throw new PluginError(`Unknown sticker "${id}".`);
    return sticker;
  }

  theme(id: string): ThemePreset {
    const theme = this.themes.get(id);
    if (!theme) throw new PluginError(`Unknown theme "${id}".`);
    return theme;
  }

  listBrushes(): AnyBrush[] {
    return [...this.brushes.values()];
  }

  listGenerators(): AnyGenerator[] {
    return [...this.generators.values()];
  }

  listStickers(): StickerPlugin[] {
    return [...this.stickers.values()];
  }

  listThemes(): ThemePreset[] {
    return [...this.themes.values()];
  }
}
