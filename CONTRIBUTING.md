# 参与贡献 / Contributing

欢迎提问题、提改进、写插件。*Issues, fixes and plugins are welcome; write in Chinese or English.*

## 搭环境

需要 Node.js 20.19 以上或 22.12 以上。

```sh
npm install
npm run dev
```

依赖只装在项目自己的 `node_modules` 里，不需要全局安装任何东西。

## 提交前

四条命令都要通过：

```sh
npm run typecheck
npm test
npm run lint
npm run build
```

改了画面或交互的，请在浏览器里实际看一遍，并在说明里写清楚**看过什么、没看过什么**（例如"电脑上看过，手机上没试"）。

## 几条规则

这些规则大多由 lint 强制，写在这里是为了说明原因。

- **不用 `Math.random`。** 每张画都要能由种子重现，分享链接靠的就是这一点。随机数用 `core/random/rng` 里带种子的 `Rng`。
- **分层不能反过来。** `core` 是纯数据和算法，不依赖浏览器，也不引用 PixiJS；`render` 负责渲染；`builtin` 里的内置插件和第三方插件一样，只能用公开接口，不能引用 PixiJS。
- **插件只描述，不绘制。** 生成器和装饰给几何，画风给颜料带，渲染器画。这样插件是纯函数，能单测。
- **加一样东西不能改变别的东西。** 加一种场景、挂一件装饰，树本身不能跟着变（每一层有自己的种子）。已有的分享链接必须仍然能打开，画出来和原来一样。
- **新功能先看有没有重叠。** 托盘、场景、点触反应里已经有的，不要再做一个相近的。
- **TypeScript 严格模式**，不用 `any` 绕过去。注释写"为什么"，不写"做了什么"。

## 从哪里下手

| 想做的事 | 看哪里 |
|---|---|
| 新装饰 | [`builtin/stickers/ornaments.ts`](packages/engine/src/builtin/stickers/ornaments.ts)，再到 `apps/studio` 的 `TRAY` 和 `StickerIcon` 里各加一处 |
| 新场景（站在雪地里的、挂在天上的） | [`builtin/generators/figures.ts`](packages/engine/src/builtin/generators/figures.ts)、[`scenery.ts`](packages/engine/src/builtin/generators/scenery.ts)，再到 `apps/studio/src/choices.ts` 和 `Customize.tsx` 里加选项 |
| 新的点触反应 | [`render/effects/Effects.ts`](packages/engine/src/render/effects/Effects.ts) 和 `TreeView.touch` |
| 新画风 | [`builtin/brushes/oil.ts`](packages/engine/src/builtin/brushes/oil.ts) 是唯一的例子；先读 [docs/PLUGINS.md](docs/PLUGINS.md) |

接口说明见 [docs/PLUGINS.md](docs/PLUGINS.md)，架构和历次改动见 [docs/DESIGN.md](docs/DESIGN.md)。

## 测试

- 引擎的测试在 `packages/engine/src/**/*.test.ts`，不需要浏览器。新的生成器和装饰至少测：同一种子结果相同、不出画幅、不改变树。
- 页面的纯逻辑（分享链接的编解码、动图编码等）在 `apps/studio/src/*.test.ts`。
- 画面本身目前没有截图回归测试，靠人看。

## 许可

提交的代码按 [MIT](LICENSE) 许可发布。
