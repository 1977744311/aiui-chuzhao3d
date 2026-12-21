# Cloud Post on Rokid AIUI

**English** · [简体中文](README.zh-CN.md) · [Browser demo](https://1977744311.github.io/aiui-chuzhao3d/?lang=en&model=plane)

The plane and pilot use 57 ellipsoids. The propeller spins and the pilot blinks. The project includes the model, materials and animation and runs offline.

## Run the example

1. [Download the v0.7.0 example](https://github.com/1977744311/aiui-chuzhao3d/releases/download/v0.7.0/chuzhao3d-v0.7.0.zip) or clone the repository. The original example has Chinese controls. For English controls, run `npm run demo -- flight dist/flight-en --lang=en` from the current source checkout.
2. Open `examples/aiui` or the generated `dist/flight-en` folder in AIUI Studio. Its root contains [app.json](app.json). The entry point is [pages/index/index.ink](pages/index/index.ink).
3. Preview the app. Tap or press Enter to take the plane apart and reassemble it. Swipe to turn. Up and down arrow keys rotate the model by 35° per press.

| Assembled | Exploded |
| --- | --- |
| ![Assembled on second-generation RG](../../docs/data/rg2/flight-0.png) | ![Exploded on second-generation RG](../../docs/data/rg2/flight-1.png) |

These early system captures show the green canvas on second-generation RG glasses. Lens brightness can differ. [First-generation RG measurements](../../docs/validation.md)

## Make a change

- Adjust the ear radii or `wink` keyframes in [flight.js](models/flight.js). Change `onKeyUp` or the target of `spread` on the [page](pages/index/index.ink) to adjust turning or disassembly.
- Run `npm run demo -- flight dist/contour contour --lang=en` for sampled visibility. Inspect the wing root and propeller from the side.
- Run `npm run demo -- flight dist/auto auto --lang=en` for adaptive shading. Set `quality:'auto', targetFPS:25` on the scene and remove the fixed `quality:'gloss'` override on `plane.draw` when integrating by hand. Read `auto?.level` and `auto?.simplified` for the current frame. The target sets a budget.

Use a new output directory each time. Generate labels on the desktop and reuse the same runtime on glasses.

Create the scene and model once. For frequent visibility changes, keep one scene per mode and one renderer per canvas. [Canvas Boost](https://github.com/1977744311/aiui-canvas-boost) clears, schedules and submits each frame. Pause on hide, resume on show and destroy the loop before disposing of the scene. Recreating scenes can increase [native heap usage](../../docs/validation.md#memory).

[First frame](../../README.md#quick-start) · [API](../../skills/aiui-chuzhao3d/references/api.md) · [Agent authoring](../../skills/aiui-chuzhao3d/references/authoring.md)
