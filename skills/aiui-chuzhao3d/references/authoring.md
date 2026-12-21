# Author and check a Chuzhao3D model

**English** · [简体中文](authoring.zh-CN.md) · [API](api.md)

Use Node.js 22+ on the desktop. In the repository run `npm run author --` or set `TOOL` as below. For a standalone installation point it to the skill’s `scripts/author.mjs`. Use fresh output paths. Validation and export need no third-party packages.

## Edit an animated wheel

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

The JSON content hash is the `revision` recorded in the preview report and generated JS header. Pass the previous hash with `--revision` to stop an edit if the source changed. An edit writes a new file only after validating the whole batch. Check geometry separately. Rollback restores the specified checkpoint to a new file.

## Minimal project

```json
{
  "format": "chuzhao3d/1",
  "name": "Lamp",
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

- Group names and part names must each be unique across the model. Use letters, numbers, dots, hyphens and underscores. Begin with a letter, number or underscore. Parameters accept finite numbers and six-digit hex colors. Reference a complete value as `"$radius"`. Keep the source data-only.
- A group’s `pose` follows the SDK. Animate absolute `x/y/z` and `yaw/lean/spin/scale/breath` once per channel per group. Use degrees and seconds. Represent a simple joint with a group and `pivot`. These assemblies have no skeletal skinning.
- Define an ellipsoid with `radii`, `tilt` and `splay`, or perpendicular semiaxis vectors in `axes`. Use `kind:"segment"` for a link. Supply `color` or [material](api.md#materials-and-visibility). Circular `marks` use `at:[azimuth,elevation]`, `radius` and `color`. Keep them separate from breathing.
- Use `id` and `value` with `param`, `set`, `rename`, `pose` or `tracks`. `set` merges fields shallowly and removes null fields. `rename` updates rules. `pose` merges the pose. `tracks` replaces animation. With `remove`, clear stale references in the same batch. `addGroup`, `addPart` and `addRule` take one value. Specify `group` for `addPart`. `rules` replaces all constraints.
- In a long-lived process, import `Project` from `scripts/project.mjs`. Use `checkpoint(name)`, `edit(operations, expectedRevision)`, `snapshot()` and `rollback(name)`. Pass a snapshot to `inspect` from `scripts/inspect.mjs`.

## Interpret checks

Rules name parts `a` and `b` in world space. The report aggregates repeated findings with peak time, count and a `suggestion`.

| Rule | Meaning |
| --- | --- |
| `allow` | Accept an intentional overlap |
| `separate` | Permit touching, reject intersection |
| `contact` | Require tangency |
| `coaxial` | Require centers on one line parallel to `axis` (x, y or z), with optional `tolerance`. Rotation about the axis is unchecked |
| `distance` | Constrain center distance using `min` or `max` or both |

Use a shared `overlapGroup` for multiple primitives representing one solid. The checker suppresses default warnings within it and groups warnings between sources. Explicit pair constraints still apply. The runtime omits this field.

`scale` is the uniform factor that brings the pair into contact around their respective centers. Values below one indicate penetration, with tolerance 0.000001 near one. Sampling can miss brief errors. To reproduce a transient offset, put the cap in its own group and animate it from height 6 to 4 between 0.50 s and 0.51 s using `out` while the axle uses `in`. The endpoints agree while the middle diverges. Short spans get extra quarter, half and three-quarter checks. Try `--rate 240` for fast motion.

`check` and `build` return 1 for violated constraints. Unreviewed overlaps and budget overruns are warnings unless `--strict` is set. `--constraints-only` checks explicit constraints and budgets. A failed build writes no model. Syntax, input and write failures return 2. More than eight nonempty groups or 144 parts trigger whole-frame JS fallback by default. `capacity:1024` extends only the part queue.

## Verify and integrate

Run `npm ci` in the checkout or add `@napi-rs/canvas@1.1.1` to the standalone skill for PNG previews.

```sh
node "$TOOL" preview wheel-v2.json wheel.png --time 0.25 > view-report.json
```

Each row shows depth, contour and painter at the same camera. `changedPixels` counts RGBA differences against depth. `silhouettePixels` compares foreground at alpha ≥ 128. Color, antialiasing and projection can also affect these counts. Inspect extreme poses, back and underside views. Select `--backend js` or `--backend wasm` and optionally `--flat`.

Run `npm run assembly -- wheel-v2.json dist/wheel --lang=en` in the SDK checkout. With InkLab installed, run `inklab-e2e "$PWD/dist/wheel" --scenario assembly --no-video` for visibility switching and rotation. For an existing app create the assembly once.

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

Stop scheduling before disposal. Clear the shared idle cache only when its last user unloads.
