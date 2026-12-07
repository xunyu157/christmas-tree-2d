# christmastree-2d

一棵像人亲手画出来的 2D 圣诞树：一笔一笔画出来，可以换画风，画完后还会像手绘动画那样轻轻抖动。

*A 2D Christmas tree that looks hand-drawn: it is drawn stroke by stroke, can switch between media, and keeps gently "boiling" like hand-drawn animation.*

> **当前阶段：M0 画风验证原型。** 现在只有一个演示页，用来确认手绘质感；编辑器、自己画、装饰、特效和分享都还没有做。完整规划见 [docs/DESIGN.md](docs/DESIGN.md)。

## 现在能做什么

- 一种树模板（经典分层，带灯串和彩球），每个种子画出一棵略有不同的树
- 四个主题：蜡笔、线稿马克笔、像素、油画厚涂，同一棵树可以一键切换
- 深色底的主题带雪地、飘雪和发光效果
- 绘画过程动画，可重播
- 画完后的低帧率抖动，可开关
- 同一个种子总是画出同一棵树，方便复现和分享

## 运行

需要 Node.js 20.19 以上或 22.12 以上（开发时用的是 24）。所有依赖只安装在项目自己的 `node_modules` 里。

```sh
npm install
npm run dev
```

然后打开 <http://localhost:5173>。在地址后加 `?seed=7&theme=pixel` 可以指定种子和主题（`crayon`、`marker`、`pixel`、`oil`）。

## 其他命令

| 命令 | 作用 |
|---|---|
| `npm test` | 单元测试 |
| `npm run typecheck` | 类型检查 |
| `npm run lint` | 代码检查，同时强制分层和"禁用 `Math.random`" |
| `npm run build` | 生成可部署的静态文件到 `apps/studio/dist` |

## 目录

```
packages/engine/     框架无关的绘图引擎
  src/core/          纯数据与算法：文档、笔画、随机、插件接口（不依赖浏览器）
  src/render/        基于 PixiJS 的渲染
  src/builtin/       内置的树模板、场景、画风和主题，与第三方插件走同一套接口
apps/studio/         React 演示页
docs/DESIGN.md       需求、架构、路线图
```

## 写一个画风插件

画风插件是纯函数：把笔画翻译成"颜料带"，并说明这种介质落在纸上的方式。它不接触 GPU。可以参考 [packages/engine/src/builtin/brushes/crayon.ts](packages/engine/src/builtin/brushes/crayon.ts)。

```ts
import { defineBrush, definePlugin, PLUGIN_API_VERSION } from '@christmastree-2d/engine';

const myBrush = defineBrush({
  id: 'my-brush',
  label: { zh: '我的画风', en: 'My brush' },
  params: {},
  surface: () => ({
    line: { grain: 0.5, gain: 1.2, body: 0.5, opacity: 1 },
    paint: { grain: 0.5, gain: 1.2, body: 0.5, opacity: 1 },
  }),
  layout(stroke, ctx) { /* 笔画 → 颜料带 */ return []; },
  fill(region, ctx) { /* 区域 → 涂色笔画 */ return []; },
});

registry.register(definePlugin({ id: 'my-pack', apiVersion: PLUGIN_API_VERSION, brushes: [myBrush] }));
```

插件接口在 1.0 之前可能变化。

## 许可

[MIT](LICENSE)
