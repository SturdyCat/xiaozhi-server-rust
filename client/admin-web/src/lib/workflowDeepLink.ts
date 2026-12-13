/**
 * 工作流深链解析与构造（纯函数、无副作用）。
 *
 * 规则以 PRD 3.4 为准，集中在本文件，供 `ConfigWorkspace` 与 `WorkflowStrip` 共用：
 * - `node` 非法/未知（含把 position_id `start`/`end` 当作 node）→ null，回退会话记忆；
 * - `tab` 缺省/非法 → "config"；
 * - `tab=test` 且节点不支持或平台不支持（Web 的 ASR/TTS）→ "config"；
 * - 过渡位 `tab=test` → "config"；主节点 `tab=validate` → "config"；
 * - 空绑定位 `link.vad.asr` / `link.llm.tts` 不接受 validate（架构 §3.2 表）；
 * - Web 的 NLU/LLM `tab=test` 保留（纯文本 WS 两平台可用）。
 *
 * HashRouter 下 URL 形如 `/#/config?node=llm&tab=config`；`buildNodeUrl` 只返回
 * path+search，hash 由 router 负责。`?token=` 始终在 hash 之前，互不影响。
 */

import {
  findWorkflowNode,
  isTransitionNode,
  nodeSupportsTest,
  nodeSupportsValidate,
} from "./workflowNodeModel";
import type { PanelTab, WorkflowNodeId } from "./workflowNodeModel";

// 消费方既能从 nodeModel 也能从 deepLink 导入 PanelTab（架构 §3.3 的对外入口）。
export type { PanelTab } from "./workflowNodeModel";

/** 深链解析结果：node = null 表示无有效深链，调用方回退会话记忆。 */
export interface NodeDeepLink {
  readonly node: WorkflowNodeId | null;
  readonly tab: PanelTab;
}

/**
 * 按节点能力 + 平台门禁归一化 tab。`node` 为 null（无深链）时一律 "config"。
 * 参数顺序对齐架构 §4.1 时序图：`normalizePanelTab("test", "asr", tauriEnv)`。
 */
export function normalizePanelTab(
  tabParam: string | null,
  node: WorkflowNodeId | null,
  tauriEnv: boolean,
): PanelTab {
  if (node === null) {
    return "config";
  }
  if (tabParam === "test") {
    return nodeSupportsTest(node, tauriEnv) ? "test" : "config";
  }
  if (tabParam === "validate") {
    return isTransitionNode(node) && nodeSupportsValidate(node) ? "validate" : "config";
  }
  return "config";
}

/**
 * 解析 URL 参数。首选签名（T01 契约）为三个标量参数；兼容架构 §3.3 的
 * `(params: URLSearchParams, tauriEnv)` 调用形态，两种写法的降级规则完全一致。
 */
export function parseNodeDeepLink(
  nodeParam: string | null,
  tabParam: string | null,
  tauriEnv: boolean,
): NodeDeepLink;
export function parseNodeDeepLink(params: URLSearchParams, tauriEnv: boolean): NodeDeepLink;
export function parseNodeDeepLink(
  nodeOrParams: string | null | URLSearchParams,
  tabOrTauri: string | null | boolean,
  tauriEnv?: boolean,
): NodeDeepLink {
  if (nodeOrParams instanceof URLSearchParams) {
    const env = typeof tabOrTauri === "boolean" ? tabOrTauri : false;
    return parseNodeDeepLink(nodeOrParams.get("node"), nodeOrParams.get("tab"), env);
  }

  // 未知 id / core 锚点（start/end）/ 非 attachment 位一律不识别为节点。
  const node = findWorkflowNode(nodeOrParams ?? "")?.id ?? null;
  const tabParam = typeof tabOrTauri === "string" ? tabOrTauri : null;
  return { node, tab: normalizePanelTab(tabParam, node, tauriEnv ?? false) };
}

/** 构造 `/config?node=<id>&tab=<tab>`；调用方在 HashRouter 下 navigate 此相对路由。 */
export function buildNodeUrl(node: WorkflowNodeId, tab: PanelTab = "config"): string {
  return `/config?node=${encodeURIComponent(node)}&tab=${tab}`;
}

/** 切换 Tab 时保留现有 node 参数、只替换 tab（用于 replace 语义，避免 history 噪声）。 */
export function withTab(params: URLSearchParams, tab: PanelTab): URLSearchParams {
  const next = new URLSearchParams(params);
  next.set("tab", tab);
  return next;
}
