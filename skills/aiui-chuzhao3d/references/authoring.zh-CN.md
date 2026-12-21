# 用 Agent 编辑和检查 Chuzhao3D 模型

[English](authoring.md) · **简体中文**

在电脑上用 Node.js 22 或以上运行。下文的 `TOOL` 是这个 Skill 自带的 `scripts/author.mjs`，仓库根目录也可使用 `npm run author --`。所有写命令都要求新的目标文件。读取校验、约束检查和导出不需要第三方依赖。

## 从带动作的轮组开始

```sh
TOOL=skills/aiui-chuzhao3d/scripts/author.mjs
node "$TOOL" example wheel.json
node "$TOOL" check wheel.json --strict
node "$TOOL" checkpoint wheel.json approved.json
printf '%s\n' '[{"op":"param","id":"radius","value":41},{"op":"param","id":"capColor","value":"#ff754e"}]' > changes.json
node "$TOOL" edit wheel.json changes.json wheel-v2.json
node "$TOOL" check wheel-v2.json --rate 24
node "$TOOL" build wheel-v2.json wheel.js
node "$TOOL" rollback approved.json restored.json
```

`revision` 是 JSON 内容的 SHA-256 摘要，写入预览报告和模型 JS 文件头。编辑前可把上次返回的摘要传入 `--revision`，源文件变化就停止写入。先把编辑写成一个操作数组。全部结构校验成功后才写新文件。几何问题在 `check` 阶段报告。回滚会从指定检查点恢复一个新文件。核对预览、检查和模型输出使用同一个版本。

最小项目示例

```json
{
  "format": "chuzhao3d/1",
  "name": "灯球",
  "params": {"width": 12, "accent": "#f79630"},
  "groups": [{
    "id": "lamp",
    "parts": [
      {"id":"body", "center":[0,0,0], "radii":["$width",18,12], "color":"$accent"},
      {"id":"handle", "kind":"segment", "from":[0,17,0], "to":[0,35,0], "radius":3}
    ],
    "tracks": [{"channel":"lean","keys":[[0,-12],[1,12,"io"],[2,-12,"io"]],"loop":true}]
  }],
  "constraints":[{"type":"allow","a":"body","b":"handle"}]
}
```

- 组名、部件名分别在全模型中唯一。可使用中文、字母、数字、点、短横线和下划线，以文字、数字或下划线开头。参数值支持有限数和六位十六进制颜色，使用 `"$参数名"` 整值引用。源文件只含数据。
- 组的 `pose` 对应 SDK 姿态。关键帧可控制位置 `x/y/z` 和 `yaw/lean/spin/scale/breath`。位置使用绝对值，角度用度，时间用秒。每组每个通道只写一次。基础关节可用独立组和 `pivot` 表示。此版本没有骨骼蒙皮。
- 默认部件为椭球。大小和方向用 `radii`、`tilt`、`splay`，也可用正交的三根半轴 `axes`。每根轴向量的长度就是相应半径。连杆用 `kind: "segment"`。材料可选 `color` 或 [material](api.zh-CN.md)。圆形标记 `marks` 中的每项包括 `at: [方位角, 仰角]`、`radius` 和 `color`，与动态呼吸互斥。
- `param` 修改或新增参数，`set` 浅合并指定部件字段，值为 null 时删除字段。`rename` 同步修改规则引用，`remove` 删除部件。`pose` 合并组姿态，`tracks` 替换整组动画。以上用 `id` 选目标、`value` 提供新值。`addGroup`、`addPart`、`addRule` 各接收一项 `value`，添加部件时另给 `group`。用 `rules` 替换整个约束数组。删除时要在同批清理失效引用。
- 需要在同一进程多轮改动时，从 `scripts/project.mjs` 引入 `Project`。使用 `checkpoint(name)`、`edit(operations, expectedRevision)`、`snapshot()` 和 `rollback(name)`。从 `scripts/inspect.mjs` 引入 `inspect`，把当前快照传给它。

## 正确解读检查报告

每条规则都用 `a`、`b` 指定一对部件。按时间采样后合并相同问题，输出峰值时刻、出现次数和 `suggestion` 修复提示。计算使用当前姿态下的世界坐标。

| 规则 | 表示什么 |
|---|---|
| `allow` | 两件可有意相交，免除未审阅重叠提醒 |
| `separate` | 不允许体积穿插，允许刚好接触 |
| `contact` | 两个椭球应当相切 |
| `coaxial` | 两个中心应在平行于给定 `axis` 的同一条线上。轴可取 x、y 或 z，可给 `tolerance`。不检查轴向旋转 |
| `distance` | 中心距满足给定的 `min` 和/或 `max`，单位与模型相同 |

同一实体由多个基元拼合时，可以把这些基元的 `overlapGroup` 写成同一名称。检查器会忽略组内的默认重叠提醒，组间提醒按来源合并，保留最严重的部件对和触发次数。显式 `separate` 或 `contact` 的检查仍逐对执行。这个字段只用于桌面检查，运行时不携带。

相交由椭球接触函数判定。报告的 `scale` 表示两件以各自中心等比例缩放至相切所需的系数，小于 1 表示穿插。接近 1 有 0.000001 的数值容差。间隙、轴线和动画仅覆盖给出的规则和采样时刻。不会自动认定所有重叠都是错误。

`check` 或 `build` 遇到违反约束的部件会返回 1。超预算和未审阅的重叠默认给警告，`--strict` 也将警告视作失败。失败的构建不写文件。语法、输入或写入错误返回 2。`check --constraints-only` 只检查显式约束和预算。默认场景超过 8 个非空组或 144 件会整帧切到 JS。可通过 `createScene({capacity:1024})` 扩大部件队列，仍最多 8 个非空组。预算检查不能替代真机计时。

## 看实际画面

需要本地 PNG 时，仓库根目录先执行 `npm ci`。独立安装 Skill 时，可在 Skill 目录安装可选开发依赖 `@napi-rs/canvas@1.1.1`。PNG 预览之外的指令都不需要此依赖。

```sh
node "$TOOL" preview wheel-v2.json wheel.png --time 0.25 > view-report.json
```

每行是同一机位。列从左至右为逐像素、轮廓和中心排序。`changedPixels` 统计与同一视角逐像素模式的 RGBA 差异，`silhouettePixels` 比较透明度至少 128 的前景。颜色、抗锯齿和投影都会影响结果，不能把所有差异计为穿模。对敏感部位补充动作极值、背面和仰视。可选 `--backend js` 或 `--backend wasm`，用 `--flat` 关闭高光。

在 SDK 仓库运行 `npm run assembly -- wheel-v2.json dist/wheel` 可生成不含编辑器的新 AIUI 工程。命令后加 `--lang=en` 可生成英文控件。用 `inklab-e2e "$PWD/dist/wheel" --scenario assembly --no-video` 检查三档切换、转向和回到原位。要集成到已有应用，直接导入生成的模型 JS 和 SDK，在初始化时调用一次 `createAssembly(asset)`。每帧 `rig.draw(ctx,scene,camera,time)` 复用对象。使用自己的动画循环时，可调用 `rig.sample(time)` 后将 `rig.models` 送给场景。

## 复现一段短暂的轮盖偏心

从示例的 `wheel.parts` 取出 `cap`，放到独立的组 `cap-motion`。轮胎与车轴同时从 0.5 秒时的高度 6 降到 0.51 秒时的高度 4，使用 `in`，轮盖在相同时间与高度之间使用 `out`。虽然关键帧端点重合，两条曲线在中间会分开。检查器会为不到三个采样间隔的片段额外检查 1/4、1/2、3/4 时刻。快速动作还可用 `--rate 240` 复核。仍需注意离散采样可能漏掉极短的问题。

在画布中使用编译结果

```js
import { createAssembly, createScene, clearSceneCache } from './chuzhao3d.js'
import asset from './wheel.js'

const rig = createAssembly(asset)
const scene = createScene({ width:480, height:352, visibility:'depth' })

export function draw(ctx, dt, time) {
  return rig.draw(ctx, scene, {yaw:-54,pitch:16,zoom:2.4}, time)
}

export function unload() {
  scene.dispose()
  clearSceneCache()
}
```

先停止本页的绘制调度，再释放场景。与其他页面共享引擎时，只在最后一个页面卸载时清空空闲缓存。
