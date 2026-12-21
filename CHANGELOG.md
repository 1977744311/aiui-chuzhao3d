# Changelog · 更新日志

[Releases · 下载](https://github.com/1977744311/aiui-chuzhao3d/releases) · [Roadmap · 路线图](ROADMAP.md) · [Measurements · 实测](docs/validation.md)

<!-- Collect user-visible changes here. At release, date and link the entry. Keep procedures and measurements in the shared guides. -->
## Unreleased · 未发布

- The docs and interactive demos now support English and Simplified Chinese. The SDK is unchanged.
- 文档和互动演示支持英文与简体中文。SDK 保持不变。

## [0.7.0](https://github.com/1977744311/aiui-chuzhao3d/releases/tag/v0.7.0) · 2026-12-21

- Reuse latitude samples and share cached materials across models. Opt in to adaptive shading with `quality: 'auto'`. Depth testing and full highlights remain the defaults.
- 复用固定纬线采样，跨模型共享材质缓存。可选自动画质，默认仍为逐像素遮挡和完整高光。[Report · 实测](https://github.com/1977744311/aiui-chuzhao3d/blob/v0.7.0/docs/v0.7.md)

## [0.6.0](https://github.com/1977744311/aiui-chuzhao3d/releases/tag/v0.6.0) · 2026-12-20

- Batch visibility calculations in Wasm and reuse material atlases for small parts.
- 在 Wasm 中批量计算可见区域，小部件复用材质图集。[RG comparison · 两代对照](https://github.com/1977744311/aiui-chuzhao3d/blob/v0.6.0/docs/v0.6.md)

## [0.5.0](https://github.com/1977744311/aiui-chuzhao3d/releases/tag/v0.5.0) · 2026-12-20

- Convert GLB files to ellipsoids offline, with sampled surface colors and joint animation. Compare 25 models and export the results.
- 支持在本地将 GLB 转成椭球，采样表面颜色，保留部分关节动画并回导。[25 models · 转换测试](https://github.com/1977744311/aiui-chuzhao3d/blob/v0.5.0/docs/v0.5.md)

## [0.4.0](https://github.com/1977744311/aiui-chuzhao3d/releases/tag/v0.4.0) · 2026-12-20

- Edit named parts, check constraints across poses and roll back changes with the [agent tools](skills/aiui-chuzhao3d/SKILL.md).
- Agent 可以按名称编辑部件、跨姿态检查约束和回滚修改。

## [0.3.0](https://github.com/1977744311/aiui-chuzhao3d/releases/tag/v0.3.0) · 2026-12-20

- Reduce allocations across all three visibility modes and measure frame times and memory on two generations of RG glasses.
- 改进三档遮挡的内存复用，增加两代 RG 眼镜的帧间隔和内存测量。[Report · 实测](https://github.com/1977744311/aiui-chuzhao3d/blob/v0.3.0/docs/v0.3.md)

## [0.2.0](https://github.com/1977744311/aiui-chuzhao3d/tree/v0.2.0) · 2026-12-20

- Add contour sampling, shareable camera views and [four-model visibility checks](https://github.com/1977744311/aiui-chuzhao3d/blob/v0.2.0/docs/validation.md).
- 新增轮廓采样、相机视角分享和四模型环绕验证。

## [0.1.0](https://github.com/1977744311/aiui-chuzhao3d/tree/v0.1.0) · 2026-12-20

- First public release with a JS/Wasm ellipsoid renderer, per-pixel visibility and four interactive examples.
- 首次开源 JS/Wasm 椭球渲染引擎，提供逐像素遮挡和四个互动示例。
