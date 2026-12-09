import { describe, expect, it } from 'vitest';
import { createDefaultDocument, createDefaultRegistry } from './builtin/index';
import { DocumentError, parseDocument } from './core/document/schema';
import type { PlacedObject, Stroke } from './core/document/types';
import { boundsOf, pointInPolygon } from './core/math/polygon';
import { resolveParams, type ParamSchema } from './core/plugin/params';
import { definePlugin, PLUGIN_API_VERSION, PluginError, PluginRegistry } from './core/plugin/registry';
import { createRng } from './core/random/rng';
import { buildScene, findHotspots } from './core/scene/buildScene';
import { DEFAULT_HAND } from './core/stroke/humanize';
import { Effects } from './render/effects/Effects';

const registry = createDefaultRegistry();

describe('document', () => {
  it('accepts the default document, including after a JSON round trip', () => {
    const doc = createDefaultDocument({ seed: 7 });
    expect(parseDocument(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
  });

  it('rejects documents it cannot understand, with a readable reason', () => {
    expect(() => parseDocument(null)).toThrow(DocumentError);
    expect(() => parseDocument({})).toThrow(/version/);
    expect(() => parseDocument({ ...createDefaultDocument(), version: 99 })).toThrow(/newer/);
    expect(() => parseDocument({ ...createDefaultDocument(), layers: 'nope' })).toThrow(/layers/);
  });
});

describe('params', () => {
  const schema = {
    size: { type: 'number', label: { zh: '', en: '' }, default: 5, min: 1, max: 10 },
    on: { type: 'boolean', label: { zh: '', en: '' }, default: true },
  } satisfies ParamSchema;

  it('fills defaults, clamps numbers and ignores junk', () => {
    expect(resolveParams(schema)).toEqual({ size: 5, on: true });
    expect(resolveParams(schema, { size: 99, on: false, extra: 1 })).toEqual({ size: 10, on: false });
    expect(resolveParams(schema, { size: 'big', on: 'yes' })).toEqual({ size: 5, on: true });
  });
});

describe('registry', () => {
  it('rejects plugins built for another API version and duplicate ids', () => {
    expect(() =>
      new PluginRegistry().register(definePlugin({ id: 'old', apiVersion: PLUGIN_API_VERSION + 1 })),
    ).toThrow(PluginError);
    const marker = registry.brush('marker');
    expect(() =>
      createDefaultRegistry().register(
        definePlugin({ id: 'dupe', apiVersion: PLUGIN_API_VERSION, brushes: [marker] }),
      ),
    ).toThrow(/already registered/);
    expect(() => registry.brush('nope')).toThrow(PluginError);
  });
});

describe('classic-tiers generator', () => {
  const generate = (seed: number) => {
    const generator = registry.generator('classic-tiers');
    return generator.generate({
      params: resolveParams(generator.params),
      rng: createRng(seed),
      canvas: { width: 800, height: 1000 },
    });
  };

  it('is reproducible and varies with the seed', () => {
    expect(generate(1)).toEqual(generate(1));
    expect(generate(1)).not.toEqual(generate(2));
  });

  it('describes a tree in three parts, all inside the sheet', () => {
    const tree = generate(3);
    expect(tree.frame.length).toBeGreaterThan(0);
    expect(tree.details.length).toBeGreaterThan(0);
    expect(tree.fills.length).toBeGreaterThan(0);
    for (const spec of [...tree.frame, ...tree.details]) {
      for (const p of spec.points) {
        expect(p.x).toBeGreaterThan(0);
        expect(p.x).toBeLessThan(800);
        expect(p.y).toBeGreaterThan(0);
        expect(p.y).toBeLessThan(1000);
      }
    }
  });

  it('says what every line and area is part of', () => {
    const tree = generate(3);
    for (const item of [...tree.frame, ...tree.details, ...tree.fills]) {
      expect(item.part).toMatch(/^(foliage|trunk|star|ornament|garland)$/);
    }
    expect(tree.details.some((d) => d.part === 'garland')).toBe(true);
  });

  it('makes each tier its own area, and the tiers tile the tree without overlapping', () => {
    const tree = generate(3);
    const tiers = tree.fills.filter((f) => f.part === 'foliage');
    expect(tiers).toHaveLength(7);

    // A point strictly inside one tier is inside no other.
    for (const tier of tiers) {
      const ring = tier.rings[0]!;
      const box = boundsOf(ring);
      const inside = { x: (box.minX + box.maxX) / 2, y: box.minY + (box.maxY - box.minY) * 0.55 };
      expect(pointInPolygon(inside, ring)).toBe(true);
      const owners = tiers.filter((other) => pointInPolygon(inside, other.rings[0]!));
      expect(owners).toHaveLength(1);
    }
  });

  it('lists areas back to front: trunk, tiers from the ground up, then what sits on the tree', () => {
    const tree = generate(3);
    const parts = tree.fills.map((f) => f.part);
    expect(parts[0]).toBe('trunk');
    expect(parts.lastIndexOf('foliage')).toBeLessThan(parts.indexOf('star'));
    const tierTops = tree.fills
      .filter((f) => f.part === 'foliage')
      .map((f) => boundsOf(f.rings[0]!).minY);
    expect(tierTops).toEqual([...tierTops].sort((a, b) => b - a));
  });
});

describe('plump-tiers generator', () => {
  const generator = registry.generator('plump-tiers');
  const generate = (seed: number) =>
    generator.generate({
      params: resolveParams(generator.params),
      rng: createRng(seed),
      canvas: { width: 800, height: 1000 },
    });

  it('is reproducible, varies with the seed and stays on the sheet', () => {
    expect(generate(1)).toEqual(generate(1));
    expect(generate(1)).not.toEqual(generate(2));
    for (const spec of [...generate(3).frame, ...generate(3).details]) {
      for (const p of spec.points) {
        expect(p.x).toBeGreaterThan(0);
        expect(p.x).toBeLessThan(800);
        expect(p.y).toBeGreaterThan(0);
        expect(p.y).toBeLessThan(1000);
      }
    }
  });

  it('makes skirts that are widest above the hem and wider the lower they hang', () => {
    const skirts = generate(3)
      .fills.filter((f) => f.part === 'foliage')
      .map((f) => f.rings[0]!)
      .reverse(); // top first
    expect(skirts).toHaveLength(5);
    const widths = skirts.map((ring) => boundsOf(ring).maxX - boundsOf(ring).minX);
    expect(widths).toEqual([...widths].sort((a, b) => a - b));
    for (const ring of skirts.slice(1)) {
      const box = boundsOf(ring);
      const widest = ring.reduce((best, p) => (p.x > best.x ? p : best));
      expect(widest.y).toBeLessThan(box.minY + (box.maxY - box.minY) * 0.75);
    }
  });
});

describe('flared-tiers generator', () => {
  const generator = registry.generator('flared-tiers');
  const generate = (seed: number, wobble = 0.5) =>
    generator.generate({
      params: resolveParams(generator.params, { wobble }),
      rng: createRng(seed),
      canvas: { width: 800, height: 1000 },
    });

  it('is reproducible, varies with the seed and stays on the sheet', () => {
    expect(generate(1)).toEqual(generate(1));
    expect(generate(1)).not.toEqual(generate(2));
    for (const spec of [...generate(3).frame, ...generate(3).details]) {
      for (const p of spec.points) {
        expect(p.x).toBeGreaterThan(0);
        expect(p.x).toBeLessThan(800);
        expect(p.y).toBeGreaterThan(0);
        expect(p.y).toBeLessThan(1000);
      }
    }
  });

  it('follows the drawn outline: five tiers that tile, each wider than the last, tips flicked up', () => {
    const tiers = generate(3, 0)
      .fills.filter((f) => f.part === 'foliage')
      .map((f) => f.rings[0]!)
      .reverse(); // top first
    expect(tiers).toHaveLength(5);
    const boxes = tiers.map((ring) => boundsOf(ring));
    const widths = boxes.map((b) => b.maxX - b.minX);
    expect(widths).toEqual([...widths].sort((a, b) => a - b));
    // With no wobble the drawing is symmetrical about the middle of the sheet,
    // and scaled 0.8. The lowest tips are 776 drawing units apart and the hooks
    // below them bulge a few units further out on each side.
    expect(widths[4]).toBeGreaterThan(776 * 0.8 - 6);
    expect(widths[4]).toBeLessThan(796 * 0.8);
    expect((boxes[4]!.minX + boxes[4]!.maxX) / 2).toBeCloseTo(400, 3);
    for (const [i, ring] of tiers.entries()) {
      const box = boxes[i]!;
      const inside = { x: 400, y: box.minY + (box.maxY - box.minY) * 0.6 };
      expect(tiers.filter((other) => pointInPolygon(inside, other))).toEqual([ring]);
      // The outermost point is the tip, which sits above the lowest point of the hem.
      const tip = ring.reduce((best, p) => (p.x < best.x ? p : best));
      expect(tip.y).toBeLessThan(box.maxY - 2);
    }
  });
});

describe('bough-tiers generator', () => {
  const generator = registry.generator('bough-tiers');
  const generate = (seed: number, wobble = 0.5) =>
    generator.generate({
      params: resolveParams(generator.params, { wobble }),
      rng: createRng(seed),
      canvas: { width: 800, height: 1000 },
    });

  it('is reproducible, varies with the seed and stays on the sheet', () => {
    expect(generate(1)).toEqual(generate(1));
    expect(generate(1)).not.toEqual(generate(2));
    for (const spec of [...generate(3).frame, ...generate(3).details]) {
      for (const p of spec.points) {
        expect(p.x).toBeGreaterThan(0);
        expect(p.x).toBeLessThan(800);
        expect(p.y).toBeGreaterThan(0);
        expect(p.y).toBeLessThan(1000);
      }
    }
  });

  it('hangs every hem in a deep arc with both ends turned up', () => {
    const hems = generate(3, 0).frame.filter((f) => f.part === 'foliage').map((f) => f.points);
    expect(hems).toHaveLength(5);
    const widths = hems.map((hem) => hem[hem.length - 1]!.x - hem[0]!.x);
    expect(widths).toEqual([...widths].sort((a, b) => a - b));
    for (const [i, hem] of hems.entries()) {
      const ends = Math.max(hem[0]!.y, hem[hem.length - 1]!.y);
      const lowest = Math.max(...hem.map((p) => p.y));
      // The middle hangs below both ends by at least a tenth of the width.
      expect(lowest - ends).toBeGreaterThan(widths[i]! * 0.1);
    }
  });
});

describe('themes', () => {
  it('ships the four built-in looks', () => {
    expect(registry.listThemes().map((t) => t.id)).toEqual(['crayon', 'marker', 'pixel', 'oil']);
    expect(() => registry.theme('nope')).toThrow(PluginError);
    expect(() => createDefaultDocument({ theme: 'nope' })).toThrow(/nope/);
  });

  it('puts the scenery a theme brings behind and in front of the tree', () => {
    const doc = createDefaultDocument({ seed: 4, theme: 'pixel' });
    expect(doc.layers.map((l) => (l.type === 'generated' ? l.generator : l.type))).toEqual([
      'snow-ground',
      'classic-tiers',
      'snowfall',
    ]);
    expect(parseDocument(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
  });

  it('copies the theme into the document, so editing one leaves the other alone', () => {
    const doc = createDefaultDocument({ theme: 'oil' });
    doc.theme.palette.leaf = '#000000';
    expect(registry.theme('oil').palette.leaf).not.toBe('#000000');
  });
});

describe('buildScene', () => {
  it.each(['marker', 'crayon', 'pixel', 'oil'])('builds a drawable scene in the %s theme', (theme) => {
    const scene = buildScene(createDefaultDocument({ seed: 5, theme }), registry);
    expect(scene.ribbons.length).toBeGreaterThan(20);
    expect(scene.duration).toBeGreaterThan(1000);
    expect(scene.duration).toBeLessThan(45_000);
    expect(scene.ribbons.some((r) => r.ribbon.layer === 'line')).toBe(true);
    expect(scene.ribbons.some((r) => r.ribbon.layer === 'paint')).toBe(true);
    for (let i = 1; i < scene.ribbons.length; i++) {
      expect(scene.ribbons[i]!.start).toBeGreaterThanOrEqual(scene.ribbons[i - 1]!.start);
    }
    for (const { ribbon } of scene.ribbons) {
      expect(ribbon.points.length).toBeGreaterThanOrEqual(2);
      for (const p of ribbon.points) {
        expect(Number.isFinite(p.x + p.y + p.halfWidth + p.flow + p.t)).toBe(true);
        expect(p.flow).toBeGreaterThanOrEqual(0);
        expect(p.flow).toBeLessThanOrEqual(1);
      }
    }
  });

  it('draws outlines before it colours them in', () => {
    const scene = buildScene(createDefaultDocument({ seed: 5 }), registry);
    const firstPaint = scene.ribbons.findIndex((r) => r.ribbon.layer === 'paint');
    expect(scene.ribbons.slice(0, firstPaint).every((r) => r.ribbon.layer === 'line')).toBe(true);
    expect(scene.ribbons.slice(firstPaint).every((r) => r.ribbon.layer === 'paint')).toBe(true);
  });

  it('gives the same scene for the same document, and a different one for another seed', () => {
    for (const theme of ['crayon', 'pixel', 'oil']) {
      const doc = createDefaultDocument({ seed: 8, theme });
      expect(buildScene(doc, registry)).toEqual(buildScene(doc, registry));
      expect(buildScene(doc, registry).ribbons).not.toEqual(
        buildScene(createDefaultDocument({ seed: 9, theme }), registry).ribbons,
      );
    }
  });

  it('fails clearly when the document names a brush that is not installed', () => {
    const doc = createDefaultDocument();
    doc.theme.brush = 'airbrush';
    expect(() => buildScene(doc, registry)).toThrow(/airbrush/);
  });
});

describe('pixel brush', () => {
  const scene = buildScene(createDefaultDocument({ seed: 5, theme: 'pixel' }), registry);

  it('puts every square exactly on the grid', () => {
    const size = scene.surface.pixel!;
    expect(size).toBe(5);
    const onGrid = (v: number): boolean => Math.abs(((v / size) % 1) - 0.5) < 1e-6;
    const squares = scene.ribbons.filter((r) => r.ribbon.layer !== 'glow');
    expect(squares.length).toBeGreaterThan(500);
    for (const { ribbon } of squares) {
      for (const p of ribbon.points) {
        expect(onGrid(p.x)).toBe(true);
        expect(onGrid(p.y)).toBe(true);
        expect(p.halfWidth).toBe(size / 2);
      }
      expect(ribbon.material.softness).toBe(0);
    }
  });

  it('holds still instead of boiling, and lights its garland', () => {
    expect(scene.surface.boil).toBe(0);
    expect(scene.ribbons.some((r) => r.ribbon.layer === 'glow')).toBe(true);
  });
});

describe('oil brush', () => {
  const oil = registry.brush('oil');
  const context = {
    params: resolveParams(oil.params),
    palette: createDefaultDocument({ theme: 'oil' }).theme.palette,
    rng: createRng(1),
    hand: DEFAULT_HAND,
  };
  const line = (part?: string): Stroke => ({
    role: 'line',
    color: 'star',
    size: 3,
    seed: 1,
    ...(part ? { part } : {}),
    points: Array.from({ length: 80 }, (_, i) => [100 + i * 4, 300, 0.8, i * 10] as const),
  });

  it('leaves out the outlines of painted shapes but keeps free-standing lines', () => {
    expect(oil.layout(line('foliage'), context)).toEqual([]);
    expect(oil.layout(line('star'), context)).toEqual([]);
    expect(oil.layout(line(), context)).toHaveLength(1);
  });

  it('paints the garland as a bright line with light around it', () => {
    const layers = oil.layout(line('garland'), context).map((r) => r.layer);
    expect(layers).toContain('line');
    expect(layers).toContain('glow');
  });

  it('blocks in the paint before any line work goes on top', () => {
    expect(oil.sequence).toBe('paint-first');
    const scene = buildScene(createDefaultDocument({ seed: 5, theme: 'oil' }), registry);
    // Light (the bokeh behind the tree) aside, the first thing down is paint.
    expect(scene.ribbons.find((r) => r.ribbon.layer !== 'glow')!.ribbon.layer).toBe('paint');
    expect(scene.duration).toBeLessThan(45_000);
    expect(scene.surface.relief).toBeGreaterThan(0);
  });
});

describe('scenery', () => {
  it('can be taken away without repainting the tree', () => {
    const doc = createDefaultDocument({ seed: 7, theme: 'oil' });
    const tree = doc.layers.find((l) => l.type === 'generated' && l.generator === 'bough-tiers')!;
    const alone = buildScene({ ...doc, layers: [tree] }, registry).ribbons.map((r) => JSON.stringify(r.ribbon));
    const whole = new Set(buildScene(doc, registry).ribbons.map((r) => JSON.stringify(r.ribbon)));
    expect(alone.length).toBeGreaterThan(100);
    expect(alone.every((r) => whole.has(r))).toBe(true);
  });
});

describe('wide sheet', () => {
  it('is 16:9 by default, with the same tree standing in the middle of it', () => {
    const wide = createDefaultDocument({ seed: 7, theme: 'oil' });
    expect(wide.canvas.width / wide.canvas.height).toBeCloseTo(16 / 9, 2);
    const upright = { ...wide, canvas: { width: 800, height: 1000 } };
    const shift = (wide.canvas.width - 800) / 2;
    const spots = (doc: typeof wide) => buildScene(doc, registry).hotspots;
    const a = spots(upright);
    const b = spots(wide);
    expect(b.length).toBe(a.length);
    b.forEach((spot, i) => {
      expect(spot.center.x).toBeCloseTo(a[i]!.center.x + shift, 6);
      expect(spot.center.y).toBeCloseTo(a[i]!.center.y, 6);
      expect(spot.radius).toBeCloseTo(a[i]!.radius, 6);
    });
  });
});

describe('more scenery', () => {
  const canvas = { width: 1778, height: 1000 };
  it('scatters stars, hangs a moon and stands small trees clear of the middle, all on the sheet', () => {
    for (const id of ['stars', 'moon', 'far-trees']) {
      const generator = registry.generator(id);
      const make = (seed: number) =>
        generator.generate({ params: resolveParams(generator.params, {}), rng: createRng(seed), canvas });
      const blueprint = make(3);
      expect(make(3)).toEqual(blueprint);
      expect(blueprint.fills.length).toBeGreaterThan(0);
      for (const fill of blueprint.fills) {
        const box = boundsOf(fill.rings[0]!);
        expect(box.minX).toBeGreaterThan(-1);
        expect(box.maxX).toBeLessThan(canvas.width + 1);
        expect(box.maxY).toBeLessThan(canvas.height);
        if (id !== 'stars') expect(box.maxX < 889 - 200 || box.minX > 889 + 200).toBe(true);
      }
    }
  });

  it('paints in every built-in look', () => {
    for (const theme of registry.listThemes()) {
      const doc = createDefaultDocument({ seed: 7, theme: theme.id });
      const extra = ['stars', 'moon', 'far-trees'].map((generator, i) => ({
        type: 'generated' as const,
        generator,
        params: {},
        seed: 100 + i,
      }));
      const scene = buildScene({ ...doc, layers: [...extra, ...doc.layers] }, registry);
      expect(scene.ribbons.length).toBeGreaterThan(buildScene(doc, registry).ribbons.length);
    }
  });
});

describe('figures in the snow', () => {
  const canvas = { width: 1778, height: 1000 };
  const make = (id: string, side: number, seed = 5, sheet = canvas) => {
    const generator = registry.generator(id);
    return generator.generate({ params: resolveParams(generator.params, { side }), rng: createRng(seed), canvas: sheet });
  };

  it('stand on the sheet, on the side asked for, clear of the tree, the same every time', () => {
    for (const id of ['snowman', 'lamp', 'deer']) {
      for (const side of [-1, 1]) {
        const blueprint = make(id, side);
        expect(make(id, side)).toEqual(blueprint);
        expect(blueprint.fills.length).toBeGreaterThan(3);
        for (const fill of blueprint.fills) {
          const box = boundsOf(fill.rings[0]!);
          expect(box.minX).toBeGreaterThan(0);
          expect(box.maxX).toBeLessThan(canvas.width);
          expect(box.minY).toBeGreaterThan(0);
          expect(box.maxY).toBeLessThan(canvas.height);
          expect(side < 0 ? box.maxX < 889 - 200 : box.minX > 889 + 200).toBe(true);
        }
      }
    }
  });

  it('stand smaller, in the corners, on an upright sheet with no room beside the tree', () => {
    const sheet = { width: 800, height: 1000 };
    for (const id of ['snowman', 'lamp', 'deer']) {
      for (const side of [-1, 1]) {
        const wide = boundsOf(make(id, side).fills.flatMap((fill) => fill.rings[0]!));
        const fills = make(id, side, 5, sheet).fills;
        const box = boundsOf(fills.flatMap((fill) => fill.rings[0]!));
        expect(fills.length).toBeGreaterThan(3);
        expect(box.minX).toBeGreaterThan(0);
        expect(box.maxX).toBeLessThan(sheet.width);
        expect(box.maxY).toBeLessThan(sheet.height);
        expect(box.maxY - box.minY).toBeLessThan((wide.maxY - wide.minY) * 0.75);
        // Out of the middle, where the trunk is.
        expect(side < 0 ? box.maxX < 400 - 60 : box.minX > 400 + 60).toBe(true);
      }
    }
  });

  it('can be touched, and painting them leaves the tree as it was', () => {
    const doc = createDefaultDocument({ seed: 7, theme: 'oil' });
    const extra = ['snowman', 'lamp', 'deer'].map((generator, i) => ({
      type: 'generated' as const,
      generator,
      params: { side: i === 0 ? 1 : -1 },
      seed: 200 + i,
    }));
    const dressed = { ...doc, layers: [...extra, ...doc.layers] };
    const added = findHotspots(dressed, registry).length - findHotspots(doc, registry).length;
    // Three snowballs, the lamp's light, the deer.
    expect(added).toBe(5);
    for (const theme of registry.listThemes()) {
      const plain = createDefaultDocument({ seed: 7, theme: theme.id });
      const scene = buildScene({ ...plain, layers: [...extra, ...plain.layers] }, registry);
      expect(scene.ribbons.length).toBeGreaterThan(buildScene(plain, registry).ribbons.length);
    }
  });
});

describe('hung ornaments', () => {
  const hang = (theme: string, items: PlacedObject[]) => {
    const doc = createDefaultDocument({ seed: 7, theme });
    return { ...doc, layers: [...doc.layers, { type: 'objects' as const, items }] };
  };
  const bow: PlacedObject = { id: 'a', sticker: 'bow', x: 400, y: 400, size: 86, seed: 1 };
  const lamp: PlacedObject = { id: 'b', sticker: 'light', x: 300, y: 500, size: 26, color: '#ffb3d1', seed: 2 };

  it('are part of the document and survive a JSON round trip', () => {
    const doc = hang('oil', [bow, lamp]);
    expect(parseDocument(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
  });

  it('are painted last, in every built-in look, and can be found by touch', () => {
    for (const theme of registry.listThemes()) {
      const bare = buildScene(hang(theme.id, []), registry);
      const scene = buildScene(hang(theme.id, [bow, lamp]), registry);
      expect(scene.ribbons.length).toBeGreaterThan(bare.ribbons.length);
      expect(scene.objectStarts['a']).toBeGreaterThanOrEqual(bare.duration - 1);
      expect(scene.objectStarts['b']).toBeGreaterThan(scene.objectStarts['a']!);
      const spots = scene.hotspots.filter((h) => h.object !== undefined);
      expect(spots.map((h) => [h.object, h.kind])).toEqual([
        ['a', 'thing'],
        ['b', 'light'],
      ]);
      // In front of everything that was there before.
      expect(scene.hotspots.slice(-2)).toEqual(spots);
    }
  });

  it('leave the tree and each other exactly as they were', () => {
    const bare = buildScene(hang('oil', []), registry);
    const one = buildScene(hang('oil', [bow]), registry);
    const two = buildScene(hang('oil', [lamp, bow]), registry);
    const strip = (scene: typeof bare) => scene.ribbons.map((r) => r.ribbon);
    expect(strip(one).slice(0, bare.ribbons.length)).toEqual(strip(bare));
    // The bow is painted the same whether or not a lamp went on before it.
    const bowOf = (scene: typeof bare, from: number) =>
      strip(scene)
        .filter((_, i) => scene.ribbons[i]!.start >= from)
        .map((r) => JSON.stringify([r.material.color, r.points.map((p) => [p.x, p.y, p.halfWidth])]));
    expect(bowOf(two, two.objectStarts['a']!)).toEqual(bowOf(one, one.objectStarts['a']!));
  });

  it('give tiers, lights and the star of the tree itself a place to be touched', () => {
    const kinds = buildScene(createDefaultDocument({ seed: 7, theme: 'oil' }), registry).hotspots.map((h) => h.kind);
    expect(kinds.filter((k) => k === 'foliage').length).toBe(5);
    expect(kinds).toContain('star');
    expect(kinds).toContain('light');
  });

  it('carry hidden words in the document without changing a stroke of the picture', () => {
    const plain = hang('oil', [bow]);
    const noted = hang('oil', [{ ...bow, note: '新年快乐' }]);
    expect(parseDocument(JSON.parse(JSON.stringify(noted)))).toEqual(noted);
    expect(buildScene(noted, registry).ribbons).toEqual(buildScene(plain, registry).ribbons);
    expect(() => parseDocument(hang('oil', [{ ...bow, note: 'x'.repeat(201) }]))).toThrow(DocumentError);
  });

  it('can be turned about their own centre, and found where they were put', () => {
    const upright = buildScene(hang('oil', [bow]), registry);
    const turned = buildScene(hang('oil', [{ ...bow, rotation: Math.PI / 2 }]), registry);
    const spot = (scene: typeof upright) => scene.hotspots.find((h) => h.object === 'a')!;
    expect(Math.hypot(spot(turned).center.x - bow.x, spot(turned).center.y - bow.y)).toBeLessThan(20);
    expect(turned.ribbons.map((r) => r.ribbon.points[0])).not.toEqual(upright.ribbons.map((r) => r.ribbon.points[0]));
    // A bow is wider than it is tall; on its side it is taller than it is wide.
    const extent = (scene: typeof upright) => {
      const own = scene.ribbons.filter((r) => r.start >= scene.objectStarts['a']! && r.ribbon.layer === 'paint');
      const points = own.flatMap((r) => r.ribbon.points);
      const box = boundsOf(points);
      return { wide: box.maxX - box.minX, tall: box.maxY - box.minY };
    };
    expect(extent(upright).wide).toBeGreaterThan(extent(upright).tall);
    expect(extent(turned).tall).toBeGreaterThan(extent(turned).wide);
  });

  it('put out the light behind them instead of letting it shine through', () => {
    const scene = buildScene(hang('oil', [bow]), registry);
    const own = scene.ribbons.filter((r) => r.start >= scene.objectStarts['a']!);
    expect(own.some((r) => r.ribbon.layer === 'glow' && r.ribbon.material.color.every((c) => c === 0))).toBe(true);
  });

  it('tell where the tree can be touched without painting it', () => {
    const doc = createDefaultDocument({ seed: 7, theme: 'oil' });
    const quick = findHotspots(doc, registry);
    expect(quick).toEqual(buildScene(doc, registry).hotspots);
  });

  it('paints every ornament in the tray in every look, as something that can be touched', () => {
    const kinds = ['light', 'star', 'bow', 'bell', 'gift', 'cane', 'stocking', 'gingerbread'];
    for (const theme of ['oil', 'crayon', 'marker', 'pixel']) {
      const bare = buildScene(hang(theme, []), registry);
      kinds.forEach((sticker, i) => {
        const size = registry.sticker(sticker).size;
        const scene = buildScene(hang(theme, [{ id: 'x', sticker, x: 500 + i * 40, y: 500, size, seed: 3 }]), registry);
        expect(scene.ribbons.length, `${sticker} in ${theme}`).toBeGreaterThan(bare.ribbons.length);
        const spot = scene.hotspots.find((h) => h.object === 'x');
        expect(spot, `${sticker} in ${theme}`).toBeDefined();
        expect(spot!.radius).toBeLessThan(size);
      });
    }
  });

  it('fails clearly for an ornament that is not installed', () => {
    expect(() => buildScene(hang('oil', [{ ...bow, sticker: 'nope' }]), registry)).toThrow(PluginError);
  });
});

describe('effects', () => {
  it('start on a touch, give light to draw, and burn out', () => {
    const fx = new Effects();
    expect(fx.active).toBe(false);
    fx.star({ x: 100, y: 100 }, 40, [1, 0.9, 0.6]);
    expect(fx.active).toBe(true);
    fx.step(16);
    expect(fx.ribbons().length).toBeGreaterThan(40);
    expect(fx.ribbons().every((r) => r.layer === 'glow')).toBe(true);
    for (let t = 0; t < 3000; t += 16) fx.step(16);
    expect(fx.active).toBe(false);
    expect(fx.ribbons()).toEqual([]);
  });

  it('answer a touch on the empty sky with a shooting star, and on the snow with a puff', () => {
    const fx = new Effects();
    fx.shootingStar({ x: 300, y: 200 }, 1000);
    fx.step(16);
    // Its tail does not reach back behind the place that was touched.
    const first = fx.ribbons().flatMap((r) => r.points.map((p) => Math.abs(p.x - 300) - p.halfWidth));
    expect(Math.max(...first)).toBeLessThan(40);
    for (let t = 0; t < 400; t += 16) fx.step(16);
    const later = fx.ribbons().flatMap((r) => r.points);
    // It has travelled, downwards, and shed dust on the way.
    expect(Math.max(...later.map((p) => Math.abs(p.x - 300)))).toBeGreaterThan(250);
    expect(Math.max(...later.map((p) => p.y))).toBeGreaterThan(260);
    expect(fx.ribbons().length).toBeGreaterThan(8);
    for (let t = 0; t < 3000; t += 16) fx.step(16);
    expect(fx.active).toBe(false);

    fx.puff({ x: 500, y: 950 });
    for (let t = 0; t < 200; t += 16) fx.step(16);
    const up = fx.ribbons().flatMap((r) => r.points.map((p) => p.y));
    expect(Math.min(...up)).toBeLessThan(940);
    for (let t = 0; t < 3000; t += 16) fx.step(16);
    expect(fx.active).toBe(false);
  });

  it('shake a touched bough and let it settle', () => {
    const fx = new Effects();
    const ring = [
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 80 },
      { x: 0, y: 80 },
    ];
    fx.foliage({ x: 100, y: 40 }, ring, { x: 60, y: 40 });
    let most = 0;
    for (let t = 0; t < 600; t += 16) {
      fx.step(16);
      most = Math.max(most, Math.abs(fx.poke()[3]));
    }
    expect(most).toBeGreaterThan(3);
    for (let t = 0; t < 3000; t += 16) fx.step(16);
    expect(fx.poke()).toEqual([0, 0, 0, 0]);
    fx.light({ x: 1, y: 1 }, 10, [1, 1, 1]);
    fx.clear();
    expect(fx.active).toBe(false);
  });
});
