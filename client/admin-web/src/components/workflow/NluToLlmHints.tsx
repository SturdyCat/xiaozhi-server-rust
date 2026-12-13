/**
 * NLU→LLM（link.nlu.llm）专属只读说明区（T05 重点四要素之一）。
 *
 * 只提供「关联配置入口 + 运行时分流说明」，不重复实现 SoulSection /
 * MemorySection / NluIntentsEditor：点击按钮通过 onJump 跳到既有 section，
 * 表单仍由 ConfigWorkspace 的 SECTION_COMPONENTS 渲染、共用同一草稿。
 *
 * 源码依据：PRD §2.0（UtteranceDecision::Respond / NluStop，
 * session/mod.rs:33-38,522-539）、§2.2 过渡节点表。
 */

import type { ReactElement } from "react";
import { SectionCard } from "@/components/config/SectionCard";
import { Button } from "@/components/ui/button";

export interface NluToLlmHintsProps {
  /** 跳到既有配置段（由 ConfigWorkspace 的 jumpTo / selectSection 提供）。 */
  readonly onJump: (sectionId: string) => void;
}

/** 关联入口清单：sectionId 均为 configSections.ts 已存在的段，不新增 section。 */
const RELATED_SECTIONS: ReadonlyArray<{
  id: string;
  title: string;
  hint: string;
}> = [
  {
    id: "soul",
    title: "人格档案（soul）",
    hint: "soul.profile 绑定注入的人格上下文在此配置",
  },
  {
    id: "memory",
    title: "记忆（memory）",
    hint: "memory.recall 召回策略与写回配置在此调整",
  },
  {
    id: "mcp",
    title: "MCP 工具（mcp）",
    hint: "技能 action.kind=mcp 所需的工具服务在此登记",
  },
  {
    id: "nlu",
    title: "意图与技能（nlu）",
    hint: "nlu.intents[].action 决定命中技能后的跳转动作",
  },
];

export function NluToLlmHints({ onJump }: NluToLlmHintsProps): ReactElement {
  return (
    <div className="space-y-4">
      <SectionCard
        title="NLU→LLM 关联配置入口"
        description="本位的 soul.profile / memory.recall 绑定与这些既有配置段直接相关；点击就地切换，不新建表单、不另建草稿"
      >
        <div className="grid gap-2 sm:grid-cols-2">
          {RELATED_SECTIONS.map((section) => (
            <button
              key={section.id}
              type="button"
              onClick={() => onJump(section.id)}
              className="rounded-md border px-3 py-2 text-left text-sm transition-colors hover:bg-accent hover:text-accent-foreground"
            >
              <span className="block font-medium">{section.title}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{section.hint}</span>
              <span className="mt-1 block font-mono text-[11px] text-muted-foreground">
                section: {section.id}
              </span>
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          若当前视图白名单不含目标段，入口不会生效；本面板出现在 /config 的配置视图，
          上述四段均在白名单内。
        </p>
      </SectionCard>

      <SectionCard
        title="命中意图后的分流说明（只读）"
        description="运行时由 UtteranceDecision 决定，配置入口在上方的「意图与技能（nlu）」段"
      >
        <div className="space-y-3 text-sm">
          <div className="rounded-md border bg-muted/20 p-3">
            <p className="font-medium">UtteranceDecision::Respond — 继续进入 LLM</p>
            <p className="mt-1 text-muted-foreground">
              未命中技能，或技能只补充上下文而未消费本轮输入时，本位的绑定（人格注入、
              记忆召回、wasm 观察者旁路）完成上下文增强后，文本进入 LLM 生成回复。
            </p>
          </div>
          <div className="rounded-md border bg-muted/20 p-3">
            <p className="font-medium">UtteranceDecision::NluStop — 跳过 LLM</p>
            <p className="mt-1 text-muted-foreground">
              命中技能且其 action（reply / plan / end_session / mcp）已消费本轮时，
              会话在此停止，不再进入 LLM。具体技能动作请在 nlu.intents[].action 配置，
              此处只作说明，不重复实现 NluIntentsEditor。
            </p>
          </div>
          <p className="text-xs text-muted-foreground">
            失败策略与条件类型以投影提供的选项为准；观察者插件为旁路语义，
            执行效果异步进行、不阻塞也不打断对话轮。
          </p>
        </div>
      </SectionCard>

      <div className="flex justify-end">
        <Button type="button" variant="outline" size="sm" onClick={() => onJump("nlu")}>
          去配置 NLU 技能动作
        </Button>
      </div>
    </div>
  );
}
