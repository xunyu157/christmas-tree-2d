/**
 * A card packed into a link. The whole card travels in the part of the address
 * after `#`, which a browser never sends to the server: the words hidden in
 * the ornaments are read only by whoever is given the link.
 */
export const CARD_PREFIX = '#c=';
/** Longer than this and some chat apps cut the link short. */
export const CARD_MAX = 6000;

async function pipe(bytes: Uint8Array, through: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(through);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Any JSON value → a string safe to put in an address. */
export async function pack(value: unknown): Promise<string> {
  const bytes = await pipe(new TextEncoder().encode(JSON.stringify(value)), new CompressionStream('deflate-raw'));
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** The reverse of `pack`. Throws when the text is not something `pack` made. */
export async function unpack(code: string): Promise<unknown> {
  const text = atob(code.replaceAll('-', '+').replaceAll('_', '/'));
  const bytes = Uint8Array.from(text, (ch) => ch.charCodeAt(0));
  const plain = await pipe(bytes, new DecompressionStream('deflate-raw'));
  return JSON.parse(new TextDecoder().decode(plain)) as unknown;
}

/*
 * What goes into a link is written as briefly as it can be before it is
 * packed: anything left as it comes is not said at all, places are whole
 * numbers, and an ornament is a short list instead of a set of named fields.
 * `fatten` turns that back into the plain shape the rest of the page reads,
 * and passes through a card written the older, longer way.
 */

/** A card in the plain shape: seed, look, scene choices, tree choices, ornaments. */
export interface Card {
  s: number;
  t: string;
  c: object;
  k: object;
  h: readonly Hung[];
}

interface Hung {
  id: string;
  sticker: string;
  x: number;
  y: number;
  size: number;
  seed: number;
  color?: string;
  rotation?: number;
  note?: string;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const to3 = (n: number): number => Math.round(n * 1000) / 1000;

/** Only what differs from `usual`; numbers kept to three places. */
function differing(value: object, usual: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value)) {
    const u = (usual as Record<string, unknown>)[key];
    if (same(v, u)) continue;
    out[key] = typeof v === 'number' ? to3(v) : v;
  }
  return out;
}

/** The brief form of a card. `usual` is the scene and the tree as they are when nothing has been changed. */
export function slim(card: Card, usual: { scene: { greet: object }; look: object }): unknown {
  const scene = card.c as { greet?: object };
  const c = differing({ ...scene, greet: undefined }, { ...usual.scene, greet: undefined });
  const greet = differing(scene.greet ?? {}, usual.scene.greet);
  if (Object.keys(greet).length > 0) c.g = greet;
  const k = differing(card.k, usual.look);
  const h = card.h.map((o) => {
    // Sticker, place, size, seed; then colour, turn and words, as far as there are any.
    const row: unknown[] = [o.sticker, Math.round(o.x), Math.round(o.y), Math.round(o.size), o.seed, o.color ?? 0, o.rotation ? to3(o.rotation) : 0, o.note ?? 0];
    while (row.length > 5 && row[row.length - 1] === 0) row.pop();
    return row;
  });
  return {
    v: 3,
    s: card.s,
    t: card.t,
    ...(Object.keys(c).length > 0 ? { c } : {}),
    ...(Object.keys(k).length > 0 ? { k } : {}),
    ...(h.length > 0 ? { h } : {}),
  };
}

/** A card read from a link, in the plain shape, whichever way it was written. Nothing in it is trusted yet. */
export function fatten(value: unknown): Record<string, unknown> {
  const raw = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  if (raw.v !== 3) return raw;
  const c = (typeof raw.c === 'object' && raw.c !== null ? raw.c : {}) as Record<string, unknown>;
  const { g, ...scene } = c;
  const rows = Array.isArray(raw.h) ? raw.h : [];
  return {
    ...raw,
    c: { ...scene, greet: typeof g === 'object' && g !== null ? g : {} },
    k: typeof raw.k === 'object' && raw.k !== null ? raw.k : {},
    h: rows.filter(Array.isArray).map((row: unknown[], i) => ({
      id: `c${i}`,
      sticker: row[0],
      x: row[1],
      y: row[2],
      size: row[3],
      seed: row[4],
      ...(typeof row[5] === 'string' ? { color: row[5] } : {}),
      ...(typeof row[6] === 'number' && row[6] !== 0 ? { rotation: row[6] } : {}),
      ...(typeof row[7] === 'string' ? { note: row[7] } : {}),
    })),
  };
}
