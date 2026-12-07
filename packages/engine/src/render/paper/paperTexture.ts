import { BufferImageSource, Texture } from 'pixi.js';
import type { PaperField } from './paperField';

/** Upload a paper field to the GPU as a repeating texture. */
export function createPaperTexture(field: PaperField): Texture {
  const source = new BufferImageSource({
    resource: field.data,
    width: field.size,
    height: field.size,
    format: 'rgba8unorm',
    alphaMode: 'no-premultiply-alpha',
    addressMode: 'repeat',
    scaleMode: 'linear',
  });
  return new Texture({ source });
}
