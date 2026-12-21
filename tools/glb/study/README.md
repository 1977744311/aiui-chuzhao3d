# Reproduce the GLB comparisons

**English** · [简体中文](README.zh-CN.md) · [Gallery](https://1977744311.github.io/aiui-chuzhao3d/compare.html?lang=en) · [Credits](../../../docs/credits.md) · [Inputs](fixtures.json) · [Results](../../../docs/data/grains.json)

## Rebuild just the page

From the repository root, use Node.js 22+ and install both sets of dependencies with `npm ci` and `npm --prefix tools/glb ci`. The published pairs include the mesh reference and converted ellipsoids. These commands reuse them without changing the data or downloading inputs.

```sh
npm run gallery:glb -- --published docs
npm run gallery:glb -- --published dist/offline --offline
```

Use `npm start` for the HTTP version or open `dist/offline/compare.html` directly.

## Recompute the measurements

```sh
npm ci
npm --prefix tools/glb ci
npm run build
npm run build:glb
mkdir -p dist
npm run study:glb -- dist/glb-cache dist/study --download
```

Only `--download` fetches missing assets. The [manifest](fixtures.json) pins revisions and SHA-256 hashes. Supply `id.glb` files in the cache to work offline. Select `--development`, `--holdout` or `--unseen` for the 13, 7 or 5 model subsets. Runs use a separate process per input with a 320 MiB V8 old-space limit. Native images, buffers and Wasm also contribute to RSS.

- [measure.mjs](measure.mjs) uses `toon`, a 1,024-part limit, grid 72, automatic surface colors up to 320 pixels and per-pixel visibility. glTF Validator checks inputs and re-exports.
- [rename.mjs](rename.mjs) changes names without changing binary data, hierarchy, skins or clips. Compare geometry, tracks and frame hashes in `original.json` and `renamed.json`.
- [frames.mjs](frames.mjs) compares triangles and ellipsoids at two angles and three times per clip. The source determines the framing. Both sides use the same inferred skin weights. The reference has base color, textures up to 1,024 pixels, four skin weights and no morph targets.

## Reopen in Blender and test the browser

Use Blender 5.2, Chrome and Python Playwright. The [Blender check](verify.py) counts objects, triangles, textured parts and actions and samples three times per clip. Motion alone cannot verify every pose.

```sh
for d in dist/study/*/; do
  blender -b --factory-startup --disable-autoexec -t 2 --python-exit-code 1 \
    --python tools/glb/study/verify.py -- "$d"
done
npm run gallery:glb -- dist/study dist/site
npm run gallery:glb -- dist/study dist/offline --offline
node tools/glb/study/overview.mjs dist/study dist/grains.webp
uv run --no-project --with playwright python tools/glb/study/check_browser.py dist/offline/compare.html
uv run --no-project --with playwright python tools/glb/study/check_converter.py dist/glb-cache dist/browser-exports
node tools/glb/study/check_downloads.mjs dist/browser-exports
```

The online page reads model pairs on demand. The offline page embeds them. The gallery builder emits a complete data directory when supplied with a study run.

## Check memory

```sh
node --expose-gc --max-old-space-size=224 benchmarks/toon-memory.mjs dist/study/Fox/toon.json 240
uv run --no-project --with playwright python tools/glb/study/memory_browser.py dist/glb-cache/Fox.glb dist/browser-memory.json 48
```

Both tests request garbage collection. The first retains disposed handles to detect buffers they may still reference. The second alternates the public model and the included submersible in the offline converter and checks heap, DOM and workers. Measure glasses memory separately.
