# 写插件

引擎里所有内置的东西（树、雪、雪人、装饰、油画画风）都是通过同一套插件接口注册进去的，第三方插件和它们地位相同。这份文档讲怎么写四种插件：**生成器**、**装饰**、**画风**、**主题**。

> 插件接口在 1.0 之前可能变化。当前版本号是 `PLUGIN_API_VERSION`，注册时会核对。

## 先知道三件事

1. **插件只描述，不绘制。** 生成器和装饰给出干净的几何（线和要涂色的区域）；画风把它们翻译成"颜料带"；渲染器负责把颜料带变成画面。插件不接触 GPU，也不能引用 PixiJS（lint 会拦）。所以插件都是纯函数，可以直接写单元测试。
2. **不能用 `Math.random`。** 每张画必须能由种子重现。随机数用上下文里给的 `ctx.rng`（`range`、`normal`、`int`、`chance`、`next`）。lint 会拦 `Math.random`。
3. **单位是"文档单位"。** 画幅高 1000，横版宽 1778，手机竖版宽 800。按 `ctx.canvas` 给的宽高算位置，不要写死。

## 注册

```ts
import { createDefaultRegistry, definePlugin, PLUGIN_API_VERSION } from '@christmastree-2d/engine';

const registry = createDefaultRegistry(); // 已带内置插件
registry.register(
  definePlugin({
    id: 'my-pack',
    apiVersion: PLUGIN_API_VERSION,
    generators: [myScenery],
    stickers: [mySticker],
    brushes: [myBrush],
    themes: [myTheme],
  }),
);
```

重复的 id、不匹配的接口版本、引用了不存在的画风或生成器，都会抛出 `PluginError`，信息里写明是哪一个。

## 生成器：树和场景

生成器返回一份"蓝图"：`frame`（轮廓线）、`details`（内部线条）、`fills`（要涂色的区域，**从后往前**排，后面的盖住前面的）。

```ts
import { defineGenerator, type ParamSchema } from '@christmastree-2d/engine';

export const pond = defineGenerator({
  id: 'pond',
  label: { zh: '结冰的池塘', en: 'Frozen pond' },
  params: {
    width: { type: 'number', label: { zh: '宽度', en: 'Width' }, default: 0.2, min: 0.1, max: 0.4, step: 0.01 },
  } satisfies ParamSchema,

  generate({ params, rng, canvas }) {
    const cx = canvas.width * rng.range(0.15, 0.3);
    const cy = canvas.height * 0.93;
    const rx = canvas.width * params.width * 0.5;
    const ring = Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2;
      return { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * rx * 0.18 };
    });
    return {
      frame: [],
      details: [],
      fills: [{ rings: [ring], color: 'accent3', part: 'ground' }],
    };
  },
});
```

- **颜色**可以写调色板里的名字（`paper`、`ink`、`leaf`、`trunk`、`star`、`accent1`–`accent4`、`snow`），也可以写 `#rrggbb`。用名字的好处是换配色时跟着变。
- **`part`** 告诉画风这一块是什么，画风据此决定怎么画。油画认得的有：`foliage`、`ground`、`star`、`ornament`（发光的球）、`lamplight`、`starlight`、`moon`、`bokeh`、`mist`、`smoke`、`aurora`、`faraway`，以及装饰用的 `bow`、`bell`、`gift`、`charm`（有光泽的小物件）、`figure`（哑光的小物件）。不写或写了画风不认识的，按普通色块画。
- **`touch`** 让这一块可以被点，并指定怎么回应：

  | 值 | 回应 |
  |---|---|
  | `light` | 像灯一样亮一下，掉几颗火花 |
  | `star` | 迸出一圈星芒 |
  | `foliage` | 像枝叶一样左右晃，抖落雪 |
  | `hop` | 跳起来再落下（雪人的帽子） |
  | `nod` | 抬一下，再左右抖抖（小鹿的头） |
  | `window` | 灭一下再亮回来 |

  回应默认发生在被点的那一块上。想让"点 A，动 B"，加 `focus: { center, radius }`：雪人的三个雪球都带着帽子的 `focus`，所以点哪儿都是帽子跳。
- 生成器可以声明 `stage: 'upright'`：引擎给它一张与画面等高的 4:5 竖幅去画，再整体移到画面中间。树都是这样做的，所以横版、竖版画幅里是同一棵树。

参考：[`generators/figures.ts`](../packages/engine/src/builtin/generators/figures.ts)（雪人、路灯、小鹿、小木屋）、[`generators/scenery.ts`](../packages/engine/src/builtin/generators/scenery.ts)（雪、星星、月亮、极光）。

## 装饰

装饰和树用同一种蓝图，只是位置、大小、颜色由挂它的人决定。它没有自己的图片，由当前画风来画，所以换了画风也协调。

```ts
import { defineSticker } from '@christmastree-2d/engine';

export const heart = defineSticker({
  id: 'heart',
  label: { zh: '爱心', en: 'Heart' },
  color: '#e58aa0', // 默认颜色，挂的人可以改
  size: 80,         // 默认大小，文档单位
  shape({ at, size, color }) {
    const p = (x: number, y: number) => ({ x: at.x + x * size, y: at.y + y * size });
    const ring = [p(0, 0.4), p(-0.42, -0.05), p(-0.25, -0.38), p(0, -0.18), p(0.25, -0.38), p(0.42, -0.05)];
    return { frame: [], details: [], fills: [{ rings: [ring], color, part: 'charm' }] };
  },
});
```

- 形状以 `at` 为中心、大约占 `size` 见方。旋转由引擎做，`shape` 里不用管。
- `reacts: 'light'` 或 `'star'` 决定被点时像灯还是像星星；不写就是一圈微光。
- 贴纸里某一块带了 `touch`，它就是整件贴纸回应时的发光位置。蜡烛的火苗就是这样标出来的，所以光从火苗发出，而不是从蜡烛中间。
- 演示页的托盘不会自动出现新装饰：还要在 [`App.tsx`](../apps/studio/src/App.tsx) 的 `TRAY` 里加一行，并在 [`StickerIcon.tsx`](../apps/studio/src/StickerIcon.tsx) 里画一个图标。

参考：[`stickers/ornaments.ts`](../packages/engine/src/builtin/stickers/ornaments.ts)。

## 画风

画风回答三个问题：

| 方法 | 回答什么 |
|---|---|
| `surface(params)` | 这种介质落在纸上是什么样：吃不吃纸纹、透明还是覆盖、发光多强、有没有厚涂受光和暗角 |
| `fill(region, ctx)` | 一块区域用哪些笔画涂满（返回的笔画再交给 `layout`） |
| `layout(stroke, ctx)` | 一条笔画变成哪些颜料带；返回空数组就是不画 |

```ts
import { defineBrush } from '@christmastree-2d/engine';

export const myBrush = defineBrush({
  id: 'my-brush',
  label: { zh: '我的画风', en: 'My brush' },
  params: {},
  sequence: 'paint-first', // 不透明颜料：先铺色后加线。默认 'lines-first'
  surface: () => ({
    line: { grain: 0.5, gain: 1.2, body: 0.5, opacity: 1 },
    paint: { grain: 0.5, gain: 1.2, body: 0.5, opacity: 1 },
  }),
  layout(stroke, ctx) { /* 笔画 → 颜料带 */ return []; },
  fill(region, ctx) { /* 区域 → 涂色笔画 */ return []; },
});
```

颜料带（`PigmentRibbon`）是唯一的绘制指令：一串点，每个点有位置、半宽、颜料量 `flow`、落笔时刻 `t`（毫秒，决定"画出来"的动画），加上材质（颜色、边缘软硬、粗糙、干笔）和所在图层：

- `paint`：涂色，在最下面；
- `line`：线条，盖在涂色上；
- `glow`：光，最后叠加，不受纸纹影响，深色底上才明显。

一条笔画里所有颜料带同时落笔；笔画与笔画按顺序画，时长取其中最长的 `t`。上千个小笔触时把 `t` 设短一些，否则开场动画会被拖长。

可以用的工具：`hatchRegion`（排线填充）、`humanize`（给线加手抖）、`mixColor` / `toneColor` / `jitterColor`、`resolveColor`（把调色板名字变成颜色）。

参考：[`brushes/oil.ts`](../packages/engine/src/builtin/brushes/oil.ts)。它很长，因为每种 `part` 都有专门的画法；一个新画风可以从"所有区域都用 `hatchRegion` 排线"开始。

## 主题

主题是"一键选好的一整套"：哪种画风、什么配色、哪棵树、树前树后各有什么。

```ts
import { defineTheme } from '@christmastree-2d/engine';

export const myTheme = defineTheme({
  id: 'my-theme',
  label: { zh: '我的主题', en: 'My theme' },
  brush: 'my-brush',
  palette: { paper: '#16141f', ink: '#0b0a11', leaf: '#cdbde8', trunk: '#8d6f5e', star: '#f5dfae',
             accent1: '#fff4dc', accent2: '#ffe3ef', accent3: '#e6edff', accent4: '#fffaf0', snow: '#e6e2ee' },
  tree: { generator: 'bough-tiers' },
  behind: [{ generator: 'snow-mound', params: { width: 0.66 } }],
  inFront: [{ generator: 'snowfall', params: { flakes: 110 } }],
});
```

注册后 `createDefaultDocument({ seed, theme: 'my-theme' })` 就能用它出图。演示页在有两个以上主题时会自动显示画风选择。

## 测试

插件是纯函数，直接调用即可，不需要浏览器：

```ts
import { buildScene, createDefaultDocument, findHotspots } from '@christmastree-2d/engine';

const doc = createDefaultDocument({ seed: 7, theme: 'oil' });
const withPond = { ...doc, layers: [{ type: 'generated', generator: 'pond', params: {}, seed: 1 }, ...doc.layers] };
const scene = buildScene(withPond, registry); // scene.ribbons：全部颜料带；scene.duration：动画时长
const spots = findHotspots(withPond, registry); // 可以点的地方
```

至少检查三件事：同一种子两次结果相同；所有点都在画幅内；加上它不改变树本身（内置测试里有现成的写法，见 [`integration.test.ts`](../packages/engine/src/integration.test.ts)）。
