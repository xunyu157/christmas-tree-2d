// Document
export { DOCUMENT_VERSION } from './core/document/types';
export type {
  CanvasSettings,
  ColorRef,
  GeneratedLayer,
  Layer,
  ObjectsLayer,
  Palette,
  ParamValue,
  PlacedObject,
  Stroke,
  StrokePoint,
  StrokeRole,
  StrokesLayer,
  ThemeSettings,
  TreeDocument,
} from './core/document/types';
export { DocumentError, parseDocument, treeDocumentSchema } from './core/document/schema';
export { createDocument } from './core/document/create';
export type { CreateDocumentOptions } from './core/document/create';

// Plugin API
export { resolveParams } from './core/plugin/params';
export type {
  BooleanParam,
  LocalizedText,
  NumberParam,
  ParamDef,
  ParamSchema,
  ParamValues,
  SelectParam,
} from './core/plugin/params';
export { definePlugin, PLUGIN_API_VERSION, PluginError, PluginRegistry } from './core/plugin/registry';
export type { AnyBrush, AnyGenerator, PluginPack } from './core/plugin/registry';
export { defineBrush, defineGenerator, defineSticker, defineTheme } from './core/plugin/types';
export type {
  BrushContext,
  BrushPlugin,
  FillRegion,
  GeneratorContext,
  PathSpec,
  PigmentMaterial,
  PigmentRibbon,
  RibbonPoint,
  SceneryRef,
  StickerContext,
  StickerPlugin,
  Surface,
  SurfaceFinish,
  ThemePreset,
  TreeBlueprint,
  TreeGenerator,
} from './core/plugin/types';

// Building blocks for plugin authors
export {
  adjustColor,
  jitterColor,
  mixColor,
  parseColor,
  toHex,
  toneColor,
} from './core/color/color';
export type { Rgb } from './core/color/color';
export { resolveColor } from './core/color/palette';
export type { Vec2 } from './core/math/vec';
export { createRng, hashSeed } from './core/random/rng';
export type { Rng } from './core/random/rng';
export { hatchRegion } from './core/stroke/hatch';
export type { HatchOptions } from './core/stroke/hatch';
export { DEFAULT_HAND, humanize } from './core/stroke/humanize';
export type { HandOptions } from './core/stroke/humanize';

// Scene
export { buildScene, findHotspots } from './core/scene/buildScene';
export type { Hotspot, Scene } from './core/scene/buildScene';

// Built-ins
export {
  builtinPlugin,
  builtinThemes,
  classicPalette,
  createDefaultDocument,
  createDefaultRegistry,
  frostedNightPalette,
  winterNightPalette,
} from './builtin/index';
export type { DefaultDocumentOptions } from './builtin/index';

// Rendering
export { TreeView } from './render/TreeView';
export type { SetDocumentOptions, TreeViewOptions } from './render/TreeView';
