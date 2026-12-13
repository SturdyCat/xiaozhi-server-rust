/**
 * 全局工作流条：按 WORKFLOW_NODES 顺序渲染 7 主/前后置 + 4 过渡节点，节点间以箭头串接。
 *
 * 挂在 AppShell 的 <header> 之后、<main> 之前（Outlet 之外），因此所有路由顶部可见。
 * 点击任一节点 → navigate(buildNodeUrl(id, "config")) → /config?node=<id>&tab=config；
 * HashRouter 下同一路由仅更新查询参数，不整页刷新。URL 带 node 参数时高亮对应节点。
 */
import { Fragment, type ReactElement } from "react";
import { ChevronRight } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { buildNodeUrl } from "@/lib/workflowDeepLink";
import { WORKFLOW_NODES, type WorkflowNodeId } from "@/lib/workflowNodeModel";
import { WorkflowNode } from "./WorkflowNode";

/** 工作流条：横向可滚动，窄屏不挤压；语义色随暗色主题自动适配。 */
export function WorkflowStrip(): ReactElement {
  const navigate = useNavigate();
  const location = useLocation();

  // HashRouter 下 location.search 即 hash 内的查询串（?node=...&tab=...），
  // token 参数位于 hash 之前，不会混入这里。
  const activeNodeId: string | null = new URLSearchParams(location.search).get("node");

  /** 点击节点：生成 node=<position_id> 深链并 SPA 导航（同路由仅换查询参数）。 */
  const handleSelect = (id: WorkflowNodeId): void => {
    navigate(buildNodeUrl(id, "config"));
  };

  return (
    <nav
      aria-label="语音工作流"
      data-slot="workflow-strip"
      className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border bg-muted/30 px-6 py-2"
    >
      {WORKFLOW_NODES.map((node, index) => (
        <Fragment key={node.id}>
          {index > 0 ? (
            <ChevronRight aria-hidden="true" className="size-3 shrink-0 text-muted-foreground/60" />
          ) : null}
          <WorkflowNode node={node} active={activeNodeId === node.id} onSelect={handleSelect} />
        </Fragment>
      ))}
    </nav>
  );
}
