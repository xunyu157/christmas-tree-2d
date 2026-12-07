import { describe, expect, it } from 'vitest';
import { pack, unpack } from './share';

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

  it('refuses what it did not make', async () => {
    await expect(unpack('not-a-card')).rejects.toThrow();
  });
});
