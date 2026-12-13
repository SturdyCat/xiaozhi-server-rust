/**
 * NLU 纯文本测试面板（Web + Tauri 均可渲染，无平台门禁）。
 *
 * 从 `TestbenchPage.tsx` 的 NLU tab 逐字抽出；详情整段文本与复制 hint
 * 均由 session 提供，不自建连接、不发 WS 帧。
 */

import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { BenchHint } from "./BenchParts";
import type { BenchSession } from "./useBenchSession";

/** NLU 意图测试：发送文本 → 直推 → 展示意图、置信度与耗时。 */
export function NluTestPanel({ session }: { session: BenchSession }): ReactElement {
  const { nlu } = session;
  const resultText = session.nluResultText();
  return (
    <Card>
      <CardHeader>
        <CardTitle>NLU 意图测试</CardTitle>
        <CardDescription>
          流程：发送文本 → 服务器按最新保存的 [nlu] 配置构建 TinyBERT 直推 →
          返回意图与耗时（改配置后无需重启即可验证；未配置时回错误原因）
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="space-y-1.5">
          <Label htmlFor="bench-nlu-input">测试文本</Label>
          <Input
            id="bench-nlu-input"
            value={nlu.input}
            onChange={(event) => session.setNluInput(event.target.value)}
            placeholder="把客厅的灯打开"
          />
        </div>
        <div className="flex items-center gap-3">
          <Button onClick={session.testNlu} disabled={nlu.busy}>
            {nlu.busy ? "测试中…" : "发送测试"}
          </Button>
          {nlu.busy ? (
            <Badge variant="secondary">测试中</Badge>
          ) : nlu.ok && nlu.intent !== "" ? (
            <Badge variant="default">命中 · {nlu.intent}</Badge>
          ) : nlu.text !== "" ? (
            <Badge variant={nlu.ok ? "outline" : "destructive"}>{nlu.ok ? "未命中" : "失败"}</Badge>
          ) : (
            <Badge variant="outline">空闲</Badge>
          )}
        </div>
        <Separator />
        {resultText === "" ? (
          <BenchHint text="结果将显示在此（NLU 配置在「配置管理」页 NLU 段修改）" />
        ) : (
          <div className="space-y-2">
            <p className={nlu.ok ? "whitespace-pre-wrap" : "whitespace-pre-wrap text-destructive"}>
              {resultText}
            </p>
            {nlu.ok && (nlu.tokenizeMs > 0 || nlu.inferMs > 0) ? (
              <BenchHint text={`分词 ${nlu.tokenizeMs} ms / 推理 ${nlu.inferMs} ms`} />
            ) : null}
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => session.copyResult(resultText, "nlu")}
              >
                复制
              </Button>
              {nlu.copyHint !== "" ? (
                <span className="text-xs text-muted-foreground">{nlu.copyHint}</span>
              ) : null}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
