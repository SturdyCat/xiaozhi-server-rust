/**
 * 工作流条中的单个节点渲染器。
 *
 * - 主节点（type === "main"，含前置 wakeup / 后置 command）：常规卡片样式，显示节点名。
 * - 过渡节点（type === "transition"，4 个 link.*）：连接点样式（小圆点 + 文本徽标）。
 *   依据用户纠正——过渡节点是**真实可点击节点**，承载该位的跳转逻辑编排：
 *   `role="button"` + `tabIndex={0}` + hover 态 + Enter/Space 键盘可达，
 *   点击由外层 WorkflowStrip 转成 `node=<position_id>` 深链。
 *   绝不做成无交互的纯装饰 `<span>`。
 *
 * 全部使用 shadcn/ui（Badge）+ Tailwind 语义色，暗色主题由 .dark 变量自动适配，
 * 不写任何 hex / 具体色值。
 */
import type { ElementType, KeyboardEvent, ReactElement } from "react";
import { Activity, Bot, Brain, Flag, Mic, Radio, Volume2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { MainNodeId, WorkflowNodeDef, WorkflowNodeId } from "@/lib/workflowNodeModel";

/** 主节点图标：与 AppShell 的 NAV_ICONS 同模式，按节点 id 静态映射。 */
const MAIN_NODE_ICONS: Record<MainNodeId, ElementType> = {
  wakeup: Radio,
  vad: Activity,
  asr: Mic,
  nlu: Brain,
  llm: Bot,
  tts: Volume2,
  command: Flag,
};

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
 * 单个工作流节点。主节点=卡片样式；过渡节点=连接点样式且完全可交互。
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
          "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-border px-2 py-1 text-xs transition-colors",
          "hover:border-solid hover:border-primary/70 hover:bg-accent",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          active && "border-solid border-primary bg-primary/10",
        )}
      >
        {/* 小圆点 = 连接点视觉标识；文本徽标用 shadcn Badge，暗色自动适配。 */}
        <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
        <Badge
          variant={active ? "default" : "outline"}
          className="whitespace-nowrap px-1.5 py-0 font-normal"
        >
          {node.label}
        </Badge>
      </div>
    );
  }

  // node.type === "main"：常规卡片样式，图标 + 节点名。
  const Icon: ElementType = MAIN_NODE_ICONS[node.id as MainNodeId];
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
        "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-card-foreground shadow-sm transition-colors",
        "hover:bg-accent hover:text-accent-foreground",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active && "border-primary bg-primary text-primary-foreground",
      )}
    >
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      <span className="whitespace-nowrap">{node.label}</span>
    </div>
  );
}
