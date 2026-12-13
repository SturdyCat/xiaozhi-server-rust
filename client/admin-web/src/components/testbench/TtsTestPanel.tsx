/**
 * TTS 硬件测试面板（**仅 Tauri 渲染**：内部 `isTauri()` 门禁，Web 返回空片段）。
 *
 * 从 `TestbenchPage.tsx` 的 TTS tab 逐字抽出；配置快照/音色目录由 hook 加载，
 * 合成、下行中转与回放均由 session 动作触发，本组件不创建 socket/bridge。
 */

import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { isTauri } from "@/lib/platform";
import { LANG_OPTIONS, GENDER_OPTIONS, voiceOptionsOf } from "@/lib/voiceCatalog";
import {
  BenchHint,
  BenchSelect,
  CompatibilityHint,
  REMOTE_TYPE_LABEL,
  WaveformBar,
  formatDuration,
} from "./BenchParts";
import type { BenchSession } from "./useBenchSession";

/** TTS 合成测试：输入文字 → 合成播放 → 回听；Web 环境隐藏。 */
export function TtsTestPanel({ session }: { session: BenchSession }): ReactElement {
  if (!isTauri()) {
    return <></>;
  }
  const { tts } = session;
  return (
    <Card>
      <CardHeader>
        <CardTitle>TTS 合成测试</CardTitle>
        <CardDescription>
          流程：输入文字 → 服务器按最新保存的 TTS 配置合成（改配置后无需重启）→ 下行音频实时播放 →
          播完可回听；凭据与音色目录探测在「配置管理」页 TTS 段维护
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="space-y-1.5">
          <Label htmlFor="bench-tts-text">合成文字</Label>
          <Textarea
            id="bench-tts-text"
            rows={3}
            value={tts.text}
            onChange={(event) => session.setTtsText(event.target.value)}
            placeholder="输入要合成的文字"
          />
        </div>
        {tts.mode === "local" ? (
          <div className="grid gap-3 sm:grid-cols-3">
            <BenchSelect
              id="bench-tts-lang"
              label="语言"
              value={tts.lang}
              onChange={(value) => {
                if (value === "auto" || value === "zh" || value === "en") {
                  session.setTtsLang(value);
                }
              }}
              options={LANG_OPTIONS.map((option) => ({ ...option }))}
            />
            <BenchSelect
              id="bench-tts-gender"
              label="音色性别"
              value={tts.voiceGender}
              onChange={(value) => {
                if (value === "female" || value === "male" || value === "en") {
                  session.selectVoiceGender(value);
                }
              }}
              options={GENDER_OPTIONS.map((option) => ({ ...option }))}
            />
            <BenchSelect
              id="bench-tts-voice"
              label="音色"
              value={tts.voiceId}
              onChange={session.selectVoice}
              options={voiceOptionsOf(tts.voiceGender).map((option) => ({
                value: option.id,
                label: `${option.id}（sid ${option.sid}）`,
              }))}
            />
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <BenchSelect
                id="bench-tts-engine"
                label="服务商"
                value="xfyun"
                onChange={() => undefined}
                options={[{ value: "xfyun", label: "讯飞（xfyun）" }]}
              />
              <BenchSelect
                id="bench-tts-group"
                label="音色分组"
                value={tts.remoteGroup}
                onChange={(value) => {
                  if (value === "female" || value === "male" || value === "custom") {
                    session.setTtsRemoteGroup(value);
                  }
                }}
                options={[
                  { value: "female", label: "女声" },
                  { value: "male", label: "男声" },
                  { value: "custom", label: "自定义" },
                ]}
              />
            </div>
            {tts.remoteGroup !== "custom" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <BenchSelect
                  id="bench-tts-type"
                  label="音色类型"
                  value={tts.remoteType}
                  onChange={session.setTtsRemoteType}
                  options={[...new Set((session.voices ?? []).map((voice) => voice.type))].map(
                    (type) => ({
                      value: type,
                      label: REMOTE_TYPE_LABEL[type] ?? type,
                    }),
                  )}
                />
                <BenchSelect
                  id="bench-tts-vcn"
                  label="发音人（vcn）"
                  value={tts.remoteVcn}
                  onChange={session.setTtsRemoteVcn}
                  options={session.remoteGroupVoices().map((voice) => ({
                    value: voice.vcn,
                    label: `${voice.vcn}（${voice.name}）`,
                  }))}
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="bench-tts-custom-vcn">voice（手填 vcn）</Label>
                <Input
                  id="bench-tts-custom-vcn"
                  value={tts.remoteCustomVcn}
                  onChange={(event) => session.setTtsRemoteCustomVcn(event.target.value)}
                  placeholder="手填讯飞发音人 vcn"
                />
              </div>
            )}
            {session.voiceCatalogueHint !== "" ? (
              <BenchHint text={session.voiceCatalogueHint} />
            ) : (
              <BenchHint text="TTS 密钥与音色目录探测在「配置管理」页 TTS 段维护；测试台合成会直接使用上方选中的音色（无需先保存配置）。" />
            )}
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="bench-tts-speed">语速</Label>
          <Input
            id="bench-tts-speed"
            className="w-32"
            value={tts.speed}
            onChange={(event) => session.setTtsSpeed(event.target.value)}
            placeholder="1.0"
          />
        </div>
        <div className="flex items-center gap-3">
          <Button
            onClick={session.ttsSynthesize}
            disabled={
              tts.busy ||
              tts.speaking ||
              session.asr.phase === "recording" ||
              session.asr.phase === "starting" ||
              session.asr.phase === "recognizing"
            }
          >
            {tts.busy || tts.speaking ? "合成中…" : "合成并播放"}
          </Button>
          {tts.engine !== "" ? (
            <Badge variant={tts.error !== "" ? "destructive" : "default"}>
              {tts.error !== "" ? `${tts.engine} · 失败` : `${tts.engine} · 就绪`}
            </Badge>
          ) : null}
          {tts.busy || tts.speaking ? (
            <Badge variant="secondary">合成中</Badge>
          ) : tts.ready ? (
            <Badge variant="outline">
              已合成 {formatDuration(tts.duration)}
              {tts.elapsedMs > 0 ? `（服务端 ${tts.elapsedMs}ms）` : ""}
            </Badge>
          ) : null}
        </div>
        {tts.error !== "" ? (
          <p className="whitespace-pre-wrap text-sm text-destructive">合成失败：{tts.error}</p>
        ) : null}
        {tts.ready && tts.wave.length > 0 ? (
          <WaveformBar
            wave={tts.wave}
            progress={tts.progress}
            playing={tts.playing}
            durationText={formatDuration(tts.duration)}
            disabled={tts.busy}
            onToggle={session.ttsPlayback}
          />
        ) : null}
        <CompatibilityHint />
      </CardContent>
    </Card>
  );
}
