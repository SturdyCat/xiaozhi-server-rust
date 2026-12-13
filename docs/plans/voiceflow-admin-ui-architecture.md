# 管理台语音工作流化重构 — 系统架构设计与任务分解

| 项目 | 内容 |
| --- | --- |
| 文档类型 | 系统架构设计 + 任务分解（一次性输出） |
| 上游真源 | `docs/plans/voiceflow-admin-ui-prd.md`（247 行，定稿） |
| 技术栈 | 沿用 `client/admin-web`：React 19 + Vite 8 + Tailwind v4 + shadcn/ui(radix) + react-router-dom v7 **HashRouter** + Tauri 2 |
| 代码基线 | HEAD `7528bb3`；以磁盘实际源码为准（已逐文件核对，见 §2.2） |
| 约束 | 不改 `.rs`/`.kt`、不加 server 端点、不改宿主；长文只放根 `docs/`；不建模块 `docs/`；不执行 `git add/commit` |
| 作者 | 架构师 高见远（Gao） |

> 本文所有结论均以**磁盘源码逐行核对**为依据，不臆造组件 API、不臆造端点字段。凡源码与二手描述冲突处以源码为准（已在文内标注）。

---

## Part A：系统设计

## 1. 实现方案总览

### 1.1 六项核心挑战

| # | 挑战 | 源码事实 | 架构对策 |
| --- | --- | --- | --- |
| C1 | 配置表单零重复 | `ConfigWorkspace.tsx` 已持有 `SECTION_COMPONENTS` 映射 + `ACTIVE Section` 渲染 + `SaveBar`；草稿/409/回读全在 `ConfigDraftContext.tsx` | 主节点「配置 Tab」直接复用 `SECTION_COMPONENTS[active]`，**不改任何 Section 组件**；只在外层加 Tab 行与深链驱动的 active 计算 |
| C2 | 测试逻辑零重复 + 单一 WS | `TestbenchPage.tsx` 1652 行单组件，`socketRef`/`bridgeRef` 页面级单例；`testbenchApi.ts` 注释明写「双 `/api/ws` = test_buf 缓冲分裂，绝对禁止」 | 抽取 `useBenchSession.ts` hook 作为**唯一** WS/桥逻辑持有者；TestbenchPage 与节点测试面板共用同一 hook + 同一组纯展示 Panel。同一时刻页面只挂载一个 hook 实例（路由互斥），不会双 WS |
| C3 | 平台能力分层 | `platform.ts:isTauri()` 同步 boolean；`nav.ts`/`router.tsx` 的 `testbench.tauriOnly` 语义 | Web 隐藏 ASR/TTS 测试 Panel；LLM/NLU Panel 两平台都渲染；**`nav.ts`/`router.tsx` 零改动**，Web 测试可达性仅靠节点面板内嵌组件 |
| C4 | 深链驱动面板 | `react-router-dom@7` HashRouter；项目现有代码未用 `useSearchParams`，但 v7 完整支持；token 必须在 hash 之前（`AGENTS.md` 强调） | 新增 `workflowDeepLink.ts` 纯函数解析/降级；`ConfigWorkspace` 用 `useSearchParams` 消费；深链参数写在 hash 内，不影响 hash 之前的 `?token=` |
| C5 | 过渡节点编排（后端已存在） | `designer.rs` 声明式 workflow + `gateway/ws/workflow.rs` 两端点已注册（`mod.rs:182-186`）；`save.rs:150-158` 保存门已接 `compile_with_observers` | 只新增**只读** `workflowApi.ts`；condition/on_error/可挂目录全部取 `GET /api/workflow` 投影，禁止硬编码第二套枚举；写回走 `PUT /api/config` 同一草稿与 SaveBar |
| C6 | 全局工作流条 | `AppShell.tsx` 右侧列 = `header`(h-16) + `main.p-6`(Outlet)；工作流条须在 `Outlet` 之外才全局可见 | 在 `<header>` 之后、`<main>` 之前插入 `<WorkflowStrip />`（`shrink-0` + `overflow-x-auto`），挂 `AppShell` 内、路由外 |

### 1.2 四层架构与共存关系

```
┌─────────────────────────────────────────────────────────────────────────┐
│ UI 组件层                                                               │
│  WorkflowStrip/WorkflowNode（AppShell 内，全局）                        │
│  ConfigWorkspace（+ NodePanelTabs）                                     │
│    ├─ 配置 Tab → 现有 SECTION_COMPONENTS[active]（零改动）              │
│    ├─ 测试 Tab → NodeTestPanel → useBenchSession + Llm/Nlu/Asr/TtsPanel │
│    └─ 过渡位   → WorkflowBindingsPanel + WorkflowValidatePanel          │
│  TestbenchPage（薄壳 → BenchSessionView，复用同一 hook + 同一组 Panel） │
├─────────────────────────────────────────────────────────────────────────┤
│ 状态与草稿层                                                            │
│  ConfigDraftContext（复用）：draft.workflow 与其余 18 段同处一份草稿    │
│  AdvancedModeContext（复用）：现有 advanced 门禁，不为 workflow 单造    │
│  NodePanelTabs 本地态：当前 tab（由 URL 派生，不另建真相源）            │
├─────────────────────────────────────────────────────────────────────────┤
│ API 客户端层                                                            │
│  workflowApi.ts（新增·只读）：getWorkflow / validateWorkflow            │
│  configApi.ts（复用）：putConfig 保存 workflow 段                       │
│  testbenchApi.ts（复用·唯一）：TestbenchSocket / BridgeSocket           │
├─────────────────────────────────────────────────────────────────────────┤
│ 路由与深链层                                                            │
│  workflowNodeModel.ts：节点词汇表（POSITIONS 前端镜像）+ 类型判定       │
│  workflowDeepLink.ts：parse/build/normalize 纯函数                      │
│  ConfigWorkspace：useSearchParams 消费 URL → active / 面板 / Tab        │
└─────────────────────────────────────────────────────────────────────────┘
```

**最小变更红线**：`nav.ts`、`router.tsx` 的路由与 `tauriOnly`、`configSections.ts`、所有 `Section*.tsx`、`testbenchApi.ts`、`ConfigDraftContext.tsx` 均**不改内部行为**；server 侧 `.rs` 零改动。

### 1.3 关键设计决策摘要

| 决策点 | 结论 |
| --- | --- |
| 工作流条节点清单 | 前端静态镜像 `designer::POSITIONS`（`workflowNodeModel.ts`），与 `nav.ts` 同模式，保证全局即时可见、不依赖 API；**动态枚举**（condition/on_error/插件目录）只从投影读 |
| 主节点配置 Tab | 完全复用 `SECTION_COMPONENTS`，`ConfigWorkspace` 仅加 URL→active 映射 + Tab 行 |
| 过渡节点面板 | 不是 Section，是独立的 `WorkflowBindingsPanel`，数据与元数据来自 `GET /api/workflow` |
| 测试组件抽取 | 抽 `useBenchSession` hook（逻辑单一实现）+ 纯展示 Panel；不复制 WS 帧/桥接代码 |
| 节点测试的连接 | 面板内嵌 `BenchConnectCard`（复用同一组件），不自动连接——诚实且零新增逻辑（见 §5 待明确 D4） |
| workflow 保存 | `setField("workflow", {version, bindings})` 进同一草稿 → 统一 `SaveBar` → `PUT /api/config`；校验是独立干跑 `POST /api/workflow/validate`，不保存 |
| advanced 门禁 | 沿用 `dirtyPaths ∩ schema.advanced_fields` 现有机制，不为 workflow 单造门禁（见 §5 D1） |

---

## 2. 文件清单

### 2.1 新增文件（`client/admin-web/src/` 相对路径）

| # | 路径 | 职责 | 责任任务 |
| --- | --- | --- | --- |
| 1 | `lib/workflowApi.ts` | 只读 workflow 客户端：`getWorkflow()` / `validateWorkflow()`；投影与校验的全部 TS 类型；错误归一（提取服务端 `error`/`message`） | T01 |
| 2 | `lib/workflowNodeModel.ts` | `PositionId`/`MainNodeId`/`TransitionNodeId`/`PanelTab` 联合类型；`WORKFLOW_NODES` 节点词汇表（POSITIONS 镜像）；`isTransitionNode` / `findWorkflowNode` / `mainNodeToSection` 判定 | T01 |
| 3 | `lib/workflowDeepLink.ts` | 深链纯函数：`parseNodeDeepLink` / `normalizePanelTab` / `buildNodeUrl`；URL 参数优先级与降级规则集中于此 | T01 |
| 4 | `components/workflow/WorkflowNode.tsx` | 单个节点渲染：主节点卡 vs 过渡连接点；过渡位 `role="button"` + hover 态 + 键盘可达 + 暗色样式 | T03 |
| 5 | `components/workflow/WorkflowStrip.tsx` | 顶部全局工作流条：按 `WORKFLOW_NODES` 渲染 7 主/前后置 + 4 过渡节点；点击 → `buildNodeUrl` 导航 | T03 |
| 6 | `components/testbench/useBenchSession.ts` | **唯一** WS/桥逻辑持有者：从 `TestbenchPage` 抽取 `socketRef`/`bridgeRef`/四状态/五 timer/全部 handler 与 test 动作，导出 `BenchSession` API 与状态类型 | T02 |
| 7 | `components/testbench/BenchParts.tsx` | 共享展示零件：`WaveformBar` / `BenchSelect` / `BenchHint` / `connectionLabel` / `formatSeconds` / `formatDuration` 等纯展示函数 | T02 |
| 8 | `components/testbench/BenchConnectCard.tsx` | 连接卡片：token 输入 + 连接/断开 + 状态徽标（复用 `useBenchSession`） | T02 |
| 9 | `components/testbench/LlmTestPanel.tsx` | LLM 纯文本测试面板（两平台） | T02 |
| 10 | `components/testbench/NluTestPanel.tsx` | NLU 纯文本测试面板（两平台） | T02 |
| 11 | `components/testbench/AsrTestPanel.tsx` | ASR 硬件测试面板（内部 `isTauri()` 门禁，仅 Tauri 渲染） | T02 |
| 12 | `components/testbench/TtsTestPanel.tsx` | TTS 硬件测试面板（内部 `isTauri()` 门禁，仅 Tauri 渲染） | T02 |
| 13 | `components/testbench/BenchSessionView.tsx` | 组装 hook + 连接卡 + 五 tab，供 `TestbenchPage` 直接使用；保持「先连接后切 tab 测试」语义 | T02 |
| 14 | `components/workflow/NodePanelTabs.tsx` | 节点面板 Tab 容器：`Tabs` value 由 URL 派生，`onValueChange` 写回 URL；按节点类型渲染配置/测试/校验内容 | T04 |
| 15 | `components/workflow/NodeTestPanel.tsx` | 节点测试 Tab：按 node 选单个测试 Panel + 内嵌 `BenchConnectCard`；同一时刻只挂载一个 `useBenchSession` | T04 |
| 16 | `components/workflow/WorkflowBindingsPanel.tsx` | 过渡位配置 Tab：`useApiQuery(getWorkflow)` 取投影，按 `position_id` 过滤可挂插件目录，编辑该位 bindings，写回 `draft.workflow` | T05 |
| 17 | `components/workflow/BindingRow.tsx` | 单条 binding 编辑行：plugin 选择 / enabled / order / on_error（选项来自投影）/ 删除 | T05 |
| 18 | `components/workflow/ConditionEditor.tsx` | Condition 动态表单：按投影 `condition_kinds[].fields` 渲染（含 `device_kind.options`、`confidence` 0..1 校验），不硬编码枚举 | T05 |
| 19 | `components/workflow/WorkflowValidatePanel.tsx` | 过渡位校验 Tab：调 `validateWorkflow(draft.workflow)`，显示 `valid`/`error` 与编译后的 `plan`，文案标明「配置校验」 | T05 |
| 20 | `components/workflow/NluToLlmHints.tsx` | `link.nlu.llm` 专属只读区：soul/memory/MCP 关联配置入口（`onJump` 到既有 section）+ `Respond`/`NluStop` 分流说明；不重复实现编辑器 | T05 |

### 2.2 修改文件

| # | 路径 | 改动范围（最小化） | 责任任务 |
| --- | --- | --- | --- |
| 21 | `components/AppShell.tsx` | `<header>` 之后、`<main>` 之前插入 `<WorkflowStrip />`（约 +2 行 + 1 import），其余零改动 | T03 |
| 22 | `components/config/ConfigWorkspace.tsx` | 新增可选 prop `enableNodeTabs?`；内部用 `useSearchParams` + `parseNodeDeepLink` 派生 `panelNode`/`tab`；主节点覆盖 active、过渡位渲染编排面板；加 Tab 行；`selectSection` 同步清 URL 参数 | T04 |
| 23 | `pages/ConfigPage.tsx` | 向 `ConfigWorkspace` 传 `enableNodeTabs`（1 行），其余零改动 | T04 |
| 24 | `pages/TestbenchPage.tsx` | 主体替换为 `<BenchSessionView />` 薄壳（原 1652 行逻辑迁入 hook/Panel）；路由与 `tauriOnly` 语义不变 | T02 |

> **明确不改**：`lib/nav.ts`、`router.tsx`（含 `ConfigProvidersLayout`）、`lib/configSections.ts`、全部 `components/config/*.tsx` Section、`lib/testbenchApi.ts`、`context/ConfigDraftContext.tsx`、`context/AdvancedModeContext.tsx`、`lib/platform.ts`、所有 `.rs`/`.kt`。`pages/SettingsPage.tsx` 不传 `enableNodeTabs`，行为完全不变（PRD P0-10）。

### 2.3 测试外置策略

项目 `package.json` **无前端单测框架**（无 vitest/jest），遵循现状本波**不引入测试依赖**。深链解析与节点判定全部设计为 `lib/` 下的**无副作用纯函数**（`workflowDeepLink.ts` / `workflowNodeModel.ts`），满足「逻辑外置、可独立测试」；验收以浏览器 + 真机行为为准（见任务验收点）。后端行为已有 `designer/tests.rs`、`config/tests/workflow.rs` 覆盖，本波不动。

### 2.4 源码核对证据表（组件 API 与端点字段，均已读）

| 结论 | 源码位置 |
| --- | --- |
| 投影字段 `version/revision/mode/hot/condition_kinds/positions/plugins/config/plan` | `server/src/workflow/designer.rs:394-424` `projection_with_observers` |
| `POSITIONS` 11 位（7 core + 4 attachment）、`OBSERVER_POSITIONS` | `designer.rs:9-21`、`:111` |
| `Binding`/`Condition` 字段与 serde 默认值、`condition_kinds`/`error_options` 规则 | `designer.rs:28-65`、`:322-336` |
| `GET /api/workflow` 成功 = 裸投影；失败 422 `{valid:false,error,revision}` | `gateway/ws/workflow.rs:19-36`、`json_ok` = `mod.rs:142-144` |
| `POST /api/workflow/validate` body = 裸 workflow Value；成功 `{valid:true,version,plan}`（**plan 无 condition**）；失败 400 `{valid:false,error}` | `workflow.rs:40-53` |
| 两端点已注册，无需改 server | `mod.rs:182-186` |
| `PUT /api/config` 保存前 `compile_with_observers` 门控，失败 400 JSON `{ok:false,message}`（含「workflow 校验失败：」） | `config/save.rs:150-158`、`configApi.ts:141-152` |
| `ConfigWorkspace` props、active/LAST_SECTION_BY_VIEW、`SECTION_COMPONENTS`、`selectSection` | `ConfigWorkspace.tsx:63-84`、`:141-206`、`:112-132` |
| `ConfigDraftContext` 的 `setField/getField/save/discard/reload`；`draft` 不含 revision；保存后回读 | `ConfigDraftContext.tsx:38-79`、`:257-331` |
| `diffPatch` 数组整体替换、`writePath` 不处理数组中间段 → bindings 用整段/叶子数组写入 | `configDiff.ts:51-67`、`ConfigDraftContext.tsx:140-151` |
| `isTauri()` 同步判定；`testbench` tauriOnly | `platform.ts:24-32`、`nav.ts:70-76` |
| `TestbenchSocket`/`BridgeSocket` 单一实现、双 WS 禁忌、`bridgeInfo` 注入 | `testbenchApi.ts:155-330`、`:489-677`、`:122-142` |
| `Tabs/TabsList/TabsTrigger/TabsContent` 可用（radix） | `components/ui/tabs.tsx` |
| `useApiQuery` 返回 `{data,error,loading,updatedAt,refetch}` | `useApiQuery.ts:21-55` |
| Token 必须在 hash 之前 | `AGENTS.md`（admin-web）、`api.ts:80-111` |

---

## 3. 数据结构与接口

### 3.1 `workflowApi.ts` — 投影与校验类型（严格对齐后端 wire）

```ts
import { ApiError, apiGet, apiPost } from "@/lib/api";
import type { ConfigHotLevel } from "@/lib/configApi";

export type PositionKind = "core" | "attachment";
export interface WorkflowPosition { id: string; label: string; kind: PositionKind }

export type ConditionKind = "always" | "text_contains" | "device_kind" | "confidence";
export interface ConditionField {
  key: string; label: string;
  type: "string" | "boolean" | "number";
  required: boolean; options?: string[];
}
export interface ConditionKindMeta { kind: ConditionKind; label: string; fields: ConditionField[] }

/** 与 designer.rs:356/380/410 的 plugin_json 字段一一对应（snake_case）。 */
export interface WorkflowPlugin {
  id: string;
  label: string;
  alias_of?: string | null;
  owner_position: string;
  allowed_positions: string[];
  config_paths: string[];
  input_type: string;
  output_type: string;
  repeatable: boolean;
  observer?: boolean;
  hot?: ConfigHotLevel;
  condition_kinds: string[];
  on_error_options: string[];
  order_constraints: unknown[];
  tests: unknown[];
  actions: unknown[];
}

/** serde(tag="kind", rename_all="snake_case") — designer.rs:48-65。 */
export type Condition =
  | { kind: "always" }
  | { kind: "text_contains"; text: string; case_sensitive: boolean }
  | { kind: "device_kind"; value: string }
  | { kind: "confidence"; min: number; max: number | null };

export interface Binding {
  id: string;
  plugin_id: string;
  position_id: string;
  enabled: boolean;   // serde default true
  order: number;      // serde default 0
  condition: Condition;
  on_error: string;   // serde default "continue"
}
export interface WorkflowConfig { version: number; bindings: Binding[] }

/** GET 投影的 plan 含 condition；POST validate 的 plan 不含 condition（workflow.rs:46 vs designer.rs:406）。 */
export interface PlanEntry {
  plugin_id: string; position_id: string; order: number; on_error: string;
  condition?: Condition;
}

export interface WorkflowProjection {
  version: number;
  revision: string;
  mode: "local" | "aiui";
  hot: ConfigHotLevel;
  condition_kinds: ConditionKindMeta[];
  positions: WorkflowPosition[];
  plugins: WorkflowPlugin[];
  config: WorkflowConfig;
  plan: PlanEntry[];
  valid?: boolean;   // 仅失败投影出现：designer.rs:403
  error?: string;
}

export interface ValidateResult {
  valid: boolean;
  version?: number;
  plan?: Array<Pick<PlanEntry, "plugin_id" | "position_id" | "order" | "on_error">>;
  error?: string;
}

/** GET /api/workflow；422 编译失败不伪装为空数据，归一为带 error 的投影。 */
export const getWorkflow = (): Promise<WorkflowProjection> =>
  apiGet<WorkflowProjection>("workflow", { action: "读取工作流投影" });

/** POST /api/workflow/validate（干跑，不保存）；400 是业务失败，归一为 {valid:false,error}。 */
export const validateWorkflow = (config: WorkflowConfig | null): Promise<ValidateResult> =>
  apiPost<ValidateResult>("workflow/validate", config ?? { version: 1, bindings: [] }, {
    action: "校验工作流",
    onError: (err) => {
      if (err instanceof ApiError) {
        throw { valid: false, error: workflowErrorMessage(err) } as ValidateResult;
      }
      throw err; // never
    },
  });

/** 从 ApiError.body 提取服务端 error / message 字段（422/400 均为 JSON）。 */
export function workflowErrorMessage(err: unknown): string { /* 解析 error ?? message ?? body 原文 */ }
```

> **重要**：本项目所有 `/api` 响应是**裸 JSON**（`json_ok` = `json_response(200, body)`，`mod.rs:125-144`），不存在 `{code,data,message}` 包装。前端不得按包装解包。

### 3.2 `workflowNodeModel.ts` — 节点词汇表与类型判定

```ts
import type { PanelTab } from "./workflowDeepLink";

export type MainNodeId = "wakeup" | "vad" | "asr" | "nlu" | "llm" | "tts" | "command";
/** 仅 4 个 attachment 位可点击；start/end 无 attachment 位，不设过渡节点。 */
export type TransitionNodeId = "link.vad.asr" | "link.asr.nlu" | "link.nlu.llm" | "link.llm.tts";
export type WorkflowNodeId = MainNodeId | TransitionNodeId;

export interface WorkflowNodeDef {
  readonly id: WorkflowNodeId;
  readonly label: string;
  readonly short: string;
  readonly kind: "main" | "transition";
  /** main → configSections 的 section id；transition → 同 id（= position_id） */
  readonly sectionId?: string;
  readonly positionId: string;
  readonly tabs: readonly PanelTab[];
}

/**
 * 前端单一词汇表：id 必须等于 designer.rs::POSITIONS（server/src/workflow/designer.rs:9-21）。
 * 顺序 = 工作流条从左到右；动态枚举（condition/on_error/plugin 目录）不在此表，取投影。
 */
export const WORKFLOW_NODES: readonly WorkflowNodeDef[] = [ /* 11 项，见下表 */ ];

export function isTransitionNode(id: WorkflowNodeId): id is TransitionNodeId;
export function findWorkflowNode(id: string): WorkflowNodeDef | undefined;
export function mainNodeToSection(id: MainNodeId): string;   // wakeup→"wakeup" … command→"command"
export function nodeSupportsTest(id: WorkflowNodeId, tauriEnv: boolean): boolean;
export function nodeSupportsValidate(id: WorkflowNodeId): boolean;
```

`WORKFLOW_NODES` 内容（来自 PRD 2.2，映射已核对 `configSections.ts`）：

| id | label | kind | positionId | sectionId | tabs |
| --- | --- | --- | --- | --- | --- |
| `wakeup` | 唤醒与问候 | main | `start` | `wakeup` | `[config]` |
| `vad` | VAD | main | `vad` | `vad` | `[config]` |
| `link.vad.asr` | VAD→ASR | transition | `link.vad.asr` | — | `[config]`（空位，无 validate） |
| `asr` | ASR | main | `asr` | `asr` | `[config, test]`（test 仅 Tauri） |
| `link.asr.nlu` | ASR→NLU | transition | `link.asr.nlu` | — | `[config, validate]` |
| `nlu` | NLU | main | `nlu` | `nlu` | `[config, test]` |
| `link.nlu.llm` | NLU→LLM | transition | `link.nlu.llm` | — | `[config, validate]`（重点） |
| `llm` | LLM | main | `llm` | `llm` | `[config, test]` |
| `link.llm.tts` | LLM→TTS | transition | `link.llm.tts` | — | `[config]`（空位） |
| `tts` | TTS | main | `tts` | `tts` | `[config, test]`（test 仅 Tauri） |
| `command` | 结束与指令 | main | `end` | `command` | `[config]` |

### 3.3 `workflowDeepLink.ts` — 深链解析与降级（纯函数）

```ts
export type PanelTab = "config" | "test" | "validate";
export interface NodeDeepLink { node: WorkflowNodeId | null; tab: PanelTab }

/**
 * 解析 URL 参数。规则（PRD 3.4）：
 * - node 非法/未知 → null（回退会话记忆，不渲染空白面板）；
 * - tab 缺省/非法 → "config"；
 * - tab=test 且节点不支持或平台不支持（asr/tts 在 Web）→ "config"；
 * - tab=validate 且非过渡位 → "config"；过渡位 tab=test → "config"；
 * - 空绑定位（link.vad.asr / link.llm.tts）不接受 validate → "config"。
 */
export function parseNodeDeepLink(params: URLSearchParams, tauriEnv: boolean): NodeDeepLink;

/** 构造导航 URL（HashRouter 下为 /#/config?node=...&tab=... 的 path+search 部分）。 */
export function buildNodeUrl(node: WorkflowNodeId, tab?: PanelTab): string;

/** Tab 切换时保留 node、替换 tab（replace 语义避免 history 噪声，与 selectSection 清参策略一致）。 */
export function withTab(params: URLSearchParams, tab: PanelTab): URLSearchParams;
```

优先级：`URL node` > `LAST_SECTION_BY_VIEW` 会话记忆；无 `node` 时保持 `ConfigWorkspace` 现有回退（记忆段 → 首段）。主节点值写回会话记忆，过渡位**不写** section 记忆。

### 3.4 测试抽离组件接口

```ts
// useBenchSession.ts —— 从 TestbenchPage 逐字段抽取，状态形状保持逐字一致
export interface LlmBenchState   { prompt: string; busy: boolean; ok: boolean; reply: string; elapsedMs: number; copyHint: string }
export interface NluBenchState   { input: string; busy: boolean; ok: boolean; intent: string; confidence: number|null; tokenizeMs: number; inferMs: number; text: string; copyHint: string }
export interface AsrBenchState   { phase: "idle"|"starting"|"recording"|"recorded"|"recognizing"; recSeconds: number; recDuration: number; recWave: number[]; recProgress: number; recPlaying: boolean; asrText: string; asrElapsedMs: number; copyHint: string }
export interface TtsBenchState   { /* 与 TestbenchPage:187-241 逐字段一致 */ }

export interface BenchSession {
  connectionState: "idle" | "connecting" | "connected" | "error";
  statusMsg: string;
  llm: LlmBenchState; nlu: NluBenchState; asr: AsrBenchState; tts: TtsBenchState;
  connect(token: string): void;
  disconnect(): void;
  testLlm(): void; testNlu(): void;
  asrButton(): void; asrRecognize(): void; asrPlayback(): void;
  ttsSynthesize(): void; ttsPlayback(): void;
  selectVoiceGender(g: "female"|"male"|"en"): void;
  selectVoice(id: string): void;
}
export function useBenchSession(): BenchSession; // 卸载时 close socket/bridge、清四个 timer（原样迁入）

// 纯展示 Panel（props 只接 session，不自建连接逻辑）
export function BenchConnectCard({ session }: { session: BenchSession }): ReactElement;
export function LlmTestPanel({ session }: { session: BenchSession }): ReactElement;
export function NluTestPanel({ session }: { session: BenchSession }): ReactElement;
export function AsrTestPanel({ session }: { session: BenchSession }): ReactElement; // isTauri() gate
export function TtsTestPanel({ session }: { session: BenchSession }): ReactElement; // isTauri() gate
```

> 抽取时**逐字保留**：超时常量（LLM 60s/NLU 10s/ASR 30s/TTS 60s）、文案、`state` 守卫 fail-closed、`speakingRef` 闸门、`asrSentAtRef` 往返计时、`onBinary` 只中转到桥。`BenchSessionView` 的 tab 会话级缓存沿用 `lastBenchTab`。

### 3.5 组件关系类图

见 §4.2（并另存 `docs/plans/voiceflow-admin-ui-class-diagram.mermaid`）。

---

## 4. 程序调用流程

### 4.1 时序图：点击节点 → 深链 → 面板切换 → 配置保存 / 校验

```mermaid
sequenceDiagram
    autonumber
    actor U as 管理员
    participant WS as WorkflowStrip/WorkflowNode
    participant R as react-router (HashRouter)
    participant CW as ConfigWorkspace
    participant DL as workflowDeepLink
    participant CD as ConfigDraftContext
    participant API as workflowApi / configApi
    participant SV as Server (已存在端点)

    %% ===== 主节点：配置 → 测试 =====
    U->>WS: 点击主节点 asr
    WS->>R: navigate(buildNodeUrl("asr","config"))
    R->>CW: useSearchParams 更新 (?node=asr&tab=config)
    CW->>DL: parseNodeDeepLink(params, isTauri)
    DL-->>CW: {node:"asr", tab:"config"}
    CW->>CW: selectSection(mainNodeToSection("asr")) 写会话记忆
    CW->>CD: getField(配置字段) （Section 内部沿用）
    CD-->>CW: draft 值
    CW->>U: 配置 Tab 渲染 SECTION_COMPONENTS["asr"]（零重复表单）
    U->>CW: 切「测试」Tab（Tab value → URL tab=test）
    CW->>DL: normalizePanelTab("test","asr",tauriEnv)
    alt Web 环境
        DL-->>CW: "config"（ASR 硬件测试隐藏）
    else Tauri 环境
        DL-->>CW: "test"
        CW->>U: NodeTestPanel → BenchConnectCard + AsrTestPanel
    end

    %% ===== 配置保存（同一草稿） =====
    U->>CD: Section 编辑 setField(path, value)
    U->>CW: 点击 SaveBar「保存配置」
    CW->>CD: save()
    CD->>API: putConfig(diffPatch, revision)
    API->>SV: PUT /api/config (expected_revision)
    alt 409 冲突
        SV-->>API: 409 {revision}
        API-->>CD: ConfigConflictError
        CD-->>CW: conflict=true（保留 draft，不自动重载）
    else 成功
        SV-->>API: {ok,revision,hot,changed_sections}
        API->>SV: GET /api/config（回读打码/normalize）
        SV-->>CD: fresh config
        CD-->>CW: baseline/draft 重置；SaveBar 显示 hot 档位
    end

    %% ===== 过渡节点：编排 + 校验 =====
    U->>WS: 点击过渡节点 link.nlu.llm
    WS->>R: navigate(buildNodeUrl("link.nlu.llm","config"))
    R->>CW: useSearchParams 更新
    CW->>DL: parseNodeDeepLink → {node:"link.nlu.llm", tab:"config"}
    CW->>API: getWorkflow()（useApiQuery）
    API->>SV: GET /api/workflow
    SV-->>API: 投影 {positions,plugins,condition_kinds,config,plan,...}
    API-->>CW: WorkflowProjection
    CW->>U: WorkflowBindingsPanel（按 position_id 过滤可挂目录）
    U->>CD: 编辑 bindings → setField("workflow",{version,bindings})
    U->>CW: 切「校验」Tab
    CW->>API: validateWorkflow(getField("workflow"))
    API->>SV: POST /api/workflow/validate
    alt 合法
        SV-->>API: {valid:true,version,plan}
    else 非法
        SV-->>API: 400 {valid:false,error}
        API-->>CW: 归一为 {valid:false,error}（不抛裸异常）
    end
    CW->>U: 显示「配置校验」结果与 plan
    U->>CW: 保存（同上 SaveBar 链路，服务端 compile 门控兜底）
```

### 4.2 类图 / 模块关系

```mermaid
classDiagram
    direction LR

    class WorkflowStrip {
        +render() ReactElement
        +onNodeClick(id: WorkflowNodeId) void
    }
    class WorkflowNode {
        +def: WorkflowNodeDef
        +active: boolean
        +render() ReactElement
    }
    class ConfigWorkspace {
        +props: ConfigWorkspaceProps
        -panelNode: WorkflowNodeId|null
        -tab: PanelTab
        +selectSection(id: string) void
        +render() ReactElement
    }
    class NodePanelTabs {
        +node: WorkflowNodeId
        +tab: PanelTab
        +render() ReactElement
    }
    class NodeTestPanel {
        +nodeId: MainNodeId
        +session: BenchSession
    }
    class WorkflowBindingsPanel {
        +positionId: TransitionNodeId
        +projection: WorkflowProjection
        +bindings: Binding[]
        +commitToDraft() void
    }
    class WorkflowValidatePanel {
        +config: WorkflowConfig|null
        +result: ValidateResult|null
    }
    class NluToLlmHints {
        +onJump(sectionId: string) void
    }
    class ConfigDraftContext {
        <<interface>>
        +draft: JsonObject
        +getField(path: string) JsonValue
        +setField(path: string, v: JsonValue) void
        +save() Promise
        +discard() void
    }
    class useBenchSession {
        <<hook>>
        +session: BenchSession
        +connect(token: string) void
        +testLlm() void
        +testNlu() void
    }
    class BenchSessionView {
        +render() ReactElement
    }
    class TestbenchPage {
        +render() ReactElement
    }
    class workflowApi {
        <<module>>
        +getWorkflow() Promise~WorkflowProjection~
        +validateWorkflow(cfg) Promise~ValidateResult~
    }
    class workflowDeepLink {
        <<module>>
        +parseNodeDeepLink(p, tauri) NodeDeepLink
        +buildNodeUrl(node, tab) string
    }

    WorkflowStrip "1" *-- "11" WorkflowNode : renders
    WorkflowStrip ..> workflowDeepLink : buildNodeUrl
    WorkflowNode ..> ConfigWorkspace : navigate /config?node=
    ConfigWorkspace "1" *-- "1" NodePanelTabs : hosts
    ConfigWorkspace ..> workflowDeepLink : parseNodeDeepLink
    ConfigWorkspace ..> ConfigDraftContext : uses (reuse)
    NodePanelTabs "1" *-- "1" NodeTestPanel : tab=test
    NodePanelTabs "1" *-- "1" WorkflowBindingsPanel : transition config
    NodePanelTabs "1" *-- "1" WorkflowValidatePanel : transition validate
    WorkflowBindingsPanel "1" *-- "1" NluToLlmHints : link.nlu.llm only
    WorkflowBindingsPanel ..> workflowApi : getWorkflow
    WorkflowBindingsPanel ..> ConfigDraftContext : setField(workflow)
    WorkflowValidatePanel ..> workflowApi : validateWorkflow
    NodeTestPanel "1" *-- "1" useBenchSession : owns one instance
    BenchSessionView "1" *-- "1" useBenchSession : owns one instance
    TestbenchPage --> BenchSessionView : thin shell
```

> 两处 `useBenchSession` 实例在不同路由互斥挂载（`/config` 节点测试 Tab vs `/testbench`），**不会同时存在** → 单一 `/api/ws` 会话约束成立。

---

## 5. Anything UNCLEAR（待明确事项 + 架构决策建议）

| # | 待明确（源自 PRD §6） | 架构决策建议 | 是否需用户拍板 |
| --- | --- | --- | --- |
| D1 | workflow 草稿归属与 advanced 门禁 | **草稿**：`workflow` 是 `[workflow]` 配置段（`save.rs` 已编译门控），编排放进**同一** `ConfigDraftContext.draft.workflow`，走同一 SaveBar/PUT/409/回读——不建第二草稿、第二保存通道。**advanced**：沿用 `dirtyPaths ∩ schema.advanced_fields` 现有机制；`workflow.bindings` 改动产生路径 `workflow.bindings`，若服务端 schema 未标 advanced 则不触发二次确认。不为 workflow 单造门禁（单一口径、最小变更） | 建议采纳；若产品要求在简洁模式禁用 condition/on_error 编辑，需拍板（架构默认不禁用） |
| D2 | `link.vad.asr` / `link.llm.tts` 空位 | P0 按 PRD 2.2 脚注如实占位：显示服务端投影里该位可见的可挂目录 + 「该衔接位暂无可配置绑定」，不臆造配置项；不显示校验 Tab。待后续 wasm 插件开放 hook 位再走 P1-4 适配 | 否（PRD 已定 P0 占位） |
| D3 | 状态 Tab 数据源 | 本阶段**全部不显示**（无节点级运行态端点；测试瞬时结果 ≠ 运行状态，PRD 4.2）。后续有端点再按节点开放 | 否（PRD 已定不做） |
| D4 | 节点测试面板是否自动连接 | 架构默认**内嵌 `BenchConnectCard` 手动连接**：与 TestbenchPage 行为一致、复用同一组件、零新增逻辑、token 策略不变（输入框 → `getAuthToken()`）。自动连接需定义 token 来源与失败提示，属增强 | 若产品要求「点测试 Tab 即自动出结果」需拍板；否则按默认 |
| D5 | `GET /api/workflow` 失败投影（422 `{valid:false,error}`）与非法 workflow 在 UI 的表现 | 显示服务端 `error` 原文 + 「重新加载」按钮，不伪装成空 bindings；编排编辑在 `valid=false` 时仍可改（改完可再校验/保存，服务端编译门兜底） | 否（架构默认） |
| D6 | 测试抽取后 TestbenchPage 的视觉与交互等价 | 保持五 tab + 会话级 `lastBenchTab` + 手动连接 + 超时文案逐字；仅做结构抽取，行为零变化。验收以 W14 既有清单回归 | 否 |

---

## Part B：任务分解

## 6. Required Packages（依赖包）

**结论：无需新增任何依赖。** 全部复用现有 `package.json`：

| 现有依赖 | 用途 | 版本 |
| --- | --- | --- |
| `react` / `react-dom` / `react-router-dom` | 组件 + HashRouter `useSearchParams`/`useNavigate` | 19.3.1 / 7.18.5 |
| `@/components/ui/tabs`（radix-ui） | 节点面板 Tab 行 | ^1.8.1 |
| `lucide-react` | 工作流条节点图标 | ^1.70.0 |
| `ahooks` (`useRequest`) | `useApiQuery` 承载 `getWorkflow` 拉取 | ^3.11.0 |
| `ky` | `apiGet`/`apiPost` 底层（`requestApi`） | ^2.2.0 |
| `@tauri-apps/api` | `isTauri()` 平台判定（既有 `platform.ts`） | ^2.12.4 |
| `clsx`/`tailwind-merge`/`cn` | `cn()` 样式合并 | 既有 |

> 若确需引入前端单测框架（本波**不引入**），再单独评估 vitest；不改变本结论。

---

## 7. Task List（按依赖顺序，≤5 个任务）

### T01 — 数据契约与深链地基（P0）

- **源文件**：`lib/workflowApi.ts`（新增）、`lib/workflowNodeModel.ts`（新增）、`lib/workflowDeepLink.ts`（新增）
- **依赖**：无
- **优先级**：P0
- **要点**：
  - `workflowApi` 类型逐字段对齐 `designer.rs`/`workflow.rs`（见 §3.1）；`getWorkflow`/`validateWorkflow` 错误归一；无 `{code,data,message}` 包装。
  - `WORKFLOW_NODES` 11 项镜像 `POSITIONS`，注释标注后端源码行号；联合类型约束非法 id。
  - 深链解析为纯函数，`parseNodeDeepLink`/`normalizePanelTab` 覆盖 PRD 3.4 全部降级分支。
- **验收点**：TS 类型 `pnpm typecheck` 通过；纯函数对「非法 node / Web 的 asr test / 过渡位 test / 主节点 validate / 空位 validate」五类输入返回预期降级；`validateWorkflow` 对 400 返回 `{valid:false,error}` 而非抛裸异常。

### T02 — 测试能力抽离（P0，可与 T03 并行）

- **源文件**：`components/testbench/useBenchSession.ts`、`BenchParts.tsx`、`BenchConnectCard.tsx`、`LlmTestPanel.tsx`、`NluTestPanel.tsx`、`AsrTestPanel.tsx`、`TtsTestPanel.tsx`、`BenchSessionView.tsx`（均新增）、`pages/TestbenchPage.tsx`（改薄壳）
- **依赖**：T01（弱依赖；Panel 不读 workflow 类型，但统一基线）
- **优先级**：P0
- **要点**：
  - 从 `TestbenchPage` **逐字迁移**状态、timer、handler 到 hook；WS/桥逻辑只有 hook 一处；五 Panel 纯展示。
  - `useBenchSession` 卸载清理 socket/bridge/timer；LLM/NLU Panel 不带平台门禁，ASR/TTS Panel 内 `isTauri()` 门禁。
  - `TestbenchPage` 变薄壳；`nav.ts`/`router.tsx` 零改动。
- **验收点**：TSX 组件均 < 600 行；`git diff` 证明 `testbenchApi.ts`/`nav.ts`/`router.tsx` 未改；Web 下 TestbenchPage 仍不挂载；Tauri 下五 tab 行为与 W14 回归一致（连接/超时文案/双 WS 禁忌）。

### T03 — 全局工作流条 + AppShell 集成（P0，可与 T02 并行）

- **源文件**：`components/workflow/WorkflowNode.tsx`、`components/workflow/WorkflowStrip.tsx`（新增）、`components/AppShell.tsx`（改）
- **依赖**：T01
- **优先级**：P0
- **要点**：
  - `WorkflowStrip` 挂 `AppShell` 的 `<header>` 后、`<main>` 前，`shrink-0 overflow-x-auto`，暗色主题正确。
  - 11 节点按 `WORKFLOW_NODES` 渲染；4 过渡位呈连接点样式但**可点击**、有 hover、`role="button"`、`tabIndex`/键盘可达。
  - 点击 → `buildNodeUrl` → `navigate`；已在 `/config` 时仅更新参数（react-router 同路由不整页刷新）。
- **验收点**：所有路由顶部可见工作流条；11 节点齐全且 id 与 `POSITIONS` 一致；过渡位可点击并产生 `node=<position_id>`；侧栏 10 项与主题切换未被破坏。

### T04 — 节点面板与深链集成（P0）

- **源文件**：`components/workflow/NodePanelTabs.tsx`、`components/workflow/NodeTestPanel.tsx`（新增）、`components/config/ConfigWorkspace.tsx`（改）、`pages/ConfigPage.tsx`（改 1 行）
- **依赖**：T01、T02、T03
- **优先级**：P0
- **要点**：
  - `ConfigWorkspace` 用 `useSearchParams` + `parseNodeDeepLink`：主节点覆盖 active 并写会话记忆，过渡位渲染编排面板（不写 section 记忆）；`enableNodeTabs` 仅 ConfigPage 开启。
  - Tab 行（`Tabs`）value 由 URL 派生，`onValueChange` 写回；配置 Tab 仍渲染 `SECTION_COMPONENTS[active]` + SaveBar；测试 Tab 渲染 `NodeTestPanel`。
  - `selectSection` 与深链双向一致：左菜单切段时清 `node`/`tab` 参数，避免 URL 覆盖 active。
- **验收点**：`node=llm&tab=config` 直达 LLM 配置；无 node 保持原记忆行为；非法参数不空白；Web 无 ASR/TTS 测试入口、NLU/LLM 有；配置 Tab 保存/409/回读行为与改造前逐字一致；`SettingsPage` 行为不变。

### T05 — 过渡节点编排与校验面板（P0，重点）

- **源文件**：`components/workflow/WorkflowBindingsPanel.tsx`、`BindingRow.tsx`、`ConditionEditor.tsx`、`WorkflowValidatePanel.tsx`、`NluToLlmHints.tsx`（均新增）
- **依赖**：T01、T04
- **优先级**：P0
- **要点**：
  - `WorkflowBindingsPanel` 按 `position_id` 用投影 `plugins[].allowed_positions/owner_position/observer` 过滤可挂目录；新增/启停/order/on_error/删除；condition 与 on_error 选项严格取投影，不硬编码。
  - 写回 `setField("workflow", {version, bindings})`（bindings 是数组，禁止下标路径）；入同一草稿/SaveBar，服务端编译门兜底。
  - `ConditionEditor` 按 `condition_kinds[].fields` 动态渲染；`device_kind.options` 与 `confidence` 0..1、min≤max 校验对齐 `designer.rs:268-288`。
  - `WorkflowValidatePanel` 调 `validateWorkflow`，文案标明「配置校验」；`NluToLlmHints` 提供 soul/memory/MCP 关联入口（`onJump`）+ 分流说明，不重复实现编辑器。
  - 空位 `link.vad.asr`/`link.llm.tts` 如实占位、无校验 Tab。
- **验收点**：可挂目录/condition/on_error 全来自投影（无第二套枚举）；安全门插件仅 `stop`、观察者仅 `continue`；编排改动计入同一草稿并随 `PUT /api/config` 保存（409/回读）；`link.nlu.llm` 展示绑定编排 + 校验 + 关联入口 + 分流说明；空位不臆造；未改 server。

---

## 8. Shared Knowledge（跨文件约定）

1. **POSITIONS 单一来源**：节点 id 词汇表 = `server/src/workflow/designer.rs:9-21` 的 `POSITIONS`。前端 `WORKFLOW_NODES` 是其镜像（注释标注行号）；`start`/`end` 无 attachment 位，不设过渡节点。**动态枚举**（condition kinds、on_error options、可挂插件目录、observer 标记）**只从 `GET /api/workflow` 投影读**，禁止在任何组件里写死第二套。
2. **Condition wire 是 serde tagged enum**：`kind` 判别；`always` 无额外字段；`text_contains` 带 `text`/`case_sensitive`；`device_kind` 带 `value`（仅 `xiaozhi_esp`/`echomuse`）；`confidence` 带 `min`/`max`（0..1 且 min≤max）。写回形状必须与 `designer.rs:48-65` 一致。
3. **on_error 约束**：安全门插件（`nlu.model`/`command.gate`/`nlu.rules`/`skill.gate`）仅 `stop`；wasm 观察者仅 `continue`；其余 `continue|stop`。以投影 `plugins[].on_error_options` 为准。
4. **workflow 草稿归属**：`draft.workflow`（`{version, bindings}`），与其余配置段同处 `ConfigDraftContext`。**bindings 是数组**：用 `setField("workflow", wholeObject)` 整段写，或 `setField("workflow.bindings", array)` 叶子数组写；**禁止下标路径**（`writePath` 不处理数组中间段，会把数组替换成 `{}`——`NluIntentsEditor.tsx` 已有同类教训）。服务端无删键语义，清空用 `null`。
5. **保存与校验分离**：`PUT /api/config` 带 `revision` 做乐观并发（409 保留 draft、成功回读）；`POST /api/workflow/validate` 是**干跑**，不保存、不激活 plan。服务端 `save.rs` 另有编译门，前端校验只是提前反馈，不能替代服务端门控。
6. **裸 JSON 响应**：本项目 `/api` 端点无 `{code,data,message}` 包装；错误体字段是 `error`/`message`（422/400 workflow 为 `{valid:false,error}`，PUT 400 workflow 为 `{ok:false,message}`）。归一函数须覆盖「解析失败（SyntaxError/HTML 200）」与「形状不符」两条路径（对齐 `AGENTS.md` api 封装检查单）。
7. **平台口径**：统一 `isTauri()`（`platform.ts`），不用 UA。Web 隐藏 ASR/TTS 测试入口；NLU/LLM 两平台可用；`testbench` 路由 `tauriOnly` 不变。硬件能力「接口可用 ≠ 真机通过」文案保留。
8. **双 WS 红线上限**：任何时刻页面只能有一条 `/api/ws`。`useBenchSession` 每个挂载实例一条连接；`/config` 节点测试 Tab 与 `/testbench` 路由互斥，故安全。禁止在 Panel 内各自 new `TestbenchSocket`。
9. **深链优先级**：URL `node` > `LAST_SECTION_BY_VIEW`；非法 `node`/`tab` 按 §3.3 降级到 `config`/会话记忆，不渲染空白；主节点写会话记忆，过渡位不写；token 仍在 hash 之前（`?token=...#/config?node=...`），深链参数在 hash 内，互不影响。
10. **视觉与文档**：所有 TSX 组件建议 < 600 行；长文只在根 `docs/`；本设计三个产物均放 `docs/plans/`；不执行 `git add/commit`。

---

## 9. Task Dependency Graph

```mermaid
graph TD
    T01["T01 数据契约与深链地基<br/>workflowApi / workflowNodeModel / workflowDeepLink"]
    T02["T02 测试能力抽离<br/>useBenchSession + 5 Panels + TestbenchPage 薄壳"]
    T03["T03 全局工作流条<br/>WorkflowStrip / WorkflowNode / AppShell"]
    T04["T04 节点面板与深链集成<br/>NodePanelTabs / NodeTestPanel / ConfigWorkspace / ConfigPage"]
    T05["T05 过渡节点编排与校验<br/>BindingsPanel / BindingRow / ConditionEditor / ValidatePanel / Hints"]

    T01 --> T02
    T01 --> T03
    T01 --> T04
    T02 --> T04
    T03 --> T04
    T01 --> T05
    T04 --> T05

    classDef base fill:#e8eaf6,stroke:#3949ab,color:#1a237e;
    classDef par fill:#e8f5e9,stroke:#2e7d32,color:#1b5e20;
    classDef seq fill:#fff3e0,stroke:#ef6c00,color:#e65100;
    class T01 base;
    class T02,T03 par;
    class T04,T05 seq;
```

**并行性结论**：
- T01 必须最先完成（类型/词汇表/深链是所有任务的地基）。
- T02（测试抽离）与 T03（工作流条）在 T01 后**可并行**——文件集完全不重叠。
- T04 必须**串行**在 T02 + T03 之后（依赖 Panel 与导航）。
- T05 串行在 T04 之后（挂到节点面板 Tab）。
- 关键路径：`T01 → T03 → T04 → T05`（T02 在 T04 前并入即可）。
