/**
 * 过渡位配置 Tab：跳转逻辑编排主面板（T05 重点）。
 *
 * 数据来源只有两处：
 * 1. `GET /api/workflow` 投影（useApiQuery）：positions / plugins /
 *    condition_kinds / config / plan / error；可挂目录严格按插件的
 *    `allowed_positions` 过滤，`owner_position` / `observer` 仅作只读展示。
 * 2. `ConfigDraftContext.draft.workflow`：与其余配置段同处一份草稿。
 *
 * 写回必须是 `setField("workflow", { version, bindings })` 整段对象：
 * `ConfigDraftContext.writePath` 不处理数组中间段，禁止 `workflow.bindings[i]` 这类下标路径。
 * 保存仍走统一 SaveBar → PUT /api/config → 409 保留草稿 → 成功后回读。
 *
 * 投影里的失败/空目录如实呈现，不伪装成空配置、也不臆造插件或条件项。
 */

import { useState, type ReactElement } from "react";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { SectionCard } from "@/components/config/SectionCard";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BindingRow } from "@/components/workflow/BindingRow";
import { defaultConditionOf } from "@/components/workflow/ConditionEditor";
import { NluToLlmHints } from "@/components/workflow/NluToLlmHints";
import { useConfigDraft } from "@/context/ConfigDraftContext";
import type { JsonObject, JsonValue } from "@/lib/configApi";
import { useApiQuery } from "@/lib/useApiQuery";
import { getWorkflow } from "@/lib/workflowApi";
import type { Binding, Condition, WorkflowConfig, WorkflowPlugin } from "@/lib/workflowApi";
import type { TransitionNodeId } from "@/lib/workflowNodeModel";

/**
 * 仅做形状校验的草稿读取：草稿可能尚无 workflow 段（服务端配置为 null）。
 * 逐字段严格解析在 BindingRow 层用投影完成；这里保证送去校验/保存的是 wire 形状。
 */
export function readWorkflowConfig(value: JsonValue | undefined): WorkflowConfig | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.version !== "number" || !Array.isArray(record.bindings)) {
    return null;
  }
  for (const item of record.bindings) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) {
      return null;
    }
    const row = item as Record<string, unknown>;
    if (
      typeof row.id !== "string" ||
      typeof row.plugin_id !== "string" ||
      typeof row.position_id !== "string" ||
      typeof row.enabled !== "boolean" ||
      typeof row.order !== "number" ||
      typeof row.on_error !== "string" ||
      row.condition === null ||
      typeof row.condition !== "object" ||
      Array.isArray(row.condition) ||
      typeof (row.condition as Record<string, unknown>).kind !== "string"
    ) {
      return null;
    }
  }
  return record as unknown as WorkflowConfig;
}

/**
 * Condition（serde tagged enum）→ 草稿 JsonObject。
 * 仅保留 wire 允许的基本值类型，避免把类实例/函数等非法值写进配置草稿。
 */
function conditionToJson(condition: Condition): JsonObject {
  const record: JsonObject = {};
  const source = condition as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(source)) {
    if (
      value === null ||
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      record[key] = value;
    }
  }
  return record;
}

/** Binding → 草稿 JsonObject；字段逐项对齐 designer.rs:28-41 的 wire 形状。 */
function bindingToJson(binding: Binding): JsonObject {
  return {
    id: binding.id,
    plugin_id: binding.plugin_id,
    position_id: binding.position_id,
    enabled: binding.enabled,
    order: binding.order,
    condition: conditionToJson(binding.condition),
    on_error: binding.on_error,
  };
}

/** 生成稳定的前端绑定 id；uuid 不可用时回退时间戳 + 随机数。 */
function newBindingId(): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto !== undefined && typeof webCrypto.randomUUID === "function") {
    return webCrypto.randomUUID();
  }
  return `wf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export interface WorkflowBindingsPanelProps {
  /** 当前过渡位（= position_id，如 link.nlu.llm）。 */
  readonly positionId: TransitionNodeId;
  /** 跳转既有配置段的入口（ConfigWorkspace 的 selectSection）。 */
  readonly onJump: (sectionId: string) => void;
}

export function WorkflowBindingsPanel({
  positionId,
  onJump,
}: WorkflowBindingsPanelProps): ReactElement {
  const { getField, setField } = useConfigDraft();
  const query = useApiQuery(getWorkflow);
  const projection = query.data;

  const draftConfig = readWorkflowConfig(getField("workflow"));
  const bindings: Binding[] = draftConfig?.bindings ?? projection?.config.bindings ?? [];
  const version = draftConfig?.version ?? projection?.version ?? 1;

  /** 整段写回同一草稿：绝不使用 bindings[下标] 路径。 */
  const commit = (next: Binding[]): void => {
    const payload: JsonObject = { version, bindings: next.map(bindingToJson) };
    setField("workflow", payload);
  };

  // 唯一的可挂目录来源：投影插件的 allowed_positions。
  const mountable: WorkflowPlugin[] =
    projection?.plugins.filter((plugin) => plugin.allowed_positions.includes(positionId)) ?? [];
  const pluginById = new Map(mountable.map((plugin) => [plugin.id, plugin]));
  const usedIds = new Set(bindings.map((binding) => binding.plugin_id));
  const addable = mountable.filter(
    (plugin) => plugin.repeatable === true || !usedIds.has(plugin.id),
  );

  const [pendingId, setPendingId] = useState("");

  const addBinding = (): void => {
    const plugin = addable.find((item) => item.id === pendingId);
    if (plugin === undefined || projection === null) {
      return;
    }
    // 条件类型只能取投影元数据；缺元数据时不臆造 Condition。
    const meta = projection.condition_kinds.find((item) =>
      plugin.condition_kinds.includes(item.kind),
    );
    if (meta === undefined) {
      setPendingId("");
      return;
    }
    const condition: Condition = defaultConditionOf(meta);
    const binding: Binding = {
      id: newBindingId(),
      plugin_id: plugin.id,
      position_id: positionId,
      enabled: true,
      order: bindings.length,
      condition,
      on_error: plugin.on_error_options[0] ?? "",
    };
    commit([...bindings, binding]);
    setPendingId("");
  };

  const updateBinding = (index: number, next: Binding): void => {
    commit(bindings.map((item, current) => (current === index ? next : item)));
  };

  const removeBinding = (index: number): void => {
    commit(bindings.filter((_item, current) => current !== index));
  };

  const noMountableDirectory = mountable.length === 0 && bindings.length === 0;

  return (
    <div className="space-y-4">
      {query.loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" />
          正在读取工作流投影（GET /api/workflow）…
        </div>
      ) : null}

      {projection?.valid === false ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          <span className="flex min-w-0 items-center gap-2">
            <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
            <span className="break-words">
              服务端工作流投影无效：{projection.error ?? "未知错误"}
              。仍可编辑绑定，保存前请切「校验」Tab 干跑确认。
            </span>
          </span>
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            重新加载投影
          </Button>
        </div>
      ) : null}

      {query.error !== null ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          <span className="break-words">读取工作流投影失败：{query.error}</span>
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            重新加载
          </Button>
        </div>
      ) : null}

      <SectionCard
        title="跳转逻辑编排"
        description={`位置 ${positionId} · 可挂目录/条件类型/失败策略均取自服务端投影`}
      >
        {noMountableDirectory ? (
          <div className="space-y-2 text-sm text-muted-foreground">
            <p>该衔接位暂无可配置绑定：投影中此位置没有可挂插件目录，当前也没有绑定。</p>
            <p>不臆造插件或配置项。若后续服务端投影开放该位的 hook，目录会自动出现在这里。</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-md border bg-muted/20 p-3 text-xs text-muted-foreground">
              <p className="font-medium text-foreground">
                投影可见的可挂目录（{mountable.length}）
              </p>
              {mountable.length === 0 ? (
                <p>当前投影没有可挂在本位的插件；已有绑定仍可编辑或删除。</p>
              ) : (
                <ul className="mt-2 space-y-1">
                  {mountable.map((plugin) => (
                    <li key={plugin.id}>
                      <span className="font-mono">{plugin.id}</span>
                      <span> · {plugin.label}</span>
                      {plugin.observer === true ? <span> · 观察者</span> : null}
                      {plugin.alias_of != null ? <span> · 兼容别名 {plugin.alias_of}</span> : null}
                      {plugin.config_paths.length > 0 ? (
                        <span> · 关联配置 {plugin.config_paths.join(" / ")}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-3">
              <p className="text-sm font-medium">该位绑定（{bindings.length}）</p>
              {bindings.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  当前没有绑定。从下方目录选择插件即可新增一条跳转逻辑。
                </p>
              ) : (
                bindings.map((binding, index) => (
                  <BindingRow
                    key={binding.id}
                    binding={binding}
                    plugins={mountable}
                    conditionKinds={projection?.condition_kinds ?? []}
                    disabledPluginIds={[...usedIds]}
                    onChange={(next) => updateBinding(index, next)}
                    onRemove={() => removeBinding(index)}
                  />
                ))
              )}
              {bindings.some((binding) => !pluginById.has(binding.plugin_id)) ? (
                <p className="text-xs text-amber-700">
                  有绑定引用的插件不在当前可挂目录中；其字段选项可能不完整，请改选或删除后校验。
                </p>
              ) : null}
            </div>

            {addable.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                投影目录中的插件均已绑定（且不可重复）。
              </p>
            ) : (
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[14rem] flex-1 space-y-1">
                  <label className="block text-xs text-muted-foreground">从投影目录新增绑定</label>
                  <Select value={pendingId} onValueChange={setPendingId}>
                    <SelectTrigger className="w-full" aria-label="新增绑定插件">
                      <SelectValue placeholder="选择可挂插件" />
                    </SelectTrigger>
                    <SelectContent>
                      {addable.map((plugin) => (
                        <SelectItem key={plugin.id} value={plugin.id}>
                          {plugin.label} · {plugin.id}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button type="button" size="sm" disabled={pendingId === ""} onClick={addBinding}>
                  添加绑定
                </Button>
              </div>
            )}

            <p className="text-xs text-muted-foreground">
              此处改动会进入同一份配置草稿，请点击页面底部「保存配置」随 PUT /api/config 一起提交；
              「校验」Tab 是干跑检查，不会保存或激活 plan。
            </p>
          </div>
        )}
      </SectionCard>

      {positionId === "link.nlu.llm" ? <NluToLlmHints onJump={onJump} /> : null}
    </div>
  );
}
