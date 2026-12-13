/**
 * 硬件测试台（仅 Tauri 环境挂载，nav `tauriOnly: true`）：五 tab 工作区。
 *
 * T02 测试能力抽离后，本页为薄壳：唯一 WS/桥逻辑持有者是 `useBenchSession`，
 * 页面只负责持有 session 并渲染 `BenchSessionView`。路由与 tauriOnly 语义不变
 * （见 `lib/nav.ts` / `router.tsx`），连接/超时文案与五 tab 顺序逐字保留。
 *
 * ASR/TTS 为硬件测试（本地音频桥 + 下行 Opus 中转），仅 Tauri 渲染；
 * LLM/NLU 为纯文本 WS 测试，两平台可用（节点面板复用同一组 Panel）。
 * 绝对禁止第二条 `/api/ws`（test_buf 是会话级缓冲，双 WS = 缓冲分裂）。
 */

import type { ReactElement } from "react";
import { BenchSessionView } from "@/components/testbench/BenchSessionView";
import { useBenchSession } from "@/components/testbench/useBenchSession";

/** 测试台页面：持有唯一测试会话并渲染视图。 */
export function TestbenchPage(): ReactElement {
  const session = useBenchSession();
  return <BenchSessionView session={session} />;
}
