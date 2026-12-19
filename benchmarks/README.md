# 环绕一周的遮挡开销

这组实验每次比较「云端邮差」的两种完整画法。默认对照为中心排序 A 和逐像素 B，也能对照逐像素 A 和轮廓采样 B。中心排序还使用局部近似投影，另外两种画法都计算透视椭圆。三者对遮挡的处理各有差异，速率变化不能理解为同画质的优化倍数。

[页面源代码](orbit.ink) · [记录器](capture.py) · [汇总](summary.py) · [固定姿态的几何验证](../docs/validation.md)

两种模式都用 480 × 352、Wasm、单绿高光、同一份 57 部件模型和 Canvas Boost v0.1.0 双缓冲。每段重新从相同的动画时间开始，相机俯角 14°，每秒转 60°。顺序为 ABBA、BAAB，共 8 段，每段 8 秒，去掉首尾各 1 秒，保留中间一整圈。中途隐藏、回退、日志不全、时钟对不齐或目标进程变化会拒绝本次结果。

## 复测

1. 在仓库根目录执行 `npm run demo -- orbit dist/orbit`。用 AIUI 调试工具把生成的工程装到一副空闲、授权的眼镜上，打开「出招 3D」等待页。
2. 保持页面在前台，关闭录屏、投屏和其他采样工具。下面的记录器需要 Python 3.10+、ADB 和 Android 12+ 的 Perfetto FrameTimeline。把环境变量 `SERIAL` 设置为自己设备的 ADB 序列号。
3. 运行第一条命令，等到命令行显示 `Ready.` 后再轻点一次或按 Enter。全程约 80 秒。记录器只采集，不代替安装、打开和按键。等它完成再运行第二条命令。

```sh
python3 -B benchmarks/capture.py --serial "$SERIAL" --out dist/orbit.json
python3 -B benchmarks/summary.py dist/orbit.json
```

### 对照逐像素和轮廓采样

把第 1 步的生成命令和第 3 步的采集、汇总命令替换为下列三行。按同一顺序操作，安装后在等待页启动采集，再轻点开始。`--contour` 要求 A 为 `depth`、B 为 `contour`，标记与实际模式不匹配会拒绝写入。

```sh
npm run demo -- orbit dist/orbit-contour contour
python3 -B benchmarks/capture.py --serial "$SERIAL" --contour --out dist/orbit-contour.json
python3 -B benchmarks/summary.py dist/orbit-contour.json
```

### 如何读结果

`appGapsUs` 是应用的提交间隔，单位微秒。`displayGapsNs` 是主缓冲图层对应的实际 DisplayFrame 完成时间间隔，单位纳秒。系统合成 FPS 等于有效间隔数量除以总间隔时长，P95 按间隔从小到大取第 `ceil(0.95 × N)` 项。每段和按模式合并的数值都保留。光学显示、动作到光子的延迟和耗电不在本次测量范围内。

[FrameTimeline 解析器](frame_timeline.py)沿用 [Canvas Boost v0.1.0](https://github.com/1977744311/aiui-canvas-boost/blob/v0.1.0/benchmarks/frame_timeline.py)。它只选择目标进程的主缓冲图层，排除被丢弃的帧，按显示令牌去重。BOOTTIME 用跟踪内的时钟快照对齐 MONOTONIC。原始跟踪只在内存中解析，导出的 JSON 不含序列号和日志。

## 无设备检查

```sh
python3 -B tests/capture_test.py
inklab-e2e "$PWD/dist/orbit" --runtime latest --scenario orbit --no-video
```

单元测试使用合成时间线，InkLab 场景检查八段切换和结束状态。眼镜显示性能需要上面的真机采集。
