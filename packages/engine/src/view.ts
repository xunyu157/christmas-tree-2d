/*
 * The part of the engine that draws to the screen, and with it the whole of
 * the renderer it is built on. It has an entry of its own so that a page can
 * fetch it separately: everything else (documents, scenes, plugins) is small
 * and can be on screen and working while this is still on its way.
 */
export { TreeView } from './render/TreeView';
export type { SetDocumentOptions, TreeViewOptions } from './render/TreeView';
