/**
 * Condition 动态表单（T05）。
 *
 * 设计红线：条件类型清单、字段定义、device_kind 选项**全部**来自
 * `GET /api/workflow` 投影的 `condition_kinds`，组件内不维护第二套枚举。
 * 字段校验对齐 `server/src/workflow/designer.rs:268-288`：
 * - text_contains 文本必填且不能为空白；
 * - device_kind 取值必须在投影 options 内（后端仅 xiaozhi_esp / echomuse）；
 * - confidence 各值必须有限、落在 0..1，且 min 不大于 max。
 * 这里用「投影里 number 字段出现两个时按顺序比较」表达 min<=max，
 * 不写死字段名清单；最终仍由服务端 `validate`/保存编译门兜底。
 */

import type { ReactElement } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { Condition, ConditionField, ConditionKindMeta } from "@/lib/workflowApi";

/** 字段写入值：与 Condition wire 的 string / number / boolean / null 对齐。 */
type FieldValue = string | number | boolean | null;

/** 把 serde tagged enum 当记录读取一个字段（kind 判别由调用方保证）。 */
function readField(condition: Condition, key: string): unknown {
  return (condition as unknown as Record<string, unknown>)[key];
}

/**
 * 用投影的字段元数据构造该 kind 的默认 Condition。
 * `kind` 直接取投影值，字段默认值由投影的 type / required / options 推导：
 * - boolean → false（对齐 case_sensitive 的 serde default）；
 * - number → 必填 0、选填 1（对齐 confidence 的 min/max 语义）；
 * - string → options 首项或空串（device_kind 自动落在合法选项上）。
 * 因此这里没有任何写死的条件类型字符串。
 */
export function defaultConditionOf(meta: ConditionKindMeta): Condition {
  const next: Record<string, unknown> = { kind: meta.kind };
  for (const field of meta.fields) {
    if (field.type === "boolean") {
      next[field.key] = false;
    } else if (field.type === "number") {
      next[field.key] = field.required ? 0 : 1;
    } else {
      next[field.key] = field.options?.[0] ?? "";
    }
  }
  return next as Condition;
}

/**
 * 字段级即时校验（只提示，不阻断编辑；校验 Tab 会调服务端干跑兜底）。
 * 数值范围 0..1 与「两个 number 字段前小后大」的规则来自 designer.rs:279-287。
 */
export function conditionFieldErrors(
  condition: Condition,
  meta: ConditionKindMeta,
): Record<string, string> {
  const errors: Record<string, string> = {};
  const numberFields: ConditionField[] = [];

  for (const field of meta.fields) {
    const raw = readField(condition, field.key);
    const blank =
      raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "");

    if (field.required && blank) {
      errors[field.key] = `请填写${field.label}`;
      continue;
    }
    if (field.type === "string") {
      if (raw !== undefined && typeof raw !== "string") {
        errors[field.key] = `${field.label}必须是文本`;
      } else if (
        typeof raw === "string" &&
        field.options !== undefined &&
        field.options.length > 0 &&
        !field.options.includes(raw)
      ) {
        errors[field.key] = `请选择服务端投影允许的${field.label}`;
      }
    } else if (field.type === "boolean") {
      if (raw !== undefined && typeof raw !== "boolean") {
        errors[field.key] = `${field.label}必须是开关值`;
      }
    } else {
      numberFields.push(field);
      if (raw !== undefined && raw !== null) {
        const numeric = typeof raw === "number" ? raw : Number(raw);
        if (!Number.isFinite(numeric)) {
          errors[field.key] = `${field.label}必须是有效数字`;
        } else if (numeric < 0 || numeric > 1) {
          errors[field.key] = `${field.label}必须在 0 到 1 之间`;
        }
      }
    }
  }

  // designer.rs:279-287 的多字段约束。投影按「下限, 上限」顺序给出 number 字段，
  // 故按出现顺序比较即可，不写死任何字段名或条件类型。
  if (numberFields.length === 2) {
    const lowerField = numberFields[0] as ConditionField;
    const upperField = numberFields[1] as ConditionField;
    const lower = readField(condition, lowerField.key);
    const upper = readField(condition, upperField.key);
    if (
      typeof lower === "number" &&
      typeof upper === "number" &&
      Number.isFinite(lower) &&
      Number.isFinite(upper) &&
      lower > upper
    ) {
      errors[upperField.key] = `${upperField.label}不能小于${lowerField.label}`;
    }
  }

  return errors;
}

interface FieldInputProps {
  readonly field: ConditionField;
  readonly value: unknown;
  readonly error: string | undefined;
  readonly onChange: (value: FieldValue) => void;
}

/** 按投影字段 type / options 渲染控件，不在组件内造第二套字段清单。 */
function FieldInput({ field, value, error, onChange }: FieldInputProps): ReactElement {
  if (field.options !== undefined && field.options.length > 0) {
    return (
      <Select
        value={typeof value === "string" ? value : undefined}
        onValueChange={(next: string) => onChange(next)}
      >
        <SelectTrigger size="sm" className="w-full" aria-label={field.label}>
          <SelectValue placeholder={`选择${field.label}`} />
        </SelectTrigger>
        <SelectContent>
          {field.options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }

  if (field.type === "number") {
    return (
      <Input
        type="number"
        step="any"
        aria-label={field.label}
        aria-invalid={error !== undefined}
        value={typeof value === "number" && Number.isFinite(value) ? String(value) : ""}
        onChange={(event) => {
          const text = event.target.value;
          if (text === "") {
            // 必填字段用 NaN 触发即时校验；选填字段写 null（wire 允许 Option）。
            onChange(field.required ? Number.NaN : null);
            return;
          }
          const parsed = Number(text);
          onChange(Number.isFinite(parsed) ? parsed : Number.NaN);
        }}
      />
    );
  }

  return (
    <Input
      type="text"
      aria-label={field.label}
      aria-invalid={error !== undefined}
      value={typeof value === "string" ? value : ""}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export interface ConditionEditorProps {
  /** 当前 condition（serde tagged enum 的 wire 形状）。 */
  readonly condition: Condition;
  /** 该插件允许的 condition kind 清单，来自投影 plugins[].condition_kinds。 */
  readonly allowedKinds: readonly string[];
  /** 投影的 condition_kinds 元数据（类型标签 + 字段定义 + 选项）。 */
  readonly kindMetas: readonly ConditionKindMeta[];
  /** 修改后的完整 Condition（写回 binding.condition）。 */
  readonly onChange: (next: Condition) => void;
}

/**
 * 过渡绑定的条件编辑器：类型下拉与字段控件均由投影驱动。
 * 若投影缺少该插件声明的类型（配置里残留旧类型），如实提示并让用户改选，
 * 绝不臆造一个类型或字段。
 */
export function ConditionEditor({
  condition,
  allowedKinds,
  kindMetas,
  onChange,
}: ConditionEditorProps): ReactElement {
  const available = kindMetas.filter((meta) => allowedKinds.includes(meta.kind));
  const active = available.find((meta) => meta.kind === condition.kind);
  const errors = active === undefined ? {} : conditionFieldErrors(condition, active);

  const setField = (key: string, value: FieldValue): void => {
    const record: Record<string, unknown> = {
      ...(condition as unknown as Record<string, unknown>),
    };
    record[key] = value;
    onChange(record as Condition);
  };

  return (
    <div className="space-y-3 rounded-md border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium">命中条件</span>
        {available.length === 0 ? (
          <span className="text-xs text-muted-foreground">投影未提供该插件可用的条件类型</span>
        ) : (
          <Select
            value={active === undefined ? undefined : active.kind}
            onValueChange={(value: string) => {
              const meta = available.find((item) => item.kind === value);
              if (meta !== undefined) {
                onChange(defaultConditionOf(meta));
              }
            }}
          >
            <SelectTrigger size="sm" className="w-44" aria-label="条件类型">
              <SelectValue placeholder="选择条件类型" />
            </SelectTrigger>
            <SelectContent>
              {available.map((meta) => (
                <SelectItem key={meta.kind} value={meta.kind}>
                  {meta.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {active === undefined ? (
        <p className="text-xs text-amber-700">
          当前条件类型不在该插件的投影允许范围内，请重新选择；保存前可切「校验」Tab 干跑确认。
        </p>
      ) : active.fields.length === 0 ? (
        <p className="text-xs text-muted-foreground">{active.label}：无需额外参数。</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {active.fields.map((field) => {
            const message = errors[field.key];
            return (
              <div key={field.key} className="space-y-1">
                <label className="block text-xs text-muted-foreground">
                  {field.label}
                  {field.required ? "（必填）" : ""}
                </label>
                {field.type === "boolean" ? (
                  <div className="flex h-9 items-center gap-2">
                    <Switch
                      checked={readField(condition, field.key) === true}
                      onCheckedChange={(checked: boolean) => setField(field.key, checked)}
                      aria-label={field.label}
                    />
                    <span className="text-xs">
                      {readField(condition, field.key) === true ? "是" : "否"}
                    </span>
                  </div>
                ) : (
                  <FieldInput
                    field={field}
                    value={readField(condition, field.key)}
                    error={message}
                    onChange={(value: FieldValue) => setField(field.key, value)}
                  />
                )}
                {message === undefined ? null : (
                  <p className="text-xs text-destructive">{message}</p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
