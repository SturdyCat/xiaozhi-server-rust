# 旧端（非 Tauri 2）UI 资产清除 —— 精确删除清单与构建链改造方案

| 项 | 值 |
|---|---|
| 作者 | 架构师 高见远（Gao） |
| 状态 | **方案稿，待批准；本轮未执行任何删除/修改** |
| 调查方式 | 全只读：`git ls-files` / `git status` / `git grep` / `Grep` / `Read`；行号以当前工作区文件为准 |
| 保护声明 | 工作区 **28 个已暂存改动**（`client/admin-web` 工作流重构 24 个 + `docs/plans/voiceflow-admin-ui-*` 4 个）为本方案绝对禁区；只读核查过，未改动、未取消暂存 |
| 边界声明 | `docs/` 下历史文档（含 `docs/plans/admin-web-migration/*`、`gearui-kit-migration-*`、`legacy-docs-curation-plan.md`）由**另一路成员**负责，本方案只登记引用，不提出清理执行 |
| 目标 | 仓库只保留一条 Tauri 2 / admin-web UI 主线；server 配置与构建链中的旧端引用一并清理并改对 |

---

## 0. 执行摘要（先看与起步盘点的差异）

核实结果与 team-lead 起步盘点**一致的部分**：文件数、em/ 必须保留、gradle 链范围、28 暂存改动禁区。

核实后发现**四处重要差异 / 新事实**，直接影响执行顺序：

1. **Dockerfile 的 Gradle `web` 阶段已经是"死阶段"**：全文件无任何 `COPY --from=web`（唯一的跨阶段静态页引用是 `:306 COPY --from=admin-web .../dist/index.html /tmp/.web-stage-done` 与 `:456 COPY --from=admin-web .../dist /app/web`）。BuildKit 会剪枝该阶段，因此"删源码不改 Dockerfile"在**当前**版本下不一定让 ACR 构建立刻失败；但该阶段仍含 `COPY client/shared`、`client/gearuiKit`、`client/apps/h5App` 与两条 `publishWeb` RUN，是死代码与未来回归陷阱，**仍必须先删阶段、后删源码**。
2. **server 侧主链已经切到 admin-web**：`server/src/config.rs:588` 默认 `../client/admin-web/dist`、`server/src/dev.rs:91` 同值、`server/config.example.toml:25` 同值、`server/src/gateway/ws/mod.rs:31/147/356` 文案已是 admin-web、`dev-server.sh:7` 已是 `client/admin-web/dist`。唯一陈旧点是 **`server/config.toml:13-16`**——且该文件是 **git 未跟踪、被 `server/.gitignore:2` 忽略的本地文件**（`git ls-files` 查不到），不能用 git 恢复，改前需手工备份；它不入库、不进镜像，修复它的收益仅是本机口径一致。
3. **`tools/admin_ui_browser_check.mjs` 是旧端硬依赖**：`:4` 逐字写 "Requires a freshly published `client/apps/h5App/web` artifact"，`:15` `const built = path.join(root, 'client/apps/h5App/web')`，`:52-54` 读 `index.html` + `nativevue2.js` + `h5App.js`，`:41` 断言对象是 "actual published Kuikly H5 bundles"。删 `web/` 后此脚本必挂，属于**必须先处置的强依赖**（建议整脚本删除，见 §5-2）。
4. **Dockerfile 里不存在 `client/scripts/` 的 COPY**（已逐行核对全部 20 条 COPY）。`client/scripts/*.py` 是 Kotlin codemod，随 Gradle 链删除即可；`.dockerignore:29` 的 `scripts` 排除与 `:99-100` 的 admin-web 例外必须保持不动，否则 `sync-em.mjs` 进不了构建上下文。

**规模**：拟删 git 跟踪文件 **581 个**（client 侧）+ `tools/admin_ui_browser_check.mjs` 1 个 = **582 个**；`client/apps/h5App/em/` 的 **13 个文件全部保留**；`client/sharedCompose/` 跟踪文件数 0（空壳）。

---

## 1. 逐目录删除清单

"git 跟踪文件数"由 `git ls-files <path> | wc -l` 实测；未跟踪的生成物单列。

| 路径 | git 跟踪文件数 | 用途 | 删除理由 | 保留例外 |
|---|---:|---|---|---|
| `client/shared/` | 187 | KMP 共享层：`@Page` 页面、配置表单/状态、测试台、BLE codec、`ConfigSections.kt` 等；含 `src/macosArm64Main/` 与 `webpack.config.d/` | 旧 Kuikly UI 业务源码，生产 DAG 已无消费者；配置契约已由 `client/admin-web` 承接 | 无。原文中"配置分区两边同步"口径需从 `client/admin-web/AGENTS.md:165` 移除 |
| `client/gearuiKit/` | 290 | vendored GearUI（Apache-2.0）：`src/` 284 + `tokens/`、`scripts/`、`build.gradle.kts`、`LICENSE`、`NOTICE`、`THIRD_PARTY_NOTICES.md` 各 1 | 仅被 `client/shared` 依赖；Tauri 2 主线用 React/shadcn，无 Kotlin 组件消费者 | **许可文件处置未定**：`LICENSE`/`NOTICE`/`THIRD_PARTY_NOTICES.md` 是否归档由用户拍板（§5-1）；若要归档，先复制再删源码 |
| `client/apps/macosApp/` | 42 | Mac Catalyst 宿主 + `XiaoZhiModule+*.m` 原生桥 + Xcode 工程 + `AGENTS.md` | 旧 macOS 宿主，与 Tauri 2 桌面壳（`admin-web/src-tauri/`）无关 | 无；本地 `Pods/`（未跟踪）随目录清理 |
| `client/apps/iosApp/` | 5 | 旧 iOS 宿主（KuiklyRenderViewController 等） | 旧宿主 | 无 |
| `client/apps/androidApp/` | 5 | 旧 Android 宿主 + Gradle 模块脚本 | 旧宿主 | 无 |
| `client/apps/ohosApp/` | 4 | 旧 HarmonyOS 宿主 | 旧宿主 | 无 |
| `client/apps/h5App/web/` | 1 | `index.html`（旧 `publishWeb` 产物入口，含 `nativevue2.js`/`h5App.js` 引用） | 旧端静态页入口；`dev-server.sh`、`config.rs`、`Dockerfile` 均已不再指向它 | 无；**须先删/改 `tools/admin_ui_browser_check.mjs`**，并确认存量实例 `admin_dir` 已切走 |
| `client/apps/h5App/src/` | 6 | `jsMain` Kotlin 壳（`Main.kt`、`EchoMuseOfficialViewHost.kt` 等） | 旧端 JS 编译入口 | 无 |
| `client/apps/h5App/tests/` | 3 | `nlu-model` / `plugins-list` / `workflow-mode` 浏览器测试 | 旧端测试 | 无 |
| `client/apps/h5App/build.gradle.kts`、`x.txt` | 2 | Gradle 模块声明 + 占位文本（`DATA`） | 随 Gradle 链删除 | 无 |
| **`client/apps/h5App/em/`** | **13** | `/em/` EchoMuse 官方页**唯一来源**：`index.html`、`static/{adapter,dashboard,host}.js`、`dashboard.jsx`、`tests/*.cjs`(5)、`README*`、`LICENSE` | **不删** | **13 文件全保留**。`sync-em.mjs:27` 从这里拷白名单 4 文件；`Dockerfile:262-265` 从这里 COPY；`tools/build_em_dashboard.sh`  regeneration 依赖 `dashboard.jsx`；`tools/admin_web_switch_check.sh:12` 溯源注释仍有效 |
| `client/adminCoreTests/` | 24 | 旧配置表单纯 Kotlin 测试（`src/` 23 + `build.gradle.kts`） | 旧端测试，随 `:shared` 删除 | 无 |
| `client/bleProtocolTests/` | 2 | 旧 BLE codec 测试（`src/` 1 + `build.gradle.kts`） | 旧端测试 | 无 |
| Gradle 构建链（10 个跟踪文件） | 10 | `settings.gradle.kts`、`build.gradle.kts`、`gradle.properties`、`gradlew`、`gradlew.bat`、`gradle/wrapper/{gradle-wrapper.jar,gradle-wrapper.properties}`、`kotlin-js-store/yarn.lock`、`scripts/{patch_framework_macabi.py,codemod_compose_state.py}` | 全链仅服务 KMP/Kuikly 构建；生产与 dev 均改走 pnpm | 无。`client/.gitignore` 中对应规则需同步清理 |
| `client/sharedCompose/` | 0 | 空壳（历史 material3 补丁模块已删） | 无内容，去掉空目录 | 无 |
| 生成物/缓存（未跟踪，0） | 0 | 实测存在：`client/build/`、`client/.gradle/`、`client/.kotlin/`、`client/apps/macosApp/Pods/` | 旧构建缓存，删本地副本 | **不要删** `client/admin-web/dist/` 与 `client/admin-web/public/em/`（当前 dev server 与本地验收需要；均为 gitignored 生成物） |
| `tools/admin_ui_browser_check.mjs` | 1 | 旧 Kuikly H5 真 Chrome smoke（280 行） | 硬编码旧产物路径与旧 bundle，删 `web/` 后不可用 | 建议删除；若决定改造需另立任务（§5-2） |

合计：`187+290+42+5+5+4+(1+6+3+2)+24+2+10 = 581` 个 client 跟踪文件 + 1 个工具脚本。

**明确保留清单**（不得误删）：`client/admin-web/` 全部（含 28 暂存改动中的 24 个文件）、`client/admin-web/src-tauri/`、`client/apps/h5App/em/` 13 文件、`client/AGENTS.md`、`client/.gitignore`（改后保留）、`server/` 全部、`tools/` 除上述脚本外全部。

---

## 2. 构建链改造方案

### 2.1 Dockerfile：删掉死掉的 Gradle 阶段，admin-web 单 RUN 收口

#### 2.1.1 现状结构（实测）

```
HEADER 1-141（七次事故史 + 阶段说明）
  ├─ web        :149-250  FROM gradle:8.14.5-jdk17-jammy AS web   ← 已无任何 COPY --from=web，BuildKit 剪枝
  ├─ admin-web  :258-283  FROM node:22-alpine AS admin-web        ← pnpm build，已含 sync-em + dist/em 断言
  ├─ build      :289-401  FROM rust:1.95-bookworm AS build        ← :306 以 admin-web 产物建串行屏障
  ├─ system-plugins :403-426  FROM build AS system-plugins
  └─ runtime    :428-493  FROM debian:bookworm-slim AS runtime    ← :456 COPY --from=admin-web dist → /app/web
```

生产 DAG 已经是 `admin-web → build → runtime`（+ `system-plugins` 派生自 `build`）。**新的 web 阶段不需要"构建 admin-web/dist"——它已经这么做了**；本轮要做的是**删掉 web 阶段定义及其 ARG/CI 残留**，让仓库里不再有旧端构建入口。

#### 2.1.2 逐段处置表

| 现状行 | 内容 | 处置 |
|---|---|---|
| `:1-13` | syntax 指令、发布链路（ACR 源码自动构建 / GHA 手动） | **保留** |
| `:15-39` | 构建内存：Gradle/Kotlin daemon/webpack 三个堆 + 两条硬约束（①`CARGO_BUILD_JOBS` ②`COPY --from=<静态页 stage>` 串行屏障） | **重写**：删 Gradle/Kotlin/webpack 堆口径与 `GRADLE_*` 说明；保留①中的 `CARGO_BUILD_JOBS`（ARG 默认 2，GHA 传 4）与②中的 admin-web→build 屏障，明确"勿删" |
| `:41-79` | 第三/四/五次复现：sharedCompose 漏 COPY、双 webpack OOM、两条 RUN 拆分 | **删除**：全部是已删 KMP 链的专属结论；需要时看 git 历史与 `docs/plans/admin-web-migration/w15-*`（由文档路保管） |
| `:80-94` | 第六次复现：`plugins/mod.rs` 的 `#[path]` 层数与 `COPY plugins /plugins` | **保留原文**：这是 Rust 侧现行约束，与旧端无关 |
| `:96-110` | 第七次复现：KGP/Yarn `downloadBaseUrl`、`kotlinYarnSetup` 504 | **删除**：旧端构建专属 |
| `:111-121` | L1 层缓存 / L2 内容缓存 | **改写**：L2 只保留 cargo registry/git（注释改为"Rust 两条 cargo RUN 共挂"）；删 Gradle 用户主目录与"Gradle 发行版由基础镜像提供"；L1 改为"admin-web / build / system-plugins 各 stage 层跨次复用" |
| `:122-128` | 阶段清单 | **改**：删 `web —— [保留定义…]` 行；改为 `生产 DAG = admin-web → build → runtime；system-plugins 派生自 build` |
| `:130-131` | 运行期 URL/同源说明 | **保留** |
| `:133-140` | W15-1 软下线注（"web 阶段定义原位保留可回滚"） | **重写**：改为"旧端 Gradle web 阶段与 KMP 源码已删除；`/em/` 源目录 13 文件保留仅供 `sync-em.mjs` 使用；GRADLE_* build-args 已从 Dockerfile 与 GHA 同步移除" |
| **`:143-250`** | **整个 `web` 阶段**：7 条旧端 COPY（`:158-163`、`:188-191`）、版本核对 RUN、源码断言 RUN、`ARG GRADLE_XMX/KOTLIN_DAEMON_XMX/NODE_MAX_OLD_SPACE/GRADLE_MAX_WORKERS`（`:214-217`）、两条 `:shared`/`:apps:h5App` 编译+`publishWeb` RUN（`:228-245`）、产物断言说明（`:246-250`） | **整段删除**（约 108 行）。这是本轮 Dockerfile 的主体改动；删后 `NODE_OPTIONS=--max-old-space-size` 也随第二条 RUN 消失 |
| `:252-283` | `admin-web` 阶段 | **保留原样**。特别注意 `:262-265` 的 4 条 `COPY client/apps/h5App/em/...` **不能动**（em 源保留，路径不变）；`:277-283` 的单条 `pnpm build` + 产物断言已是目标形态 |
| `:298-306` | 串行屏障 `COPY --from=admin-web .../dist/index.html /tmp/.web-stage-done` | **保留 COPY 不动**；改注释：删 `:304-305`"web 阶段仍保留定义"，改为"旧端 web 阶段已删除，静态页唯一来源为 admin-web 阶段" |
| `:308-426` | `CARGO_BUILD_JOBS`、`RUSTFLAGS`、sherpa 预取、cargo RUN、system-plugins | **保留**；其中 `:311` 注释里的"与 web 峰值错开"改为"与 admin-web 峰值错开" |
| `:453-456` | runtime 静态页 COPY | **保留**；`:455` 注释可精简为"静态页来自 admin-web stage 自建的 React SPA dist/（含 /em/ 白名单 4 文件）" |
| `:471-493` | ENV / HEALTHCHECK / ENTRYPOINT | **保留**；`XIAOZHI_ADMIN_DIR=/app/web` 不动 |

#### 2.1.3 建议的新文件头（替换 `:15-39` + `:41-79` + `:96-140` 的合并稿）

```dockerfile
# 🚨 构建内存（ACR 4–8GB 构建机；旧 Gradle/Kotlin web 阶段已随旧端源码删除）：
#   ① build 阶段 CARGO_BUILD_JOBS（ARG，默认 2；GHA 16GB 档传 4）——本依赖树含
#      ort/tokenizers/sherpa-onnx，单 rustc 1.5–2.5GB，不限制会按核数开满并 OOM。
#   ② build 阶段以 `COPY --from=admin-web /src/client/admin-web/dist/index.html
#      /tmp/.web-stage-done` 建立串行屏障：admin-web 先跑完，cargo 才开始，
#      峰值永不同时出现。⛔ 两条都是硬约束，任何档位都勿删。
#   📚 七次 ACR/GHA 事故的完整复盘（OOM / 漏 COPY / #[path] 层数 / 依赖下载链）
#      见 git 历史与 docs/plans/admin-web-migration/w15-*.md；
#      其中 KMP/Gradle/webpack 专属结论已随旧端构建链作废，勿再据此调参。
#
# ♻️ 构建缓存：
#   L1 —— GHA buildx type=gha,mode=max 跨次复用 admin-web / build / system-plugins 各 stage 层；
#   L2 —— RUN --mount=type=cache：cargo registry/git（build 的两条 cargo RUN 共挂）。
#   首次冷建无缓存；GHA 仓库级缓存 10GB（LRU 逐出，超限只是退化成冷建）。
#   ACR 控制台源码自动构建若重新启用，须先确认构建机支持 BuildKit。
#
# 阶段（生产 DAG = admin-web → build → runtime；system-plugins 派生自 build）：
#   admin-web —— node/pnpm 构建 React SPA → client/admin-web/dist（含 /em/ 白名单 4 文件）
#   build —— Rust server（--no-default-features --features sherpa,nlu,wasm-plugins）
#   system-plugins —— 从源码构建官方 WASM 插件
#   运行时 —— debian-slim：同源托管 管理页(/) + /api + /api/ws
#
# /em/ 官方页唯一来源是 client/apps/h5App/em/（13 文件保留，非管理台资产）。
# admin-web 的 scripts/sync-em.mjs 在 pnpm build 内将白名单 4 文件同步到 dist/em/。
```

#### 2.1.4 改造后的构建命令与验收

```bash
# 与现行完全一致——不需要 --target，不需要额外 build-arg
docker build -t xiaozhi-server .

# 只看前端阶段（验证 em 同步与产物断言）
docker build --target admin-web -t admin-web-check .
```

镜像内 `/app/web` 应含 `index.html`（React SPA，`<title>小智管理台</title>`）、`logo.png`、`assets/`、`em/index.html`、`em/static/{adapter.js,dashboard.js,host.js}`。

**关于"编译与 publishWeb 拆两条 RUN 降 OOM 的历史约定"**：`publishWeb` 整条已删，`admin-web` 只剩一条 `pnpm build` RUN（`sync-em.mjs → tsc → vite build`），Kotlin daemon 残留进程不复存在，**无需再拆 RUN**；跨阶段的 `CARGO_BUILD_JOBS` 与 admin-web→build 串行屏障必须保留（见上）。

**关于"root 阶段的 `client/scripts/` COPY"**：核实结果——Dockerfile 没有任何 `client/scripts` COPY；`.dockerignore:29` 的 `scripts` 排除规则与 `:99-100` 的 `!client/admin-web/scripts/` 例外保持原样即可，否则 `sync-em.mjs` 丢失会导致 `pnpm build` 失败。

**关于文件头事故史**：采用"保留史实、精简现行口径"——删掉 Gradle 专属的第三/四/五/七次与堆参数，保留第六次 Rust `#[path]` 教训和跨阶段内存约束，并用一行指向 git 历史 / w15 文档。不要把 141 行原样搬进新文件（其中 70+ 行会指向不存在的模块）。

### 2.2 server 配置：仓库侧已就绪，只需改本地 config.toml + 存量迁移口径

| 文件 | 当前状态（核实） | 本轮动作 |
|---|---|---|
| `server/src/config.rs:582-589` | `default_admin_dir()` 已返回 `../client/admin-web/dist`，注释已含"SQLite 可写字段/空库首启/env 最后覆盖" | **无需改** |
| `server/src/dev.rs:83-94` | `--dev` 兜底已是 `CARGO_MANIFEST_DIR/../client/admin-web/dist` | **无需改** |
| `server/config.example.toml:18-25` | 已是 `../client/admin-web/dist`，并已有存量迁移警告 | **无需改** |
| `server/src/gateway/ws/mod.rs:31/147/356` | 注释与 `admin_missing` 中文提示均已改为 admin-web/dist + pnpm 构建 | **无需改** |
| `dev-server.sh:3-27` | `DEFAULT_WEB=$ROOT/client/admin-web/dist`，`--build-web` 已废弃，检查 `index.html`/`em/index.html` | 函数体**无需改**；仅 `:4`、`:9` 注释里的"旧端 Kotlin/Kuikly 产物保留/Gradle publishWeb"改为"旧端已删除" |
| **`server/config.toml:13-16`** | 仍是 `admin_dir = "../client/apps/h5App/web"`，注释仍写 Kuikly/publishWeb | **改**：整段替换为 `config.example.toml:18-25` 的现行文本（含迁移警告）。⚠️ 该文件是 **git 未跟踪、被 `server/.gitignore:2` 忽略的本地文件**；`git` 无法恢复，改前手工 `cp server/config.toml server/config.toml.bak`（注意 `.bak` 也被忽略，不会污染暂存区）；不入库、不进 Docker（`.dockerignore:90`） |
| `plugins/registry/projection.rs:114` | `"server.admin_dir"` 是 SQLite 可写字段 | 代码**无需改**，但它是存量实例迁移的根因 |
| `server/src/main.rs:332-337` | `XIAOZHI_ADMIN_DIR` 最后覆盖、优先、不写回 | 代码**无需改** |
| `client/admin-web/src/components/config/ServerSection.tsx:64` | 管理页可编辑 `server.admin_dir`；**属于 28 暂存禁区** | **本轮不碰**；仅登记（见 §3-B） |

**存量实例迁移口径（写进交付说明，不改代码）**：

1. 优先级：`XIAOZHI_ADMIN_DIR` 环境变量 > SQLite 库内 `server.admin_dir` > `config.rs` 内置默认。改代码默认值/示例文件**只影响空库首次启动落库**，存量实例的库内旧值不会变。
2. Docker 部署：镜像已内置 `XIAOZHI_ADMIN_DIR=/app/web`（`Dockerfile:480`），且 `/app/web` 由 admin-web stage 提供；**镜像升级后自动生效**，无需额外操作。env 覆盖不写回，`GET /api/config` 仍显示库内旧值——这是已知表现，不要误判为"没切过去"。
3. 裸机/非容器存量实例，二选一：
   - **临时/灰度**：启动前 `export XIAOZHI_ADMIN_DIR="$(pwd)/client/admin-web/dist"`（绝对路径最稳），重启 server；立即生效、不写库。
   - **持久化**：管理页 `PUT /api/config` 改 `server.admin_dir` 为 `client/admin-web/dist` 的绝对路径并重启；注意 `ServerSection.tsx:72-74` 的警告——改路径后当前页可能加载不出来，建议在切之前用 env 兜住，或直接用 API 调用。
4. **时序强约束**：必须先部署/构建好 `client/admin-web/dist`（含 `em/`），**再**切 `admin_dir`，**最后**删 `client/apps/h5App/web/index.html`。顺序颠倒会让 server 返回中文 `管理页面未找到` 提示（虽不会崩，但管理台不可用）。
5. 删源码后不能靠"把 `admin_dir` 改回旧路径"回滚——旧产物已不存在；完整回滚必须从 git 恢复文件并重新构建旧产物（见 §4.3）。

### 2.3 tools / 脚本

| 文件 | 处置 | 依据与细节 |
|---|---|---|
| `client/admin-web/scripts/sync-em.mjs` | **无需改** | `:27` `EM_SOURCE_DIR = ../apps/h5App/em` 路径不变（em 13 文件保留）；白名单 4 文件与 `:47` 的错误提示文案仍准确；`:18` 注释"源目录 13 文件原位保留"继续成立 |
| `tools/build_em_dashboard.sh` | **保留脚本本体，改注释** | 本体只用 esbuild 把 `em/static/dashboard.jsx` 编成 `dashboard.js` 并写 `README.sha256`，**不调用 Gradle**。但 `:10-12` 说"`verifyEmBundle` 用它校验、忘了重跑 `:apps:h5App:publishWeb` 直接失败"——Gradle 校验器已删，改为"dashboard.js 入库且被 `sync-em.mjs` 拷进 dist/em，改 jsx 后须重跑本脚本"。脚本仍必要（产物是跟踪文件） |
| `tools/admin_web_switch_check.sh` | **无需改** | 只做 HTTP/WS 断言；`:12` 提到 `client/apps/h5App/em/index.html:571` 的 `id="root"` 溯源，em 保留后仍有效；`:69-75` 的"不含旧端 Kuikly 特征"负断言在删除后反而成为永久守护 |
| `tools/admin_ui_browser_check.mjs` | **建议删除**（待拍板 §5-2） | 硬编码旧产物（`:4/:15/:52-54`）与旧 bundle 断言（`:41`），删 `web/` 后不可用；其 fixture 契约（旧测试台 action 表 `:26-40`）也不对应 React 管理台。`docs/voice-pipeline.md:95` 的链接由文档路处理 |
| `dev-server.sh` | 仅改注释 | `:4`、`:9` 的"旧端产物保留/Gradle publishWeb"口径改为"旧端已删除；前端构建走 pnpm" |
| `docker-entrypoint.sh` | **核实无需改** | 对 `h5App/shared/gearui/gradle/admin-web/dist/web` 全部关键词 grep 命中数 **0** |

### 2.4 `.dockerignore` / `.gitignore`

**`.dockerignore`**（现行 104 行，按段处置）：

| 行 | 处置 |
|---|---|
| `:2-4` 头部"镜像三个阶段：web(Gradle)+build+运行" | 改写为"admin-web / build(+system-plugins) / runtime" |
| `:41-45` 排除 `client/apps/{androidApp,iosApp,macosApp,ohosApp}` | 删除（目录已不存在）；保留也无功能影响，但属于悬空口径 |
| `:47-56` Gradle/Kotlin 产物与 `kotlin-js-store` 警告 | 删除 Gradle 专属行（`**/.gradle`、`.kotlin`、`:54-56` 警告）；**保留** `**/node_modules` 与 `*.log`（admin-web pnpm 构建需要前者失效隔离） |
| `:58-62` `client/apps/h5App/web/*.js`、`web/em/` 排除 | 删除（`web/` 已删） |
| `:64-68` "Gradle 构建脚本必须保留"整段 | 删除（含已不存在的 `sharedCompose` 提示） |
| `:94-104` admin-web 例外 | **原样保留**：`!client/admin-web/scripts/`、`!client/admin-web/scripts/**`、`!client/admin-web/public/logo.png`；否则 `sync-em.mjs` / `/logo.png` 丢失，镜像构建必失败 |

**`client/.gitignore`**：删 `:1-5` Gradle 段（保留 `build/` 通用规则可自行决定）、`:7-31` Android/iOS/OHOS 段、`:32-48` KMP 与 h5App publishWeb 产物段；保留 `:50` `.DS_Store` 与 admin-web 自身的 `client/admin-web/.gitignore`（不动）。

**根 `.gitignore`**：仅 `:5` 注释提到"client Gradle 的 debug 变体"，`!:6 !plugins-src/debug/` 规则本身要保留——改注释为"非 target 的构建产物"，不动规则；`:37` 的 KuiklyUI 技能库引用说明由文档路登记。

### 2.5 CI（`.github/workflows/docker-amd64.yml`）

核实：唯一 workflow，**没有旧端构建步骤**（无 gradle setup、无 `./gradlew` 调用），静态守卫 `:69-93` 也不含旧端 grep。需要清理的是注释与失效 build-args：

| 行 | 处置 |
|---|---|
| `:15-23` 构建档位说明 | 删 `:19`（`GRADLE_XMX`/`KOTLIN_DAEMON_XMX`）、`:21`（`GRADLE_MAX_WORKERS`）、`:22-23` 中"`web→build` 的 COPY 屏障"改为"`admin-web→build` 串行屏障不动"；`NODE_MAX_OLD_SPACE` 随 Dockerfile ARG 一起删除（见 §5-4 备选） |
| `:25-31` 缓存说明 | `:28-29` 删"Gradle 用户主目录"、改为"cargo registry/git 的 RUN --mount 缓存"；L1 层缓存说明保留 |
| `:144-149` build-args | 删除 `GRADLE_XMX=2048m`、`KOTLIN_DAEMON_XMX=2048m`、`NODE_MAX_OLD_SPACE=3072`、`GRADLE_MAX_WORKERS=2`；只保留 `CARGO_BUILD_JOBS=4`。未被 Dockerfile 声明的 build-args 虽无害（会被引擎忽略），但属于误导性残留 |
| `:69-93` 静态守卫 | 无需删；可选加固（P2）：增加 `grep -Fq 'COPY --from=admin-web /src/client/admin-web/dist /app/web' Dockerfile` 与"Dockerfile 不含 `AS web`"的反向断言，防止旧端阶段回归 |

`docker-compose.yml:14-16` 头部注释仍写"三阶段构建：web 阶段构建 Kuikly H5 管理页"——改为"admin-web 阶段构建 React SPA（含 /em/）+ Rust 阶段编译 server"。compose 的 `environment` 未覆盖 `XIAOZHI_ADMIN_DIR`，依赖镜像内置值，**无需改配置**。

---

## 3. 跨文件引用扫描结果

**方法**：`git grep -n -I` 覆盖路径模式 `client/{shared,gearuiKit,apps/(macosApp|iosApp|androidApp|ohosApp|h5App/(web|src|tests)),adminCoreTests,bleProtocolTests,sharedCompose,gradle*,settings.gradle.kts,build.gradle.kts,kotlin-js-store,scripts/*}` + 关键词 `publishWeb|gearuiKit|sharedCompose`，并对保留区做第二轮宽扫描（`kuikly|gradle|h5App|gearui|kotlin|publishWeb|catalyst`）。

**统计**：精确路径扫描命中 **220 行**，其中 `docs/` 下 **155 行**（另一路负责）、非 docs **65 行**；宽扫描在非旧端目录另有 319 行（多数为泛词误命中，已逐条判定）。

**处置标记**：`删` = 随资产删除或整文件删除；`改` = 需改文本（构建/配置优先，注释其次）；`留` = 核实后不改（含"已迁移""史实已标注""契约成因"）；`禁` = 28 暂存禁区，只登记。

### A. 构建/配置强相关（阶段 1 必须处理）

| 位置 | 命中内容 | 处置 |
|---|---|---|
| `Dockerfile:44,51,104,144,158-163,181-191,199,201` | 旧端 COPY、 Gradle 基线、sharedCompose 事故史 | **删/改**（§2.1.2 逐段表） |
| `.dockerignore:2-4,41-45,47-56,58-62,64-68` | web(Gradle) 阶段、旧宿主排除、publishWeb 产物、Gradle 脚本"必须保留" | **删/改**（§2.4）；`:94-104` 例外**留** |
| `.github/workflows/docker-amd64.yml:19,21,22-23,28-29,146-149` | `GRADLE_*` / `NODE_MAX_OLD_SPACE` build-args 与缓存注释 | **改**（§2.5） |
| `client/.gitignore:1-48` | Gradle / 三端宿主 / h5App publishWeb 产物规则 | **删/改**（§2.4） |
| `docker-compose.yml:14-16` | "三阶段 web 阶段构建 Kuikly H5" | **改** |
| `server/config.toml:13-16` | `admin_dir = "../client/apps/h5App/web"` | **改**（本地未跟踪文件，先备份） |
| `dev-server.sh:4,9` | 旧端软下线/Gradle 注释 | **改**（仅注释） |
| `tools/admin_ui_browser_check.mjs:4,15,41,52-54` | 硬编码 `client/apps/h5App/web` 与旧 bundle | **删**（整脚本） |
| `tools/build_em_dashboard.sh:10-12` | `verifyEmBundle` / `publishWeb` 注释 | **改**（仅注释，本体留） |
| `tools/admin_web_switch_check.sh:12` | em 源路径溯源 | **留**（em 保留，注释仍真） |
| `docker-entrypoint.sh` | 0 命中 | **留**（核实无误） |
| `client/admin-web/scripts/sync-em.mjs:5,18,27,47` | em 源路径与白名单说明 | **留**（em 保留，无需改） |

### B. 文档/注释登记（阶段 3；禁区不动）

| 位置 | 命中内容 | 处置 |
|---|---|---|
| `README.md:139` | 目录树 `└── shared/ gearuiKit/ apps/macosApp/ # 旧 Kotlin/Kuikly 管理台：W15 软下线归档，保留但不构建` | **改**（删除该行；`:3/28/88-97/135-138` 的 admin-web 口径已正确，**留**） |
| `AGENTS.md:17` | "React 管理台…与旧端原生宿主归档" | **改**（去掉"旧端原生宿主归档"） |
| `client/AGENTS.md:3,18-21,30-31` | "旧端源码位于 shared/gearuiKit/macosApp/em" + 归档章节 + 两条指向将删 `AGENTS.md` 的下级链接 | **改**（删旧端章节与悬空链接；保留 em 说明并移入"当前管理台"章节；`:5-16` **留**） |
| `client/admin-web/AGENTS.md:51,67` | admin_dir 已切 dist 的现行说明 | **留**（已正确） |
| `client/admin-web/AGENTS.md:137,165,170,179,229` | "仓库根是 Gradle/KMP""18 项与 ConfigSections.kt 逐项一致（新增分区必须两边同步）""与 Kuikly 版排序一致""迁移 Kuikly adminCore 逻辑"等 | **改**（改为"旧端已删除，admin-web 为唯一真源"；尤其 `:165` 的"两边同步"必须去掉） |
| `client/admin-web/src/components/config/{TtsSection,AudioSection,AIUISection,configSections}.ts`、`src/lib/{pluginUi,voiceCatalog}.ts`、`src/pages/PluginsPage.tsx`、`src/components/config/ConfigWorkspace.tsx`、`src/pages/ConfigPage.tsx` | 7+ 处 `client/shared/.../*.kt` 溯源注释 | **禁/留**：纯注释、不影响编译；其中 `ConfigWorkspace.tsx`、`ConfigPage.tsx` 在 28 暂存禁区内，**本轮不改**；其余如需清理须用户另行授权 |
| `client/apps/h5App/em/README.md:117,191` | 静态桩与清理命令提到 `client/apps/h5App/web/em/` | **改**（2 行注释；em 本体留） |
| `server/src/config/AGENTS.md:45`、`server/src/config/store/AGENTS.md:18-19,35,215` | 旧 Kotlin 端 ConfigFormState 溯源，已标"W15 软下线归档" | **留/登记**（已标史料；如文档路统一改口径则随其处理） |
| `server/src/gateway/files.rs:24`、`files/http.rs:6,191,291`、`ws/mod.rs:167,205`、`device/firmware/http.rs:300`、各 `AGENTS.md` 中"Kuikly NetworkModule 只有 GET/POST" | 解释现行 HTTP 契约为何保留 POST 别名 | **留**：这是**活契约的成因**，删旧端后仍需解释；不要当作悬空引用删除 |
| `server/src/device/discovery.rs:18` | macApp 侧 `XiaoZhiModule+Discovery.m` 溯源 | **留/登记**（已删文件；可改为"旧端历史实现"） |
| `plugins/AGENTS.md:100,105`、`plugins/soul/AGENTS.md:94`、`plugins/registry/AGENTS.md:254`、`plugins/memory/AGENTS.md:346` | Kotlin 端历史验收记录（部分已带 W15 归档注） | **留/登记**（由文档路处理） |
| `docs/plans/admin-web-migration/*`、`docs/plans/gearui-kit-*`、`docs/voice-pipeline.md:95` 等 155 行 | 历史研究/设计文档与已删文件链接 | **登记，交另一路**；本方案不执行 |

---

## 4. 风险与执行顺序

### 4.1 强依赖（必须先改引用，再删文件）

| # | 依赖 | 不先改的后果 | 前置动作 |
|---|---|---|---|
| 1 | `tools/admin_ui_browser_check.mjs` → `client/apps/h5App/web` + `nativevue2.js`/`h5App.js` | 脚本必然 `ENOENT`；若有人按 README 跑会误判构建坏 | 删除或改造脚本（§2.3） |
| 2 | `Dockerfile` web 阶段 → `client/shared`、`gearuiKit`、`apps/h5App` | 当前被 BuildKit 剪枝未必失败，但阶段定义成为悬空 COPY；任何 `--target=web` 或重新加回 `COPY --from=web` 必败；ACR 控制台参数在仓库外无法验证 | 先删 web 阶段与 ARG，再删源码 |
| 3 | `admin_dir` 仍指向 `h5App/web` 的存量实例 | 删 `web/index.html` 后 `/` 返回"管理页面未找到"；Tauri 生产壳加载 `127.0.0.1:8000` 同样受影响 | 先切 `admin_dir`（env 或 PUT）+ 备好 `dist/em/`，再删 |
| 4 | `sync-em.mjs` / Docker `admin-web` stage → `client/apps/h5App/em/` 4 文件 | 删错 em/ 会导致 `pnpm build` 在 `assertReadable` 直接 FAIL，Docker 阶段 4 条 COPY 也 FAIL | **em/ 13 文件列为硬保留**，删除命令用精确路径白名单，禁止 `rm -rf client/apps/h5App` |
| 5 | `.dockerignore:94-104` 的 admin-web 例外 | 误删后 `sync-em.mjs`/`logo.png` 不进上下文，镜像构建失败 | 清理 `.dockerignore` 时只删旧端段，例外段原样保留 |
| 6 | GearUI `LICENSE`/`NOTICE`/`THIRD_PARTY_NOTICES.md` | 直接删可能丢 Apache-2.0 溯源记录 | 用户拍板后，若归档先复制再删（§5-1） |
| 7 | 28 个暂存改动 | 任何 `git add -A` / `git checkout .` / `git stash` / `git reset --hard` 都会牵连 | 全程只用**显式路径**操作；每阶段前后核对 `git status --short` 仍含 28 条 |

### 4.2 执行顺序（三阶段 + 准备）

**阶段 0 · 准备（只读/备份）**
- 记录 `git status --short` 基线（28 条）并保存输出；
- 备份本地未跟踪文件 `server/config.toml`；
- 若决定归档 GearUI 许可，先复制到目标位置（**先复制后删**）；
- 向用户确认 ACR 控制台源码自动构建是否仍在运行、是否设了 `--target` / 自定义 build-args（§5-3）；
- 确认所有存量实例的 `admin_dir` 切换窗口。

**阶段 1 · 先改构建链与配置（引用先行）**
1. `Dockerfile`（删 web 阶段 + 重写文件头 + 保留屏障/ARG 清理）
2. `.dockerignore`、`client/.gitignore`、根 `.gitignore` 注释
3. `.github/workflows/docker-amd64.yml`（删 4 个失效 build-args + 改注释）
4. `docker-compose.yml:14-16`、`dev-server.sh:4,9`
5. `tools/admin_ui_browser_check.mjs`（删）、`tools/build_em_dashboard.sh:10-12`（改注释）
6. `server/config.toml` 本地修正；在线实例执行 `admin_dir` 迁移（env/PUT）
7. **验证**：`pnpm --dir client/admin-web build`（dist/em 4 文件齐全）→ `docker build --target admin-web .` → 完整 `docker build .` → 起 server 跑 `BASE=http://127.0.0.1:8000 ./tools/admin_web_switch_check.sh`（PASS、`/em/` 官方页）；此时旧源码仍在但已不被任何现行链引用。

**阶段 2 · 再删源码（精确路径）**
1. 按 §1 表格逐路径删除 581 个跟踪文件（建议 `git rm -r -- <精确路径列表>`，**不要** `git add -A`）；
2. 删除本地生成/缓存目录 `client/build/`、`client/.gradle/`、`client/.kotlin/`、`client/apps/macosApp/Pods/`（gitignored，不可由 git 恢复但可重建）；
3. **不删** `client/admin-web/dist/`、`client/admin-web/public/em/`、`client/apps/h5App/em/`；
4. **验证**：重跑阶段 1 的 pnpm/docker/验收脚本；`git grep` 确认保留区无指向已删路径的**功能性**引用；`cargo test`（可选，确认 server 无回归）。

**阶段 3 · 最后改文档与注释**
- `README.md:139`、`AGENTS.md:17`、`client/AGENTS.md`、`client/admin-web/AGENTS.md`、`em/README.md`、`server/device/discovery.rs:18`；
- 暂存禁区内的注释（7 个 admin-web 源文件）**本轮登记不改**；
- `docs/` 历史文档由另一路统一处理；最后联合检查跨文档悬空链接（尤其 `client/AGENTS.md:30-31` 指向已删 AGENTS.md 的两条）。

### 4.3 回滚方式（按阶段，且绝不牵连 28 暂存）

- **通用铁律**：只用显式路径；每次操作前后执行 `git status --short`，确认 28 条暂存项原样存在；**禁止** `git reset --hard`、`git checkout .`、`git stash -u`、`git add -A`、`git clean -fdx`。
- **阶段 1 回滚**：对改过的跟踪文件用 `git restore --source=HEAD -- <显式文件列表>`；`server/config.toml` 用阶段 0 的 `.bak` 手工还原；CI/ACR build-args 需在 GitHub 侧与 ACR 控制台分别还原。
- **阶段 2 回滚**：`git restore --source=HEAD -- <§1 的精确路径列表>` 恢复源码；生成目录只能重建（Gradle 链若已按阶段 1 改过 Dockerfile，需同时恢复 Dockerfile 才能重建旧产物）。
- **阶段 3 回滚**：同上，`git restore` 指定文档路径。
- **存量实例回滚限制**：把 `admin_dir` 改回旧路径**不足以**回滚——必须同时恢复旧源码并重新产出 `h5App/web`（含 `nativevue2.js`/`h5App.js`），否则 `/` 仍不可用。这是本方案"先切配置再删源码"的根本原因。

### 4.4 验收清单（执行后）

- [ ] `pnpm --dir client/admin-web build` 成功，`dist/index.html` + `dist/em/` 4 文件齐全；
- [ ] `./dev-server.sh` 后 `/` 返回 `<title>小智管理台</title>`，`/em/` 返回 EchoMuse 官方页（不是 SPA）；
- [ ] `BASE=http://127.0.0.1:8000 ./tools/admin_web_switch_check.sh` → `RESULT: PASS`；
- [ ] `docker build .` 成功，镜像 `/app/web` 含上述全部文件，构建日志无 Gradle/Kotlin/`publishWeb` 痕迹；
- [ ] `git status --short` 中 28 条暂存项完全未变，新增改动仅限本方案列明路径；
- [ ] `grep` 保留区无悬空**功能性**引用（注释类已登记）。

---

## 5. 待用户拍板项

1. **GearUI 许可文件归档**：`client/gearuiKit/{LICENSE,NOTICE,THIRD_PARTY_NOTICES.md}`（Apache-2.0，vendored 自 gearui/gearui-kit `e5e32e9`）是随源码删除，还是归档到 `docs/legal/` 或 `docs/plans/` 留痕？若归档需与"文档另一路"协调落点。建议：**保留一份精简归档**（仅许可与来源声明，不含 284 个源码文件）。
2. **`tools/admin_ui_browser_check.mjs` 处置**：建议**整脚本删除**（旧端专用、fixture 契约是旧测试台口径）；若希望保留真 Chrome smoke，需另立"改造为 admin-web/dist 版"的任务，工作量与旧 fixture 复用价值需单独评估。
3. **ACR 控制台源码自动构建**：仓库外配置，本轮无法核实。请确认：规则是否仍启用、是否设置了 `--target`、是否传入 `GRADLE_*` build-args。若仍启用且传旧参数，需在 ACR 控制台同步清理（否则新 Dockerfile 忽略这些参数，虽无害但口径不一致）。
4. **`NODE_MAX_OLD_SPACE` 是否保留为保险 ARG**：建议随 web 阶段一起删（Vite 构建内存峰值远低于旧 webpack）。若 ACR 小规格机上 `pnpm build` 出现 Node OOM，可在 `admin-web` stage 单独恢复 `ARG NODE_MAX_OLD_SPACE` + `NODE_OPTIONS`，并在 GHA build-args 同步——属于观察项，不阻塞本轮。
5. **存量实例 `admin_dir` 迁移策略**：统一用 `XIAOZHI_ADMIN_DIR` 覆盖（快、不写库、`GET /api/config` 仍显旧值），还是逐实例 `PUT /api/config` 持久化？请确认是否存在"无法重启/无管理页访问"的实例，以便决定是否需要运维侧批量改库。
6. **暂存禁区内的旧端溯源注释**：`client/admin-web/src` 中有 7+ 处指向 `client/shared/*.kt` 的注释，其中 `ConfigWorkspace.tsx`、`ConfigPage.tsx` 在 28 暂存内。本轮一律不碰；是否授权后续单独一轮清理（或永久保留为迁移史料）？
7. **`client/apps/h5App/em/` 的长期归属**：建议**保留原位**（路径不变则 `sync-em.mjs`、Docker COPY、tools 三处零改动）。若希望迁到 `client/admin-web/assets/em/` 以彻底去掉 h5App 路径名，需同步改 3 处并重新验收 `/em/`，建议另立任务。
8. **历史文档联动**：`docs/` 下约 155 行引用与 `client/AGENTS.md:30-31` 的悬空链接需与"文档清理另一路"对齐合并时点；请 team-lead 指定合并顺序，避免两边同时改同一文件。

---

## 附录 A · 核实命令（可复现）

```bash
# 跟踪文件数
git ls-files client/shared | wc -l          # 187
git ls-files client/gearuiKit | wc -l       # 290
git ls-files client/apps/h5App/em | wc -l   # 13（保留）
git ls-files client/apps/h5App | wc -l      # 25（删 12 留 13）
git ls-files client/sharedCompose | wc -l   # 0

# 暂存区基线（应始终 28 条）
git status --short

# server/config.toml 未被跟踪且被忽略
git ls-files server/config.toml             # 空
git check-ignore -v server/config.toml      # server/.gitignore:2:/config.toml

# Dockerfile 无 web 阶段消费者
grep -n -- '--from=' Dockerfile             # admin-web / build / system-plugins，无 web
grep -n 'client/scripts' Dockerfile          # 无命中

# 跨文件引用
git grep -n -I -E 'client/(shared|gearuiKit|apps/h5App/web|apps/macosApp)|publishWeb|sharedCompose'
grep -n -i -E 'h5App|shared|gearui|gradle' docker-entrypoint.sh   # 无命中
```
