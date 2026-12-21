# GLB converter

**English** · [简体中文](README.zh-CN.md) · [Open converter](https://1977744311.github.io/aiui-chuzhao3d/convert.html?lang=en) · [Compare 25 models](https://1977744311.github.io/aiui-chuzhao3d/compare.html?lang=en) · [Credits](../../docs/credits.md) · [Engine](../../README.md)

Export a self-contained glTF 2.0 binary (`.glb`) from Blender. Ordinary triangle meshes, UVs, materials and rigs work as inputs. No special naming or ellipsoid template is required.

## Try the browser

1. Drop one GLB into the converter. Processing stays in a local worker. [Download the bilingual converter](https://github.com/1977744311/aiui-chuzhao3d/raw/main/docs/convert.html) for offline use. It requires Web Workers, OffscreenCanvas, WebAssembly and Web Crypto.
2. To match the gallery, select **Grains**, set the part limit to **1,024** and choose **Convert**. The fit may use fewer parts. Auto chooses grains for animations, skins, morphs, base textures or vertex colors. Simpler inputs default to editable static parts.
3. Drag to orbit, switch between solid and surface colors and pause at sharp bends. The four validation views cover only the rest pose.
4. Save **Interactive HTML** for playback. **Animated GLB** exports ellipsoids as standard meshes with baked textures and rigid joint bindings. **Static GLB** contains only the initial fit and base colors.

The browser accepts up to 48 MiB and the CLI up to 128 MiB. Pack external buffers and textures into one GLB. Only the default or first scene is read. The browser supports Meshopt. Use the CLI for Draco.

## Command line

From the repository root with Node.js 22+, use a fresh destination for each output. The included fish is a skinned mesh.

```sh
npm ci
npm --prefix tools/glb ci
npm run glb -- inspect tools/glb/samples/reef.glb
npm run glb -- toon tools/glb/samples/reef.glb dist/reef-q --parts 1024 --mode depth
npm run glb -- export dist/reef-q/toon.json dist/reef-animated.glb --style grain
npm run toon-demo -- dist/reef-q/toon.json dist/reef-app --lang=en
npm run toon-demo -- dist/reef-q/toon.json dist/reef-small grain depth --half
```

| Goal | Arguments after `npm run glb --` |
| --- | --- |
| Choose an ellipsoid workflow | `auto input.glb dist/auto` |
| Joint animation | `toon input.glb dist/q --parts 1024` produces `toon.js` and `toon.json` |
| Surface colors | `--detail auto` prioritizes larger regions. `all` attempts all varying areas. `none` keeps solid colors. `--surface-size` ranges from 32 to 512, default 320 |
| Editable assembly | `import input.glb dist/parts --parts 96 --mode depth`. Optional `--nodes A,B`. Default limits are 48, 72 and 96 for painter, contour and depth |
| Restore source size and center | `export dist/parts/asset.json dist/part.glb --transform dist/parts/report.json`. Choose a pose with `--time` |
| Triangle reference | `mesh input.glb dist/mesh --triangles 12000 --texture 1024` produces `mesh.js`, `mesh.json` and `adapted.glb` for the separate `chuzhao-mesh.js` player |

Both ellipsoid routes emit editable `asset.json`, static `asset.js` and `adapted.glb`, fitting and validation PNGs, and `report.json`. Editing the base assembly does not rebuild joint or color data. Export `toon.json` for animation.

## Playback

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

Choose `clip:-1` for the rest pose, a name or an index. Use indices for duplicate names. Time is in seconds. Use `loop:false` to stop at the end, `detail:'plain'` for solid colors and `clear:true` for a full frame. Surface color needs pixel access and per-pixel visibility. `workspaceBytes` covers only the Wasm raster workspace.

On glasses tap to change clips and swipe to rotate. `--half` uses 240 × 176 instead of 480 × 352. For a lighter comparison run `npm run toon-demo -- dist/reef-q/toon.json dist/reef-flat plain contour --lang=en`. Measure actual display intervals on the device.

## Limits and checks

- Fitting uses connectivity, geometry and the skin rest pose. Eight cameras guide fitting. Four independent views measure silhouette intersection over union (`independent.iou`). `behind` flags common pixels recessed by more than 4% of the longest model dimension. Inspect these areas for gaps.
- Colors become base tints and six-direction RGB565 maps with a combined 1.5 million pixel budget. `toon.js` omits source triangles. Fine text, thin rods, transparency, seams, normal maps, refraction and PBR materials can change.
- Each ellipsoid follows a dominant joint using up to four weights per vertex. Translation, rotation and positive uniform relative scale are supported. Bends, nonuniform scale and cloth are approximate. Morph-only clips are skipped. Repairs use valid neighbors and record `SKIN_WEIGHTS_INFERRED` and `source.repairedSkinVertices`. Conversion stops if repair is impossible.
- Mesh mode may exceed the requested count to preserve seams. `--player-texture` defaults to `--texture`. The player supports base material and node or skin animation.
- Inspect `review` results for holes, lost details and budgets above 144 parts. `--strict` returns 1 after writing a review report. Invalid inputs, hard limits and output collisions return 2.

[API](../../skills/aiui-chuzhao3d/references/api.md) · [Reproduce comparisons](study/README.md) · [Device measurements](../../benchmarks)
