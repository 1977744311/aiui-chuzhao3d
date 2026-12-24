# aiui-chuzhao3d 开发约定

## 本机临时预览

临时素材、预览图、录屏和对比稿统一放在仓库根目录的 `dist/previews/<任务名>/`。这些文件和 `dist` 软链接都不提交到 Git。正式素材和源文件仍按项目原有约定存放。

本机的 `dist` 指向 `/Volumes/MacMini-Work/aiui-dist/steven/aiui-chuzhao3d/dist`。生成文件前确认 `MacMini-Work` 已挂载且软链接可写。若卷离线，先重新挂载。清理时只删除本次任务的子目录，保留软链接。
