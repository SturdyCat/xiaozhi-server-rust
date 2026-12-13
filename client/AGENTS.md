# 前端客户端指引

继承[根指引](<../AGENTS.md>)。本文件只放前端平台/构建边界与入口链接；页面和表单维护见 [React 管理台指引](<admin-web/AGENTS.md>)。旧 Kotlin/Kuikly 管理台已下线删除，下线形态与回滚边界见[部署说明](<../docs/deployment.md>)。

## 当前管理台（admin-web）

- 当前管理台为 [React 管理台](<admin-web/AGENTS.md>)（`client/admin-web`，Vite + shadcn/ui + Tauri 2），生产静态目录 `client/admin-web/dist`；`[server].admin_dir` / `XIAOZHI_ADMIN_DIR` / Docker `/app/web` 默认指向此处。
- 前端构建：`pnpm --dir client/admin-web install && pnpm --dir client/admin-web build`（产物 `dist/` 与 `dist/em/`）；启用 Tauri 桌面壳需 Rust 工具链与 `src-tauri/` 配置。
- 前端检查：`pnpm --dir client/admin-web format:check` / `typecheck` / `build`；`/em/` 官方页由 `admin-web/scripts/sync-em.mjs` 白名单 4 文件同步进 `dist/em/`。

在 client 目录验证：

```bash
pnpm --dir admin-web typecheck
pnpm --dir admin-web build
```

## 旧端 Kotlin/Kuikly 管理台（已下线删除）

- 旧端源码（`shared/`、`gearuiKit/`、`apps/macosApp/` 及各旧宿主、Gradle 构建链）已删除；历史取舍与回滚边界见[部署说明](<../docs/deployment.md>)「旧端下线形态与回滚边界」。
- `apps/h5App/em/`（官方 `/em/` 页源目录，13 文件）**保留**，`sync-em.mjs` 白名单 4 文件同步进 `dist/em/`。

## 上级入口

[上级 AGENTS](<../AGENTS.md>)

## 下级入口

- [React 管理台](<admin-web/AGENTS.md>)：当前管理台开发环境与维护入口。
