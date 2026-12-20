# 在 Rokid AIUI 上运行「云端邮差」

这个示例用 57 个椭球搭出飞机和飞行员。螺旋桨持续转动，飞行员会眨眼。模型、材质和动作都在工程内定义，无需联网。想先试试操作，可以打开[浏览器展台](https://1977744311.github.io/aiui-chuzhao3d/?model=plane)。

## 打开工程

1. 下载并解压 [SDK 和示例](https://github.com/1977744311/aiui-chuzhao3d/releases/download/v0.6.0/chuzhao3d-v0.6.0.zip)，或克隆本仓库。
2. 在 AIUI Studio 中打开 `examples/aiui/`，工程根目录下应能看到 [app.json](app.json)。入口页面是 [pages/index/index.ink](pages/index/index.ink)。
3. 启动预览。轻点模型可拆解或重新组装，滑动可左右转动。使用键盘时，按 Enter 切换装配状态，按上下方向键每次转动 35°。

| 组装 | 拆解 |
| --- | --- |
| ![二代 RG 组装画面](../../docs/data/rg2/flight-0.png) | ![二代 RG 拆解画面](../../docs/data/rg2/flight-1.png) |

以上为二代 RG 系统截图，采用单绿配色。截图无法反映镜片的实际亮度。[查看真机测试记录](../../docs/v0.6.md)

## 从哪里改

| 想改变的效果 | 打开文件 | 可以先试 |
| --- | --- | --- |
| 模型形状和眨眼 | [models/flight.js](models/flight.js) | 在 `createFlight` 里调整耳朵的半轴，或修改 `wink` 关键帧 |
| 转向和拆解 | [pages/index/index.ink](pages/index/index.ink) | 调整 `onKeyUp` 的转向角度，或修改 `spread` 的目标值 |
| 遮挡方式 | [pages/index/index.ink](pages/index/index.ink) | 在 `createScene` 的选项里加入 `visibility: 'contour'`，转到侧面检查翼根和桨叶 |

在仓库根目录运行 `npm run demo -- flight dist/flight-contour contour`，可以生成一个启用轮廓采样的独立工程。输出目录需要是新目录。

场景和模型只需创建一次。如果应用经常切换遮挡方式，建议每个常用模式保留一个场景，切换时沿用同一个渲染器。

示例把每一帧的绘制函数交给 [Canvas Boost](https://github.com/1977744311/aiui-canvas-boost)，由它负责清屏、调度和提交。页面隐藏时暂停循环，恢复时继续，卸载时销毁循环并释放场景。

如果只想在现有工程画一个椭球，先看[第一帧示例](../../README.md#快速接入)。画布要有实际的布局宽高，`createScene` 的尺寸要与画布像素尺寸匹配。

[引擎首页](../../README.md) · [接口文档](../../skills/aiui-chuzhao3d/references/api.md) · [Agent 建模指南](../../skills/aiui-chuzhao3d/references/authoring.md)
