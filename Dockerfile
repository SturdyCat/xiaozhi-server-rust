# syntax=docker/dockerfile:1

# ============================================================
# xiaozhi-server-rust — Docker 多阶段构建（形态对齐 xiaoya-player 的 Dockerfile）
#
# 发布链路（两条来源，⛔ 同一 tag 双源并存会互相覆盖）：
#   ① 阿里云 ACR 源码自动构建：push 代码即自动构建（构建机在国内）。规则：Dockerfile 路径
#      `Dockerfile`、构建上下文 = 仓库根、镜像版本 `latest`、构建参数留空。
#   ② GitHub Actions 手动构建推送：.github/workflows/docker-amd64.yml（仅 linux/amd64，
#      推 registry.cn-hangzhou.aliyuncs.com/notip-com-cn/xiaozhi-server-rust，需仓库
#      secrets ACR_USERNAME/ACR_PASSWORD）。用它产出 :latest 时须关闭 ACR 自动构建规则。
# 本文件必须位于仓库根目录，切勿在 server/ 下执行
#   `docker build .`（context=server/，找不到本文件）。本机验证：仓库根 `docker build -t xiaozhi-server .`
#
# 🚨 构建内存（ACR 4–8GB 构建机；旧 Gradle/Kotlin web 阶段已随旧端源码删除）：
#   ① build 阶段 CARGO_BUILD_JOBS（ARG，默认 2；GHA 16GB 档传 4）——本依赖树含
#      ort/tokenizers/sherpa-onnx，单 rustc 1.5–2.5GB，不限制会按核数开满并 OOM。
#   ② build 阶段以 `COPY --from=admin-web /src/client/admin-web/dist/index.html
#      /tmp/.web-stage-done` 建立串行屏障：admin-web 先跑完，cargo 才开始，
#      峰值永不同时出现。⛔ 两条都是硬约束，任何档位都勿删。
#
# 🚨 2026-11-07 第六次复现：**明确编译错误，既不是 OOM 也不是「漏 COPY」**，别再按内存调参：
#   `error: couldn't read 'src/../../plugins/mod.rs': No such file or directory`
#   --> src/main.rs:26:1（build 12/12，cargo 刚打印 Compiling 即失败，exit 101）。
#   根因：`3802aa3` 把插件源码从 `server/plugins/` 提到仓库根 `plugins/`，main.rs 的
#   `#[path]` 同步由 `../plugins/mod.rs` 改成 `../../plugins/mod.rs`（本地 server/src/../..
#   = 仓库根，编译通过）；但本文件只把 COPY 的**源**从 `server/plugins` 换成 `plugins`，
#   目标仍写 `./plugins`。容器里 Cargo manifest 在 /app（对应本地 server/）、main.rs 在
#   /app/src，于是 `src/../../plugins` 解析到容器根 `/plugins`，而文件实际落在 `/app/plugins`，
#   少一层 → rustc 打不开。实证：最小工程把 plugins 放 crate 根上一层可编译，放 src 同级即报同错；
#   `find src plugins` 能跑通只证明 /app/plugins 存在，不证明 #[path] 指向的位置正确。
#   修法：`COPY plugins /plugins`（插件目录落在 crate 根的上一层，与本地「plugins/ 与 server/
#   平级」语义一致），find 清单同步改成 `/plugins`；源码层的 #[path] 保持不动（改它本地就编译不过）。
#   ⛔ 移动源码目录时，`#[path]` 层数 / COPY 目标 / find 清单必须同一提交内同步。
#   判断口径：日志出现 `couldn't read <相对路径>` 这类明确编译错误时，先按 rustc 的
#   `#[path]` / `include_*!` 相对层级手算容器内绝对路径，再决定改 COPY 目标还是改源码。
#
#   📚 七次 ACR/GHA 事故的完整复盘（OOM / 漏 COPY / #[path] 层数 / 依赖下载链）
#      见 git 历史（`git log -p -- Dockerfile`）；其中 KMP/Gradle/webpack 专属结论
#      已随旧端构建链作废，勿再据此调参。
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
# ============================================================

# ---- admin-web 阶段：构建 React 管理台 SPA + /em/ 白名单资产（W15-1）----
# dist/ 不入库（client/admin-web/.gitignore），镜像必须自建；Node 22 + pnpm 12.15.0
# 与本机 / tauri.conf.json 的 beforeBuildCommand "pnpm build" 同款工具链。
# `pnpm build` 先跑 scripts/sync-em.mjs 把 em 源目录的白名单 4 文件同步到 public/em/，
# 再由 Vite 默认 publicDir 在**同一次 build 内**（清空 outDir 之后）拷进 dist/em/——
# 这是唯一与 build.emptyOutDir:true 天然兼容的方案，不需要改 vite.config.ts。
FROM node:22-alpine AS admin-web
WORKDIR /src/client/admin-web
# em 源目录（client/apps/h5App/em/）是 /em/ 官方页唯一来源，软下线时原位保留；
# 这里只带 sync-em.mjs 需要的白名单 4 文件，不带 dashboard.jsx / tests / README / LICENSE。
COPY client/apps/h5App/em/index.html /src/client/apps/h5App/em/index.html
COPY client/apps/h5App/em/static/adapter.js /src/client/apps/h5App/em/static/adapter.js
COPY client/apps/h5App/em/static/dashboard.js /src/client/apps/h5App/em/static/dashboard.js
COPY client/apps/h5App/em/static/host.js /src/client/apps/h5App/em/static/host.js
# 先只拷依赖清单，源码改动不触发依赖重装。
COPY client/admin-web/package.json client/admin-web/pnpm-lock.yaml client/admin-web/pnpm-workspace.yaml ./
RUN npm install -g pnpm@12.15.0 \
 && pnpm install --frozen-lockfile
COPY client/admin-web/tsconfig.json client/admin-web/tsconfig.app.json client/admin-web/tsconfig.node.json \
     client/admin-web/vite.config.ts client/admin-web/index.html ./
COPY client/admin-web/src ./src
COPY client/admin-web/scripts ./scripts
# .dockerignore 的 `logo.png` 会连带排除 public/logo.png，已在 .dockerignore 里开例外；
# 这里再显式指定单文件，确保 dist/index.html:7 引用的 /logo.png 一定随镜像分发。
COPY client/admin-web/public/logo.png ./public/logo.png
RUN pnpm build \
 && test -f dist/index.html \
 && test -f dist/logo.png \
 && test -f dist/em/index.html \
 && test -f dist/em/static/adapter.js \
 && test -f dist/em/static/dashboard.js \
 && test -f dist/em/static/host.js

# ---- Rust 构建阶段 ----
# rust:1.95-bookworm = 满足 WASM 宿主（wasmtime 48）所需的 rustc 版本。
# 保持 Debian（非 alpine）：sherpa-onnx 预编译原生库与 audiopus/libopus 按 glibc 链接，
# 与 xiaoya 的 musl 静态方案不通用，勿照搬。
FROM rust:1.95-bookworm AS build

# pkg-config + libopus-dev：audiopus_sys 需要（libopus 编译/链接）
RUN apt-get update \
 && apt-get install -y --no-install-recommends pkg-config libopus-dev \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# 🚨 阶段串行屏障（见文件头，勿删）：BuildKit 默认并行执行没有依赖关系的 stage。
#   admin-web（node/pnpm + Vite 构建）与 build（cargo 的 rustc 进程群，本依赖树含
#   ort/tokenizers/sherpa-onnx，单进程 1.5–2.5GB）并行驻留会抬高构建机峰值内存，
#   4–8GB 档有 OOM 风险。这里读一个 admin-web 阶段产物建立 DAG 依赖：
#   admin-web 先跑完，cargo 才开始；文件落 /tmp，不进运行镜像。
#   代价：总时长 ≈ admin-web + build（原先并行取 max），换峰值内存永不同时出现。
#   旧端 Gradle web 阶段已删除，静态页唯一来源为 admin-web 阶段。
COPY --from=admin-web /src/client/admin-web/dist/index.html /tmp/.web-stage-done

# 🚨 rustc 并行度上限（ACR 档默认 2，勿删）：cargo 默认 `-j=CPU 核数`，本依赖树含
#   wasmtime/cranelift / sherpa-onnx-sys（自带 C++/protobuf codegen），单 rustc 峰值 1.5–2.5GB，
#   -j4 就能吃掉 8GB 机器的全部内存。2 = 实测能过 ACR 构建机的档位（慢一点，但不会中断）；
#   GHA（16GB/4vCPU）经 build-args 传 4 对齐核数——上方串行屏障保证与 admin-web 峰值错开，
#   4 路 rustc 并发（最坏 ~10GB）16GB 放得下。ARG 对本阶段后续 RUN 即环境变量，cargo 直读。
ARG CARGO_BUILD_JOBS=2

# 目标指令集固定为 x86-64-v2：部署机 N5105（Tremont，无 AVX）可安全运行。
# 不要用 native —— ACR 构建机的 CPU 与部署机不同，native 会嵌入部署机不支持的
# AVX/AVX2 指令，导致运行时 SIGILL 崩溃。
ENV RUSTFLAGS="-C target-cpu=x86-64-v2"

# sherpa-onnx 预编译库预取层：sherpa-onnx-sys 的 build.rs 默认从 GitHub release 资产端点
# 下载静态库归档，该端点间歇性 504/传输中途截断（2026-11-08 GHA 与本地同时复现；ureq 无
# 重试，一撞即 build.rs:42 panic）。对策：预取到 /opt/sherpa-archives 并设
# SHERPA_ONNX_ARCHIVE_DIR——build.rs 见目录内有精确文件名的归档即跳过下载（本仓库
# ~/.cargo 缓存中 sherpa-onnx-sys-1.13.8/build.rs 的既定契约）。源顺序：GitHub 直连（健康时
# 最快，GHA 美国 runner 常态首选）→ gh-proxy.com 前置代理（国内/直连故障兜底，社区代理
# 有篡改风险，靠下方 sha256 钉版校验兜住）。⚠️ 升级 sherpa-onnx-sys（Cargo.lock 版本变化）
# 后 case 未命中会明确报错：需下载新归档补一行 sha256 再构建——保「可复现 + 防篡改」。
COPY server/Cargo.lock ./
RUN SHERPA_VER="$(awk '/^name = "sherpa-onnx-sys"$/{getline; gsub(/"/, ""); print $3; exit}' Cargo.lock)" \
 && ARCHIVE="sherpa-onnx-v${SHERPA_VER}-linux-x64-static-lib.tar.bz2" \
 && case "${SHERPA_VER}" in \
      1.13.8) SHA256=e1fdc5b67530e15741ef897fa5ffff297056f3bf0c6d829a27af9225a4c4b5a6 ;; \
      *) echo "sherpa-onnx-sys ${SHERPA_VER} 未钉版：下载 ${ARCHIVE} 算 sha256 后补进本 RUN 的 case 分支" >&2; exit 64 ;; \
    esac \
 && mkdir -p /opt/sherpa-archives && cd /opt/sherpa-archives \
 && ok=0 \
 && for base in \
      "https://github.com/k2-fsa/sherpa-onnx/releases/download/v${SHERPA_VER}" \
      "https://gh-proxy.com/https://github.com/k2-fsa/sherpa-onnx/releases/download/v${SHERPA_VER}"; do \
      echo "[sherpa] 拉取 ${ARCHIVE} ← ${base}" \
      && curl -fL --connect-timeout 10 --max-time 300 --retry 2 --retry-all-errors -o "${ARCHIVE}" "${base}/${ARCHIVE}" \
      && echo "${SHA256}  ${ARCHIVE}" | sha256sum -c - \
      && ok=1 && break \
      || echo "[sherpa] 本源失败（504/截断/哈希不符），换下一源" >&2; \
    done \
 && [ "${ok}" = 1 ] \
 && ls -l /opt/sherpa-archives
ENV SHERPA_ONNX_ARCHIVE_DIR=/opt/sherpa-archives

# 依赖缓存层：先 COPY 清单 + dummy main.rs 编译全部依赖（sherpa 静态库由上方预取层供给，
# 不再现场下载）。--locked：清单与 lock 不一致即构建失败（可复现发布镜像是核心诉求）。
COPY server/Cargo.toml server/Cargo.lock ./
# registry/git 挂命名缓存（两条 cargo RUN 共挂，源码层那条也要挂——上游 crate 源码解包在
# CARGO_HOME/registry/src，源码层校验指纹时要读）：清单变更使本层失效时，crates.io 下载
# 与解包不重来。⚠️ target 产物不挂缓存、仍烙进本层——dummy 层给源码层供增量依赖是既有
# 设计（见下方源码层 RUN），产物进层它才成立。
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/usr/local/cargo/git \
    mkdir -p src \
 && echo 'fn main() {}' > src/main.rs \
 && cargo build --release --no-default-features --features sherpa,nlu,wasm-plugins --locked \
 && rm -rf src

# 真实源码（bin-only crate：入口即 src/main.rs，无 lib.rs）。插件源码
# 独立放在仓库根 plugins/，由 src/main.rs 以 #[path = "../../plugins/mod.rs"] 接入同一 crate。
# ⚠️ 容器内 Cargo manifest 在 /app（对应本地 server/）、main.rs 在 /app/src，故 #[path]
#    的 ../.. 落在容器根 /：插件目录**必须** COPY 到 /plugins（crate 根的上一层，与本地
#    「plugins/ 与 server/ 平级」语义一致；与既有 /tools/nlu-trainer/train.py 同属
#    「容器根 / = 仓库根、/app = server/」这套映射）。⛔ 不能写 ./plugins（= /app/plugins，
#    少一层，rustc 报 couldn't read src/../../plugins/mod.rs；详见文件头第六次复现）。
COPY server/src ./src
COPY plugins /plugins
# WASM 宿主 bindgen! 在编译期读取 server/wit/plugin.wit；容器内
# Cargo manifest 位于 /app，因此契约必须落到 /app/wit/plugin.wit。
COPY server/wit ./wit
# 编译期内嵌资源：bench_api 样本经 include_bytes!（src/app/bench_api/../../../test_assets）
# 在编译期读 /app/test_assets/，缺了 cargo 直接编译失败（ACR 2026-10-21 实测）。
COPY server/test_assets ./test_assets
# NLU build code embeds this script at compile time; keep the source available to Cargo.
# The release compose may grant the explicitly documented host Docker socket for training.
COPY tools/nlu-trainer/train.py /tools/nlu-trainer/train.py
# ⚠️ 强制重编译本 crate ——「容器零日志 exit 0」事故的根因所在，勿简化这条 RUN。
#   ① 根因（mtime 陷阱）：COPY 保留构建上下文里文件的 mtime（ACR clone 代码的时刻），它早于
#      上一步 dummy 在容器内的编译时刻 → cargo 指纹判定「源码比产物旧 = 没改过」，真源码被
#      静默跳过：输出 `Finished ... in 0.00s`，target 里留的是占位 `fn main() {}` → 镜像构建
#      成功，容器却启动即退出（xiaoya 实测复现，cargo 1.90）。
#   ② 修法：touch 把源码 mtime 刷到当前 + `cargo clean -p` 直接删掉本 crate 指纹与产物
#      （不依赖 mtime 判定，依赖全保留 → 日常仍只重编本 crate）。
#   ③ 不要再加「产物断言」（曾用 grep 在二进制里找哨兵串验证非 dummy）：断言依赖构建机
#      grep 实现对二进制的匹配行为（GNU/ugrep 别名差异），ACR 上两次假阴性、越修越错，
#      已随版本戳特性一并移除（2026-10）；「Compiling + 非 0.00s 耗时」日志即重编证据。
#   ④ find 清单里的 /plugins 是绝对路径，与上方 COPY 目标一致；⛔ 别改回相对 `plugins`
#      （WORKDIR=/app 下已无 /app/plugins，find 会直接报错短路，插件源码 mtime 也刷不到）。
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/usr/local/cargo/git \
    find src /plugins -type f -exec touch {} + \
 && cargo clean -p xiaozhi-server-rust --release \
 && cargo build --release --no-default-features --features sherpa,nlu,wasm-plugins --locked \
 && strip target/release/xiaozhi-server-rust

# ---- 官方系统级 WASM 插件构建阶段 ----
# 系统插件不编进 server 二进制，但随发行镜像构建并由 boot 生命周期自动注册/激活。
FROM build AS system-plugins
ENV RUSTFLAGS=""
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 \
 && rm -rf /var/lib/apt/lists/* \
 && rustup target add wasm32-unknown-unknown \
 && cargo install wasm-tools --version 1.263.0 --locked
COPY server/crates /server/crates
COPY server/wit /server/wit
# 🚨 tuya 官方插件经 #[path] 单源引用 server/src/device/tuya/{protocol,dps}.rs
#   （见 plugins-src/tuya/src/lib.rs:19/34）。该 #[path] 相对插件 crate 的 src 目录
#   上溯 3 级到容器根 /，再进 server/src/device/tuya/ → 解析到容器内 /server/src/...。
#   build 阶段把 server 源码落在 /app/src（COPY server/src ./src），插件读不到；这里
#   必须显式把该单源目录拷到 /server/src/device/tuya/，否则 tuya-official 编译报
#   `couldn't read src/../../../server/src/device/tuya/protocol.rs`（Docker 冷建实测）。
#   ⛔ 与第六次复现同型：新增 #[path] 单源时，COPY 落点必须与该相对路径层级一致。
#   protocol.rs/dps.rs 均自包含（无内部 mod/include），整目录拷贝即覆盖两处引用与未来 sibling。
COPY server/src/device/tuya /server/src/device/tuya
COPY plugins-src /plugins-src
COPY tools/wasm-fixtures /tools/wasm-fixtures
COPY tools/build-system-plugins.sh /tools/build-system-plugins.sh
RUN chmod +x /tools/build-system-plugins.sh \
 && /tools/build-system-plugins.sh

# ---- 运行阶段 ----
FROM debian:bookworm-slim AS runtime

# 日志时间戳本地化：tzdata 提供时区库，TZ 缺省 Asia/Shanghai
#   （chrono Local 按 TZ → /usr/share/zoneinfo 解析，app::logtime 统一出口；
#   部署在其他时区时用 compose 的 environment: TZ=… 覆盖即可，不必改镜像）。
ENV TZ=Asia/Shanghai

# libopus0：运行期动态链接（audiopus）；curl/bzip2：entrypoint 缺模型时按需下载解包。
# docker CLI：NLU 模型训练由 compose 显式挂载的宿主 Docker socket 承载，只运行专用训练镜像。
# ONNX Runtime 1.22.1 动态库：nlu 特性下 ort 以 load-dynamic 运行时 dlopen，
#   只解出 Linux native 库供候选模型测试/推理使用。
RUN apt-get update \
 && apt-get install -y --no-install-recommends libopus0 ca-certificates curl bzip2 unzip tzdata \
 && rm -rf /var/lib/apt/lists/* \
 && curl -fsSL https://download.docker.com/linux/static/stable/x86_64/docker-27.3.1.tgz \
       | tar xz --strip-components=1 -C /usr/local/bin docker/docker \
  && curl -fsSL -o /tmp/ort.nupkg \
      https://api.nuget.org/v3-flatcontainer/microsoft.ml.onnxruntime/1.22.1/microsoft.ml.onnxruntime.1.22.1.nupkg \
 && unzip -j /tmp/ort.nupkg 'runtimes/linux-x64/native/*' -d /usr/local/lib \
 && rm /tmp/ort.nupkg \
 && ldconfig /usr/local/lib

WORKDIR /app
# Rust server 二进制
COPY --from=build /app/target/release/xiaozhi-server-rust /app/server
# 同源托管的管理页静态产物（server [server].admin_dir 由下方 ENV 指到 /app/web）。
# 静态页来自 admin-web stage 自建的 React SPA dist/（含 /em/ 白名单 4 文件）。
COPY --from=admin-web /src/client/admin-web/dist /app/web
COPY docker-entrypoint.sh /app/docker-entrypoint.sh
# 内置配置示例：字段说明参照（配置真源为 SQLite data.db；示例不再作为首启配置生成）
COPY server/config.example.toml /app/config.example.toml
# 官方系统插件产物来自 system-plugins stage；用户插件仍只从数据卷/管理端上传。
COPY --from=system-plugins /build/system-plugins /app/system-plugins
RUN chmod +x /app/docker-entrypoint.sh \
 && test -x /app/server \
 && test -s /app/system-plugins/weather.official.wasm \
 && test -s /app/system-plugins/hello.official.wasm

# 数据卷：模型持久化挂载点（entrypoint 缺失时自动下载到此；必须可写，勿 :ro 挂载）
RUN mkdir -p /data
VOLUME ["/data"]

# 运行镜像内置默认值——只放「容器路径」类必须项，避免与代码默认值漂移：
#   XIAOZHI_CONFIG_DB：配置库文件（/data 内；空库首启以内置默认启动并落库）
#   XIAOZHI_ADMIN_DIR：管理页静态目录覆盖（见 main.rs load_config），指向上方 /app/web
#   XIAOZHI_AUTO_DOWNLOAD_MODELS：missing(默认,缺失才下) | force | off
#   （SenseVoice/Kokoro/Silero VAD 从 sherpa-onnx Release 下载；SENSEVOICE_URL/
#   KOKORO_URL/SILERO_VAD_URL 可覆盖为内网镜像地址。）
# 注意：镜像不内置 RUST_LOG 默认值（保持代码单一默认源），需要调业务级别时在 compose
#   的 environment 里按需设置 RUST_LOG。
ENV XIAOZHI_CONFIG_DB=/data/data.db \
    XIAOZHI_ADMIN_DIR=/app/web \
    XIAOZHI_AUTO_DOWNLOAD_MODELS=missing \
    ORT_DYLIB_PATH=/usr/local/lib/libonnxruntime.so \
    XIAOZHI_SYSTEM_PLUGINS_DIR=/app/system-plugins
# host 网络部署（docker-compose 默认）下 EXPOSE 仅作文档，监听端口即宿主端口。
EXPOSE 8000

# 健康检查：curl 已随运行层安装；/api/health 不依赖模型就绪，start-period 20s 足够。
# 端口读服务启动时落盘的 /data/.runtime_port（见 main.rs），改 [server].port 无需同步这里；
# 文件缺失（如旧版镜像的挂载卷）时兜底默认 8000。
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -f http://127.0.0.1:$(cat /data/.runtime_port 2>/dev/null || echo 8000)/api/health || exit 1

ENTRYPOINT ["/app/docker-entrypoint.sh"]
