# AIUI Chuzhao3D

**Chuzhao3D 是面向 Rokid AIUI 的轻量级、风格化 3D 渲染引擎。**

引擎源自眼镜游戏《出招吧！》，以**参数化椭球**为核心几何单元，支持三维相机、曲面光照、逐像素遮挡和关节动画。

JavaScript 和 WebAssembly 打包在同一个 JS 模块中，可在 Canvas 2D 上离线运行，无需 WebGL。

**[在线体验](https://1977744311.github.io/aiui-chuzhao3d/)** · **[AIUI 示例工程](examples/aiui)** · [快速接入](#快速接入) · [真机性能](#真机性能) · [API 文档](skills/aiui-chuzhao3d/references/api.md) · [Agent Skill](#让-agent-建模)

<p align="center">
  <a href="https://1977744311.github.io/aiui-chuzhao3d/?model=plane"><img src="docs/cloud-post.gif" width="57%" alt="云端邮差全彩演示，飞机部件拆开后重新组装"></a>
  <a href="docs/data/rg2/flight-0.png"><img src="docs/data/rg2/flight-0.png" width="40%" alt="同一架飞机在二代 RG 眼镜上的单绿系统截图"></a>
</p>

**同一份[飞机模型](examples/aiui/models/flight.js)，两种显示效果。** 左侧是浏览器全彩动画，右侧是二代 RG 真机系统截图。眼镜上轻点拆解或组装，滑动旋转。浏览器里可切换单绿预览，或[从机翼下方检查遮挡](https://1977744311.github.io/aiui-chuzhao3d/?model=plane&yaw=68&pitch=-26&paused=1)。

## 核心能力

- **参数化椭球建模**。用中心和三根半轴定义一个椭球。调整半轴长度和朝向，就能组合出圆润的 Q 版角色和机械模型。
- **动作与相机**。用关键帧驱动眨眼，用弹簧平滑转向。相机支持环绕、俯仰、翻滚和缩放。
- **曲面与遮挡**。眼睛、徽标和条纹跟随曲面转动。默认逐像素判断前后关系，也可以根据帧预算选择轮廓采样或中心排序。
- **轻量运行时**。v0.6.0 的 [chuzhao3d.js](chuzhao3d.js) 为 117,458 字节（114.7 KiB），模型另计。优先用 Wasm 计算，不支持时可走 JavaScript。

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

**v0.6.0 的逐像素遮挡在一代 RG 上跑到 27.58 FPS，在二代 RG 上跑到 29.16 FPS。** 与 v0.5.0 相比，两代的短测帧率都达到原来的约 2.4 倍。

同一副眼镜上对比两个版本，使用 57 个椭球组成的「云端邮差」、480 × 352 画布、单绿高光、Wasm 和 Canvas Boost 双缓冲。三档轮换九段，每段取中间 6 秒。下表是 Android 系统合成帧率，单位为 FPS。

| 遮挡模式 | 一代 RG · v0.5.0 → v0.6.0 | 二代 RG · v0.5.0 → v0.6.0 |
| --- | ---: | ---: |
| 逐像素 `depth`（默认） | 11.47 → **27.58**（+140.5%） | 11.96 → **29.16**（+143.7%） |
| 轮廓采样 `contour` | 20.66 → **38.90**（+88.3%） | 20.80 → **41.29**（+98.5%） |
| 中心排序 `painter` | 54.84 → **59.86**（+9.1%） | 58.71 → **59.66**（+1.6%） |

**持续运行会怎样？** 以下均按逐像素、轮廓采样、中心排序的顺序列出 FPS。

- **固定模式**。二代每档单独跑 5 分钟，全程平均为 **29.01 / 29.07 / 59.63**。
- **每分钟切档**。连续轮换 9 分钟，取后 6 分钟。一代为 **19.86 / 25.99 / 42.63**。二代两次分别为 **28.99 / 29.81 / 29.82** 和 **29.05 / 41.34 / 59.64**。两次采集条件不同，切档后无法保证持续 40 或 60 FPS。

部件相交或需要环绕观察时，优先选逐像素。轮廓采样可能漏掉小细节，中心排序适合遮挡简单的场景。新版默认在支持的宿主上缓存小部件材质，亮边可能略柔和。需要矢量绘制时传入 `createScene({ materialCache: false })`。

<details>
<summary>为什么要从机翼下面看？展开查看遮挡对照和验证数据</summary>

翼根可能被机身挡住，翼尖同时位于前景。只按中心排序时，整片机翼只能排在机身前面或后面。下图上排为中心排序，下排为逐像素遮挡。

![三个机位的机翼和桨毂遮挡对照](docs/occlusion.png)

四个模型、三个俯仰角共 4,320 个固定姿态视角。独立射线求交核对 739,857 个内部采样点，中心排序、轮廓采样和逐像素模式分别有 116,799、150 和 0 个点与最近部件颜色不符。另有 168,003 个边缘点单列。相交的半透明部件仍按中心排序。[复核方法与限制](docs/validation.md#四个模型的环绕验证)

</details>

[v0.6.0 实测与内存](docs/v0.6.md) · [原始帧间隔](docs/data/v06) · [复测命令](benchmarks) · [版本目标与进展](ROADMAP.md)

## 快速接入

[下载 SDK 和示例](https://github.com/1977744311/aiui-chuzhao3d/releases/download/v0.6.0/chuzhao3d-v0.6.0.zip)，解压后在 AIUI Studio 中打开 [examples/aiui](examples/aiui)，即可运行上面的飞机。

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
