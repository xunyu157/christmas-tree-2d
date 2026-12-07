import type { ParamValue } from '../document/types';

/** Text shown in the editor, in both supported languages. */
export interface LocalizedText {
  zh: string;
  en: string;
}

export interface NumberParam {
  type: 'number';
  label: LocalizedText;
  default: number;
  min: number;
  max: number;
  step?: number;
}

export interface BooleanParam {
  type: 'boolean';
  label: LocalizedText;
  default: boolean;
}

export interface SelectParam {
  type: 'select';
  label: LocalizedText;
  default: string;
  options: readonly { value: string; label: LocalizedText }[];
}

export type ParamDef = NumberParam | BooleanParam | SelectParam;

/**
 * What a plugin can be configured with. The editor builds its controls from
 * this declaration, so plugin authors never write UI code.
 */
export type ParamSchema = Record<string, ParamDef>;

type ValueOf<D> = D extends NumberParam ? number : D extends BooleanParam ? boolean : string;

/** The concrete values a plugin receives for its declared schema. */
export type ParamValues<S extends ParamSchema> = { readonly [K in keyof S]: ValueOf<S[K]> };

/**
 * Turn whatever was stored in a document into a complete, in-range set of
 * values. Unknown keys are dropped and bad values fall back to the default, so
 * a plugin can trust what it is given.
 */
export function resolveParams<S extends ParamSchema>(
  schema: S,
  given: Readonly<Record<string, ParamValue>> = {},
): ParamValues<S> {
  const out: Record<string, ParamValue> = {};
  for (const [key, def] of Object.entries(schema)) {
    const value = given[key];
    switch (def.type) {
      case 'number':
        out[key] =
          typeof value === 'number' && Number.isFinite(value)
            ? Math.min(def.max, Math.max(def.min, value))
            : def.default;
        break;
      case 'boolean':
        out[key] = typeof value === 'boolean' ? value : def.default;
        break;
      case 'select':
        out[key] =
          typeof value === 'string' && def.options.some((o) => o.value === value)
            ? value
            : def.default;
        break;
    }
  }
  return out as ParamValues<S>;
}
