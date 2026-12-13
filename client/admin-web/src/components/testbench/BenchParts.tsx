/**
 * 测试台共用展示零件（纯展示，无状态、无连接逻辑）。
 *
 * 从原 `TestbenchPage.tsx` 抽出，供连接卡片与四个测试 Panel 共用；
 * 文案与样式逐字保留，改动只影响复用方式，不影响视觉与行为。
 */

import type { ReactElement } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { BenchConnectionState } from "./useBenchSession";

/** 连接状态 → 中文徽标文案（AdminNav.kt:110-115 connectionLabel 逐字）。 */
export function connectionLabel(state: BenchConnectionState): string {
  switch (state) {
    case "connected":
      return "已连接";
    case "connecting":
      return "连接中";
    case "error":
      return "连接错误";
    default:
      return "未连接";
  }
}

/** 连接状态 → 徽标 variant。 */
export function connectionBadgeVariant(
  state: BenchConnectionState,
): "default" | "secondary" | "destructive" | "outline" {
  switch (state) {
    case "connected":
      return "default";
    case "connecting":
      return "secondary";
    case "error":
      return "destructive";
    default:
      return "outline";
  }
}

/** 秒 → "12.3s"（录音计秒十进制显示，对齐旧端 formatSeconds）。 */
export function formatSeconds(seconds: number): string {
  const tenth = Math.max(0, Math.floor(seconds * 10));
  return `${Math.floor(tenth / 10)}.${tenth % 10}s`;
}

/** 秒 → "m:ss"（播放器时长，对齐旧端 formatDuration）。 */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** 讯飞音色类型（device/voices.rs 的 type 字段；标签对齐 TtsSection TYPE_LABEL 逐字）。 */
export const REMOTE_TYPE_LABEL: Record<string, string> = {
  classic: "普通发音人",
  x6: "极速拟人",
};

/** 波形条（对齐旧端 GearWaveform 语义：64 桶 + 播放进度点亮 + 点击试听）。 */
export function WaveformBar({
  wave,
  progress,
  playing,
  durationText,
  disabled,
  onToggle,
}: {
  wave: readonly number[];
  progress: number;
  playing: boolean;
  durationText: string;
  disabled: boolean;
  onToggle: () => void;
}): ReactElement {
  const bars = wave.length > 0 ? wave : [];
  return (
    <div className="flex items-center gap-3">
      <Button variant="outline" size="sm" onClick={onToggle} disabled={disabled}>
        {playing ? "停止试听" : "试听"}
      </Button>
      <div className="flex h-10 flex-1 items-end gap-px" aria-hidden="true">
        {bars.map((value, index) => {
          const lit = playing && index / bars.length <= progress;
          return (
            <div
              key={index}
              className={
                lit ? "min-w-[2px] flex-1 bg-primary" : "min-w-[2px] flex-1 bg-muted-foreground/40"
              }
              style={{ height: `${Math.max(6, value * 100)}%` }}
            />
          );
        })}
      </div>
      <span className="text-xs text-muted-foreground">{durationText}</span>
    </div>
  );
}

/** 灰字说明行（对齐旧端 HintLine 零件：结果块的占位/耗时明细）。 */
export function BenchHint({ text }: { text: string }): ReactElement {
  return <p className="text-xs text-muted-foreground">{text}</p>;
}

/** 带标签的下拉（对齐旧端 labeledSelect；Radix Select 不允许空串 item value）。 */
export function BenchSelect({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
}): ReactElement {
  // 当前值不在选项内时追加兜底项（如实显示服务端/配置值，不自动纠正）。
  const known = options.some((option) => option.value === value);
  const items = known ? options : [{ value, label: `${value}（未知值，如实呈现）` }, ...options];
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** 硬件测试的能力边界说明（ASR/TTS tab 共用，文案逐字）。 */
export function CompatibilityHint(): ReactElement {
  return (
    <div className="flex flex-wrap gap-2 border-t border-border pt-3">
      <Badge variant="outline">接口可用 ≠ 真机通过</Badge>
      <Badge variant="outline">
        测试不证明原生模型可加载、真实 TTS 音色可用、设备收到数据或扬声器播放
      </Badge>
    </div>
  );
}
