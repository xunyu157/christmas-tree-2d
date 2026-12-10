# christmastree-2d

一棵像人亲手画出来的 2D 圣诞树：一笔一笔画出来，可以挂装饰、藏祝福、点着玩，然后用一条链接送给别人。

[English](README.en.md) · [设计文档](docs/DESIGN.md) · [写插件](docs/PLUGINS.md) · [参与贡献](CONTRIBUTING.md)

## 现在能做什么

**做一棵树**

- 每个种子画出一棵略有不同的树，同一个种子总是同一棵；油画厚涂画风，可以换树色、灯色、灯的数量、夜空底色
- 往树上挂装饰：四色彩球、星星、蝴蝶结、铃铛、礼物、拐杖糖、袜子、姜饼人、雪花、松果、蜡烛；每件都能改大小、旋转、换色
- 背景可选：飘雪、光斑、星星、月亮、极光、远处的小树、雪人、路灯、小鹿、小木屋
- 在画上写一句祝福，写给谁、谁送的
- 在装饰里藏一句话，等收到的人点开

**送出去**

- 复制分享链接：整棵树都写在链接里，不需要服务器和账号
- 保存图片、保存动图（画的过程）；电脑上还能保存视频
- 手机竖屏、横屏、平板、电脑各有合适的排版；微信内置浏览器里可以长按保存

**收到之后可以玩**

- 点灯会亮，点星星迸星芒，点枝叶会晃并抖落雪，点夜空划过流星，点雪地扬起雪
- 点雪人帽子会跳，点小鹿会抬头抖耳朵，点小木屋的窗灯会灭一下再亮
- 长按树顶的星星，全树的灯从上到下逐盏亮起
- 把藏着的话全找到，会有流星雨和全树亮灯
- 每种点触都有自己的声音，可以关掉

## 运行

需要 Node.js 20.19 以上或 22.12 以上（开发时用的是 24）。所有依赖只安装在项目自己的 `node_modules` 里。

```sh
npm install
npm run dev
```

然后打开 <http://localhost:5173>。在地址后加 `?seed=7` 可以指定种子。

## 其他命令

| 命令 | 作用 |
|---|---|
| `npm test` | 单元测试 |
| `npm run typecheck` | 类型检查 |
| `npm run lint` | 代码检查，同时强制分层和"禁用 `Math.random`" |
| `npm run build` | 生成可部署的静态文件到 `apps/studio/dist` |

生成的是纯静态文件，放到任何静态托管上都能用。

## 目录

```
packages/engine/     框架无关的绘图引擎
  src/core/          纯数据与算法：文档、笔画、随机、插件接口（不依赖浏览器）
  src/render/        基于 PixiJS 的渲染、回放和点触效果
  src/builtin/       内置的树、场景、装饰、画风和主题，与第三方插件走同一套接口
apps/studio/         React 页面：做树、分享、看卡片
docs/DESIGN.md       需求、架构和每一轮改动的记录
docs/PLUGINS.md      怎么写生成器、装饰、画风、主题
```

## 写插件

树、场景、装饰、画风都是插件，内置的和第三方的走同一套接口。插件是纯函数：只描述几何或颜料，不接触 GPU，可以直接写单元测试。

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

完整说明见 [docs/PLUGINS.md](docs/PLUGINS.md)。插件接口在 1.0 之前可能变化。

## 许可

[MIT](LICENSE)
