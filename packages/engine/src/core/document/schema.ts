import { z } from 'zod';
import { DOCUMENT_VERSION, type TreeDocument } from './types';

const paramValue = z.union([z.number(), z.boolean(), z.string()]);
const finite = z.number().refine(Number.isFinite, 'must be a finite number');

const strokeSchema = z.object({
  role: z.enum(['line', 'fill']),
  color: z.string().min(1),
  size: finite.positive(),
  seed: z.number().int(),
  part: z.string().min(1).optional(),
  points: z.array(z.tuple([finite, finite, z.number().min(0).max(1), finite.nonnegative()])).min(2),
});

const layerSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('generated'),
    generator: z.string().min(1),
    params: z.record(z.string(), paramValue),
    seed: z.number().int(),
  }),
  z.object({
    type: z.literal('strokes'),
    items: z.array(strokeSchema),
  }),
  z.object({
    type: z.literal('objects'),
    items: z.array(
      z.object({
        id: z.string().min(1),
        sticker: z.string().min(1),
        x: finite,
        y: finite,
        size: finite.positive(),
        color: z.string().min(1).optional(),
        seed: z.number().int(),
        rotation: finite.optional(),
        note: z.string().max(200).optional(),
      }),
    ),
  }),
]);

const paletteSchema = z
  .object({ paper: z.string().min(1), ink: z.string().min(1) })
  .catchall(z.string().min(1));

export const treeDocumentSchema = z.object({
  version: z.literal(DOCUMENT_VERSION),
  seed: z.number().int(),
  canvas: z.object({
    width: finite.positive().max(8192),
    height: finite.positive().max(8192),
  }),
  theme: z.object({
    brush: z.string().min(1),
    brushParams: z.record(z.string(), paramValue),
    palette: paletteSchema,
    hand: z.record(z.string(), finite),
  }),
  layers: z.array(layerSchema),
});

/**
 * Upgrades a document written by an older version of the engine to the current
 * format. Each entry turns version N into version N + 1. There is nothing to
 * migrate yet; the hook exists from day one so old files never become unreadable.
 */
const migrations: Record<number, (raw: Record<string, unknown>) => Record<string, unknown>> = {};

export class DocumentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DocumentError';
  }
}

/** Validate (and if necessary upgrade) untrusted JSON into a document. Throws `DocumentError`. */
export function parseDocument(input: unknown): TreeDocument {
  if (typeof input !== 'object' || input === null) {
    throw new DocumentError('Document must be an object.');
  }
  let raw = input as Record<string, unknown>;
  const version = raw.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new DocumentError('Document has no valid "version".');
  }
  if (version > DOCUMENT_VERSION) {
    throw new DocumentError(
      `Document version ${version} is newer than this engine understands (${DOCUMENT_VERSION}).`,
    );
  }
  for (let v = version; v < DOCUMENT_VERSION; v++) {
    const migrate = migrations[v];
    if (!migrate) throw new DocumentError(`No migration from document version ${v}.`);
    raw = migrate(raw);
  }

  const result = treeDocumentSchema.safeParse(raw);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue && issue.path.length > 0 ? ` at ${issue.path.join('.')}` : '';
    throw new DocumentError(`Invalid document${where}: ${issue?.message ?? 'unknown problem'}`);
  }
  return result.data as TreeDocument;
}
