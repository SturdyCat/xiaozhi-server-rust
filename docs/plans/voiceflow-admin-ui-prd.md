# 管理台语音工作流化重构 PRD

| 项目 | 内容 |
| --- | --- |
| 文档语言 | 中文 |
| 项目名 | `voiceflow_admin_ui` |
| 技术栈 | 沿用现有：React 19 + Vite 8 + Tailwind v4 + shadcn/ui + Tauri 2（HashRouter） |
| 适用模块 | `client/admin-web` |
| 上游依据 | HEAD `7528bb3`；`src/lib/nav.ts`、`src/components/config/configSections.ts`、`ConfigWorkspace.tsx`、`TestbenchPage.tsx`、`testbenchApi.ts`、`platform.ts` |

## 原始需求复述

> 交互逻辑不清晰。除了公共的全局配置，核心的工作流没有体现。VAD → ASR → NLU → LLM → TTS 是核心主流程，每个流程节点中间应该有过渡节点，在此处可以进行处理（判断是否满足条件继续还是跳过），整个流程前后也是前置与后置节点。这些节点都可以点击，然后列出对应节点可以做的配置、状态查看、测试。整个项目就是围绕这个工作流核心，方便点击每个节点查看管理对应节点的功能、查看状态。在 UI 界面顶部一整行使用一个工作流 UI，每个节点点击，下面切换节点的对应管理与测试界面。

已确认的五项产品决策（第 2 项经用户纠正后更新）：

1. **工作流条全局置顶**：在现有页面顶部整行作为工作流 UI 区域，全局可见，不新建独立页面。
2. **过渡节点是真实可点击节点（已纠正）**：节点间的小节点同样是节点，可点击，下方内容区承载该节点处的**跳转逻辑管理与配置**；用户点名"NLU 后面就有很多跳转逻辑"。这等于用户最初诉求"在过渡节点判断是否满足条件继续/跳过"——后端已有声明式工作流 bindings + condition + on_error 可支撑，不是仅作视觉连接。此前将过渡节点判为仅作视觉连接的判断是误判，已撤销。
3. **节点面板 Tab 化**：点击节点后，工作流条下方的内容区以 Tabs 切换该节点的管理与测试界面，Tabs = 配置 / 测试 / 状态（有状态才显示）。
4. **测试组件内嵌**：测试能力直接内嵌在节点面板的测试 Tab 内呈现，配置与测试在同一内容区就地切换，不做跳转。测试组件从 `TestbenchPage` 抽取为可复用组件（不重复实现 WS 帧 / 音频桥逻辑）。
5. **测试按平台能力开放**：硬件相关测试（ASR 录音识别、TTS 合成回放，依赖本地音频桥 / Rust cpal+Opus）仅在 Tauri 桌面端显示测试 Tab；Web 可支持的纯文本测试（NLU 意图、LLM 对话，浏览器 WebSocket）在 Web 与 Tauri 两个平台都显示测试 Tab。

## 1. 产品目标与用户故事

**产品目标（一句话）**：把散落在「配置管理」各分区里的语音链路节点，重新组织成顶部一条全局可见、可点击下钻的工作流，让管理员在「看流程 → 选节点 → 配参数 / 测能力」之间一步直达。

**用户故事：**

1. 作为管理员，我想在任意页面顶部都看到 VAD→ASR→NLU→LLM→TTS 的完整流程，以便随时了解系统链路构成、知道每个节点是干什么的。
2. 作为管理员，我想点击某个节点（如 ASR）就能直接看到它的配置项，而不用在左侧一长串分区里翻找，以便快速改参数。
3. 作为管理员，我想点击节点的「测试」Tab 就直接验证该节点是否工作（如发一段文本测 NLU 意图），以便改完配置立刻验证。
4. 作为桌面端用户，我想在节点的「测试」Tab 里测录音识别和语音合成，以便在真机链路闭环验证；在 Web 端这些入口应隐藏，不给不可用按钮。
5. 作为管理员，我想把深链发给同事（如"看 LLM 节点的测试页"），打开后直接定位到该节点该 Tab，以便协作与复盘。

## 2. 工作流节点模型

### 2.0 跳转逻辑源码调研（以源码为准，不凭空设计）

用户点名"NLU 后面就有很多跳转逻辑"。调研确认：后端**已存在完整的声明式工作流系统**，过渡/跳转逻辑不是要新建的概念，而是已有配置的可视化编排。

| 事实 | 源码依据 | 结论 |
| --- | --- | --- |
| 位置枚举含 4 个过渡位：`link.vad.asr` / `link.asr.nlu` / `link.nlu.llm` / `link.llm.tts`（attachment 类），另有 core 位 `start` / `vad` / `asr` / `nlu` / `llm` / `tts` / `end` | `server/src/workflow/designer.rs:9-21` `POSITIONS` | 工作流条节点直接采用这套 `position_id`，前后端同一词汇表 |
| 绑定模型 `Binding{id, plugin_id, position_id, enabled, order, condition, on_error}`；`Condition` 四型 `always/text_contains/device_kind/confidence`；`on_error=continue\|stop` | `designer.rs:23-65` | 即用户诉求"判断是否满足条件继续/跳过"：condition 决定绑定是否命中、on_error 决定失败后继续或停轮 |
| 静态插件挂载位：`wakeup.greeting→start`；`command.gate→link.asr.nlu`；`nlu.model`/`nlu.rules`/`skill.gate→nlu`；`soul.profile`/`memory.recall→link.nlu.llm`；`memory.writeback→end` | `designer.rs:81-106` `PLUGINS` | NLU→LLM 过渡位默认挂 `soul.profile` + `memory.recall`（`default_config` `designer.rs:146-152`），这就是"NLU 后面"的既有跳转逻辑 |
| wasm 观察者只能绑 `start`/`link.nlu.llm`/`end`，`on_error` 仅 continue | `designer.rs:108-111` `OBSERVER_POSITIONS` | `link.nlu.llm` 是三个可扩展 hook 位之一，可承载已装载 wasm 插件的旁路观察 |
| 配置存储：`Config.workflow: serde_json::Value`，缺省 Null；保存时经 `compile_with_observers` 门控，非法 plan 无法落盘 | `server/src/config.rs:199-202`、`gateway/ws/config/save.rs:150-158` | workflow 是配置段之一，走既有 `PUT /api/config`（部分更新 + expected_revision），不新增端点 |
| 端点：`GET /api/workflow` 返回投影（positions/plugins/condition_kinds/plan/config/mode/hot/revision）；`POST /api/workflow/validate` 干跑校验（不保存） | `gateway/ws/workflow.rs:19-53`、`gateway/ws/mod.rs:182-186` | 前端编辑过渡节点所需的元数据与校验能力**已存在**，无需改 server |
| NLU 意图技能配置：`nlu.intents[] = {name, domain, templates, action:{kind,reply,plan?}}`；`kind` 四选 `plan/reply/end_session/mcp`；`plan={conditions[],steps[]}`（≤16+16）；整段写回 `nlu.intents` | `NluIntentsEditor.tsx:1-24,127-149`、`nluApi.ts` | NLU 命中后的技能动作/条件组合是"跳转去哪执行"的配置，属 `nlu` 节点与其后 `link.nlu.llm` 的关联内容 |
| 文本侧分流：`UtteranceDecision::Respond`（继续 LLM）/ `NluStop`（技能已消费、停轮）；`decide_user_text` 经 `handle_skill_gate` 判定 | `session/mod.rs:33-38,522-539` | "命中意图跳过 LLM"是运行时行为；配置入口在 `nlu` 与 `link.nlu.llm`，不是独立开关 |
| 人格/记忆/结束聆听配置段：`[soul]`、`[memory]`（engine graph/store/rag/none）、`[command]`（end_session 训练语料） | `SoulSection.tsx`、`MemorySection.tsx`、`CommandSection.tsx` 头注释 | 过渡位上挂的静态插件配置落在这些已有 section，不需要新配置结构 |

> 约束确认：前端目前**没有** workflow 编辑器/API 客户端（`client/admin-web/src` 无 workflow 相关文件），需新增一个只读 `workflowApi` 封装上述两个已存在端点——这是纯前端新增，不改 server 宿主。

### 2.1 节点序列

```
[前置/start] wakeup ─ VAD ─ ◆link.vad.asr ─ ASR ─ ◆link.asr.nlu ─ NLU ─ ◆link.nlu.llm ─ LLM ─ ◆link.llm.tts ─ TTS ─ [后置/end] command
```

`◆` = 过渡节点（**真实可点击节点**，承载该位置的跳转逻辑配置，映射后端 attachment 位）。前置 `wakeup` 落在 `start` 锚点、后置 `command` 与 `end` 锚点相关；`start→vad`、`tts→end` 之间后端**无独立 attachment 位**，不设过渡节点。

### 2.2 节点清单与映射

主流程/前后置节点（复用现有配置 section）：

| 序 | 节点显示名 | 节点 id | 类型 | position_id | 对应已有 section id | 可点击 | 下方 Tab 组合 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 唤醒与问候 | `wakeup` | 前置节点 | `start` | `wakeup` | 是 | 配置 |
| 2 | VAD · 语音分段 | `vad` | 主流程 | `vad` | `vad` | 是 | 配置 |
| 3 | ASR · 语音识别 | `asr` | 主流程 | `asr` | `asr` | 是 | 配置 / 测试（仅 Tauri） |
| 4 | NLU · 意图与技能 | `nlu` | 主流程 | `nlu` | `nlu` | 是 | 配置 / 测试（Web + Tauri） |
| 5 | LLM · 对话生成 | `llm` | 主流程 | `llm` | `llm` | 是 | 配置 / 测试（Web + Tauri） |
| 6 | TTS · 语音合成 | `tts` | 主流程 | `tts` | `tts` | 是 | 配置 / 测试（仅 Tauri） |
| 7 | 结束与指令 | `command` | 后置节点 | `end`/`link.asr.nlu` | `command` | 是 | 配置 |

过渡节点（真实可点击，映射后端 attachment 位；承载跳转逻辑配置）：

| 过渡节点 | position_id | 该位现有可挂插件（`designer.rs`） | 承载的跳转逻辑配置 | 关联配置段 / 数据来源 | 下方 Tab 组合 |
| --- | --- | --- | --- | --- | --- |
| VAD→ASR | `link.vad.asr` | 默认配置无静态插件挂此位；可挂已装载的 wasm 插件（若允许）¹ | 该位 bindings（插件、condition、on_error）；当前默认空 | `GET /api/workflow` 投影 + `workflow.bindings` | 配置（占位：当前无可挂静态插件时如实显示"无绑定"）；无测试/状态 |
| ASR→NLU | `link.asr.nlu` | `command.gate`（旧指令兼容门控，safety_gate） | command.gate 的启用、condition（always/text_contains/confidence）、on_error（仅 stop）；命中即走本地指令应答、跳过后续 LLM | `[command]`（`command.enabled`/`keywords`）+ `nlu.intents` 中 end_session 技能 | 配置；无测试/状态 |
| **NLU→LLM**（重点） | `link.nlu.llm` | `soul.profile`、`memory.recall`（默认两条）、可执行 wasm 观察者插件 | ①该位 bindings 编排（顺序/启停/condition `always\|device_kind`/on_error `continue\|stop`）；②已装载 wasm 观察者绑定（on_error 仅 continue）；③关联的人格档案、记忆召回配置入口；④NLU 命中后 `Respond`/`NluStop` 分流的说明与技能动作（`nlu.intents[].action`）跳转指引 | `GET /api/workflow` projection；`[soul]`/`[memory]` section；`nlu.intents`；`UtteranceDecision` 运行时行为说明 | 配置（主）/ 校验（`POST /api/workflow/validate`）；无状态 |
| LLM→TTS | `link.llm.tts` | 默认配置无静态插件挂此位；可挂已装载 wasm 插件（若允许）¹ | 该位 bindings；当前默认空 | `GET /api/workflow` 投影 + `workflow.bindings` | 配置（占位）；无测试/状态 |
| 前置→VAD、TTS→后置 | 无 | 后端无对应 attachment 位 | 不设过渡节点（如实标注：无该位） | — | — |

> ¹ `link.vad.asr` / `link.llm.tts` 在 `designer.rs` 的 `POSITIONS` 中是合法位，但默认静态插件表无插件挂这两位，`OBSERVER_POSITIONS` 也不含它们。本阶段编辑器对这两位**只显示当前 bindings（默认空）+ 投影里可见的可挂目录**，不臆造配置项；若投影显示无可挂插件，如实呈现"该衔接位暂无可配置插件"。

**NLU→LLM 过渡节点为何是重点（对应用户"很多跳转逻辑"）：**

- 这是默认工作流里唯一挂了多条静态绑定（`soul.profile` + `memory.recall`）的过渡位，也是 3 个 wasm 观察者 hook 位之一，可编排项最多。
- 它承接 NLU 识别结果后的分流：命中技能则 `NluStop`（技能动作已在 Stage 2 执行，跳过 LLM），未命中则 `Respond`（进入 LLM）。技能动作（`reply`/`plan`/`end_session`/`mcp`）在 `nlu` 节点配置，此处提供跳转指引与只读关联展示，不重复实现编辑器。
- 该位绑定的是"上下文增强"型插件（人格注入、记忆召回/写回的召回侧），直接决定送进 LLM 的上下文，是"跳转逻辑"最直观的落点。

**前置/后置取值的理由（基于 `configSections.ts` 现有 18 段，不新建 section）：**

- **前置 = `wakeup`（唤醒与问候）**：唤醒词检测是一次语音对话真正的触发起点，对应后端 `wakeup.greeting→start` 默认绑定；属 `voice` 分组，与 5 个主流程节点天然相邻。
- **后置 = `command`（结束与指令）**：标签即"结束与指令"，承担对话结束判定与指令后处理，对应 `end_session` 技能与 `command.gate`；属 `voice` 分组。注意其门控插件实际挂在 `link.asr.nlu`，故该位也在 ASR→NLU 过渡节点呈现。
- **不选 `audio`**：它在 `service` 组、与 `playback` 合并渲染，是部署级播放参数，属全局配置范畴。
- **`soul` / `memory` 不再完全排除**：它们作为 `agent` 组的上下文增强配置保留在全局配置，同时在 NLU→LLM 过渡节点以"关联配置入口"呈现（因为后端默认就把 `soul.profile`/`memory.recall` 挂在该位），两处共存、同一份草稿，不重复表单。
- **不选 `aiui`**：是旁路/替代整条语音链路的"全链路模式"总开关（`mode` 由 `GET /api/workflow` 投影透出），属全局能力，不作流程节点。

### 2.3 Tab 出现条件

- **主流程/前后置节点**：
  - **配置 Tab**：全部显示，内容复用对应已有 Section 组件（如 `AsrSection`），不做第二套表单。
  - **测试 Tab**：仅 `asr` / `nlu` / `llm` / `tts` 显示，受平台能力矩阵约束（见第 4 节）；`vad` / `wakeup` / `command` 无独立测试能力，不显示。测试内容从 `TestbenchPage` 抽取为可复用组件**直接内嵌**，就地切换、不跳转、不重复实现 WS 帧 / 音频桥逻辑。
  - **状态 Tab**：本阶段全部不显示（无节点级运行态数据支撑，见第 4.2 节）。
- **过渡节点**：
  - **配置 Tab**：全部显示，内容是该 `position_id` 的 workflow bindings 编排（新增/启停/排序/condition/on_error），数据来自 `GET /api/workflow` 投影、写回 `workflow.bindings` 走 `PUT /api/config`；不复用也不改造某个 Section 组件。`link.vad.asr` / `link.llm.tts` 默认无静态可挂插件时如实显示"暂无可配置绑定"。
  - **校验 Tab**（替代测试 Tab）：仅 NLU→LLM（`link.nlu.llm`，Web + Tauri）与有绑定的过渡位提供，调用既有 `POST /api/workflow/validate` 干跑校验整份 workflow 并显示 plan；这是配置校验，不是能力测试，文案须区分。空绑定位（VAD→ASR / LLM→TTS）不显示校验 Tab。
  - **状态 Tab**：不显示。

## 3. 信息架构与交互

### 3.1 工作流条位置（AppShell）

现状结构：`AppShell` = 左侧栏 `aside` + 右侧列（`header` 顶栏含主题切换 / `main` 内 `<Outlet />`）。

- 在右侧列的 `<header>` 之后、`<main>` 之前新增一行 `<WorkflowStrip />`，横向撑满右侧内容区（与顶栏同宽，`border-b` + 弱的 `bg-muted/30` 背景，与暗色主题一致）。
- 它是**全局组件**：挂在 `AppShell` 内、`<Outlet />` 之外，因此所有路由（总览、设备、配置、控制台……）都可见，不随页面切换而卸载。
- 与顶栏关系：顶栏仍是品牌/主题/刷新区；工作流条是紧随其下的"流程导航带"。与左侧栏关系：左侧栏保留全部 10 项导航（含 `testbench` 的 `tauriOnly` 过滤），工作流条是补充的快捷入口，不替代侧栏。

### 3.2 点击节点的下钻行为

- 点击任一主流程/前后置节点 → **自动导航到配置页** `/config?node=<id>&tab=config`（HashRouter 下为 `/#/config?node=<id>&tab=config`）。理由：现有配置表单、草稿（`ConfigDraftProvider`）、SaveBar、409 冲突处理、保存后回读全部实现在 `/config` 的 `ConfigWorkspace`；复用它可保证单一数据源、零重复实现，且"工作流行下面就是内容区、点节点切到该节点管理与测试界面"的诉求自然满足。
- 点击过渡节点 → 同样导航到 `/config?node=<position_id>&tab=config`（如 `/config?node=link.nlu.llm`），下方切换为该位置的 workflow bindings 编排面板（见 3.3）；不是配置域里的某个 section。
- 若当前已在配置域（`/config`），点击节点不整页跳转，仅更新 URL 参数并切换下方内容。
- 在「全局配置」页（`/settings`，白名单只含 overview/presets/aiui/server/tuya/ota）点击语音节点或过渡节点 → 同样导航到 `/config?node=<id>`，因为 `settings` 白名单不含 voice 段与 workflow 编排。

### 3.3 节点面板 Tabs

- **主流程/前后置节点面板**：主体仍是 `ConfigWorkspace`（左侧 section 菜单 + 右侧 Section 卡片 + SaveBar），选中节点对应 section 成为 `active`。Tab 行 = 配置 / 测试（/ 状态，本阶段无），由 URL `tab` 驱动、就地切换。
  - **配置 Tab**：渲染对应 Section 组件，草稿与保存行为与现状完全一致。
  - **测试 Tab**：把 `TestbenchPage` 对应 tab 的测试逻辑抽取为可复用组件**直接内嵌**（按钮/表单/结果区在面板内），**不重复实现测试帧 / 音频桥逻辑**（复用 `testbenchApi.ts` 的 `TestbenchSocket` / `BridgeSocket` 单一实现）。按平台分层：
    - 纯文本测试（LLM / NLU）：仅依赖浏览器 WebSocket `/api/ws`，Web 与 Tauri 均可渲染，是 Web 端测试可达的实现路径。
    - 硬件测试（ASR / TTS）：依赖本地音频桥（`__XIAOZHI_BRIDGE_*` 注入 + Rust cpal/Opus），仅 Tauri 渲染。
    - `testbench` 侧栏入口与路由的 `tauriOnly` 语义**保持不变**；Web 端并非通过解绑该路由获得测试能力，而是由节点面板内嵌的纯文本组件提供。
- **过渡节点面板**（新）：不是 Section 表单，而是该 `position_id` 的 workflow bindings 编排器。新增只读 `workflowApi` 封装 `GET /api/workflow`（取 positions/plugins/condition_kinds/plan/config 投影）与 `POST /api/workflow/validate`（干跑校验）。Tab 行 = 配置 / 校验（/ 状态，无）：
  - **配置 Tab**：按投影的 `plugins[].allowed_positions`/`owner_position` 过滤出该位可挂插件目录，编辑该位的 bindings（新增/启停/order/condition/on_error）；condition 与 on_error 选项严格用投影的 `condition_kinds`/`on_error_options`（安全门仅 stop、观察者仅 continue），不自行发明枚举。写回 `workflow.bindings`（作为 `workflow` 字段整体随 `PUT /api/config` 保存，复用 409/回读）；不新建独立保存通道。NLU→LLM 位额外提供 soul/memory 关联配置入口与"命中意图跳过 LLM"的分流说明（只读)。
  - **校验 Tab**：调用 `POST /api/workflow/validate` 显示整份 workflow 的校验结果与编译后的 plan；文案标明这是"配置校验"而非能力测试。仅 NLU→LLM 与有绑定的过渡位显示。
  - 保存语义：过渡节点配置改动计入同一份 `ConfigDraftProvider` 草稿与 SaveBar（workflow 是 `[workflow]` 配置段，`plugins/registry/mod.rs:303` 标 `HotReload::NextSession`），不是独立提交。

### 3.4 深链与状态映射

| URL 参数 | 取值 | 含义 |
| --- | --- | --- |
| `node` | 主/前后置：`wakeup\|vad\|asr\|nlu\|llm\|tts\|command`；过渡：`link.vad.asr\|link.asr.nlu\|link.nlu.llm\|link.llm.tts` | 选中节点；主节点决定 `active` section，过渡位打开 workflow 编排面板 |
| `tab` | `config\|test\|validate` | 节点面板 Tab；缺省 `config`；`test`=能力测试（主节点）、`validate`=workflow 校验（过渡节点）；状态 Tab 本阶段无 |

- 缺省（无 `node` 参数）：保持现状——`ConfigWorkspace` 沿用 `LAST_SECTION_BY_VIEW` 会话记忆 / 首段回退。
- URL 参数**优先于**会话记忆；有效 `node` 覆盖 `active`，主节点值写回会话记忆（过渡位不写 section 记忆）。
- 非法/白名单外的 `node`（未知值）：忽略参数，回退到会话记忆，不渲染空白面板。过渡位 id 必须是 `POSITIONS` 中的 attachment 位，否则按非法处理。
- 平台不支持的 `tab=test`（如 Web 端 `node=asr` / `node=tts` 硬件测试）：回退到 `config`，按第 4.1 节隐藏测试 Tab，不给不可用入口。Web 端 `node=nlu` / `node=llm` 的 `tab=test` 正常保留（纯文本测试两平台都支持）。
- `tab=validate` 仅过渡位有效；落在主节点上按 `config` 处理。过渡位的 `tab=test` 按 `config` 处理（过渡节点没有能力测试）。

## 4. 平台能力矩阵

### 4.1 测试 Tab 显示矩阵（依据现有 testbench 能力事实）

| 节点 | 测试方式 | 关键依赖 | Web | Tauri 桌面端 | 代码依据 |
| --- | --- | --- | --- | --- | --- |
| VAD | 无对应测试 | — | 不显示 | 不显示 | `BENCH_TABS` 无 vad tab |
| ASR | `asr_test` + 本地音频桥 | Rust cpal 采集 / Opus 编码 + loopback 桥 | **不显示** | **显示** | W14b-1；`bridgeInfo()` 依赖 `__XIAOZHI_BRIDGE_*` 注入，仅 Tauri |
| NLU | `nlu_test` 纯文本 WS | 浏览器 WebSocket `/api/ws` | **显示**¹ | **显示** | W14a，纯文本、无硬件依赖 |
| LLM | `llm_test` 纯文本 WS | 浏览器 WebSocket `/api/ws` | **显示**¹ | **显示** | W14a，纯文本、无硬件依赖 |
| TTS | `tts_test` + 本地音频桥 | 下行 Opus 中转 + Rust 解码播放 | **不显示** | **显示** | W14b-2；需本地桥播放 |
| wakeup（前置） | 无对应测试 | — | 不显示 | 不显示 | 无测试能力 |
| command（后置） | 无对应测试 | — | 不显示 | 不显示 | 无测试能力 |

> ¹ **Web 端 NLU/LLM 测试 Tab 已定稿为"显示"（P0）**：纯文本测试只依赖浏览器 WebSocket `/api/ws`（`TestbenchSocket` 发 `nlu_test` / `llm_test`），无硬件与 Tauri 专有依赖，可在 Web 与 Tauri 两平台展示。实现方式：把这两项测试逻辑从 `TestbenchPage` 抽取为可复用组件，嵌入节点面板的测试 Tab；**不解除** `testbench` 页面/路由的 `tauriOnly` 语义（`nav.ts`、`router.tsx` 不动，侧栏入口不变），Web 端测试可达性由节点面板内嵌组件提供。硬件测试（ASR/TTS）仍仅 Tauri 显示。

> 事实校准：`TestbenchPage.tsx` 文件头与实现显示 ASR/TTS 的 W14b-1 / W14b-2 硬件桥接**已完成**，五个 tab（连接/ASR/TTS/LLM/NLU）均已落地；任务描述中"录音识别/TTS 合成待硬件桥接"为过时信息，本 PRD 以源码为准。

### 4.2 状态 Tab 数据支撑

| 节点 | 状态 Tab | 依据 |
| --- | --- | --- |
| 全部节点 | **本阶段不显示** | 现有 `configApi` 仅 `getConfig`（配置快照）/`schema`（字段元数据）/`meta`（文件来源）；无节点级运行态端点（引擎是否加载、最近延迟、会话数等）。测试台里的连接状态/耗时是测试瞬时结果，不等于节点运行状态。 |

> 若后续接入节点级运行态数据，再按节点开放状态 Tab；不能用配置快照冒充"运行状态"。

## 5. 需求池

### P0（本次最小可交付闭环）

1. **P0-1** `AppShell` 顶栏下方新增全局工作流条（整行、所有路由可见），按后端 `POSITIONS` 渲染 7 个可点击主/前后置节点 + 4 个可点击过渡节点（`link.vad.asr`/`link.asr.nlu`/`link.nlu.llm`/`link.llm.tts`）；过渡节点用连接点样式但可点击、有 hover 态与 `role="button"`；暗色主题下样式正确。
2. **P0-2** 点击主/前后置节点自动导航/定位到 `/config?node=<id>&tab=config`，点击过渡节点导航到 `/config?node=<position_id>&tab=config`；`ConfigWorkspace` 读取 `node` 切换 active section 或打开编排面板，参数优先于会话记忆。
3. **P0-3** 主/前后置节点面板增加 Tab 行（配置 / 测试）；配置 Tab 完全复用现有 Section 组件与草稿/保存/409/回读机制，不新建表单。
4. **P0-4** 测试 Tab 严格按第 4.1 矩阵显示：NLU/LLM 纯文本测试 Web 与 Tauri 都显示；ASR/TTS 硬件测试仅 Tauri 显示；VAD/wakeup/command 不显示。Web 端不出现硬件测试入口，Tauri 端全部节点测试入口齐全。
5. **P0-5** 从 `TestbenchPage` 抽取 LLM/NLU/ASR/TTS 对应 tab 的测试逻辑为可复用组件，**内嵌**到节点面板测试 Tab（就地切换、不跳转）；复用 `testbenchApi.ts` 单一 WS / 音频桥实现，不重复实现测试帧与桥接逻辑。
6. **P0-6** Web 端开放 NLU/LLM 纯文本测试：由抽取的纯文本组件在 Web 节点面板内渲染；**保留** `testbench` 页面与路由的 `tauriOnly` 语义（`nav.ts` / `router.tsx` 不改），不解绑整页。
7. **P0-7（新增）** 过渡节点跳转逻辑编排：新增只读 `workflowApi` 封装 `GET /api/workflow` / `POST /api/workflow/validate`（均已有端点，不改 server）；过渡节点面板按投影的插件目录可挂该位 bindings（新增/启停/order/condition/on_error），选项严格取投影枚举；写回 `workflow.bindings` 随 `PUT /api/config` 保存，计入同一草稿与 SaveBar，复用 409/回读。
8. **P0-8（重点）** NLU→LLM（`link.nlu.llm`）过渡节点面板：编排 `soul.profile`/`memory.recall`/wasm 观察者绑定，提供校验 Tab，展示 soul/memory 关联配置入口与 `Respond`/`NluStop` 分流说明；不重复实现 SoulSection/MemorySection/NluIntentsEditor。
9. **P0-9** `link.vad.asr` / `link.llm.tts` 默认无可挂静态插件时如实显示"暂无可配置绑定"，不臆造配置项。
10. **P0-10** 保留现有侧栏导航与「配置管理 / 全局配置」页，工作流条作为补充入口，不改 `nav.ts` 既有 10 项语义（`testbench` 仍 `tauriOnly`）。
11. **P0-11** 深链非法参数安全回退，不渲染空白/不可用面板；非法 `node`/`tab` 组合按 3.4 规则降级。

### P1（增强）

1. **P1-1** 状态 Tab 数据接入（依赖服务端节点级运行态），按节点开放。
2. **P1-2** 工作流条当前节点高亮，与下方 active section / 过渡位双向同步。
3. **P1-3** 窄屏响应式：工作流条横向滚动 / 过渡节点紧凑展示。
4. **P1-4** 过渡节点编排增强：拖拽排序、绑定复制，以及 `link.vad.asr` / `link.llm.tts` 在投影开放更多可挂插件后的目录适配。

### P2（可选 / 明确不做）

1. **P2-1** 过渡节点展示该位最近一次编译 plan 的只读摘要（数据来自 `GET /api/workflow.plan`）。
2. **不做**：新增 server 端点或改宿主实现跳转逻辑（后端已具备声明式工作流，本项目只做可视化编排）；节点在主流程中的顺序拖拽重排（`POSITIONS` 顺序固定）。

## 6. 已确认结论与待确认问题

**已确认（用户决策）：**

1. **过渡节点 = 真实可点击、承载跳转逻辑配置（已纠正）**：撤销原"视觉连接/不可点击/仅示意"判断。过渡节点可点击，下方编排该位的 workflow bindings；NLU→LLM 位重点展开（用户点名"NLU 后面很多跳转逻辑"）。后端已有声明式工作流支撑，不改 server。见 2.0/2.1/2.2、3.3、P0-7/P0-8。
2. **测试 Tab 形态 = 内嵌**：测试能力直接内嵌在节点面板测试 Tab，就地切换、不跳转；组件从 `TestbenchPage` 抽取为可复用组件，不重复实现 WS 帧 / 音频桥逻辑。原"入口卡片 + 跳转测试台"方案删除。见 3.3、P0-5。
3. **Web 测试范围 = 按能力开放**：硬件测试（ASR/TTS）仅 Tauri 显示；纯文本测试（NLU/LLM）Web + Tauri 都显示，为 P0。Web 可达性由抽取的纯文本组件内嵌节点面板实现，`testbench` 页面/路由 `tauriOnly` 保持不变。见 4.1 脚注 ¹、P0-4 / P0-6。
4. **全局配置页点击语音节点 = 统一跳 `/config?node=<id>`**：不在 settings 内嵌 voice 段，见 3.2。

**仍待确认：**

5. **状态 Tab 数据源**：是否已有或计划新增节点级运行态端点（如各引擎状态/延迟）？若无，本阶段维持不显示。
6. **workflow 编辑器的草稿归属与权限**：`workflow` 为 `[workflow]` 配置段（`plugins/registry/mod.rs:303`，`HotReload::NextSession`）。确认过渡节点编排改动并入同一 `ConfigDraftProvider` 草稿与 SaveBar（本 PRD 默认如此），而非独立保存；以及非高级模式下是否限制 condition/on_error 编辑（建议沿用现有 advanced 门禁，待架构确认）。
7. **`link.vad.asr` / `link.llm.tts` 的可挂插件**：当前投影中这两位无可挂静态插件；确认 P0 仅作占位展示（如实显示"暂无可配置绑定"），待后续 wasm 插件开放对应位再增强（P1-4）。

## 7. 验收标准

- [ ] 所有路由页面顶部均可见一整行工作流条，含 5 个主流程节点 + 前置 wakeup + 后置 command + 4 个过渡节点（`link.vad.asr`/`link.asr.nlu`/`link.nlu.llm`/`link.llm.tts`，节点 id 与后端 `POSITIONS` 一致）。
- [ ] 4 个过渡节点可见、呈连接点样式但**可点击**（有 hover 态、`role="button"`、`tab=config` 下钻）；不再标注"仅示意/不可配置"，不宣称仅作视觉连接。
- [ ] 点击任一主流程/前后置节点，下方切换到对应 section 的配置界面；URL 出现 `node=<id>`。
- [ ] 点击过渡节点，下方切换到该 `position_id` 的 workflow bindings 编排面板；URL 出现 `node=<position_id>`（如 `link.nlu.llm`），非空白。
- [ ] 配置 Tab 表单可编辑、保存、处理 409 冲突，行为与改造前 `/config` 完全一致（无第二套表单）。
- [ ] URL 带 `node=llm&tab=config` 打开，直接进入 LLM 节点配置 Tab；无 `node` 参数时保持原会话记忆行为。
- [ ] 非法/未知 `node`（含非 attachment 位）与安全规则外的 `tab` 组合被安全忽略或降级，不出现空白面板。
- [ ] 过渡节点编排面板：可挂插件目录、condition 类型、on_error 选项均来自 `GET /api/workflow` 投影，未自行发明枚举；安全门插件仅可选 on_error=stop、观察者仅 continue。
- [ ] 过渡节点编排改动写入 `workflow.bindings`，随 `PUT /api/config` 保存并计入同一草稿/SaveBar/409/回读；未新增保存通道、未改 server。
- [ ] NLU→LLM（`link.nlu.llm`）面板展示 `soul.profile`/`memory.recall`/wasm 观察者绑定编排 + 校验 Tab + soul/memory 关联配置入口 + `Respond`/`NluStop` 分流说明；未重复实现 SoulSection/MemorySection/NluIntentsEditor。
- [ ] `link.vad.asr` / `link.llm.tts` 默认无可挂静态插件时如实显示"暂无可配置绑定"，不臆造配置项。
- [ ] 过渡节点校验 Tab 调 `POST /api/workflow/validate` 显示校验结果与编译 plan，文案标明"配置校验"而非能力测试。
- [ ] 测试在节点面板内嵌呈现：点击测试 Tab 后，测试表单/按钮/结果区直接出现在工作流条下方同一内容区，配置与测试就地切换，全程不跳转 `/testbench`、无新页面。
- [ ] 测试逻辑复用 `testbenchApi.ts` 单一 WS / 音频桥实现，未复制出第二套测试帧 / 桥接代码。
- [ ] Tauri 桌面端：LLM/NLU/ASR/TTS 均显示测试 Tab；ASR/TTS 可按现有链路完成录音识别 / 合成回放，LLM/NLU 可完成纯文本对话 / 意图测试。
- [ ] Web 端：LLM/NLU 显示测试 Tab 且纯文本测试可用；不出现 ASR/TTS 硬件测试入口；无不可用按钮。
- [ ] `testbench` 侧栏入口与路由的 `tauriOnly` 语义保持不变（Web 侧栏无"硬件测试台"，路由未解绑）。
- [ ] VAD / wakeup / command 节点不显示测试 Tab；所有节点当前均不显示状态 Tab。
- [ ] 侧栏 10 项导航、`testbench` 的 `tauriOnly` 过滤、暗色主题切换均保持可用，未被工作流条改造破坏。
- [ ] 未新增 server 端点、未改 server 宿主；未新建模块 `docs/`；未执行 `git add` / `git commit`。
