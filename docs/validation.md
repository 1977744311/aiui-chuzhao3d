# Measurements · 真机与画面验证

[Charts · 交互图表](https://1977744311.github.io/aiui-chuzhao3d/performance.html) · [Raw data · 原始数据](data/v07) · [Reproduce · 复测](../benchmarks) · [Historical reports · 历史报告](../CHANGELOG.md)

## Displayed FPS · 系统合成帧率

First-generation RG, 480 × 352, green, Wasm, Canvas Boost double buffering. FPS equals the number of Android display intervals divided by their total duration. Compare settings **within a row**.

一代 RG，480 × 352、单绿、Wasm 和 Canvas Boost 双缓冲。用 Android 系统合成间隔数除以总时长。请在**同一行**内比较，应用提交率另计。

### Same app · 同一应用

Three rounds per workload, rotating the starting configuration. Each round includes three windows per configuration. Fixed shading uses full highlights. Auto may simplify small highlights while keeping the selected visibility mode.

每个场景测三轮，交替更换先出场的设置，每轮每种设置取三段。固定画质保留完整高光，自动画质可简化小部件高光，遮挡方式不变。

| Scene · 场景 | Visibility | v0.6 fixed | v0.7 fixed | v0.7 auto |
| --- | --- | ---: | ---: | ---: |
| [Cloud Post · 飞机](data/v07/rg1-plane.json) | depth | 23.07 | 22.35 | 22.67 |
| [Cloud Post · 飞机](data/v07/rg1-contour.json) | contour | 38.92 | 38.89 | 39.03 |
| [Cloud Post · 飞机](data/v07/rg1-painter.json) | painter | 59.35 | 59.35 | 59.56 |
| [Ring Station · 星环](data/v07/rg1-planet.json) | depth | 16.96 | 19.57 | 20.43 |
| [Four models · 四模型轮换](data/v07/rg1-cycle.json) | contour | 30.51 | 32.80 | 31.57 |

Ring Station reuses five fixed latitude bands. Cloud Post has none. These measurements include all SDK changes and run-to-run variation. [Same-pose draw timings](data/v07/rg1-draw.json)

星环有五条固定纬线可复用，飞机没有。差值包含整版改动和运行时波动。[同姿态计时与分析](https://github.com/1977744311/aiui-chuzhao3d/blob/v0.7.0/docs/v0.7.md#同一姿态绘制要多久)

### Separate launches and sustained use · 独立启动与长测

Cloud Post, fixed shading, `depth / contour / painter`. The rested comparison reuses one v0.7 run from the eight launches.

飞机使用固定高光，顺序为逐像素、轮廓采样、中心排序。空闲后对照复用了八轮中的一次 v0.7 记录。

| Test · 条件 | v0.6 | v0.7 |
| --- | ---: | ---: |
| Eight launches · 正反顺序共八轮 | 27.45 / 38.89 / 59.31 | 23.11 / 31.23 / 49.52 |
| ≥3 min idle first · 分别空闲至少三分钟 | 21.86 / 30.15 / 48.07 | 25.06 / 34.51 / 53.33 |
| [Final 6 of 9 min · 九分钟取后六分钟](data/v07/rg1-long.json) | 19.86 / 25.99 / 42.63 | 19.72 / 25.66 / 42.40 |

The long runs were separate. In v0.7, we saw no fall in average CPU frequency leading up to the FPS drop. The cause remains open. [Timeline](https://1977744311.github.io/aiui-chuzhao3d/performance.html?lang=en#transition)

两次长测独立进行。v0.7 首分钟掉帧前未观察到 CPU 平均频率先下降，原因尚未确定。[逐秒曲线](https://1977744311.github.io/aiui-chuzhao3d/performance.html?lang=zh-CN#transition)

<a id="memory"></a>

### Memory · 内存

Reuse scenes. Both tests submitted 648 frames and ended with four seconds idle. The host’s native heap PSS includes other allocations. Different workloads alone cannot establish a leak.

建议复用场景。两组各提交 648 帧，最后静置四秒。宿主原生堆 PSS 包含引擎以外的分配。两组负载不同，单凭这些读数无法判定泄漏。[数据](data/v07/rg1-memory.json) · [曲线](https://1977744311.github.io/aiui-chuzhao3d/performance.html#memory)

| v0.7 · MiB | Start to idle · 全程增量 | After segment 3 · 预热后增量 |
| --- | ---: | ---: |
| Four models, three reused scenes · 三个场景轮换四个模型 | +9.77 | +0.22 |
| Same plane, 18 rebuilds · 同一架飞机重建场景 18 次 | +38.16 | +22.08 |

## Visibility

<a id="四个模型的环绕验证"></a>

![Top row uses center sorting, bottom row uses per-pixel visibility. 上排中心排序，下排逐像素遮挡。](occlusion.png)

Across 4,320 views of four models, independent ray intersections identified the closest opaque part at 739,857 interior samples. Mismatches were **0** for `depth`, **150** for `contour` and **116,799** for `painter`. The test counts 168,003 edge samples separately. Intersecting translucent parts still use center sorting.

四个模型共 4,320 个视角，用独立射线求交核对 739,857 个内部采样点的最近不透明部件。逐像素、轮廓采样、中心排序分别有 **0、150、116,799** 个不符，168,003 个边缘点单列。半透明相交仍按中心排序。

[JS](data/gallery-js.json) · [Wasm](data/gallery-wasm.json) · [RG poses · 真机姿态](data/v07/rg1-poses.json) · [Assembled · 组装](data/v07/flight-0.png) · [Exploded · 拆解](data/v07/flight-1.png) · [Method · 完整方法](https://github.com/1977744311/aiui-chuzhao3d/blob/v0.7.0/docs/validation.md#四个模型的环绕验证)
