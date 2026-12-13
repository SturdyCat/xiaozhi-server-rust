/**
 * 工作流节点词汇表（单一数据源）。
 *
 * 位置枚举严格镜像 `server/src/workflow/designer.rs:9-21` 的 `POSITIONS`，11 项顺序 =
 * 工作流条从左到右；仅前置/后置的**节点 id** 与 **position_id** 不同：
 * `wakeup → start`（designer.rs:10）、`command → end`（designer.rs:20）。
 * 其余 9 项节点 id 与 position_id 同名（designer.rs:11-19）。
 *
 * 与 `lib/nav.ts` 的 `NAV_DESCRIPTORS` 同构：静态词汇表只此一份。
 * 动态枚举（condition kinds / on_error options / 可挂插件目录 / observer 标记）
 * 一律取 `GET /api/workflow` 投影，禁止在前端维护第二套。
 */

/** 节点面板 Tab 词汇表；重导出自 `workflowDeepLink` 保持对外单一入口。 */
export type PanelTab = "config" | "test" | "validate";

/** 主节点 / 前后置节点 id（对应 configSections.ts 中已存在的 section id）。 */
export type MainNodeId = "wakeup" | "vad" | "asr" | "nlu" | "llm" | "tts" | "command";

/**
 * 过渡节点 id = `designer.rs:12/14/16/18` 的 4 个 attachment 位。
 * `start` / `end` 没有 attachment 位，故不设前置/后置过渡节点。
 */
export type TransitionNodeId = "link.vad.asr" | "link.asr.nlu" | "link.nlu.llm" | "link.llm.tts";

/** 全部可下钻节点 id；非法 id 在类型层面不可表示。 */
export type WorkflowNodeId = MainNodeId | TransitionNodeId;

/** `designer.rs:10/20` 的 core 锚点 + 5 个 core 中间位（designer.rs:11/13/15/17/19）。 */
export type CorePositionId = "start" | "vad" | "asr" | "nlu" | "llm" | "tts" | "end";

/** 后端 `POSITIONS` 中 kind = "attachment" 的 4 位。 */
export type AttachmentPositionId = TransitionNodeId;

/** 后端 `POSITIONS` 的完整 position_id 词汇表（designer.rs:9-21）。 */
export type PositionId = CorePositionId | AttachmentPositionId;

/** 节点类型：主节点映射既有 section；过渡节点映射 workflow bindings 编排面板。 */
export type WorkflowNodeType = "main" | "transition";

/** 单个节点的静态元数据。 */
export interface WorkflowNodeDef {
  /** URL `node` 参数值，也是 `sectionId` / `positionId` 的唯一入口。 */
  readonly id: WorkflowNodeId;
  /** 工作流条上的中文显示名。 */
  readonly label: string;
  readonly type: WorkflowNodeType;
  /** 与后端 `POSITIONS` 一一对应的 position_id。 */
  readonly positionId: PositionId;
  /** 主节点 = 既有 section id；过渡节点无 section（null）。 */
  readonly sectionId: MainNodeId | null;
  /** PRD 2.2：11 个节点全部可点击，过渡位也不例外。 */
  readonly clickable: true;
  /** 节点自身具备的 Tab 能力（平台门禁见 `nodeSupportsTest`）。 */
  readonly tabs: readonly PanelTab[];
}

/** 主节点定义：sectionId 必填且等于 id。 */
export interface MainNodeDef extends WorkflowNodeDef {
  readonly id: MainNodeId;
  readonly type: "main";
  readonly sectionId: MainNodeId;
}

/** 过渡节点定义：无 sectionId，positionId 即 id。 */
export interface TransitionNodeDef extends WorkflowNodeDef {
  readonly id: TransitionNodeId;
  readonly type: "transition";
  readonly positionId: AttachmentPositionId;
  readonly sectionId: null;
}

// 各节点单独声明，便于无类型断言地组合出「全量表」与「类型子集」。
const WAKEUP_NODE: MainNodeDef = {
  id: "wakeup",
  label: "唤醒与问候",
  type: "main",
  positionId: "start", // designer.rs:10
  sectionId: "wakeup",
  clickable: true,
  tabs: ["config"],
};

const VAD_NODE: MainNodeDef = {
  id: "vad",
  label: "VAD · 语音分段",
  type: "main",
  positionId: "vad", // designer.rs:11
  sectionId: "vad",
  clickable: true,
  tabs: ["config"],
};

const LINK_VAD_ASR_NODE: TransitionNodeDef = {
  id: "link.vad.asr",
  label: "VAD→ASR",
  type: "transition",
  positionId: "link.vad.asr", // designer.rs:12
  sectionId: null,
  clickable: true,
  tabs: ["config"], // 默认无可挂静态插件，不提供校验 Tab（PRD 2.2 脚注）
};

const ASR_NODE: MainNodeDef = {
  id: "asr",
  label: "ASR · 语音识别",
  type: "main",
  positionId: "asr", // designer.rs:13
  sectionId: "asr",
  clickable: true,
  tabs: ["config", "test"], // test 仅 Tauri（本地音频桥）
};

const LINK_ASR_NLU_NODE: TransitionNodeDef = {
  id: "link.asr.nlu",
  label: "ASR→NLU",
  type: "transition",
  positionId: "link.asr.nlu", // designer.rs:14
  sectionId: null,
  clickable: true,
  tabs: ["config", "validate"],
};

const NLU_NODE: MainNodeDef = {
  id: "nlu",
  label: "NLU · 意图与技能",
  type: "main",
  positionId: "nlu", // designer.rs:15
  sectionId: "nlu",
  clickable: true,
  tabs: ["config", "test"], // 纯文本测试：Web + Tauri
};

const LINK_NLU_LLM_NODE: TransitionNodeDef = {
  id: "link.nlu.llm",
  label: "NLU→LLM",
  type: "transition",
  positionId: "link.nlu.llm", // designer.rs:16
  sectionId: null,
  clickable: true,
  tabs: ["config", "validate"], // 重点位：soul.profile / memory.recall / wasm 观察者
};

const LLM_NODE: MainNodeDef = {
  id: "llm",
  label: "LLM · 对话生成",
  type: "main",
  positionId: "llm", // designer.rs:17
  sectionId: "llm",
  clickable: true,
  tabs: ["config", "test"], // 纯文本测试：Web + Tauri
};

const LINK_LLM_TTS_NODE: TransitionNodeDef = {
  id: "link.llm.tts",
  label: "LLM→TTS",
  type: "transition",
  positionId: "link.llm.tts", // designer.rs:18
  sectionId: null,
  clickable: true,
  tabs: ["config"], // 默认无可挂静态插件，不提供校验 Tab
};

const TTS_NODE: MainNodeDef = {
  id: "tts",
  label: "TTS · 语音合成",
  type: "main",
  positionId: "tts", // designer.rs:19
  sectionId: "tts",
  clickable: true,
  tabs: ["config", "test"], // test 仅 Tauri（本地音频桥）
};

const COMMAND_NODE: MainNodeDef = {
  id: "command",
  label: "结束与指令",
  type: "main",
  positionId: "end", // designer.rs:20
  sectionId: "command",
  clickable: true,
  tabs: ["config"],
};

/**
 * 11 节点全量表，顺序严格等于后端 `POSITIONS`（designer.rs:9-21）：
 * start → vad → link.vad.asr → asr → link.asr.nlu → nlu → link.nlu.llm →
 * llm → link.llm.tts → tts → end。
 */
export const WORKFLOW_NODES: readonly WorkflowNodeDef[] = [
  WAKEUP_NODE,
  VAD_NODE,
  LINK_VAD_ASR_NODE,
  ASR_NODE,
  LINK_ASR_NLU_NODE,
  NLU_NODE,
  LINK_NLU_LLM_NODE,
  LLM_NODE,
  LINK_LLM_TTS_NODE,
  TTS_NODE,
  COMMAND_NODE,
];

/** 按类型取子集：7 个主/前后置节点（designer.rs 的 7 个 core 位）。 */
export const MAIN_NODES: readonly MainNodeDef[] = [
  WAKEUP_NODE,
  VAD_NODE,
  ASR_NODE,
  NLU_NODE,
  LLM_NODE,
  TTS_NODE,
  COMMAND_NODE,
];

/** 按类型取子集：4 个过渡节点（designer.rs 的 4 个 attachment 位）。 */
export const TRANSITION_NODES: readonly TransitionNodeDef[] = [
  LINK_VAD_ASR_NODE,
  LINK_ASR_NLU_NODE,
  LINK_NLU_LLM_NODE,
  LINK_LLM_TTS_NODE,
];

/** 判断任意字符串是否为合法节点 id（深链解析的入口守门）。 */
export function isWorkflowNodeId(id: string): id is WorkflowNodeId {
  return WORKFLOW_NODES.some((node) => node.id === id);
}

/** 判断节点是否为过渡位。 */
export function isTransitionNode(id: WorkflowNodeId): id is TransitionNodeId {
  return id.startsWith("link.");
}

/** 判断节点是否为主/前后置节点。 */
export function isMainNode(id: WorkflowNodeId): id is MainNodeId {
  return !isTransitionNode(id);
}

/** 按 id 查节点元数据；未知 id 返回 undefined（不返回空白面板）。 */
export function findWorkflowNode(id: string): WorkflowNodeDef | undefined {
  return WORKFLOW_NODES.find((node) => node.id === id);
}

/** 主节点 → 既有 section id；当前映射即 id 本身（wakeup…command）。 */
export function mainNodeToSection(id: MainNodeId): MainNodeId {
  return id;
}

/** 过渡节点 → 后端 position_id；与 id 同名。 */
export function transitionNodeToPosition(id: TransitionNodeId): AttachmentPositionId {
  return id;
}

/** 该节点是否可展示测试 Tab；ASR/TTS 依赖本地音频桥，仅 Tauri 可用。 */
export function nodeSupportsTest(id: WorkflowNodeId, tauriEnv: boolean): boolean {
  switch (id) {
    case "asr":
    case "tts":
      return tauriEnv;
    case "nlu":
    case "llm":
      return true;
    default:
      return false;
  }
}

/** 该节点是否可展示校验 Tab；仅两个有绑定的过渡位支持（空位不显示）。 */
export function nodeSupportsValidate(id: WorkflowNodeId): boolean {
  return id === "link.asr.nlu" || id === "link.nlu.llm";
}
