# 云端邮差 · 画面验证

2026-12-20（北京时间） · [返回首页](../README.md) · [场景与材料](../examples/aiui/models/flight.js) · [遮挡测试](../scripts/occlusion.mjs) · [真机性能复测方法](../benchmarks)

本次验证使用 7 组变换、57 个椭球部件。分别检查几何可见性、两种计算路径的输出，以及不同交帧方式的画面一致性。下面的视角数量是离线测试输入，不能换算成眼镜帧率。

## 转一圈时，哪个部件应该在前面

![三组同机位对照，上排中心排序，下排逐像素遮挡](occlusion.png)

相机从左到右分别取方位角 180°、68°、26°，俯仰角 14°、−26°、14°。在 [交互示例](../examples/playground.html) 中暂停动画、调节方位角，再切换「逐像素」和「中心排序」可以观察变化。上排在机身背面画出了机轮侧盖，机翼与机身的交点也不正确。下排在相同模型上按像素测试遮挡。[生成这张图的脚本](../scripts/compare.mjs)

### 方法

1. 固定模型姿态为 0 秒，画布 480 × 352，镜头距离 630，缩放 1.12。每个俯仰角下从 0° 转到 359°，步长 1°。用独立颜色标记每个部件，关闭高光、描边和贴花，保留几何和变换。
2. 在真实 2D 画布上分别渲染两种可见性模式。以 12 像素间隔取样，从相机向每个采样像素中心发出射线。在各部件的单位球坐标系里解二次方程，取最近的正向交点作为参考。参考计算复用模型变换和相机坐标系，不读引擎的遮挡掩码、投影轮廓或深度数组。
3. 只统计射线命中模型的位置。如果中心和四个对角邻点都命中同一个最近部件，归入内部。其余归入边缘。内部对照实际渲染的 RGB 是否与预计部件颜色完全相等。
4. 边缘的抗锯齿可能混合多个颜色。若混色恰好等于第三个部件的编号色，就只把这个候选部件改成亮粉色后重画。该点颜色不变则标记为混色巧合。

### 结果

| 俯仰角 | 视角数 | 内部采样 | 中心排序不符 | 逐像素不符 | 边缘采样 | 边缘颜色相同 | 边缘混色 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| −26° | 360 | 55,351 | 7,816 | 0 | 11,385 | 7,878 | 3,507 |
| 14° | 360 | 46,662 | 7,431 | 0 | 14,051 | 10,420 | 3,631 |
| 52° | 360 | 67,674 | 9,979 | 0 | 16,367 | 12,038 | 4,329 |
| 合计 | 1,080 | 169,687 | 25,226 | 0 | 41,803 | 30,336 | 11,467 |

[Wasm 结果](data/occlusion-wasm.json)与 [JS 结果](data/occlusion-js.json)逐行相同，合计只列一次。边缘混色中包括上述两次颜色巧合。测试覆盖这一架飞机的固定姿势，不能推出所有模型、姿势和像素都正确。相交半透明表面、镜头进入物体和贴花的局部投影需要应用单独检查。

## 相同姿势在不同运行路径上是否一致

![InkLab 固定姿势，从左到右、从上到下排列](inklab.png)

[八个姿势](../tests/poses.js)涵盖全彩、单绿、组装、拆解、高光和平涂。每组保持同一时刻、方位角和俯仰角，使用默认的逐像素遮挡。用 Canvas Boost v0.1.0 分别执行 Wasm 直绘、JS 直绘、JS 双缓冲、Wasm 双缓冲。每次创建新循环，在第 3 帧提交后暂停，从应用外部取图。页面校验实际后端、材质、交帧模式和部件数。完整 PNG 按 SHA-256 比对。

| 运行时 | 页面交互 | 固定姿势流程 | 四路截图相同 | 不同姿势摘要数 | 外部请求 |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Ink Web 0.21.1](data/ink-0.21.1.json) | 20 步通过 | 127 步通过 | 8/8 组 | 8 | 0 |
| [Ink Web 0.22.0](data/ink-0.22.0.json) | 20 步通过 | 127 步通过 | 8/8 组 | 8 | 0 |

两个 InkLab 运行时各取 32 张图。交互场景另查首次打开、拆解、向前旋转、重新组装和恢复角度。PNG 一致只说明对应输出相同，遮挡是否正确由上面的射线测试单独检查。这里未测量镜片光学效果或系统合成帧率。

本地 Node.js 22 和 `@napi-rs/canvas` 1.1.1 另按相同 8 个姿势测试。每组比较两条计算路径的 480 × 352 个 RGBA 像素，逐组差异均为 0。按姿势顺序拼接的 RGBA 摘要为 `f0f10b3cbb071fdfccf3805e55bcb7f1755c2e201ebf20a16e62f5513cd54459`。不同平台或光栅化库版本的抗锯齿结果可能不同，复测时应比较同一环境里的两条路径。

## 复测

Node.js 22 及以上。在仓库根目录执行以下命令。

```sh
npm test
npm run check
npm ci
npm run build
npm run typecheck
npm run pixels
node scripts/occlusion.mjs wasm
node scripts/occlusion.mjs js
```

`npm run build` 使用锁定的 AssemblyScript 和 esbuild 构建可分发文件。原始投影与帧队列模块和独立版新增的遮挡模块分别由 [surface.ts](../wasm/surface.ts) 和 [depth.ts](../wasm/depth.ts) 构建。两条遮挡路径共用 [scan.ts](../wasm/scan.ts) 的算法。原始模块 8,013 字节，和提取时《出招吧！》使用的内核逐字节相同。其 SHA-256 为 `f962d3b883d35d5898ffe383f9101452f2af749048df4eeada39f2a609ac8e2d`。遮挡模块另占 1,265 字节。

如有 InkLab，可使用本机已安装的运行时复测。示例使用 `latest`，复现表格时分别将其替换为 `npm-ink-0.21.1` 和 `npm-ink-0.22.0`。生成目录必须是新目录。

```sh
npm run demo -- flight dist/flight
npm run demo -- poses dist/poses
inklab-e2e "$PWD/dist/flight" --scenario flight --runtime latest --no-video --report-dir "$PWD/dist/flight-report"
inklab-e2e "$PWD/dist/poses" --scenario poses --runtime latest --no-video --report-dir "$PWD/dist/poses-report"
node scripts/report.mjs dist/flight-report dist/poses-report
```

[交互步骤](../tests/inklab/flight.mjs) · [固定姿势页面](../tests/inklab/poses.ink) · [截图步骤](../tests/inklab/poses.mjs) · [汇总脚本](../scripts/report.mjs)

如需重新生成首页动画，安装 FFmpeg 后执行 `npm run preview`。循环动画由引擎逐帧渲染，播放速度由 GIF 编码设置。
