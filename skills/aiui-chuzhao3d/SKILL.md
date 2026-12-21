---
name: aiui-chuzhao3d
description: Build and debug lightweight 3D scenes for Rokid AIUI with Chuzhao3D. 适用于 AIUI 眼镜上的椭球建模、曲面贴花、关节动画、镜头控制、单绿渲染和 Wasm 或 JS 画面验证。支持按名称编辑、装配检查、回滚、浏览器预览和 GLB 导入。
---

# AIUI Chuzhao3D

中文参考 · [接口](references/api.zh-CN.md) · [建模与回滚](references/authoring.zh-CN.md) · [GLB 转换](references/glb.zh-CN.md)

Use the bundled ES module to build interactive 3D scenes on Rokid AIUI. Compose ellipsoids, animate named groups and control occlusion on a Canvas 2D surface. The host schedules frames. Start with [the AIUI project](https://github.com/1977744311/aiui-chuzhao3d/tree/main/examples/aiui) or inspect the [interactive preview](https://1977744311.github.io/aiui-chuzhao3d/).

For model creation or asset changes, use [the authoring guide](references/authoring.md) and the bundled `scripts/author.mjs`. Start from [a named animated wheel](assets/wheel.json) or an existing project. Checkpoint before a batch edit, validate constraints and review warnings, then compare the six views. Record the revision. Never report an unreviewed overlap as a definite modelling error. For ordinary API integration use the steps below.

1. Locate the target canvas, its owner and the existing frame clock. Verify that the canvas has nonzero layout dimensions and that the scene matches the canvas pixel dimensions. For a review, inspect and report without installing files. Preserve the app's input routing, drawing order and lifecycle.
2. During integration run `node <skill-dir>/scripts/install.mjs <app-root>/lib` with the real paths. This copies the SDK and notices locally, and refuses to replace different files. No developer account, network request or runtime package install is needed.
3. Construct the scene, reusable materials and models once. For frequent visibility changes, reuse one scene per active mode. To compare fine highlights against vector shading, set `materialCache: false` on the scene. Use +X right, +Y up and −Z toward the default camera. Angles use degrees and animation uses seconds. Read [the API guide](references/api.md) for transforms, colors, camera interpolation and callbacks.
4. In a synchronous frame callback change poses or part endpoints, then call `scene.draw(ctx, camera, models)`. Clear and submit once at the owner. With Canvas Boost, use the current `ctx` every time and let Boost clear and flush. On an unbuffered AIUI page acquire the context in `onReady`, stop on hide, resume on show, and release on unload.
   Keep one renderer per live canvas. Pause and resume it between views. When a scene is retired, call `scene.dispose()` outside its draw callback. On teardown destroy the loop first, dispose owned scenes, then call `clearSceneCache()` if the page owns the shared SDK. Do not recreate the renderer or scene in a frame callback.
5. For eyes and markings use `surface.decal` and `surface.stroke`. Store model parameters, never a surface callback's tools. Keep `visibility: 'depth'` for intersecting opaque shapes, orbit views and back details. Check front, back, both sides and below. Each decal is tangent to one small patch. Transparent parts are still ordered by center depth.
6. Check the returned frame stats. If `fallback` reports `parts` or `groups`, the complete frame used JS. Keep fixed gloss for reproducible comparisons. For sustained drawing pressure, try `createScene({quality:'auto',targetFPS:25})` and omit the fourth argument of `scene.draw`. Inspect `stats.auto?.level` and `stats.auto?.simplified`. The budget only changes small opaque parts without surface callbacks. It keeps the selected visibility mode. After a model change call `scene.resetQuality()` to restart at full detail. Check `scene.getMaterialCacheStats()` between passes for shared cache hits and evictions.
7. Compare `visibility: 'contour'` against the `depth` reference on the target device. Its 5 × 3 sampling lattice and refined clipping edges can miss small features. Only use `visibility: 'painter'` after inspecting occlusion from every required camera angle. Test the identical camera, time and pose in both backends. Compare pixels and report measured differences. Keep browser, InkLab, device screenshots and device display rates separate. A target FPS or `stats.auto.drawMs` cannot establish the displayed FPS.

For a minimal model start with the following, then adapt the import to the page location.

```js
import { createScene, createModel } from '../../lib/chuzhao3d.js'

const scene = createScene({ width: 480, height: 352 })
const head = createModel()
head.ellipsoid({ radii: [60, 52, 42], color: '#40ff5e' })

function draw(ctx, dt, seconds) {
  head.setPose({ lean: 12 * Math.sin(seconds) })
  scene.draw(ctx, { yaw: 30, pitch: 12 }, [head])
}
```

## Optional asset import

For existing glTF 2.0 binary files, use [the GLB workflow](references/glb.md). Convert on the desktop, then load the generated ellipsoid data with `createToonPlayer`. Check the declared input and output motion counts, source repairs and independent views. Keep private model data, screenshots and exported viewers local unless the user authorizes publication.
