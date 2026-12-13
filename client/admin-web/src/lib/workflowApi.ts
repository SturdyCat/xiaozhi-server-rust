/**
 * 工作流设计器只读客户端（`/api/workflow`、`/api/workflow/validate`）。
 *
 * 服务端源码依据：
 * - `server/src/workflow/designer.rs:9-21`（POSITIONS）、`:23-65`（WorkflowConfig /
 *   Binding / Condition）、`:338-357`（condition_kinds / plugin_json）、
 *   `:369-381`（core 插件）、`:394-424`（投影）。
 * - `server/src/gateway/ws/workflow.rs:19-36`（GET）、`:40-53`（POST validate）。
 *
 * 关键 wire 事实：本项目 `/api` 全部是**裸 JSON**（无 `{code,data,message}` 包装）。
 * GET 成功返回投影本体；422 是 `{valid:false,error,revision}`。
 * POST 成功返回 `{valid:true,version,plan}`，其 plan **不含 condition**；
 * GET 投影的 plan 则含 condition（designer.rs:406 vs workflow.rs:46）。
 * POST 400 是 `{valid:false,error}`：本层归一为解析结果返回，不抛裸异常。
 *
 * 所有请求统一走 `@/lib/api` 的 `apiGet`/`apiPost`（内部 `requestApi` + `apiUrl`，
 * 负责鉴权注入与 retry/timeout 语义），不另造 fetch。
 */

import { ApiError, apiGet, apiPost } from "@/lib/api";
import type { ConfigHotLevel } from "@/lib/configApi";

/** `designer.rs:10-20` 的 position kind。 */
export type PositionKind = "core" | "attachment";

/** 投影 `positions[]`（designer.rs:423）。 */
export interface WorkflowPosition {
  id: string;
  label: string;
  kind: PositionKind;
}

/** 投影 `condition_kinds[].kind`（designer.rs:338-345、:50-65）。 */
export type ConditionKind = "always" | "text_contains" | "device_kind" | "confidence";

/** 条件字段描述；`device_kind` 的 options 来自 designer.rs:342。 */
export interface ConditionField {
  key: string;
  label: string;
  type: "string" | "boolean" | "number";
  required: boolean;
  options?: string[];
}

/** 投影 `condition_kinds[]`。 */
export interface ConditionKindMeta {
  kind: ConditionKind;
  label: string;
  fields: ConditionField[];
}

/**
 * 投影 `plugins[]`，字段与 designer.rs:356/380/410 的 plugin_json 一一对应（snake_case）。
 * 静态插件带 `alias_of`，core 插件带 `hot`，wasm 观察者带 `observer: true`；
 * 其余字段均可选差异，读取方按可选字段处理。
 */
export interface WorkflowPlugin {
  id: string;
  label: string;
  alias_of?: string | null;
  owner_position: string;
  allowed_positions: string[];
  config_paths: string[];
  input_type: string;
  output_type: string;
  repeatable: boolean;
  observer?: boolean;
  hot?: ConfigHotLevel;
  condition_kinds: string[];
  on_error_options: string[];
  order_constraints: unknown[];
  tests: unknown[];
  actions: unknown[];
}

/**
 * serde(tag="kind", rename_all="snake_case") — designer.rs:48-65。
 * `always` 无额外字段；`text_contains.case_sensitive` 有 serde default false；
 * `confidence.max` 为 Option<f32>，wire 上是 number | null。
 */
export type Condition =
  | { kind: "always" }
  | { kind: "text_contains"; text: string; case_sensitive: boolean }
  | { kind: "device_kind"; value: string }
  | { kind: "confidence"; min: number; max: number | null };

/** 单条绑定（designer.rs:28-41；enabled 默认 true / order 默认 0 / on_error 默认 continue）。 */
export interface Binding {
  id: string;
  plugin_id: string;
  position_id: string;
  enabled: boolean;
  order: number;
  condition: Condition;
  on_error: string;
}

/** `[workflow]` 配置段的 wire 形状。 */
export interface WorkflowConfig {
  version: number;
  bindings: Binding[];
}

/** 编译后 plan 条目：GET 投影含 condition，POST validate 不含（可选字段）。 */
export interface PlanEntry {
  plugin_id: string;
  position_id: string;
  order: number;
  on_error: string;
  condition?: Condition;
}

/** `GET /api/workflow` 的裸投影；失败投影（422）额外带 valid:false / error。 */
export interface WorkflowProjection {
  version: number;
  revision: string;
  mode: "local" | "aiui";
  hot: ConfigHotLevel;
  condition_kinds: ConditionKindMeta[];
  positions: WorkflowPosition[];
  plugins: WorkflowPlugin[];
  config: WorkflowConfig;
  plan: PlanEntry[];
  valid?: boolean;
  error?: string;
}

/** `POST /api/workflow/validate` 的结果（成功/400 都归一为该形状）。 */
export interface ValidateResult {
  valid: boolean;
  version?: number;
  plan?: Array<Pick<PlanEntry, "plugin_id" | "position_id" | "order" | "on_error">>;
  error?: string;
}

/** 空配置：服务端 `parse_or_default`（designer.rs:172-177）把 null 视作默认配置。 */
export const EMPTY_WORKFLOW_CONFIG: WorkflowConfig = { version: 1, bindings: [] };

/** 从 JSON 错误体里取 `error` / `message`，非 JSON 回落原文。 */
function extractWorkflowDetail(body: string): string | null {
  const text = body.trim();
  if (text === "") {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      for (const key of ["error", "message"] as const) {
        const value = record[key];
        if (typeof value === "string" && value.trim() !== "") {
          return value.trim();
        }
      }
    }
  } catch {
    // 非 JSON 响应体（HTML 回退等）：按原文展示。
  }
  return text;
}

/** 从 422 失败体里取 revision / mode，失败投影需保留这两个字段。 */
function readFailureEnvelope(body: string): { revision: string; mode: "local" | "aiui" } {
  const fallback = { revision: "", mode: "local" as const };
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      const record = parsed as Record<string, unknown>;
      const revision =
        typeof record["revision"] === "string" ? record["revision"] : fallback.revision;
      const mode = record["mode"] === "aiui" ? "aiui" : fallback.mode;
      return { revision, mode };
    }
  } catch {
    // 非 JSON：保持缺省 envelope。
  }
  return fallback;
}

/** 把 ApiError.body 的错误文案提取为可展示文本（覆盖 422/400 与 HTML 200 之外的错误）。 */
export function workflowErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return extractWorkflowDetail(error.body) ?? `HTTP ${error.status}`;
  }
  if (error instanceof SyntaxError) {
    return "服务端返回了非 JSON 内容（通常被管理页 HTML 回退接走）。";
  }
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  try {
    const serialized: unknown = JSON.stringify(error);
    return typeof serialized === "string"
      ? (extractWorkflowDetail(serialized) ?? serialized)
      : "未知错误";
  } catch {
    return "未知错误";
  }
}

/**
 * GET /api/workflow：成功即裸投影，不做 `{code,data}` 解包。
 * 422（编译失败）归一为带 `valid:false,error` 的投影并填充空目录，**不伪装成空工作流**；
 * 其余网络/协议错误按 API 层既有约定上抛（此处不传 action，以保留 ApiError.status）。
 */
export async function getWorkflow(): Promise<WorkflowProjection> {
  try {
    return await apiGet<WorkflowProjection>("workflow");
  } catch (error) {
    if (error instanceof ApiError && error.status === 422) {
      const envelope = readFailureEnvelope(error.body);
      return {
        version: 1,
        revision: envelope.revision,
        mode: envelope.mode,
        hot: "next_session",
        condition_kinds: [],
        positions: [],
        plugins: [],
        config: { version: 1, bindings: [] },
        plan: [],
        valid: false,
        error: extractWorkflowDetail(error.body) ?? `HTTP ${error.status}`,
      };
    }
    throw error;
  }
}

/**
 * POST /api/workflow/validate（干跑，不保存、不激活 plan）。
 * 400 是业务校验失败，归一为 `{valid:false,error}` **返回**；
 * 其它错误（网络中断、HTML 200 等）按 API 层约定继续抛出。
 */
export async function validateWorkflow(config: WorkflowConfig | null): Promise<ValidateResult> {
  try {
    return await apiPost<ValidateResult>("workflow/validate", config ?? EMPTY_WORKFLOW_CONFIG);
  } catch (error) {
    if (error instanceof ApiError && error.status === 400) {
      return { valid: false, error: `校验工作流失败：${workflowErrorMessage(error)}` };
    }
    throw error;
  }
}
