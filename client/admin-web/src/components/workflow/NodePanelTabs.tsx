/**
 * 节点面板 Tab 容器（T04）。
 *
 * 职责边界：只负责「Tab 行 + 受控 value + 能力门禁」，即决定哪些 Tab 出现；
 * 各 Tab 的实际内容由调用方（ConfigWorkspace）按当前 tab 以 children 传入，
 * 本组件不认识 Section / 测试面板 / 编排面板，避免与 T05 逻辑耦合。
 *
 * - 主节点：配置（恒有）+ 测试（仅 nodeSupportsTest 为 true；Web 隐藏 ASR/TTS）；
 *   状态 Tab 本阶段不显示；
 * - 过渡节点：配置（恒有）+ 校验（仅 nodeSupportsValidate 为 true）；无测试/状态。
 *   T05 的编排/校验面板尚未接入，内容由调用方给轻量 stub，此处只保证 Tab 结构正确。
 */

import type { ReactElement, ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isTauri } from "@/lib/platform";
import {
  isMainNode,
  isTransitionNode,
  nodeSupportsTest,
  nodeSupportsValidate,
  type PanelTab,
  type WorkflowNodeId,
} from "@/lib/workflowNodeModel";

/** Tab 文案（单一出处，避免调用方各写一份）。 */
const TAB_LABELS: Record<PanelTab, string> = {
  config: "配置",
  test: "测试",
  validate: "校验",
};

/**
 * 节点子维度菜单文案（左侧竖排菜单用，对齐主界面截图的「基础配置/测试工具」语义）。
 * 过渡位没有「基础配置」概念，其 config 实为跳转规则编排，故单独命名。
 */
export function nodeTabLabel(node: WorkflowNodeId, tab: PanelTab): string {
  if (tab === "config") {
    return isTransitionNode(node) ? "跳转规则" : "基础配置";
  }
  return TAB_LABELS[tab] === "测试" ? "测试工具" : "配置校验";
}

/** 子维度菜单的副标题（对齐截图左栏选中项下的说明行）。 */
export function nodeTabHint(node: WorkflowNodeId, tab: PanelTab): string {
  if (tab === "config") {
    return isTransitionNode(node)
      ? "编排该跳转位的条件绑定与失败处理"
      : `配置该节点的运行参数与行为`;
  }
  if (tab === "test") {
    return "对该节点进行文本或音频功能测试";
  }
  return "干跑校验跳转规则与绑定配置";
}

export interface NodePanelTabsProps {
  /** 当前节点 id（深链已归一，非法值不会传到这里）。 */
  readonly node: WorkflowNodeId;
  /** 当前激活 Tab（由 URL 派生，见 ConfigWorkspace）。 */
  readonly tab: PanelTab;
  /** Tab 切换回调：调用方写回 URL（replace 语义，不留 history 噪声）。 */
  readonly onTabChange: (tab: PanelTab) => void;
  /** 当前 Tab 的内容；放进 TabsContent，非激活时不渲染。 */
  readonly children?: ReactNode;
}

/**
 * 按节点类型与平台算出可见 Tab（顺序固定：config → test / validate）。
 * 平台判定统一走 isTauri()，与 workflowNodeModel.nodeSupportsTest 同一口径。
 */
export function panelTabsOf(node: WorkflowNodeId): readonly PanelTab[] {
  if (isMainNode(node)) {
    return nodeSupportsTest(node, isTauri()) ? ["config", "test"] : ["config"];
  }
  return nodeSupportsValidate(node) ? ["config", "validate"] : ["config"];
}

/** 节点面板 Tab 行；value 受控于 URL，onValueChange 由调用方回写 URL。 */
export function NodePanelTabs({
  node,
  tab,
  onTabChange,
  children,
}: NodePanelTabsProps): ReactElement {
  const tabs = panelTabsOf(node);
  // 防御：调用方传入不在可见集合的 tab 时回退 config，绝不渲染空白内容区。
  const active: PanelTab = tabs.includes(tab) ? tab : "config";

  return (
    <Tabs
      value={active}
      onValueChange={(value: string) => onTabChange(value as PanelTab)}
      className="gap-4"
    >
      <TabsList>
        {tabs.map((item) => (
          <TabsTrigger key={item} value={item}>
            {TAB_LABELS[item]}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value={active}>{children}</TabsContent>
    </Tabs>
  );
}
