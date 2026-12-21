# 在 Rokid AIUI 上运行「云端邮差」

[English](README.md) · **简体中文**

这个示例用 57 个椭球搭出飞机和飞行员。螺旋桨持续转动，飞行员会眨眼。模型、材质和动作都在工程内定义，无需联网。想先试试操作，可以打开[浏览器展台](https://1977744311.github.io/aiui-chuzhao3d/?lang=zh-CN&model=plane)。

## 打开工程

1. 下载并解压 [SDK 和示例](https://github.com/1977744311/aiui-chuzhao3d/releases/download/v0.7.0/chuzhao3d-v0.7.0.zip)，或克隆本仓库。
2. 在 AIUI Studio 中打开 `examples/aiui/`，工程根目录下应能看到 [app.json](app.json)。入口页面是 [pages/index/index.ink](pages/index/index.ink)。
3. 启动预览。轻点模型可拆解或重新组装，滑动可左右转动。使用键盘时，按 Enter 切换装配状态，按上下方向键每次转动 35°。

| 组装 | 拆解 |
| --- | --- |
| ![二代 RG 组装画面](../../docs/data/rg2/flight-0.png) | ![二代 RG 拆解画面](../../docs/data/rg2/flight-1.png) |

以上是早期二代 RG 的单绿系统截图，无法反映镜片的实际亮度。[v0.7.0 一代 RG 测试记录](../../docs/validation.md)

在源码仓库根目录用 `npm run demo -- flight dist/flight-en --lang=en` 生成英文示例。默认生成中文。语言在生成工程时确定，设备端没有额外的翻译开销。

## 从哪里改

| 想改变的效果 | 打开文件 | 可以先试 |
| --- | --- | --- |
| 模型形状和眨眼 | [models/flight.js](models/flight.js) | 在 `createFlight` 里调整耳朵的半轴，或修改 `wink` 关键帧 |
| 转向和拆解 | [pages/index/index.ink](pages/index/index.ink) | 调整 `onKeyUp` 的转向角度，或修改 `spread` 的目标值 |
| 遮挡方式 | [pages/index/index.ink](pages/index/index.ink) | 在 `createScene` 的选项里加入 `visibility: 'contour'`，转到侧面检查翼根和桨叶 |

在仓库根目录运行 `npm run demo -- flight dist/flight-contour contour`，可以生成一个启用轮廓采样的独立工程。输出目录需要是新目录。

要体验自动画质，在源码仓库运行 `npm run demo -- flight dist/flight-auto auto`。手动接入时给场景设置 `quality:'auto', targetFPS:25`，并去掉 `plane.draw` 中固定指定的 `quality:'gloss'`。查看返回值的 `auto?.level` 和 `auto?.simplified` 即可知道本帧是否简化了小部件。目标值只用于估算绘制预算。

场景和模型只需创建一次。如果应用经常切换遮挡方式，建议每个常用模式保留一个场景，切换时沿用同一个渲染器。不要在逐帧回调里创建场景。即使每次都调用 `dispose()`，反复创建图集仍可能让宿主暂时占用更多内存。见[一代 RG 的场景重建记录](../../docs/validation.md#memory)。

示例把每一帧的绘制函数交给 [Canvas Boost](https://github.com/1977744311/aiui-canvas-boost)，由它负责清屏、调度和提交。页面隐藏时暂停循环，恢复时继续，卸载时销毁循环并释放场景。

如果只想在现有工程画一个椭球，先看[第一帧示例](../../README.zh-CN.md#快速接入)。画布要有实际的布局宽高，`createScene` 的尺寸要与画布像素尺寸匹配。

[引擎首页](../../README.zh-CN.md) · [接口文档](../../skills/aiui-chuzhao3d/references/api.zh-CN.md) · [Agent 建模指南](../../skills/aiui-chuzhao3d/references/authoring.zh-CN.md)
