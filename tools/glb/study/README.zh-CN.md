# 用不同来源的模型验证转换

[English](README.md) · **简体中文**

[同步对照](https://1977744311.github.io/aiui-chuzhao3d/compare.html?lang=zh-CN) · [结果与署名](../../../docs/credits.md) · [输入清单](fixtures.json) · [逐样本数据](../../../docs/data/grains.json)

## 重跑命令行验证

在仓库根目录使用 Node.js 22，先安装开发与转换工具依赖。只调整对照页时，执行 `npm run gallery:glb -- --published docs` 即可复用随仓库发布的样本。要从现有样本生成离线包，执行 `npm run gallery:glb -- --published dist/offline --offline`。输出目录必须是新目录。

```sh
npm ci
npm --prefix tools/glb ci
npm run build
npm run build:glb
mkdir -p dist
npm run study:glb -- dist/glb-cache dist/study --download
```

只有 `--download` 会取回尚未缓存的样本。下载地址固定到提交，SHA-256 不匹配就拒绝该文件。也可自行将 [清单](fixtures.json) 中的 `id.glb` 放入缓存，省略 `--download`。`--development`、`--holdout`、`--unseen` 可分别选取 13、7、5 个样本。完整取样经过两次转换，逐个启动独立的 Node 进程。限制 V8 老生代到 320 MiB，完整 RSS 还包括原生图像、堆外缓冲和 WebAssembly。

每个输入使用 `toon`，椭球上限 1,024，空间网格参数 72，`detail=auto`，颜色层边长上限 320，精确遮挡。不会根据输入名称选择拟合规则。`original.json` 与 `renamed.json` 记录去除名称后的几何与轨道摘要、逐帧 RGBA 摘要。`rename.mjs` 仅重写 GLB 的 JSON 名称和文件名，保留二进制块以及原节点、蒙皮和动画关系。

- [measure.mjs](measure.mjs) 按同一套设置生成椭球并重新导出标准 GLB，分别调用 glTF Validator 检查源文件和输出。
- [frames.mjs](frames.mjs) 独立绘制原始三角形与实时椭球。每段动作取两个相机角度、三个时刻，共六帧。若原网格接近画面边框，只由原网格决定整段缩放，两边和改名复测共用。报告保留空帧、裁切、最低分与各片段明细。
- 原网格参照使用基础颜色、至多 1,024 像素长边的贴图和四权重蒙皮，不模拟形变目标。源权重缺损时，左右两侧都使用相邻顶点推断的结果。`pair.bin` 是对照页使用的 gzip 压缩数据，内含独立的 `mesh` 和 `toon`。运行椭球只需后者。

## Blender 回读与浏览器测试

下列命令以 Blender 5.2、Chrome 和 Python Playwright 为例。`verify.py` 在干净的 Blender 后台进程中回读每个导出，校验物体、三角形、带贴图部件和动作数，切换各动作并抽取三个时刻。记录中出现中心移动仅说明有变化，不代表每个姿态正确。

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

第一条画廊构建命令创建单独的对照页和按需读取的样本，浏览器通过 HTTP 访问。离线构建会将公开样本打包到单个 HTML。仓库的 `npm start` 提供已发布版本的首页、转换页和同步对照页。要在本地重新生成发布页，指定 `docs` 作为画廊输出目录，并将总览图写入 `docs/grains.webp`。

## 内存复测

```sh
node --expose-gc --max-old-space-size=224 benchmarks/toon-memory.mjs dist/study/Fox/toon.json 240
uv run --no-project --with playwright python tools/glb/study/memory_browser.py dist/glb-cache/Fox.glb dist/browser-memory.json 48
```

两项测试主动请求回收。第一项保留所有已释放的句柄，用于观察外部缓冲是否被句柄间接引用。第二项在真实离线页面反复导入公开样本与随包潜航器，观察 JS 堆、DOM 和转换线程。两者都不能代替眼镜端长期运行测试。
