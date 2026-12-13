# GearUI 许可留痕（历史 vendored 依赖）

旧端 Kotlin/Kuikly 管理台曾以 vendored 方式引入 GearUI 组件库（源码位于旧 `client/gearuiKit/`）。
旧端源码已整体删除，当前管理台为 `client/admin-web`（React + Vite + shadcn/ui + Tauri 2），
不再依赖 GearUI。

本目录保留 GearUI 的三份许可文件作为 Apache-2.0 溯源留痕（先于旧端源码删除归档）：

- `LICENSE`：Apache License 2.0 全文。
- `NOTICE`：上游版权声明。
- `THIRD_PARTY_NOTICES.md`：GearUI 自身的第三方依赖声明。

这些文件仅为历史合规留痕，不参与当前构建；当前构建不引入 GearUI。
