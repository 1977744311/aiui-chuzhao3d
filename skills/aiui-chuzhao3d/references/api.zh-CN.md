# AIUI Chuzhao3D 接口

[English](api.md) · **简体中文**

[AIUI 示例工程](https://github.com/1977744311/aiui-chuzhao3d/blob/main/examples/aiui/README.zh-CN.md) · [第一帧示例](https://github.com/1977744311/aiui-chuzhao3d/blob/main/README.zh-CN.md#快速接入)

在 AIUI 页面的 `onReady` 中用 `wx.createCanvasContext` 获取画布上下文。为画布设置布局宽高，并让 `createScene` 与画布像素尺寸一致。直绘后调用 `ctx.flush()`。使用 Canvas Boost 时，由它调度和提交画面。

从 `chuzhao3d.js` 导入所需函数。引擎不读取 `wx`，不申请权限。所有距离都使用同一种世界单位，所有角度用度，所有时间用秒。

## 先画一个带表情的头部

```js
import { createScene, createModel, material, createSpring } from './chuzhao3d.js'

const scene = createScene({ width: 480, height: 352 })
const head = createModel()
const turn = createSpring()
const jade = material({
  color: '#288a4d', edge: '#40ff5e', lineWidth: 2, shine: '#40ff5e',
  tones: ['#40ff5e', '#259238', '#092b10', '#238e35']
})
head.ellipsoid({
  center: [0, 0, 0], radii: [77, 68, 66], material: jade,
  surface(s) {
    for (const side of [-1, 1]) {
      s.decal(side * 23, 8, c => {
        c.fillStyle = '#000000'
        c.beginPath()
        c.ellipse(0, 0, 6, 10, 0, 0, 2 * Math.PI)
        c.fill()
      })
    }
    s.stroke([[-12,-8], [0,-14], [12,-8]], { color: '#000000', width: 3 })
    s.band(-39, { color: '#40ff5e', width: 2 })
  }
})
const ear = head.ellipsoid({ center: [39,64,0], radii:[13,32,11], tilt:15, material:jade })

function draw(ctx, dt, seconds) {
  ear.shape([13,32,11], 15 + 6 * Math.sin(seconds * 2))
  head.setPose({ yaw: turn.step(47 * Math.sin(seconds), dt) })
  scene.draw(ctx, { pitch: 7 }, [head])
}
```

把 `draw` 交给已有渲染循环。使用 Canvas Boost 时直接调用 `loop.start(draw)`。单帧调试可手动执行 `draw(ctx, 0, 0)`，在 AIUI 页面上下文上再执行一次 `ctx.flush()`。浏览器的 2D 上下文无需提交。

## 创建场景

`createScene(options = {})` 创建独立工作区。需要变更视口或光源时重新创建场景，模型可以复用。

| 选项 | 默认值 | 含义 |
| --- | --- | --- |
| `width`、`height` | 480、352 | 画布的实际像素尺寸，用于投影和屏幕裁剪 |
| `cx`、`cy` | 画布中心 | 相机注视点在画布上的位置 |
| `near` | 24 | 深度小于此值的部件按中心剔除 |
| `light` | `[-0.5, 0.78, -0.45]` | 世界空间中朝向光源的非零向量 |
| `visibility` | `'depth'` | 逐像素判断不透明部件遮挡。可选 `'contour'` 做轮廓采样，`'painter'` 按中心深度排序 |
| `quality` | `'gloss'` | 高光渐变。选 `'flat'` 改用八级明暗色，选 `'auto'` 随负载简化小部件着色 |
| `targetFPS` | 25 / 40 / 60 | 分别对应 `depth`、`contour`、`painter`。可设 1 到 240 的有限数值，仅供自动画质估算时间预算 |
| `backend` | `'auto'` | 优先 Wasm。选 `'js'` 禁用 Wasm，选 `'wasm'` 在初始化失败时抛错 |
| `materialCache` | `true` | 在支持的 Ink 宿主上为小型不透明高光椭球复用材质图集。设为 `false` 保持矢量材质 |
| `reuse` | `true` | 480 × 352 及更小视口的 Wasm 场景可借用已释放的同规格工作区。设为 `false` 可隔离本次分配 |

图集只在 Wasm 高光路径上用于部分小椭球，需要离屏 Canvas、ImageBitmap、Path2D 和图像绘制支持。图集未就绪时继续绘制矢量材质。它复用渐变、高光和部分描边，轮廓亮边可能略有变化。相机、姿态、遮挡和贴花仍逐帧计算。使用同一个 SDK 实例的场景共享图集，最后一个参与缓存的场景释放时会关闭支持 `close()` 的位图。`materialCache` 和 `reuse` 分别控制材质图集与空闲 Wasm 工作区。

同一组色阶、描边色和高光色可共用图集，线宽由绘制时选择。最多保留 7 张含描边的图集和 16 张仅含光照的窄图集，后者按矢量路径描边。快照合计上限为 528,384 像素，按 RGBA8 约 2.02 MiB，另计两个工作画布、异步结果与宿主开销。满额后优先回收长时间未用的项，两次替换至少相隔 8 次参与缓存的绘制。无可用项时继续用矢量绘制。

`scene.getMaterialCacheStats()` 返回共享池的计数快照。没有加入图集池或场景已释放时返回 `null`。`entries` 包含在建和已回退的槽位，`pending` 表示有快照在生成，`built` 和 `evicted` 统计累计成功生成与回收数。`eligible` 是进入图集查询的部件次数，`hits` 是实际使用已就绪位图的次数。比较两次快照的增量可估算这段时间的命中率，分母为 0 时跳过。

`scene.dispose()` 释放场景对缓冲区的引用，允许重复调用。释放后 `scene.disposed` 为真，`draw` 和 `project` 均会报错。请在绘制回调外调用。每个 SDK 实例最多保留一个空闲投影器和两个空闲深度工作区，各模式一个。原生数组在再次使用前清空或覆盖，空闲工作区不持有页面画布、模型和绘制回调。调用导出的 `clearSceneCache()` 丢弃空闲引用，不影响仍在使用的场景。底层释放时间由宿主决定。

每个画布只创建一个 Canvas Boost 渲染器。隐藏页面时 `pause()`，恢复时 `resume()`，卸载时先 `destroy()` 再释放场景。共享模块中的空闲区可由最终所有者统一清理。

`scene.backend` 是当前可用的计算路径。`scene.visibility` 是选定的遮挡方式。每帧以 `scene.draw(ctx, camera, models, quality?)` 的返回值为准。画布需要支持标准路径、`ellipse`、变换和状态栈。逐像素模式还会用到 `rect` 和 `clip`，轮廓采样需要 `moveTo`、`lineTo`、`closePath` 和标准非零环绕裁剪。没有径向渐变时用平涂。引擎按像素坐标设置变换，绘制结束后恢复样式和变换。当前路径不属于 Canvas 状态栈，在调用前后分别结束或新建路径。

| 结果字段 | 说明 |
| --- | --- |
| `backend`、`visibility`、`quality` | 计算路径、遮挡方式和材质模式 |
| `fallback` | `null` 正常，`'unavailable'` 初始化失败，`'groups'` 超过 8 个非空模型，`'parts'` 超过当前容量，默认 144，可选 1,024 |
| `submitted`、`drawn`、`culled` | 送入、实际绘制和剔除的部件数，不代表 Canvas 命令数或帧率 |
| `packed` | 中心排序模式用紧凑平涂数据绘制的部件数。空间不足时仍在 Wasm 路径上逐件提交 |
| `auto` | 仅在自动着色时提供，包含本帧 `level`、简化部件数 `simplified`、目标 `targetFPS` 和本次绘制耗时 `drawMs` |

`createScene({capacity:1024})` 选择扩展队列。默认 144 件的投影内存为 1 页，扩展队列为 7 页，每页 64 KiB。深度工作区和画布另计。超过 Wasm 容量时整帧走 JS，即使在初始化时选择了 `'wasm'`。这保留了不同模型之间的遮挡顺序。不要在同一个场景的绘制回调中递归调用 `draw`。

### 自动画质

```js
const scene = createScene({visibility:'depth', quality:'auto', targetFPS:25})
// 在应用自己的逐帧回调中调用
const stats = scene.draw(ctx, camera, models)
const detail = stats.auto?.level
```

自动模式从 `full` 开始。连续约 1.5 秒超出预算且绘制本身占用较多时间时，先进入 `balanced`，再按需进入 `economy`。两档分别将投影长半轴小于 12、24 个画布像素的不透明普通部件改用平涂。保留轮廓与描边、带 `surface` 的部件和半透明部件，不改变遮挡方式、部件数、分辨率或动画时间。贴花回调仍按原规则执行。

持续有余量至少 8 秒后逐级恢复。恢复后很快再降档会延后下一次恢复，避免来回闪烁。每个场景独立计时。切换模型时可在帧外调用 `scene.resetQuality()` 立即恢复完整画质。长暂停、时钟回拨或显式传入固定画质也会重置估算。第 4 个参数覆盖场景设置，固定传 `'gloss'` 会关闭该帧的自动调节。画布没有渐变时直接返回 `quality:'flat'`，没有 `auto` 字段。

应用继续负责调度和提交。`drawMs` 只计引擎绘制调用，未计入后续的 `flush()`、系统合成和显示等待。实际显示帧率可能低于目标。固定画质的对照测试应单独记录。

## 相机与坐标

默认相机从负 Z 看向原点，X 向右，Y 向上，Z 向里。模型局部坐标与世界坐标使用相同方向。正视时物体越靠近相机，投影越大。

- `camera` 默认是 `{ target:[0,0,0], yaw:0, pitch:0, roll:0, distance:560, zoom:1 }`。正 `yaw` 让相机向负 X 侧环绕，正 `pitch` 从上往下看，`roll` 让画面绕中心旋转。
- 焦距等于 `distance * zoom`。注视点附近的一个世界单位约等于 `zoom` 个像素。只改 `distance` 可以调透视强弱，改 `zoom` 可以推近或拉远画面。
- `lerpCamera(from, to, t)` 对 `yaw` 走最短弧，对距离做几何插值，`t` 限定在 0 到 1。
- `scene.project(camera, [[x,y,z], ...])` 返回同次序的 `{x,y,s,zc}` 或 `null`。其中 `s` 是该深度处的缩放，`zc` 是沿相机前向轴的深度。只剔除近裁面以内的点，屏幕外仍会给出坐标。每批至多 256 个点，更长的列表自动分批。

## 模型与部件

`createModel(pose = {})` 创建一组共用变换的部件。用 `model.setPose(change)` 合并更新，`model.count` 读取部件数。只在初始化时添加部件，逐帧更新已有句柄。

| 姿势字段 | 默认值 | 行为 |
| --- | --- | --- |
| `stretch` | `[1,1]` | 水平 X 和 Z、垂直 Y 两个缩放系数 |
| `lean` | 0 | 在 XY 平面倾斜，正角度向右 |
| `spin`、`pivot` | 0、0 | 围绕高度 `pivot` 在 XY 平面旋转 |
| `shift` | `[0,0]` | 在模型局部平移 X、Y |
| `yaw`、`scale` | 0、1 | 绕 Y 轴转向，再统一缩放 |
| `position` | `[0,0,0]` | 最后平移到世界坐标 |
| `breath` | 1 | 只对标了 `breathe:true` 的部件缩放半轴，中心不动 |

`model.ellipsoid({ center, radii, tilt, splay, ...style })` 的三个半径依次对应 X、Y、Z，默认是原点处的单位球。先在 XY 平面转 `tilt`，再绕 X 轴转 `splay`。半径和缩放系数都应大于 0。

`model.segment({ from, to, radius, ...style })` 在两个不同端点之间画一枚长椭球。长轴沿端点连线，另外两轴的半径都是 `radius`。可用于手臂、支架或桨叶。

两者都会返回部件句柄。调用 `part.move(center)`、`part.shape(radii, tilt = 0, splay = 0)`、`part.endpoints(from, to, radius)` 或 `part.paint(material)` 原地更新并返回该句柄。不要直接修改内部数组。

### 材质与遮挡

- 可传 `color:'#ff5537'`，或把 `material({ color, tones, edge, lineWidth, opacity, shine })` 的结果传给多个部件。两项都给时优先用 `material`。颜色写成六位十六进制。可指定四个色阶，依次为亮面、中间色、暗面和反光。默认描边宽度 1.6，可设为 0。`opacity` 为 0 到 1。`shine` 可传颜色或 `false`。
- `bias` 是对排序深度的加数。正值更靠后，负值更靠前。深度相同时按传入顺序画。它不改变投影和近裁面判定，不能把被挡住的部件强制画到前面。
- 默认的 `depth` 从椭球方程计算透视轮廓，在每个像素中心测试最近的不透明表面。在 480 × 352 下，144 件队列对应的 Wasm 深度工作区为 1,088 KiB，扩展队列为 1,152 KiB，JS 的深度与区间数组约 1.94 MiB。投影、宿主和画布另计。视口每边最多 16,384 像素，总计最多 16,777,216 像素。
- `contour` 保留透视轮廓、材质和贴花，每 5 × 3 像素取一次深度样本。在相邻样本遮挡关系变化的位置二分三次，用闭合曲线的折线近似来裁剪。480 × 352 时使用 96 × 118 个采样点，144 件队列下 JS 数组初始约 0.42 MiB，Wasm 轮廓工作区为 384 KiB，扩展队列下 Wasm 轮廓工作区为 448 KiB。薄片、细缝和小部件可能漏判，尤其在远景或低分辨率下。请先与 `depth` 对照检查，再用目标设备测量帧率。
- `painter` 近似投影半轴并按中心排序，不分配深度数组。适用于固定机位、不相交的简单部件。转到背面或长部件交叉时可能出现前后颠倒。
- 在 `depth` 和 `contour` 下，透明部件读取不透明深度，彼此仍按中心排序。半透明对象相交、轮廓抗锯齿和描边属于近似处理。避免让相机穿入模型。部件中心到达近裁面外会整体剔除，穿过相机所在平面的椭球也会跳过。

### 曲面绘制

部件的 `surface(s)` 在该部件着色后同步运行。工具只在本次回调内有效。局部方位角 0° 朝负 Z，90° 朝正 X。仰角向上为正，限制在 −90° 到 90° 的开区间。

- `s.decal(az, el, (ctx, scale) => {})` 把原点放在贴花中心，局部 X 向右、Y 向下。绘制回调使用局部单位，保留当前 `globalAlpha` 可以让边缘渐隐。背向镜头时不调用并返回 `false`。
- `s.stroke([[az, el], ...], { color, width, lift })` 沿曲面采样，跨过背面时断开。默认 `lift:1.01`，线宽默认 1.5。
- `s.band(el, { color, width, lift, steps })` 绘制纬线，默认 36 段，支持 6 到 1024 段。Wasm 对 6 到 255 段的固定纬线复用局部采样方向，每个投影器最多 8 组，数组合计最多 48 KiB。更长的纬线仍按块计算，`s.stroke` 每帧读取传入的点。
- 贴花是小范围切平面近似。`depth` 和 `contour` 会把贴花裁到当前椭球的可见轮廓，不能把大图自动弯曲贴合整个表面。需要改变带贴花部件的尺寸时调用 `shape`，不要与 `breathe:true` 组合。

## 动画

- `createSpring(initial = 0, { stiffness:240, damping:22 })` 创建一个标量通道。调用 `step(target, dt)` 获取当前值，`kick(deltaVelocity)` 施加冲量，`reset(value?)` 清空速度。也可读取 `value` 和 `velocity`。每个子步最长 1/120 秒，单次最多追赶 0.1 秒。
- `sampleTrack([[秒, 值, 缓动名], ...], seconds, loop = false)` 在严格递增的时间点间插值。缓动名写在目标关键帧。循环时按首尾时间差取模。
- `ease(name, t)` 支持 `lin`、`io`、`in`、`out`、`snap`、`back`、`soft`、`whip`、`step`。未指定的曲线使用 `io`。

游戏计时应独立于动画弹簧。要求固定姿势复测时用绝对秒数和固定镜头，或按同一时间步序列重放弹簧。

## 命名装配

从 v0.4.0 起，`createAssembly(asset)` 接受 [编译后的模型](authoring.zh-CN.md)。用 `group(id)` 和 `part(id)` 按名访问，未找到时返回 undefined。`sample(seconds)` 更新有动画的通道，`snapshot()` 返回独立的世界坐标快照。每项含名称、组、中心、三根半轴、底色、透明度和标记状态。快照用于编辑和导出，会分配新数组。

`rig.draw(ctx,scene,camera,seconds,quality)` 先更新动作再绘制，返回普通帧统计。画面有多个装配时，先分别调用 `sample`，再将各个 `models` 数组合并，一次调用 `scene.draw`，让它们共享同一份深度数据。

`model.ellipsoid({center,axes})` 和 `part.axes(axes)` 接受三根非零、相互垂直的局部半轴。轴向量包含尺寸。创建时与 `radii`、`tilt` 和 `splay` 互斥。

## GLB 颗粒模型

[桌面转换工具](glb.zh-CN.md)将普通 GLB 变成 `toon.js`。播放器读取转换后的数据。模型包含椭球、颜色场、关节绑定和平移旋转等轨道。

```js
import { createToonPlayer } from './chuzhao3d.js'
import data from './toon.js'

const p = createToonPlayer(data, {width:480, height:352})
const clip = p.clips.length ? 0 : -1
export function draw(ctx, time) {
  return p.draw(ctx, {clip, time, clear:true, detail:'grain',
    camera:{yaw:-20, pitch:8, distance:840, zoom:1.25}})
}
export function unload() { p.dispose() }
```

- `createToonPlayer(data, options)` 接受 `width`、`height`、`cx`、`cy`、`backend`、`visibility`。上限 1,024 个椭球和 4,194,304 个画布像素。曲面颜色使用 `depth`。不透明的转换模型用独立的 Wasm 光栅器或 JS 后备路径，按像素选择最近的椭球，输出图像到 Canvas。透明与表面标记会走常规场景路径。
- `clips` 列出名称和秒数。`clip` 可用整数索引或名称，`-1` 为初始姿态。`time` 以秒计，默认循环，`loop:false` 截止到动作终点。`detail` 支持 `'plain'` 底色与 `'grain'` 曲面颜色。状态按每次传入的时间直接求值。
- `clear:true` 输出完整画面，使用 `createImageData` 和 `putImageData`。默认保留现有背景，需要 `getImageData` 和 `putImageData`。默认不会替调用方擦除上一帧。`mono:true` 在不透明像素路径中将输出转成单绿。
- `workspaceBytes` 为 Wasm 颗粒工作区大小，其余路径为 0，不能用作进程内存。`dispose()` 释放播放器引用。`scene.projectEllipsoids(camera, models, out)` 可向长度至少为 `16 + 22 × 部件数` 的 `Float64Array` 写入相机和可见投影，返回投影条数。缓冲布局见 [实现](https://github.com/1977744311/aiui-chuzhao3d/blob/main/src/index.js)。
