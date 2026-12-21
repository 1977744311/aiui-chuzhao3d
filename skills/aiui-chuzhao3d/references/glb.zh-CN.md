# 普通 GLB 转换与验收

[English](glb.md) · **简体中文**

[浏览器工坊](https://1977744311.github.io/aiui-chuzhao3d/convert.html?lang=zh-CN) · [同步对照](https://1977744311.github.io/aiui-chuzhao3d/compare.html?lang=zh-CN) · [转换工具与参数](https://github.com/1977744311/aiui-chuzhao3d/blob/main/tools/glb/README.zh-CN.md)

## 选择流程

- 已有 Blender 模型可直接导出内嵌资源的 GLB。检查源文件所在位置、用户希望保留的外观与动作、目标平台、画布尺寸及帧预算。
- 希望得到可见颗粒的 Q 版造型时，先试 `toon`。所有输入都按连接关系、几何、颜色和权重分配椭球。不要用特定文件名、骨骼名称、五官模板、手写模型或一组预先渲染的图片替代自动转换。
- 想逐个编辑形状或做小预算静态资产时用 `import`，用 [装配工具](authoring.zh-CN.md) 检查 `asset.json`。贴图与骨骼不随静态装配输出。要保留曲面和动作，使用独立的 `toon.json`。
- 需要三角形或减面参考时才走 `mesh`。这条路径另用 `chuzhao-mesh.js`，使用 `node <skill-dir>/scripts/install.mjs <app-root>/lib --mesh` 安装。报告网格面数与椭球部件数时分别标明单位。

## 在桌面端转换

Skill 附带播放器。工坊可以离线使用。使用命令行时在完整的引擎仓库根目录执行，Node.js 至少 22。保留原文件，用新的输出目录。

```sh
npm ci
npm --prefix tools/glb ci
npm run glb -- inspect input.glb
npm run glb -- toon input.glb dist/toon --parts 1024 --mode depth
npm run glb -- export dist/toon/toon.json dist/animated.glb --style grain
npm run toon-demo -- dist/toon/toon.json dist/preview
```

`--detail auto` 优先分配重要的曲面颜色区域。`--detail none` 可对照单色部件。不要把 `--parts 1024` 当成成品数量或性能承诺。低内存目标可另试 `--parts 144`。内部画布可以在生成示例时用 `--half` 改为 240 × 176，并与 480 × 352 分开报告。

## 集成和检查

1. 安装默认 SDK，复制 `toon.js`。按 [接口说明](api.zh-CN.md) 创建一个 `createToonPlayer`，按索引或原动作名调用 `draw`。使用画布实际像素尺寸，`clip:-1` 还原初始姿态。绘制完整透明帧用 `clear:true`。隐藏时停止驱动，卸载时调用 `dispose()`。
2. 核对 `report.json` 的源三角形数、椭球数、输入与输出动作数、`warnings` 和 `reviewReasons`。无有效相邻权重时报告无法修复，出现 `SKIN_WEIGHTS_INFERRED` 时列出 `source.repairedSkinVertices`，说明动作已近似。形变目标、复杂材质、关节混合和透明度均可能损失。
3. 查看 `validation.png` 和 `independent.rows`。检查四个独立角度的缺失区域、额外像素、孔洞变化和后层偏差。用同一镜头和时间点比较动画，检查急转时刻及背面。重合度只能描述剪影。
4. 需要交付 Blender 文件时重新导入 `animated.glb`，核对物体数、贴图和动作。`adapted.glb` 在颗粒目录中只含基础静态几何。只有通过实机显示跟踪才报告眼镜 FPS。
