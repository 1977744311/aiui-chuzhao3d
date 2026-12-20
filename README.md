# AIUI Chuzhao3D

**《出招吧！》自研 3D 引擎的独立开源版。** 可直接用代码装配椭球，也能把 Blender 或其他工具导出的 GLB 转为有颗粒感的 Q 版模型。适用于 Rokid AIUI 和浏览器。引擎只需一个 JS 模块，模型数据单独加载，通过 Canvas 2D 绘制，无需 WebGL 或服务端。

**[GLB 模型工坊](https://1977744311.github.io/aiui-chuzhao3d/convert.html)** · **[25 个模型同步对照](https://1977744311.github.io/aiui-chuzhao3d/compare.html)** · [实测报告](docs/v0.5.md)

**[打开在线模型展台](https://1977744311.github.io/aiui-chuzhao3d/)** · [下载离线交互示例](https://github.com/1977744311/aiui-chuzhao3d/raw/main/examples/playground.html) · [眼镜端工程](examples/aiui) · [接口文档](skills/aiui-chuzhao3d/references/api.md) · [AI Skill](skills/aiui-chuzhao3d) · [验证数据](docs/validation.md) · [版本规划](ROADMAP.md)

![云端邮差，螺旋桨转动，飞行员和飞机部件拆开后重新组装](docs/cloud-post.gif)

在[在线展台](https://1977744311.github.io/aiui-chuzhao3d/)拖动镜头、环绕一周、拆解模型，或者直接从[机翼下方](https://1977744311.github.io/aiui-chuzhao3d/?model=plane&yaw=68&pitch=-26&paused=1)比较遮挡。在线版的地址会保留模型、方位、俯仰、遮挡方式和暂停状态。下载 [playground.html](examples/playground.html) 后，离线打开也能用。所有模型都由代码实时绘制。

| 模型 | 部件 / 变换组 | 可以观察什么 | 源码 |
| --- | ---: | --- | --- |
| [云端邮差](https://1977744311.github.io/aiui-chuzhao3d/?model=plane) | 57 / 7 | 机翼、桨叶和飞行员如何装在一起 | [flight.js](examples/aiui/models/flight.js) |
| [松林小狐](https://1977744311.github.io/aiui-chuzhao3d/?model=fox) | 40 / 5 | 关键帧眨眼、头部动作和尾巴摇摆 | [fox.js](examples/models/fox.js) |
| [月面巡游车](https://1977744311.github.io/aiui-chuzhao3d/?model=rover) | 70 / 7 | 轮组起伏、连杆和转动的传感器 | [rover.js](examples/models/rover.js) |
| [星环观测站](https://1977744311.github.io/aiui-chuzhao3d/?model=planet) | 108 / 6 | 曲面条纹、轨道运动与前后遮挡 | [planet.js](examples/models/planet.js) |

## 普通 GLB 转颗粒椭球

在 [GLB 模型工坊](https://1977744311.github.io/aiui-chuzhao3d/convert.html) 拖入一个内嵌资源的 GLB，选「原版颗粒 · 曲面颜色与动作」。无需按特定骨架命名或先把网格拆成球。转换在本机完成。可下载离线互动 HTML、运行时数据或带动作的标准 GLB。

[![同一套转换参数生成的 25 个模型，数字为实际椭球数](docs/grains.webp)](https://1977744311.github.io/aiui-chuzhao3d/compare.html)

[轮廓、动作、改名复测及模型署名](docs/v0.5.md) · [命令行指南](tools/glb/README.md) · [可复现样本](tools/glb/study)

- 25 个外部模型使用同一套设置，实际输出 25 至 1,024 个椭球。初始轮廓重合度平均 **96.99%**。改掉文件名及节点、骨骼、材质和动作名称后，1,390 帧逐像素相同。
- 216 段输入动作导出 215 段。纯形变目标不播放。14 个带输出动作的模型抽取 1,290 帧，按模型平均重合度 **94.51%**。每个椭球跟随一个主要关节，急弯、细杆和贴图接缝仍有损失。一个输入文件的 12 个顶点需要估算权重。
- 颗粒模型用最近表面判断遮挡，再读取烘焙颜色。也能单独导出可编辑的静态部件。`chuzhao-mesh.js` 是可选的网格对照播放器，颗粒播放不依赖它。

## 让 Agent 修改模型

v0.4.0 新增参数化装配、命名部件、动作轨道和约束检查。可以让助手“把轮胎半径改成 41，保留轮盖和车轴同轴，检查整个动作，和原版对照后再导出”。每一步写新文件。源模型、检查点和检查报告可分开保留。

```sh
npm run author -- example wheel.json
npm run author -- checkpoint wheel.json before.json
npm run author -- check wheel.json --strict
npm run author -- build wheel.json wheel.js
npm run assembly -- wheel.json dist/wheel
```

Node.js 22 可直接执行。生成多角度 PNG 另需 `npm ci`。示例轮组有 5 个部件、2 个变换组。按每秒 24 次采样并纳入端点，25 个时刻的 100 项约束检查通过。若删去支架的动作，检查器会定位到 0.5 秒时轮胎与车轴错开 6 个单位。未声明的重叠先作为待确认项。离散检查可能漏掉采样时刻之间的问题。

[按名修改和回滚](skills/aiui-chuzhao3d/references/authoring.md) · [六个机位 × 三档遮挡](docs/wheel.png) · [几何报告](docs/data/wheel-check.json) · [画面对照数据](docs/data/wheel.json) · [故障示例](docs/data/wheel-fault.json)

## 画出第一帧

复制 [chuzhao3d.js](chuzhao3d.js)、[LICENSE](LICENSE) 和 [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt) 到项目。浏览器 TypeScript 项目可一并复制[类型声明](chuzhao3d.d.ts)。

```js
import { createModel, createScene } from './chuzhao3d.js'

const scene = createScene({ width: 480, height: 352 })
const toy = createModel()
toy.ellipsoid({ radii: [76, 56, 48], color: '#26bcce' })
toy.segment({ from: [0, 38, 0], to: [42, 105, 0], radius: 12, color: '#ffb231' })

export function draw(ctx, dt, seconds) {
  toy.setPose({ lean: 9 * Math.sin(seconds * 2) })
  scene.draw(ctx, { yaw: seconds * 45, pitch: 12 }, [toy])
}
```

在浏览器里用 `canvas.getContext('2d')` 获取 `ctx`，在 AIUI 的 `onReady` 里用 `wx.createCanvasContext('stage')`。调用 `draw(ctx, 0, 0)` 即可画出第一帧。AIUI 直绘时再调用 `ctx.flush()`。

连续动画可以接入 [AIUI Canvas Boost](https://github.com/1977744311/aiui-canvas-boost)。把 `draw` 传给 `loop.start(draw)`，由 Boost 负责清屏、调度和提交。每帧使用回调传入的上下文。[完整页面](examples/aiui/pages/index/index.ink)包含输入响应、隐藏暂停和卸载清理。复用同一画布的渲染器和场景。卸载时先销毁渲染循环，再调用 `scene.dispose()`。独占 SDK 的页面还可调用 `clearSceneCache()` 清空闲置工作区。

## 一帧怎么画出来

![模型、相机和动作进入 Chuzhao3D，经 Wasm 或 JS 计算，在 Canvas 2D 上绘制，最后由应用或 Canvas Boost 提交](docs/architecture.svg)

- **模型与动作**。中心和三根半轴描述一个椭球。多个部件共用局部变换，耳朵、桨叶等可以单独调整。关键帧和弹簧以秒为单位。
- **镜头与曲面**。透视相机支持环绕、俯仰、翻滚和插值。贴花随着曲面转向，背向镜头时隐藏。
- **计算路径**。保留《出招吧！》的 [Wasm 投影与排序内核](wasm/surface.ts)。常规场景默认 144 件，`capacity:1024` 可启用扩展队列。超出 8 个非空组或所选部件容量时整帧转到 JS。也可以指定 `backend: 'js'`。
- **可见性**。开源版支持[逐像素深度测试与轮廓采样](src/depth.js)，用于处理环绕镜头下的穿插。常规场景使用 Canvas 2D 绘制描边和贴花。颗粒播放器在 [Wasm 光栅器](wasm/toon.ts) 或 JS 中计算像素，再写入画布。

## 为什么要看背面

只按中心排序时，一片机翼只能整片排在机身前面或后面。实际画面中，翼根可能被机身挡住，翼尖却在前景。下图每一列固定同一份模型和镜头，上排用中心排序，下排用逐像素深度测试。注意中间一列的机翼和最右一列的桨毂。

![同一模型在三个机位的遮挡对照，第一行按中心排序，第二行使用逐像素深度](docs/occlusion.png)

| `createScene` 选项 | 建议场景 | 代价和限制 |
| --- | --- | --- |
| `visibility: 'depth'`，默认 | 环绕镜头、部件相交、背面细节 | 额外扫描可见区域。480 × 352 的 Wasm 深度工作区 1.375 MiB，JS 数组约 1.94 MiB，画布等开销另计 |
| [`visibility: 'contour'`](https://1977744311.github.io/aiui-chuzhao3d/?model=plane&visibility=contour) | 目标设备算力或内存有限，能容忍细小误差 | 每 5 × 3 像素采样一次，在遮挡交界处二分细化。480 × 352 的 Wasm 工作区 0.625 MiB，可能漏掉小部件或细缝 |
| `visibility: 'painter'` | 机位固定、部件很少穿插的场景 | 按中心排序，支持紧凑平涂。侧面和背面可能遮错 |

四个模型各在三个俯仰角下转一周，共 4,320 个视角。用独立射线求交核对 739,857 个内部采样点，中心排序有 116,799 个颜色与最近部件不符，轮廓采样有 150 个，逐像素模式为 0。另有 168,003 个边缘采样点单列。这些数字只覆盖测试中的固定姿态。[测试方法与逐组数据](docs/validation.md#四个模型的环绕验证)

### 眼镜上能跑多快

[v0.3.0 实测](docs/v0.3.md)使用同一架云端邮差，57 个部件、480 × 352、单绿高光、双缓冲。每副眼镜三档交替跑九段，按总帧间隔计算系统合成 FPS。

| 模式 | 一代 RG | 二代 RG | 目标 FPS |
| --- | ---: | ---: | ---: |
| 极速 `painter` | 55.51 | 59.16 | 45～60 |
| 均衡 `contour` | 20.53 | 20.80 | 30～45 |
| 精确 `depth` | 11.41 | 11.99 | 25～30 |

极速达到首轮目标。均衡、精确还有差距。v0.2.0 的精确档为一代 5.68、二代 5.88 FPS。测试结果只适用于对应版本、模型、宿主和测试时段。复杂遮挡仍推荐默认的精确模式。用 `npm run demo -- flight dist/flight-contour contour` 生成均衡档示例。

[逐段数据与内存复测](docs/v0.3.md) · [真机复测命令](benchmarks) · [历史基线与画面差异](docs/validation.md)

上表只适用于 57 件的原生装配。外部模型转换后的帧率另见 [v0.5.0 设备测量](docs/v0.5.md#眼镜显示帧率)。相交的半透明部件仍按中心排序。镜头穿进模型、极细轮廓和大面积贴花都可能出现误差。实测结果仅覆盖指定模型和视角。

## 运行和开发

| 目标 | 操作 |
| --- | --- |
| 在浏览器试用 | 访问[项目主页](https://1977744311.github.io/aiui-chuzhao3d/)或打开 `examples/playground.html`，或用 Node.js 22 及以上执行 `npm start` |
| 在眼镜上接入 | 导入 `examples/aiui/`，轻点拆解或组装，滑动转向 |
| 用编程助手接入 | 用 `npx skills add 1977744311/aiui-chuzhao3d --skill aiui-chuzhao3d` 安装 [Skill](skills/aiui-chuzhao3d/SKILL.md) |
| 快速验证 | `npm ci` 后执行 `npm test` 和 `npm run check` |
| 重编译与像素测试 | `npm ci` 后执行 `npm run build`、`npm run typecheck`、`npm run pixels`、`npm run occlusion` |
| GLB 构建与测试 | 安装根目录依赖后运行 `npm --prefix tools/glb ci`、`npm run build:glb`、`npm run test:glb` |

修改 [src](src) 或 [wasm](wasm) 后重新构建。构建会同步根目录、眼镜示例和 Skill 中的 SDK，并生成相同的离线 HTML 和 GitHub Pages 首页。[验证说明](docs/validation.md)列出了复测命令和证据范围。

## 来源与许可

《出招吧！》贡献了原始相机、椭球投影、光照、曲面采样、帧队列和动作计算。独立版重新设计了场景与模型接口，新增逐像素遮挡、轮廓采样和原创演示模型。仓库只包含通用引擎和示例，游戏的角色、招式、剧情和服务端均保留在原项目。

原创代码和示例按 [MIT](LICENSE) 开源。对照页的外部模型和改编成果沿用[各自的来源与许可](docs/v0.5.md#模型来源与许可)。内嵌 Wasm 的标准库声明见 [第三方声明](THIRD_PARTY_NOTICES.txt)。眼镜示例附带 [Canvas Boost v0.1.0](https://github.com/1977744311/aiui-canvas-boost/tree/v0.1.0) 及其 [MIT 许可](examples/aiui/canvas-boost.LICENSE)。
