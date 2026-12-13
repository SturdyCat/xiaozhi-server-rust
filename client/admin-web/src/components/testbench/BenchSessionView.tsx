/**
 * 测试会话视图：连接卡片 + 五 tab + 纯展示 Panel 的组装层。
 *
 * hook 由调用方持有并作为 `session` 传入（TestbenchPage / 节点测试面板共用），
 * 保证同一时刻只有一处 `useBenchSession` 实例 → 只有一条 `/api/ws`。
 *
 * `enabledTabs` 供 T04 节点面板按需筛选（如 llm/nlu 或 asr/tts）；
 * `initialTab` 在会话缓存中的 tab 不在可用集合时作为首选回退。
 */

import type { ReactElement } from "react";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isTauri } from "@/lib/platform";
import { BenchConnectCard } from "./BenchConnectCard";
import { BenchHint } from "./BenchParts";
import { LlmTestPanel } from "./LlmTestPanel";
import { NluTestPanel } from "./NluTestPanel";
import { AsrTestPanel } from "./AsrTestPanel";
import { TtsTestPanel } from "./TtsTestPanel";
import { BENCH_TABS, type BenchSession, type BenchTabId } from "./useBenchSession";

/** 视图 props：session 必传；其余为节点面板复用场景的可选项。 */
export interface BenchSessionViewProps {
  session: BenchSession;
  /** 限定可用 tab；未提供时保持原五 tab 顺序与全量语义。 */
  enabledTabs?: readonly BenchTabId[];
  /** 会话缓存 tab 不在可用集合时的首选 tab。 */
  initialTab?: BenchTabId;
  /** TestbenchPage 传 true（页面级标题）；节点测试面板可隐藏标题。 */
  showHeader?: boolean;
}

/** 按平台与 enabledTabs 计算可见 tab（Web 下 ASR/TTS 不出现入口）。 */
function visibleTabs(enabledTabs: readonly BenchTabId[] | undefined): typeof BENCH_TABS {
  const selected = enabledTabs === undefined || enabledTabs.length === 0 ? undefined : enabledTabs;
  return BENCH_TABS.filter(
    (item) =>
      (selected === undefined || selected.includes(item.id)) &&
      (isTauri() || (item.id !== "asr" && item.id !== "tts")),
  );
}

/** 组装测试台视图；输入与动作全部来自 session，本组件不自建连接。 */
export function BenchSessionView({
  session,
  enabledTabs,
  initialTab,
  showHeader = true,
}: BenchSessionViewProps): ReactElement {
  const tabs = visibleTabs(enabledTabs);
  const hasCached = tabs.some((item) => item.id === session.tab);
  const hasInitial = initialTab !== undefined && tabs.some((item) => item.id === initialTab);
  const activeTab: BenchTabId = hasCached
    ? session.tab
    : hasInitial
      ? (initialTab as BenchTabId)
      : (tabs[0]?.id ?? "connect");

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      {/* 页头（对齐旧端 BenchHeader：标题 + statusMsg 状态行，空时给固定说明） */}
      {showHeader ? (
        <>
          <div className="space-y-1">
            <h2 className="text-2xl font-semibold tracking-tight">测试台</h2>
            <p className="text-sm text-muted-foreground">
              {session.statusMsg === ""
                ? "连接服务端后测试录音识别 / TTS 合成 / LLM 对话 / NLU 意图。"
                : session.statusMsg}
            </p>
          </div>
          <Separator />
        </>
      ) : session.statusMsg !== "" ? (
        <BenchHint text={session.statusMsg} />
      ) : null}
      {tabs.length > 0 ? (
        <Tabs value={activeTab} onValueChange={session.selectTab}>
          <TabsList className="w-full justify-start overflow-x-auto">
            {tabs.map((item) => (
              <TabsTrigger key={item.id} value={item.id}>
                {item.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      ) : null}

      {tabs.length === 0 ? <BenchHint text="当前平台不支持该节点测试" /> : null}
      {tabs.length > 0 && activeTab === "connect" ? <BenchConnectCard session={session} /> : null}
      {tabs.length > 0 && activeTab === "asr" ? <AsrTestPanel session={session} /> : null}
      {tabs.length > 0 && activeTab === "tts" ? <TtsTestPanel session={session} /> : null}
      {tabs.length > 0 && activeTab === "llm" ? <LlmTestPanel session={session} /> : null}
      {tabs.length > 0 && activeTab === "nlu" ? <NluTestPanel session={session} /> : null}
    </div>
  );
}
