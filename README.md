# AIUI Chuzhao3D

**Chuzhao3D 是面向 Rokid AIUI 的轻量级、风格化 3D 渲染引擎。**

引擎源自眼镜游戏《出招吧！》，以**参数化椭球**为核心几何单元，支持三维相机、曲面光照、逐像素遮挡和关节动画。

JavaScript 和 WebAssembly 打包在同一个 JS 模块中，可在 Canvas 2D 上离线运行，无需 WebGL。

**[在线体验](https://1977744311.github.io/aiui-chuzhao3d/)** · **[AIUI 示例工程](examples/aiui)** · [快速接入](#快速接入) · [真机性能](#真机性能) · [API 文档](skills/aiui-chuzhao3d/references/api.md) · [Agent Skill](#让-agent-建模)

<p align="center">
  <a href="https://1977744311.github.io/aiui-chuzhao3d/?model=plane"><img src="docs/cloud-post.gif" width="57%" alt="云端邮差全彩演示，飞机部件拆开后重新组装"></a>
  <a href="docs/data/rg2/flight-0.png"><img src="docs/data/rg2/flight-0.png" width="40%" alt="同一架飞机在二代 RG 眼镜上的单绿系统截图"></a>
</p>

**同一份[飞机模型](examples/aiui/models/flight.js)，两种显示效果。** 左侧是浏览器全彩动画，右侧是早期的二代 RG 系统截图。[查看 v0.7.0 的一代 RG 单绿实测](docs/v0.7.md#一代眼镜的交互和截图)。眼镜上轻点拆解或组装，滑动旋转。浏览器里可切换单绿预览，或[从机翼下方检查遮挡](https://1977744311.github.io/aiui-chuzhao3d/?model=plane&yaw=68&pitch=-26&paused=1)。

## 核心能力

- **参数化椭球建模**。用中心和三根半轴定义一个椭球。调整半轴长度和朝向，就能组合出圆润的 Q 版角色和机械模型。
- **动作与相机**。用关键帧驱动眨眼，用弹簧平滑转向。相机支持环绕、俯仰、翻滚和缩放。
- **曲面与遮挡**。眼睛、徽标和条纹跟随曲面转动。默认逐像素判断前后关系，也可以根据帧预算选择轮廓采样或中心排序。
- **自动画质**。可按绘制负载减少小部件的高光，保持相机、贴花和遮挡方式不变。[在星环模型上试用](https://1977744311.github.io/aiui-chuzhao3d/?model=planet&quality=auto&targetFPS=25)。
- **轻量运行时**。v0.7.0 的 [chuzhao3d.js](chuzhao3d.js) 为 123,569 字节（120.7 KiB），模型另计。优先用 Wasm 计算，不支持时可走 JavaScript。

| 可交互示例 | 部件 / 变换组 | 试试看 | 源码 |
| --- | ---: | --- | --- |
| [云端邮差](https://1977744311.github.io/aiui-chuzhao3d/?model=plane) | 57 / 7 | 拆开机翼和螺旋桨 | [flight.js](examples/aiui/models/flight.js) |
| [松林小狐](https://1977744311.github.io/aiui-chuzhao3d/?model=fox) | 40 / 5 | 观察眨眼、耳朵和尾巴的动作 | [fox.js](examples/models/fox.js) |
| [月面巡游车](https://1977744311.github.io/aiui-chuzhao3d/?model=rover) | 70 / 7 | 看六个轮子如何独立起伏 | [rover.js](examples/models/rover.js) |
| [星环观测站](https://1977744311.github.io/aiui-chuzhao3d/?model=planet) | 108 / 6 | 转到侧面，观察两道星环的遮挡 | [planet.js](examples/models/planet.js) |

## 引擎架构

![模型与动作经过 Wasm 或 JS 计算，生成 Canvas 2D 绘制指令或像素，由 AIUI 页面直接提交或交给 Canvas Boost 调度](docs/architecture.svg)

引擎根据[三维相机](src/camera.js)的位置和朝向计算椭球的透视投影。默认模式下，两个不透明部件相交时，引擎会逐像素比较[曲面深度](src/depth.js)，再用 Canvas 2D 绘制可见部分。

AIUI 页面可以直接提交画面，连续动画也可交给 [AIUI Canvas Boost](https://github.com/1977744311/aiui-canvas-boost) 调度和双缓冲。两个模块可独立使用。

## 真机性能

v0.7.0 复用固定纬线的采样方向，还允许不同模型共享相同材质。需要时可用 `createScene({ quality:'auto', targetFPS:25 })` 开启自动画质。默认仍是逐像素遮挡和完整高光。

**一代 RG 实测。** 在同一应用内轮流运行旧版高光、新版高光和新版自动画质。每个场景跑三轮，轮换最先出场的设置。使用 480 × 352、单绿配色、Wasm 和 Canvas Boost 双缓冲。下表为 Android 系统合成帧率。

| 模型与遮挡方式 | v0.6 高光 FPS | v0.7 高光 FPS | v0.7 自动 FPS |
| --- | ---: | ---: | ---: |
| [云端邮差 · 逐像素](https://1977744311.github.io/aiui-chuzhao3d/performance.html#plane) | 23.07 | 22.35 | 22.67 |
| [云端邮差 · 轮廓采样](https://1977744311.github.io/aiui-chuzhao3d/performance.html#contour) | 38.92 | 38.89 | 39.03 |
| [云端邮差 · 中心排序](https://1977744311.github.io/aiui-chuzhao3d/performance.html#painter) | 59.35 | 59.35 | 59.56 |
| [星环观测站 · 逐像素](https://1977744311.github.io/aiui-chuzhao3d/performance.html#planet) | 16.96 | 19.57 | 20.43 |
| [四模型轮换 · 轮廓采样](https://1977744311.github.io/aiui-chuzhao3d/performance.html#cycle) | 30.51 | 32.80 | 31.57 |

星环模型用到 5 条固定纬线，固定高光快了 **15.4%**。四模型轮换快了 **7.5%**。飞机逐像素在这组测试里慢了 **3.1%**。自动画质在星环上有额外收益，在四模型轮换时反而稍慢，建议先测默认高光。

<details>
<summary>分别启动两个版本时，新版更常掉帧。展开看八轮对照及空闲后复测</summary>

单独安装同一套 57 件「云端邮差」测试页，只替换 SDK。每轮 9 段，每档合并 3 段。下表按逐像素、轮廓采样、中心排序的顺序列出固定高光的 FPS。

| 测试条件 | v0.6.0 FPS | v0.7.0 FPS |
| --- | ---: | ---: |
| 两组正反顺序共八轮，按版本合并 | 27.45 / 38.89 / 59.31 | 23.11 / 31.23 / 49.52 |
| 测试前分别空闲至少 3 分钟 | 21.86 / 30.15 / 48.07 | 25.06 / 34.51 / 53.33 |

间隔复测时两版都进入过低帧率区间。空闲后对照复用了第 5 轮新版记录。[查看逐段曲线](https://1977744311.github.io/aiui-chuzhao3d/performance.html)

</details>

**连续运行 9 分钟。** 每分钟更换一次遮挡方式，后 6 分钟三档分别为 **19.72 / 25.66 / 42.40 FPS**。第一分钟中心排序从约 59 降到 43 FPS，CPU 平均频率没有同时下降。[查看掉帧前后的逐秒读数](https://1977744311.github.io/aiui-chuzhao3d/performance.html#transition)

**复用场景。** 三个场景轮换四个模型，共提交 648 帧。第 3 段到静置结束，宿主原生堆 PSS 增量从 1.31 MiB 变为 0.22 MiB。另用同一架飞机反复重建场景 18 次，原生堆从开始到静置增加 38.16 MiB。[内存曲线与适用范围](https://1977744311.github.io/aiui-chuzhao3d/performance.html#memory)

环绕观察或部件相交时优先选 `depth`。轮廓采样 `contour` 可能漏掉小细节，中心排序 `painter` 适合遮挡简单的场景。图集会让部分亮边与矢量结果略有差异，可传入 `materialCache:false` 关闭。

<details>
<summary>为什么要从机翼下面看？展开查看遮挡对照和验证数据</summary>

翼根可能被机身挡住，翼尖同时位于前景。只按中心排序时，整片机翼只能排在机身前面或后面。下图上排为中心排序，下排为逐像素遮挡。

![三个机位的机翼和桨毂遮挡对照](docs/occlusion.png)

四个模型、三个俯仰角共 4,320 个固定姿态视角。独立射线求交核对 739,857 个内部采样点，中心排序、轮廓采样和逐像素模式分别有 116,799、150 和 0 个点与最近部件颜色不符。另有 168,003 个边缘点单列。相交的半透明部件仍按中心排序。[复核方法与限制](docs/validation.md#四个模型的环绕验证)

</details>

[v0.7.0 实测与内存](docs/v0.7.md) · [原始帧间隔](docs/data/v07) · [v0.6.0 两代 RG 对照](docs/v0.6.md) · [复测命令](benchmarks) · [版本目标与进展](ROADMAP.md)

## 快速接入

[下载 SDK 和示例](https://github.com/1977744311/aiui-chuzhao3d/releases/download/v0.7.0/chuzhao3d-v0.7.0.zip)，解压后在 AIUI Studio 中打开 [examples/aiui](examples/aiui)，即可运行上面的飞机。

接入已有工程时，把 [chuzhao3d.js](chuzhao3d.js)、[许可](LICENSE)和[第三方声明](THIRD_PARTY_NOTICES.txt) 复制到工程根目录。在 `pages/index/index.ink` 中绘制第一帧。

```html
<script setup>
import wx from 'wx'
import { createScene, createModel } from '../../chuzhao3d.js'

export default {
  onReady() {
    const ctx = wx.createCanvasContext('stage')
    this.scene = createScene({ width: 480, height: 352 })
    const body = createModel()
    body.ellipsoid({ radii: [80, 48, 48], color: '#40ff5e' })
    this.scene.draw(ctx, { yaw: 35, pitch: 14 }, [body])
    ctx.flush()
  },
  onUnload() { this.scene?.dispose() }
}
</script>
<page>
  <canvas class="stage" id="stage" width="480" height="352"/>
</page>
<style>
.stage { width:100%; height:100%; }
</style>
```

`width` 和 `height` 属性定义画布的像素尺寸，`.stage` 样式让画布占满页面。运行后应看到一颗带高光的绿色椭球。

连续动画请复用场景和渲染器。使用 Canvas Boost 时，由它清屏和提交，绘制回调使用当帧传入的 `ctx`。页面隐藏时暂停，恢复时继续，卸载时先销毁循环，再释放场景。见[完整 AIUI 页面](examples/aiui/pages/index/index.ink)。

## 让 Agent 建模

安装 [Chuzhao3D Skill](skills/aiui-chuzhao3d/SKILL.md)，让助手按名称调整部件、检查约束和动作，保留可回滚的版本。

```sh
npx skills add 1977744311/aiui-chuzhao3d --skill aiui-chuzhao3d
```

可以从[轮组示例](skills/aiui-chuzhao3d/assets/wheel.json)开始，试着说「把轮胎半径改成 41，保持轮盖和车轴同轴，检查整个动作，再给我看六个角度的对照图。」

[编辑、检查与回滚](skills/aiui-chuzhao3d/references/authoring.md) · [六机位预览](docs/wheel.png) · [约束报告](docs/data/wheel-check.json)

## 辅助工具

已有 Blender 模型时，可用 [GLB 工坊](https://1977744311.github.io/aiui-chuzhao3d/convert.html) 在本机近似转换为椭球，保留部分曲面颜色和关节动作。[同步对照](https://1977744311.github.io/aiui-chuzhao3d/compare.html) · [转换指南](tools/glb/README.md) · [实测与资产许可](docs/v0.5.md)

## 开发与许可

椭球投影、光照和动作计算源自《出招吧！》的自研引擎。开源版提供独立的场景和模型接口，增加了逐像素遮挡与轮廓采样。游戏角色、招式与剧情保留在原项目中。

- [下载离线展台](https://github.com/1977744311/aiui-chuzhao3d/raw/main/examples/playground.html)后可用浏览器直接打开。在仓库根目录使用 Node.js 22 或以上版本执行 `npm start` 可启动本地预览。
- 开发前执行 `npm ci`。用 `npm test` 和 `npm run check` 验证。修改 [src](src)、[wasm](wasm) 或[介绍页源码](examples/web)后运行 `npm run build` 同步 SDK、在线首页和离线展台。TypeScript 项目可使用[类型声明](chuzhao3d.d.ts)。更多命令见[验证文档](docs/validation.md)。
- 引擎与原创示例按 [MIT](LICENSE) 开源，Wasm 标准库见[第三方声明](THIRD_PARTY_NOTICES.txt)。眼镜示例附带 [Canvas Boost v0.1.0](https://github.com/1977744311/aiui-canvas-boost/tree/v0.1.0) 和 [MIT 许可](examples/aiui/canvas-boost.LICENSE)。对照页的外部模型及改编成果沿用[各自的许可](docs/v0.5.md#模型来源与许可)。
