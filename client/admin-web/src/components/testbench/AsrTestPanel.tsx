/**
 * ASR 硬件测试面板（**仅 Tauri 渲染**：内部 `isTauri()` 门禁，Web 返回空片段）。
 *
 * 从 `TestbenchPage.tsx` 的 ASR tab 逐字抽出；桥接/WS 逻辑全部在 session 内，
 * 本组件只做展示与按钮触发。
 */

import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { isTauri } from "@/lib/platform";
import {
  BenchHint,
  CompatibilityHint,
  WaveformBar,
  formatDuration,
  formatSeconds,
} from "./BenchParts";
import type { BenchSession } from "./useBenchSession";

/** ASR 识别测试：录音 → 试听 → 发送识别；Web 环境隐藏。 */
export function AsrTestPanel({ session }: { session: BenchSession }): ReactElement {
  if (!isTauri()) {
    return <></>;
  }
  const { asr } = session;
  return (
    <Card>
      <CardHeader>
        <CardTitle>ASR 识别测试</CardTitle>
        <CardDescription>
          流程：录音 → 停止后可反复试听 → 发送识别（SenseVoice 自动检测语言）
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {/* 主按钮：五态文案随 phase 切换（对齐旧端 TestBenchAsrTtsPage.kt:63-68）；发送识别仅在已录时出现 */}
        <div className="flex items-center gap-3">
          <Button
            onClick={session.asrButton}
            disabled={asr.phase === "starting" || asr.phase === "recognizing"}
            variant={asr.phase === "recording" ? "destructive" : "default"}
          >
            {asr.phase === "starting"
              ? "正在启动…"
              : asr.phase === "recording"
                ? "停止录音"
                : asr.phase === "recognizing"
                  ? "识别中…"
                  : asr.phase === "recorded"
                    ? "重新录音"
                    : "开始录音"}
          </Button>
          {asr.phase === "recorded" ? (
            <Button onClick={session.asrRecognize}>发送识别</Button>
          ) : null}
        </div>
        {/* 状态徽标：独立一行（对齐旧端 :99-105） */}
        <div className="flex items-center gap-2">
          {asr.phase === "recording" ? (
            <Badge variant="secondary">录音中 {formatSeconds(asr.recSeconds)}</Badge>
          ) : asr.phase === "recognizing" ? (
            <Badge variant="secondary">识别中</Badge>
          ) : asr.phase === "recorded" ? (
            <Badge variant="default">已录 {formatDuration(asr.recDuration)}，可试听/发送识别</Badge>
          ) : (
            <Badge variant="outline">空闲</Badge>
          )}
        </div>
        {/* 试听播放器（已录且整段波形就绪时显示；录音中不显示，对齐旧端 :108-117） */}
        {asr.phase === "recorded" && asr.recWave.length > 0 ? (
          <WaveformBar
            wave={asr.recWave}
            progress={asr.recProgress}
            playing={asr.recPlaying}
            durationText={formatDuration(asr.recDuration)}
            disabled={false}
            onToggle={session.asrPlayback}
          />
        ) : null}
        <Separator />
        {asr.asrText === "" ? (
          <BenchHint text="识别结果将显示在此" />
        ) : (
          <div className="space-y-2">
            <p className="whitespace-pre-wrap">{asr.asrText}</p>
            {asr.asrElapsedMs > 0 ? (
              <BenchHint text={`识别耗时 ${asr.asrElapsedMs} ms（发送→收到结果）`} />
            ) : null}
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => session.copyResult(asr.asrText, "asr")}
              >
                复制
              </Button>
              {asr.copyHint !== "" ? (
                <span className="text-xs text-muted-foreground">{asr.copyHint}</span>
              ) : null}
            </div>
          </div>
        )}
        <CompatibilityHint />
      </CardContent>
    </Card>
  );
}
