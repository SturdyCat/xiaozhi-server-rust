/**
 * 节点测试面板（主节点 test Tab 专用，T04）。
 *
 * 本组件是 `useBenchSession` 在 /config 侧的**唯一**挂载点：与 TestbenchPage
 * 路由互斥挂载，保证同一时刻只有一条 `/api/ws`（test_buf 是会话级缓冲，双 WS
 * 会造成缓冲分裂）。组件不自行 new TestbenchSocket，只把 session 交给
 * BenchSessionView 渲染。
 *
 * enabledTabs 按节点能力筛选：
 * - nlu / llm → ["llm", "nlu"]，纯文本 WS，Web + Tauri 两平台均可；
 * - asr / tts → ["asr", "tts"]，硬件桥仅 Tauri；Web 下该 Tab 本不会出现
 *   （nodeSupportsTest 已门禁），BenchSessionView 内部还有 isTauri() 二次兜底。
 *
 * 只有主节点的 test Tab 会渲染本组件；过渡节点没有能力测试。
 */

import type { ReactElement } from "react";
import { BenchSessionView } from "@/components/testbench/BenchSessionView";
import { useBenchSession } from "@/components/testbench/useBenchSession";
import type { BenchTabId } from "@/components/testbench/useBenchSession";
import type { WorkflowNodeId } from "@/lib/workflowNodeModel";

export interface NodeTestPanelProps {
  /** 当前主节点 id（只有具备测试能力的主节点才会走到这里）。 */
  readonly node: WorkflowNodeId;
}

/** 节点测试面板：持有唯一会话实例，按节点限制 BenchSessionView 的 tab 集合。 */
export function NodeTestPanel({ node }: NodeTestPanelProps): ReactElement {
  const session = useBenchSession();

  const textTest = node === "nlu" || node === "llm";
  const enabledTabs: readonly BenchTabId[] = textTest ? ["llm", "nlu"] : ["asr", "tts"];
  // 会话缓存 tab 不在可用集合时的首选：让 nlu 节点默认落在 NLU、llm 落在 LLM。
  const initialTab: BenchTabId =
    node === "nlu" ? "nlu" : node === "llm" ? "llm" : node === "asr" ? "asr" : "tts";

  return (
    <BenchSessionView
      session={session}
      enabledTabs={enabledTabs}
      initialTab={initialTab}
      showHeader={false}
    />
  );
}
