/**
 * 配置工作区编排层（/config 与 /settings 共用）。
 *
 * 来源：Kuikly `ConfigWorkspaceViews.kt:224-230`（权威）——settings 是 Config 工作
 * 区的第二视图：没有语音工作流轨道，左侧全局段分组菜单、右侧复用同一套卡片、
 * 共用一份 draft、一次 `POST /api/config`，0 个 Settings 专属字段/端点/api。
 *
 * 本组件只负责编排（左菜单 + 右侧 Section 渲染 + SaveBar + 状态条 + 确认弹窗），
 * 一律不写 Section 内部逻辑；可见分区由 `sectionIds` 白名单过滤：
 * - `/config`（ConfigPage）传 18 段全量，行为与拆分前完全一致；
 * - `/settings`（SettingsPage）传 6 全局段（overview/presets/aiui/server/tuya/ota），
 *   左菜单分组沿用 `SECTION_GROUPS`（pinned「总览」+ service「服务与接入」，
 *   过滤后恰为旧端 `ConfigSections.globalGroups` 两分组，段序与 order 一致）。
 *
 * draft / advancedMode 两个 Provider **不在本组件挂载**：它们由 router.tsx 的
 * Provider layout 提供给 /config 与 /settings 两个路由（对应旧端 AdminPage.kt:71-72
 * 「同一 AdminPage 持有同一份 ConfigFormState 跨两视图」）——在任一视图的改动
 * 未保存时切换到另一视图不丢草稿；离开 /config 与 /settings 则随 layout 卸载，
 * 与「Provider 只在配置域挂载、其它页面不无端拉取配置」的既有边界一致。
 *
 * T04：/config 额外开启 `enableNodeTabs`，用深链 node/tab 驱动节点面板；
 * 配置 Tab 仍复用 SECTION_COMPONENTS[active] + SaveBar，零重复表单。
 * T05：过渡位 config 由 WorkflowBindingsPanel 编排 draft.workflow，validate 由
 * WorkflowValidatePanel 干跑校验；共用同一 SaveBar / 409 / 回读，无第二保存通道。
 */

import {
  useEffect,
  useLayoutEffect,
  useState,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ChevronDown, CircleAlert, LoaderCircle, Play, Save } from "lucide-react";
import { ConfirmDialog } from "@/components/feedback/ConfirmDialog";
import { useToast } from "@/components/feedback/ToastHost";
import { ConfigOverviewSection } from "@/components/config/ConfigOverviewSection";
import { ConfigPresetsSection } from "@/components/config/ConfigPresetsSection";
import { AIUISection } from "@/components/config/AIUISection";
import { AsrSection } from "@/components/config/AsrSection";
import { AudioSection } from "@/components/config/AudioSection";
import { CommandSection } from "@/components/config/CommandSection";
import { EchomuseSection } from "@/components/config/EchomuseSection";
import { LlmSection } from "@/components/config/LlmSection";
import { MemorySection } from "@/components/config/MemorySection";
import { McpSection } from "@/components/config/McpSection";
import { NluSection } from "@/components/config/NluSection";
import { OtaSection } from "@/components/config/OtaSection";
import { PlaybackSection } from "@/components/config/PlaybackSection";
import { ServerSection } from "@/components/config/ServerSection";
import { SoulSection } from "@/components/config/SoulSection";
import { TtsSection } from "@/components/config/TtsSection";
import { TuyaSection } from "@/components/config/TuyaSection";
import { VadSection } from "@/components/config/VadSection";
import { WakeupSection } from "@/components/config/WakeupSection";
import { SaveBar } from "@/components/config/SaveBar";
import { SectionCard } from "@/components/config/SectionCard";
import {
  SECTION_GROUPS,
  findSection,
  sectionsOf,
  type ConfigSection,
} from "@/components/config/configSections";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  NodePanelTabs,
  nodeTabHint,
  nodeTabLabel,
  panelTabsOf,
} from "@/components/workflow/NodePanelTabs";
import { WorkflowStrip } from "@/components/workflow/WorkflowStrip";
import { NodeTestPanel } from "@/components/workflow/NodeTestPanel";
import { WorkflowBindingsPanel } from "@/components/workflow/WorkflowBindingsPanel";
import { WorkflowValidatePanel } from "@/components/workflow/WorkflowValidatePanel";
import { useAdvancedMode } from "@/context/AdvancedModeContext";
import { useConfigDraft } from "@/context/ConfigDraftContext";
import { getConfigMeta, saveImpactOf } from "@/lib/configApi";
import { isTauri } from "@/lib/platform";
import { useApiQuery } from "@/lib/useApiQuery";
import { useConfigSchema } from "@/lib/useConfigSchema";
import { cn, formatDateTime } from "@/lib/utils";
import { buildNodeUrl, parseNodeDeepLink, withTab, type PanelTab } from "@/lib/workflowDeepLink";
import {
  findWorkflowNode,
  isMainNode,
  isTransitionNode,
  mainNodeToSection,
  nodeSupportsTest,
  type WorkflowNodeId,
} from "@/lib/workflowNodeModel";

export interface ConfigWorkspaceProps {
  /**
   * 视图标识（config / settings）：同时用于「最后选中段」的会话级记忆——
   * 同一视图内往返恢复各自最后选中段，互不串扰。
   */
  readonly viewId: string;
  /** 页头 H2 标题（旧端：流程节点视图=「节点管理」，全局段视图=「全局配置」）。 */
  readonly title: string;
  /** 页头描述文案。 */
  readonly description: string;
  /**
   * 可见分区 id 白名单：左菜单与右侧渲染都按它过滤。白名单外分区既不出现在
   * 菜单里也不会被渲染；`onJump` 目标落在白名单外时按 `jumpFallbackRoute` 回退。
   */
  readonly sectionIds: readonly string[];
  /**
   * `onJump` 目标在白名单外时的回退路由（例如 /settings 视图里能力总览的
   * 「去配置」指向流程段——无深链参数机制，诚实回退 /config 首页，对齐 W12
   * devicehub 齿轮弹层先例）；不传则目标不可达时不动作。
   */
  readonly jumpFallbackRoute?: string;
  /**
   * T04：是否开启节点面板（深链 node/tab + Tab 行）。仅 /config 开启；
   * /settings 不传（默认 false），URL 参数与行为保持改造前逐字一致。
   */
  readonly enableNodeTabs?: boolean;
  /**
   * 主界面工作台布局（仅 /config 开启）：顶部整行语音工作流区（标题 + 运行测试 /
   * 保存配置 / 更多 + 节点条）、两栏内容（节点子维度菜单 + 表单）、底部保存条。
   * 插件管理不常驻本页右栏，只通过侧栏「插件管理」导航进入独立页面。
   * 只改布局编排，草稿 / 深链 / 保存通道全部复用本组件既有实现，零重复。
   */
  readonly workbench?: boolean;
}

/** 未迁移分区的占位卡（当前 18 段已全迁移，作为 findSection 命中但无组件时的防御分支保留）。 */
function SectionPlaceholder({ section }: { section: ConfigSection }): ReactElement {
  return (
    <SectionCard title={section.label}>
      <div className="space-y-2 text-sm text-muted-foreground">
        <p>该分区尚未迁移到新管理台（W4–W11 分批推进）。</p>
        <p className="font-mono text-xs">{section.id}</p>
      </div>
    </SectionCard>
  );
}

/** audio 分区是复合视图：音频主表单 + 页尾 playback（C1 口径，保持不变）。 */
function AudioWithPlayback(): ReactElement {
  return (
    <>
      <AudioSection />
      <PlaybackSection />
    </>
  );
}

/**
 * 分区 id → 渲染组件。overview 消费 `onJump`，其余组件忽略该 prop；
 * 不得在此改 Section 内部行为（11 条诚实化文案锚点已由 W3–W10 落地）。
 */
const SECTION_COMPONENTS: Record<string, ComponentType<{ onJump: (sectionId: string) => void }>> = {
  overview: ConfigOverviewSection,
  presets: ConfigPresetsSection,
  vad: VadSection,
  asr: AsrSection,
  nlu: NluSection,
  llm: LlmSection,
  tts: TtsSection,
  command: CommandSection,
  wakeup: WakeupSection,
  soul: SoulSection,
  memory: MemorySection,
  server: ServerSection,
  aiui: AIUISection,
  audio: AudioWithPlayback,
  echomuse: EchomuseSection,
  tuya: TuyaSection,
  mcp: McpSection,
  // ota 是纯动作面板：不消费 SaveBar 的 dirtyCount / saving / hot / revision 语义。
  ota: OtaSection,
};

/**
 * 各视图「最后选中段」的会话级记忆（对齐旧端 ConfigFormState.kt:327-328 的
 * lastWorkflowSelection / lastGlobalSection）：key 是视图标识（config / settings），
 * 同一视图内往返（如 /settings → /config → /settings）恢复各自最后选中段。
 * 模块级 Map 只在 SPA 会话内存活——页面刷新即重置（与旧端会话级 state 一致，
 * 不写 sessionStorage，也不与 ConfigProvidersLayout 的卸载/重挂耦合）。
 */
const LAST_SECTION_BY_VIEW = new Map<string, string>();

export function ConfigWorkspace({
  viewId,
  title,
  description,
  sectionIds,
  jumpFallbackRoute,
  enableNodeTabs = false,
  workbench = false,
}: ConfigWorkspaceProps): ReactElement {
  const { advancedMode, toggle } = useAdvancedMode();
  const {
    loading,
    error,
    // 非致命提示（例如「已保存但回读失败」）：必须渲染，否则密钥「已配置」状态过期而用户无感。
    warning: draftWarning,
    conflict,
    revision,
    dirtyCount,
    dirtyPaths,
    saving,
    save,
    discard,
    reload,
    resolveConflict,
    lastResult,
  } = useConfigDraft();
  const { show } = useToast();
  const { isAdvancedField } = useConfigSchema();
  const metaQuery = useApiQuery(getConfigMeta);
  const navigate = useNavigate();

  // T04：节点深链。useSearchParams 是无条件 hook；/settings 不开启该特性时
  // nodeParam 恒为 null，所有节点分支都不进入，行为与改造前逐字一致。
  // parseNodeDeepLink 已按 PRD 3.4 归一非法 node/tab，非法值不会流到面板。
  const [searchParams, setSearchParams] = useSearchParams();
  const deepLink = parseNodeDeepLink(searchParams, isTauri());
  const nodeParam = enableNodeTabs ? deepLink.node : null;
  // 主界面工作台：节点是一级 tab，进入即选中 VAD（对齐截图），下方整体跟随节点。
  // effectiveNode 是「当前真正生效的节点」——URL 还没有 node 时（首次进入）先兜底
  // VAD 渲染，避免首帧空内容；随后 effect 把 node=vad 写回 URL，使 URL 成为唯一真相源。
  // settings 视图 workbench=false，effectiveNode 恒为 nodeParam（恒 null），逐字不变。
  const effectiveNode: WorkflowNodeId | null = nodeParam ?? (workbench ? "vad" : null);
  const activeTab: PanelTab = effectiveNode === null ? "config" : deepLink.tab;

  const [active, setActive] = useState<string>(() => {
    // 恢复本视图最后选中段（会话级记忆）；记忆段已不在白名单（防御）或首访时落首段。
    const remembered = LAST_SECTION_BY_VIEW.get(viewId);
    if (remembered !== undefined && sectionIds.includes(remembered)) {
      return remembered;
    }
    return sectionIds[0] ?? "overview";
  });
  const [reloadConfirmOpen, setReloadConfirmOpen] = useState(false);
  const [saveConfirmOpen, setSaveConfirmOpen] = useState(false);
  const [lastLoadedAt, setLastLoadedAt] = useState<number | null>(null);

  // 每次成功加载/保存（revision 变化）都刷新「最后更新」时间。
  useEffect(() => {
    if (!loading && revision !== null) {
      setLastLoadedAt(Date.now());
    }
  }, [loading, revision]);

  // T04：主节点深链覆盖 active 并写回会话记忆；过渡位不改 section 记忆
  // （T05 编排面板与 section 无关）。无 node / 非法 node 时 nodeParam 为 null，
  // 完全不触碰 active，保持原「记忆段 → 首段」行为。
  // 用 layout effect：首次 paint 前同步切到深链 section，避免先闪现记忆段。
  useLayoutEffect(() => {
    if (effectiveNode === null || !isMainNode(effectiveNode)) {
      return;
    }
    const section = mainNodeToSection(effectiveNode);
    if (!sectionIds.includes(section)) {
      return; // 白名单外防御：不渲染不存在的 section
    }
    LAST_SECTION_BY_VIEW.set(viewId, section);
    setActive(section);
  }, [effectiveNode, viewId, sectionIds]);

  // 主界面首次进入（URL 无 node）时把默认节点写回 URL，让工作流条高亮与内容区
  // 由同一 URL 真相源驱动，深链可分享/可刷新。replace 不留历史噪声。仅 workbench。
  useEffect(() => {
    if (!workbench || !enableNodeTabs || nodeParam !== null) {
      return;
    }
    const next = new URLSearchParams(searchParams);
    next.set("node", "vad");
    next.set("tab", "config");
    setSearchParams(next, { replace: true });
  }, [workbench, enableNodeTabs, nodeParam, searchParams, setSearchParams]);

  const meta = metaQuery.data;
  const metaTitle =
    [meta?.backend, meta?.loaded_from]
      .filter((item) => item !== null && item !== undefined)
      .join(" · ") || undefined;
  // 两条非致命提示合并展示：草稿层的「已保存但回读失败」优先（信息更新），
  // 其次是「配置文件来源信息读取失败」（不影响配置本身的加载与保存）。
  const warning =
    draftWarning ??
    (metaQuery.error === null ? null : `配置文件来源信息读取失败：${metaQuery.error}`);

  // 切换分区统一入口：写入本视图的会话级记忆（见 LAST_SECTION_BY_VIEW）。
  const selectSection = (sectionId: string): void => {
    LAST_SECTION_BY_VIEW.set(viewId, sectionId);
    setActive(sectionId);
    // T04：左菜单切段时清 node/tab，避免残留深链参数在后续渲染反向覆盖 active。
    // 仅在开启节点面板且 URL 确实带 node 时动作：/settings 与无深链场景 URL 逐字不变。
    if (enableNodeTabs && searchParams.has("node")) {
      const next = new URLSearchParams(searchParams);
      next.delete("node");
      next.delete("tab");
      setSearchParams(next, { replace: true });
    }
  };

  const doReload = (): void => {
    setReloadConfirmOpen(false);
    void reload();
    void metaQuery.refetch();
  };

  const handleReloadClick = (): void => {
    if (dirtyCount > 0) {
      setReloadConfirmOpen(true);
      return;
    }
    doReload();
  };

  // 机制④：简洁模式下，若本次改动落在服务端标记为「高级」的字段上，保存前列出路径请用户确认。
  // 注意：这里的「高级」是服务端元数据判定，**不代表字段在界面上被隐藏**
  // （例如 playback.mode 在简洁模式下仍常显）。别因文案误解把这套确认逻辑删掉。
  const advancedDirtyPaths = dirtyPaths.filter((path) => isAdvancedField(path));
  const needsAdvancedConfirm = !advancedMode && advancedDirtyPaths.length > 0;

  const doSave = async (): Promise<void> => {
    const result = await save();
    // 无改动 / 冲突 / 失败都返回 null：冲突时不弹「已保存」。
    if (result === null) {
      return;
    }
    show(result.message?.trim() ? result.message : "已保存", "success");
  };

  const handleSave = (): void => {
    if (needsAdvancedConfirm) {
      setSaveConfirmOpen(true);
      return;
    }
    void doSave();
  };

  const lastImpact = lastResult === null ? null : saveImpactOf(lastResult);
  const hot = lastImpact?.hot;
  const currentSection = findSection(active);
  const ActiveSection = SECTION_COMPONENTS[active];

  // 能力总览的「去配置」跳转：白名单内直接切分区；白名单外（/settings 视图指向
  // 流程段）无深链参数机制，按 `jumpFallbackRoute` 诚实回退，绝不渲染空白分区。
  const jumpTo = (sectionId: string): void => {
    if (sectionIds.includes(sectionId)) {
      selectSection(sectionId);
      return;
    }
    if (jumpFallbackRoute !== undefined) {
      navigate(jumpFallbackRoute);
    }
  };

  // 无深链时复用原有「Section / placeholder」渲染，逐字不变。
  // 有深链时按节点类型 + tab 分派：主节点 config 仍走 SECTION_COMPONENTS[active]
  // （零重复表单），test 走 NodeTestPanel；过渡位 config 走 T05 编排面板，
  // validate 走 T05 配置校验面板（干跑，非能力测试）。
  const renderSection = (): ReactNode =>
    ActiveSection ? (
      <ActiveSection onJump={jumpTo} />
    ) : currentSection ? (
      <SectionPlaceholder section={currentSection} />
    ) : null;

  const renderPanelContent = (): ReactNode => {
    if (effectiveNode === null) {
      return renderSection();
    }
    const node = effectiveNode;
    if (isTransitionNode(node)) {
      if (activeTab === "validate") {
        return <WorkflowValidatePanel />;
      }
      return <WorkflowBindingsPanel positionId={node} onJump={jumpTo} />;
    }
    if (isMainNode(node) && activeTab === "test") {
      return <NodeTestPanel node={node} />;
    }
    return renderSection();
  };
  const panelContent = renderPanelContent();

  // SaveBar 在「无节点面板」或「任一节点的配置 Tab」显示：
  // T05 过渡位 config 会编辑 draft.workflow，属同一份草稿，必须显示 SaveBar 才能随
  // PUT /api/config 保存（409 保留 draft、成功回读均复用草稿层既有行为）。
  // 测试 / 校验 Tab 不写草稿，不显示空 SaveBar；主节点 config 的 props 逐字不变。
  const showSaveBar = effectiveNode === null || activeTab === "config";

  /**
   * 工作台「运行测试 / 测试效果」入口：落到当前深链节点的 test tab；若当前节点
   * 不支持测试（过渡位 / Web 下的 ASR/TTS / 无深链），统一落到 NLU 文本测试
   * （Web + Tauri 都支持，无需硬件桥）。只做 SPA 导航，零新测试通道。
   */
  const runTest = (): void => {
    const target =
      effectiveNode !== null && nodeSupportsTest(effectiveNode, isTauri()) ? effectiveNode : "nlu";
    navigate(buildNodeUrl(target, "test"));
  };

  // 主界面左栏 = 当前节点的子维度菜单（对齐截图「基础配置 / 测试工具 / 跳转规则」）。
  // 能力门禁沿用 panelTabsOf（与 NodePanelTabs 同源），不为无能力节点造空入口。
  const subTabs: readonly PanelTab[] = effectiveNode === null ? [] : panelTabsOf(effectiveNode);
  const activeSubTab: PanelTab = subTabs.includes(activeTab) ? activeTab : "config";

  /** 切换节点子维度：保留 node、替换 tab（replace 不留历史噪声）。 */
  const selectSubTab = (tab: PanelTab): void => {
    if (effectiveNode === null) {
      return;
    }
    const next = withTab(searchParams, tab);
    // workbench 首帧 URL 尚无 node 时补上，保证菜单与深链同步。
    if (!next.has("node")) {
      next.set("node", effectiveNode);
    }
    setSearchParams(next, { replace: true });
  };

  return (
    <div className={cn("mx-auto w-full space-y-6", workbench ? "max-w-[1500px]" : "max-w-6xl")}>
      {workbench ? (
        // 主界面工作台顶部：整行「语音工作流」区（标题 + 操作 + 节点条）。
        // 节点条在此渲染一次，AppShell 不再全局悬挂，视觉与截图一致（工作流置顶）。
        <section className="space-y-3 rounded-lg border border-border bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <h2 className="text-xl font-semibold tracking-tight">语音工作流</h2>
              <p className="text-sm text-muted-foreground">可视化管理语音处理流程，支持插件扩展</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={runTest}>
                <Play aria-hidden="true" className="size-4" />
                运行测试
              </Button>
              <Button variant="outline" size="sm" onClick={handleSave}>
                <Save aria-hidden="true" className="size-4" />
                保存配置
              </Button>
              {/* 「更多」用原生 details/summary 下拉，收纳高级模式 / 重新加载 / 元信息，
                  不在页面里额外造交互控件；settings 视图仍用原 header，不受影响。 */}
              <details className="relative">
                <summary className="inline-flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-md border bg-background px-3 text-sm font-medium shadow-xs hover:bg-accent [&::-webkit-details-marker]:hidden">
                  更多
                  <ChevronDown aria-hidden="true" className="size-3.5" />
                </summary>
                <div className="absolute right-0 top-full z-20 mt-2 w-72 space-y-3 rounded-lg border border-border bg-card p-3 shadow-lg">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">高级模式</span>
                    <Switch
                      aria-label="切换高级模式"
                      checked={advancedMode}
                      onCheckedChange={() => toggle()}
                    />
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full"
                    onClick={handleReloadClick}
                  >
                    重新加载配置
                  </Button>
                  <div className="space-y-1 text-xs text-muted-foreground">
                    <p>最后更新：{formatDateTime(lastLoadedAt)}</p>
                    {meta?.config_path ? (
                      <p className="truncate font-mono" title={metaTitle}>
                        {meta.config_path}
                      </p>
                    ) : (
                      <p>{metaQuery.loading ? "读取配置文件路径…" : "配置文件路径未知"}</p>
                    )}
                    {meta?.persistent === false ? (
                      <p className="text-amber-700">未持久化，重建容器会丢失</p>
                    ) : null}
                  </div>
                </div>
              </details>
            </div>
          </div>
          <WorkflowStrip />
        </section>
      ) : (
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>
          <div className="flex flex-wrap items-start gap-4">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">
                {advancedMode ? "高级" : "简单"}
              </span>
              <Switch
                aria-label="切换高级模式"
                checked={advancedMode}
                onCheckedChange={() => toggle()}
              />
            </div>
            <Button variant="outline" size="sm" onClick={handleReloadClick}>
              重新加载
            </Button>
            <div className="max-w-[340px] text-right text-xs text-muted-foreground">
              <p>最后更新：{formatDateTime(lastLoadedAt)}</p>
              {meta?.config_path ? (
                <p className="truncate font-mono" title={metaTitle}>
                  {meta.config_path}
                </p>
              ) : (
                <p className="truncate">
                  {metaQuery.loading ? "读取配置文件路径…" : "配置文件路径未知"}
                </p>
              )}
              {meta?.persistent === false ? (
                <p className="text-amber-700">未持久化，重建容器会丢失</p>
              ) : null}
            </div>
          </div>
        </header>
      )}

      <div className="flex gap-6">
        <aside className="w-[220px] shrink-0">
          {workbench && effectiveNode !== null ? (
            // 主界面左栏 = 当前节点的子维度菜单；随一级节点 tab 切换而整体换栏。
            <nav className="space-y-1" aria-label="节点子维度">
              <p className="px-3 pb-1 text-xs font-medium text-muted-foreground">
                {findWorkflowNode(effectiveNode)?.label ?? "节点配置"}
              </p>
              {subTabs.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => selectSubTab(tab)}
                  aria-current={activeSubTab === tab ? "page" : undefined}
                  className={cn(
                    "w-full rounded-md px-3 py-2 text-left text-sm transition-colors",
                    activeSubTab === tab
                      ? "bg-accent font-medium text-accent-foreground"
                      : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                  )}
                >
                  <span className="block">{nodeTabLabel(effectiveNode, tab)}</span>
                  <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                    {nodeTabHint(effectiveNode, tab)}
                  </span>
                </button>
              ))}
            </nav>
          ) : (
            <nav className="space-y-4">
              {SECTION_GROUPS.map((group) => {
                // 白名单过滤：/settings 视图下各组只剩命中的全局段；
                // 段内顺序仍按 configSections 的 order 升序，不另起清单。
                const items = sectionsOf(group.id).filter((section) =>
                  sectionIds.includes(section.id),
                );
                if (items.length === 0) {
                  return null;
                }
                return (
                  <div key={group.id} className="space-y-1">
                    <p className="px-3 text-xs font-medium text-muted-foreground">{group.label}</p>
                    {items.map((section) => (
                      <button
                        key={section.id}
                        type="button"
                        onClick={() => selectSection(section.id)}
                        className={cn(
                          "w-full rounded-md px-3 py-2 text-left text-sm transition-colors",
                          active === section.id
                            ? "bg-accent font-medium text-accent-foreground"
                            : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                        )}
                      >
                        {section.label}
                      </button>
                    ))}
                  </div>
                );
              })}
            </nav>
          )}
        </aside>

        <div className="min-w-0 flex-1 space-y-2">
          {loading ? (
            <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              <span>加载配置中…</span>
            </div>
          ) : null}

          {/* 错误条与冲突条职责分离：冲突文案只在下面那条显示，这里不再用 !conflict 抑制，
              否则冲突之后的 reload 失败 / 400 / 500 都会对用户完全不可见。 */}
          {error !== null ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              <span className="flex min-w-0 items-center gap-2">
                <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
                <span className="break-words">{error}</span>
              </span>
              <Button variant="outline" size="sm" onClick={() => void reload()}>
                重试
              </Button>
            </div>
          ) : null}

          {warning !== null ? (
            <div className="flex items-start gap-2 rounded-md border border-amber-600/30 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span className="break-words">{warning}</span>
            </div>
          ) : null}

          {conflict ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              <div className="space-y-1">
                <p>配置已被其他窗口/端修改，本次保存已取消（避免覆盖别人的改动）。</p>
                <p className="text-xs text-destructive/80">
                  你当前的修改仍保留在页面上，可先复制再重新加载。
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => void resolveConflict()}>
                重新加载并放弃本地改动
              </Button>
            </div>
          ) : null}

          {workbench && effectiveNode !== null ? (
            // 主界面：左栏已是子维度菜单，中间不再渲染第二层 tab 行；
            // 顶部补当前节点 + 子维度的标题与说明，对齐截图「VAD 基础配置」区。
            <div className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
                <div className="space-y-1">
                  <h3 className="text-base font-semibold tracking-tight">
                    {nodeTabLabel(effectiveNode, activeSubTab)}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    {nodeTabHint(effectiveNode, activeSubTab)}
                  </p>
                </div>
                {effectiveNode !== null && subTabs.includes("test") ? (
                  <Button variant="outline" size="sm" onClick={runTest}>
                    <Play aria-hidden="true" className="size-3.5" />
                    测试此节点
                  </Button>
                ) : null}
              </div>
              {panelContent}
            </div>
          ) : nodeParam !== null ? (
            <NodePanelTabs
              node={nodeParam}
              tab={activeTab}
              onTabChange={(next: PanelTab): void => {
                // Tab 切换写回 URL：保留 node、替换 tab；replace 避免 history 噪声。
                setSearchParams(withTab(searchParams, next), { replace: true });
              }}
            >
              {panelContent}
            </NodePanelTabs>
          ) : (
            panelContent
          )}
        </div>
      </div>

      {showSaveBar ? (
        <SaveBar
          dirtyCount={dirtyCount}
          saving={saving}
          hot={hot}
          ready={revision !== null}
          onSave={handleSave}
          onDiscard={discard}
          message={lastResult?.message}
          onTest={workbench ? runTest : undefined}
        />
      ) : null}

      <ConfirmDialog
        open={reloadConfirmOpen}
        title="重新加载配置"
        description={`将放弃 ${dirtyCount} 处未保存的修改，并重新从服务端读取配置。`}
        confirmText="重新加载"
        destructive
        onConfirm={doReload}
        onCancel={() => setReloadConfirmOpen(false)}
      />

      <ConfirmDialog
        open={saveConfirmOpen}
        title="简洁模式下保存高级字段"
        description={`本次改动含高级字段（${advancedDirtyPaths.join("、")}），请确认保存？`}
        confirmText="确认保存"
        onConfirm={() => {
          setSaveConfirmOpen(false);
          void doSave();
        }}
        onCancel={() => setSaveConfirmOpen(false)}
      />
    </div>
  );
}
