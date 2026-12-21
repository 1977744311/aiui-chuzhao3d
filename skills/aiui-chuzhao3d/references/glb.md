# Convert and review a GLB

**English** · [简体中文](glb.zh-CN.md) · [Converter](https://1977744311.github.io/aiui-chuzhao3d/convert.html?lang=en) · [Comparisons](https://1977744311.github.io/aiui-chuzhao3d/compare.html?lang=en) · [Options](https://github.com/1977744311/aiui-chuzhao3d/tree/main/tools/glb)

## Select the workflow

Export a self-contained binary glTF from Blender. Confirm which details, clips, target canvas and frame budget matter. Preserve the source and use new output directories.

- Use `toon` for stylized ellipsoids with surface colors and joint animation. Fit using connectivity, geometry, colors and weights. Avoid file-specific rules, bone-name heuristics, hand-built replacements and prerendered frames.
- Use `import` for a smaller editable static [assembly](authoring.md). Its `asset.json` contains no texture maps or rig. Use `toon.json` for colors and motion.
- Use `mesh` for a triangle reference or decimation. Install the separate player with `node <skill-dir>/scripts/install.mjs <app-root>/lib --mesh`. Report triangle and ellipsoid counts in their own units.

## Convert on the desktop

The skill contains the players. Run these commands from the full repository with Node.js 22+, or use the offline browser converter.

```sh
npm ci
npm --prefix tools/glb ci
npm run glb -- inspect input.glb
npm run glb -- toon input.glb dist/toon --parts 1024 --mode depth
npm run glb -- export dist/toon/toon.json dist/animated.glb --style grain
npm run toon-demo -- dist/toon/toon.json dist/preview --lang=en
```

`--detail auto` prioritizes prominent color regions. `--detail none` tests solid parts. `--parts 1024` sets an upper bound. Try 144 for smaller budgets. Keep `--half` results at 240 × 176 separate from 480 × 352.

## Verify the result

1. Copy `toon.js` and the standard SDK. Use [createToonPlayer](api.md#converted-ellipsoids) at the canvas pixel size. Choose an index or clip name, `clip:-1` for rest and `clear:true` for a full frame. Stop when hidden and dispose on unload.
2. Review source triangles, output parts, input and output clip counts, `warnings` and `reviewReasons` in `report.json`. Report `source.repairedSkinVertices` for `SKIN_WEIGHTS_INFERRED`. Motion is approximate. Missing valid neighbors prevent repair.
3. Inspect `validation.png` and `independent.rows` for missed and extra pixels, holes and recessed surfaces. Compare matching times and cameras at sharp bends and from behind. Silhouette IoU cannot establish visual fidelity. Morphs, complex materials, joint blending and transparency can be lost.
4. For Blender delivery, reopen `animated.glb` and verify objects, textures and clips. `adapted.glb` from the toon workflow contains static base geometry. Report glasses FPS only from device display traces.
