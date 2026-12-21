# AIUI Chuzhao3D

[English](README.md) · **简体中文**

**Chuzhao3D 是面向 Rokid AIUI 的轻量级、风格化 3D 渲染引擎。** 用参数化椭球搭出圆润的角色和机械模型，再用关节动画和透视相机让它们动起来。引擎源自眼镜游戏《出招吧！》，在 Canvas 2D 上离线运行，无需 WebGL。

**[在线体验](https://1977744311.github.io/aiui-chuzhao3d/?lang=zh-CN)** · [AIUI 示例](examples/aiui/README.zh-CN.md) · [快速接入](#快速接入) · [API 文档](skills/aiui-chuzhao3d/references/api.zh-CN.md) · [真机性能](#真机性能) · [更新日志](CHANGELOG.md)

<p align="center">
  <a href="https://1977744311.github.io/aiui-chuzhao3d/?model=plane&amp;lang=zh-CN"><img src="docs/cloud-post.gif" width="57%" alt="云端邮差在浏览器里拆开后重新组装"></a>
  <a href="docs/data/rg2/flight-0.png"><img src="docs/data/rg2/flight-0.png" width="40%" alt="同一架飞机在二代 RG 眼镜上的单绿系统截图"></a>
</p>

[同一架由 57 个椭球组成的飞机](examples/aiui/models/flight.js)，左侧是浏览器全彩动画，右侧是二代 RG 系统截图。[从机翼下方看](https://1977744311.github.io/aiui-chuzhao3d/?model=plane&yaw=68&pitch=-26&paused=1&lang=zh-CN)，翼根被机身遮住，翼尖仍在前方。

还可以看[松林小狐眨眼](https://1977744311.github.io/aiui-chuzhao3d/?model=fox&lang=zh-CN)、[月面巡游车的悬挂](https://1977744311.github.io/aiui-chuzhao3d/?model=rover&lang=zh-CN)和[星环的前后关系](https://1977744311.github.io/aiui-chuzhao3d/?model=planet&lang=zh-CN)。拖动环绕，在同一角度切换遮挡方式。

## 快速接入

[下载 SDK 和示例](https://github.com/1977744311/aiui-chuzhao3d/releases/download/v0.7.0/chuzhao3d-v0.7.0.zip)，解压后在 AIUI Studio 打开 [examples/aiui](examples/aiui/README.zh-CN.md)。轻点拆解或组装，滑动旋转。需要英文控件时，在当前源码仓库执行 `npm run demo -- flight dist/flight-en --lang=en`，再打开 `dist/flight-en`。

接入已有工程时，把 [chuzhao3d.js](chuzhao3d.js)、[许可](LICENSE)和[第三方声明](THIRD_PARTY_NOTICES.txt)复制到工程根目录。在 `pages/index/index.ink` 里画一颗绿色椭球。

```html
<script def>{}</script>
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

画布像素尺寸要与场景一致。连续动画应复用场景，页面隐藏时暂停，卸载时释放。[完整示例](examples/aiui/pages/index/index.ink)选用 [AIUI Canvas Boost](https://github.com/1977744311/aiui-canvas-boost) 负责调度、双缓冲和提交。

## 引擎架构

![模型、动作和相机经过 Wasm 或 JavaScript 计算，生成 Canvas 2D 指令或像素](docs/architecture.svg)

[运行时](chuzhao3d.js)将 Wasm 和备用 JavaScript 实现打包在一个文件里，v0.7.0 为 120.7 KiB，模型另计。眼睛、徽标和条纹随曲面转动。相交的不透明部件优先选逐像素 `depth`，也可用轮廓采样 `contour` 或适合简单分层的中心排序 `painter`。[遮挡对照](docs/validation.md#visibility)

## 真机性能

一代 RG 眼镜，480 × 352、单绿高光、Wasm 和双缓冲。下表为「云端邮差」使用 v0.7.0 默认画质时的 Android 系统合成帧率，单位为 FPS。

| 条件 | 逐像素 | 轮廓采样 | 中心排序 |
| --- | ---: | ---: | ---: |
| 同一应用内轮换版本 | 22.35 | 38.89 | 59.35 |
| 两版独立启动，共八轮 | 23.11 | 31.23 | 49.52 |
| 连续运行九分钟，取后六分钟 | 19.72 | 25.66 | 42.40 |

同一应用内对比 v0.6.0，星环逐像素快了 **15.4%**，飞机逐像素慢了 **3.1%**。[交互曲线](https://1977744311.github.io/aiui-chuzhao3d/performance.html?lang=zh-CN) · [测试条件与限制](docs/validation.md) · [复测方法](benchmarks)

## 让 Agent 建模

安装 [Chuzhao3D Skill](skills/aiui-chuzhao3d/SKILL.md)，让助手按名称编辑部件、检查动作和回滚修改。

```sh
npx skills add 1977744311/aiui-chuzhao3d --skill aiui-chuzhao3d
```

试试[轮组示例](skills/aiui-chuzhao3d/assets/wheel.json)。「把轮胎半径改成 41，保持轮盖和车轴同轴，检查整个动作，再给我看六个角度的对照图。」[操作指南](skills/aiui-chuzhao3d/references/authoring.zh-CN.md) · [六机位预览](docs/wheel.png)

已有 GLB 模型时，可以用辅助工具 [GLB 工坊](https://1977744311.github.io/aiui-chuzhao3d/convert.html?lang=zh-CN)在本机近似转换成椭球。[25 个模型对照](https://1977744311.github.io/aiui-chuzhao3d/compare.html?lang=zh-CN) · [适用范围](tools/glb/README.zh-CN.md)

## 开发与许可

使用 Node.js 22 或以上版本，依次运行 `npm ci` 和 `npm start`，或[下载离线展台](https://github.com/1977744311/aiui-chuzhao3d/raw/main/examples/playground.html)。[构建与测试](benchmarks) · [类型声明](chuzhao3d.d.ts) · [路线图](ROADMAP.md)

引擎与原创示例使用 [MIT 许可](LICENSE)。另见[第三方声明](THIRD_PARTY_NOTICES.txt)、[Canvas Boost 许可](examples/aiui/canvas-boost.LICENSE)和[外部模型署名](docs/credits.md)。
