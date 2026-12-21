# AIUI Chuzhao3D API

**English** · [简体中文](api.zh-CN.md) · [AIUI example](https://github.com/1977744311/aiui-chuzhao3d/tree/main/examples/aiui) · [First frame](https://github.com/1977744311/aiui-chuzhao3d#quick-start) · [Types](https://github.com/1977744311/aiui-chuzhao3d/blob/main/chuzhao3d.d.ts)

Import from `chuzhao3d.js`. Use consistent world units, degrees for angles and seconds for time. The engine has no dependency on `wx` and requests no permissions.

## Draw a face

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

On AIUI, get a context with `wx.createCanvasContext` in `onReady`. Set both layout and pixel dimensions. For a single frame call `draw(ctx, 0, 0)` followed by `ctx.flush()`. A browser canvas needs no flush. When using Canvas Boost pass `draw` to `loop.start` and let the loop submit frames.

## Scene

`createScene(options = {})` creates a workspace. Reuse the models when replacing a scene to change the viewport or light.

| Option | Default | Meaning |
| --- | --- | --- |
| `width`, `height` | 480, 352 | Canvas dimensions in pixels |
| `cx`, `cy` | Center | Screen coordinates of the camera target |
| `near` | 24 | Cull a part by the depth of its center |
| `light` | `[-0.5,0.78,-0.45]` | Nonzero world direction toward the light |
| `visibility` | `'depth'` | Per-pixel visibility, sampled `'contour'` or center-sorted `'painter'` |
| `quality` | `'gloss'` | Gradients, eight-tone `'flat'` or adaptive `'auto'` |
| `targetFPS` | 25 / 40 / 60 | Budget for depth, contour or painter. Accepts finite values from 1 to 240 |
| `backend` | `'auto'` | Prefer Wasm. `'js'` skips Wasm. `'wasm'` throws on initialization failure |
| `capacity` | 144 | Optional 1,024-part queue with `capacity:1024` |
| `materialCache` | `true` | Reuse atlases for eligible small opaque glossy parts on supported Ink hosts. Disable for vector shading |
| `reuse` | `true` | Reuse matching idle Wasm workspaces up to 480 × 352 |

`scene.draw(ctx, camera, models, quality?)` returns statistics for the frame. Draw outside any other draw callback on that scene. The context needs paths, `ellipse`, transforms and a state stack. Depth uses `rect` and `clip`. Contour needs `moveTo`, `lineTo`, `closePath` and nonzero winding clips. The engine restores transforms and styles. Start a new path on either side of a draw because the current path is outside the state stack.

| Result | Meaning |
| --- | --- |
| `backend`, `visibility`, `quality` | Actual backend, visibility and shading. `scene.backend` reports the available backend |
| `fallback` | `null`, `'unavailable'`, `'groups'` above 8 nonempty models, or `'parts'` above capacity |
| `submitted`, `drawn`, `culled` | Part counts. Each part can generate multiple canvas commands |
| `packed` | Painter parts submitted in compact flat format. Wasm can submit remaining parts individually |
| `auto` | Adaptive shading only. Includes `level`, `simplified`, `targetFPS` and `drawMs` |

The default projection queue takes one 64 KiB Wasm page. The extended queue takes seven. Exceeding either queue limit sends the whole frame to JS, even when `backend:'wasm'` was required at initialization. This preserves visibility across models.

### Lifetime and memory

- Use one Canvas Boost renderer per canvas. Call `pause()` on hide, `resume()` on show and `destroy()` before releasing the scene. For repeated mode changes, keep a scene per active mode.
- Call `scene.dispose()` outside drawing. It is safe to repeat. `scene.disposed` becomes true and `draw` and `project` throw. A module can retain one idle projector and two idle depth workspaces, one per mode, without retaining canvases, callbacks or models. `clearSceneCache()` drops idle references. The host determines reclamation time.
- Wasm atlases need offscreen canvas, ImageBitmap, Path2D and image drawing. Pending or unavailable entries use vectors. A cached outline can differ slightly. Decals, poses, cameras and visibility still update each frame. Scenes from one SDK instance share the pool. The last participating scene closes supported bitmaps on disposal.
- Matching tones, edges and highlights can share up to 7 outlined and 16 lighting-only atlases. Stroke width is chosen at draw time. Snapshots are capped at 528,384 pixels (about 2.02 MiB for RGBA8), excluding two working canvases, pending results and host overhead. Evictions favor older entries and are at least eight participating draws apart.
- `scene.getMaterialCacheStats()` returns `null` outside the pool or after disposal. `entries` includes pending and fallback slots. `pending` counts work in progress. `built` and `evicted` are cumulative. For a window divide the change in `hits` by the change in `eligible` when the latter is nonzero.

### Adaptive shading

```js
const scene = createScene({visibility:'depth', quality:'auto', targetFPS:25})
// Inside your frame callback
const stats = scene.draw(ctx, camera, models)
const detail = stats.auto?.level
```

Start at `full`. Sustained pressure for about 1.5 seconds with significant draw time can move the scene through `balanced` and `economy`. These use flat shading for ordinary opaque parts with projected major semiaxes below 12 and 24 pixels respectively. Outlines, surfaces, translucent parts, resolution, animation timing and visibility stay intact.

Recovery takes at least eight seconds of headroom per step. A rapid relapse delays recovery. Call `scene.resetQuality()` between frames when changing models. Long pauses, backward clocks and explicit fixed shading reset the estimator. A fourth argument such as `'gloss'` overrides the scene for that draw. Canvases without gradients return `quality:'flat'` and omit `auto`.

`drawMs` excludes flush, composition and display wait. Measure actual FPS separately.

## Camera and coordinates

The default camera looks from negative Z toward the origin. X points right, Y up and Z into the screen. Local and world axes share the same convention.

- Defaults are `{target:[0,0,0], yaw:0, pitch:0, roll:0, distance:560, zoom:1}`. Positive yaw moves toward negative X. Positive pitch looks down. Roll rotates around the center.
- Focal length is `distance * zoom`. Near the target one world unit spans about `zoom` pixels. Adjust distance for perspective and zoom for framing.
- `lerpCamera(from, to, t)` clamps `t` to [0, 1], takes the shortest yaw arc and interpolates distance geometrically.
- `scene.project(camera, points)` maps ordered XYZ triples to `{x,y,s,zc}` or `null` inside the near plane. `s` is local scale and `zc` is forward depth. Offscreen coordinates are retained. Lists batch automatically in groups of 256.

## Models and parts

`createModel(pose = {})` groups parts under one transform. Add parts once. Merge pose changes with `model.setPose(change)` and read `model.count`.

| Pose field | Default | Effect |
| --- | --- | --- |
| `stretch` | `[1,1]` | Horizontal X/Z and vertical Y scale |
| `lean` | 0 | Tilt in XY, positive to the right |
| `spin`, `pivot` | 0, 0 | Rotate in XY about the pivot height |
| `shift` | `[0,0]` | Local X and Y offset |
| `yaw`, `scale` | 0, 1 | Rotate around Y, then scale uniformly |
| `position` | `[0,0,0]` | Final world translation |
| `breath` | 1 | Scale only the axes of parts with `breathe:true` |

- `model.ellipsoid({center, radii, tilt, splay, ...style})` defaults to a unit sphere at the origin. Radii follow XYZ. Apply tilt in XY, then splay around X. Use positive radii and scales. Alternatively supply `axes` as three nonzero perpendicular semiaxis vectors, omitting radii and angles.
- `model.segment({from, to, radius, ...style})` creates an elongated ellipsoid aligned with two distinct endpoints. Both short radii equal `radius`.
- Both return handles. Update in place with `part.move(center)`, `part.shape(radii, tilt = 0, splay = 0)`, `part.axes(axes)`, `part.endpoints(from, to, radius)` or `part.paint(material)`.

### Materials and visibility

Use a six-digit hex `color` or share a `material({color, tones, edge, lineWidth, opacity, shine})`. Material takes precedence. The four optional tones are light, midtone, shadow and reflection. Stroke width defaults to 1.6 and can be zero. Opacity ranges from 0 to 1. Shine takes a color or `false`. Positive `bias` sorts farther back. Ties keep input order. Bias leaves projection, near culling and surface depth tests unchanged.

| Mode | Method | Limits |
| --- | --- | --- |
| `depth` | Compare opaque surfaces at pixel centers with perspective outlines | At 480 × 352, Wasm depth workspaces take 1,088 or 1,152 KiB for the two capacities. JS arrays use about 1.94 MiB |
| `contour` | Sample every 5 × 3 pixels, refine changes with three bisections, then clip to polygonal contours | Thin parts and gaps may disappear. At 480 × 352 the grid is 96 × 118. Wasm uses 384 or 448 KiB and standard JS arrays start near 0.42 MiB |
| `painter` | Approximate projected axes and sort centers without a depth buffer | Best for simple layers. Crossing parts can reverse order |

Viewport limits are 16,384 pixels per side and 16,777,216 total. Workspace sizes exclude projection, canvas and host memory. Translucent parts read opaque depth in the first two modes and sort by center against one another. Edges and strokes are approximate. Avoid moving the camera into the model. Ellipsoids crossing the camera plane are skipped.

### Curved surfaces

`surface(s)` runs synchronously after shading. Its tools are valid only inside the callback. Azimuth 0° faces −Z, 90° faces +X. Elevation increases upward and lies strictly between −90° and 90°.

- `s.decal(az, el, (ctx, scale) => {})` centers local drawing at a tangent point with X right and Y down. Preserve `globalAlpha` for fading. Back-facing decals skip the callback and return `false`.
- `s.stroke(points, {color, width, lift})` follows azimuth/elevation pairs and breaks on hidden sections. Defaults are `width:1.5` and `lift:1.01`.
- `s.band(el, {color, width, lift, steps})` draws a latitude with 36 segments by default, accepting 6–1,024. Wasm reuses local directions for 6–255 steps, up to eight sets and 48 KiB per projector. Longer bands run in chunks. Strokes sample the supplied points each frame.
- Decals approximate small tangent patches. Depth and contour clip them to the visible surface. For large patterns use strokes or bands. Resize decorated parts with `shape` and omit `breathe:true`.

## Animation

- `createSpring(initial = 0, {stiffness:240, damping:22})` returns a scalar channel. Call `step(target, dt)`, `kick(deltaVelocity)` or `reset(value?)`. Read `value` and `velocity`. Substeps are at most 1/120 second with 0.1 second maximum catch-up.
- `sampleTrack([[time, value, easing], ...], seconds, loop = false)` interpolates strictly increasing times. Put the easing on the destination key. Loops wrap across the track duration.
- `ease(name, t)` supports `lin`, `io`, `in`, `out`, `snap`, `back`, `soft`, `whip` and `step`. The default is `io`.

Keep simulation time independent of springs. For comparisons use absolute time and a fixed camera or replay identical spring timesteps.

## Named assemblies

Pass a [compiled asset](authoring.md) to `createAssembly(asset)`. Look up `group(id)` or `part(id)`, returning `undefined` for missing names. `sample(seconds)` updates animated channels. `snapshot()` allocates independent world-space records for editing or export, with identifiers, centers, axes, color, opacity and marking state.

`rig.draw(ctx, scene, camera, seconds, quality)` samples then draws and returns frame statistics. To share depth across assemblies, sample each one, concatenate their `models` arrays and call `scene.draw` once.

## Converted ellipsoids

Use the desktop [GLB workflow](glb.md) to produce `toon.js` with ellipsoids, color maps, joint bindings and tracks.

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

- Options include `width`, `height`, `cx`, `cy`, `backend` and `visibility`. Limits are 1,024 parts and 4,194,304 canvas pixels. Surface color requires `depth`. Opaque models use the Wasm rasterizer or JS fallback. Transparency and surface markings use the scene path.
- `clips` lists names and durations. Use an index, name or `-1` for the rest pose. `time` is in seconds. Use `loop:false` to clamp playback and `detail:'plain'` for solid colors or `'grain'` for surface colors.
- `clear:true` writes a full frame with `createImageData` and `putImageData`. Preserving a background uses `getImageData` and `putImageData` and leaves earlier frames in place unless cleared. `mono:true` converts opaque pixel output to green.
- `workspaceBytes` measures the Wasm toon workspace only and returns zero on other paths. Release references with `dispose()`.
- `scene.projectEllipsoids(camera, models, out)` writes camera and visible projections into a `Float64Array` of length at least `16 + 22 × part count` and returns the projection count. [Buffer layout](https://github.com/1977744311/aiui-chuzhao3d/blob/main/src/index.js)
