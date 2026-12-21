# Roadmap · 路线图

[Current measurements · 当前实测](docs/validation.md) · [Changelog · 已发布](CHANGELOG.md)

## Priorities · 下一步

- **Sustained performance** — Track displayed FPS and long frames during continuous motion and mode changes.<br>
  **持续性能**　关注连续运行和切换遮挡方式时的显示帧率与长帧。
- **Memory and size** — Measure native heap usage after repeated scene changes. Keep working toward a 100 KiB runtime.<br>
  **内存与体积**　跟踪反复切换场景后的原生堆占用，运行时体积目标仍为 100 KiB。
- **Visibility** — Check thin parts, intersections and joints throughout animated turns.<br>
  **画面质量**　检查环绕和关节运动中薄片、相交部件的遮挡与连续性。

## Display targets · 显示帧率目标

| `depth` 逐像素 | `contour` 轮廓采样 | `painter` 中心排序 |
| ---: | ---: | ---: |
| 25 FPS | 40 FPS | 60 FPS |

Targets for [Cloud Post](examples/aiui) on RG glasses at 480 × 352, 57 parts, green highlights and full animation. Report short and sustained runs separately.

目标基于 RG 眼镜上的 57 件「云端邮差」，保留 480 × 352、单绿高光和完整动画。短测和长测分开报告。
