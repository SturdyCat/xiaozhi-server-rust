/**
 * 全局工作流条：按 WORKFLOW_NODES 顺序渲染 7 主/前后置卡片 + 4 个过渡小卡片。
 *
 * 过渡节点自身就是箭头图标（流转标识），因此节点之间不再额外渲染 ChevronRight，
 * 避免箭头重复、让前后主节点更清晰。
 * 点击任一节点 → navigate(buildNodeUrl(id, "config")) → /config?node=<id>&tab=config；
 * HashRouter 下同一路由仅更新查询参数，不整页刷新。URL 带 node 参数时高亮对应节点。
 */
import type { ReactElement } from "react";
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
      className="flex shrink-0 items-center gap-1.5 overflow-x-auto rounded-lg border border-border bg-muted/30 px-4 py-3"
    >
      {WORKFLOW_NODES.map((node) => (
        <WorkflowNode
          key={node.id}
          node={node}
          active={activeNodeId === node.id}
          onSelect={handleSelect}
        />
      ))}
    </nav>
  );
}
