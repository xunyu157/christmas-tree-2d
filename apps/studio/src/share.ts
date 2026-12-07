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
