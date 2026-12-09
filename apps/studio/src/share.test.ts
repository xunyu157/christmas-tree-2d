import { describe, expect, it } from 'vitest';
import { DEFAULT_LOOK, DEFAULT_SCENE, readLook, readScene } from './choices';
import { fatten, pack, slim, unpack } from './share';

describe('share link', () => {
  const card = {
    v: 1,
    s: 20261225,
    t: 'oil',
    c: { snow: 'lots', ground: true, bokeh: false, greeting: '圣诞快乐 Lily' },
    h: [{ id: 'a', sticker: 'gift', x: 959.5, y: 580, size: 84, seed: 13, note: '新的一年，愿你每天都开心 🎄' }],
  };

  it('carries a card through an address and back unchanged', async () => {
    const code = await pack(card);
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(await unpack(code)).toEqual(card);
  });

  it('stays short enough to send', async () => {
    const many = { ...card, h: Array.from({ length: 30 }, (_, i) => ({ ...card.h[0], id: `o${i}`, x: i * 31.37 })) };
    expect((await pack(many)).length).toBeLessThan(2500);
  });

  describe('written briefly', () => {
    const usual = { scene: DEFAULT_SCENE, look: DEFAULT_LOOK };
    const scene = {
      ...DEFAULT_SCENE,
      snow: 180,
      moon: true,
      snowman: true,
      ground: true,
      paper: '#131a3a',
      greet: { ...DEFAULT_SCENE.greet, text: '圣诞快乐', x: 0.41234567, font: 'kai' as const, to: '小雪', from: '阿树' },
    };
    const look = { ...DEFAULT_LOOK, leaf: '#9fd8b0', ornaments: 18 };
    const hung = [
      { id: 'a1', sticker: 'gift', x: 959.53, y: 580.21, size: 84, seed: 1300456, note: '新的一年，愿你每天都开心 🎄' },
      { id: 'a2', sticker: 'light', x: 700.4, y: 420.6, size: 26, seed: 77, color: '#ffb3d1' },
      { id: 'a3', sticker: 'cane', x: 820, y: 640, size: 110.4, seed: 5, rotation: 0.5236 },
      { id: 'a4', sticker: 'bell', x: 880, y: 300, size: 76, seed: 9 },
    ];
    const card = { s: 20261225, t: 'oil', c: scene, k: look, h: hung };

    it('comes back as the same card, places to the nearest whole unit', async () => {
      const back = fatten(await unpack(await pack(slim(card, usual))));
      expect(back.s).toBe(card.s);
      expect(back.t).toBe('oil');
      expect(readScene(back.c)).toEqual({ ...scene, greet: { ...scene.greet, x: 0.412 } });
      expect(readLook(back.k)).toEqual(look);
      expect(back.h).toEqual([
        { id: 'c0', sticker: 'gift', x: 960, y: 580, size: 84, seed: 1300456, note: hung[0]!.note },
        { id: 'c1', sticker: 'light', x: 700, y: 421, size: 26, seed: 77, color: '#ffb3d1' },
        { id: 'c2', sticker: 'cane', x: 820, y: 640, size: 110, seed: 5, rotation: 0.524 },
        { id: 'c3', sticker: 'bell', x: 880, y: 300, size: 76, seed: 9 },
      ]);
    });

    it('says nothing about what was left alone', async () => {
      const bare = slim({ s: 7, t: 'oil', c: DEFAULT_SCENE, k: DEFAULT_LOOK, h: [] }, usual);
      expect(bare).toEqual({ v: 3, s: 7, t: 'oil' });
      const back = fatten(await unpack(await pack(bare)));
      expect(readScene(back.c)).toEqual(DEFAULT_SCENE);
      expect(readLook(back.k)).toEqual(DEFAULT_LOOK);
      expect(back.h).toEqual([]);
    });

    it('is a good deal shorter than the plain way, and still opens a link written that way', async () => {
      const plain = { v: 2, ...card };
      const before = (await pack(plain)).length;
      const after = (await pack(slim(card, usual))).length;
      expect(after).toBeLessThan(before * 0.75);
      const old = fatten(await unpack(await pack(plain)));
      expect(readScene(old.c)).toEqual(scene);
      expect(old.h).toEqual(hung);
    });
  });

  it('refuses what it did not make', async () => {
    await expect(unpack('not-a-card')).rejects.toThrow();
  });
});
