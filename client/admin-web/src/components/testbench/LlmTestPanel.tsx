/**
 * LLM 纯文本测试面板（Web + Tauri 均可渲染，无平台门禁）。
 *
 * 从 `TestbenchPage.tsx` 的 LLM tab 逐字抽出；展示与输入全部走 session，
 * 不自建连接、不发 WS 帧。
 */

import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { BenchHint } from "./BenchParts";
import type { BenchSession } from "./useBenchSession";

/** LLM 对话测试：发送提示词 → 直调 LLM → 展示回复与耗时。 */
export function LlmTestPanel({ session }: { session: BenchSession }): ReactElement {
  const { llm } = session;
  return (
    <Card>
      <CardHeader>
        <CardTitle>LLM 对话测试</CardTitle>
        <CardDescription>
          流程：发送提示词 → 服务器按最新保存的 [llm] 配置直调 LLM →
          返回回复（改配置后无需重启即可验证）
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="space-y-1.5">
          <Label htmlFor="bench-llm-prompt">测试提示词</Label>
          <Textarea
            id="bench-llm-prompt"
            rows={3}
            value={llm.prompt}
            onChange={(event) => session.setLlmPrompt(event.target.value)}
          />
        </div>
        <div className="flex items-center gap-3">
          <Button onClick={session.testLlm} disabled={llm.busy}>
            {llm.busy ? "测试中…" : "发送测试"}
          </Button>
          {llm.busy ? (
            <Badge variant="secondary">测试中</Badge>
          ) : llm.reply !== "" && llm.ok ? (
            <Badge variant="default">正常 · {llm.elapsedMs}ms</Badge>
          ) : llm.reply !== "" ? (
            <Badge variant="destructive">失败</Badge>
          ) : (
            <Badge variant="outline">空闲</Badge>
          )}
        </div>
        <Separator />
        {llm.reply === "" ? (
          <BenchHint text="回复将显示在此（LLM 配置在「配置管理」页 LLM 段修改）" />
        ) : (
          <div className="space-y-2">
            <p className={llm.ok ? "whitespace-pre-wrap" : "whitespace-pre-wrap text-destructive"}>
              {llm.reply}
            </p>
            {llm.ok && llm.elapsedMs > 0 ? (
              <BenchHint text={`服务端耗时 ${llm.elapsedMs} ms`} />
            ) : null}
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => session.copyResult(llm.reply, "llm")}
              >
                复制
              </Button>
              {llm.copyHint !== "" ? (
                <span className="text-xs text-muted-foreground">{llm.copyHint}</span>
              ) : null}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
