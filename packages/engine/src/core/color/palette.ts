import type { ColorRef, Palette } from '../document/types';
import { parseColor, type Rgb } from './color';

/**
 * Look a colour up in the palette, or read it as a literal. A reference that
 * cannot be resolved falls back to the ink colour, so a document that names a
 * slot the current theme lacks still renders.
 */
export function resolveColor(ref: ColorRef, palette: Palette): Rgb {
  const slot = Object.prototype.hasOwnProperty.call(palette, ref) ? palette[ref] : undefined;
  try {
    return parseColor(slot ?? ref);
  } catch {
    return parseColor(palette.ink);
  }
}
