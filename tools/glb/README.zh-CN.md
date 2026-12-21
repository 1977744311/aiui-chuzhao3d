# GLB 模型工坊

[English](README.md) · **简体中文**

[浏览器转换器](https://1977744311.github.io/aiui-chuzhao3d/convert.html?lang=zh-CN) · [原网格与椭球同步对照](https://1977744311.github.io/aiui-chuzhao3d/compare.html?lang=zh-CN) · [模型署名](../../docs/credits.md) · [主项目](../../README.zh-CN.md)

在 Blender 里照常建模，导出带内嵌资源的 glTF 2.0 二进制文件（`.glb`）。可以使用普通三角网格、材质、UV 和骨骼。无需先画椭球、命名特定骨骼或套人形模板。

## 先看颗粒效果

1. 打开工坊，选择或拖入 GLB。网页在本机 Web Worker 中处理文件，不上传模型。可[下载双语离线版](https://github.com/1977744311/aiui-chuzhao3d/raw/main/docs/convert.html) 后离线使用。需要 Web Worker、OffscreenCanvas、WebAssembly 和 Web Crypto。
2. 要复现对照页，选择 **原版颗粒 · 曲面颜色与动作**，部件上限填 **1,024**，点「开始适配」。上限是预算，实际部件可能更少。自动模式会把带动画、蒙皮、形变目标、基础贴图或顶点色的文件送入颗粒流程，普通静态几何默认走可编辑部件流程。
3. 拖动旋转，切换动作，在关节弯曲最大的位置暂停。存在曲面颜色时，可与单色部件切换。下方的四机位对照只测初始姿态。
4. 直接观看选 **互动 HTML**。送回 Blender 选 **当前造型 GLB**。它把每个椭球转成标准三角网格，烘焙曲面颜色，并把各节点挂回关节层级。**基础部件静态 GLB** 只含拟合形状和底色。

浏览器接受 48 MiB 以内的独立文件。命令行上限 128 MiB。仅处理默认场景或第一个场景。网页支持 Meshopt，Draco 压缩请用命令行。外置缓冲区、远程贴图和 `.gltf` 目录请先在 Blender 打包成单一 GLB。

## 命令行

在仓库根目录使用 Node.js 22 或更高版本。每次生成用一个新目录或新文件名。下面的鱼是仓库自带的一份常规蒙皮网格。

```sh
npm ci
npm --prefix tools/glb ci
npm run glb -- inspect tools/glb/samples/reef.glb
npm run glb -- toon tools/glb/samples/reef.glb dist/reef-q --parts 1024 --mode depth
npm run glb -- export dist/reef-q/toon.json dist/reef-animated.glb --style grain
npm run toon-demo -- dist/reef-q/toon.json dist/reef-app
npm run toon-demo -- dist/reef-q/toon.json dist/reef-small grain depth --half
```

| 任务 | 参数或产物 |
| --- | --- |
| 自动选择椭球流程 | `auto input.glb dist/auto` |
| 颗粒与关节 | `toon input.glb dist/q --parts 1024`，生成 `toon.js` 和 `toon.json` |
| 控制曲面颜色 | `--detail auto` 优先分配较大区域，`all` 尝试所有有颜色变化的区域，`none` 只保留每个椭球的底色。`--surface-size` 限制单层边长，范围 32 到 512，默认 320 |
| 轻量静态装配 | `import input.glb dist/parts --parts 96 --mode depth`，可用 `--nodes A,B` 只取指定网格节点。省略上限时极速、均衡、精确分别用 48、72、96 |
| 导出可编辑装配 | `export dist/parts/asset.json dist/part.glb --transform dist/parts/report.json` 可恢复源尺寸和中心。`--time` 指定关键帧时刻 |
| 对比三角网格 | `mesh input.glb dist/mesh --triangles 12000 --texture 1024`。生成 `mesh.js`、`mesh.json` 和精简后的 `adapted.glb`，播放器另用 `chuzhao-mesh.js` |

两条椭球流程都会生成 `asset.json`（可编辑源文件）、`asset.js`（静态底色装配）、`adapted.glb`（静态）、`comparison.png`（拟合机位）、`validation.png`（独立机位）和 `report.json`。`toon.json` 含关节、槽位、颜色场与动作。修改基础装配不会自动重建这些数据。导出颗粒项目请明确传入 `toon.json`，不要传 `asset.json`。

## 播放

```js
import {createToonPlayer} from './chuzhao3d.js'
import model from './toon.js'

const player = createToonPlayer(model, {width:480, height:352})
export function draw(ctx, seconds) {
  return player.draw(ctx, {
    camera:{yaw:-25, pitch:8, distance:840, zoom:1.2},
    clip:player.clips.length ? 0 : -1, time:seconds,
    detail:'grain', clear:true
  })
}
export function unload() { player.dispose() }
```

`clip:-1` 回到初始姿态，可按索引或名称选动作。重名时用索引。`time` 单位为秒，默认循环，`loop:false` 停在末帧。`detail:'plain'` 使用单色部件。`clear:true` 覆盖整张画布，可复用输出缓冲。需要保留背景时用默认值，并自行处理前一帧残影。曲面颜色需要 Canvas 像素读写。`workspaceBytes` 仅统计原生椭球光栅器的 Wasm 工作区，不含画布、模型、JS 堆与宿主开销。

在 `toon-demo` 或 `mesh-demo` 命令后加 `--lang=en` 可生成英文版眼镜示例。示例由 Canvas Boost 调度，轻点切换动作，滑动转向。`--half` 使用 240 × 176 内部画布，默认 480 × 352。带烘焙颜色的颗粒需要精确遮挡。要测试更轻的路径可用 `npm run toon-demo -- dist/reef-q/toon.json dist/reef-flat plain contour`。不要把浏览器速度、提交次数与眼镜上实际合成的帧率混用。

## 算法与边界

- 按连接关系分块，修正节点、蒙皮初始姿态和单位，再比较体积拟合、旋转曲面、表面分片、重叠分片等候选。颗粒模式用射线的首个交点判断覆盖、表面深度和颜色归属，避免依赖某个 Canvas 的抗锯齿方式。
- 同一预算下用 8 个机位调整椭球，另用 4 个机位核对。`independent.iou` 只描述剪影交并比。`behind` 统计双方都有覆盖但拟合表面比原表面深超过模型最长边 4% 的像素比例。它能提示漏缝，也会计入正常的造型偏差。
- 贴图与顶点色转成部件底色和局部六向 RGB565 颜色场。总上限 150 万像素。运行时按可见椭球的表面位置取色。原始三角形不进入 `toon.js`。细字、凸起、透明件、细杆和 UV 接缝可能失真。PBR、法线贴图与折射不会完整保留。
- 动作按每个椭球的主要关节近似，读取前四个顶点权重，支持位移、旋转和相对初始姿态的正等比缩放。多关节弯曲、变比缩放、形变目标和布料效果有损。纯形变动作会跳过。个别权重为零、负数或非有限时，仅向相邻三角形的有效顶点借用权重，报告 `SKIN_WEIGHTS_INFERRED` 和 `source.repairedSkinVertices`。没有有效相邻点时停止。未改写输入文件。
- 网格对照路径单独减面并保留支持的网格属性。`--texture` 限制 GLB 纹理，`--player-texture` 单独限制网格播放器纹理，默认与 `--texture` 相同。网格播放器同样只显示基础材质与节点或蒙皮动画。几何接缝和独立部件会让实际面数高于目标。
- 报告的 `review` 表示需要检查。超过 144 件、孔洞变化、动作或贴图损失都可能触发。`--strict` 在写出报告后对 `review` 返回 1，输入错误、超出硬限制或输出路径冲突返回 2。

更多信息见 [运行时接口](../../skills/aiui-chuzhao3d/references/api.zh-CN.md)、[样本与复现](study/README.zh-CN.md) 和 [设备记录](../../benchmarks/README.md)。
