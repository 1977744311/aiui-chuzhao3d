# AIUI Chuzhao3D

**English** · [简体中文](README.zh-CN.md)

**A lightweight 3D rendering engine for Rokid AIUI.** Build stylized characters and machines from ellipsoids, animate their joints and move a perspective camera around them. Chuzhao3D grew out of the glasses game *出招吧！* and runs offline on Canvas 2D without WebGL.

**[Try the demo](https://1977744311.github.io/aiui-chuzhao3d/?lang=en)** · [AIUI example](examples/aiui) · [Quick start](#quick-start) · [API](skills/aiui-chuzhao3d/references/api.md) · [Performance](#performance) · [Changelog](CHANGELOG.md)

<p align="center">
  <a href="https://1977744311.github.io/aiui-chuzhao3d/?model=plane&amp;lang=en"><img src="docs/cloud-post.gif" width="57%" alt="Cloud Post disassembles and reassembles in the browser"></a>
  <a href="docs/data/rg2/flight-0.png"><img src="docs/data/rg2/flight-0.png" width="40%" alt="The same plane on second-generation RG glasses, in green"></a>
</p>

One [57-part model](examples/aiui/models/flight.js) in full color and in a system capture from RG glasses. [Look under the wing](https://1977744311.github.io/aiui-chuzhao3d/?model=plane&yaw=68&pitch=-26&paused=1&lang=en) to see how the fuselage hides the wing root while the tip stays in front.

Try the [fox’s blink](https://1977744311.github.io/aiui-chuzhao3d/?model=fox&lang=en), [rover suspension](https://1977744311.github.io/aiui-chuzhao3d/?model=rover&lang=en) or [planetary rings](https://1977744311.github.io/aiui-chuzhao3d/?model=planet&lang=en). Drag to orbit and switch visibility modes to compare the same pose.

<a id="快速接入"></a>

## Quick start

[Download the SDK and example](https://github.com/1977744311/aiui-chuzhao3d/releases/download/v0.7.0/chuzhao3d-v0.7.0.zip) and open [examples/aiui](examples/aiui) in AIUI Studio. Tap to take the plane apart or put it back together. Swipe to rotate. For English controls, run `npm run demo -- flight dist/flight-en --lang=en` in the current checkout and open `dist/flight-en` in AIUI Studio.

For an existing project, copy [chuzhao3d.js](chuzhao3d.js), [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt) to its root. Draw a green ellipsoid in `pages/index/index.ink`.

```html
<script def>{}</script>
<script setup>
import wx from 'wx'
import { createScene, createModel } from '../../chuzhao3d.js'

export default {
  onReady() {
    const ctx = wx.createCanvasContext('stage')
    this.scene = createScene({ width: 480, height: 352 })
    const body = createModel()
    body.ellipsoid({ radii: [80, 48, 48], color: '#40ff5e' })
    this.scene.draw(ctx, { yaw: 35, pitch: 14 }, [body])
    ctx.flush()
  },
  onUnload() { this.scene?.dispose() }
}
</script>
<page>
  <canvas class="stage" id="stage" width="480" height="352"/>
</page>
<style>
.stage { width:100%; height:100%; }
</style>
```

Match the canvas pixel dimensions to the scene. For animation, reuse the scene, pause when hidden and dispose on unload. The [full example](examples/aiui/pages/index/index.ink) uses optional [AIUI Canvas Boost](https://github.com/1977744311/aiui-canvas-boost) for scheduling, double buffering and frame submission.

## How it works

![Models, motion and camera feed a Wasm or JavaScript pipeline that draws on Canvas 2D](docs/architecture.en.svg)

The [runtime](chuzhao3d.js) bundles Wasm and a JavaScript fallback in one file (120.7 KiB in v0.7.0, excluding models). Decals follow curved surfaces. Choose `depth` for intersecting opaque parts, `contour` for sampled outlines or `painter` for simple layers. [Compare visibility](docs/validation.md#visibility)

<a id="真机性能"></a>

## Performance

First-generation RG glasses, 480 × 352, green highlights, Wasm and double buffering. These are Android compositor FPS for Cloud Post with default shading in v0.7.0.

| Test | `depth` | `contour` | `painter` |
| --- | ---: | ---: | ---: |
| Same app, alternating builds | 22.35 | 38.89 | 59.35 |
| Separate launches, eight runs across two builds | 23.11 | 31.23 | 49.52 |
| Last six minutes of a nine-minute run | 19.72 | 25.66 | 42.40 |

In the same app, per-pixel rendering improved by **15.4%** on Ring Station and slowed by **3.1%** on Cloud Post versus v0.6.0. [Interactive charts](https://1977744311.github.io/aiui-chuzhao3d/performance.html?lang=en) · [Measurements and limits](docs/validation.md) · [Reproduce](benchmarks)

<a id="让-agent-建模"></a>

## Authoring

Install the [agent skill](skills/aiui-chuzhao3d/SKILL.md) to edit parts by name, check motion and roll back changes.

```sh
npx skills add 1977744311/aiui-chuzhao3d --skill aiui-chuzhao3d
```

Try the [wheel](skills/aiui-chuzhao3d/assets/wheel.json). “Set the tire radius to 41, keep the hub and axle aligned, check the full motion and show six views.” [Workflow](skills/aiui-chuzhao3d/references/authoring.md) · [Preview](docs/wheel.png)

Already have a GLB? The optional [converter](https://1977744311.github.io/aiui-chuzhao3d/convert.html?lang=en) approximates it with ellipsoids on your computer. [Compare 25 models](https://1977744311.github.io/aiui-chuzhao3d/compare.html?lang=en) · [Import limits](tools/glb)

## Development and license

Use Node.js 22+ and run `npm ci`, then `npm start`. You can also [download the offline demo](https://github.com/1977744311/aiui-chuzhao3d/raw/main/examples/playground.html). [Build and test](benchmarks) · [Types](chuzhao3d.d.ts) · [Roadmap](ROADMAP.md)

Engine and original examples under [MIT](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.txt), the [Canvas Boost license](examples/aiui/canvas-boost.LICENSE) and [model credits](docs/credits.md).
