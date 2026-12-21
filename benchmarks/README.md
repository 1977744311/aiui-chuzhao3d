# Build and verify · 构建与验证

[Results · 实测](../docs/validation.md) · [Charts · 图表](https://1977744311.github.io/aiui-chuzhao3d/performance.html) · [Data · 数据](../docs/data) · [Full protocol · 完整实验步骤](https://github.com/1977744311/aiui-chuzhao3d/blob/v0.7.0/benchmarks/README.md)

## Local checks · 本地检查

Use Node.js 22+ and Python 3.10+ at the repository root. These commands run without glasses.

在仓库根目录使用 Node.js 22+ 和 Python 3.10+，以下步骤无需眼镜。

```sh
npm ci
npm --prefix tools/glb ci
npm run build:site
npm run check
npm run typecheck
npm test
npm run test:glb
npm run pixels
node scripts/gallery-pixels.mjs
python3 -B tests/capture_test.py
```

`npm run build` rebuilds the engine, playground and performance page. `npm run build:site` also packages the converter and rebuilds the gallery from existing [sample pairs](../tools/glb/study). Edit the [page sources](../examples/web), [converter](../tools/glb/web) and [gallery](../tools/glb/study/gallery). Run `npm start` to preview locally. Append `?lang=en` or `?lang=zh-CN` to override browser language.

`npm run build` 生成引擎、展台和性能页。`npm run build:site` 还会构建工坊，并复用[现有样本](../tools/glb/study/README.zh-CN.md)生成对照页。用 `npm start` 本地预览。可在网址后加 `?lang=zh-CN` 或 `?lang=en` 指定语言。

With the server running, test language switching in Chrome from a second terminal. 启动本地预览后，在另一个终端运行双语交互测试。

```sh
uv run --no-project --with playwright python -B tests/language_browser.py
```

## Recalculate · 离线复算

```sh
python3 -B benchmarks/v07.py
python3 -B benchmarks/v07.py --js | cmp - docs/data/v07/report.js
python3 -B benchmarks/summary.py docs/data/v07/rg1-v07-a.json
python3 -B benchmarks/v06.py
```

`displayGapsNs` records Android display intervals. `appGapsUs` tracks submissions. Divide the number of intervals by total seconds for FPS. P95 is the frame interval at rank `ceil(0.95 × N)`.

`displayGapsNs` 记录系统合成间隔，`appGapsUs` 记录应用提交间隔。FPS 按间隔总数除以总秒数计算。P95 取排序后的第 `ceil(0.95 × N)` 个间隔。

## Three modes on glasses · 三档轮换

1. Generate a fresh app with `npm run demo -- orbit dist/all all`. Install it on an idle, authorized pair of glasses and open its waiting screen. Keep it in the foreground with casting and recording off.
2. Set `SERIAL` to the ADB identifier. The recorder needs Android 12+ Perfetto FrameTimeline. Run the capture below and tap once after `Ready.` appears. Wait for completion before summarizing.

使用 `npm run demo -- orbit dist/all all` 生成新工程。安装到空闲且已授权的眼镜，前台打开等待页，关闭投屏和录屏。需要 Android 12+ 的 Perfetto FrameTimeline。将 `SERIAL` 设为设备的 ADB 标识，启动记录器后等到 `Ready.` 再轻点，采集结束后汇总。

```sh
python3 -B benchmarks/capture.py --serial "$SERIAL" --all --out dist/all.json
python3 -B benchmarks/summary.py dist/all.json
```

[Cloud Post](orbit.ink), 57 parts, 480 × 352, green highlights, Wasm, double buffering, pitch 14°, orbit 60°/s. Rotate painter, contour and depth in ABC / BCA / CAB order. Keep the middle six seconds of each eight-second segment.

「云端邮差」使用 57 件、480 × 352、单绿高光、Wasm 和双缓冲，俯角 14°，每秒环绕 60°。中心排序、轮廓采样、逐像素按 ABC / BCA / CAB 轮换，每段八秒取中间六秒。

[Same-pose timing · 同姿态](https://github.com/1977744311/aiui-chuzhao3d/blob/v0.7.0/benchmarks/README.md#同姿态绘制计时) · [Sustained run · 长测](https://github.com/1977744311/aiui-chuzhao3d/blob/v0.7.0/benchmarks/README.md#连续运行) · [Cache · 内存](https://github.com/1977744311/aiui-chuzhao3d/blob/v0.7.0/benchmarks/README.md#材质图集和换色) · [Targets · 目标](../ROADMAP.md)
