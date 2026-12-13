/**
 * 过渡位校验 Tab（T05）。
 *
 * 文案红线：这是**配置校验（干跑）**，只是提前调用 `POST /api/workflow/validate`
 * 检查 workflow 能否编译成 plan；不保存、不激活 plan、不代表 ASR/NLU/LLM/TTS
 * 能力测试。服务端 `config/save.rs` 另有编译门，前端校验不能替代它。
 *
 * 400 业务失败由 workflowApi.validateWorkflow 归一为 `{valid:false,error}` 返回，
 * 这里直接读 result.error，不当成网络异常。
 */

import { useMemo, type ReactElement } from "react";
import { CircleAlert, LoaderCircle } from "lucide-react";
import { SectionCard } from "@/components/config/SectionCard";
import { Button } from "@/components/ui/button";
import { useConfigDraft } from "@/context/ConfigDraftContext";
import { useApiQuery } from "@/lib/useApiQuery";
import { EMPTY_WORKFLOW_CONFIG, validateWorkflow, type WorkflowConfig } from "@/lib/workflowApi";
import { readWorkflowConfig } from "@/components/workflow/WorkflowBindingsPanel";

export function WorkflowValidatePanel(): ReactElement {
  const { getField } = useConfigDraft();
  const raw = getField("workflow");
  // 内容指纹稳定 deps：避免每次渲染（草稿对象引用变化）都重跑校验。
  const config: WorkflowConfig = useMemo(
    () => readWorkflowConfig(raw) ?? EMPTY_WORKFLOW_CONFIG,
    [raw],
  );
  const serialized = useMemo(() => JSON.stringify(config), [config]);

  const query = useApiQuery(() => validateWorkflow(config), [serialized]);
  const result = query.data;

  return (
    <div className="space-y-4">
      <div className="rounded-md border bg-muted/20 px-3 py-2 text-sm text-muted-foreground">
        <span className="font-medium text-foreground">配置校验（干跑，非能力测试）</span>
        <p className="mt-1">
          仅检查 workflow 配置的拓扑、条件与失败策略能否编译为执行 plan；不会保存、 不会激活
          plan，也不测试任何节点能力。保存时服务端仍有编译门兜底。
        </p>
      </div>

      {query.loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin" />
          正在校验当前草稿配置…
        </div>
      ) : null}

      {query.error !== null ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          <span className="flex min-w-0 items-center gap-2">
            <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
            <span className="break-words">校验请求失败：{query.error}</span>
          </span>
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            重新校验
          </Button>
        </div>
      ) : null}

      {result !== null && query.error === null ? (
        result.valid ? (
          <div className="space-y-3 rounded-md border border-emerald-600/30 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            <p className="font-medium">
              校验通过：配置可编译为执行 plan
              {result.version === undefined ? "" : `（version ${result.version}）`}。
            </p>
          </div>
        ) : (
          <div
            role="alert"
            className="space-y-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            <p className="flex items-center gap-2 font-medium">
              <CircleAlert aria-hidden="true" className="size-4" />
              校验未通过
            </p>
            <p className="break-words">{result.error ?? "服务端未返回错误详情。"}</p>
          </div>
        )
      ) : null}

      <SectionCard
        title="编译后的 plan"
        description="来自 POST /api/workflow/validate 的只读结果；校验接口返回的 plan 不含 condition"
      >
        {result?.valid === true && (result.plan?.length ?? 0) > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">顺序</th>
                  <th className="py-2 pr-4 font-medium">插件</th>
                  <th className="py-2 pr-4 font-medium">位置</th>
                  <th className="py-2 pr-4 font-medium">order</th>
                  <th className="py-2 font-medium">失败策略</th>
                </tr>
              </thead>
              <tbody>
                {result.plan?.map((entry, index) => (
                  <tr
                    key={`${entry.plugin_id}-${entry.position_id}-${index}`}
                    className="border-b last:border-0"
                  >
                    <td className="py-2 pr-4">{index + 1}</td>
                    <td className="py-2 pr-4 font-mono text-xs">{entry.plugin_id}</td>
                    <td className="py-2 pr-4 font-mono text-xs">{entry.position_id}</td>
                    <td className="py-2 pr-4">{entry.order}</td>
                    <td className="py-2 font-mono text-xs">{entry.on_error}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            暂无可展示的 plan：校验未通过，或当前没有启用的绑定。
          </p>
        )}
      </SectionCard>
    </div>
  );
}
