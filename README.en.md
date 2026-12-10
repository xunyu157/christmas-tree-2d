# christmastree-2d

A 2D Christmas tree that looks as if someone painted it by hand. It is drawn stroke by stroke; you can hang ornaments on it, hide messages in them, play with it, and send it to someone as a link.

[中文](README.md) · [Design notes (Chinese)](docs/DESIGN.md) · [Writing plugins (Chinese)](docs/PLUGINS.md) · [Contributing](CONTRIBUTING.md)

The interface is in Chinese.

## What it does

**Make a tree**

- Every seed paints a slightly different tree, and the same seed always paints the same one. One built-in look, oil impasto; the colours of the tree, the lights and the night sky can be changed.
- Hang ornaments: baubles in four colours, star, bow, bell, gift, candy cane, stocking, gingerbread man, snowflake, pine cone, candle. Each can be resized, turned and recoloured.
- Optional scenery: falling snow, bokeh, stars, moon, northern lights, distant trees, snowman, street lamp, deer, cabin.
- Write a greeting on the picture, with who it is for and who it is from.
- Hide a line of text in an ornament for the recipient to find.

**Send it**

- Copy a share link. The whole tree is in the link; there is no server and no account.
- Save a picture or an animated GIF of the tree being drawn; on a desktop browser, a video as well.
- Layouts for upright and sideways phones, tablets and desktops. Inside chat apps' browsers, pictures are saved by pressing and holding.

**Play with it**

- Lights flare, the star throws sparks, boughs shake and shed snow, the sky answers with a shooting star, the ground with a puff of snow.
- The snowman's hat hops, the deer lifts its head and flicks its ears, the cabin window goes dark and lights again.
- Press and hold the star at the top: every light on the tree comes on, from the top down.
- Find every hidden message and the tree celebrates.
- Every touch has its own sound, and the sound can be switched off.

## Running it

Node.js 20.19+ or 22.12+ (developed on 24). Dependencies are installed only into the project's own `node_modules`.

```sh
npm install
npm run dev
```

Then open <http://localhost:5173>. Add `?seed=7` to the address to pick a seed.

| Command | What it does |
|---|---|
| `npm test` | Unit tests |
| `npm run typecheck` | Type check |
| `npm run lint` | Lint; also enforces the layering and the ban on `Math.random` |
| `npm run build` | Static files for deployment, in `apps/studio/dist` |

The build is plain static files and can be served from any static host.

## Layout

```
packages/engine/     the drawing engine; no UI framework
  src/core/          data and algorithms: document, strokes, randomness, plugin API (no browser needed)
  src/render/        rendering, playback and touch effects, on PixiJS
  src/builtin/       built-in trees, scenery, ornaments, brush and theme, through the same API as third-party plugins
apps/studio/         the React page: making a tree, sharing it, opening a card
docs/                design notes and the plugin guide (in Chinese)
```

## Plugins

Trees, scenery, ornaments and brushes are all plugins, and the built-in ones use the same API as anyone else's. A plugin is a pure function: it describes geometry or pigment, never touches the GPU, and can be unit-tested without a browser.

```ts
import { defineSticker, definePlugin, PLUGIN_API_VERSION } from '@christmastree-2d/engine';

const heart = defineSticker({
  id: 'heart',
  label: { zh: '爱心', en: 'Heart' },
  color: '#e58aa0',
  size: 80,
  shape({ at, size, color }) {
    const p = (x: number, y: number) => ({ x: at.x + x * size, y: at.y + y * size });
    const ring = [p(0, 0.4), p(-0.42, -0.05), p(-0.25, -0.38), p(0, -0.18), p(0.25, -0.38), p(0.42, -0.05)];
    return { frame: [], details: [], fills: [{ rings: [ring], color, part: 'charm' }] };
  },
});

registry.register(definePlugin({ id: 'my-pack', apiVersion: PLUGIN_API_VERSION, stickers: [heart] }));
```

The full guide is [docs/PLUGINS.md](docs/PLUGINS.md) (in Chinese). The plugin API may change before 1.0.

## Licence

[MIT](LICENSE)
