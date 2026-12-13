/**
 * 单条 workflow binding 编辑行（T05）。
 *
 * 所有选项由 props 注入，且 props 只来自 `GET /api/workflow` 投影：
 * - 插件清单 = 该 position 的可挂目录；
 * - on_error 选项 = 该插件的 `on_error_options`（安全门仅 stop、观察者仅 continue
 *   都是投影里的事实，组件内不写死）；
 * - 条件类型 = 该插件的 `condition_kinds` + 投影 `condition_kinds` 元数据。
 * 切换插件时，若旧的 on_error / condition 不在新插件允许范围内，按投影重置，
 * 避免生成服务端必然拒绝的配置。
 */

import type { ReactElement } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ConditionEditor, defaultConditionOf } from "@/components/workflow/ConditionEditor";
import type { Binding, ConditionKindMeta, WorkflowPlugin } from "@/lib/workflowApi";

export interface BindingRowProps {
  /** 正在编辑的绑定（position_id 已由父面板固定）。 */
  readonly binding: Binding;
  /** 该位置可挂插件目录（投影过滤结果）。 */
  readonly plugins: readonly WorkflowPlugin[];
  /** 投影的 condition_kinds 元数据。 */
  readonly conditionKinds: readonly ConditionKindMeta[];
  /** 已被其它不可重复插件占用、本行不可再选的 id。 */
  readonly disabledPluginIds: readonly string[];
  /** 整条绑定修改后的回调（父面板整段写回草稿）。 */
  readonly onChange: (next: Binding) => void;
  /** 删除本条绑定。 */
  readonly onRemove: () => void;
}

export function BindingRow({
  binding,
  plugins,
  conditionKinds,
  disabledPluginIds,
  onChange,
  onRemove,
}: BindingRowProps): ReactElement {
  const plugin = plugins.find((item) => item.id === binding.plugin_id);
  const errorOptions = plugin?.on_error_options ?? [];
  const allowedKinds = plugin?.condition_kinds ?? [];

  const changePlugin = (pluginId: string): void => {
    const nextPlugin = plugins.find((item) => item.id === pluginId);
    if (nextPlugin === undefined) {
      return;
    }
    const nextKinds: readonly string[] = nextPlugin.condition_kinds;
    const conditionMeta = conditionKinds.find((meta) => nextKinds.includes(meta.kind));
    onChange({
      ...binding,
      plugin_id: pluginId,
      on_error: nextPlugin.on_error_options.includes(binding.on_error)
        ? binding.on_error
        : (nextPlugin.on_error_options[0] ?? ""),
      condition: nextKinds.includes(binding.condition.kind)
        ? binding.condition
        : conditionMeta === undefined
          ? binding.condition
          : defaultConditionOf(conditionMeta),
    });
  };

  const changeError = (onError: string): void => {
    onChange({ ...binding, on_error: onError });
  };

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[12rem] flex-1 space-y-1">
          <label className="block text-xs text-muted-foreground">插件</label>
          <Select value={binding.plugin_id} onValueChange={changePlugin}>
            <SelectTrigger className="w-full" aria-label="插件">
              <SelectValue placeholder="选择可挂插件" />
            </SelectTrigger>
            <SelectContent>
              {plugins.map((item) => {
                const disabled =
                  item.repeatable === false &&
                  item.id !== binding.plugin_id &&
                  disabledPluginIds.includes(item.id);
                return (
                  <SelectItem key={item.id} value={item.id} disabled={disabled}>
                    {item.label} · {item.id}
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <label className="block text-xs text-muted-foreground">启用</label>
          <div className="flex h-9 items-center">
            <Switch
              checked={binding.enabled}
              onCheckedChange={(enabled: boolean) => onChange({ ...binding, enabled })}
              aria-label="启用该绑定"
            />
          </div>
        </div>

        <div className="w-20 space-y-1">
          <label className="block text-xs text-muted-foreground">顺序</label>
          <Input
            type="number"
            step="1"
            aria-label="执行顺序"
            value={Number.isFinite(binding.order) ? String(binding.order) : ""}
            onChange={(event) => {
              const parsed = Number(event.target.value);
              onChange({
                ...binding,
                order: Number.isFinite(parsed) ? Math.trunc(parsed) : 0,
              });
            }}
          />
        </div>

        <div className="min-w-[9rem] space-y-1">
          <label className="block text-xs text-muted-foreground">失败策略</label>
          <Select
            value={errorOptions.includes(binding.on_error) ? binding.on_error : undefined}
            onValueChange={changeError}
          >
            <SelectTrigger size="sm" className="w-full" aria-label="失败策略">
              <SelectValue placeholder="投影未提供选项" />
            </SelectTrigger>
            <SelectContent>
              {errorOptions.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Button type="button" variant="outline" size="sm" onClick={onRemove} className="mb-0.5">
          删除绑定
        </Button>
      </div>

      {plugin === undefined ? (
        <p className="text-xs text-amber-700">
          该插件不在当前投影目录中（可能尚未装载或不允许挂在本位）；仍可删除或改选目录中已有插件。
        </p>
      ) : (
        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
          <span>输入 → {plugin.input_type}</span>
          <span>输出 → {plugin.output_type}</span>
          {plugin.observer === true ? <span>观察者插件（旁路）</span> : null}
          {plugin.on_error_options.length === 1 ? <span>失败策略由投影限定为唯一取值</span> : null}
        </div>
      )}

      <ConditionEditor
        condition={binding.condition}
        allowedKinds={allowedKinds}
        kindMetas={conditionKinds}
        onChange={(condition) => onChange({ ...binding, condition })}
      />
    </div>
  );
}
