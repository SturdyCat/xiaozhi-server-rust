# 当前架构概览

本页只描述跨模块边界，不复制协议字节表、配置字段或模块陷阱。实现细节以邻近维护文档、源码 `//!` 注释及测试为准；历史设计从[文档索引](<README.md>)进入。

## 1. 系统与职责

```mermaid
flowchart LR
    ESP[ESP32 设备] <-->|JSON + Opus / WS| WS[HTTP / WS 网关]
    UI[React 管理台 admin-web<br/>Web + Tauri 2] -->|HTTP 配置与观测| WS
    WS --> SESSION[每连接 Session]
    SESSION --> VAD[VAD 独立会话状态 / 实例池]
    VAD --> ASR[共享 ASR / 推理闸门]
    ASR --> SKILL[技能级联 skill/：①规则 → ②轻量模型]
    SKILL -->|命中即本地执行| ACT[告别语 / reply / MCP 工具派发]
    SKILL -->|未命中放行| CONTEXT[人格 + 有预算记忆召回]
    CONTEXT --> LLM[Responses API 流式 LLM]
    LLM -. execute_skill 回目录校验执行 .-> SKILL
    ACT --> TTS[分句预取 TTS / 推理闸门]
    LLM --> TTS
    TTS -. 固定文本三级复用 .-> HOT[(hot-audio/ 持久缓存)]
    TTS --> BUFFER[PCM 下载预算 / Opus 水库]
    BUFFER --> PACER[起跑闸 / 实时 pacing]
    PACER --> ESP
    SESSION -.事件.-> METRICS[设备会话注册表 / 用量 / 延迟]
```

- [网关](<../server/src/gateway/ws/AGENTS.md>)负责路由、鉴权、协商和静态管理页托管；[会话](<../server/src/workflow/session/AGENTS.md>)负责编排，不耦合具体引擎实现。
- [技能级联](<../plugins/skill/mod.rs>)统一编译 `[command]` + `[nlu]`：规则、轻量模型、云 LLM 三级识别只有提名权，动作与槽位白名单由目录 `resolve` 校验（`end_session` / `reply` / `mcp:<设备工具名>`）；LLM 只能调用 `execute_skill`，不能指定工具或动作。
- [插件层](<../plugins/AGENTS.md>)按能力定义 trait/config/实现，[注册表](<../plugins/registry/AGENTS.md>)声明选择、构建、字段与热生效档位，[宿主](<../plugins/host.rs>)校验并上报状态。
- [WASM 插件平台](<../plugins/wasm/AGENTS.md>)（feature `wasm-plugins`）以 `server/wit/plugin.wit`（`xiaozhi:plugin@0.2.0`）为唯一契约：四个 Host trait（core/net/timer/system）、类型化 `handle-event(ev)` 与 `handle-service`、事件订阅 / 宿主代监听端点 / 服务注册表 / 资源配额 / 配置命名空间；宿主不解释业务语义，只按字符串通用路由，入站事件驱动、出站声明式效果。模型推理与帧级计算留原生。artifact SHA-256 钉版 + Ed25519 attestation 装载门、排他扩展点回退仍在。**未完成**：`GET /api/plugins` 仅投影旧 manifest 字段，新增投影尚未接入 HTTP 层。
- [设备公共能力层](<../server/src/device/capabilities/mod.rs>)提供 `device.*` capability ID、native `CapabilityRegistry` 与跨硬件 adapter 支持矩阵（音量/重启/状态，EchoMuse/ESPHome/Tuya 复用，旧 MCP/技能名称兼容）；高性能路径 native 直连，WASM 仅低频可选。
- [Engines](<../server/src/runtime/mod.rs>)管理共享模型、VAD 池、派生缓存、运行快照和热刷新；同步推理隔离到 blocking 任务，并由共享闸门限制并发。
- `[aiui].enabled` 是另一条云端识别/LLM/TTS 闭环模式，本地人格和记忆不参与；不是普通 TTS 供应商切换。

## 2. 一轮级联语音回复

1. 设备 hello 协商上/下行音频参数，二进制版本跟随设备 hello；v2/v3 使用网络序。详情见[协议](<../server/src/workflow/protocol/protocol/AGENTS.md>)。
2. 上行 Opus 解码并喂 VAD，语音段交 ASR；离线识别与“逐字流式 ASR”不同。
3. 技能命中本地执行、不调 LLM：`end_session` 先播告别语再 MCP stop-listening（保留音频连接，不支持/失败则降级收尾）；`mcp:` 技能把槽位派发到设备声明的同名工具。
4. 组装稳定人格前缀、有预算召回及近期历史，调用 **Responses API** 流。LLM 失败走有界重试和兜底，不生产 mock 回复。
5. 分句/watchdog → 串行预取合成 → 按时长受限的下载预算 → 连续编码 → 有界水库 → 按实时 pacing 下发。sentence_start 在该句音频前发送，多句共用回复时间线。
6. 首帧实际下发定义 TTFA；完成的原文写入/抽取走后台，观测事件由订阅者聚合。打断与消费者退出终止剩余生产/发送。

[下行维护](<../server/src/workflow/downlink/AGENTS.md>)解释设备队列与服务端缓冲区别：缓冲能吸收间歇停顿，不能弥补持续慢于实时的上游。

## 3. 配置与上下文

- [配置模块](<../server/src/config/AGENTS.md>)以 SQLite 配置库为唯一后端（`SqliteConfigStore`，路径 `XIAOZHI_CONFIG_DB` → `--config-db` → `/data/data.db`）；空库自举内置默认，文件/默认后端已移除。
- [配置 HTTP 契约](<../server/src/gateway/ws/config/AGENTS.md>)提供部分更新、密钥 presence、revision/409 与保存影响回报；设备 overlay 只覆盖白名单会话参数，不能重建全局引擎。
- 热生效档位由注册表字段/段元数据唯一声明。保存成功不等于所有字段立即生效，也不由文档自行分类。
- [人格](<../plugins/soul/AGENTS.md>)默认关闭时逐字节保留旧 system_prompt；[记忆](<../plugins/memory/AGENTS.md>)默认关闭零成本，graph/store/RAG 有不同成本与存储边界。
- MCP 发现和 stop 控制已存在，[MCP 说明](<../server/src/workflow/mcp/AGENTS.md>)定义抽帧/清单契约；LLM 工具调用闭环已落地——LLM 仅能以 `execute_skill` 提名技能，由技能目录白名单校验后执行，动作与槽位来自服务端配置。

## 4. 管理台、部署与验证

- [React 管理台](<../client/admin-web/AGENTS.md>)（`client/admin-web`，Vite + shadcn/ui + Tauri 2）由 server `ServeDir` 同源托管在 `/`，生产静态目录 `client/admin-web/dist`；`/em/` 官方页由 `scripts/sync-em.mjs` 白名单 4 文件同步进 `dist/em/`。旧 Kotlin/Kuikly 管理台（含 Mac Catalyst 语音测试台）已 W15 软下线归档、源码保留但不再构建。Opus 已实现。
- 设备/会话/最近对话/用量/延迟是进程内观测态，重启清零；长期对话由记忆原文表留存，online 不是心跳。
- [部署说明](<deployment.md>)管理目录卷、模型准备和构建限制；当前 compose 仅真实服务，没有零模型 mock profile。
- [服务端验证](<../server/AGENTS.md>)区分默认单测、sherpa 类型检查和真实链接/联调；[客户端验证](<../client/AGENTS.md>)以 `pnpm --dir client/admin-web build` 为准（旧端 Gradle 源集已归档）。

## 5. 设计原则与证据链摘要

以下为清理旧端历史长文后仍需保留的跨模块取舍依据；细节与源码行号见 git 历史，不再维护原文链接。

### 5.1 音频硬件桥（W14b，结论已落地）

- **为何选本地 loopback WS 桥**：生产的 Tauri 页加载远端 server 地址（Remote origin），Tauri IPC（`invoke` / 插件 IPC）被 ACL 拒绝；标准网络请求（fetch / WebSocket）不受此限。本地桥只承载 Tauri Rust 音频硬件 ↔ 前端的 PCM/Opus 数据，**音频帧的起点/终点始终是 server `/api/ws`**，与本地桥无关。
- **为何否决内嵌 SPA + 绝对 URL**：server 无 CORS 层、与「生产默认加载服务器页面」架构冲突、`?token=` 来源断（`tauri://` 无 query）、测试台要 `/api/ws` 而默认 WS 推导落到 `/api/admin/ws`，四处撞墙。
- **为何否决 `remote.urls`**：Tauri v2/v3 的 URLPattern 无法安全限定局域网 IP（`http://*:8000` 等价任意 HTTP 源），且只恢复 IPC、不解决音频流，反而扩大信任边界。
- **为何不用 Swift/ObjC 原生桥**：Tauri 2 macOS 是 WKWebView + AppKit，不是 Mac Catalyst；旧端 `AVAudioSession` 整段不适用，原生桥必须重写，Windows 还要 WASAPI 第二实现，工作量 ≥ 全 Rust cpal + audiopus。
- **CSP 硬约束**：当前维持 `csp: null`。将来若补 CSP，必须手写放行 `ws://127.0.0.1:*`（Tauri 自动注入只补 `ipc:` / `asset:`）；WKWebView 在 macOS 15+ 对 WS 升级有 ATS 限制，`Info.plist` 需 `NSAllowsLocalNetworking`。
- **双 WS 禁忌**：`test_buf` 是会话级字段，两条 `/api/ws` = 两个 session_id，缓冲分裂导致 ASR 永远录不到完整段。前端必须持唯一 `/api/ws` 会话做协议编排。

### 5.2 通用工程原则

1. **状态上报 ≠ 故障自愈**：`Phase::Degraded` 是观测面（如实上报），不是控制面；熔断 + 自动 Fallback 三层（探测 → 决策 → 切换）目前全缺，且只有 LLM/TTS 值得做（ASR/VAD 纯本地无备胎）。
2. **零命中结论必须用 `grep -E` 复核**：BSD/zsh 下 `grep "A\|B"` 静默吞掉交替语法且退出码 0，曾据此产出错误的「零命中」结论。
3. **双取消源风险**：会话级 `abort`（barge-in）与引擎内 `cancelled`（流读取终止）无统一契约；「统一取消」应统一契约而非换类型——广播语义无法表达 ASR 侧刻意不查 abort 的不对称语义。
4. **三段缓冲各管一事**：DownlinkPacer（实时节拍，针对 ESP 20 包硬约束）/ Reservoir（多秒缓冲）/ StreamingFramer（跨分片复用重采样与 Opus）不可互相替代。
5. **`hello.test` 判定不一致（历史发现，源码现已统一）**：旧代码里一处用 `== Some(true)`、另一处用 `!= Some(false)`，缺省 `{}` 会被误判为测试会话；现已在 `session/start.rs` 统一解析为 `is_test: bool`，不再复现。
6. **未采纳提案的触发条件**：MQTT+UDP（设备侧有需求、服务端空白）、Wyoming Provider（未采纳；PCM↔Opus 转码成本是主因）、emOS 不做 HA 转发面——需求重现时先核这些结论的前提，勿直接照搬旧调研。

## 6. 扩展落点

| 变更 | 阅读入口 |
|---|---|
| 新 ASR/TTS/LLM 实现 | [注册表规范](<../plugins/registry/AGENTS.md>)与各能力目录的 `AGENTS.md` |
| WASM 插件 / 设备公共能力 | [WASM 插件平台当前说明](<../plugins/wasm/AGENTS.md>)、[插件层](<../plugins/AGENTS.md>)、[设备公共能力模块](<../server/src/device/capabilities/mod.rs>)（hot path 保持 native 直连，WASM 仅低频可选）；**契约升级后已部署插件须重新 `upload/raw → register → activate`** |
| 新配置字段 / 密钥 | [配置维护](<../server/src/config/AGENTS.md>)与[HTTP 契约](<../server/src/gateway/ws/config/AGENTS.md>) |
| 新协议消息 / 二进制布局 | [协议实现](<../server/src/workflow/protocol/protocol.rs>)、同级测试与客户端联调 |
| 新设备工具调用 | [MCP 契约](<../server/src/workflow/mcp/AGENTS.md>)与会话响应关联 |
| 新管理页 / 分区 | [admin-web 指引](<../client/admin-web/AGENTS.md>)（W15 起；旧端 `client/shared` 已归档） |

不要照搬历史设计里的旧中心工厂、chat/completions、mock 后端或未实现的 action/job 端点。
