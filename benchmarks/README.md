# 环绕一周的遮挡开销

[v0.7.0 一代 RG 实测](../docs/v0.7.md)、[v0.6.0 同机对比、持续帧率与内存](../docs/v0.6.md)和 [v0.3.0 的历史记录](../docs/v0.3.md)使用同一份「云端邮差」。可以交替测三档，也可单独配对测量。默认对照为中心排序 A 和逐像素 B，也能对照逐像素 A 和轮廓采样 B。中心排序还使用局部近似投影，另外两种画法都计算透视椭圆。三者对遮挡的处理各有差异，速率变化不能理解为同画质的优化倍数。

[页面源代码](orbit.ink) · [记录器](capture.py) · [汇总](summary.py) · [固定姿态的几何验证](../docs/validation.md)

所有模式都用 480 × 352、Wasm、单绿高光、同一份 57 部件模型和 Canvas Boost v0.1.0 双缓冲。每段重新从相同的动画时间开始，相机俯角 14°，每秒转 60°。双档顺序为 ABBA、BAAB，共 8 段。三档顺序为 ABC、BCA、CAB，共 9 段，每段 8 秒，去掉首尾各 1 秒，保留中间一整圈。中途隐藏、回退、日志不全、时钟对不齐或目标进程变化会拒绝本次结果。

## 离线复算 v0.7.0

[一代 RG 的测试记录](../docs/v0.7.md)附带[相对帧间隔与匿名内存序列](../docs/data/v07)。使用 Python 3.10 或更高版本，无需连接眼镜。

```sh
python3 -B benchmarks/v07.py
python3 -B benchmarks/v07.py --js | cmp - docs/data/v07/report.js
python3 -B benchmarks/summary.py docs/data/v07/rg1-v07-a.json
```

第一条命令汇总两版飞机、两版高光与新版自动画质的交叉对照、九分钟连续运行与内存。第二条核对[交互图表](../docs/performance.html)使用的数值，第三条列出连续对照中新版第一轮的每段结果。汇总使用总间隔数除以总时长，P95 取排序后向上取整的第 95 百分位。自动画质的目标和显示帧率分开记录。

## 离线复算 v0.6.0

在仓库根目录用 Python 3.10 或以上版本运行以下命令。第一条汇总两代短测、长测和内存，第二条列出二代九段的提交速率、合成帧率和 P95。无需连接眼镜。

```sh
python3 -B benchmarks/v06.py
python3 -B benchmarks/summary.py docs/data/v06/rg2-v06.json
```

## 复测

1. 在仓库根目录执行 `npm run demo -- orbit dist/orbit`。用 AIUI 调试工具把生成的工程装到一副空闲、授权的眼镜上，打开「出招 3D」等待页。
2. 保持页面在前台，关闭录屏、投屏和其他采样工具。下面的记录器需要 Python 3.10+、ADB 和 Android 12+ 的 Perfetto FrameTimeline。把环境变量 `SERIAL` 设置为自己设备的 ADB 序列号。
3. 运行第一条命令，等到命令行显示 `Ready.` 后再轻点一次或按 Enter。全程约 80 秒。记录器只采集，不代替安装、打开和按键。等它完成再运行第二条命令。

```sh
python3 -B benchmarks/capture.py --serial "$SERIAL" --out dist/orbit.json
python3 -B benchmarks/summary.py dist/orbit.json
```

### 三档轮换

把第 1 步换成下方第一条命令，安装并打开等待页。按上面的流程在 `Ready.` 后启动。九段轮换约需 90 秒。A、B、C 依次对应中心排序、轮廓采样、逐像素，每档在每个位置恰好出现一次。记录器会校验顺序和模式。汇总末尾按系统合成帧率计算距离 [25、40、60 FPS 目标](../ROADMAP.md#当前性能目标)的差值和平均帧间隔。

```sh
npm run demo -- orbit dist/all all
python3 -B benchmarks/capture.py --serial "$SERIAL" --all --out dist/all.json
python3 -B benchmarks/summary.py dist/all.json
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

## v0.7.0 的额外对照

### 固定画质和自动画质

先取出 v0.6.0 的原始模块，再生成单个版本对照工程。目录必须是新的。完成安装并打开页面后启动采集，看到 `Ready.` 再轻点一次。

```sh
mkdir -p dist
git show v0.6.0:chuzhao3d.js > dist/baseline-v06.js
node benchmarks/versions.mjs dist/baseline-v06.js dist/planet-a planet depth 25 baseline
python3 -B benchmarks/capture.py --serial "$SERIAL" --versions --first baseline --out dist/planet-a.json
```

每轮含三个独立模块和场景。`baseline` 运行 v0.6.0 高光，`fixed` 运行 v0.7.0 高光，`auto` 运行 v0.7.0 自动画质。每轮按 ABC、BCA、CAB 的位置顺序绘制九段。把生成器最后一个参数和采集器的 `--first` 同步换为 `fixed`、`auto`，各生成新工程并重新采集。这样每种设置都在每个时间位置出现一次。飞机组分别用 `plane depth 25`、`plane contour 40`、`plane painter 60`。四模型组把 `planet depth 25` 换成 `cycle contour 40`，每段依次绘制飞机、小狐、巡游车和星环各约 2 秒。

应用提交与系统显示均取每段中间 6 秒。画质计数覆盖整段，包括双缓冲最后一次尚未提交的绘制。材质命中和生成次数是单轮内每个模块的累计计数。计算总命中率时，每轮每个模块只取最后一次快照。旧版无此接口。

### 同姿态绘制计时

准备 v0.6.0 原始模块并安装本仓库的开发依赖。以下脚本在临时目录分别应用[实验 C](../docs/data/v07/lean.patch)和[实验 D](../docs/data/v07/fast.patch)，验证四个模块和计时页的 SHA-256，生成独立的 AIUI 工程。发布模块和工作区的源代码保持原样。

```sh
mkdir -p dist
git show v0.6.0:chuzhao3d.js > dist/baseline-v06.js
node benchmarks/interleave.mjs dist/baseline-v06.js dist/interleave
```

打开页面后约 6.5 秒自动开始，约 96 秒完成。按 4 秒一块，用相同的姿态分别绘制四帧后才进入新的一组。顺序为 ABCD、BDAC、DCBA、CADB。每两块切换一次遮挡模式。计时结束后输出 24 条 `CZ3D_MEAS inframe`，最后标记为 `CZ3D_TEST inframe DONE 24`。每行的字段与[原始计时](../docs/data/v07/rg1-draw.json)中的 `columns` 一致，最后四列是每块内各实现的总绘制耗时，单位微秒。

### 连续运行

生成 `hold` 工程并安装，打开该页后执行第二条命令。看到 `Ready.` 再轻点一次。使用一个渲染器和三个场景，每分钟切换一次遮挡方式，九分钟内不中断动画时钟。每分钟中间取 54 秒，整段停顿统计保留切换瞬间。每个阶段开始时采样宿主原生堆等状态。加 `--no-sample` 可关闭运行中的读数，需单独标注采集条件。

```sh
npm run demo -- hold dist/hold
python3 -B benchmarks/hold.py --serial "$SERIAL" --out dist/hold.json
```

要诊断频率变化，可在第二条命令中加 `--clocks`。该选项通过一条只读连接约每秒获取 `policy0` 各频率档的驻留计数和可用的 CPU 温度，并在每分钟约第 57.45 秒读取一次 SurfaceFlinger 的显示状态。它与 `--no-sample` 互斥。显示状态是瞬间快照，额外采样可能影响结果。

- `clock_samples.py` 用十个阶段标记的接收偏移中位数对齐时钟。保留相邻样本相距 0.85 到 1.15 秒、单次读取往返不超过 150 ms、频率计数有效且显示事件完整的窗口。
- 计算窗口内 [CPU 频率](https://docs.kernel.org/cpu-freq/cpufreq-stats.html)时，以各频率档驻留时间的增量为权重。该值覆盖整组 CPU，受其他工作和空闲时间影响。策略上限不可读时保留空值。系统渲染频率单独列出。
- `clocks.rows` 每行依次为相对开始时间、窗口长度（毫秒）、CPU 均频（MHz）、窗口末最高 CPU 测温点读数（毫摄氏度）、显示间隔数和间隔总时长（纳秒）。采集失败的窗口不插值。

### 材质图集和换色

退出上一次测试页面，按下列两组分别生成并打开工程。记录器会主动发出 18 次 Enter。确认眼镜空闲、测试页已就绪，运行期间保持前台。每段提交 36 帧，暂停约 0.65 秒后读取一次宿主内存，末段再静置 4 秒。

```sh
npm run demo -- soak dist/cycle cycle
python3 -B benchmarks/soak.py --serial "$SERIAL" --out dist/cycle.json
npm run demo -- soak dist/palette palette
python3 -B benchmarks/soak.py --serial "$SERIAL" --palette --out dist/palette.json
```

`cycle` 复用三种遮挡场景，每段切换模型。旧版用同一工程只替换 `chuzhao3d.js`。`palette` 每段更换 36 个球的配色，共 648 种，验证超过图集容量时的回收。宿主原生堆 PSS 会随共享进程、异步资源与系统回收而变化。

### 与旧版对比画面

在装好开发依赖的仓库根目录运行。取出可信的 v0.6.0 源码后，用同一套桌面 Canvas 渲染新旧版。输出到新文件即可与[本次结果](../docs/data/v07/version-pixels.json)核对。

```sh
mkdir -p dist/v06-source
git archive v0.6.0 | tar -x -C dist/v06-source
node --expose-gc benchmarks/version-pixels.mjs dist/v06-source > dist/version-pixels.json
```

矢量组要求每个像素相同。模拟图集组分别统计发生变化的画面、像素数和任一 RGBA 通道相差超过 24 的像素数。该组不测眼镜的实际光学效果。

## 无设备检查

```sh
python3 -B tests/capture_test.py
inklab-e2e "$PWD/dist/orbit" --runtime latest --scenario orbit --no-video
```

单元测试使用合成时间线，InkLab 场景检查生成工程对应的八段或九段切换和结束状态。眼镜显示性能需要上面的真机采集。

## 内存对照

每个工程运行 6 轮。每轮依次使用中心排序、轮廓采样和逐像素模式，每段提交 36 帧后释放场景。以下三条命令分别生成禁用复用、仅复用 Wasm 工作区、同时复用渲染器的工程。

```sh
npm run demo -- soak dist/fresh fresh
npm run demo -- soak dist/pool
npm run demo -- soak dist/reuse reuse
```

一次只在空闲授权的眼镜上打开其中一个新工程，停留在等待页。执行下方命令时为每个工程填写不同的输出路径。[采集脚本](soak.py)会向前台页面发送 18 次 Enter 键，核对页面标记、焦点和宿主 PID，采集 Android 的 `dumpsys meminfo -s`。总 PSS 较开始增加超过 64 MiB 时中断测试。

```sh
python3 -B benchmarks/soak.py --serial "$SERIAL" --out dist/reuse.json
```

## 四页真机测试包

要复现历史数据，请在相应标签的独立检出目录里运行。

在仓库根目录执行以下命令。生成器只在本地创建目录。安装和切换页面仍由调试工具负责。四页使用同一模型、同一版 SDK 和 Canvas Boost。各项检查按顺序进行，合成帧率采集时不截屏、不运行诊断。

```sh
node benchmarks/suite.mjs dist/suite
```

| 页面 | 操作与产物 |
| --- | --- |
| `pages/orbit/index` | 先启动上面的 `--contour` 记录器，再轻点开始。输出 8 段间隔。 |
| `pages/profile/index` | 进入后自动绘制 60 帧，等待 `CZ3D_DIAG DONE 60`。用下面的命令取出本轮数字。 |
| `pages/poses/index` | 按[固定姿势](../tests/poses.js)依次展示 32 张画面。等待每个 `CZ3D_POSE` 标记和画面稳定后截屏，按 Enter 前进。每四张比较整屏 PNG 的 SHA-256。 |
| `pages/index/index` | 观察初始画面，依次输入 Enter、上、Enter、下。核对 `CZ3D_VIEW` 中的拆解开关、目标方位、计算路径和部件数。 |

[生成脚本](suite.mjs)只给[诊断页](profile.ink)生成单独的 `diag.js` 和模型导入。其他三页使用原版 `chuzhao3d.js`。诊断页用直接绘制和显式 `flush()`，每次间隔约 42 ms 再发起下一帧。计时会增加开销，不能用 1000 除以耗时来代替系统合成帧率。

```sh
adb -s "$SERIAL" logcat -d -s Ink:I | node benchmarks/profile.mjs --extract > dist/profile.json
node benchmarks/profile.mjs dist/profile.json
```

前 30 帧使用 Wasm，后 30 帧使用 JS。每组 10 帧，依次为逐像素、轮廓采样、中心排序。相邻机位相差 36°，动画时间从 0 到 1.8 秒。汇总丢弃每组首帧，其他 9 帧取算术平均。

原始数组依次保存序号、`draw`、`flush`、`clear`、`setup`、`project`、`scan`、`clip`、`paint`、`masks`、`pathOps` 和两个保留零值。耗时单位为毫秒。`draw` 覆盖模型更新与绘制，不含 `flush`。`setup` 是场景准备和投影队列。JS 逐件运行，`clear` 计入 `setup`。当前的 Wasm 批处理在第一批内清空深度缓冲，这部分耗时计入 `scan`，`clear` 记为零。`project` 单列投影的额外准备，`scan` 包含深度测试、轮廓追踪和批量交换数据，`clip` 是创建遮挡裁剪路径的时间，`paint` 包括着色与贴花。各项并非互斥或穷尽。`masks` 是发生部分裁剪的部件数，`pathOps` 是逐像素裁剪矩形数或轮廓顶点数。

## 颗粒椭球动画

[v0.5.0 实测](../docs/v0.5.md#眼镜显示帧率)使用公开的 Fox 和 RobotExpressive，分别为 454 与 1,024 件。先按[样本复测步骤](../tools/glb/study/README.md)生成 `dist/study`，再生成单绿示例。SDK、椭球数和轨道来自同一个转换版本。

```sh
npm run toon-demo -- dist/study/Fox/toon.json dist/fox
npm run toon-demo -- dist/study/RobotExpressive/toon.json dist/robot
npm run toon-demo -- dist/study/RobotExpressive/toon.json dist/robot-small grain depth --half
inklab-e2e "$PWD/dist/fox" --scenario toon --runtime latest --no-video --report-dir "$PWD/dist/fox-report"
```

每次只打开一份示例，确认前台是对应的测试应用。保持第一段动作，等待画面稳定。在获得使用授权且空闲的目标设备上运行下列命令，记录期间不操作镜头或切换动作。

```sh
python3 -B benchmarks/mesh.py --serial "$DEVICE" --kind toon --out dist/fox-fps.json
python3 -B benchmarks/mesh.py --report docs/data/v05/rg1-fox.json
python3 -B benchmarks/mesh.py --report docs/data/v05/rg1-robot.json
python3 -B benchmarks/mesh.py --report docs/data/v05/rg1-robot-half.json
```

记录器核对前台、进程、动作与相机，再按系统合成时间计算 FPS。`--half` 使两个画布尺寸各减半。桌面渲染耗时、InkLab 测试步数和真机 FPS 分别报告。条目中的截图在计时结束后采集。
