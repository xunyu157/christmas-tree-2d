import type { SceneryRef, ThemePreset } from '../plugin/types';
import { hashSeed } from '../random/rng';
import {
  DOCUMENT_VERSION,
  type CanvasSettings,
  type GeneratedLayer,
  type ParamValue,
  type TreeDocument,
} from './types';

/** A 16:9 sheet: the tree in the middle, and room for the night round it. */
export const DEFAULT_CANVAS: CanvasSettings = { width: 1778, height: 1000 };

export interface CreateDocumentOptions {
  seed: number;
  /** The look: brush, colours and scenery. */
  theme: ThemePreset;
  /** The generator that draws the tree itself. */
  tree: { generator: string; params?: Record<string, ParamValue> };
  canvas?: CanvasSettings;
}

/**
 * A new document: the theme's scenery behind, the tree, the theme's scenery in
 * front. Everything the theme supplied is copied in, so the document stands on
 * its own afterwards and can be edited freely.
 */
export function createDocument(options: CreateDocumentOptions): TreeDocument {
  const { seed, theme, tree } = options;
  const scenery = (ref: SceneryRef, key: string): GeneratedLayer => ({
    type: 'generated',
    generator: ref.generator,
    params: { ...ref.params },
    seed: hashSeed(seed, key),
  });

  return {
    version: DOCUMENT_VERSION,
    seed,
    canvas: options.canvas ?? DEFAULT_CANVAS,
    theme: {
      brush: theme.brush,
      brushParams: { ...theme.brushParams },
      palette: { ...theme.palette },
      hand: { ...theme.hand },
    },
    layers: [
      ...(theme.behind ?? []).map((ref, i) => scenery(ref, `behind:${i}`)),
      { type: 'generated', generator: tree.generator, params: { ...tree.params }, seed },
      ...(theme.inFront ?? []).map((ref, i) => scenery(ref, `front:${i}`)),
    ],
  };
}
