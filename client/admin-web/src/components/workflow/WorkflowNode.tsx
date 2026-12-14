/**
 * 工作流条中的单个节点渲染器（布局对齐设计稿）：
 *
 * - 主节点（type === "main"，含前置 wakeup / 后置 command）：卡片式，
 *   上图标、中英文缩写、下中文名，英文与中文分两行；选中态实心主色卡片。
 * - 过渡节点（type === "transition"，4 个 link.*）：**也是卡片**，只是明显小一号，
 *   不显示 xxx→xxx 文字名，统一用一个箭头图标表示流转（名称仅留在 title / aria-label）；
 *   仍是完全可点击的真实节点，承载该位的跳转逻辑编排：
 *   role="button" + tabIndex={0} + hover 态 + Enter/Space 键盘可达，
 *   点击由外层 WorkflowStrip 转成 `node=<position_id>` 深链。
 *   绝不做成无交互的纯装饰 <span>。
 *
 * 全部使用 Tailwind 语义色，暗色主题由 .dark 变量自动适配，
 * 不写任何 hex / 具体色值。
 */
import type { ElementType, KeyboardEvent, ReactElement } from "react";
import { Activity, ArrowRight, Bot, Brain, Flag, Mic, Radio, Volume2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MainNodeId, WorkflowNodeDef, WorkflowNodeId } from "@/lib/workflowNodeModel";

/** 主节点图标：按节点 id 静态映射。 */
const MAIN_NODE_ICONS: Record<MainNodeId, ElementType> = {
  wakeup: Radio,
  vad: Activity,
  asr: Mic,
  nlu: Brain,
  llm: Bot,
  tts: Volume2,
  command: Flag,
};

/** 无「英文 · 中文」结构的端点节点所用英文缩写（与后端 position start/end 对齐）。 */
const ENDPOINT_ABBR: Partial<Record<MainNodeId, string>> = {
  wakeup: "START",
  command: "END",
};

/** 把 "VAD · 语音分段" 拆成英文缩写与中文名，供上下两行展示。 */
function splitLabel(label: string): { abbr: string; name: string } {
  const separator = label.indexOf(" · ");
  if (separator < 0) {
    return { abbr: "", name: label };
  }
  return { abbr: label.slice(0, separator), name: label.slice(separator + 3) };
}

/** 节点渲染 props：id 来自 WORKFLOW_NODES，active 由 URL node 参数决定。 */
export interface WorkflowNodeProps {
  readonly node: WorkflowNodeDef;
  readonly active?: boolean;
  /** 点击 / 键盘激活回调，由 WorkflowStrip 转成深链导航。 */
  readonly onSelect: (id: WorkflowNodeId) => void;
}

/** Enter / Space 触发选择；Space 需阻止页面默认滚动。 */
function activateOnKey(
  event: KeyboardEvent<HTMLDivElement>,
  id: WorkflowNodeId,
  onSelect: (id: WorkflowNodeId) => void,
): void {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    onSelect(id);
  }
}

/**
 * 单个工作流节点。主节点=图标/英文/中文三行的卡片；过渡节点=明显更小的卡片且完全可交互。
 * data-node-type / data-node-id 供自动化验收（CDP）精确定位与断言。
 */
export function WorkflowNode({ node, active = false, onSelect }: WorkflowNodeProps): ReactElement {
  if (node.type === "transition") {
    return (
      <div
        role="button"
        tabIndex={0}
        aria-label={`过渡节点 ${node.label}，点击配置跳转逻辑`}
        aria-pressed={active}
        data-slot="workflow-node"
        data-node-type="transition"
        data-node-id={node.id}
        title={`${node.label} · 点击配置跳转逻辑`}
        onClick={() => onSelect(node.id)}
        onKeyDown={(event) => activateOnKey(event, node.id, onSelect)}
        className={cn(
          "inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border bg-card text-muted-foreground shadow-sm transition-colors",
          "hover:border-primary/50 hover:bg-accent hover:text-accent-foreground",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          active && "border-primary bg-primary text-primary-foreground shadow-md",
        )}
      >
        <ArrowRight aria-hidden="true" className="size-4" />
      </div>
    );
  }

  // node.type === "main"：图标在上、英文缩写居中、中文名在下的卡片，选中态实心主色。
  const Icon: ElementType = MAIN_NODE_ICONS[node.id as MainNodeId];
  const { abbr, name } = splitLabel(node.label);
  const displayAbbr = abbr !== "" ? abbr : (ENDPOINT_ABBR[node.id as MainNodeId] ?? "");
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`节点 ${node.label}，点击查看配置与测试`}
      aria-pressed={active}
      data-slot="workflow-node"
      data-node-type="main"
      data-node-id={node.id}
      title={`${node.label} · 点击查看配置与测试`}
      onClick={() => onSelect(node.id)}
      onKeyDown={(event) => activateOnKey(event, node.id, onSelect)}
      className={cn(
        "flex h-[84px] w-[92px] shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border border-border bg-card px-1.5 text-center text-card-foreground shadow-sm transition-colors",
        "hover:border-primary/50 hover:bg-accent hover:text-accent-foreground",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active && "border-primary bg-primary text-primary-foreground shadow-md",
      )}
    >
      <Icon aria-hidden="true" className="size-5 shrink-0" />
      {displayAbbr !== "" ? (
        <span className="text-[11px] font-semibold uppercase leading-tight">{displayAbbr}</span>
      ) : null}
      <span
        className={cn(
          "text-[10px] leading-tight",
          active ? "text-primary-foreground/85" : "text-muted-foreground",
        )}
      >
        {name}
      </span>
    </div>
  );
}
